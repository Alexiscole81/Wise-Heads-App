// Prepares the AI brief for a case from the homeowner's description and stills from their footage.
import Anthropic from '@anthropic-ai/sdk';
import { caller, staff, json, parseJSON, TRADES, SCOPE, model, env } from './_lib.js';

export async function POST(request) {
  const who = await caller(request);
  if (!who) return json(401, { error: 'Please sign in again.' });
  if (!env('ANTHROPIC_API_KEY')) return json(503, { error: 'AI is not set up.' });
  const { caseId, images } = await request.json().catch(() => ({}));
  const { data: c } = await who.db.from('cases').select('*').eq('id', caseId).maybeSingle();
  if (!c) return json(404, { error: 'Case not found.' });
  if (c.created_by !== who.user.id && !staff(who)) return json(403, { error: 'Not your case.' });

  const imgs = (Array.isArray(images) ? images : []).filter(s => typeof s === 'string' && s.length < 2_500_000).slice(0, 6);
  const prompt = `You are the intake assistant for Wise Heads, a UK service where retired master tradespeople give homeowners an independent first opinion on a maintenance problem over a 15-minute video call, before any tradesman has been called. Prepare a brief for the veteran. Be concise and practical. Use UK terms and GBP prices including VAT. Do not give a final verdict.

Case:
- Trade: ${TRADES[c.trade] || c.trade}
- Property: ${c.property || 'not given'}${c.area ? ' in ' + c.area : ''}
- Homeowner's description: """${String(c.descr).slice(0, 3000)}"""
- ${imgs.length} images are attached (photos and stills from the homeowner's video).

Return JSON only, with exactly these keys:
{"summary":"2-3 plain-English sentences","likelyCauses":["up to 3"],"urgency":"urgent|soon|routine","safetyFlags":["empty if none"],"scope":{"call":"Likely yours|Likely the block’s|Shared|Unclear","why":"one sentence; for houses use Likely yours"},"cost":{"typicalLow":number,"typicalHigh":number,"comment":"one sentence on what drives the cost of the likely fix"},"likelyWork":["up to 4 items of work a tradesperson would likely need to do, in plain words a homeowner could ask a tradesman to quote for"],"parts":[{"item":"string","typicalPrice":number}],"questions":["up to 4 questions the veteran should ask on the call"],"filmingGaps":["things the veteran will want to see that the footage does not show"]}`;

  let r;
  try {
    const ai = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') });
    const msg = await ai.messages.create({
      model: model(), max_tokens: 1500,
      messages: [{ role: 'user', content: [...imgs.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }] }]
    });
    r = parseJSON(msg.content.filter(b => b.type === 'text').map(b => b.text).join(''));
  } catch (err) {
    console.error(err);
    return json(err?.status === 429 ? 429 : 502, { error: 'The AI could not prepare a brief.' });
  }
  const arr = a => Array.isArray(a) ? a.filter(x => typeof x === 'string').map(x => x.slice(0, 400)).slice(0, 5) : [];
  const n = v => v !== null && v !== '' && isFinite(+v) ? +v : null;
  const brief = {
    summary: String(r?.summary || '').slice(0, 1200), likelyCauses: arr(r?.likelyCauses), urgency: String(r?.urgency || '').slice(0, 20), safetyFlags: arr(r?.safetyFlags),
    scope: { call: SCOPE.includes(r?.scope?.call) ? r.scope.call : 'Unclear', why: String(r?.scope?.why || '').slice(0, 400) },
    cost: { typicalLow: n(r?.cost?.typicalLow), typicalHigh: n(r?.cost?.typicalHigh), comment: String(r?.cost?.comment || '').slice(0, 400) },
    likelyWork: arr(r?.likelyWork), parts: (Array.isArray(r?.parts) ? r.parts : []).slice(0, 5).map(p => ({ item: String(p?.item || '').slice(0, 120), typicalPrice: n(p?.typicalPrice) })),
    questions: arr(r?.questions), filmingGaps: arr(r?.filmingGaps), at: Date.now(), images: imgs.length
  };
  const status = c.status === 'new' ? 'brief' : c.status;
  const { error } = await who.db.from('cases').update({ brief, status }).eq('id', caseId);
  if (error) return json(500, { error: 'Could not save the brief.' });
  return json(200, { brief, status });
}
