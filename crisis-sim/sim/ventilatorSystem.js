/* ═══════════════════════════════════════════════════════════════════
   ventilatorSystem.js — faithful port of
   OperatingRoom.Simulation.VentilatorSystem under the Mono float model.
   Runs BEFORE PatientPhysiology each tick; its RNG jitters (VCV breath
   boundary, Manual spontaneous TV) precede the patient's.
   ═══════════════════════════════════════════════════════════════════ */
import { f, Clamp, Clamp01, Max, Min, Lerp } from './float32.js';
import { SimRandom } from './simRandom.js';
import { idealBodyWeightKg } from './sedationExperimental.js';

export const VentMode = { Manual: 0, VCV: 1, PCV: 2, PSV: 3 };

/* Storage capacity used by co2Kinetics 'stores', in mL of CO2 per mmHg of PaCO2.
   Chosen so that apnoea at a VCO2 of 200 mL/min rises 3.6 mmHg/min, which is exactly what the legacy apnoea branch
   already does (0.06 mmHg/s). It is the capacity that branch implies, applied to every level of ventilation. */
export const CO2_STORE_ML_PER_MMHG = 200 / 3.6;

export class VentilatorSystem {
  constructor() {
    this.patient = null;
    this.airwayProcedure = null;
    this.mode = VentMode.Manual;

    this.setTidalVolume = 500; this.setRespiratoryRate = 12; this.setIERatio = 2;
    this.setPressureAbovePeep = 15; this.setPressureSupport = 10;
    this.setPeep = 5; this.setFiO2 = 1.0; this.peakFlowLPerMin = 40;
    this.o2FlowLPerMin = 2; this.airFlowLPerMin = 0; this.n2oFlowLPerMin = 0;
    this.vaporizerDial = 0; this.vaporizerAgent = 'Sevoflurane';
    // 'physiologic' (default): circuit, alveolar, and tissue kinetics.
    // 'legacy': the original port (Et = 0.7 x dial within seconds), kept only
    // so the frozen C# golden fixtures still replay bit for bit.
    this.agentKinetics = 'physiologic';
    // How arterial CO2 changes when ventilation changes.
    //   'legacy' (default, unchanged behaviour): see updateCO2. Under review: docs/co2-kinetics.md.
    //   'stores': one-compartment mass balance on the body's CO2 stores. Prepared, not enabled anywhere.
    this.co2Kinetics = 'legacy';
    // What body-weight basis the non-sedation dead-space rule uses.
    //   'total' (default, unchanged behaviour): 2.2 mL/kg of total weight.
    //   'ideal': 2.2 mL/kg of Devine ideal body weight.
    this.deadSpaceBasis = 'total';

    this.measuredTidalVolume = 0; this.measuredRR = 0; this.measuredMinuteVent = 0;
    this.measuredPeakPressure = 0; this.measuredPlateauPressure = 0; this.measuredPeep = 0;
    this.measuredFiO2 = 0; this.inspiredAgentConcentration = 0; this.expiredAgentConcentration = 0;
    this.mechanicalMinuteVentilation = 0; this.effectiveMinuteVentilation = 0;

    this.aplValvePressure = 30; this.aplValveOpen = true; this.absorbentRemaining = 1;

    this.drivenExternally = false;
    this.rng = null;
    this._fallbackRng = null;
    this._breathTimer = 0;
  }

  get _rnd() {
    if (this.rng) return this.rng;
    if (!this._fallbackRng) this._fallbackRng = new SimRandom(0);
    return this._fallbackRng;
  }

  get breathCyclePhase() { return this._breathTimer; }

  /** Start learner ventilation timing at a deterministic breath-cycle origin. */
  rebaseLearnerTime() {
    this._breathTimer = 0;
    return { breathCyclePhase: this._breathTimer };
  }

  tick(dt) {
    if (this.patient == null || dt <= 0) return;
    const connected = this.patient.airwayDeviceState !== 'extubated';
    this.updateFiO2(connected);
    this.updateVaporizer(dt, connected);
    const procedureBlocked = this.airwayProcedure?.intubationInProgress === true;
    const maskPpv = this.patient.airwayDeviceState === 'mask'
      && this.airwayProcedure?.ppvActive === true;
    if (procedureBlocked) {
      this.updateUnsupportedProcedure();
    } else if (maskPpv) {
      this.updateMaskPpv(this.airwayProcedure.ppvCurrent);
    } else if (!connected && this.mode !== VentMode.Manual) {
      this.updateManualMode();
    } else {
      switch (this.mode) {
        case VentMode.Manual: this.updateManualMode(); break;
        case VentMode.VCV: this.updateVCVMode(dt); break;
        case VentMode.PCV: this.updatePCVMode(dt); break;
        case VentMode.PSV: this.updatePSVMode(); break;
        default: break;
      }
    }
    this.updatePatientInterface();
    this.updateCO2(dt);
    this.updateAbsorbent(dt);
  }

  updateFiO2(connected = true) {
    if (!connected) { this.measuredFiO2 = f(0.21); return; }
    const totalFlow = f(this.o2FlowLPerMin + this.airFlowLPerMin + this.n2oFlowLPerMin);
    if (totalFlow <= 0) { this.measuredFiO2 = f(0.21); return; }
    const o2FromAir = f(this.airFlowLPerMin * f(0.21));
    const totalO2 = f(this.o2FlowLPerMin + o2FromAir);
    this.measuredFiO2 = Clamp(totalO2 / totalFlow, 0.21, 1);
    if (this.mode !== VentMode.Manual) this.measuredFiO2 = this.setFiO2;
  }

  updateVaporizerLegacy(dt, connected = true) {
    if (!connected || this.vaporizerDial <= 0) {
      this.inspiredAgentConcentration = 0;
      this.expiredAgentConcentration = 0;
      this.patient.macMultiple = 0;
      this.patient.endTidalAgent = 0;
      this.patient.currentAgent = 'None';
      return;
    }
    this.inspiredAgentConcentration = this.vaporizerDial;
    const uptakeFactor = f(0.7);
    const targetExpired = f(this.inspiredAgentConcentration * uptakeFactor);
    this.expiredAgentConcentration = Lerp(this.expiredAgentConcentration, targetExpired, dt * f(0.1));
    this.applyMac();
  }

  /* Volatile kinetics: circuit wash-in, alveolar wash-in, and uptake into
     the vessel rich group, so the agent takes minutes to rise and to wash
     out instead of tracking the dial within seconds.
     - Circuit (FI): first order toward the dial with tau = 6 L / fresh gas
       flow. Low flow means slow change.
     - Alveolar (FA, shown as Et): ventilation brings FI in (VA / FRC) while
       blood uptake (solubility x cardiac output / FRC) pulls agent into the
       vessel rich group; a small residual uptake into muscle and fat keeps
       FA/FI below 1. Steady FA/FI lands near published values at 30 min
       (desflurane about 0.9, sevoflurane about 0.85, isoflurane about 0.75).
     - Vessel rich group (FT) equilibrates with FA over a few minutes and
       gives agent back during washout, so emergence is not instant.
     Apnea stops alveolar wash-in; extubation or a disconnected circuit
     removes the inspired agent. */
  updateVaporizer(dt, connected = true) {
    if (this.agentKinetics === 'legacy') { this.updateVaporizerLegacy(dt, connected); return; }
    const PARTITION = { Sevoflurane: f(0.65), Desflurane: f(0.42), Isoflurane: f(1.4) };
    const TISSUE_TAU_MIN = { Sevoflurane: f(3.5), Desflurane: f(2.5), Isoflurane: f(6) };
    if (this._agentFA === undefined) { this._agentFI = 0; this._agentFA = 0; this._agentFT = 0; }
    const dial = connected ? Max(0, this.vaporizerDial) : 0;
    const fgf = f(this.o2FlowLPerMin + this.airFlowLPerMin + this.n2oFlowLPerMin);
    const minutes = f(dt / 60);
    if (connected) {
      const circuitRate = Max(0, fgf) / f(6);
      this._agentFI = f(this._agentFI + (dial - this._agentFI) * Clamp01(circuitRate * minutes));
    } else {
      this._agentFI = 0;
    }
    const frc = Max(0.5, this.patient.frcLiters ?? 2.5);
    const va = connected ? Max(0, this.patient.alveolarVentilationLMin?.() ?? 0) : Max(0, this.patient.alveolarVentilationLMin?.() ?? 0);
    const cardiacOutput = f(5 * Clamp((this.patient.weightKg ?? 70) / 70, 0.3, 2));
    const lambda = PARTITION[this.vaporizerAgent] ?? f(0.65);
    const uptake = f(lambda * cardiacOutput / frc);
    const washIn = f(va / frc);
    const dFA = f(washIn * (this._agentFI - this._agentFA) - uptake * (this._agentFA - this._agentFT) - f(0.15) * uptake * this._agentFA);
    this._agentFA = Max(0, f(this._agentFA + dFA * minutes));
    const tissueTau = TISSUE_TAU_MIN[this.vaporizerAgent] ?? f(3.5);
    this._agentFT = Max(0, f(this._agentFT + (this._agentFA - this._agentFT) * Clamp01(minutes / tissueTau)));
    this.inspiredAgentConcentration = this._agentFI;
    this.expiredAgentConcentration = this._agentFA;
    if (this.vaporizerDial <= 0 && this._agentFA < f(0.02) && this._agentFI < f(0.02)) {
      this.inspiredAgentConcentration = 0;
      this.expiredAgentConcentration = 0;
      this.patient.macMultiple = 0;
      this.patient.endTidalAgent = 0;
      this.patient.currentAgent = 'None';
      return;
    }
    this.applyMac();
  }

  applyMac() {
    let macValue;
    if (this.vaporizerAgent === 'Sevoflurane') macValue = f(2.05);
    else if (this.vaporizerAgent === 'Desflurane') macValue = f(6.0);
    else macValue = f(1.17);

    let ageFactor = 1;
    if (this.patient.ageYears > 40) ageFactor = f(1 - (this.patient.ageYears - 40) * f(0.006));
    macValue = f(macValue * Max(0.5, ageFactor));

    const fentanylMacReduction = f(Clamp01(this.patient.fentanylCe / 3) * 0.5);
    macValue = f(macValue * (1 - fentanylMacReduction));

    this.patient.macMultiple = f(this.expiredAgentConcentration / macValue);
    this.patient.endTidalAgent = this.expiredAgentConcentration;
    this.patient.currentAgent = this.vaporizerAgent;
  }

  updateVCVMode(dt) {
    this.patient.isMechanicallyVentilated = true;
    this.patient.isBreathingSpontaneously = false;
    const breathPeriod = f(60 / this.setRespiratoryRate);
    const inspiratoryTime = f(breathPeriod / (1 + this.setIERatio));
    this._breathTimer = f(this._breathTimer + dt);
    if (this._breathTimer < inspiratoryTime) {
      this.measuredPeakPressure = f(this.setPeep + this.setTidalVolume / 50 * this.patient.airwayResistanceFactor);
      this.measuredPlateauPressure = f(this.setPeep + this.setTidalVolume / 70);
    }
    if (this._breathTimer >= breathPeriod) {
      this._breathTimer = 0;
      this.measuredTidalVolume = f(this.setTidalVolume + this._rnd.jitter(10));
    }
    this.measuredRR = this.setRespiratoryRate;
    this.measuredPeep = this.setPeep;
    this.measuredMinuteVent = f(this.measuredTidalVolume * this.measuredRR / 1000);
    this.mechanicalMinuteVentilation = this.measuredMinuteVent;
  }

  updatePCVMode(dt) {
    this.patient.isMechanicallyVentilated = true;
    this.patient.isBreathingSpontaneously = false;
    const breathPeriod = f(60 / this.setRespiratoryRate);
    const inspiratoryTime = f(breathPeriod / (1 + this.setIERatio));
    this._breathTimer = f(this._breathTimer + dt);
    if (this._breathTimer < inspiratoryTime) {
      this.measuredPeakPressure = f(this.setPeep + this.setPressureAbovePeep);
      const compliance = f(50 / Max(1, this.patient.airwayResistanceFactor));
      this.measuredTidalVolume = f(this.setPressureAbovePeep * compliance);
    }
    if (this._breathTimer >= breathPeriod) this._breathTimer = 0;
    this.measuredPlateauPressure = this.measuredPeakPressure;
    this.measuredRR = this.setRespiratoryRate;
    this.measuredPeep = this.setPeep;
    this.measuredMinuteVent = f(this.measuredTidalVolume * this.measuredRR / 1000);
    this.mechanicalMinuteVentilation = this.measuredMinuteVent;
  }

  updatePSVMode() {
    this.patient.isMechanicallyVentilated = true;
    if (this.patient.respiratoryRate > 2) {
      this.measuredPeakPressure = f(this.setPeep + this.setPressureSupport);
      const compliance = 50;
      this.measuredTidalVolume = f(this.setPressureSupport * compliance * f(0.8));
      this.measuredRR = this.patient.respiratoryRate;
    } else {
      this.measuredTidalVolume = 0;
      this.measuredRR = 0;
      this.measuredPeakPressure = this.setPeep;
    }
    this.measuredPeep = this.setPeep;
    this.measuredMinuteVent = f(this.measuredTidalVolume * this.measuredRR / 1000);
    this.mechanicalMinuteVentilation = this.measuredMinuteVent;
  }

  updateManualMode() {
    this.patient.isMechanicallyVentilated = false;
    this.mechanicalMinuteVentilation = 0;
    this.measuredPeakPressure = 0;
    this.measuredPlateauPressure = 0;
    this.measuredPeep = 0;
    if (this.patient.isBreathingSpontaneously) {
      this.measuredRR = this.patient.respiratoryRate;
      const baseTidalVolume = f(7 * this.patient.weightKg + this._rnd.jitter(20));
      this.measuredTidalVolume = this.patient.respiratoryMuscleCapability < 1
        ? f(baseTidalVolume * this.patient.respiratoryMuscleCapability)
        : baseTidalVolume;
      this.measuredMinuteVent = f(this.measuredTidalVolume * this.measuredRR / 1000);
    } else {
      this.measuredTidalVolume = 0;
      this.measuredRR = 0;
      this.measuredMinuteVent = 0;
    }
  }

  updateMaskPpv(episode) {
    this.patient.isMechanicallyVentilated = true;
    this.measuredTidalVolume = f(episode.tidalVolumeMl);
    this.measuredRR = f(episode.respiratoryRate);
    this.measuredMinuteVent = f(episode.minuteVentilation);
    this.mechanicalMinuteVentilation = this.measuredMinuteVent;
    this.measuredPeakPressure = 0;
    this.measuredPlateauPressure = 0;
    this.measuredPeep = 0;
  }

  updateUnsupportedProcedure() {
    this.patient.isMechanicallyVentilated = false;
    this.patient.isBreathingSpontaneously = false;
    this.measuredTidalVolume = 0;
    this.measuredRR = 0;
    this.measuredMinuteVent = 0;
    this.mechanicalMinuteVentilation = 0;
    this.measuredPeakPressure = 0;
    this.measuredPlateauPressure = 0;
    this.measuredPeep = 0;
  }

  updatePatientInterface() {
    const connected = this.patient.airwayDeviceState !== 'extubated';
    const procedureBlocked = this.airwayProcedure?.intubationInProgress === true;
    const ppvSupported = !procedureBlocked
      && this.patient.airwayDeviceState === 'mask'
      && this.airwayProcedure?.ppvActive === true;
    const controlled = !procedureBlocked && connected && this.mode !== VentMode.Manual;
    this.patient.fiO2 = this.measuredFiO2;
    // Experimental sedation: on a natural airway the patient breathes what the supplemental device gives, not the circuit.
    if (this.patient.sedation && this.patient.sedation.active && this.patient.airwayDeviceState !== 'intubated') this.patient.fiO2 = this.patient.sedation.inspiredO2For(this.measuredFiO2);
    this.patient.tidalVolume = this.measuredTidalVolume;
    let effectiveMinuteVent = this.measuredMinuteVent;
    if (ppvSupported
      || (controlled && (this.patient.forcedApneaActive || this.patient.effectiveNmbBlockade > f(0.01)))) {
      effectiveMinuteVent = Max(this.measuredMinuteVent, this.patient.spontaneousMinuteVentilation);
    }
    this.effectiveMinuteVentilation = effectiveMinuteVent;
    this.patient.minuteVentilation = effectiveMinuteVent;
    this.patient.peakAirwayPressure = this.measuredPeakPressure;
    this.patient.plateauPressure = this.measuredPlateauPressure;
    this.patient.peep = this.measuredPeep;
    if (controlled || ppvSupported) this.patient.respiratoryRate = this.measuredRR;
  }

  getDeadSpaceMl() {
    if (this.deadSpaceBasis === 'ideal') return Max(60, f(2.2) * idealBodyWeightKg(this.patient.heightCm, this.patient.sex));
    return Max(60, f(2.2) * this.patient.weightKg);
  }

  updateCO2(dt) {
    const sed = this.patient.sedation && this.patient.sedation.active ? this.patient.sedation : null;
    const deadspace = sed ? sed.deadSpaceMl : this.getDeadSpaceMl();
    const procedureBlocked = this.airwayProcedure?.intubationInProgress === true;
    const ppvSupported = !procedureBlocked
      && this.patient.airwayDeviceState === 'mask'
      && this.airwayProcedure?.ppvActive === true;
    const controlled = !procedureBlocked
      && this.patient.airwayDeviceState !== 'extubated' && this.mode !== VentMode.Manual;
    const mechanicallySupported = ppvSupported || controlled;
    const rr = mechanicallySupported ? this.measuredRR
      : (this.patient.isBreathingSpontaneously ? this.patient.respiratoryRate : 0);
    // Spontaneous tidal volume: the legacy rule assumes 400 mL whatever the patient is doing. 'stores' uses the tidal
    // volume the engine already tracks for this patient (about 490 mL at rest for the default adult).
    const spontaneousTv = this.co2Kinetics === 'stores' && this.patient.spontaneousTidalVolume > 0 ? this.patient.spontaneousTidalVolume : 400;
    const tv = mechanicallySupported ? this.measuredTidalVolume
      : (this.patient.isBreathingSpontaneously ? spontaneousTv : 0);
    const upperAirway = sed && this.patient.airwayDeviceState !== 'intubated' ? sed.patency : 1;      // experimental sedation only
    const vaLMin = f(Max(0, (tv - deadspace) * rr) / 1000 * this.patient.airwayPatency * upperAirway);
    this.lastAlveolarVentLMin = vaLMin; this.lastDeadSpaceMl = deadspace;      // read-only copies for the snapshot (simRunner.js); changes nothing in the model

    // Circulatory arrest: no blood reaches the lungs, so no CO2 is delivered to them and each breath washes out what is there:
    // the end-tidal value falls toward zero within a minute of ventilation. The body's CO2 store is left as it was.
    if (this.patient.circulatoryArrest) { if (vaLMin > 0.3) this.patient.etCO2 = Lerp(this.patient.etCO2, 0, Clamp01(dt / 15)); return; }
    const vco2 = this.patient.vco2MlMin;
    if (this.co2Kinetics === 'stores') {
      // dPaCO2/dt = (CO2 produced - CO2 breathed out) / storage capacity
      //   produced    = VCO2 (mL/min)
      //   breathed out = VA (L/min) x PaCO2 (mmHg) / 0.863   (the alveolar ventilation equation, rearranged)
      //   capacity    = CO2_STORE_ML_PER_MMHG: how much CO2 the body takes up per mmHg rise
      // With VA = 0 this is the apnoeic rise; at steady state it is PaCO2 = 0.863 x VCO2 / VA. One rule, no boundary.
      const eliminated = f(vaLMin * this.patient.paCO2 / f(0.863));
      const perMinute = f((vco2 - eliminated) / CO2_STORE_ML_PER_MMHG);
      this.patient.paCO2 = Clamp(f(this.patient.paCO2 + perMinute * dt / 60), 10, 150);
    } else if (vaLMin > 0.3) {
      const targetPaCO2 = Clamp(f(0.863) * vco2 / vaLMin, 10, 130);
      this.patient.paCO2 = Lerp(this.patient.paCO2, targetPaCO2, Clamp01(dt / 25));
    } else {
      const rise = f(f(0.06) * (vco2 / 200));
      this.patient.paCO2 = Min(150, this.patient.paCO2 + rise * dt);
    }
    this.patient.etCO2 = Clamp(this.patient.paCO2 - 3, 0, 150);
  }

  updateAbsorbent(dt) {
    if (this.mode !== VentMode.Manual || this.patient.isBreathingSpontaneously
      || this.airwayProcedure?.ppvActive === true) {
      this.absorbentRemaining = f(this.absorbentRemaining - dt * f(0.00001));
      this.absorbentRemaining = Max(0, this.absorbentRemaining);
    }
  }

  setMode(newMode) {
    this.mode = newMode;
    this._breathTimer = 0;
  }
}
