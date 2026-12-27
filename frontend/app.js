{
const $ = id => document.getElementById(id), esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rs = n => '₹' + Number(n).toLocaleString('en-IN');
const dt = s => new Date(s.length > 10 ? s : s + 'T00:00'), dayName = s => { const d = s.slice(0, 10); return d === ymd(new Date()) ? 'Today' : d === ymd(addDays(1)) ? 'Tomorrow' : dt(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); };
const clock = t => { const [h, m] = t.slice(-5).split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`; }, when = s => `${dayName(s)}, ${clock(s)}`;
const S = { tests: ['xray-chest'], area: 'Vijay Nagar', sort: 'total', km: '99', nabl: false, home: false, ...keep.get('prefs', {}) };
let store, cat, pos, map, pins, on = null, draft = { name: '', phone: '' }, conHosp = 1;

const toast = t => { $('toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').textContent = '', 4500); };
const busy = async (btn, f) => { if (btn) btn.disabled = true; try { return await f(); } finally { if (btn) btn.disabled = false; } };
const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const test = id => cat.tests.find(t => t.id === id), savePrefs = () => keep.set('prefs', S);
const reload = async () => { cat = await store.catalog(); S.tests = S.tests.filter(test); };

/* ---- search: English, Hindi, Hinglish and small spelling mistakes ---- */
const STOP = new Set(['near', 'me', 'test', 'price', 'in', 'indore', 'for', 'ki', 'ka', 'ke', 'jaanch', 'janch', 'jach', 'की', 'का', 'के', 'जांच', 'paas', 'mere', 'sasta', 'cheap', 'best', 'rate']);
const words = s => s.toLowerCase().replace(/x[\s-]?rays?/g, 'xray').replace(/[^\p{L}\p{M}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
const far = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; } return p[b.length]; };
const search = q => {
  const all = words(q), w = all.filter(x => !STOP.has(x)); if (!all.length) return []; if (!w.length) return cat.tests;
  return cat.tests.map(t => { const bag = words(t.name + ' ' + t.aliases); let s = 0;
    for (const x of w) { const v = Math.max(...bag.map(b => b === x ? 4 : b.startsWith(x) ? 3 : x.length > 3 && far(x, b) <= (x.length > 6 ? 2 : 1) ? 2 : 0)); if (!v) return null; s += v; } return { t, s }; }).filter(Boolean).sort((a, b) => b.s - a.s).map(x => x.t);
};
let act = 0;
const hits = () => {
  const q = $('q').value, r = search(q).slice(0, 8), box = $('hits'); box.hidden = !q.trim(); $('q').setAttribute('aria-expanded', !box.hidden); act = Math.min(act, Math.max(0, r.length - 1));
  box.innerHTML = r.map((t, i) => `<button role="option" id="hit-${i}" aria-selected="${i === act}" class="${i === act ? 'on' : ''}" data-add="${esc(t.id)}"><span>${esc(t.name)}</span><small>${S.tests.includes(t.id) ? 'Added' : esc(t.group)}</small></button>`).join('') || '<p>No test matches that. Try a shorter word, such as thyroid or knee.</p>';
  r.length && !box.hidden ? $('q').setAttribute('aria-activedescendant', 'hit-' + act) : $('q').removeAttribute('aria-activedescendant');
};
const pick = id => { if (!S.tests.includes(id)) S.tests.push(id); $('q').value = ''; act = 0; hits(); savePrefs(); compare(); };

/* ---- compare ---- */
const results = () => {
  const P = {}; for (const p of cat.prices) (P[p.hospital_id] ??= {})[p.test_id] = p;
  const all = cat.hospitals.map(h => ({ h, ps: S.tests.map(t => P[h.id]?.[t]) })).filter(r => r.ps.length && r.ps.every(Boolean)).map(r => ({ ...r, total: r.ps.reduce((s, p) => s + p.amount, 0), km: km(pos, r.h), next: r.h.next || '9', rating: r.h.rating || 0, checked: r.ps.map(p => p.checked_on).sort()[0] }));
  const s = all.map(r => r.total).sort((a, b) => a - b), mid = s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
  const list = all.filter(r => r.km <= +S.km && (!S.nabl || r.h.nabl) && (!S.home || r.h.home)).sort((a, b) => S.sort === 'rating' ? b.rating - a.rating : a[S.sort] < b[S.sort] ? -1 : a[S.sort] > b[S.sort] ? 1 : a.km - b.km);
  return { list, mid };
};
const compare = () => {
  const { list, mid } = results(), low = Math.min(...list.map(r => r.total)), n = S.tests.length;
  $('chips').innerHTML = S.tests.map(id => `<button class="sel" data-drop="${esc(id)}" aria-label="Remove ${esc(test(id).name)}">${esc(test(id).name)} &times;</button>`).join('') + ['xray-chest', 'cbc', 'thyroid', 'usg-abdomen', 'mri-brain'].filter(x => !S.tests.includes(x) && test(x)).slice(0, 4).map(id => `<button data-add="${id}">+ ${esc(test(id).name.replace(/ \(.*/, ''))}</button>`).join('');
  $('count').textContent = !n ? 'Choose a test to begin' : `${list.length} ${list.length === 1 ? 'centre' : 'centres'}${list.length ? `, from ${rs(low)}` : ''}`;
  const camp = cat.camps.find(c => c.left > 0 && c.tests.some(t => S.tests.includes(t)));
  $('list').innerHTML = (camp ? `<div class="free"><div><h3>${esc(camp.tests.filter(t => S.tests.includes(t)).map(t => test(t).name).join(' and '))}, free on ${esc(dayName(camp.day))}</h3><span>${esc(camp.title)}, ${esc(camp.area)}</span></div><button data-camp="${camp.id}">Reserve a free place</button></div>` : '')
    + (list.map(r => { const d = Math.round(mid - r.total); return `<article class="hit ${on === r.h.id ? 'on' : ''}" id="h-${r.h.id}"><div><h3>${esc(r.h.name)}</h3><div class="facts"><span>${r.h.rating ? `<b>★ ${r.h.rating.toFixed(1)}</b> (${r.h.rating_count})` : 'No ratings yet'}</span><span><b>${r.km.toFixed(1)} km</b>, ${esc(r.h.area)}</span>${r.h.nabl ? '<span class="tag">NABL</span>' : ''}${r.h.home ? '<span class="tag">Home sample</span>' : ''}</div></div><div><div class="price">${rs(r.total)}</div>${d >= 10 ? `<small>${rs(d)} below middle price</small>` : ''}</div><div class="row"><span class="facts">${r.h.next ? `Next slot <b>${esc(when(r.h.next))}</b>` : 'No slots this week'}</span><button data-see="${r.h.id}">Details</button><button class="main" data-book="${r.h.id}" ${r.h.next ? '' : 'disabled'}>Book</button></div></article>`; }).join('')
    || `<div class="empty"><h3>${n ? 'No centre matches everything you chose' : 'Search for a test above'}</h3><p>${n > 1 ? 'Not every centre does all of these tests. Remove one, or clear the filters.' : n ? 'Clear the filters to see more centres.' : 'You can add several tests and compare the total bill.'}</p>${n ? '<button data-clear>Clear filters</button>' : ''}</div>`);
  drawPins(list, low);
};
const drawPins = (list, low) => {
  if (!window.L) { $('map').textContent = 'The map could not load. The list still shows every distance.'; return; }
  if (!map) { map = L.map('map', { scrollWheelZoom: false, zoomSnap: .5 }); pins = L.layerGroup().addTo(map);
    if (store.demo) { map.attributionControl.setPrefix(false).addAttribution('Approximate positions, street map loads in the full app'); for (const a of cat.areas) L.marker([a.lat, a.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="area">${esc(a.name)}</div>` }) }).addTo(map); }
    else L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map); }
  pins.clearLayers(); L.marker([pos.lat, pos.lng], { interactive: false, icon: L.divIcon({ className: 'you', iconSize: [18, 18] }) }).addTo(pins);
  for (const r of list) L.marker([r.h.lat, r.h.lng], { title: r.h.name, alt: `${r.h.name}, ${rs(r.total)}`, zIndexOffset: r.total === low ? 500 : 0, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="pin ${r.total === low ? 'best' : ''} ${on === r.h.id ? 'on' : ''}">${rs(r.total)}</div>` }) }).on('click', () => { on = r.h.id; compare(); $('h-' + on)?.scrollIntoView({ block: 'nearest' }); }).addTo(pins);
  const key = list.map(r => r.h.id).sort().join() + pos.lat; if (key !== drawPins.key) { drawPins.key = key; map.invalidateSize(); map.fitBounds([[pos.lat, pos.lng], ...list.map(r => [r.h.lat, r.h.lng])], { padding: [44, 44], maxZoom: 14 }); }
};
const areas = () => { $('area').innerHTML = (store.demo ? '' : '<option value="gps">Use my location</option>') + cat.areas.map(a => `<option>${esc(a.name)}</option>`).join(''); $('area').value = S.area; };
const setArea = v => {
  if (v !== 'gps') { S.area = v; pos = cat.areas.find(a => a.name === v) || cat.areas[0]; savePrefs(); return compare(); }
  navigator.geolocation.getCurrentPosition(p => { pos = { lat: p.coords.latitude, lng: p.coords.longitude }; compare(); }, () => { $('area').value = S.area; toast('Location is off. Choose your area instead.'); });
};

/* ---- dialogs ---- */
const dlg = $('dlg'), body = $('dlg-body'), head = t => `<div class="top"><h2 id="dlg-h">${esc(t)}</h2><button data-close>Close</button></div>`;
const open = html => { body.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
const person = who => `<div class="grid"><label>${who}<input id="p-name" autocomplete="name" value="${esc(draft.name)}" required minlength="2" maxlength="80"></label>${keep.get('user', null) ? '' : `<label>Mobile number<input id="p-phone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(draft.phone)}" required></label>`}</div>
<label class="c"><input type="checkbox" id="p-guard">The patient is under 18 and I am the parent or guardian</label><label class="c"><input type="checkbox" id="p-ok" required>Share these details with the centre for this booking only</label>`;
const signIn = async (then) => {  /* asks for the code only when this phone is not verified yet */
  if (keep.get('user', null)) return then();
  const phone = draft.phone, r = await store.otp(phone);
  open(head('Enter your code') + `<p>${store.demo ? 'No SMS is sent in this demo.' : `We sent a 6-digit code to ${esc(phone)}.`}${r.dev_code ? ` Your test code is <b>${esc(r.dev_code)}</b>.` : ''}</p><form id="f-code" class="row"><label style="flex:1">6-digit code<input id="p-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label><button class="main" style="align-self:end">Verify</button></form><p class="err" role="alert"></p>`);
  $('p-code').focus();
  submit('f-code', async () => { keep.set('user', await store.verify(phone, $('p-code').value)); await then(); });
};
const submit = (id, f) => $(id).onsubmit = async e => { e.preventDefault(); const er = body.querySelector('.err') || $(id).querySelector('.err'); if (er) er.textContent = ''; try { await busy(e.submitter, f); } catch (x) { const live = dlg.open ? body.querySelector('.err') : er; if (live) live.textContent = x.message; else toast(x.message); } };
const readPerson = () => { draft.name = $('p-name').value.trim(); if ($('p-phone')) draft.phone = $('p-phone').value; return { name: draft.name, guardian: $('p-guard').checked, consent: true }; };
const done = b => open(head(b.kind === 'camp' ? 'Your free place is reserved' : 'Booking requested') + `<p><b>${esc(b.place)}</b><br>${esc(when(b.start))}<br>${b.kind === 'camp' ? 'Free' : `${rs(b.total)}, pay at the centre`}</p><p>Booking code <b>${esc(b.code)}</b></p><p class="s">${store.demo ? 'This is a demo, so nobody was contacted. Open the Console to confirm it and see the status change.' : b.kind === 'camp' ? 'Show this code at the camp.' : 'The centre has not confirmed yet. We will message you when it does.'}</p><div class="row"><a class="btn main" href="#my-bookings" data-close>See my bookings</a></div>`);

const details = id => {
  const h = cat.hospitals.find(x => x.id === id), ps = cat.prices.filter(p => p.hospital_id === id), mine = ps.filter(p => S.tests.includes(p.test_id)), rest = ps.filter(p => !S.tests.includes(p.test_id));
  const line = p => { const t = test(p.test_id); return `<div><b>${esc(t.name)}</b><b>${rs(p.amount)}</b><small>Includes ${esc(t.includes.charAt(0).toLowerCase() + t.includes.slice(1))}. Report: ${esc(t.report.toLowerCase())}. Price checked ${esc(dt(p.checked_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}.</small></div>`; };
  open(head(h.name) + `<p>${esc(h.kind)} in ${esc(h.area)}, ${km(pos, h).toFixed(1)} km away in a straight line. Open ${clock(pad(h.open) + ':00')} to ${clock(pad(h.close) + ':00')}${h.closed_sunday ? ', closed on Sunday' : ''}.</p><div class="items">${mine.map(line).join('')}</div>
  ${mine.length ? `<div><h3>Before you go</h3>${mine.map(p => `<p>${esc(test(p.test_id).name)}: ${esc(test(p.test_id).prep)}</p>`).join('')}<p class="s">Your doctor's instructions come first.</p></div>` : ''}
  <div class="row"><button class="main" data-book="${id}" ${h.next && mine.length === S.tests.length && mine.length ? '' : 'disabled'}>Book a slot</button><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${+h.lat},${+h.lng}">Directions${h.sample ? ' (sample place)' : ''}</a></div>
  ${rest.length ? `<details><summary>All other prices here (${rest.length})</summary><div class="items">${rest.map(line).join('')}</div></details>` : ''}
  ${mine.length ? `<details><summary>Charged a different price?</summary><form id="f-wrong" class="grid" style="margin-top:10px"><label>Test<select id="w-test">${mine.map(p => `<option value="${esc(p.test_id)}">${esc(test(p.test_id).name)}</option>`).join('')}</select></label><label>You were charged (₹)<input id="w-amt" type="number" min="1" max="1000000" required></label><button style="align-self:end">Send report</button></form></details>` : ''}<p class="err" role="alert"></p>`);
  if (mine.length) submit('f-wrong', async () => { if (!keep.get('user', null)) throw new Error('Book once first, so we know the report is from a patient.'); await store.report({ hospital_id: id, test_id: $('w-test').value, charged: +$('w-amt').value }); dlg.close(); toast('Thank you. We will recheck this price.'); });
};
const book = async id => {
  const r = results().list.find(x => x.h.id === id) || (() => { const f = { ...S }; Object.assign(S, { km: '99', nabl: false, home: false }); const x = results().list.find(y => y.h.id === id); Object.assign(S, f); return x; })(); if (!r) return;
  let day = r.h.next.slice(0, 10), at = r.h.next;
  open(head('Book at ' + r.h.name) + `<div class="items">${r.ps.map(p => `<div><span>${esc(test(p.test_id).name)}</span><b>${rs(p.amount)}</b></div>`).join('')}${r.ps.length > 1 ? `<div><b>Total</b><b>${rs(r.total)}</b></div>` : ''}</div><div class="days" id="b-days"></div><div class="times" id="b-times"></div><form id="f-book" style="display:grid;gap:8px">${person('Patient name')}<p class="err" role="alert"></p><button class="main" id="b-go"></button><small>Pay at the centre. You can cancel in My bookings.</small></form>`);
  const draw = async () => {
    $('b-days').innerHTML = [...Array(7).keys()].map(i => ymd(addDays(i))).map(d => `<button type="button" data-d="${d}" aria-pressed="${d === day}">${esc(dayName(d))}</button>`).join('');
    const want = day, s = await store.slots(id, day); if (want !== day || !$('b-times')) return;
    if (!s.some(x => x.at === at && x.left > 0)) at = s.find(x => x.left > 0)?.at || '';
    $('b-times').innerHTML = s.map(x => `<button type="button" data-t="${esc(x.at)}" aria-pressed="${x.at === at}" ${x.left > 0 ? '' : 'disabled'}>${x.left > 0 ? clock(x.at) : 'Full'}</button>`).join('') || '<p style="grid-column:1/-1">No slots on this day. Pick another.</p>';
    $('b-go').disabled = !at; $('b-go').textContent = at ? `Request ${when(at)}` : 'Pick a time';
  };
  $('b-days').onclick = e => { const d = e.target.dataset.d; if (d) { day = d; draw(); } };
  $('b-times').onclick = e => { const t = e.target.dataset.t; if (t) { at = t; draw(); } };
  submit('f-book', async () => { const who = readPerson(); await signIn(async () => { const b = await store.book({ ...who, hospital_id: id, test_ids: S.tests, at, total: r.total }); await reload(); compare(); done(b); }); });
  await draw();
};
const joinCamp = id => {
  const c = cat.camps.find(x => x.id === id);
  open(head(c.title) + `<p>${esc(dayName(c.day))}, ${clock(c.start)} to ${clock(c.end)} in ${esc(c.area)}. For: ${esc(c.who)}.</p><form id="f-camp" style="display:grid;gap:8px">${person('Name')}<p class="err" role="alert"></p><button class="main">Reserve a free place</button></form>`);
  submit('f-camp', async () => { const who = readPerson(); await signIn(async () => { const b = await store.register(id, who); await reload(); camps(); compare(); done(b); }); });
};
const campForm = (id, btn) => `<form id="${id}" class="grid"><label>Camp name<input id="${id}-title" required minlength="4" maxlength="120"></label><label>Organiser<input id="${id}-organiser" required maxlength="120"></label><label>Area<select id="${id}-area">${cat.areas.map(a => `<option>${esc(a.name)}</option>`).join('')}</select></label><label>Date<input id="${id}-day" type="date" min="${ymd(new Date())}" required></label><label>Starts<input id="${id}-start" type="time" value="09:00" required></label><label>Ends<input id="${id}-end" type="time" value="13:00" required></label><label>Free test<select id="${id}-test"><option value="">None of our listed tests</option>${cat.tests.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label><label>Other free services<input id="${id}-services" maxlength="300"></label><label>What is not free<input id="${id}-not_free" maxlength="200"></label><label>Places<input id="${id}-capacity" type="number" min="1" max="5000" value="50" required></label><label>Link to the announcement<input id="${id}-source_url" type="url" placeholder="https://"></label><button class="main" style="align-self:end">${btn}</button><p class="err" role="alert"></p></form>`;
const readCamp = id => { const v = k => $(`${id}-${k}`).value.trim(); return { title: v('title'), organiser: v('organiser'), area: v('area'), day: v('day'), start: v('start'), end: v('end'), tests: v('test') ? [v('test')] : [], services: v('services'), not_free: v('not_free'), capacity: +v('capacity'), source_url: v('source_url'), who: 'Everyone', bring: '' }; };

/* ---- free checkups ---- */
const camps = () => $('camps').innerHTML = cat.camps.map(c => `<article class="camp"><time datetime="${esc(c.day)}">${dt(c.day).toLocaleDateString('en-IN', { weekday: 'short' })}<b>${dt(c.day).getDate()}</b>${dt(c.day).toLocaleDateString('en-IN', { month: 'short' })}</time><div><h2>${esc(c.title)}</h2><p>${esc(c.organiser)}, ${esc(c.area)}, ${km(pos, c).toFixed(1)} km. ${clock(c.start)} to ${clock(c.end)}.</p><dl><dt>Free</dt><dd><b>${esc([...c.tests.map(t => test(t)?.name), c.services].filter(Boolean).join(', '))}</b></dd>${c.not_free ? `<dt>Not free</dt><dd>${esc(c.not_free)}</dd>` : ''}<dt>For</dt><dd>${esc(c.who)}</dd>${c.bring ? `<dt>Bring</dt><dd>${esc(c.bring)}</dd>` : ''}${c.checked_on ? `<dt>Checked</dt><dd>${esc(dt(c.checked_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}${/^https?:/.test(c.source_url || '') ? `, <a target="_blank" rel="noopener" href="${esc(c.source_url)}">announcement</a>` : ''}</dd>` : ''}</dl></div><div><button class="main" data-camp="${c.id}" ${c.left > 0 ? '' : 'disabled'}>${c.left > 0 ? 'Reserve' : 'Full'}</button><p class="s">${c.left} places left</p></div></article>`).join('') || '<div class="empty" style="margin-top:24px"><h3>No camps are listed right now</h3><p>Know of one? Tell us and we will check it.</p></div>';

/* ---- my bookings ---- */
const LABEL = { requested: 'Waiting for the centre', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled', 'no-show': 'Missed' };
const mine = async () => {
  const u = keep.get('user', null), box = $('mine');
  if (!u) { box.innerHTML = `<h1>My bookings</h1><p style="margin-block:10px 18px">Verify your mobile number to see your bookings.</p><form id="f-in" class="row"><label style="flex:0 1 300px">Mobile number<input id="i-phone" type="tel" autocomplete="tel" value="${esc(draft.phone)}" required></label><button class="main" style="align-self:end">Send code</button><p class="err" role="alert" style="flex-basis:100%"></p></form>`;
    $('f-in').onsubmit = async e => { e.preventDefault(); draft.phone = $('i-phone').value; try { await busy(e.submitter, () => signIn(async () => { dlg.close(); await mine(); })); } catch (x) { $('f-in').querySelector('.err').textContent = x.message; } }; return; }
  let l; try { l = await store.mine(); } catch { return keep.get('user', null) ? toast('Could not load your bookings') : mine(); }
  box.innerHTML = `<h1>My bookings</h1><p class="s" style="margin-bottom:14px">Signed in as ${esc(u.phone)}</p>` + (l.map(b => `<article class="hit"><div><h3>${esc(b.place)}</h3><p>${esc(when(b.start))}, for ${esc(b.name)}</p><p class="s">${esc(b.items.map(i => i.name).join(', ') || 'Free checkup')}. Code ${esc(b.code)}</p></div><div><div class="price">${b.total ? rs(b.total) : 'Free'}</div></div><div class="row"><b>${LABEL[b.status]}</b><span></span>${['requested', 'confirmed'].includes(b.status) ? `<button data-cancel="${esc(b.code)}">Cancel</button>` : b.status === 'completed' && b.hospital_id && !b.rating ? `<span class="row">Rate your visit ${[1, 2, 3, 4, 5].map(n => `<button data-rate="${esc(b.code)}" data-n="${n}" aria-label="${n} of 5">${n}</button>`).join('')}</span>` : `<span class="s">${b.rating ? `You gave ${b.rating} of 5` : ''}</span>`}</div></article>`).join('') || '<div class="empty"><h3>No bookings yet</h3><a class="btn main" href="#compare">Compare prices</a></div>') + `<div class="row" style="margin-top:20px"><button data-out>Sign out</button><button data-forget>Delete my data</button></div>`;
};

/* ---- private console ---- */
const consoleView = async () => {
  const c = $('con');
  if (!store.hasKey()) { c.innerHTML = `<h1>Console</h1><form id="f-key" class="row"><label style="flex:0 1 300px">Console key<input id="k" type="password" autocomplete="off" required></label><button class="main" style="align-self:end">Open</button></form>`; $('f-key').onsubmit = e => { e.preventDefault(); store.setKey($('k').value); consoleView(); }; return; }
  let d; try { d = await store.admin(); } catch (x) { store.setKey(''); toast(x.message); return consoleView(); }
  const H = id => cat.hospitals.find(h => h.id === id), limit = ymd(addDays(-60)), soon = ymd(addDays(-45)), old = d.prices.filter(p => p.checked_on < soon), wait = d.bookings.filter(b => b.kind === 'test' && b.status === 'requested'), openB = d.bookings.filter(b => b.kind === 'test' && ['requested', 'confirmed'].includes(b.status)), pend = d.camps.filter(x => x.status === 'pending');
  if (!H(conHosp)) conHosp = cat.hospitals[0]?.id;
  const act = b => b.status === 'requested' ? [['confirmed', 'Confirm'], ['cancelled', 'Decline']] : [['completed', 'Visited'], ['no-show', 'Missed']];
  c.innerHTML = `<h1>Console</h1><div class="nums"><div><b>${wait.length}</b>to confirm</div><div><b>${d.bookings.filter(b => b.status === 'completed').length}</b>visits completed</div><div><b>${old.length}</b>prices to recheck</div><div><b>${d.reports.length + pend.length}</b>reports and new camps</div></div>
  <section><h2>Booking requests</h2>${openB.length ? `<table class="stack"><thead><tr><th>When</th><th>Patient</th><th>Centre</th><th>Tests</th><th>Price</th><th></th></tr></thead><tbody>${openB.map(b => `<tr><td data-l="When">${esc(when(b.start))}</td><td data-l="Patient">${esc(b.name)}<br><small>${esc(b.phone)}</small></td><td data-l="Centre">${esc(b.place)}</td><td data-l="Tests">${esc(b.items.map(i => i.name).join(', '))}</td><td data-l="Price">${rs(b.total)}</td><td data-l="Update"><span class="row">${act(b).map(([s, t], i) => `<button class="${i ? '' : 'main'}" data-set="${esc(b.code)}" data-s="${s}">${t}</button>`).join('')}</span></td></tr>`).join('')}</tbody></table>` : '<p>No open requests.</p>'}</section>
  ${d.reports.length ? `<section><h2>Wrong price reports</h2>${d.reports.map(r => `<p>${esc(H(r.hospital_id)?.name)}: ${esc(test(r.test_id)?.name)}, patient was charged <b>${rs(r.charged)}</b>. <button data-goto="${r.hospital_id}">Recheck price</button></p>`).join('')}</section>` : ''}
  ${pend.length ? `<section><h2>Camps to check</h2>${pend.map(x => `<div class="row"><span style="flex:1 1 260px"><b>${esc(x.title)}</b>, ${esc(x.organiser)}, ${esc(x.area)}, ${esc(dayName(x.day))}${/^https?:/.test(x.source_url || '') ? `, <a target="_blank" rel="noopener" href="${esc(x.source_url)}">announcement</a>` : ''}</span><button class="main" data-cs="${x.id}" data-s="approved">Publish</button><button data-cs="${x.id}" data-s="rejected">Reject</button></div>`).join('')}</section>` : ''}
  <section id="con-prices"><h2>Prices</h2><p class="s">Saving a price also marks it as checked today. Prices older than 60 days are hidden from patients.</p><label style="max-width:360px">Centre<select id="c-h">${cat.hospitals.map(h => `<option value="${h.id}" ${h.id === conHosp ? 'selected' : ''}>${esc(h.name)}${old.some(p => p.hospital_id === h.id) ? ' (recheck)' : ''}</option>`).join('')}</select></label>
  <table><thead><tr><th>Test</th><th>Price (₹)</th><th>Checked</th></tr></thead><tbody>${cat.tests.map(t => { const p = d.prices.find(x => x.hospital_id === conHosp && x.test_id === t.id); return `<tr><td>${esc(t.name)}</td><td><form class="row" data-price="${esc(t.id)}"><input id="pr-${esc(t.id)}" type="number" min="1" max="1000000" aria-label="Price of ${esc(t.name)}" value="${p ? +p.amount : ''}" required><button>Save</button></form></td><td>${p ? `${esc(dt(p.checked_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}${p.checked_on < limit ? '<br><b class="err">Hidden</b>' : ''}` : 'Not listed'}</td></tr>`; }).join('')}</tbody></table></section>
  <section><h2>Add a free camp</h2>${campForm('nc', 'Publish camp')}</section>
  <section><h2>Add a centre</h2><form id="f-h" class="grid"><label>Name<input id="n-name" required minlength="3" maxlength="120"></label><label>Type<select id="n-kind"><option>Hospital</option><option>Diagnostic centre</option><option>Path lab</option><option>Scan centre</option><option>Clinic</option></select></label><label>Area<select id="n-area">${cat.areas.map(a => `<option>${esc(a.name)}</option>`).join('')}</select></label><label>Latitude<input id="n-lat" type="number" step="any" min="22.4" max="23" placeholder="22.7533" required></label><label>Longitude<input id="n-lng" type="number" step="any" min="75.5" max="76.2" placeholder="75.8937" required></label><label>Opens (hour, 0 to 23)<input id="n-open" type="number" min="0" max="23" value="9" required></label><label>Closes (hour, 1 to 24)<input id="n-close" type="number" min="1" max="24" value="18" required></label><label>Patients per 30 minutes<input id="n-cap" type="number" min="1" max="50" value="1" required></label><label class="c"><input type="checkbox" id="n-nabl">NABL certificate checked</label><label class="c"><input type="checkbox" id="n-home">Home sample</label><label class="c"><input type="checkbox" id="n-sun">Closed on Sunday</label><button class="main">Add centre</button><p class="err" role="alert"></p></form></section>`;
  $('c-h').onchange = e => { conHosp = +e.target.value; keepScroll(consoleView); };
  const err = (f, go) => async e => { e.preventDefault(); const er = f.querySelector('.err'); try { await busy(e.submitter, go); } catch (x) { er ? er.textContent = x.message : toast(x.message); } };
  for (const f of c.querySelectorAll('[data-price]')) f.onsubmit = err(f, async () => { await store.setPrice({ hospital_id: conHosp, test_id: f.dataset.price, amount: +f.querySelector('input').value }); await refresh('Price saved'); });
  $('nc').onsubmit = err($('nc'), async () => { await store.addCamp(readCamp('nc')); await refresh('Camp published'); });
  $('f-h').onsubmit = err($('f-h'), async () => { const v = k => $('n-' + k).value, b = k => $('n-' + k).checked; await store.addHospital({ name: v('name').trim(), kind: v('kind'), area: v('area'), lat: +v('lat'), lng: +v('lng'), open: +v('open'), close: +v('close'), cap: +v('cap'), nabl: b('nabl'), home: b('home'), closed_sunday: b('sun') }); await refresh('Centre added. Now add its prices.'); });
};
const keepScroll = async f => { const y = scrollY; await f(); scrollTo(0, y); };
const refresh = async msg => { await reload(); await keepScroll(consoleView); compare(); camps(); if (msg) toast(msg); };

/* ---- wiring ---- */
const VIEWS = ['compare', 'free-checkups', 'my-bookings', 'console'];
const route = async () => {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'compare';
  for (const x of VIEWS) $('v-' + x).hidden = x !== v; for (const a of document.querySelectorAll('nav a')) a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  scrollTo(0, 0); if (v === 'compare') { drawPins.key = ''; compare(); } if (v === 'free-checkups') camps(); if (v === 'my-bookings') await mine(); if (v === 'console') await consoleView();
};
const openSuggest = () => {
  open(head('Tell us about a camp') + `<p>We check every camp before it appears.</p>${keep.get('user', null) ? '' : `<label>Your mobile number<input id="s-phone" type="tel" autocomplete="tel" value="${esc(draft.phone)}"></label>`}` + campForm('sc', 'Send for checking'));
  submit('sc', async () => { const c = readCamp('sc'); if ($('s-phone')) draft.phone = $('s-phone').value; await signIn(async () => { await store.suggest(c); dlg.close(); toast('Thank you. It will appear once we have checked it.'); }); });
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button,a'); if (!b) { if (!e.target.closest('.find')) $('hits').hidden = true; if (e.target === dlg) dlg.close(); return; } const d = b.dataset;
  try {
    if (d.add) pick(d.add); else if (d.drop) { S.tests = S.tests.filter(x => x !== d.drop); savePrefs(); compare(); }
    else if ('clear' in d) { Object.assign(S, { km: '99', nabl: false, home: false }); savePrefs(); filters(); compare(); }
    else if (d.see) details(+d.see); else if (d.book) await busy(b, () => book(+d.book)); else if (d.camp) joinCamp(+d.camp);
    else if ('close' in d) dlg.close(); else if (b.id === 'b-suggest') openSuggest();
    else if (d.cancel) { if (!d.sure) { d.sure = 1; b.textContent = 'Tap again to cancel'; return; } await busy(b, () => store.cancel(d.cancel)); await reload(); await mine(); toast('Booking cancelled'); }
    else if (d.rate) { await store.rate(d.rate, +d.n); await reload(); await mine(); toast('Thank you for rating'); }
    else if ('out' in d) { keep.set('user', null); mine(); } else if ('forget' in d) { if (!d.sure) { d.sure = 1; b.textContent = 'Tap again to delete everything'; return; } await store.forget(); keep.set('user', null); await reload(); mine(); toast('Your bookings and number are deleted'); }
    else if (d.set) { await busy(b, () => store.setStatus(d.set, d.s)); await refresh('Booking updated'); } else if (d.cs) { await store.campStatus(+d.cs, d.s); await refresh(d.s === 'approved' ? 'Camp published' : 'Camp rejected'); }
    else if (d.goto) { conHosp = +d.goto; await consoleView(); $('con-prices').scrollIntoView(); }
  } catch (x) { toast(x.message); }
});
const filters = () => { $('sort').value = S.sort; $('km').value = S.km; $('nabl').checked = S.nabl; $('home').checked = S.home; };
for (const k of ['sort', 'km', 'nabl', 'home']) $(k).onchange = e => { S[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; savePrefs(); compare(); };
$('q').oninput = () => { act = 0; hits(); }; $('area').onchange = e => setArea(e.target.value);
$('q').onkeydown = e => { const n = $('hits').querySelectorAll('button').length; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) act = (act + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; hits(); } else if (e.key === 'Enter') { const b = $('hits').querySelector('.on'); if (b && !$('hits').hidden) pick(b.dataset.add); } else if (e.key === 'Escape') $('hits').hidden = true; };
addEventListener('hashchange', route);
const start = async saved => {
  if (saved?.draft) draft = saved.draft;
  try { store = await openStore(); if (store.demo) keep.set('user', keep.get('user', null)?.token === 'demo' ? keep.get('user', null) : null); await reload(); } catch { $('count').textContent = 'Prices could not load. Refresh to try again.'; return; }
  pos = cat.areas.find(a => a.name === S.area) || cat.areas[0]; $('note').hidden = !cat.hospitals.some(h => h.sample); if (!store.demo) $('note').firstChild.textContent = 'Test copy with invented hospitals, prices and camps.'; $('nav-console').hidden = !store.demo;
  areas(); filters(); await route();
};
window.claude?.hot?.snapshot(() => ({ draft }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}
