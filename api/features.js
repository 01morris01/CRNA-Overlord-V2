/* What this deployment has, so a page can say so and not call a route that is off (ui/serverFeatures.js).
   On the hosted deployment the three features are serverless functions that work when their keys are set:
     /api/tts            ELEVENLABS_API_KEY
     /api/patient-chat   ANTHROPIC_API_KEY
     /api/sim-operator   ANTHROPIC_API_KEY
   The institute's own server answers the same question from server/features.mjs. Not run under test: it reads two
   environment variables and returns three booleans. */
export default function handler(req, res) {
  const model = Boolean(process.env.ANTHROPIC_API_KEY);
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({ ok: true, features: true, tts: Boolean(process.env.ELEVENLABS_API_KEY), patientChat: model ? 'cloud' : false, simOperator: model, patientModel: null });
}
