/* Data layer. With the Python server running it calls /api; opened without a server it keeps a demo copy in this browser. */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const keep = { get(k, d) { try { return JSON.parse(localStorage.getItem('jaanch.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('jaanch.' + k, JSON.stringify(v)); } catch {} } };
const fail = m => { throw new Error(m); };

function remoteStore() {
  let adminKey = '';
  const call = async (method, path, body, admin) => {
    const headers = { 'Content-Type': 'application/json' }, u = keep.get('user', null);
    if (u) headers.Authorization = 'Bearer ' + u.token;
    if (admin) headers['X-Admin-Key'] = adminKey;
    const r = await fetch('api/' + path, { method, headers, body: body && JSON.stringify(body) }), d = await r.json().catch(() => ({}));
    if (r.status === 401 && !admin) keep.set('user', null);
    if (!r.ok) fail(typeof d.detail === 'string' ? d.detail : (d.detail?.[0]?.msg || 'Something went wrong. Please try again.').replace('Value error, ', ''));
    return d;
  };
  return {
    demo: false, setKey: k => adminKey = k, hasKey: () => !!adminKey,
    catalog: () => call('GET', 'catalog'), slots: (h, day) => call('GET', `slots?hospital=${h}&day=${day}`),
    otp: phone => call('POST', 'otp', { phone }), verify: (phone, code) => call('POST', 'otp/verify', { phone, code }),
    book: b => call('POST', 'bookings', b), register: (id, b) => call('POST', `camps/${id}/register`, b),
    mine: () => call('GET', 'bookings'), cancel: c => call('POST', `bookings/${c}/cancel`), rate: (c, stars) => call('POST', `bookings/${c}/rate`, { stars }),
    forget: () => call('DELETE', 'me'), report: b => call('POST', 'reports', b), suggest: b => call('POST', 'camps/suggest', b),
    admin: () => call('GET', 'admin/all', null, 1), setStatus: (c, status) => call('POST', `admin/bookings/${c}`, { status }, 1),
    setPrice: b => call('PUT', 'admin/prices', b, 1), addHospital: b => call('POST', 'admin/hospitals', b, 1),
    addCamp: b => call('POST', 'admin/camps', b, 1), campStatus: (id, status) => call('POST', `admin/camps/${id}`, { status }, 1),
  };
}

function demoStore(seed) {
  const today = ymd(new Date()), saved = keep.get('demo', {});
  const db = { hospitals: [...seed.hospitals, ...(saved.hospitals || [])], bookings: saved.bookings || [], reports: saved.reports || [], myCamps: saved.myCamps || [], campStatus: saved.campStatus || {}, priceEdits: saved.priceEdits || {} };
  const save = () => keep.set('demo', { hospitals: db.hospitals.filter(h => h.id > 100), bookings: db.bookings, reports: db.reports, myCamps: db.myCamps, campStatus: db.campStatus, priceEdits: db.priceEdits });
  if (!saved.bookings) db.bookings.push(...[['Sample patient A', 2, 'cbc', 'CBC (complete blood count)', 290, 1, '10:00'], ['Sample patient B', 9, 'xray-chest', 'Chest X-ray (1 view)', 360, 2, '11:30']].map(([name, hospital_id, id, tn, amount, d, t], i) =>
    ({ code: 'JDEMO' + (i + 1), kind: 'test', phone: '555000010' + i, name, guardian: false, hospital_id, place: seed.hospitals[hospital_id - 1].name, items: [{ id, name: tn, amount }], total: amount, start: `${ymd(addDays(d))}T${t}`, status: 'requested', rating: null })));
  const live = b => ['requested', 'confirmed', 'completed'].includes(b.status), days = d => Math.round((new Date(today + 'T00:00') - new Date(d + 'T00:00')) / 864e5);
  const prices = () => { const m = {}; for (const p of seed.prices) m[p.hospital_id + p.test_id] = { ...p, checked_on: ymd(addDays(-p.checked_ago)) }; Object.assign(m, db.priceEdits); return Object.values(m); };
  const camps = () => [...seed.camps.map(c => ({ ...c, day: ymd(addDays(c.in_days)), checked_on: ymd(addDays(-c.ago)), status: db.campStatus[c.id] || c.status })), ...db.myCamps].map(c => ({ ...c, left: c.capacity - db.bookings.filter(b => b.camp_id === c.id && live(b)).length })).sort((a, b) => a.day < b.day ? -1 : 1);
  const slots = (id, day) => {
    const h = db.hospitals.find(x => x.id === id), ahead = -days(day), out = [], f = new Date(Date.now() + 72e5), first = `${ymd(f)}T${pad(f.getHours())}:${pad(f.getMinutes())}`;
    if (ahead < 0 || ahead > 6 || h.closed_sunday && new Date(day + 'T00:00').getDay() === 0) return out;
    for (let m = h.open * 60; m < h.close * 60; m += 30) { const at = `${day}T${pad(m / 60 | 0)}:${pad(m % 60)}`; if (at >= first) out.push({ at, left: h.cap - db.bookings.filter(b => b.hospital_id === id && b.start === at && live(b)).length }); }
    return out;
  };
  const next = id => { for (let i = 0; i < 7; i++) { const s = slots(id, ymd(addDays(i))).find(x => x.left > 0); if (s) return s.at; } return null; };
  const user = () => keep.get('user', null) || fail('Please verify your phone number'), find = c => db.bookings.find(b => b.code === c) || fail('Booking not found');
  const add = b => { const u = user(); if (db.bookings.some(x => x.phone === u.phone && x.start === b.start && x.place === b.place && x.name === b.name && live(x))) fail('You already have this booking'); const k = { code: 'J' + Math.random().toString(36).slice(2, 8).toUpperCase(), phone: u.phone, status: 'requested', rating: null, ...b }; db.bookings.push(k); save(); return k; };
  const newCamp = (b, status) => { if (b.day < today || b.end <= b.start) fail('Check the date and times'); const a = seed.areas.find(x => x.name === b.area), c = { ...b, id: Date.now(), lat: a.lat, lng: a.lng, status, checked_on: today }; db.myCamps.push(c); save(); return c; };
  let code = '';
  const S = {
    demo: true, hasKey: () => true, setKey() {},
    catalog: () => ({ tests: seed.tests, areas: seed.areas, hospitals: db.hospitals.map(h => { const r = db.bookings.filter(b => b.hospital_id === h.id && b.rating); return { ...h, rating: r.length ? ((h.rating || 0) * h.rating_count + r.reduce((s, b) => s + b.rating, 0)) / (h.rating_count + r.length) : h.rating, rating_count: h.rating_count + r.length, next: next(h.id) }; }), prices: prices().filter(p => days(p.checked_on) <= 60), camps: camps().filter(c => c.status === 'approved' && c.day >= today) }),
    slots, otp(phone) { if (!/^\d{10}$/.test(phone.replace(/\D/g, '').slice(-10))) fail('Enter a 10-digit mobile number'); code = String(Math.random()).slice(2, 8); return { dev_code: code }; },
    verify(phone, c) { if (c.trim() !== code) fail('That code is not right'); return { token: 'demo', phone: phone.replace(/\D/g, '').slice(-10) }; },
    book(b) { const h = db.hospitals.find(x => x.id === b.hospital_id), s = slots(h.id, b.at.slice(0, 10)).find(x => x.at === b.at); if (!s || s.left < 1) fail('That time just filled up. Please pick another.'); const P = prices(); return add({ kind: 'test', name: b.name, guardian: b.guardian, hospital_id: h.id, place: h.name, items: b.test_ids.map(id => ({ id, name: seed.tests.find(t => t.id === id).name, amount: P.find(p => p.hospital_id === h.id && p.test_id === id).amount })), total: b.total, start: b.at }); },
    register(id, b) { const c = camps().find(x => x.id === id); if (c.left < 1) fail('This camp is full'); return add({ kind: 'camp', name: b.name, guardian: b.guardian, camp_id: id, place: c.title, items: [], total: 0, start: `${c.day}T${c.start}` }); },
    mine() { const u = user(); return db.bookings.filter(b => b.phone === u.phone).sort((a, b) => a.start < b.start ? 1 : -1); },
    cancel(c) { find(c).status = 'cancelled'; save(); }, rate(c, n) { find(c).rating = n; save(); },
    forget() { const u = user(); db.bookings = db.bookings.filter(b => b.phone !== u.phone); save(); },
    report(b) { user(); db.reports.push({ ...b, id: Date.now() }); save(); }, suggest: b => { user(); return newCamp(b, 'pending'); },
    admin: () => ({ bookings: [...db.bookings].sort((a, b) => a.start < b.start ? -1 : 1), prices: prices(), reports: db.reports, camps: camps() }),
    setStatus(c, s) { find(c).status = s; save(); }, setPrice(b) { db.priceEdits[b.hospital_id + b.test_id] = { ...b, checked_on: today }; db.reports = db.reports.filter(r => !(r.hospital_id === b.hospital_id && r.test_id === b.test_id)); save(); },
    addHospital(b) { if (b.close <= b.open) fail('Check the opening hours'); db.hospitals.push({ ...b, id: Date.now(), rating: null, rating_count: 0 }); save(); },
    addCamp: b => newCamp(b, 'approved'), campStatus(id, s) { const m = db.myCamps.find(c => c.id === id); if (m) m.status = s; else db.campStatus[id] = s; save(); },
  };
  for (const k in S) if (typeof S[k] === 'function' && !['hasKey', 'setKey'].includes(k)) { const f = S[k]; S[k] = async (...a) => f(...a); }
  return S;
}

async function openStore() {
  try { const r = await fetch('api/config'); if (r.ok && (await r.json()).app === 'jaanch') return remoteStore(); } catch {}
  return demoStore(await (await fetch('seed.json')).json());
}
