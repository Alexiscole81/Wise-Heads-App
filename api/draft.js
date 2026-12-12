// Drafts the Straight-Up Verdict from the veteran's rough notes. Nothing is saved: the veteran edits and sends it.
import Anthropic from '@anthropic-ai/sdk';
import { caller, staff, json, parseJSON, TRADES, SCOPE, model, env } from './_lib.js';
const ASSESS = ['tradesman', 'simple', 'monitor', 'block', 'visit', 'urgent'];

export async function POST(request) {
  const who = await caller(request);
  if (!who) return json(401, { error: 'Please sign in again.' });
  if (!staff(who)) return json(403, { error: 'Veterans only.' });
  if (!env('ANTHROPIC_API_KEY')) return json(503, { error: 'AI is not set up.' });
  const { caseId, notes } = await request.json().catch(() => ({}));
  const { data: c } = await who.db.from('cases').select('*').eq('id', caseId).maybeSingle();
  if (!c) return json(404, { error: 'Case not found.' });
  if (!String(notes || '').trim()) return json(400, { error: 'Add some notes first.' });

  const prompt = `You help a retired UK master tradesperson write a "Straight-Up Verdict" for a homeowner after a 15-minute video call. Write in the veteran's voice: plain English, direct, no jargon, no sales language, never recommend a specific firm. Base it only on the veteran's notes; the AI brief is background.

Trade: ${TRADES[c.trade] || c.trade}. Property: ${c.property || 'not given'}. No tradesman has quoted yet.
Homeowner said: """${String(c.descr).slice(0, 2000)}"""
AI brief summary: """${c.brief?.summary || 'none'}"""
Veteran's notes: """${String(notes).slice(0, 4000)}"""

Assessment codes: tradesman = needs a tradesman; simple = simple fix the homeowner or a handyman can do; monitor = keep an eye on it for now; block = for the freeholder or block to fix; visit = needs a closer look in person; urgent = safety issue, act now.
Return JSON only: {"assessment":"tradesman|simple|monitor|block|visit|urgent","headline":"one sentence verdict","summary":"2-4 sentences explaining why","scopeWorks":["if a tradesman is needed, 2-4 plain items to ask tradesmen to quote for, else empty"],"nextSteps":["2-4 short actions"],"fairLow":number or null,"fairHigh":number or null,"scope":"Likely yours|Likely the block’s|Shared|Unclear"}
fairLow and fairHigh are a fair budget for the work in GBP including VAT, or null if no tradesman is needed.`;
  try {
    const ai = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') });
    const msg = await ai.messages.create({ model: model(), max_tokens: 1000, messages: [{ role: 'user', content: prompt }] });
    const r = parseJSON(msg.content.filter(b => b.type === 'text').map(b => b.text).join(''));
    const n = v => v !== null && v !== '' && isFinite(+v) ? +v : null;
    const arr = a => Array.isArray(a) ? a.filter(x => typeof x === 'string').map(x => x.slice(0, 300)).slice(0, 5) : [];
    return json(200, {
      assessment: ASSESS.includes(r?.assessment) ? r.assessment : null, scope: SCOPE.includes(r?.scope) ? r.scope : null,
      headline: String(r?.headline || '').slice(0, 300), summary: String(r?.summary || '').slice(0, 1200),
      scopeWorks: arr(r?.scopeWorks), nextSteps: arr(r?.nextSteps), fairLow: n(r?.fairLow), fairHigh: n(r?.fairHigh)
    });
  } catch (err) {
    console.error(err);
    return json(err?.status === 429 ? 429 : 502, { error: 'The AI could not draft this.' });
  }
}
