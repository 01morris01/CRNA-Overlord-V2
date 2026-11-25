/* ═══════════════════════════════════════════════════════════════════
   scenarioManager.js — faithful float32 port of
   OperatingRoom.Simulation.ScenarioManager (the scenario-platform surface:
   loading, starting, actions, triggered events, delta vital-change
   transitions, per-tick complication machines, scoring, and debrief).
   Truth boundary preserved: complications set drivers only.
   ═══════════════════════════════════════════════════════════════════ */
import {
  f, add, sub, mul, div, Clamp, Clamp01, Max, Min, Lerp, MoveTowards,
} from '../float32.js';
import { VentMode } from '../ventilatorSystem.js';
import { AirwayDevice } from '../patientPhysiology.js';
import { ScenarioRunState, ActionClass } from './scenarioState.js';
import { ScenarioScoring } from './scenarioScoring.js';
import { ActionLogger } from './actionLogger.js';
import { ActionCatalog } from './actionCatalog.js';
import { ScenarioEventType, normalize } from './scenarioLoader.js';
import { buildDebrief } from './scenarioDebrief.js';

export const ScenarioState = {
  NotLoaded: 0, Ready: 1, Running: 2, Paused: 3, Completed: 4, Failed: 5,
};

const SpasmStage = { None: 0, Partial: 1, Complete: 2, Resolved: 3 };

/* The timed, dose-dependent MH rule used by the 3D room's crisis drill. Every number is labelled in
   crisis-sim/docs/crisis-recovery.md (sourced / engineering assumption / needs faculty judgement). */
export const MH_PILOT_PROFILE = Object.freeze({
  id: 'mh-pilot-2026-11',
  startSeverity: 0.05,          // engineering assumption (kept from the console's gradual onset)
  riseRatePerSec: 0.003,        // engineering assumption: untreated, full severity about 5 min after onset
  vco2Gain: 2.5,                // engineering assumption: CO2 production up to 3.5 x resting (no open source found for a multiple)
  resistanceGain: 0.4,          // engineering assumption (kept)
  hrGain: 30,                   // engineering assumption (kept)
  heatRatePerSec: 0.004,        // 1.2 C per 5 min at full severity; inside "1-2 C every five minutes" (Rosenberg 2015, doi:10.1186/s13023-015-0310-1)
  maxHeatLoadC: 6,              // engineering assumption (was 4)
  dantroleneThreshold: 0.3,     // engineering assumption, needs faculty judgement: no effect below about 0.75 mg/kg on board
  dantroleneFull: 0.7,          // engineering assumption, needs faculty judgement: full effect at the level a 2.5 mg/kg bolus reaches in about 4 min (a cumulative 2 mg/kg also reaches it)
  triggerOnFactor: 0.5,         // engineering assumption, needs faculty judgement: with the volatile still delivered dantrolene has half its effect, so a full dose still controls the crisis but takes about three times as long (0.4, used on 2026-11-23, made every dose end in arrest with the agent on: the sensitivity grid showed that)
  resolveRatePerSec: 0.005,     // engineering assumption, needs faculty judgement: full-effect fall from 1.0 to 0.1 in 3 min
  recoveryRatePerSec: 0.001,    // engineering assumption: the last 0.1 of severity clears in under 2 min
  passiveCoolPerSec: 0.0003,    // engineering assumption: about 1 C per 55 min without active cooling
  coolingRatePerSec: 0.0014,    // 2.5 C per 30 min: cold intravenous saline in volunteers (Rajek 2000, as quoted by MHAUS 2018)
  dantroleneHalfLifeMin: 360,   // sourced range, midpoint chosen: "between 4 to 8 hours" (Dantrium and Revonto labels). 0 keeps the engine's own constant (about 87 min)
  failSeverity: 0.5, failAfterSec: 1800,      // engineering assumption (kept): arrest after 30 min above half severity
});
/* The timed, dose- and route-dependent anaphylaxis rule used by the 3D room's drill. Before it, any dose of epinephrine
   reversed the reaction within a minute and an untreated patient arrested 3.5 minutes after onset. Every number is
   labelled in crisis-sim/docs/crisis-recovery.md. Epinephrine is read as its plasma level, in the engine's own unit:
   1.0 is what 50 mcg IV gives a 70 kg adult at the moment of injection; it then falls with a 4.6 minute half-life
   (FDA label: "effective half-life of < 5 minutes"). */
export const ANAPHYLAXIS_PILOT_PROFILE = Object.freeze({
  id: 'anaphylaxis-pilot-2026-11',
  grade: 3,                     // Garvey 2019 Table 1: 2 = moderate multi-organ involvement, 3 = life-threatening
  startSeverity: 0.03,          // engineering assumption: it begins small, so the first signs build over a minute rather than jumping
  riseRatePerSec: 0.005,        // grade 3. engineering assumption, needs faculty judgement: full severity about 3 min after onset
  ceiling: 1,                   // grade 3. Grade 2 uses 0.45 and half the rise rate (GRADE_2 below)
  exposureDecayStoppedPerSec: 0.004,   // engineering assumption: once the trigger is stopped its drive falls to a fifth in about 3.5 min
  exposureDecayPerSec: 0.0005,  // engineering assumption: never stopped, the drive lasts about half an hour
  waneRatePerSec: 0.0006,       // engineering assumption: with the trigger's drive gone the reaction settles by itself over 15 to 30 min
  epiThreshold: 0.3,            // engineering assumption, needs faculty judgement: no reversal below this plasma level (20 mcg IV reaches 0.4 for a moment)
  epiFull: 1.5,                 // engineering assumption, needs faculty judgement: full reversal at this level (100 mcg IV reaches 2.0; 50 mcg reaches 1.0, a partial effect)
  resolveRatePerSec: 0.008,     // engineering assumption: at full effect, severity 1.0 to 0.1 in about 2 min
  resolvedBelow: 0.1, resolvedExposureBelow: 0.2,      // engineering assumption: it counts as over only when the trigger's drive has gone too; until then it comes back as epinephrine wears off
  svrFloor: 0.45, shuntGain: 0.3, resistanceGain: 1.5, hrGain: 40,      // engineering assumptions (shunt was 0.5 in the original rule)
  leakPerSec: 0.0006, volumeFloor: 0.65,      // engineering assumption: up to 35 % of blood volume lost from the circulation over about 10 min at full severity
  failMapBelow: 45, failAfterSec: 480,        // engineering assumption, needs faculty judgement: arrest after 8 min of mean pressure under 45 mmHg
  imAbsorbPerMin: 0.105,        // sourced (abstract, children): intramuscular peak "at a mean time of 8 +/- 2 minutes" (Simons 1998, PMID 9449498)
  imEffectFraction: 0.5,        // engineering assumption, needs faculty judgement: the share of an intramuscular dose that counts, in this one-compartment model, against an intravenous bolus
  imPerfusionFloor: 0.5,        // engineering assumption: absorption from muscle slows with the mean pressure, to no less than half
});
const ANAPHYLAXIS_GRADE_2 = Object.freeze({ grade: 2, ceiling: 0.45, riseRatePerSec: 0.0025 });
function normalizeAnaphylaxisProfile(profile) {
  const given = profile === true ? {} : profile, out = { ...ANAPHYLAXIS_PILOT_PROFILE, ...(given.grade === 2 ? ANAPHYLAXIS_GRADE_2 : {}), ...given };
  if (out.grade !== 2 && out.grade !== 3) throw new RangeError('Anaphylaxis profile: grade must be 2 or 3');
  for (const [k, v] of Object.entries(out)) if (k !== 'id' && !(Number.isFinite(v) && v >= 0)) throw new RangeError(`Anaphylaxis profile: ${k} must be a nonnegative number`);
  if (!(out.epiFull > out.epiThreshold)) throw new RangeError('Anaphylaxis profile: epiFull must exceed epiThreshold');
  return Object.freeze(out);
}
const MH_RECOVERY_DEFAULTS = Object.freeze({ recoveryRatePerSec: 0.001, passiveCoolPerSec: 0.0003, coolingRatePerSec: 0.05 });
function normalizeMhProfile(profile) {
  const out = { ...MH_PILOT_PROFILE, ...(profile === true ? {} : profile) };
  for (const [k, v] of Object.entries(out)) if (k !== 'id' && !(Number.isFinite(v) && v >= 0)) throw new RangeError(`MH profile: ${k} must be a nonnegative number`);
  if (!(out.dantroleneFull > out.dantroleneThreshold)) throw new RangeError('MH profile: dantroleneFull must exceed dantroleneThreshold');
  return Object.freeze(out);
}
const administrativePreconditioningCapabilities = new WeakMap();

function requireAdministrativePreconditioningCapability(manager, capability) {
  if (!administrativePreconditioningCapabilities.has(manager)
    || administrativePreconditioningCapabilities.get(manager) !== capability) {
    throw new Error('Administrative preconditioning capability is not authorized');
  }
}

export class ScenarioManager {
  constructor(administrativePreconditioningCapability = null) {
    if ((typeof administrativePreconditioningCapability === 'object'
      && administrativePreconditioningCapability !== null)
      || typeof administrativePreconditioningCapability === 'function') {
      administrativePreconditioningCapabilities.set(
        this,
        administrativePreconditioningCapability,
      );
    }
    this.patient = null;
    this.drugSystem = null;
    this.lidocaineSystem = null;
    this.neuraxialSystem = null;
    this.ventilator = null;
    this.airwayProcedure = null;
    this.alarmSystem = null;

    this.activeScenario = null;
    this.state = ScenarioState.NotLoaded;
    this.elapsedTime = 0;
    this.scenarioSpeed = 1;
    this.currentScore = 0;
    this.maxPossibleScore = 0;

    this.eventLog = [];
    this.activePrompts = [];
    this.feedbackMessage = '';
    this.feedbackTimer = 0;

    this._firedEvents = new Set();
    this._completedChecks = new Set();
    this._studentActions = new Map();

    this.drivenExternally = false;
    this.rng = null;
    this.seed = 12345;

    this.run = null;
    this.actionLog = new ActionLogger();
    this.scoring = null;
    this.lastResult = null;
    this.onDebriefReady = null;
    this.onScoreChanged = null;

    this._transitions = [];
    this._deadlines = [];
    this._airwayEventCursor = 0;

    this._cpapUntil = 0; this._jawThrustUntil = 0; this._coolingUntil = 0;
    this._allergenStopped = false;
    this._spasm = SpasmStage.None;

    this._mhActive = false; this._anaphylaxisActive = false; this._bronchoActive = false; this._opioidActive = false;
    this._sympActive = false; this._sympSeverity = 0; this._sympRising = false; this._mhHeatRate = f(0.02); this._mhPeak = 0;
    this._mhSeverity = 0; this._anaphylaxisSeverity = 0; this._bronchoSeverity = 0; this._opioidSeverity = 0;
    this._mhFailTimer = 0; this._anaphylaxisFailTimer = 0; this._bronchoFailTimer = 0; this._opioidFailTimer = 0;
    this._naloxoneSurgeActive = false; this._naloxoneSurge = 0;
    this._restingVco2 = 200;
    // Pilot additions (2026-11). All off by default, so the frozen C# parity fixtures are untouched; SimRunner switches
    // crisisRecovery on for everything it drives. See crisis-sim/docs/crisis-recovery.md.
    this.crisisRecovery = false;      // true: a resolved crisis returns its drivers to baseline; an arrest is a real arrest state
    this._mhProfile = null;           // null: the original MH rule; an object: the timed, dose-dependent rule (MH_PILOT_PROFILE)
    this._mhRecovering = false; this._coolingOn = false; this._arrested = false;
    this._anaProfile = null; this._anaExposure = 1; this._anaPeak = 0; this._anaEpiEffect = 0;      // null: the original anaphylaxis rule

    this._hemorrhageActive = false; this._bleedingControlled = false;
    this._hemorrhageFailTimer = 0; this._lastHemorrhageClass = -1;
    this._lidocaineToxicityCursor = 0;
    this._administrativePreconditioningEligible = false;
    this._administrativePreconditioningEventLogLength = null;
  }

  // ── loading ──────────────────────────────────────────────────────────
  loadDefinition(def) {
    if (def == null) return;
    this.activeScenario = def;
    this.resetScenario();
    this.setState(ScenarioState.Ready);
  }

  // load a raw parsed scenario object (clones + normalizes, as C# re-parses)
  loadRaw(rawObj) {
    const def = normalize(JSON.parse(JSON.stringify(rawObj)));
    this.loadDefinition(def);
  }

  // ── control ──────────────────────────────────────────────────────────
  startScenario() {
    if (this.activeScenario == null || this.state === ScenarioState.Running) return;
    this.resetScenario();
    this.applyPatientProfile();
    this.applyStartingSetup();
    this.applyAirwayPlan();
    this.run = new ScenarioRunState();
    this.run.scenarioId = this.activeScenario.id;
    this.run.startedAtSim = 0;
    this.actionLog.clear();
    this.scoring = new ScenarioScoring(this.activeScenario, this.run, this.actionLog);
    this.scoring.onFeedback = (msg, ok) => this.setFeedback(msg, ok);
    this.maxPossibleScore = this.assessmentMaxPossibleScore()
      + this.scoring.MaxExpectedPoints;
    this._administrativePreconditioningEligible = false;
    this.setState(ScenarioState.Running);
    this.logEvent(`Scenario started: ${this.activeScenario.title}`);
  }

  pauseScenario() {
    if (this.state === ScenarioState.Running) {
      this._administrativePreconditioningEligible = false;
      this.setState(ScenarioState.Paused);
      this.logEvent('Scenario paused');
    }
  }

  resumeScenario() {
    if (this.state === ScenarioState.Paused) {
      this._administrativePreconditioningEligible = false;
      this.setState(ScenarioState.Running);
      this.logEvent('Scenario resumed');
    }
  }

  beginAdministrativePreconditioning(capability) {
    requireAdministrativePreconditioningCapability(this, capability);
    const pristine = this.state === ScenarioState.Running
      && this.elapsedTime === 0
      && this.currentScore === 0
      && this._firedEvents.size === 0
      && this._completedChecks.size === 0
      && this._studentActions.size === 0
      && this._transitions.length === 0
      && this._deadlines.length === 0
      && this.activePrompts.length === 0
      && this.actionLog.entries.length === 0
      && (this.run?.firedTriggers.size ?? 0) === 0
      && (this.airwayProcedure?.eventCount ?? 0) === 0
      && !this._mhActive && !this._anaphylaxisActive && !this._bronchoActive
      && !this._opioidActive && !this._sympActive && !this._hemorrhageActive
      && !this._naloxoneSurgeActive && this._spasm === SpasmStage.None;
    if (!pristine) {
      throw new Error('Administrative preconditioning requires a pristine elapsed-t=0 scenario');
    }
    this._administrativePreconditioningEligible = true;
    this._administrativePreconditioningEventLogLength = this.eventLog.length;
    this.setState(ScenarioState.Paused);
    return { scenarioId: this.activeScenario.id, elapsedTime: 0 };
  }

  /**
   * Rebase a paused, administratively preconditioned case to learner t=0
   * without resetting its already-derived physiology. This is intentionally
   * narrower than resetScenario(): setup state stays intact, while every
   * learner-visible scenario clock, event cursor, score, and log is fresh.
   */
  rebaseLearnerRun(capability) {
    requireAdministrativePreconditioningCapability(this, capability);
    if (this.activeScenario == null) throw new Error('Cannot rebase without an active scenario');
    const stillPristine = this._administrativePreconditioningEligible
      && this.state === ScenarioState.Paused
      && this.elapsedTime === 0
      && this.currentScore === 0
      && this._firedEvents.size === 0
      && this._completedChecks.size === 0
      && this._studentActions.size === 0
      && this._transitions.length === 0
      && this._deadlines.length === 0
      && this.activePrompts.length === 0
      && this.actionLog.entries.length === 0
      && (this.run?.firedTriggers.size ?? 0) === 0
      && (this.airwayProcedure?.eventCount ?? 0) === 0
      && this.eventLog.length === this._administrativePreconditioningEventLogLength
      && !this._mhActive && !this._anaphylaxisActive && !this._bronchoActive
      && !this._opioidActive && !this._sympActive && !this._hemorrhageActive
      && !this._naloxoneSurgeActive && this._spasm === SpasmStage.None;
    if (!stillPristine) {
      throw new Error('Scenario is not eligible for administrative learner-time rebase');
    }
    this._administrativePreconditioningEligible = false;
    this._administrativePreconditioningEventLogLength = null;

    this.elapsedTime = 0;
    this.currentScore = 0;
    this._firedEvents.clear();
    this._completedChecks.clear();
    this._studentActions.clear();
    this._transitions = [];
    this._deadlines = [];
    this._airwayEventCursor = 0;
    this.eventLog = [];
    this.activePrompts = [];
    this.feedbackMessage = '';
    this.feedbackTimer = 0;

    this.run = new ScenarioRunState();
    this.run.scenarioId = this.activeScenario.id;
    this.run.startedAtSim = 0;
    this.actionLog.clear();
    this.scoring = new ScenarioScoring(this.activeScenario, this.run, this.actionLog);
    this.scoring.onFeedback = (msg, ok) => this.setFeedback(msg, ok);
    this.maxPossibleScore = this.assessmentMaxPossibleScore()
      + this.scoring.MaxExpectedPoints;
    this.lastResult = null;
    this.setState(ScenarioState.Running);
    return { scenarioId: this.activeScenario.id, elapsedTime: this.elapsedTime };
  }

  resetScenario() {
    this.elapsedTime = 0;
    this.currentScore = 0;
    this._firedEvents.clear();
    this._completedChecks.clear();
    this._studentActions.clear();
    this._transitions = [];
    this._deadlines = [];
    this._airwayEventCursor = 0;
    this._cpapUntil = 0; this._jawThrustUntil = 0; this._coolingUntil = 0;
    this._allergenStopped = false;
    this._spasm = SpasmStage.None;
    this._mhActive = false; this._anaphylaxisActive = false; this._bronchoActive = false; this._opioidActive = false;
    this._sympActive = false; this._sympSeverity = 0; this._sympRising = false; this._mhHeatRate = f(0.02); this._mhPeak = 0;
    this.run = null; this.scoring = null; this.lastResult = null;
    this.actionLog.clear();
    this._mhSeverity = 0; this._anaphylaxisSeverity = 0; this._bronchoSeverity = 0; this._opioidSeverity = 0;
    this._mhFailTimer = 0; this._anaphylaxisFailTimer = 0; this._bronchoFailTimer = 0; this._opioidFailTimer = 0;
    this._naloxoneSurgeActive = false; this._naloxoneSurge = 0;
    this._hemorrhageActive = false; this._bleedingControlled = false; this._hemorrhageFailTimer = 0; this._lastHemorrhageClass = -1;
    this._lidocaineToxicityCursor = 0;
    this._administrativePreconditioningEligible = false;
    this._administrativePreconditioningEventLogLength = null;
    this._restingVco2 = this.patient != null ? Max(120, mul(2.8, this.patient.weightKg)) : 200;
    this._mhProfile = null; this._mhRecovering = false; this._coolingOn = false; this._arrested = false; this._anaProfile = null; this._anaExposure = 1; this._anaPeak = 0; this._anaEpiEffect = 0;
    if (this.patient != null) { this.patient.circulatoryArrest = false; this.patient.heatAddsToAnesthesia = false; }
    if (this.drugSystem != null) this.drugSystem.dantroleneK10PerMin = null;
    this.eventLog = [];
    this.activePrompts = [];
    this.feedbackMessage = '';
    this.feedbackTimer = 0;

    this.maxPossibleScore = this.assessmentMaxPossibleScore();

    if (this.airwayProcedure != null) this.airwayProcedure.reset();
    if (this.patient != null) this.patient.resetToBaseline();
    if (this.drugSystem != null && this.drugSystem.resetReversalState) this.drugSystem.resetReversalState();
    if (this.lidocaineSystem != null && this.lidocaineSystem.reset) this.lidocaineSystem.reset();
    this.setState(this.activeScenario != null ? ScenarioState.Ready : ScenarioState.NotLoaded);
  }

  // ── student actions ──────────────────────────────────────────────────
  recordStudentAction(actionName) {
    this._administrativePreconditioningEligible = false;
    const canonical = ActionCatalog.canonical(actionName);
    if (canonical === 'intubate' && this.activeScenario?.airwayPlan != null
      && this.airwayProcedure != null) {
      const result = this.airwayProcedure.attemptIntubation();
      this.processAirwayProcedureEvents();
      if (!result.ok) this.logEvent(`Intubation attempt rejected: ${result.reason}`);
      return result;
    }

    this._studentActions.set(actionName, this.elapsedTime);
    this.logEvent(`Student action: ${actionName} at ${this.formatTime(this.elapsedTime)}`);
    this.applyActionPhysiology(actionName);
    this.checkAssessments(actionName);

    if (this.run != null) {
      this.run.markTrigger(canonical, this.elapsedTime);
      if (canonical === 'intubate') {
        this.run.intubatedAtSec = this.elapsedTime;
        this.run.markTrigger('intubation_successful', this.elapsedTime);
      }
      if (canonical === 'confirm_etco2') this.run.etco2Confirmed = true;
    }
    let delta = 0; let cls = ActionClass.Neutral; let fb = '';
    if (this.scoring != null) {
      ({ delta, cls, feedback: fb } = this.scoring.evaluate(canonical, this.elapsedTime));
      if (delta !== 0) {
        this.currentScore += delta;
        if (this.onScoreChanged) this.onScoreChanged(this.currentScore, this.maxPossibleScore);
      }
    }
    const dk = ActionCatalog.isDrugKey(canonical);
    this.actionLog.record(this.elapsedTime, actionName, canonical, this.patient, cls, delta, fb, dk.ok ? dk.drug : null);
    this.processTriggeredEvents(canonical);
    return undefined;
  }

  processAirwayProcedureEvents() {
    if (this.airwayProcedure == null) return;
    const events = this.airwayProcedure.eventsSince(this._airwayEventCursor);
    this._airwayEventCursor += events.length;
    for (const event of events) {
      let delta = 0;
      let cls = ActionClass.Neutral;
      let feedback = '';

      if (event.type === 'intubation_attempt_succeeded' && this.run != null) {
        this._studentActions.set('Intubate', event.tSec);
        this.run.intubatedAtSec = event.tSec;
        this.run.markTrigger('intubate', event.tSec);
        this.run.markTrigger('intubation_successful', event.tSec);
        this.checkAssessments('Intubate');
        if (this.scoring != null) {
          ({ delta, cls, feedback } = this.scoring.evaluate('intubate', event.tSec));
          if (delta !== 0) {
            this.currentScore += delta;
            if (this.onScoreChanged) this.onScoreChanged(this.currentScore, this.maxPossibleScore);
          }
        }
        this.processTriggeredEvents('intubate');
        this.processTriggeredEvents('intubation_successful');
      }

      this.actionLog.record(
        event.tSec,
        event.type,
        event.type,
        this.patient,
        cls,
        delta,
        feedback,
        null,
        0,
        event.meta,
      );
      this.logEvent(`${event.type} at ${this.formatTime(event.tSec)}`);
    }
  }

  recordDrugAction(drugName, doseMg) {
    if (this.drugSystem != null && doseMg > 0) this.drugSystem.administerBolus(drugName, doseMg);
    this.recordStudentAction(`Give${drugName}`);
    if (this.actionLog.entries.length > 0) this.actionLog.entries[this.actionLog.entries.length - 1].doseMg = doseMg;
  }

  processTriggeredEvents(canonicalKey) {
    if (this.activeScenario == null || !canonicalKey) return;
    for (let i = 0; i < this.activeScenario.events.length; i++) {
      if (this._firedEvents.has(i)) continue;
      const evt = this.activeScenario.events[i];
      if (!evt.trigger || evt.trigger !== canonicalKey) continue;
      this._firedEvents.add(i);
      this.processEvent(evt, i);
    }
  }

  applyActionPhysiology(action) {
    if (this.tryAdministerDrug(action)) return;

    switch (action) {
      case 'PreOxygenate':
      case 'SetFiO2_100':
      case 'FiO2_100':
      case 'IncreaseFiO2':
      case 'GiveOxygen':
      case 'SupplementalO2':
        if (this.ventilator != null) { this.ventilator.o2FlowLPerMin = 10; this.ventilator.airFlowLPerMin = 0; this.ventilator.setFiO2 = 1; }
        break;
      case 'CPAP':
      case 'PositivePresure':
        this._cpapUntil = f(this.elapsedTime + 30);
        if (this.ventilator != null) { this.ventilator.o2FlowLPerMin = 10; this.ventilator.setFiO2 = 1; }
        break;
      case 'JawThrust':
      case 'AirwayManeuver':
        this._jawThrustUntil = f(this.elapsedTime + 30);
        break;
      case 'Intubate':
      case 'PlaceETT':
        if (this.patient != null) {
          this.patient.transitionAirwayDevice(AirwayDevice.Intubated);
          this.patient.airwayPatency = 1;
        }
        if (this.ventilator != null) this.ventilator.setMode(VentMode.VCV);
        break;
      case 'StopVolatile':
      case 'StopSevoflurane':
      case 'TurnOffAgent':
        if (this.ventilator != null) this.ventilator.vaporizerDial = 0;
        break;
      case 'ReduceVolatile':
      case 'DecreaseAgent':
      case 'DecreaseSevoflurane':
        if (this.ventilator != null) this.ventilator.vaporizerDial = Max(0, sub(this.ventilator.vaporizerDial, 1));
        break;
      case 'DeependAnesthesia':
      case 'IncreaseSevoflurane':
      case 'IncreaseAgent':
        if (this.ventilator != null) this.ventilator.vaporizerDial = f(this.ventilator.vaporizerDial + 1.5);
        break;
      case 'Hyperventilate':
      case 'IncreaseVentilation':
      case 'IncreaseMV':
        if (this.ventilator != null) this.ventilator.setRespiratoryRate = Min(30, this.ventilator.setRespiratoryRate + 10);
        break;
      case 'ActiveCooling':
      case 'IcePacks':
      case 'CoolPatient':
        this._coolingUntil = f(this.elapsedTime + 60);
        break;
      case 'StopAntibiotic':
      case 'StopInfusion':
      case 'StopCausativeAgent':
      case 'StopAllergen':
        this._allergenStopped = true;
        break;
      case 'GiveFluid':
      case 'FluidBolus':
      case 'Crystalloid':
        if (this.patient != null) this.patient.bloodVolumeFraction = Min(1.1, add(this.patient.bloodVolumeFraction, 0.15));
        break;
      case 'GiveBlood':
      case 'Transfuse':
      case 'BloodProducts':
        if (this.patient != null) this.patient.bloodVolumeFraction = Min(1.1, add(this.patient.bloodVolumeFraction, 0.20));
        break;
      case 'SourceControl':
      case 'ControlBleeding':
      case 'ControlHemorrhage':
      case 'Hemostasis':
        this._bleedingControlled = true;
        break;
      case 'GiveLipid':
      case 'LipidEmulsion':
      case 'Intralipid':
      case 'LipidRescue':
        if (this.lidocaineSystem != null) this.lidocaineSystem.giveLipidBolus();
        break;
      case 'GiveEpinephrineACLS':
      case 'EpinephrineFullDose':
      case 'HighDoseEpi':
        if (this.drugSystem != null) this.drugSystem.administerBolus('Epinephrine', 1.0);
        break;
      default: break;
    }
  }

  tryAdministerDrug(action) {
    if (this.drugSystem == null) return false;
    const a = action.startsWith('Give') ? action.substring(4) : action;
    switch (a) {
      case 'Propofol': this.drugSystem.administerWeightBasedBolus('Propofol', 2); return true;
      case 'Fentanyl': this.drugSystem.administerWeightBasedBolus('Fentanyl', f(0.002)); return true;
      case 'Rocuronium': this.drugSystem.administerWeightBasedBolus('Rocuronium', f(0.6)); return true;
      case 'Succinylcholine': this.drugSystem.administerWeightBasedBolus('Succinylcholine', 1.0); return true;
      case 'Midazolam': this.drugSystem.administerWeightBasedBolus('Midazolam', f(0.03)); return true;
      case 'Ephedrine': this.drugSystem.administerBolus('Ephedrine', 10); return true;
      case 'Phenylephrine': this.drugSystem.administerBolus('Phenylephrine', f(0.1)); return true;
      case 'Glycopyrrolate': this.drugSystem.administerBolus('Glycopyrrolate', f(0.2)); return true;
      case 'Epinephrine':
      case 'Adrenaline': this.drugSystem.administerBolus('Epinephrine', f(0.05)); return true;
      case 'Dantrolene': this.drugSystem.administerWeightBasedBolus('Dantrolene', 2.5); return true;
      case 'Naloxone':
      case 'Narcan':
      case 'NaloxoneTitrated': this.drugSystem.administerBolus('Naloxone', f(0.04)); return true;
      case 'NaloxoneFull':
      case 'NaloxoneSlam': this.drugSystem.administerBolus('Naloxone', f(0.4)); return true;
      case 'Atropine': this.drugSystem.administerBolus('Atropine', this.atropineDose()); return true;
      case 'Albuterol':
      case 'Bronchodilator':
      case 'MDI': this.drugSystem.administerBolus('Albuterol', 1); return true;
      default: return false;
    }
  }

  atropineDose() {
    if (this.patient == null) return 0.5;
    if (this.patient.ageYears < 12) return Clamp(f(0.02) * this.patient.weightKg, 0.1, 0.5);
    return Max(0.1, 0.5);
  }

  // ── tick ─────────────────────────────────────────────────────────────
  tick(dt) {
    if (dt <= 0) return;
    if (this.feedbackTimer > 0) {
      this.feedbackTimer = f(this.feedbackTimer - dt);
      if (this.feedbackTimer <= 0) this.feedbackMessage = '';
    }
    if (this.state !== ScenarioState.Running || this.activeScenario == null) return;

    this.elapsedTime = f(this.elapsedTime + dt * this.scenarioSpeed);
    this.processAirwayProcedureEvents();

    for (let i = 0; i < this.activeScenario.events.length; i++) {
      if (this._firedEvents.has(i)) continue;
      const evt = this.activeScenario.events[i];
      if (this.elapsedTime >= evt.triggerTimeSeconds) {
        this._firedEvents.add(i);
        this.processEvent(evt, i);
      }
    }

    this.advanceTransitions(dt);
    this.advanceDeadlines(dt);
    this.advanceComplications(dt);

    if (this.scoring != null) {
      const condDelta = this.scoring.tickConditions(this.patient, this.elapsedTime, dt);
      if (condDelta !== 0) {
        this.currentScore += condDelta;
        if (this.onScoreChanged) this.onScoreChanged(this.currentScore, this.maxPossibleScore);
      }
    }

    if (this.activeScenario.maxDurationSeconds > 0 && this.elapsedTime >= this.activeScenario.maxDurationSeconds) {
      this.completeScenario();
    }
  }

  processEvent(evt, index) {
    this._administrativePreconditioningEligible = false;
    switch (evt.type) {
      case ScenarioEventType.VitalChange:
        if (evt.changes != null && evt.changes.length > 0 && this.patient != null) {
          for (const ch of evt.changes) {
            switch ((ch.vital || '').toLowerCase()) {
              case 'hr': evt.targetHR = f(this.patient.heartRate + ch.delta); break;
              case 'sbp': evt.targetSystolic = f(this.patient.systolicBP + ch.delta); break;
              case 'dbp': evt.targetDiastolic = f(this.patient.diastolicBP + ch.delta); break;
              case 'spo2': evt.targetSpO2 = Clamp(this.patient.spO2 + ch.delta, 1, 100); break;
              case 'etco2': evt.targetEtCO2 = Max(0, this.patient.etCO2 + ch.delta); break;
              case 'rr': evt.targetRR = Max(0, this.patient.respiratoryRate + ch.delta); break;
              case 'tempc': evt.targetTemp = f(this.patient.temperature + ch.delta); break;
              default: break;
            }
          }
          if (!(evt.transitionSeconds > 0)) evt.transitionSeconds = Max(1, evt.durationSec);
          if (this.run) this.run.noteInsult(this.elapsedTime);
        }
        this.applyVitalChange(evt);
        break;
      case ScenarioEventType.Complication:
        this.applyComplication(evt);
        if (this.run) this.run.noteInsult(this.elapsedTime);
        break;
      case ScenarioEventType.Prompt:
        this.showPrompt(evt.promptText);
        break;
      case ScenarioEventType.Assessment:
        if (!this.tryCompleteFromHistory(index, evt) && evt.deadlineSeconds > 0) {
          this._deadlines.push({ index, evt, remaining: evt.deadlineSeconds });
        }
        break;
      case ScenarioEventType.DrugEffect:
        this.applyDrugEffect(evt);
        break;
      case ScenarioEventType.VentilatorChange:
        this.applyVentilatorChange(evt);
        break;
      default: break;
    }
    this.logEvent(`[${this.formatTime(this.elapsedTime)}] ${evt.type}: ${evt.description}`);
  }

  applyVitalChange(evt) {
    if (this.patient == null) return;
    this._transitions.push({
      evt,
      elapsed: 0,
      startHR: this.patient.baselineHR,
      startSys: this.patient.baselineSystolic,
      startDia: this.patient.baselineDiastolic,
      startSpO2: this.patient.baselineSpO2,
      startRR: this.patient.baselineRR,
      startTemp: this.patient.baselineTemp,
      startEtCO2: this.patient.baselineEtCO2,
    });
  }

  advanceTransitions(dt) {
    for (let i = this._transitions.length - 1; i >= 0; i--) {
      const tr = this._transitions[i];
      const evt = tr.evt;
      const duration = Max(evt.transitionSeconds, 1);
      tr.elapsed = f(tr.elapsed + dt);
      const t = Clamp01(tr.elapsed / duration);
      const s = f(t * t * (3 - 2 * t));

      if (evt.targetHR > 0) this.patient.baselineHR = Lerp(tr.startHR, evt.targetHR, s);
      if (evt.targetSystolic > 0) this.patient.baselineSystolic = Lerp(tr.startSys, evt.targetSystolic, s);
      if (evt.targetDiastolic > 0) this.patient.baselineDiastolic = Lerp(tr.startDia, evt.targetDiastolic, s);
      if (evt.targetSpO2 > 0) this.patient.baselineSpO2 = Lerp(tr.startSpO2, evt.targetSpO2, s);
      if (evt.targetRR > 0) this.patient.baselineRR = Lerp(tr.startRR, evt.targetRR, s);
      if (evt.targetTemp > 0) this.patient.baselineTemp = Lerp(tr.startTemp, evt.targetTemp, s);
      if (evt.targetEtCO2 > 0) this.patient.baselineEtCO2 = Lerp(tr.startEtCO2, evt.targetEtCO2, s);

      if (t >= 1) this._transitions.splice(i, 1);
    }
  }

  /* evt.onset 'gradual' (live console injections): the complication builds
     over minutes, the way it does in a patient, instead of starting at full
     severity. Scenario files keep the original abrupt onset (and the frozen
     C# fixtures with it).
     - MH: severity starts at 0.05 and climbs at the existing 0.003/s
       (full in about 5 min); heat builds at about 0.25 C/min at full
       severity instead of over 1 C/min.
     - Anaphylaxis and bronchospasm: start at 0.4 and climb at the existing
       0.002/s untreated (full in about 5 min).
     - High spinal: sympathectomy builds over about 2 min, then recedes. */
  applyComplication(evt) {
    this._administrativePreconditioningEligible = false;
    if (this.patient == null) return;
    const gradual = evt.onset === 'gradual';
    switch (evt.complicationType) {
      case 'Bronchospasm':
        this._bronchoActive = true; this._bronchoSeverity = gradual ? f(0.4) : 1;
        this.showPrompt('COMPLICATION: Rising peak airway pressure, wheeze, SpO2 falling.');
        break;
      case 'HighSpinal':
      case 'Sympathectomy':
        // With a spinal on record the event is not scripted: the block that exists is taken upward and the pressure, the heart
        // rate and the breathing follow from its height (sim/neuraxialSystem.js). With no spinal given there is no level to
        // drive, and the original scripted fall in tone runs, logged as scripted.
        if (evt.complicationType === 'HighSpinal' && this.neuraxialSystem != null && this.neuraxialSystem.hasIntrathecalBlock) {
          this.neuraxialSystem.forceCephaladSpread({ toLevel: evt.toLevel || 'C5', overMin: gradual ? 3 : 0.5 });
          this.logEvent('high_spinal_block_height_driven');
          break;
        }
        this._sympActive = true; this._sympSeverity = gradual ? f(0.2) : 1; this._sympRising = gradual;
        break;
      case 'Anaphylaxis':
        this._anaphylaxisActive = true; this._anaphylaxisSeverity = gradual ? f(0.4) : 1; this._anaphylaxisFailTimer = 0;
        this._anaProfile = evt.profile ? normalizeAnaphylaxisProfile(evt.profile) : null; this._anaExposure = 1; this._anaPeak = 0; this._anaEpiEffect = 0;
        if (this._anaProfile) this._anaphylaxisSeverity = f(this._anaProfile.startSeverity);
        this.showPrompt('COMPLICATION: Cardiovascular collapse, tachycardia, bronchospasm, rash.');
        break;
      case 'MalignantHyperthermia':
        this._mhActive = true; this._mhPeak = 0; this._mhSeverity = gradual ? f(0.05) : 1; this._mhHeatRate = gradual ? f(0.004) : f(0.02);
        this._mhRecovering = false; this._mhFailTimer = 0;
        this._mhProfile = evt.profile ? normalizeMhProfile(evt.profile) : null;
        if (this._mhProfile) { this._mhSeverity = f(this._mhProfile.startSeverity); this._mhHeatRate = f(this._mhProfile.heatRatePerSec); this.patient.heatAddsToAnesthesia = true;
          if (this.drugSystem != null) this.drugSystem.dantroleneK10PerMin = this._mhProfile.dantroleneHalfLifeMin > 0 ? Math.LN2 / this._mhProfile.dantroleneHalfLifeMin : null; }
        this.showPrompt('COMPLICATION: EtCO2 rising despite ventilation, tachycardia, rigidity.');
        break;
      case 'OpioidRespDepression':
      case 'OpioidInducedRespiratoryDepression':
        this._opioidActive = true; this._opioidSeverity = 1;
        this.showPrompt('COMPLICATION: Increasing sedation and hypopnea, SpO2 falling, CO2 rising.');
        break;
      case 'Hemorrhage':
        this._hemorrhageActive = true; this._bleedingControlled = false; this._lastHemorrhageClass = -1;
        this.showPrompt('COMPLICATION: Ongoing surgical hemorrhage. Estimated blood loss rising.');
        break;
      case 'Laryngospasm':
        this._spasm = SpasmStage.Complete;
        this.patient.airwayPatency = 0.05;
        this.showPrompt('COMPLICATION: Complete airway obstruction, stridor then silent chest. SpO2 falling.');
        break;
      case 'LocalAnestheticToxicity':
        if (this.lidocaineSystem != null) {
          this.lidocaineSystem.injectToxicExposure({ targetPlasmaMcgMl: 10 });
          this.logEvent('last_exposure_injected');
        }
        this.showPrompt('COMPLICATION: Perioral numbness, tinnitus, metallic taste, agitation — rising local anesthetic level.');
        break;
      case 'TensionPneumothorax':
        this.patient.shuntFraction = 0.4;
        this.patient.svrFactor = 0.55;
        this.patient.airwayResistanceFactor = 3;
        this.patient.hrComplicationOffset = 35;
        this.showPrompt('COMPLICATION: Desaturation, hypotension, high airway pressures, absent breath sounds left.');
        break;
      case 'VentricularFibrillation':
        this.patient.explicitVentricularFibrillation = true;
        this.patient.hrComplicationOffset = -this.patient.baselineHR;
        this.patient.svrFactor = 0;
        this.patient.shuntFraction = 0.9;
        this.showPrompt('CARDIAC ARREST: Ventricular fibrillation, no pulse.');
        break;
      default:
        this.showPrompt(`COMPLICATION: ${evt.description}`);
        break;
    }
  }

  advanceComplications(dt) {
    this.advanceSympathectomy(dt);
    this.advanceMH(dt);
    this.advanceAnaphylaxis(dt);
    this.advanceBronchospasm(dt);
    this.advanceOpioid(dt);
    this.advanceLaryngospasm(dt);
    this.advanceHemorrhage(dt);
    this.observeLidocaineToxicity();
  }

  advanceSympathectomy(dt) {
    if (!this._sympActive || this.patient == null) return;
    const p = this.patient;
    const pressor = f(p.phenylephrineCe + p.ephedrineCe + p.epinephrineCe);
    const recoveryPerSec = pressor > f(0.35) ? f(0.012) : f(0.0015);
    if (this._sympRising) {
      this._sympSeverity = Min(1, this._sympSeverity + f(0.007) * dt);
      if (this._sympSeverity >= 1 || pressor > f(0.35)) this._sympRising = false;
    } else {
      this._sympSeverity = Max(0, this._sympSeverity - recoveryPerSec * dt);
    }
    p.svrFactor = Lerp(1, 0.52, this._sympSeverity);
    p.hrComplicationOffset = f(-26 * this._sympSeverity);
    if (this._sympSeverity > 0.7) p.respiratoryDriveFactor = Min(p.respiratoryDriveFactor, 0.6);
    if (this._sympSeverity <= 0.02) {
      this._sympActive = false;
      p.svrFactor = 1; p.hrComplicationOffset = 0; p.respiratoryDriveFactor = 1;
      this.logEvent('High spinal resolving — hemodynamics recovering');
    }
  }

  advanceMH(dt) {
    if (!this._mhActive) { if (this._mhRecovering) this.advanceMhRecovery(dt); return; }
    const p = this.patient;
    const P = this._mhProfile;
    const triggerOff = this.ventilator == null || this.ventilator.vaporizerDial <= 0.01;
    let resolve;
    if (P) {
      // Timed, dose-dependent rule. Dantrolene does nothing below P.dantroleneThreshold, has its full effect at
      // P.dantroleneFull (engine units: 1.0 is the level a 2.5 mg/kg bolus reaches), and in between both slows the
      // rise and starts the fall. With the trigger agent still running its effect is multiplied by P.triggerOnFactor.
      const d = Clamp01((p.dantroleneCe - P.dantroleneThreshold) / (P.dantroleneFull - P.dantroleneThreshold));
      resolve = f(d * (triggerOff ? 1 : P.triggerOnFactor));
      this._mhSeverity = Clamp01(this._mhSeverity + (P.riseRatePerSec * (1 - resolve) - P.resolveRatePerSec * resolve) * dt);
    } else {
      const dantrolene = Clamp01(p.dantroleneCe / f(0.8));
      resolve = f(dantrolene * (triggerOff ? 1 : 0.5));
      if (resolve > f(0.01)) this._mhSeverity = Max(0, this._mhSeverity - resolve * f(0.025) * dt);
      else this._mhSeverity = Min(1, this._mhSeverity + f(0.003) * dt);
    }

    this.applyMhDrivers();

    const cooling = this.elapsedTime <= this._coolingUntil || this._coolingOn;
    const coolRate = P ? P.coolingRatePerSec : f(0.05);
    p.heatLoadC = Clamp(p.heatLoadC + (this._mhSeverity * (this._mhHeatRate ?? f(0.02)) - (cooling ? coolRate : 0)) * dt, 0, P ? P.maxHeatLoadC : 4);

    const failAbove = P ? P.failSeverity : 0.5, failAfter = P ? P.failAfterSec : 1800;
    if (this._mhSeverity > failAbove) this._mhFailTimer = f(this._mhFailTimer + dt);
    else this._mhFailTimer = Max(0, this._mhFailTimer - dt);
    if (this._mhFailTimer > failAfter) {
      this.arrest(); this.logEvent('MH FAILURE');
      if (this.crisisRecovery) { this._mhActive = false; this._mhRecovering = false; return; }      // an arrested patient is no longer an MH state machine
    }
    this._mhPeak = Max(this._mhPeak ?? 0, this._mhSeverity);
    // A gradual onset starts below the resolution line; only a crisis that
    // has actually built and then come down counts as resolved.
    if (this._mhSeverity < 0.1 && ((this._mhPeak ?? 1) >= f(0.2) || resolve > f(0.01))) {
      this._mhActive = false; this.logEvent('MH resolved'); this.setFeedback('MH controlled', true);
      if (this.crisisRecovery) this._mhRecovering = true;
    }
  }

  applyMhDrivers() {
    const p = this.patient, P = this._mhProfile;
    p.vco2MlMin = f(this._restingVco2 * (1 + (P ? P.vco2Gain : 2.5) * this._mhSeverity));
    p.airwayResistanceFactor = f(1 + (P ? P.resistanceGain : f(0.4)) * this._mhSeverity);
    p.hrComplicationOffset = f((P ? P.hrGain : 30) * this._mhSeverity);
  }

  /* After "MH resolved" (crisisRecovery only). Before this existed the machine simply stopped, leaving CO2 production 25 %
     above resting and the heat load in place for good. Now the residual severity keeps falling to zero (at the profile's
     recoveryRatePerSec, an explicit assumption), the drivers follow it, and the heat load falls passively (and faster
     with active cooling) until the patient is back at baseline. A second episode (recrudescence) is not modeled. */
  advanceMhRecovery(dt) {
    const p = this.patient, P = this._mhProfile ?? MH_RECOVERY_DEFAULTS;
    this._mhSeverity = Max(0, this._mhSeverity - P.recoveryRatePerSec * dt);
    this.applyMhDrivers();
    const cooling = this.elapsedTime <= this._coolingUntil || this._coolingOn;
    p.heatLoadC = Max(0, p.heatLoadC - (P.passiveCoolPerSec + (cooling ? P.coolingRatePerSec : 0)) * dt);
    if (this._mhSeverity <= 0 && p.heatLoadC <= 0) {
      this._mhRecovering = false;
      p.vco2MlMin = f(this._restingVco2); p.airwayResistanceFactor = 1; p.hrComplicationOffset = 0; p.heatLoadC = 0;
      this.logEvent('MH recovery complete: CO2 production and temperature back at baseline');
    }
  }

  /** Continuous active cooling, on or off (reached from SimRunner.setActiveCooling). It lowers the MH heat load only. */
  setCooling(on) { this._coolingOn = !!on; }

  /** Read only. */
  crisisState() {
    return {
      mh: { active: this._mhActive, recovering: this._mhRecovering, severity: this._mhSeverity, peak: this._mhPeak ?? 0, failTimerSec: this._mhFailTimer, profile: this._mhProfile ? this._mhProfile.id : 'original' },
      anaphylaxis: { active: this._anaphylaxisActive, severity: this._anaphylaxisSeverity, allergenStopped: this._allergenStopped, exposure: this._anaExposure ?? null, epinephrineEffect: this._anaEpiEffect ?? 0, peak: this._anaPeak ?? 0, failTimerSec: this._anaphylaxisFailTimer, grade: this._anaProfile ? this._anaProfile.grade : null, profile: this._anaProfile ? this._anaProfile.id : 'original' },
      cooling: this._coolingOn || this.elapsedTime <= this._coolingUntil,
      arrested: this._arrested,
    };
  }

  advanceAnaphylaxis(dt) {
    if (!this._anaphylaxisActive) return;
    const p = this.patient;
    if (this._anaProfile) return this.advanceAnaphylaxisTimed(dt);
    const epi = Clamp01(p.epinephrineCe / 0.6);
    const resolve = f(epi * 0.025 + (this._allergenStopped ? 0.003 : 0));
    if (resolve > 0.001) this._anaphylaxisSeverity = Max(0, this._anaphylaxisSeverity - resolve * dt);
    else this._anaphylaxisSeverity = Min(1, this._anaphylaxisSeverity + 0.002 * dt);

    p.svrFactor = Lerp(1, 0.45, this._anaphylaxisSeverity);
    p.shuntFraction = f(0.5 * this._anaphylaxisSeverity);
    p.airwayResistanceFactor = f(1 + 1.5 * this._anaphylaxisSeverity);
    p.hrComplicationOffset = f(40 * this._anaphylaxisSeverity);
    if (this._anaphylaxisSeverity > 0.3) {
      p.bloodVolumeFraction = Max(0.6, p.bloodVolumeFraction - 0.0015 * this._anaphylaxisSeverity * dt);
    }
    if (p.meanArterialPressure < 45 && this._anaphylaxisSeverity > 0.4) this._anaphylaxisFailTimer = f(this._anaphylaxisFailTimer + dt);
    else this._anaphylaxisFailTimer = Max(0, this._anaphylaxisFailTimer - dt);
    if (this._anaphylaxisFailTimer > 120) {
      this.arrest(); this.logEvent('ANAPHYLAXIS FAILURE');
      if (this.crisisRecovery) { this._anaphylaxisActive = false; return; }
    }
    if (this._anaphylaxisSeverity < 0.1) {
      this._anaphylaxisActive = false; this.logEvent('Anaphylaxis resolved'); this.setFeedback('Anaphylaxis controlled.', true);
      // crisisRecovery: the drivers go back to baseline instead of staying where severity 0.1 left them (lost volume stays lost)
      if (this.crisisRecovery) { p.svrFactor = 1; p.shuntFraction = 0; p.airwayResistanceFactor = 1; p.hrComplicationOffset = 0; }
    }
  }

  /* The timed rule. x is the trigger's remaining drive (1 at onset), s the severity, E the epinephrine effect from its
     plasma level. While x lasts the reaction pushes back as each dose wears off, so one bolus buys minutes, not an end. */
  advanceAnaphylaxisTimed(dt) {
    const p = this.patient, P = this._anaProfile;
    this._anaExposure = Max(0, this._anaExposure - (this._allergenStopped ? P.exposureDecayStoppedPerSec : P.exposureDecayPerSec) * this._anaExposure * dt);
    const x = this._anaExposure, E = Clamp01(((p.epinephrinePlasma ?? 0) - P.epiThreshold) / (P.epiFull - P.epiThreshold));
    this._anaEpiEffect = E;
    const rise = this._anaphylaxisSeverity < P.ceiling ? P.riseRatePerSec * x * (1 - E) : 0;
    this._anaphylaxisSeverity = Clamp01(this._anaphylaxisSeverity + (rise - P.resolveRatePerSec * E - P.waneRatePerSec * (1 - x)) * dt);
    const s = this._anaphylaxisSeverity; this._anaPeak = Max(this._anaPeak, s);
    p.svrFactor = Lerp(1, P.svrFloor, s); p.shuntFraction = f(P.shuntGain * s); p.airwayResistanceFactor = f(1 + P.resistanceGain * s); p.hrComplicationOffset = f(P.hrGain * s);
    const volumeFloor = f(1 - (1 - P.volumeFloor) * s);      // the leak runs toward a floor set by the severity: 0.65 at full severity, about 0.84 at a grade 2 ceiling
    if (s > 0.2 && p.bloodVolumeFraction > volumeFloor) p.bloodVolumeFraction = Max(volumeFloor, p.bloodVolumeFraction - P.leakPerSec * s * dt);
    if (p.meanArterialPressure < P.failMapBelow && s > 0.4) this._anaphylaxisFailTimer = f(this._anaphylaxisFailTimer + dt);
    else this._anaphylaxisFailTimer = Max(0, this._anaphylaxisFailTimer - dt);
    if (this._anaphylaxisFailTimer > P.failAfterSec) { this.arrest(); this.logEvent('ANAPHYLAXIS FAILURE'); this._anaphylaxisActive = false; return; }
    if (s < P.resolvedBelow && x < P.resolvedExposureBelow) {      /* x starts at 1, so this cannot fire at onset; a reaction treated before it grew still ends when the trigger's drive has gone */
      this._anaphylaxisActive = false; this.logEvent('Anaphylaxis resolved'); this.setFeedback('Anaphylaxis controlled.', true);
      p.svrFactor = 1; p.shuntFraction = 0; p.airwayResistanceFactor = 1; p.hrComplicationOffset = 0;      // lost volume stays lost until it is replaced
    }
  }

  advanceBronchospasm(dt) {
    if (!this._bronchoActive) return;
    const p = this.patient;
    const albuterol = Clamp01(p.albuterolCe / 0.6);
    const deepened = this.ventilator != null && this.ventilator.vaporizerDial >= 2.5;
    const epi = Clamp01(p.epinephrineCe / 0.6);
    const resolve = f(albuterol * 0.02 + (deepened ? 0.01 : 0) + epi * 0.02);
    if (resolve > 0.001) this._bronchoSeverity = Max(0, this._bronchoSeverity - resolve * dt);
    else this._bronchoSeverity = Min(1, this._bronchoSeverity + 0.002 * dt);

    p.airwayResistanceFactor = f(1 + 3 * this._bronchoSeverity);
    p.shuntFraction = f(0.4 * this._bronchoSeverity);
    p.hrComplicationOffset = f(25 * this._bronchoSeverity);

    if (p.spO2 < 85 && this._bronchoSeverity > 0.4) this._bronchoFailTimer = f(this._bronchoFailTimer + dt);
    else this._bronchoFailTimer = Max(0, this._bronchoFailTimer - dt);
    if (this._bronchoFailTimer > 120) { this.arrest(); this.logEvent('BRONCHOSPASM FAILURE'); }
    if (this._bronchoSeverity < 0.1) { this._bronchoActive = false; this.logEvent('Bronchospasm resolved'); this.setFeedback('Bronchospasm controlled.', true); }
  }

  advanceOpioid(dt) {
    const p = this.patient;
    if (this._naloxoneSurge > 0) {
      this._naloxoneSurge = Max(0, this._naloxoneSurge - 0.01 * dt);
      p.hrComplicationOffset = Max(p.hrComplicationOffset, 45 * this._naloxoneSurge);
      p.svrFactor = Max(p.svrFactor, 1 + 0.4 * this._naloxoneSurge);
      p.shuntFraction = Max(p.shuntFraction, 0.35 * this._naloxoneSurge);
      if (this._naloxoneSurge <= 0.01) this._naloxoneSurgeActive = false;
    }
    if (!this._opioidActive) return;

    if (!this._naloxoneSurgeActive && p.naloxoneCe > 2) {
      this._naloxoneSurgeActive = true; this._naloxoneSurge = 1;
      this.logEvent('Naloxone SLAM'); this.setFeedback('Full naloxone reversal triggered a sympathetic surge / pulmonary edema.', false);
    }

    const reversal = Clamp01(p.naloxoneCe / 0.8);
    const effective = f(this._opioidSeverity * (1 - reversal));
    p.respiratoryDriveFactor = Lerp(1, 0.2, effective);

    this._opioidSeverity = Max(0, this._opioidSeverity - 0.00003 * dt);

    if (p.spO2 < 80) this._opioidFailTimer = f(this._opioidFailTimer + dt);
    else this._opioidFailTimer = Max(0, this._opioidFailTimer - dt);
    if (this._opioidFailTimer > 60) p.hrComplicationOffset = MoveTowards(p.hrComplicationOffset, -p.baselineHR, 6 * dt);
    if (this._opioidSeverity < 0.05 && !this._naloxoneSurgeActive) { this._opioidActive = false; this.logEvent('Opioid depression resolved.'); }
  }

  advanceLaryngospasm(dt) {
    if (this._spasm === SpasmStage.None || this._spasm === SpasmStage.Resolved) return;
    const p = this.patient;
    const cpap = this.elapsedTime <= this._cpapUntil;
    const jaw = this.elapsedTime <= this._jawThrustUntil;
    const deepPropofol = p.propofolCe > 1.5;
    const suxGiven = p.succinylcholineCe > 0.1;

    if (suxGiven || deepPropofol) { this.resolveLaryngospasm(suxGiven ? 'succinylcholine' : 'propofol deepening'); return; }
    if (this._spasm === SpasmStage.Complete && cpap && jaw) {
      this._spasm = SpasmStage.Partial;
      p.airwayPatency = 0.35;
      this.logEvent('Laryngospasm easing to partial (CPAP + jaw thrust).');
    } else if (this._spasm === SpasmStage.Partial && cpap && jaw) {
      this.resolveLaryngospasm('CPAP + jaw thrust');
      return;
    }

    if (p.spO2 < 85) {
      p.baselineHR = MoveTowards(p.baselineHR, 40, 8 * dt);
      if (p.spO2 < 50) p.baselineHR = MoveTowards(p.baselineHR, 0, 6 * dt);
    }
  }

  resolveLaryngospasm(how) {
    this._spasm = SpasmStage.Resolved;
    this.patient.airwayPatency = 1;
    if (this.activeScenario != null && this.activeScenario.patientProfile != null && this.activeScenario.patientProfile.baselineHR > 0) {
      this.patient.baselineHR = this.activeScenario.patientProfile.baselineHR;
    }
    this.logEvent(`Laryngospasm BROKEN (${how})`);
    this.setFeedback('Laryngospasm resolved — ventilation restored.', true);
  }

  advanceHemorrhage(dt) {
    if (!this._hemorrhageActive) return;
    const p = this.patient;
    if (!this._bleedingControlled) p.bloodVolumeFraction = Max(0, p.bloodVolumeFraction - 0.0012 * dt);
    const lossFrac = Clamp01(1 - p.bloodVolumeFraction);
    const cls = lossFrac < 0.15 ? 1 : lossFrac < 0.30 ? 2 : lossFrac < 0.40 ? 3 : 4;
    if (cls !== this._lastHemorrhageClass) { this._lastHemorrhageClass = cls; this.logEvent(`Hemorrhage ATLS Class ${cls}`); }
    p.hrComplicationOffset = Min(lossFrac * 150, 75);
    p.svrFactor = f(1 + 0.8 * Min(lossFrac, 0.30) - 3.0 * Max(0, lossFrac - 0.30));
    if (p.bloodVolumeFraction < 0.5) this._hemorrhageFailTimer = f(this._hemorrhageFailTimer + dt);
    else this._hemorrhageFailTimer = Max(0, this._hemorrhageFailTimer - dt);
    if (p.bloodVolumeFraction < 0.4 || this._hemorrhageFailTimer > 90) { this.arrest(); this.logEvent('HEMORRHAGE FAILURE'); }
    if (this._bleedingControlled && p.bloodVolumeFraction > 0.9) {
      this._hemorrhageActive = false; p.svrFactor = 1; p.hrComplicationOffset = 0;
      this.logEvent('Hemorrhage resolved'); this.setFeedback('Hemorrhage controlled — pressure and perfusion restored.', true);
    }
  }

  observeLidocaineToxicity() {
    if (this.lidocaineSystem == null) return;
    const history = this.lidocaineSystem.toxicityHistory;
    while (this._lidocaineToxicityCursor < history.length) {
      const transition = history[this._lidocaineToxicityCursor++];
      this.logEvent(`lidocaine_toxicity_${transition.stage}`);
      if (transition.stage === 'cardiac') {
        this.showPrompt('LAST: Cardiovascular toxicity is developing — initiate lipid rescue.');
      } else if (transition.stage === 'cns') {
        this.showPrompt('LAST: CNS toxicity is developing — stop injection and prepare lipid rescue.');
      } else if (transition.stage === 'none') {
        this.setFeedback('LAST exposure returned below the modeled toxicity threshold.', true);
      }
    }
  }

  arrest() {
    this.patient.hrComplicationOffset = -this.patient.baselineHR;
    this.patient.svrFactor = 0;
    // crisisRecovery: a failure is a circulatory arrest, and the patient model shows one (no pulse, no pressure, no
    // oximeter signal, CO2 no longer delivered to the lungs). Without it the monitor read HR 25 with SpO2 100.
    if (this.crisisRecovery) { this._arrested = true; this.patient.circulatoryArrest = true; }
  }

  applyDrugEffect(evt) {
    if (this.drugSystem == null) return;
    this.drugSystem.administerBolus(evt.drugName, evt.drugDoseMg);
    this.logEvent(`Scenario administered ${evt.drugName} ${evt.drugDoseMg}mg`);
  }

  applyVentilatorChange(evt) {
    if (this.ventilator == null || this.patient == null) return;
    if (evt.ventMode >= 0) this.ventilator.mode = evt.ventMode;
    if (evt.targetRR > 0) this.ventilator.setRespiratoryRate = evt.targetRR;
    if (evt.targetTidalVolume > 0) this.ventilator.setTidalVolume = evt.targetTidalVolume;
  }

  showPrompt(text) {
    this.activePrompts.push(text);
    this.logEvent(`Prompt: ${text}`);
  }

  // ── assessments (legacy) ─────────────────────────────────────────────
  checkAssessments(actionName) {
    if (this.activeScenario == null) return;
    for (let i = 0; i < this.activeScenario.events.length; i++) {
      if (this._completedChecks.has(i)) continue;
      const evt = this.activeScenario.events[i];
      if (evt.type !== ScenarioEventType.Assessment) continue;
      if (!this._firedEvents.has(i)) continue;
      if (this.matchesExpectedAction(actionName, evt.expectedAction)) this.awardAssessment(i, evt);
    }
  }

  awardAssessment(index, evt) {
    if (this._completedChecks.has(index)) return;
    this._completedChecks.add(index);
    this.currentScore += evt.points;
    this.setFeedback(`Correct: ${evt.feedbackCorrect}`, true);
    if (this.onScoreChanged) this.onScoreChanged(this.currentScore, this.maxPossibleScore);
    this.logEvent(`Assessment PASSED: ${evt.description} (+${evt.points} pts)`);
  }

  tryCompleteFromHistory(index, evt) {
    if (this._completedChecks.has(index)) return true;
    for (const [key] of this._studentActions) {
      if (this.matchesExpectedAction(key, evt.expectedAction)) { this.awardAssessment(index, evt); return true; }
    }
    return false;
  }

  advanceDeadlines(dt) {
    for (let i = this._deadlines.length - 1; i >= 0; i--) {
      const d = this._deadlines[i];
      if (this._completedChecks.has(d.index)) { this._deadlines.splice(i, 1); continue; }
      d.remaining = sub(d.remaining, dt);
      if (d.remaining <= 0) {
        this._completedChecks.add(d.index);
        this.setFeedback(`Missed: ${d.evt.feedbackIncorrect}`, false);
        this.logEvent(`Assessment MISSED: ${d.evt.description}`);
        this._deadlines.splice(i, 1);
      }
    }
  }

  matchesExpectedAction(action, expected) {
    if (!expected) return false;
    const acceptable = expected.split(',');
    for (const a of acceptable) if (action.trim().toLowerCase() === a.trim().toLowerCase()) return true;
    return false;
  }

  isAssessmentSatisfiable(expected) {
    if (!expected) return true;
    for (const raw of expected.split(',')) {
      const tok = raw.trim();
      if (tok.length > 0 && this.tokenSatisfiable(tok)) return true;
    }
    return false;
  }

  assessmentMaxPossibleScore() {
    if (this.activeScenario == null) return 0;
    let total = 0;
    for (const evt of this.activeScenario.events) {
      if (evt.type !== ScenarioEventType.Assessment) continue;
      if (this.isAssessmentSatisfiable(evt.expectedAction)) total += evt.points;
    }
    return total;
  }

  tokenSatisfiable(tok) {
    if (WIRED_DRUG_TOKENS.has(tok.toLowerCase())) return true;
    if (tok.toLowerCase().startsWith('give')) {
      if (NON_DRUG_GIVE_ACTIONS.has(tok.toLowerCase())) return true;
      return WIRED_DRUG_TOKENS.has(tok.substring(4).toLowerCase());
    }
    return true;
  }

  setFeedback(msg, correct) {
    this.feedbackMessage = msg;
    this.feedbackTimer = 5;
  }

  // Read only observability for the sim operator and debriefs. Reports which
  // complication state machines are live; it never mutates engine state.
  activeComplicationTypes() {
    const active = [];
    if (this._bronchoActive) active.push('Bronchospasm');
    if (this._sympActive) active.push('HighSpinal');
    if (this._anaphylaxisActive) active.push('Anaphylaxis');
    if (this._mhActive) active.push('MalignantHyperthermia');
    if (this._opioidActive) active.push('OpioidRespDepression');
    if (this._hemorrhageActive) active.push('Hemorrhage');
    if (this._spasm !== SpasmStage.None && this._spasm !== SpasmStage.Resolved) active.push('Laryngospasm');
    if (this._naloxoneSurgeActive) active.push('NaloxoneSurge');
    return active;
  }

  endCase() {
    if (this.state === ScenarioState.Running || this.state === ScenarioState.Paused) this.completeScenario();
  }

  completeScenario() {
    this.setState(ScenarioState.Completed);
    this.logEvent(`Scenario completed. Score: ${this.currentScore}/${this.maxPossibleScore}`);
    if (this.run != null) {
      this.run.completed = true;
      this.run.completedAtSec = this.elapsedTime;
      this.lastResult = buildDebrief(this.activeScenario, this.run, this.scoring, this.actionLog,
        this.currentScore, this.maxPossibleScore, this.elapsedTime);
      if (this.patient != null) this.lastResult.respiratoryAttribution = this.patient.respiratoryAttribution;
      if (this.onDebriefReady) this.onDebriefReady(this.lastResult);
    }
  }

  applyStartingSetup() {
    const su = this.activeScenario ? this.activeScenario.startingSetup : null;
    if (su == null) return;
    if (this.ventilator != null) {
      if (su.oxygenOn) this.ventilator.o2FlowLPerMin = Max(2, this.ventilator.o2FlowLPerMin);
      if (su.fio2 > 0) this.ventilator.setFiO2 = Clamp01(su.fio2);
      if (su.tidalVolume > 0) this.ventilator.setTidalVolume = su.tidalVolume;
      if (su.respiratoryRate > 0) this.ventilator.setRespiratoryRate = su.respiratoryRate;
      if (su.peep > 0) this.ventilator.setPeep = su.peep;
      this.ventilator.vaporizerDial = Max(0, su.vaporizerDial);
      switch ((su.ventMode || 'manual').toLowerCase()) {
        case 'vcv': this.ventilator.setMode(VentMode.VCV); break;
        case 'pcv': this.ventilator.setMode(VentMode.PCV); break;
        case 'psv': this.ventilator.setMode(VentMode.PSV); break;
        default: this.ventilator.setMode(VentMode.Manual); break;
      }
    }
    if (this.patient != null && (su.airway || '').toLowerCase() === 'ett') {
      this.patient.transitionAirwayDevice(AirwayDevice.Intubated);
      this.patient.airwayPatency = 1;
      if (this.run) this.run.markTrigger('intubation_successful', 0);
    }
  }

  applyAirwayPlan() {
    const plan = this.activeScenario?.airwayPlan;
    if (plan == null || this.airwayProcedure == null) return;
    this.airwayProcedure.configureIntubation({
      failedIntubationAttempts: plan.failedIntubationAttempts,
      attemptDurationSeconds: plan.intubationAttemptDurationSeconds,
    });
  }

  applyPatientProfile() {
    if (this.patient == null || this.activeScenario == null) return;
    const profile = this.activeScenario.patientProfile;
    this.patient.weightKg = profile.weightKg > 0 ? profile.weightKg : 70;
    this.patient.heightCm = profile.heightCm > 0 ? profile.heightCm : 170;
    this.patient.ageYears = profile.ageYears > 0 ? profile.ageYears : 45;
    this.patient.sex = profile.sex === 'Female' ? 'Female' : 'Male';
    if (profile.baselineHR > 0) this.patient.baselineHR = f(profile.baselineHR);
    if (profile.baselineSystolic > 0) this.patient.baselineSystolic = f(profile.baselineSystolic);
    if (profile.baselineDiastolic > 0) this.patient.baselineDiastolic = f(profile.baselineDiastolic);
    if (profile.baselineSpO2 > 0) this.patient.baselineSpO2 = f(profile.baselineSpO2);
    if (profile.baselineRR > 0) this.patient.baselineRR = f(profile.baselineRR);
    if (profile.baselineTemp > 0) this.patient.baselineTemp = f(profile.baselineTemp);
    this.patient.resetToBaseline();
  }

  setState(newState) { this.state = newState; }

  logEvent(msg) { this.eventLog.push(`[${this.formatTime(this.elapsedTime)}] ${msg}`); }

  formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const p2 = (n) => String(n).padStart(2, '0');
    return `${p2(mins)}:${p2(secs)}`;
  }
}

const WIRED_DRUG_TOKENS = new Set([
  'propofol', 'fentanyl', 'rocuronium', 'succinylcholine', 'midazolam',
  'ephedrine', 'phenylephrine', 'glycopyrrolate',
  'epinephrine', 'adrenaline', 'dantrolene', 'naloxone', 'narcan',
  'naloxonetitrated', 'naloxonefull', 'naloxoneslam', 'atropine', 'albuterol', 'bronchodilator', 'mdi',
]);
const NON_DRUG_GIVE_ACTIONS = new Set([
  'givefluid', 'giveoxygen', 'giveparalytic', 'giveblood', 'bloodproducts', 'transfuse',
  'givelipid', 'lipidemulsion', 'intralipid', 'lipidrescue', 'giveepinephrineacls', 'epinephrinefulldose',
]);
