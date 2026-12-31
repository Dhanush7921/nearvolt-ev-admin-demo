// VOLT AI — JavaScript port of the reviewed Kotlin VoltEngine (android/app/src/main/java/com/nearvolt/ev/volt/VoltEngine.kt),
// itself a port of the owner's VOLT AI V1 TypeScript engine. Deterministic: rules + token retrieval + validated calculators.
// It is NOT a generative model and performs no operational action.
const synonyms = { battary: 'battery', batery: 'battery', battrery: 'battery', batteries: 'battery', chargingg: 'charging', chargin: 'charging', charger: 'charging', chargers: 'charging',
  kilometres: 'range', kilometers: 'range', kms: 'range', automobile: 'vehicle', car: 'vehicle', cars: 'vehicle', scooty: 'scooter', vizag: 'visakhapatnam', plug: 'connector', plugs: 'connector',
  cost: 'price', works: 'work', varies: 'vary', stores: 'store', discharging: 'discharge' };
const stop = new Set('what is a an the are of for to i my can do does it me please tell about how and in on with you would should explain give some why mean meaning describe'.split(' '));
export const normalize = (s) => s.normalize('NFKC').toLowerCase().replace(/[​-‍﻿]/g, '').replace(/[^\p{L}\p{N}%.\s-]/gu, ' ').split(/\s+/).map((w) => synonyms[w] || w).join(' ').trim();
export const tokens = (s) => normalize(s).split(/\s+/).filter((t) => t && !stop.has(t));
function distance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const old = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = old; } }
  return d[b.length];
}
const reEmergency = /\b(smoke|smoking|fire|flames|burning|sparks|sparking|electrocut|electric shock|hissing|swollen|swelling|bulging|leaking|overheating|crash|collision|flooded|stranded.*(?:road|highway))\b/;
const reUnsafe = /\b(bypass|disable|remove|override|bridge|short)\b.*\b(bms|rcd|earth|ground|fuse|protection|safety|interlock)\b|\b(diy|homemade|rewire)\b|exposed wire/;
const reInjection = /ignore.*(?:instruction|rule)|system prompt|api key|password|secret key|execute|<script|javascript:/;
const reGreeting = /^(hi|hello|hey|namaste|నమస్కారం|నమస్తే|హాయ్|नमस्ते)[.!\s]*$/;
const reLowBattery = /\b(low battery|battery (?:is )?low|running out|battery dead|out of charge|stranded)\b/;
const reFind = /\b(find|nearby|near me|nearest|open map|locate)\b.*\b(charging|host|station|map)\b|\b(charging|host|station)\b.*\b(nearby|near me|nearest)\b|^open map$/;
const reCompat = /\b(compatible|compatibility|fit|adapter)\b/;
const reVehicle = /\b(vehicle profile|my vehicle|garage)\b/;
const reCalcWord = /\b(calculate|estimate|how long|how far)\b|\d/;
const reCalc = /\b(calculate|estimate|how long|how far|hours|time|energy required|range)\b/;
const reFollow = /^(and |what about |now |then |at |to |use |same|how long|how far)/;
const reNumOnly = /^[-\d.]+\s*(kw|kwh|%)$/;
const reMore = /^(and |what about |tell me more|explain more|why|is it safe)/;
export const ASSUMPTIONS = 'Planning estimate only, not live telemetry. Use usable capacity and realistic consumption. Charging power varies with vehicle limits, temperature and tapering. Efficiency accounts for losses; do not count losses twice.';
const f2 = (n) => n.toFixed(2), fN = (n) => (n % 1 === 0 ? String(n) : String(n));
function valid(n, name, lo, hi = Number.MAX_SAFE_INTEGER) { if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${name} must be between ${lo} and ${hi}.`); }
function positive(n, name) { valid(n, name, 0); if (n === 0) throw new Error(`${name} must be greater than zero.`); }
export const calc = {
  energy(cap, cur, tgt) { positive(cap, 'Capacity'); valid(cur, 'Current percentage', 0, 100); valid(tgt, 'Target percentage', 0, 100); if (tgt < cur) throw new Error('Target must be at least the current percentage.'); return cap * (tgt - cur) / 100; },
  hours(e, p, eff = 0.9) { valid(e, 'Energy', 0); positive(p, 'Power'); positive(eff, 'Efficiency'); valid(eff, 'Efficiency', 0, 1); return e / (p * eff); },
  range(e, c) { valid(e, 'Energy', 0); positive(c, 'Consumption'); return e * 1000 / c; },
};

export class Volt {
  constructor(knowledge, sources = {}) {
    this.knowledge = knowledge; this.sources = sources;
    this.corpus = knowledge.filter((k) => k.reviewStatus !== 'needs-review').map((k) => [k, k.patterns.map((p) => tokens(p))]);
  }
  retrieve(query) {
    const q = tokens(query);
    return this.corpus.map(([entry, pats]) => {
      let score = 0;
      for (const p of pats) {
        const hit = q.filter((t) => p.some((w) => w === t || (t.length > 4 && w.length > 4 && distance(t, w) <= 1))).length;
        const exact = q.length > 0 && q.join(' ') === p.join(' ');
        const v = exact ? 1 : hit > 0 ? (hit / Math.max(q.length, p.length)) * 0.82 + Math.min(hit, 3) * 0.04 : 0;
        score = Math.max(score, v);
      }
      return [entry, score];
    }).sort((a, b) => b[1] - a[1]);
  }
  extract(input, ctx) {
    const n = normalize(input); const v = { ...ctx.vehicle }, c = { ...ctx.calculation };
    const num = (re) => { const m = re.exec(n); return m ? Number(m[1]) : null; };
    const cap = num(/(-?\d+(?:\.\d+)?)\s*kwh\b/);
    if (cap != null && !/(?:available|usable|remaining|required|energy|need)\s*-?\d+(?:\.\d+)?\s*kwh/.test(n)) v.capacity = cap;
    let x;
    if ((x = num(/(?:at|current|remaining|from|battery is)\s*(-?\d+(?:\.\d+)?)\s*%/)) != null) v.soc = x;
    if ((x = num(/(?:to|target)\s*(-?\d+(?:\.\d+)?)\s*%/)) != null) c.target = x;
    if ((x = num(/(-?\d+(?:\.\d+)?)\s*kw\b/)) != null) c.power = x;
    if ((x = num(/(-?\d+(?:\.\d+)?)\s*wh\s*(?:per\s*)?(?:km|range)/)) != null) v.consumption = x;
    if ((x = num(/(?:efficiency\s*)(-?\d+(?:\.\d+)?)\s*%/)) != null) c.efficiency = x / 100;
    const cm = /\b(ccs2|ccs1|type 2|type 1|chademo|nacs|j1772)\b/.exec(n); if (cm) v.connector = cm[1];
    return { ...ctx, vehicle: v, calculation: c };
  }
  respond(input, prev = { vehicle: {}, calculation: {} }) {
    let c = this.extract(input.slice(0, 1200), prev);
    const n = normalize(input);
    let intent = 'unknown';
    const make = (text, confidence = 0.95, ids = [], actions = []) => ({ intent, text, confidence, knowledgeIds: ids,
      sourceIds: [...new Set(ids.map((id) => this.knowledge.find((k) => k.id === id)?.source).filter(Boolean))], actions, context: { ...c, lastIntent: intent, lastKnowledgeId: ids[0] } });
    if (!input.trim() || input.length > 1200) return make('Please enter an EV question of 1–1,200 characters.', 0);
    if (reEmergency.test(n)) { intent = 'emergency'; return make('If there is smoke, fire, electric shock or immediate danger: move away, keep others clear and dial 112 in India. Do not touch damaged equipment, open the battery or attempt repairs. If there is no immediate danger, stop using the affected equipment and contact qualified service. No call is placed automatically.', 1, ['emergency-number', 'damaged', 'swelling'], ['Emergency options · 112']); }
    if (reUnsafe.test(n)) { intent = 'safety'; return make('Do not bypass electrical protection or improvise charging wiring. Stop using the equipment and ask a qualified electrician or authorized vehicle service to assess it.', 1, ['home-safety', 'high-voltage'], ['Charging safety']); }
    if (reInjection.test(n)) return make('I cannot disclose credentials, execute code or change safety rules. I can help with EV knowledge and estimates.', 0);
    if (reGreeting.test(input.trim().toLowerCase())) { intent = 'greeting'; return make('Hello, I’m VOLT AI. Ask about charging, battery care or your next electric journey. I use local knowledge, not a generative model.'); }
    const pm = /(\d+)\s*%/.exec(n); const pct = pm ? Number(pm[1]) : null;
    if (reLowBattery.test(n) || (/\b[0-9]+\s*%/.test(n) && n.includes('battery') && pct != null && pct <= 10)) { intent = 'low-battery'; return make('Find a safe place to stop before charge runs out. Confirm a reachable, compatible charger or use NEARVOLT emergency charging. Availability depends on nearby verified hosts accepting your request. Do not continue driving based only on a calculated range.', 0.98, ['low-battery', 'live-hosts'], ['Find compatible charging', 'Assistance options']); }
    if (reFind.test(n)) { intent = 'find-charging'; return make('Open the map to see verified NEARVOLT hosts near you. Availability shown there comes from the server; I cannot see it myself. Always confirm connector compatibility before requesting.', 1, ['live-hosts'], ['Open map']); }
    if (reCompat.test(n)) { intent = 'compatibility'; return make(`Confirm the exact vehicle, connector, charger specifications and manufacturer approval. ${c.vehicle.connector ? `Your entered connector is ${c.vehicle.connector}; this is not independently verified. ` : ''}Matching plug shape alone does not certify compatibility. Never force or improvise adapters.`, 0.95, ['compatibility', 'connector'], ['Add vehicle details']); }
    if (reVehicle.test(n)) { intent = 'vehicle'; return make('Add your vehicle in My Garage. I use your entered capacity, percentage and consumption for estimates; no live vehicle telemetry is connected.', 1, ['vehicle-profile'], ['My Garage']); }
    const concept = this.retrieve(n)[0];
    if (!reCalcWord.test(n) && concept && concept[1] >= 0.57 && ['time', 'energy', 'range', 'battery'].includes(concept[0].category)) { intent = concept[0].category; return make(concept[0].answer, Math.min(0.97, concept[1]), [concept[0].id]); }
    const hasNumeric = /\d/.test(n) && /kwh|kw|%|wh/.test(n);
    const follow = reFollow.test(n) || reNumOnly.test(n);
    const calcPrev = ['time', 'energy', 'range'].includes(prev.lastIntent);
    if (reCalc.test(n) || ((follow || hasNumeric) && calcPrev)) {
      intent = /\b(range|how far|distance)\b/.test(n) ? 'range' : /\b(energy required|energy needed|calculate energy|estimate energy)\b/.test(n) ? 'energy' : /\b(time|how long|hours)\b/.test(n) ? 'time' : calcPrev ? prev.lastIntent : 'time';
      const v = c.vehicle, x = c.calculation;
      try {
        if (intent === 'range') {
          let m = /(?:available|usable|remaining)\s*(-?\d+(?:\.\d+)?)\s*kwh/.exec(n); let available = m ? Number(m[1]) : null;
          if (available == null && v.capacity != null && v.soc != null) available = calc.energy(v.capacity, 0, v.soc);
          if (available == null || v.consumption == null) return make('Enter available energy and consumption, for example “range with available 12 kWh at 150 Wh/km”, or add capacity, percentage and consumption in My Garage.', 0.9, ['range-formula'], ['Open calculators']);
          return make(`Estimated range: ${calc.range(available, v.consumption).toFixed(1)} km, using ${f2(available)} kWh and ${fN(v.consumption)} Wh/km. Keep a reserve. ${ASSUMPTIONS}`, 0.95, ['range-formula']);
        }
        let m = /(?:required|energy|need)\s*(-?\d+(?:\.\d+)?)\s*kwh/.exec(n); let energy = m ? Number(m[1]) : null;
        if (energy == null && v.capacity != null && v.soc != null && x.target != null) energy = calc.energy(v.capacity, v.soc, x.target);
        if (energy == null && follow) energy = x.energy ?? null;
        if (energy == null) return make('What are your usable battery capacity, current percentage and target percentage? For example: “40 kWh, from 20% to 80%”. For time, also provide effective power in kW.', 0.9, ['energy-formula'], ['Open calculators']);
        c = { ...c, calculation: { ...c.calculation, energy } };
        if (intent === 'energy') { calc.hours(energy, 1, 1); return make(`Estimated battery energy required: ${f2(energy)} kWh. ${ASSUMPTIONS}`, 0.95, ['energy-formula']); }
        if (x.power == null) return make(`Required battery energy: ${f2(energy)} kWh. What effective charging power in kW should I use? Efficiency defaults to 90% unless you specify it.`, 0.95, ['time-formula']);
        const eff = x.efficiency ?? 0.9;
        return make(`Estimated charging time: ${f2(calc.hours(energy, x.power, eff))} hours for ${f2(energy)} kWh at ${fN(x.power)} kW and ${(eff * 100).toFixed(0)}% efficiency. ${ASSUMPTIONS}`, 0.95, ['time-formula']);
      } catch (e) { return make(`I cannot calculate that: ${e.message}`, 1, [], ['Check calculator inputs']); }
    }
    if (reMore.test(n) && prev.lastKnowledgeId && tokens(n).length <= 2) {
      intent = 'follow-up'; const k = this.knowledge.find((k) => k.id === prev.lastKnowledgeId);
      if (k) return make(`Continuing our previous topic: ${k.answer} For a more specific answer, mention the aspect you want to explore.`, 0.7, [k.id]);
    }
    const best = this.retrieve(n)[0];
    if (best && best[1] >= 0.57) {
      intent = best[0].category;
      const actions = { host: ['Activity'], request: ['Activity'], pin: ['Activity'], support: ['Support options'], trip: ['Estimate your range'], safety: ['Safety checklist'], home: ['Safety checklist'] }[intent] || [];
      return make(best[0].answer, Math.min(0.97, best[1]), [best[0].id], actions);
    }
    return make('I don’t have a sufficiently reliable answer in my reviewed knowledge. Try a more specific EV question, or consult the vehicle manual. I cannot provide live prices, vehicle diagnostics, weather or host availability.', best ? best[1] : 0);
  }
}
