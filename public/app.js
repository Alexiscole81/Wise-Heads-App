/* Wise Heads app: front end. Talks to Supabase (sign-in, data, files) and to /api (AI and payments). */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null || n === '' || isNaN(n) ? '–' : '£' + Math.round(+n).toLocaleString('en-GB');
const pct = n => isFinite(n) ? Math.round(n * 100) + '%' : '–';
const fmtDate = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const isHttps = u => typeof u === 'string' && /^https:\/\//i.test(u);
const toLocalInput = iso => { if (!iso) return ''; const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

const ICON = {
  plumbing: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5S5.5 10 5.5 14.2a6.5 6.5 0 0 0 13 0C18.5 10 12 2.5 12 2.5z" fill="var(--pl)"/></svg>',
  electrics: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 1.5 4.5 14H11l-1.5 8.5L19.5 9.5H13z" fill="var(--el)"/></svg>',
  mechanical: '<svg viewBox="0 0 24 24" fill="none" stroke="var(--me)" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22M4.9 4.9l2.5 2.5M16.6 16.6l2.5 2.5M4.9 19.1l2.5-2.5M16.6 7.4l2.5-2.5"/></svg>',
  ac: '<svg viewBox="0 0 24 24" stroke="var(--ac)" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6"/></svg>'
};
const TR = {
  plumbing: { n: 'Plumbing', film: ['The leak, drip or damp patch close up, then from a step back', 'The pipework either side, following it to where it leaves your flat if you can', 'Your stopcock and water meter, and the boiler or cylinder if relevant', 'Any staining on the ceiling below or the floor around it'] },
  electrics: { n: 'Electrics', film: ['The consumer unit (fuse box) with the cover closed, then open if it is safe to do so', 'The labels and any tripped switch or blown fuse', 'The socket, light or appliance at fault, and any scorch marks', 'Do not remove covers or touch bare wires'] },
  mechanical: { n: 'Mechanical', film: ['The boiler front and its data plate (make and model)', 'The display or any fault code, and the pressure gauge', 'Radiators that are cold, noisy or leaking', 'The flue outside and any ventilation grilles'] },
  ac: { n: 'A/C', film: ['The indoor unit and any remote display or error code', 'The outdoor unit and where it would be fixed', 'The route the pipes would take through the wall', 'Any lease rules or block notices about external units'] }
};
const ST = [['new', 'Submitted'], ['brief', 'AI brief ready'], ['claimed', 'Veteran assigned'], ['scheduled', 'Call booked'], ['verdict', 'Verdict delivered']];
const stIdx = s => Math.max(0, ST.findIndex(x => x[0] === s));
const ASSESS = { tradesman: ['Needs a tradesman', 'acc'], simple: ['Simple fix, no tradesman needed', 'ok'], monitor: ['Keep an eye on it for now', 'ok'], block: ['For the freeholder or block to fix', 'ok'], visit: ['Needs a closer look in person', ''], urgent: ['Safety issue: act now', 'bad'] };
const AVOIDED = ['simple', 'monitor', 'block'];
const PILL = { ok: '#7fd3b7', bad: '#f3a49d', acc: '#f6c47f', '': '#e3ded3' };
const SCOPE = ['Likely yours', 'Likely the block’s', 'Shared', 'Unclear'];

/* Database rows use snake_case and ISO times; the screens use camelCase and milliseconds. */
const COLS = { createdAt: 'created_at', createdBy: 'created_by', desc: 'descr', veteranId: 'veteran_id', claimedAt: 'claimed_at', callLink: 'call_link', scheduledAt: 'scheduled_at', prepMinutes: 'prep_minutes', prepStart: 'prep_start', verdictAt: 'verdict_at', followUpQuote: 'follow_up_quote', followUpAt: 'follow_up_at', coverInterest: 'cover_interest', convertedAt: 'converted_at' };
const TIMES = ['createdAt', 'claimedAt', 'scheduledAt', 'prepStart', 'verdictAt', 'followUpAt', 'convertedAt'];
const REV = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [v, k]));
function fromRow(r) {
  const c = {};
  for (const [k, v] of Object.entries(r)) c[REV[k] || k] = v;
  for (const t of TIMES) c[t] = c[t] ? Date.parse(c[t]) : null;
  c.prepMinutes = Number(c.prepMinutes) || 0;
  c.followUpQuote = c.followUpQuote == null ? null : Number(c.followUpQuote);
  c.media = Array.isArray(c.media) ? c.media : [];
  return c;
}
function toRow(p) {
  const r = {};
  for (const [k, v] of Object.entries(p)) r[COLS[k] || k] = TIMES.includes(k) && v != null ? new Date(v).toISOString() : v;
  return r;
}

let sb = null, cfg = {}, session = null, me = null, profile = null, role = 'owner';
let cases = [], loaded = false, selMine = null, selDesk = null, deskSt = 'open', deskTr = 'all', incDemo = true;
let channel = null, team = [];
const names = {}, drafts = {}, busy = {}, urls = {}, urlPending = new Set();

function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 4500); }
function banner(m) { $('#banner').textContent = m || ''; }
const isStaff = () => role === 'veteran' || role === 'admin';
const isAdmin = () => role === 'admin';
const nameOf = id => !id ? 'Unassigned' : id === me ? 'You' : (names[id] || 'Someone');

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed'), { status: r.status });
  return j;
}

/* ---------- Intake form ---------- */
$('#tradePick').innerHTML = Object.entries(TR).map(([k, t], i) => `<label class="trade"><input type="radio" name="trade" value="${k}" ${i ? '' : 'checked'}>${ICON[k]}${t.n}</label>`).join('');
function film() { const t = document.querySelector('input[name=trade]:checked').value; $('#filmList').innerHTML = TR[t].film.map(f => `<li>${esc(f)}</li>`).join(''); }
$('#tradePick').addEventListener('change', film); film();

/* ---------- Routing ---------- */
const VIEWS = ['check', 'mine', 'desk', 'ops', 'account', 'signin'];
const allowed = v => !session ? v === 'signin' : v === 'desk' ? isStaff() : v === 'ops' ? isAdmin() : v !== 'signin';
function route() {
  let v = location.hash.slice(1);
  if (!session) v = 'signin';
  else if (!VIEWS.includes(v) || !allowed(v)) v = role === 'veteran' ? 'desk' : 'check';
  VIEWS.forEach(x => $('#v-' + x).classList.toggle('hide', x !== v));
  document.querySelectorAll('nav a').forEach(a => {
    const r = a.dataset.role; a.classList.toggle('hide', !session || (r === 'staff' && !isStaff()) || (r === 'admin' && !isAdmin()));
    if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#acct').classList.toggle('hide', !session);
  if (v === 'account') $('#acct').setAttribute('aria-current', 'page'); else $('#acct').removeAttribute('aria-current');
  render(v);
}
addEventListener('hashchange', route);
function render(v = location.hash.slice(1) || 'check') { if (v === 'mine') renderMine(); if (v === 'desk') renderDesk(); if (v === 'ops') renderOps(); if (v === 'account') renderAccount(); }
$('#acct').addEventListener('click', () => { location.hash = '#account'; });

/* ---------- Shared case pieces ---------- */
function stepper(c) { const i = stIdx(c.status); return `<div class="stepper">${ST.map((s, j) => `<div class="${j <= i ? 'on' : ''}">${s[1]}</div>`).join('')}</div>`; }
function itemBtn(c, cur, sub) { return `<button class="item" data-id="${esc(c.id)}" aria-current="${c.id === cur}">${ICON[c.trade] || ''}<div><div class="t">${esc(c.desc || 'No description')}</div><div class="small">${esc(TR[c.trade]?.n || '')} · ${esc(sub)}</div></div></button>`; }
async function ensureUrls(c) {
  const need = (c.media || []).map(m => m.path).filter(p => p && !urls[p] && !urlPending.has(p));
  if (!need.length) return;
  need.forEach(p => urlPending.add(p));
  const { data } = await sb.storage.from('case-media').createSignedUrls(need, 3600);
  (data || []).forEach(d => { if (d.signedUrl) urls[d.path] = d.signedUrl; });
  need.forEach(p => urlPending.delete(p));
  render();
}
function gallery(c) {
  const m = c.media || []; if (!m.length) return '<div class="small">No photos or video attached.</div>';
  ensureUrls(c);
  return `<div class="gallery">${m.map(x => {
    const u = urls[x.path]; const t = String(x.type || '');
    if (!u) return '<div class="doc small" style="display:grid;place-items:center;height:150px;width:120px;border:1px solid var(--line);border-radius:10px">Loading…</div>';
    return t.startsWith('image/') ? `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Site photo"></a>` : t.startsWith('video/') ? `<video src="${esc(u)}" controls playsinline preload="metadata"></video>` : `<a class="doc" href="${esc(u)}" target="_blank" rel="noopener">${esc(x.name || 'File')}</a>`;
  }).join('')}</div>`;
}
function facts(c) { return `<div class="kv"><div><span>Property</span>${esc(c.property)}</div><div><span>Area</span>${esc(c.area || '–')}</div><div><span>Plan</span>${c.plan === 'cover' ? 'Home cover, £14/month' : 'One-off check, £29'}${cfg.payments && !c.demo ? (c.paid ? ' · paid' : ' · not paid yet') : ''}</div><div><span>Submitted</span>${esc(fmtDate(c.createdAt))}</div></div>`; }
function compare(c) { const q = +c.followUpQuote, v = c.verdict || {}; if (!q || !v.fairHigh) return null; if (q > v.fairHigh) return { t: 'over', d: q - v.fairHigh }; if (v.fairLow && q < v.fairLow) return { t: 'under', d: v.fairLow - q }; return { t: 'in', d: 0 }; }
function briefHtml(c, forOwner) {
  const b = c.brief;
  if (!b) return `<div class="small">${busy['b' + c.id] ? 'Preparing the AI brief…' : 'No AI brief yet.'}</div>`;
  const q = b.cost || {};
  return `<div class="ai"><p style="margin:0 0 10px">${esc(b.summary)}</p>
 <div class="kv"><div><span>Likely causes</span>${(b.likelyCauses || []).map(esc).join('; ') || '–'}</div><div><span>Urgency</span>${esc(b.urgency || '–')}</div>
 <div><span>Yours or the block's?</span>${esc(b.scope?.call || 'Unclear')}${b.scope?.why ? ' – ' + esc(b.scope.why) : ''}</div><div><span>Typical UK cost of the likely fix</span>${q.typicalLow != null && q.typicalHigh ? money(q.typicalLow) + ' to ' + money(q.typicalHigh) : '–'}${q.comment ? '<br><span style="display:inline;color:var(--mute)">' + esc(q.comment) + '</span>' : ''}</div></div>
 ${!forOwner && (b.likelyWork || []).length ? `<div style="margin-top:10px"><span class="small">Work a tradesperson would likely need to do</span><ul class="tight">${b.likelyWork.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
 ${(b.safetyFlags || []).length ? `<p><span class="pill bad">Safety</span> ${b.safetyFlags.map(esc).join('; ')}</p>` : ''}
 ${!forOwner && (b.parts || []).length ? `<div style="margin-top:10px"><span class="small">Parts benchmarks</span><ul class="tight">${b.parts.map(p => `<li>${esc(p.item)}: ${money(p.typicalPrice)}</li>`).join('')}</ul></div>` : ''}
 ${!forOwner && (b.questions || []).length ? `<div style="margin-top:10px"><span class="small">Ask on the call</span><ul class="tight">${b.questions.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
 ${(b.filmingGaps || []).length ? `<div style="margin-top:10px"><span class="small">${forOwner ? 'Have these ready for the call' : 'Missing from the footage'}</span><ul class="tight">${b.filmingGaps.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
 <p class="small" style="margin:10px 0 0">Prepared by AI from what was uploaded. Prices are estimates for the veteran to check.</p></div>`;
}
function verdictHtml(c) {
  const v = c.verdict; if (!v) return ''; const a = ASSESS[v.assessment] || ['', ''];
  return `<div class="verdict"><h3>STRAIGHT-UP VERDICT</h3><div class="head">${esc(v.headline)}</div>
 <p style="margin:0 0 14px"><span class="pill" style="color:#141b2d;background:${PILL[a[1]]}">${esc(a[0])}</span></p>
 <div class="kv"><div><span>A fair budget</span><div class="big">${v.fairLow || v.fairHigh ? money(v.fairLow) + ' to ' + money(v.fairHigh) : AVOIDED.includes(v.assessment) ? 'No tradesman needed' : 'To follow'}</div></div><div><span>Whose responsibility</span>${esc(v.scope || 'Unclear')}</div><div><span>From</span>${esc(c.demo ? 'Example veteran' : nameOf(c.veteranId))}, ${esc(fmtDate(c.verdictAt))}</div></div>
 ${v.summary ? `<p style="margin:14px 0 0">${esc(v.summary)}</p>` : ''}
 ${(v.scopeWorks || []).length ? `<div style="margin-top:12px"><span style="color:#c9d0da;font-size:13px">Ask tradesmen to quote for exactly this</span><ul class="tight">${v.scopeWorks.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
 ${(v.nextSteps || []).length ? `<div style="margin-top:12px"><span style="color:#c9d0da;font-size:13px">What to do next</span><ul class="tight">${v.nextSteps.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>`;
}

/* ---------- My checks ---------- */
function compareBlock(c) {
  const v = c.verdict; if (!v || !v.fairHigh) return ''; const r = compare(c);
  const res = !r ? '' : r.t === 'over' ? `<p style="margin:0 0 10px"><span class="pill bad">${money(r.d)} above the veteran's budget</span> Ask what's included beyond the scope above, or get another quote.</p>` : r.t === 'under' ? `<p style="margin:0 0 10px"><span class="pill acc">${money(r.d)} below the budget</span> Check it covers everything in the scope above.</p>` : `<p style="margin:0 0 10px"><span class="pill ok">Within the veteran's budget</span> Make sure it covers the scope above, then you're good to go.</p>`;
  const own = c.createdBy === me;
  return `<div class="card" style="margin-top:16px"><h3 style="font-size:18px;margin-bottom:6px">Got a quote since?</h3>${r ? `<p class="small" style="margin:0 0 8px">${own ? 'You' : 'The homeowner'} entered ${money(c.followUpQuote)}.</p>` + res : '<p class="small" style="margin:0 0 10px">Enter the amount to see how it compares with the veteran\'s budget.</p>'}
 ${own ? `<div style="display:flex;gap:10px;flex-wrap:wrap"><input id="fq" inputmode="decimal" placeholder="Quote amount, £ incl. VAT" style="flex:1 1 180px" aria-label="Quote amount in pounds"><button class="btn" data-act="fq" data-id="${esc(c.id)}">${r ? 'Update' : 'Compare'}</button></div>` : ''}</div>`;
}
function renderMine() {
  const mine = cases.filter(c => c.createdBy === me).sort((a, b) => b.createdAt - a.createdAt);
  const ex = cases.filter(c => c.demo).sort((a, b) => b.createdAt - a.createdAt);
  const sub = c => ST[stIdx(c.status)][1];
  $('#mineList').innerHTML = mine.length ? mine.map(c => itemBtn(c, selMine, sub(c))).join('') : `<div class="empty">${loaded ? 'No checks yet. <a href="#check">Start one</a>.' : 'Loading…'}</div>`;
  $('#exHead').textContent = ex.length ? 'Example cases' : ''; $('#exList').innerHTML = ex.map(c => itemBtn(c, selMine, sub(c))).join('');
  if (!selMine || !cases.find(c => c.id === selMine)) selMine = (mine[0] || ex[0] || {}).id;
  const c = cases.find(x => x.id === selMine);
  const box = $('#mineDetail'); if (box.contains(document.activeElement) && document.activeElement.matches('input') && box.dataset.id === selMine) return; box.dataset.id = selMine || '';
  box.innerHTML = !c ? '' : `<div class="card"><div class="dh">${ICON[c.trade]}<div><h2>${esc(TR[c.trade]?.n)} check</h2><div class="small">${esc(c.desc)}</div></div></div>${stepper(c)}
  ${cfg.payments && !c.paid && !c.demo && c.createdBy === me ? `<div class="cta" style="margin:0 0 12px"><strong>Payment needed to book your call</strong><p class="small" style="margin:4px 0 10px">Your case is saved. Pay to put it in the veterans' queue.</p><button class="btn pri" data-act="pay" data-id="${esc(c.id)}">Pay ${c.plan === 'cover' ? '£14/month' : '£29'}</button></div>` : ''}
  ${c.status === 'scheduled' && c.slot ? `<div class="card" style="background:var(--soft);border:0;margin-bottom:12px"><strong>Your call: ${esc(fmtDate(c.slot))}</strong> with ${esc(nameOf(c.veteranId))}<br>${isHttps(c.callLink) ? `<a class="btn pri" style="margin-top:10px" href="${esc(c.callLink)}" target="_blank" rel="noopener">Join video call</a>` : '<span class="small">The call link will appear here.</span>'}</div>` : ''}
  ${verdictHtml(c)}
  ${compareBlock(c)}
  ${c.verdict && c.plan !== 'cover' && !c.converted && !profile?.cover_active && c.createdBy === me ? `<div class="cta">${c.coverInterest && !cfg.payments ? '<strong>Thanks, we\'ll be in touch to set up your cover.</strong>' : `<strong>Keep a veteran on call for £14 a month</strong><p class="small" style="margin:4px 0 10px">Unlimited 15-minute video calls across plumbing, electrics, mechanical and A/C.</p><button class="btn pri" data-act="cover" data-id="${esc(c.id)}">${cfg.payments ? 'Start home cover' : 'I\'m interested in home cover'}</button>`}</div>` : ''}
  <div class="sec"><h3>What we sent the veteran</h3>${facts(c)}<div style="margin-top:12px">${gallery(c)}</div></div>
  <div class="sec"><h3>AI brief</h3>${briefHtml(c, true)}</div></div>`;
}
$('#v-mine').addEventListener('click', async e => {
  const it = e.target.closest('.item'); if (it) { selMine = it.dataset.id; renderMine(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return; const id = b.dataset.id;
  if (b.dataset.act === 'fq') { const n = parseFloat(String($('#fq').value).replace(/[£,\s]/g, '')); if (!(n > 0)) return toast('Enter the quote amount in pounds.'); document.activeElement.blur(); await patch(id, { followUpQuote: n, followUpAt: Date.now() }); return; }
  if (b.dataset.act === 'pay') return checkout(id, cases.find(c => c.id === id)?.plan || 'check');
  if (b.dataset.act === 'cover') { if (cfg.payments) return checkout(id, 'upgrade'); await patch(id, { coverInterest: true }); toast('Noted. The team will contact you about cover.'); }
});
async function checkout(caseId, kind) {
  try { const { url } = await api('/api/checkout', { caseId, kind }); if (isHttps(url)) location.href = url; else toast('Payment page unavailable.'); }
  catch (err) { toast(err.message || 'Payment page unavailable.'); }
}

/* ---------- Veteran desk ---------- */
const STF = { open: ['Open', c => !c.veteranId && c.status !== 'verdict'], mine: ['Mine', c => c.veteranId === me && c.status !== 'verdict'], done: ['Done', c => c.status === 'verdict'], all: ['All', () => true] };
function renderDesk() {
  $('#stChips').innerHTML = Object.entries(STF).map(([k, v]) => `<button data-st="${k}" aria-pressed="${k === deskSt}">${v[0]} (${cases.filter(v[1]).length})</button>`).join('');
  $('#trChips').innerHTML = [['all', 'All trades'], ...Object.entries(TR).map(([k, t]) => [k, t.n])].map(([k, n]) => `<button data-tr="${k}" aria-pressed="${k === deskTr}">${esc(n)}</button>`).join('');
  const list = cases.filter(STF[deskSt][1]).filter(c => deskTr === 'all' || c.trade === deskTr).sort((a, b) => a.createdAt - b.createdAt);
  $('#deskList').innerHTML = list.length ? list.map(c => itemBtn(c, selDesk, `${c.area || c.property} · ${ST[stIdx(c.status)][1]}${cfg.payments && !c.paid && !c.demo ? ' · unpaid' : ''}`)).join('') : `<div class="empty">${loaded ? 'Nothing here.' : 'Loading…'}</div>`;
  if (!selDesk || !cases.find(c => c.id === selDesk)) selDesk = (list[0] || {}).id;
  renderDeskDetail();
}
function initDraft(c) { const v = c.verdict || {}, b = c.brief || {}, q = b.cost || {}; return { slot: toLocalInput(c.slot), link: c.callLink || '', notes: '', assessment: v.assessment || 'tradesman', scope: v.scope || b.scope?.call || 'Unclear', fairLow: v.fairLow ?? q.typicalLow ?? '', fairHigh: v.fairHigh ?? q.typicalHigh ?? '', headline: v.headline || '', summary: v.summary || '', works: (v.scopeWorks || b.likelyWork || []).join('\n'), next: (v.nextSteps || []).join('\n') }; }
function renderDeskDetail(force) {
  const box = $('#deskDetail'); if (!force && box.contains(document.activeElement) && document.activeElement.matches('input,textarea,select')) return;
  const c = cases.find(x => x.id === selDesk); if (!c) { box.innerHTML = ''; return; }
  const mineCase = c.veteranId === me || (isAdmin() && c.veteranId); const d = drafts[c.id] || (drafts[c.id] = initDraft(c));
  let act = '';
  if (c.status === 'verdict') act = '';
  else if (!c.veteranId) act = `<button class="btn pri" data-act="claim">Take this case</button>`;
  else if (!mineCase) act = `<div class="small">Taken by ${esc(nameOf(c.veteranId))}.</div>`;
  else act = `<div class="form2">
   <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn" data-act="prep">${c.prepStart ? 'Stop prep timer' : 'Start prep timer'}</button><span class="small" id="prepT">Prep so far: ${Math.round(c.prepMinutes || 0)} min</span></div>
   <div class="row2"><div><label class="small" for="slot">Call time</label><input id="slot" type="datetime-local" value="${esc(d.slot)}"></div><div><label class="small" for="link">Video call link (Teams, Meet, Zoom)</label><input id="link" placeholder="https://" value="${esc(d.link)}"></div></div>
   <button class="btn" data-act="book">${c.status === 'scheduled' ? 'Update booking' : 'Book the call'}</button></div>`;
  const vform = mineCase && c.status !== 'verdict' ? `<div class="sec"><h3>Straight-Up Verdict</h3><div class="form2">
   <div><label class="small" for="notes">Your notes from the call</label><textarea id="notes" rows="4" placeholder="Rough notes are fine: what you saw, what it should cost, who should fix it">${esc(d.notes)}</textarea></div>
   ${cfg.ai ? `<div><button class="btn" data-act="draft">${busy['v' + c.id] ? 'Drafting…' : 'Draft the write-up with AI'}</button></div>` : ''}
   <div class="row2"><div><label class="small" for="assessment">Assessment</label><select id="assessment">${Object.entries(ASSESS).map(([k, a]) => `<option value="${k}" ${d.assessment === k ? 'selected' : ''}>${a[0]}</option>`).join('')}</select></div>
   <div><label class="small" for="scope">Whose responsibility</label><select id="scope">${SCOPE.map(s => `<option ${d.scope === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
   <div class="row2"><div><label class="small" for="fairLow">Fair budget from (£)</label><input id="fairLow" inputmode="decimal" value="${esc(d.fairLow)}"></div><div><label class="small" for="fairHigh">Fair budget to (£)</label><input id="fairHigh" inputmode="decimal" value="${esc(d.fairHigh)}"></div></div>
   <div class="small" style="margin-top:-6px">Leave the budget blank if no tradesman is needed.</div>
   <div><label class="small" for="headline">Headline for the homeowner</label><input id="headline" value="${esc(d.headline)}" placeholder="One plain sentence"></div>
   <div><label class="small" for="summary">Explanation</label><textarea id="summary" rows="3">${esc(d.summary)}</textarea></div>
   <div><label class="small" for="works">What to ask tradesmen to quote for (one per line)</label><textarea id="works" rows="3">${esc(d.works)}</textarea></div>
   <div><label class="small" for="next">What to do next (one per line)</label><textarea id="next" rows="3">${esc(d.next)}</textarea></div>
   <button class="btn pri" data-act="verdict">Send verdict to homeowner</button></div></div>` : '';
  box.innerHTML = `<div class="card"><div class="dh">${ICON[c.trade]}<div><h2>${esc(TR[c.trade]?.n)}${c.area ? ' in ' + esc(c.area) : ''}</h2><div class="small">${esc(c.demo ? 'Example homeowner' : nameOf(c.createdBy))} · ${esc(c.property)}</div></div></div>${stepper(c)}
  ${c.status === 'scheduled' && isHttps(c.callLink) ? `<p><a class="btn pri" href="${esc(c.callLink)}" target="_blank" rel="noopener">Join call, ${esc(fmtDate(c.slot))}</a></p>` : ''}
  ${act}
  <div class="sec"><h3>Homeowner's description</h3><p style="margin:0">${esc(c.desc)}</p><div style="margin-top:12px">${facts(c)}</div></div>
  <div class="sec"><h3>AI brief</h3>${briefHtml(c, false)}${cfg.ai && !busy['b' + c.id] && c.status !== 'verdict' ? `<button class="btn" style="margin-top:10px" data-act="brief">${c.brief ? 'Redo the brief' : 'Prepare AI brief'}</button>` : ''}</div>
  <div class="sec"><h3>Footage</h3>${gallery(c)}</div>
  ${c.followUpQuote ? `<div class="sec"><h3>Quote received afterwards</h3>${money(c.followUpQuote)}${(r => r ? (r.t === 'over' ? `, ${money(r.d)} above your budget` : r.t === 'under' ? `, ${money(r.d)} below your budget` : ', within your budget') : '')(compare(c))}</div>` : ''}
  ${vform}${verdictHtml(c)}</div>`;
}
const FIELDS = ['slot', 'link', 'notes', 'assessment', 'scope', 'fairLow', 'fairHigh', 'headline', 'summary', 'works', 'next'];
$('#deskDetail').addEventListener('input', e => { const c = cases.find(x => x.id === selDesk); if (!c) return; if (FIELDS.includes(e.target.id)) drafts[c.id][e.target.id] = e.target.value; });
$('#v-desk').addEventListener('click', async e => {
  const it = e.target.closest('.item'); if (it) { selDesk = it.dataset.id; renderDesk(); renderDeskDetail(true); return; }
  const st = e.target.closest('[data-st]'); if (st) { deskSt = st.dataset.st; selDesk = null; renderDesk(); return; }
  const tr = e.target.closest('[data-tr]'); if (tr) { deskTr = tr.dataset.tr; selDesk = null; renderDesk(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return; const c = cases.find(x => x.id === selDesk); if (!c) return; const d = drafts[c.id];
  const a = b.dataset.act;
  if (a === 'claim') return claim(c);
  if (a === 'brief') return genBrief(c.id);
  if (a === 'prep') { if (c.prepStart) { const add = (Date.now() - c.prepStart) / 60000; await patch(c.id, { prepStart: null, prepMinutes: Math.round(((c.prepMinutes || 0) + add) * 10) / 10 }); } else await patch(c.id, { prepStart: Date.now() }); return; }
  if (a === 'book') {
    if (!d.slot) return toast('Pick a call time first.'); if (d.link && !isHttps(d.link)) return toast('The call link must start with https://');
    await patch(c.id, { slot: new Date(d.slot).toISOString(), callLink: d.link || '', status: 'scheduled', scheduledAt: Date.now() }); toast('Call booked. The homeowner sees it under My checks.'); return;
  }
  if (a === 'draft') return draftVerdict(c);
  if (a === 'verdict') {
    if (!d.headline.trim()) return toast('Add a headline for the homeowner.');
    const num = v => v === '' || v == null || isNaN(+v) ? null : +v;
    const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
    const extra = c.prepStart ? { prepStart: null, prepMinutes: Math.round(((c.prepMinutes || 0) + (Date.now() - c.prepStart) / 60000) * 10) / 10 } : {};
    const ok = await patch(c.id, { ...extra, status: 'verdict', verdictAt: Date.now(), verdict: { assessment: d.assessment, scope: d.scope, fairLow: num(d.fairLow), fairHigh: num(d.fairHigh), headline: d.headline.trim(), summary: d.summary.trim(), scopeWorks: lines(d.works), nextSteps: lines(d.next) } });
    if (ok) toast('Verdict sent.');
  }
});
setInterval(() => { const c = cases.find(x => x.id === selDesk); const el = $('#prepT'); if (c && el && c.prepStart) el.textContent = `Prep running: ${Math.round((c.prepMinutes || 0) + (Date.now() - c.prepStart) / 60000)} min`; }, 15000);

async function claim(c) {
  const { data, error } = await sb.from('cases').update({ veteran_id: me, status: stIdx(c.status) < 2 ? 'claimed' : c.status, claimed_at: new Date().toISOString() }).eq('id', c.id).is('veteran_id', null).select();
  if (error) return fail(error);
  if (!data || !data.length) return toast('Someone else has just taken this case.');
  upsert(fromRow(data[0])); deskSt = 'mine'; renderDesk(); toast('Case is yours. Start the prep timer while you read the brief.');
}

/* ---------- Validation (admin) ---------- */
function renderOps() {
  const cs = cases.filter(c => incDemo || !c.demo);
  const checks = cs.filter(c => c.plan !== 'cover'), verd = cs.filter(c => c.status === 'verdict'), checkV = checks.filter(c => c.status === 'verdict');
  const conv = checks.filter(c => c.converted).length;
  const members = team.length ? team.filter(t => t.cover_active).length : cs.filter(c => c.plan === 'cover').length + conv;
  const avoided = verd.filter(c => AVOIDED.includes(c.verdict?.assessment)).length;
  const cmp = verd.map(compare).filter(Boolean), over = cmp.filter(r => r.t === 'over'), inR = cmp.filter(r => r.t !== 'over');
  const overSum = over.reduce((s, r) => s + r.d, 0);
  const prep = cs.filter(c => c.prepMinutes > 0); const avgPrep = prep.length ? prep.reduce((s, c) => s + c.prepMinutes, 0) / prep.length : NaN;
  const tt = verd.filter(c => c.verdictAt && c.createdAt); const avgH = tt.length ? tt.reduce((s, c) => s + (c.verdictAt - c.createdAt), 0) / tt.length / 36e5 : NaN;
  const cr = checkV.length ? conv / checkV.length : NaN;
  $('#kpis').innerHTML = [
    ['Checks', cs.length, `${checks.length} one-off, ${cs.length - checks.length} on cover`],
    ['One-off checks converted to cover', pct(cr), 'Target 25 to 35%', true],
    ['Call-outs avoided', verd.length ? pct(avoided / verd.length) : '–', `${avoided} of ${verd.length} verdicts needed no tradesman`],
    ['Veteran prep time', isFinite(avgPrep) ? Math.round(avgPrep) + ' min' : '–', isFinite(avgH) ? `${avgH < 48 ? Math.round(avgH) + ' h' : Math.round(avgH / 24) + ' days'} from submission to verdict` : 'Average per case']
  ].map(k => `<div class="kpi ${k[3] ? 'hl' : ''}"><span class="small">${k[0]}</span><b>${esc(k[1])}</b><span class="small">${esc(k[2])}</span></div>`).join('');
  const bars = rows => { const max = Math.max(1, ...rows.map(r => r[1])); return rows.map(r => `<div class="bar"><span>${esc(r[0])}</span><i style="width:${r[1] / max * 100}%;${r[2] ? 'background:' + r[2] : ''}"></i><span>${r[1]}</span></div>`).join(''); };
  $('#funnel').innerHTML = bars([['Submitted', cs.length], ['AI brief ready', cs.filter(c => c.brief).length], ['Call booked', cs.filter(c => stIdx(c.status) >= 3).length], ['Verdict', verd.length], ['Quote compared', cmp.length], ['Cover interest', cs.filter(c => c.coverInterest || c.converted).length], ['Converted', conv]]);
  $('#assess').innerHTML = bars(Object.entries(ASSESS).map(([k, a]) => [a[0], verd.filter(c => c.verdict?.assessment === k).length, a[1] === 'ok' ? 'var(--ok)' : a[1] === 'bad' ? 'var(--bad)' : a[1] === 'acc' ? 'var(--acc)' : 'var(--mute)']));
  $('#bytrade').innerHTML = bars(Object.entries(TR).map(([k, t]) => [t.n, cs.filter(c => c.trade === k).length, `var(--${k === 'plumbing' ? 'pl' : k === 'electrics' ? 'el' : k === 'mechanical' ? 'me' : 'ac'})`]));
  const calls = verd.length, payout = calls * 14, checkRev = checks.length * 29, mrr = members * 14;
  $('#econ').innerHTML = [['One-off check revenue', money(checkRev)], ['Veteran payouts', money(payout) + ` (${calls} calls)`], ['Contribution per check', money(29 - 14)], ['Cover run-rate', money(mrr) + '/month, ' + members + ' member' + (members === 1 ? '' : 's')], ['Quotes later compared', cmp.length ? `${cmp.length}, ${pct(inR.length / cmp.length)} within budget` : 'None yet'], ['Overcharging spotted', over.length ? `${money(overSum)} across ${over.length} quote${over.length === 1 ? '' : 's'}` : 'None yet']].map(x => `<div><span>${x[0]}</span><strong style="font:700 22px 'Space Grotesk'">${esc(x[1])}</strong></div>`).join('');
  $('#teamTable').innerHTML = `<thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Cover</th><th>Role</th></tr></thead><tbody>${team.map(t => `<tr><td>${esc(t.full_name || '–')}</td><td>${esc(t.email)}</td><td>${esc(fmtDate(t.created_at))}</td><td>${t.cover_active ? 'Active' : ''}</td><td>${t.id === me ? esc(t.role) : `<select data-role-for="${esc(t.id)}" aria-label="Role">${['owner', 'veteran', 'admin'].map(r => `<option value="${r}" ${t.role === r ? 'selected' : ''}>${r === 'owner' ? 'Homeowner' : r === 'veteran' ? 'Veteran' : 'Admin'}</option>`).join('')}</select>`}</td></tr>`).join('') || '<tr><td colspan="5">Loading…</td></tr>'}</tbody>`;
  $('#caseTable').innerHTML = `<thead><tr><th>Submitted</th><th>Trade</th><th>Status</th><th>Verdict</th><th>Budget</th><th>Quote later</th><th>Prep</th><th>Converted</th></tr></thead><tbody>${cs.slice().sort((a, b) => b.createdAt - a.createdAt).map(c => `<tr><td>${esc(fmtDate(c.createdAt))}${c.demo ? ' <span class="pill">example</span>' : ''}</td><td>${esc(TR[c.trade]?.n)}</td><td>${esc(ST[stIdx(c.status)][1])}</td><td>${esc(ASSESS[c.verdict?.assessment]?.[0] || '')}</td><td>${c.verdict?.fairHigh ? money(c.verdict.fairLow) + '–' + money(c.verdict.fairHigh) : ''}</td><td>${c.followUpQuote ? money(c.followUpQuote) : ''}</td><td>${c.prepMinutes ? Math.round(c.prepMinutes) + ' min' : ''}</td><td>${c.plan === 'cover' ? 'Cover plan' : `<input type="checkbox" data-conv="${esc(c.id)}" ${c.converted ? 'checked' : ''} aria-label="Converted to cover">`}</td></tr>`).join('') || '<tr><td colspan="8">No cases yet.</td></tr>'}</tbody>`;
}
$('#incDemo').addEventListener('change', e => { incDemo = e.target.checked; renderOps(); });
$('#caseTable').addEventListener('change', e => { const id = e.target.dataset.conv; if (id) patch(id, { converted: e.target.checked, convertedAt: e.target.checked ? Date.now() : null }); });
$('#teamTable').addEventListener('change', async e => {
  const id = e.target.dataset.roleFor; if (!id) return;
  const { error } = await sb.from('profiles').update({ role: e.target.value }).eq('id', id);
  if (error) return fail(error);
  const t = team.find(x => x.id === id); if (t) t.role = e.target.value; toast('Role updated.');
});
async function loadTeam() { const { data, error } = await sb.rpc('admin_team'); if (!error) { team = data || []; data.forEach(t => { if (t.full_name) names[t.id] = t.full_name; }); render(); } }

/* ---------- Account ---------- */
function renderAccount() {
  $('#acctEmail').textContent = session?.user?.email ? 'Signed in as ' + session.user.email : '';
  if (document.activeElement !== $('#fullName')) $('#fullName').value = profile?.full_name || '';
  $('#acctRole').textContent = role === 'admin' ? 'You are an admin: you can use the veteran desk and the validation page.' : role === 'veteran' ? 'You are a veteran: you can take cases on the veteran desk.' : profile?.cover_active ? 'Home cover is active on your account.' : '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const tip = $('#installTip');
  if (standalone) tip.textContent = '';
  else if (deferredInstall) tip.innerHTML = '<button class="btn pri" id="installBtn" type="button">Install the app on this device</button>';
  else tip.textContent = ios ? 'To install: tap the Share button in Safari, then Add to Home Screen.' : 'To install: open your browser menu and choose Install app or Add to Home screen.';
}
$('#nameForm').addEventListener('submit', async e => {
  e.preventDefault(); const n = $('#fullName').value.trim(); if (!n) return toast('Enter your name.');
  const { error } = await sb.from('profiles').update({ full_name: n }).eq('id', me);
  if (error) return fail(error); profile.full_name = n; names[me] = n; toast('Saved.');
  if (sessionStorage.getItem('wh-after-name')) { sessionStorage.removeItem('wh-after-name'); location.hash = role === 'veteran' ? '#desk' : '#check'; }
});
$('#signOut').addEventListener('click', async () => { await sb.auth.signOut(); location.hash = '#signin'; });
let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; render(); });
$('#installTip').addEventListener('click', async e => { if (e.target.id === 'installBtn' && deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); } });

/* ---------- Sign in: password, emailed link, or emailed code ---------- */
let pendingEmail = '';
const msg = t => { $('#signinMsg').textContent = t; };
const emailOk = () => { const e = $('#email').value.trim(); if (!/^\S+@\S+\.\S+$/.test(e)) { msg('Enter a valid email address.'); return ''; } return e; };
const netErr = m => /fetch|network|load failed/i.test(m || '') ? `Can't reach the sign-in service. Check your connection and try again.` : /rate limit|too many/i.test(m || '') ? 'We can\'t send any more emails just now. Please try again in an hour, or ask the Wise Heads team to help you sign up.' : m;
$('#pwForm').addEventListener('submit', async e => {
  e.preventDefault(); const email = emailOk(); if (!email) return; const password = $('#password').value;
  if (!password) return msg('Enter your password, or use "Email me a sign-in link instead".');
  msg('Signing in…');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (!error) return msg('');
  msg(/confirm/i.test(error.message) ? 'Please confirm your email first: tap the link we sent you, then come back and sign in.' : /invalid/i.test(error.message) ? 'Email or password not recognised. If you haven\'t set a password yet, use the sign-in link, then set one on your Account page.' : netErr(error.message));
});
$('#createBtn').addEventListener('click', async () => {
  const email = emailOk(); if (!email) return; const password = $('#password').value;
  if (password.length < 8) return msg('Choose a password of at least 8 characters, then tap Create an account.');
  msg('Creating your account…');
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + '/' } });
  if (error) return msg(/registered|exists/i.test(error.message) ? 'There\'s already an account with this email. Sign in, or use the sign-in link.' : netErr(error.message));
  if (data.session) return msg('');
  msg('Nearly done: we\'ve emailed you a link to confirm your address. Tap it (it may open in Safari), then come back here and sign in with your email and password.');
});
$('#linkBtn').addEventListener('click', async () => {
  const email = emailOk(); if (!email) return;
  msg('Sending…');
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + '/' } });
  if (error && /rate limit|too many/i.test(error.message || '')) return msg(netErr(error.message));
  if (error) return msg(/fetch|network|load failed/i.test(error.message || '') ? `Can't reach the sign-in service at ${cfg.url}. Check SUPABASE_URL in Vercel: it should look like https://abcdefgh.supabase.co, with nothing after .co. Then redeploy.` : error.message);
  pendingEmail = email; $('#pwForm').classList.add('hide'); $('#codeForm').classList.remove('hide');
  msg(`Check your email at ${email} and tap the sign-in link. If the email shows a code instead, enter it here.`);
});
$('#codeForm').addEventListener('submit', async e => {
  e.preventDefault(); const token = $('#code').value.replace(/\s/g, ''); if (!token) return;
  msg('Checking…');
  const { error } = await sb.auth.verifyOtp({ email: pendingEmail, token, type: 'email' });
  msg(error ? 'That code didn\'t work. Check it, or ask for a new one.' : '');
});
$('#backEmail').addEventListener('click', () => { $('#codeForm').classList.add('hide'); $('#pwForm').classList.remove('hide'); msg(''); });
$('#passForm').addEventListener('submit', async e => {
  e.preventDefault(); const p = $('#newPass').value;
  if (p.length < 8) return toast('Use at least 8 characters.');
  const { error } = await sb.auth.updateUser({ password: p });
  if (error) return toast(/weak|short|pwned|leaked/i.test(error.message) ? 'Choose a stronger password.' : 'Couldn\'t save the password. Try again.');
  $('#newPass').value = ''; toast('Password saved. You can now sign in with your email and password.');
});

/* ---------- Data ---------- */
function upsert(c) { const i = cases.findIndex(x => x.id === c.id); if (i >= 0) cases[i] = c; else cases.unshift(c); }
async function patch(id, data) {
  const { data: rows, error } = await sb.from('cases').update(toRow(data)).eq('id', id).select();
  if (error) { fail(error); return false; }
  if (rows && rows[0]) upsert(fromRow(rows[0]));
  render(); return true;
}
function fail(err) { console.error(err); toast(/row-level security|permission|only/i.test(err?.message || '') ? 'You don\'t have permission to do that.' : 'That didn\'t save. Check your connection and try again.'); }
async function loadCases() {
  const { data, error } = await sb.from('cases').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) { banner('Cases couldn\'t be loaded. Check your connection and reopen the app.'); return; }
  cases = data.map(fromRow); loaded = true; banner(''); render(); resolveNames();
}
function subscribe() {
  if (channel) return;
  channel = sb.channel('cases-live').on('postgres_changes', { event: '*', schema: 'public', table: 'cases' }, p => {
    if (p.eventType === 'DELETE') cases = cases.filter(c => c.id !== p.old.id);
    else { upsert(fromRow(p.new)); if (drafts[p.new.id] && p.new.status === 'verdict') delete drafts[p.new.id]; }
    render(); resolveNames();
  }).subscribe();
}
async function resolveNames() {
  const ids = [...new Set(cases.flatMap(c => [c.createdBy, c.veteranId]))].filter(id => id && !(id in names));
  if (!ids.length) return;
  ids.forEach(id => names[id] = names[id] || '');
  const { data } = await sb.from('profiles').select('id, full_name').in('id', ids);
  (data || []).forEach(p => { names[p.id] = p.full_name || ''; });
  render();
}

/* ---------- Submitting a case ---------- */
$('#intake').addEventListener('submit', async e => {
  e.preventDefault();
  if (!session) return route();
  const desc = $('#desc').value.trim(); if (desc.length < 10) return toast('Describe the problem in a sentence or two.');
  if (!$('#agree').checked) return toast('Please tick the box to confirm you understand the service.');
  const btn = $('#send'), prog = $('#prog'); btn.disabled = true;
  const id = crypto.randomUUID(); const files = [...$('#media').files]; const media = [], failed = [];
  let imgs = [];
  try { prog.textContent = 'Getting your footage ready…'; imgs = await imagesFromBlobs(files.map(f => ({ blob: f, type: f.type }))); } catch { imgs = []; }
  for (const [i, f] of files.entries()) {
    prog.textContent = `Uploading ${i + 1} of ${files.length}: ${f.name}`;
    const path = `${me}/${id}/${i}-${f.name.replace(/[^\w.\-]+/g, '_').slice(-60)}`;
    const { error } = await sb.storage.from('case-media').upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (error) failed.push(f.name); else media.push({ path, type: f.type, name: f.name, kind: 'site' });
  }
  const plan = profile?.cover_active ? 'cover' : document.querySelector('input[name=plan]:checked').value;
  prog.textContent = 'Saving your case…';
  const { data, error } = await sb.from('cases').insert({ id, created_by: me, trade: document.querySelector('input[name=trade]:checked').value, property: $('#prop').value, area: $('#area').value.trim().toUpperCase(), descr: desc, plan, media }).select();
  if (error) { btn.disabled = false; prog.textContent = ''; return fail(error); }
  upsert(fromRow(data[0]));
  if (cfg.ai) { prog.textContent = 'Preparing your AI brief (about 20 seconds)…'; await genBrief(id, imgs); }
  $('#intake').reset(); film(); btn.disabled = false; prog.textContent = failed.length ? `Saved, but these files didn't upload: ${failed.join(', ')}` : '';
  selMine = id;
  if (cfg.payments && !profile?.cover_active) { prog.textContent = 'Taking you to payment…'; return checkout(id, plan); }
  location.hash = '#mine';
});

/* Pictures for the AI: photos are shrunk, videos give three stills. */
function frames(src, n = 3) {
  return new Promise(res => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = src; const out = []; let i = 0;
    const done = () => { clearTimeout(to); v.removeAttribute('src'); v.load(); res(out); }; const to = setTimeout(done, 20000);
    v.onerror = done;
    v.onloadedmetadata = () => {
      const d = isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
      const seek = () => { if (i >= n) return done(); v.currentTime = d * (i + 1) / (n + 1); };
      v.onseeked = () => { try { const cv = document.createElement('canvas'), s = Math.min(1, 768 / (v.videoWidth || 768)); cv.width = (v.videoWidth || 768) * s; cv.height = (v.videoHeight || 432) * s; cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); cv.toBlob(b => { b && out.push(b); i++; seek(); }, 'image/jpeg', 0.8); } catch { done(); } };
      seek();
    };
  });
}
async function shrink(blob) { try { const bm = await createImageBitmap(blob); const s = Math.min(1, 1024 / Math.max(bm.width, bm.height)); const cv = document.createElement('canvas'); cv.width = bm.width * s; cv.height = bm.height * s; cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height); return await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82)); } catch { return null; } }
const toB64 = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.onerror = () => r(null); fr.readAsDataURL(b); });
async function imagesFromBlobs(items) {
  const out = [];
  for (const { blob, url, type } of items) {
    const t = String(type || blob?.type || '');
    if (t.startsWith('image/')) { const b = await shrink(blob || await fetch(url).then(r => r.blob())); b && out.push(b); }
    else if (t.startsWith('video/')) { const src = url || URL.createObjectURL(blob); out.push(...await frames(src)); if (!url) URL.revokeObjectURL(src); }
    if (out.length >= 6) break;
  }
  return (await Promise.all(out.slice(0, 6).map(toB64))).filter(Boolean);
}
async function genBrief(id, imgs) {
  const c = cases.find(x => x.id === id); if (!c) return;
  busy['b' + id] = true; render();
  try {
    if (!imgs) { await ensureUrls(c); imgs = await imagesFromBlobs((c.media || []).filter(m => urls[m.path]).map(m => ({ url: urls[m.path], type: m.type }))); }
    const { brief, status } = await api('/api/brief', { caseId: id, images: imgs });
    const cur = cases.find(x => x.id === id); if (cur) { cur.brief = brief; cur.status = status || cur.status; } delete drafts[id];
  } catch (err) { toast(err.status === 429 ? 'The AI is busy. Try again in a minute.' : 'The AI brief didn\'t work this time. A veteran can redo it from the desk.'); }
  finally { busy['b' + id] = false; render(); }
}
async function draftVerdict(c) {
  const d = drafts[c.id]; if (!d.notes.trim()) return toast('Write a few notes from the call first.');
  busy['v' + c.id] = true; renderDeskDetail(true);
  try {
    const r = await api('/api/draft', { caseId: c.id, notes: d.notes });
    if (ASSESS[r.assessment]) d.assessment = r.assessment; if (SCOPE.includes(r.scope)) d.scope = r.scope;
    if (r.fairLow != null) d.fairLow = Math.round(r.fairLow); else if (r.fairHigh == null) d.fairLow = '';
    if (r.fairHigh != null) d.fairHigh = Math.round(r.fairHigh); else d.fairHigh = '';
    d.headline = r.headline || d.headline; d.summary = r.summary || d.summary;
    if (Array.isArray(r.scopeWorks)) d.works = r.scopeWorks.join('\n'); if (Array.isArray(r.nextSteps)) d.next = r.nextSteps.join('\n');
    toast('Draft ready. Check it before you send.');
  } catch (err) { toast(err.status === 429 ? 'The AI is busy. Try again in a minute.' : 'Couldn\'t draft it this time.'); }
  finally { busy['v' + c.id] = false; renderDeskDetail(true); }
}

/* ---------- Start-up ---------- */
async function afterSignIn() {
  me = session.user.id;
  for (let i = 0; i < 3 && !profile; i++) { const { data } = await sb.from('profiles').select('*').eq('id', me).maybeSingle(); profile = data; if (!profile) await new Promise(r => setTimeout(r, 700)); }
  profile = profile || { id: me, role: 'owner' }; role = profile.role || 'owner'; names[me] = profile.full_name || '';
  $('#payNote').textContent = profile.cover_active ? 'Your home cover is active, so there\'s nothing to pay.' : cfg.payments ? 'You\'ll pay securely by card after sending your case.' : 'Payment isn\'t switched on yet: the team will be in touch.';
  if (!profile.full_name) { sessionStorage.setItem('wh-after-name', '1'); location.hash = '#account'; toast('Welcome! Add your name to finish setting up.'); }
  route(); await loadCases(); subscribe(); if (isAdmin()) loadTeam();
  const q = new URLSearchParams(location.search);
  if (q.get('paid')) { toast('Payment received. Thank you!'); selMine = q.get('paid'); history.replaceState(null, '', location.pathname + '#mine'); route(); }
  else if (q.get('cancelled')) { toast('Payment cancelled. Your case is saved: pay any time from My checks.'); history.replaceState(null, '', location.pathname + '#mine'); route(); }
}
(async () => {
  try { cfg = await fetch('/api/config').then(r => r.json()); } catch { cfg = {}; }
  if (!cfg.url || !cfg.anonKey || !window.supabase) { banner('The app isn\'t connected to its database yet. See the setup guide (README).'); route(); return; }
  cfg.url = String(cfg.url).trim().replace(/^["']|["']$/g, '').replace(/\/(rest|auth)\/v1.*$/, '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/\s]+$/.test(cfg.url) || /supabase\.com\/dashboard/.test(cfg.url)) banner(`SUPABASE_URL looks wrong (${cfg.url}). Copy the Project URL from Supabase, which looks like https://abcdefgh.supabase.co, into Vercel and redeploy.`);
  // A sign-in link that has expired or been used comes back with an error in the address.
  const linkErr = new URLSearchParams(location.hash.slice(1)).get('error_description') || new URLSearchParams(location.search).get('error_description');
  sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } });
  const { data } = await sb.auth.getSession(); session = data.session;
  sb.auth.onAuthStateChange((ev, s) => {
    const was = session?.user?.id; session = s;
    if (s && s.user.id !== was) { profile = null; afterSignIn(); }
    else if (!s) { me = null; profile = null; role = 'owner'; cases = []; team = []; if (channel) { sb.removeChannel(channel); channel = null; } route(); }
  });
  if (session) afterSignIn(); else { if (linkErr) { history.replaceState(null, '', location.pathname); $('#signinMsg').textContent = 'That sign-in link has expired or was already used. Ask for a new one.'; } route(); }
})();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
