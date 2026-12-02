/* ==========================================================================
   api.js — API adapter layer
   --------------------------------------------------------------------------
   EVERY network call the front end makes goes through this file.
   Today it runs in MOCK mode against localStorage so the site is fully
   clickable with no backend running.

   TO GO LIVE: set API_MODE = 'live' and API_BASE to the backend URL.
   Nothing else in the application needs to change — every page calls
   Api.* and never fetch() directly.
   ========================================================================== */

const Api = (function () {
  'use strict';

  // ---------------------------------------------------------------------
  // CONFIG — the backend team edits this block only
  // ---------------------------------------------------------------------
  const API_MODE = 'mock';                  // 'mock' | 'live'
  const API_BASE = 'http://localhost:8000/api'; // backend root URL

  /*  ENDPOINT CONTRACT  (documented for the backend team)

    POST   /auth/register        {fullName,email,username,password,speciality,licenseNo}
                                 -> 201 {doctorId, emailConfirmationToken}
    GET    /auth/verify          ?token=xxx -> 200 {verified:true}
    POST   /auth/login           {username,password} -> 200 {token, doctor:{...}}
    POST   /auth/forgot-password {email} -> 200 {resetToken}
    POST   /auth/reset-password  {token,newPassword} -> 200 {ok:true}

    GET    /doctors/me           -> doctor profile
    PATCH  /doctors/me           {fullName,speciality,licenseNo,...}

    GET    /patients             -> Patient[]  (scoped to logged-in doctor)
    GET    /patients/:id         -> Patient
    POST   /patients             Patient      -> 201 Patient
    PUT    /patients/:id         Patient      -> 200 Patient
    DELETE /patients/:id         -> 204

    POST   /patients/:id/images  multipart(file, caption, modality) -> 201 Image
    DELETE /images/:imageId      -> 204

    GET    /appointments         -> Appointment[]
    POST   /appointments         Appointment  -> 201
    PATCH  /appointments/:id     {status}     -> 200
    DELETE /appointments/:id     -> 204

    POST   /sus                  {answers:[1..5 x10]} -> 201 {score:0-100}
    GET    /sus                  -> SusResponse[]

    Patient object shape:
    { id, doctorId, firstName, lastName, dob, sex, phone, email, address,
      bloodGroup, heightCm, weightKg, bpSystolic, bpDiastolic, heartRate,
      temperature, smokingStatus, insuranceProvider, policyNo,
      chronicConditions:[String], allergies:String, currentMedications:String,
      immunizations:String, labResults:String, clinicalNotes:String,
      status:'active'|'review'|'discharged'|'critical',
      appointmentDate, createdAt, updatedAt,
      images:[{id,name,modality,caption,dataUrl,uploadedAt}],
      billing:{amount,currency,status,invoiceNo} }
  */

  // ---------------------------------------------------------------------
  // MOCK STORE — stands in for the database until the backend is live
  // ---------------------------------------------------------------------
  const KEYS = { patients: 'ehr_patients', appointments: 'ehr_appointments',
                 doctors: 'ehr_doctors', session: 'ehr_session', sus: 'ehr_sus',
                 invoices: 'ehr_invoices', demoProfile: 'ehr_demo_profile', messages: 'ehr_messages' };
  const DEMO_ID = 'doc-demo-001';
  const APT_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];
  const INV_STATUSES = ['Paid', 'Unpaid', 'Overdue'];

  const MEM = {};
  function read(key, fallback) {
    try {
      if (typeof localStorage === 'undefined') return (key in MEM) ? MEM[key] : fallback;
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return (key in MEM) ? MEM[key] : fallback; }
  }
  function isQuota(e) {
    return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
                   e.code === 22 || e.code === 1014 || /quota/i.test(e.message || ''));
  }
  // A failed save must never be reported as a success: quota errors are surfaced to the user.
  // The in-memory fallback is used only when localStorage is not available at all.
  function write(key, value) {
    try {
      if (typeof localStorage === 'undefined') { MEM[key] = value; return; }
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      if (isQuota(e)) throw new Error('Browser storage is full, so this change was not saved. Remove old images or attach a smaller image and try again.');
      MEM[key] = value;
    }
  }
  function uid(prefix) { return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function delay(ms) { return new Promise(r => setTimeout(r, ms || 180)); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoLocal(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return isoLocal(new Date()); }
  function plusDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); }
  function nowHHMM() { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // ---- session ----------------------------------------------------------
  // "Keep me signed in" -> localStorage (survives closing the browser).
  // Otherwise the session lives in sessionStorage and ends with the tab.
  function readSession() {
    try { const t = sessionStorage.getItem(KEYS.session); if (t) return JSON.parse(t); } catch (e) {}
    return read(KEYS.session, null);
  }
  function writeSession(s) {
    try {
      if (s.persist === false) { sessionStorage.setItem(KEYS.session, JSON.stringify(s)); localStorage.removeItem(KEYS.session); }
      else { write(KEYS.session, s); sessionStorage.removeItem(KEYS.session); }
    } catch (e) { write(KEYS.session, s); }
  }
  function currentSession() {
    const s = readSession();
    return (s && s.doctor) ? s : null;
  }
  function meId() { const s = currentSession(); return s ? s.doctor.id : null; }
  function mine(list) { const id = meId(); return list.filter(x => x.doctorId === id); }
  // never expose credentials or one-time tokens to the rest of the app
  function publicDoctor(d) {
    const c = Object.assign({}, d);
    delete c.password; delete c.token; delete c.resetToken; delete c.resetExpires;
    return c;
  }
  function saveSession(token, doctor, remember) {
    const s = { token: token, doctor: publicDoctor(doctor), persist: remember !== false };
    writeSession(s);
    return s;
  }
  function demoDoctor() {
    return Object.assign({ id: DEMO_ID, fullName: 'Dr. Amara Lindqvist', email: 'doctor@medicare-ehr.example',
             username: 'doctor', speciality: 'Internal Medicine', licenseNo: 'DE-MD-448210',
             verified: true }, read(KEYS.demoProfile, {}));
  }

  // ---- shared record helpers --------------------------------------------
  function invoiceTotal(inv) {
    return (inv.items || []).reduce(function (n, it) { return n + (Number(it.qty) || 0) * (Number(it.unit) || 0); }, 0);
  }
  // Paid stays Paid; an unpaid invoice past its due date is Overdue (derived from the date, not stored)
  function invoiceStatus(inv) {
    if (inv.status === 'Paid') return 'Paid';
    if (inv.due && inv.due < today()) return 'Overdue';
    return 'Unpaid';
  }
  function nextInvoiceNo() {
    let max = 2025999;
    read(KEYS.invoices, []).forEach(function (i) { const n = parseInt(String(i.invoiceNo).replace(/\D/g, ''), 10); if (n > max) max = n; });
    read(KEYS.patients, []).forEach(function (p) {
      const n = parseInt(String((p.billing || {}).invoiceNo || '').replace(/\D/g, ''), 10);
      if (n > max && n < 90000000) max = n;
    });
    return 'INV-' + (max + 1);
  }
  // patient.billing is a summary of the patient's most recent invoice in the ledger
  function deriveBilling(patient, invoices) {
    const list = invoices.filter(i => i.patientId === patient.id)
      .sort((a, b) => String(b.issued).localeCompare(String(a.issued)));
    if (!list.length) return patient.billing;
    const l = list[0];
    return { amount: invoiceTotal(l), currency: l.currency || 'EUR', status: invoiceStatus(l), invoiceNo: l.invoiceNo };
  }
  function syncBilling(patientId) {
    const pats = read(KEYS.patients, []);
    const p = pats.find(x => x.id === patientId);
    if (!p) return;
    const invs = read(KEYS.invoices, []).filter(i => i.patientId === patientId);
    const prev = p.billing || { amount: 0, currency: 'EUR', status: 'Unpaid', invoiceNo: '' };
    p.billing = invs.length ? deriveBilling(p, invs) : Object.assign({}, prev, { amount: 0, status: 'Unpaid' });
    write(KEYS.patients, pats);
  }
  function recordVitals(p, prev) {
    if (!p.bpSystolic || !p.bpDiastolic) return;
    const h = (p.vitalsHistory || (p.vitalsHistory = []));
    const last = h[h.length - 1];
    if (last && last.systolic === p.bpSystolic && last.diastolic === p.bpDiastolic && last.heartRate === p.heartRate) return;
    h.push({ at: new Date().toISOString(), systolic: p.bpSystolic, diastolic: p.bpDiastolic, heartRate: p.heartRate || null });
    if (h.length > 50) h.shift();
  }
  function fullName(p) { return (p.firstName + ' ' + p.lastName).trim(); }

  function seed() {
    if (read(KEYS.patients, null)) return;
    const base = [
      ['Ayesha','Rahman','1985-03-12','Female','A+','active','Hypertension, Type 2 Diabetes','Penicillin','Metformin 500mg, Lisinopril 10mg'],
      ['Daniel','Okafor','1972-11-04','Male','O-','review','Chronic Kidney Disease','None known','Amlodipine 5mg'],
      ['Mei','Chen','1994-07-23','Female','B+','active','Asthma','Sulfa drugs','Salbutamol inhaler'],
      ['Lukas','Berger','1968-01-30','Male','AB+','critical','Coronary Artery Disease, Hyperlipidaemia','Aspirin','Atorvastatin 40mg, Aspirin 100mg'],
      ['Sofia','Marchetti','1990-09-17','Female','A-','active','None recorded','Latex','None'],
      ['Yusuf','Demir','2001-05-08','Male','O+','active','Migraine','None known','Sumatriptan PRN'],
      ['Hannah','Fischer','1979-12-02','Female','B-','discharged','Hypothyroidism','Iodine contrast','Levothyroxine 75mcg']
    ];
    const patients = base.map((r, i) => {
      const sys = 112 + (i * 6) % 40, dia = 70 + (i * 4) % 22, hr = 62 + (i * 5) % 30;
      return {
      id: uid('pat'),
      doctorId: DEMO_ID,
      photo: 'assets/img/patient-' + ((i % 7) + 1) + '.jpg',   // demonstration portraits only
      firstName: r[0], lastName: r[1], dob: r[2], sex: r[3], bloodGroup: r[4], status: r[5],
      phone: '+49 30 ' + (4000000 + i * 11111),
      email: (r[0] + '.' + r[1]).toLowerCase().replace(/[^a-z.]/g, '') + '@example.com',
      address: 'Berlin, Germany',
      heightCm: 150 + (i * 7) % 45,
      weightKg: 55 + (i * 9) % 55,
      bpSystolic: sys,
      bpDiastolic: dia,
      heartRate: hr,
      temperature: 36.4 + ((i * 3) % 10) / 10,
      smokingStatus: i % 3 === 0 ? 'Former' : (i % 4 === 0 ? 'Current' : 'Never'),
      insuranceProvider: 'AOK Plus',
      policyNo: 'P' + (88420100 + i * 37),
      chronicConditions: r[6] === 'None recorded' ? [] : r[6].split(', '),
      allergies: r[7],
      currentMedications: r[8],
      immunizations: 'Influenza (2025), COVID-19 booster (2025), Tetanus (2019)',
      labResults: 'HbA1c 6.8% • eGFR 82 mL/min • LDL 2.9 mmol/L • CRP 3.1 mg/L',
      clinicalNotes: 'Patient reviewed in outpatient clinic. Vitals stable, no acute distress reported. Follow-up scheduled.',
      appointmentDate: plusDays(i),
      createdAt: new Date(Date.now() - i * 86400000 * 3).toISOString(),
      updatedAt: new Date(Date.now() - i * 86400000).toISOString(),
      vitalsHistory: [{ at: new Date(Date.now() - i * 86400000).toISOString(), systolic: sys, diastolic: dia, heartRate: hr }],
      images: [],
      billing: { amount: 0, currency: 'EUR', status: 'Unpaid', invoiceNo: 'INV-' + (2026000 + i) }
    }; });
    write(KEYS.patients, patients);

    write(KEYS.appointments, patients.slice(0, 5).map((p, i) => ({
      id: uid('apt'), doctorId: DEMO_ID, patientId: p.id,
      patientName: fullName(p),
      date: plusDays(i + 1),
      time: ['09:00','10:30','11:15','14:00','15:45'][i],
      reason: ['Routine follow-up','Medication review','Lab result discussion','Post-operative check','Vaccination'][i],
      status: i === 0 ? 'confirmed' : 'pending'
    })));
    seedInvoices();
  }

  // Demonstration ledger: one invoice per demonstration patient. patient.billing is then
  // derived from the ledger, so the Billing page and the patient record always agree.
  function buildInvoices(pats) {
    const codes = [
      { code: 'G-001', description: 'General consultation, 20 minutes', qty: 1, unit: 62.00 },
      { code: 'L-214', description: 'Full blood count, laboratory', qty: 1, unit: 18.50 },
      { code: 'I-330', description: 'Chest radiograph, single view', qty: 1, unit: 44.00 },
      { code: 'V-100', description: 'Vaccination administration', qty: 1, unit: 25.00 },
      { code: 'E-050', description: 'Extended consultation, 40 minutes', qty: 1, unit: 118.00 }
    ];
    return pats.map(function (p, i) {
      return {
        id: uid('inv'), doctorId: p.doctorId,
        patientId: p.id, patientName: fullName(p),
        invoiceNo: (p.billing && p.billing.invoiceNo) || ('INV-' + (2026000 + i)),
        issued: plusDays(-(i + 2)), due: plusDays(12 - i * 3),
        items: [codes[i % 5], codes[(i + 2) % 5]], currency: 'EUR',
        status: i % 2 === 0 ? 'Paid' : 'Unpaid', notes: ''
      };
    });
  }
  function seedInvoices() {
    const pats = read(KEYS.patients, []);
    const invs = buildInvoices(pats);
    write(KEYS.invoices, invs);
    pats.forEach(function (p) { p.billing = deriveBilling(p, invs); });
    write(KEYS.patients, pats);
  }

  // ---------------------------------------------------------------------
  // LIVE-MODE TRANSPORT — used only when API_MODE === 'live'
  // ---------------------------------------------------------------------
  async function request(method, path, body, isForm) {
    const token = (readSession() || {}).token;
    const opts = { method, headers: {} };
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    if (body && !isForm) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    if (body && isForm) opts.body = body;
    const res = await fetch(API_BASE + path, opts);
    if (!res.ok) {
      let msg = 'The server could not complete that request (' + res.status + ').';
      try { const j = await res.json(); if (j && j.message) msg = j.message; } catch (e) {}
      throw new Error(msg);
    }
    return res.status === 204 ? null : res.json();
  }

  // ---------------------------------------------------------------------
  // PUBLIC API
  // ---------------------------------------------------------------------
  seed();

  return {
    isMock: () => API_MODE === 'mock',
    today: today,
    invoiceStatus: invoiceStatus,
    invoiceTotal: invoiceTotal,

    /* ---------------- Auth ---------------- */
    async register(payload) {
      if (API_MODE === 'live') return request('POST', '/auth/register', payload);
      await delay();
      const username = String(payload.username || '').trim();
      const email = String(payload.email || '').trim();
      const doctors = read(KEYS.doctors, []);
      if (username.toLowerCase() === 'doctor')
        throw new Error('That username is reserved. Please choose another.');
      if (doctors.some(d => String(d.username).toLowerCase() === username.toLowerCase()))
        throw new Error('That username is already registered.');
      if (doctors.some(d => String(d.email).toLowerCase() === email.toLowerCase()))
        throw new Error('That email address is already registered.');
      const doc = Object.assign({ id: uid('doc'), verified: false, token: uid('verify') },
                                payload, { username: username, email: email });
      doctors.push(doc); write(KEYS.doctors, doctors);
      return { doctorId: doc.id, emailConfirmationToken: doc.token };
    },

    async verifyEmail(token) {
      if (API_MODE === 'live') return request('GET', '/auth/verify?token=' + encodeURIComponent(token));
      await delay();
      const doctors = read(KEYS.doctors, []);
      const doc = doctors.find(d => d.token === token);
      if (!doc) throw new Error('This confirmation link is invalid or has already been used.');
      doc.verified = true; write(KEYS.doctors, doctors);
      return { verified: true, email: doc.email };
    },

    DEMO_USERNAME: 'doctor',
    DEMO_PASSWORD: 'Clinic@2026',

    async login(username, password, remember) {
      if (API_MODE === 'live') return request('POST', '/auth/login', { username, password });
      await delay();
      const u = String(username || '').trim().toLowerCase();
      // demo account always available
      if (u === 'doctor' && password === 'Clinic@2026') return saveSession('demo-token', demoDoctor(), remember);
      const doctors = read(KEYS.doctors, []);
      const doc = doctors.find(d => String(d.username).toLowerCase() === u || String(d.email).toLowerCase() === u);
      // one message for "unknown user" and "wrong password" so accounts cannot be enumerated
      if (!doc || doc.password !== password) throw new Error('Invalid username or password.');
      if (!doc.verified) {
        const err = new Error('Please confirm your email address before signing in.');
        err.code = 'unverified'; err.verifyToken = doc.token; err.email = doc.email;
        throw err;
      }
      return saveSession(doc.id, doc, remember);
    },

    async forgotPassword(email) {
      if (API_MODE === 'live') return request('POST', '/auth/forgot-password', { email });
      await delay();
      const doctors = read(KEYS.doctors, []);
      const doc = doctors.find(d => String(d.email).toLowerCase() === String(email).trim().toLowerCase());
      const token = uid('reset');
      if (doc) { doc.resetToken = token; doc.resetExpires = Date.now() + 30 * 60 * 1000; write(KEYS.doctors, doctors); }
      // identical response whether or not the address is registered
      return { resetToken: token, email: email };
    },

    async resetPassword(token, newPassword) {
      if (API_MODE === 'live') return request('POST', '/auth/reset-password', { token, newPassword });
      await delay();
      if (String(newPassword || '').length < 12) throw new Error('The new password must be at least 12 characters.');
      const doctors = read(KEYS.doctors, []);
      const doc = doctors.find(d => d.resetToken && d.resetToken === token);
      if (!doc || !doc.resetExpires || doc.resetExpires < Date.now())
        throw new Error('This reset link is invalid or has expired. Please request a new one.');
      doc.password = newPassword; delete doc.resetToken; delete doc.resetExpires;
      write(KEYS.doctors, doctors);
      return { ok: true };
    },

    currentDoctor() { const s = currentSession(); return s ? s.doctor : null; },
    logout() { try { localStorage.removeItem(KEYS.session); sessionStorage.removeItem(KEYS.session); } catch (e) {} },
    requireAuth() {
      if (!currentSession()) {
        const here = (window.location.pathname.split('/').pop() || '');
        window.location.replace('login.html' + (here && here !== 'login.html' ? '?next=' + encodeURIComponent(here) : ''));
        return false;
      }
      return true;
    },

    async updateProfile(data) {
      if (API_MODE === 'live') return request('PATCH', '/doctors/me', data);
      await delay();
      const s = currentSession();
      if (!s) throw new Error('Your session has expired. Please sign in again.');
      const patch = { fullName: data.fullName, email: data.email, speciality: data.speciality, licenseNo: data.licenseNo };
      if (s.doctor.id === DEMO_ID) {
        write(KEYS.demoProfile, patch);
      } else {
        const doctors = read(KEYS.doctors, []);
        const i = doctors.findIndex(d => d.id === s.doctor.id);
        if (i < 0) throw new Error('Account not found.');
        if (doctors.some((d, j) => j !== i && String(d.email).toLowerCase() === String(patch.email).toLowerCase()))
          throw new Error('That email address is already registered to another account.');
        doctors[i] = Object.assign({}, doctors[i], patch); write(KEYS.doctors, doctors);
      }
      s.doctor = Object.assign({}, s.doctor, patch);
      writeSession(s);
      return s.doctor;
    },

    /* ---------------- Patients (always scoped to the signed-in doctor) ---------------- */
    async listPatients() {
      if (API_MODE === 'live') return request('GET', '/patients');
      await delay();
      return mine(read(KEYS.patients, []));
    },

    async getPatient(id) {
      if (API_MODE === 'live') return request('GET', '/patients/' + id);
      await delay();
      const p = mine(read(KEYS.patients, [])).find(x => x.id === id);
      if (!p) throw new Error('Patient record not found.');
      return p;
    },

    async createPatient(data) {
      if (API_MODE === 'live') return request('POST', '/patients', data);
      await delay();
      const me = meId();
      if (!me) throw new Error('Your session has expired. Please sign in again.');
      const all = read(KEYS.patients, []);
      const now = new Date().toISOString();
      const billing = Object.assign({ amount: 0, currency: 'EUR', status: 'Unpaid' }, data.billing || {});
      billing.invoiceNo = nextInvoiceNo();
      const p = Object.assign({ images: [], vitalsHistory: [], createdAt: now, updatedAt: now }, data,
                              { id: uid('pat'), doctorId: me, billing: billing });
      recordVitals(p);
      all.unshift(p); write(KEYS.patients, all);
      // a billing amount entered at registration becomes a real invoice in the ledger
      if (Number(billing.amount) > 0) {
        const invs = read(KEYS.invoices, []);
        invs.unshift({ id: uid('inv'), doctorId: me, patientId: p.id, patientName: fullName(p),
          invoiceNo: billing.invoiceNo, issued: today(), due: plusDays(30),
          items: [{ code: 'G-001', description: 'Consultation / service', qty: 1, unit: Number(billing.amount) }],
          currency: billing.currency || 'EUR', status: 'Unpaid', notes: '' });
        write(KEYS.invoices, invs);
      }
      return p;
    },

    async updatePatient(id, data) {
      if (API_MODE === 'live') return request('PUT', '/patients/' + id, data);
      await delay();
      const me = meId();
      const all = read(KEYS.patients, []);
      const i = all.findIndex(x => x.id === id && x.doctorId === me);
      if (i < 0) throw new Error('Patient record not found.');
      const prev = all[i];
      const next = Object.assign({}, prev, data, {
        id: prev.id, doctorId: prev.doctorId, createdAt: prev.createdAt,
        images: prev.images || [], vitalsHistory: prev.vitalsHistory || [],
        photo: prev.photo, billing: prev.billing, updatedAt: new Date().toISOString()
      });
      recordVitals(next);
      // billing: the ledger is the source of truth once the patient has invoices
      const invs = read(KEYS.invoices, []);
      const has = invs.some(x => x.patientId === id);
      if (!has && data.billing && Number(data.billing.amount) > 0) {
        next.billing = Object.assign({}, prev.billing, data.billing, { invoiceNo: (prev.billing || {}).invoiceNo || nextInvoiceNo() });
        invs.unshift({ id: uid('inv'), doctorId: me, patientId: id, patientName: fullName(next),
          invoiceNo: next.billing.invoiceNo, issued: today(), due: plusDays(30),
          items: [{ code: 'G-001', description: 'Consultation / service', qty: 1, unit: Number(data.billing.amount) }],
          currency: next.billing.currency || 'EUR', status: 'Unpaid', notes: '' });
        write(KEYS.invoices, invs);
      } else if (has) {
        next.billing = deriveBilling(next, invs);
      }
      all[i] = next;
      write(KEYS.patients, all);
      // keep the name shown by related modules in step with the record
      if (fullName(prev) !== fullName(next)) {
        const apts = read(KEYS.appointments, []);
        apts.forEach(a => { if (a.patientId === id) a.patientName = fullName(next); });
        write(KEYS.appointments, apts);
        const invs2 = read(KEYS.invoices, []);
        invs2.forEach(v => { if (v.patientId === id) v.patientName = fullName(next); });
        write(KEYS.invoices, invs2);
      }
      return next;
    },

    async deletePatient(id) {
      if (API_MODE === 'live') return request('DELETE', '/patients/' + id);
      await delay();
      const me = meId();
      const all = read(KEYS.patients, []);
      if (!all.some(x => x.id === id && x.doctorId === me)) throw new Error('Patient record not found.');
      write(KEYS.patients, all.filter(x => x.id !== id));
      // appointments belong to the clinical record and are removed with it; invoices are
      // financial documents and stay in the ledger (they keep the patient name they were issued to)
      write(KEYS.appointments, read(KEYS.appointments, []).filter(a => a.patientId !== id));
      return null;
    },

    /* ---------------- Images (spec 3.2) ---------------- */
    async uploadImage(patientId, file, meta) {
      const LIMIT = API_MODE === 'live' ? 4 * 1024 * 1024 : 2 * 1024 * 1024;
      if (!/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type || '')) throw new Error('Only image files can be attached (PNG, JPG, GIF, WebP).');
      if (file.size > LIMIT) throw new Error('That image is larger than ' + (LIMIT / 1048576) + ' MB.');
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('Could not read that file.'));
        fr.readAsDataURL(file);
      });
      if (API_MODE === 'live') {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('caption', meta.caption || '');
        fd.append('modality', meta.modality || 'Other');
        return request('POST', '/patients/' + patientId + '/images', fd, true);
      }
      await delay();
      const all = read(KEYS.patients, []);
      const p = all.find(x => x.id === patientId && x.doctorId === meId());
      if (!p) throw new Error('Patient record not found.');
      const img = { id: uid('img'), name: file.name, size: file.size, type: file.type,
                    modality: meta.modality || 'Other', caption: meta.caption || '',
                    dataUrl, uploadedAt: new Date().toISOString() };
      p.images = p.images || []; p.images.unshift(img);
      p.updatedAt = new Date().toISOString();
      write(KEYS.patients, all);
      return img;
    },

    async deleteImage(patientId, imageId) {
      if (API_MODE === 'live') return request('DELETE', '/images/' + imageId);
      await delay();
      const all = read(KEYS.patients, []);
      const p = all.find(x => x.id === patientId && x.doctorId === meId());
      if (!p) throw new Error('Patient record not found.');
      p.images = (p.images || []).filter(i => i.id !== imageId);
      write(KEYS.patients, all);
      return null;
    },

    /* ---------------- Billing ---------------- */
    /* An invoice is created from a patient record. Backend contract:
       GET    /invoices          -> Invoice[]   (scoped to the authenticated doctor)
       POST   /invoices          Invoice        -> 201 Invoice
       PATCH  /invoices/:id      {status}       -> 200 Invoice
       DELETE /invoices/:id      -> 204
       Invoice: { id, doctorId, patientId, patientName, invoiceNo, issued,
                  due, items:[{code, description, qty, unit}],
                  currency, status:'Paid'|'Unpaid'|'Overdue', notes }
       The ledger is the source of truth for money; patient.billing is a summary of the
       patient's latest invoice and is kept in step by the adapter. */

    async listInvoices() {
      if (API_MODE === 'live') return request('GET', '/invoices');
      await delay();
      var all = read(KEYS.invoices, null);
      if (!all) {
        all = buildInvoices(read(KEYS.patients, [])); write(KEYS.invoices, all);
        var pats = read(KEYS.patients, []);
        pats.forEach(function (p) { p.billing = deriveBilling(p, all); });
        write(KEYS.patients, pats);
      }
      return mine(all);
    },

    async createInvoice(data) {
      if (API_MODE === 'live') return request('POST', '/invoices', data);
      await delay();
      const me = meId();
      const p = mine(read(KEYS.patients, [])).find(x => x.id === data.patientId);
      if (!p) throw new Error('Select a patient from your own panel.');
      const items = (data.items || []).map(function (it) {
        return { code: String(it.code || '').slice(0, 20), description: String(it.description || '').slice(0, 120),
                 qty: Number(it.qty), unit: Number(it.unit) };
      });
      if (!items.length || items.some(it => !it.description || !(it.qty >= 1) || !(it.unit >= 0)))
        throw new Error('Each item needs a description, a quantity of at least 1 and a non-negative price.');
      if (items.reduce((n, it) => n + it.qty * it.unit, 0) <= 0) throw new Error('The invoice total must be greater than zero.');
      if (!data.issued || !data.due) throw new Error('Issue date and due date are required.');
      if (data.due < data.issued) throw new Error('The due date cannot fall before the issue date.');
      var all = read(KEYS.invoices, []);
      var inv = { id: uid('inv'), doctorId: me, patientId: p.id, patientName: fullName(p),
                  invoiceNo: nextInvoiceNo(), issued: data.issued, due: data.due, items: items,
                  currency: data.currency || 'EUR', status: 'Unpaid', notes: String(data.notes || '').slice(0, 300) };
      all.unshift(inv); write(KEYS.invoices, all);
      syncBilling(p.id);
      return inv;
    },

    async updateInvoice(id, data) {
      if (API_MODE === 'live') return request('PATCH', '/invoices/' + id, data);
      await delay();
      var all = read(KEYS.invoices, []);
      var i = all.findIndex(function (x) { return x.id === id && x.doctorId === meId(); });
      if (i < 0) throw new Error('Invoice not found.');
      if (data.status && INV_STATUSES.indexOf(data.status) < 0) throw new Error('Unknown payment status.');
      var patch = {};
      if (data.status) { patch.status = data.status; if (data.status === 'Paid') patch.paidAt = new Date().toISOString(); }
      if (data.notes != null) patch.notes = String(data.notes).slice(0, 300);
      all[i] = Object.assign({}, all[i], patch); write(KEYS.invoices, all);
      syncBilling(all[i].patientId);
      return all[i];
    },

    async deleteInvoice(id) {
      if (API_MODE === 'live') return request('DELETE', '/invoices/' + id);
      await delay();
      var all = read(KEYS.invoices, []);
      var inv = all.find(function (x) { return x.id === id && x.doctorId === meId(); });
      if (!inv) throw new Error('Invoice not found.');
      write(KEYS.invoices, all.filter(function (x) { return x.id !== id; }));
      syncBilling(inv.patientId);
      return null;
    },

    async billingSummary() {
      var rows = await this.listInvoices();
      var t = { total: 0, paid: 0, unpaid: 0, overdue: 0, count: rows.length };
      rows.forEach(function (r) {
        var amt = invoiceTotal(r), st = invoiceStatus(r);
        t.total += amt;
        if (st === 'Paid') t.paid += amt;
        else if (st === 'Overdue') t.overdue += amt;
        else t.unpaid += amt;
      });
      return t;
    },

    /* ---------------- Appointments ---------------- */
    async listAppointments() {
      if (API_MODE === 'live') return request('GET', '/appointments');
      await delay();
      return mine(read(KEYS.appointments, [])).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    },

    async createAppointment(data) {
      if (API_MODE === 'live') return request('POST', '/appointments', data);
      await delay();
      const me = meId();
      const p = mine(read(KEYS.patients, [])).find(x => x.id === data.patientId);
      if (!p) throw new Error('Select a patient from your own panel.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')) throw new Error('Select a valid appointment date.');
      if (!/^\d{2}:\d{2}$/.test(data.time || '')) throw new Error('Choose a valid time for the appointment.');
      if (data.date < today() || (data.date === today() && data.time < nowHHMM()))
        throw new Error('That date and time have already passed. Choose a future slot.');
      const status = APT_STATUSES.indexOf(data.status) > -1 && data.status !== 'completed' ? data.status : 'pending';
      const all = read(KEYS.appointments, []);
      if (all.some(a => a.doctorId === me && a.date === data.date && a.time === data.time && a.status !== 'cancelled'))
        throw new Error('You already have an appointment at that date and time.');
      const a = { id: uid('apt'), doctorId: me, patientId: p.id, patientName: fullName(p),
                  date: data.date, time: data.time,
                  reason: String(data.reason || '').trim().slice(0, 120) || 'Consultation', status: status };
      all.push(a); write(KEYS.appointments, all);
      return a;
    },

    async updateAppointment(id, data) {
      if (API_MODE === 'live') return request('PATCH', '/appointments/' + id, data);
      await delay();
      const all = read(KEYS.appointments, []);
      const i = all.findIndex(x => x.id === id && x.doctorId === meId());
      if (i < 0) throw new Error('Appointment not found.');
      if (data.status) {
        if (APT_STATUSES.indexOf(data.status) < 0) throw new Error('Unknown appointment status.');
        const cur = all[i].status;
        if (cur === 'completed' || cur === 'cancelled')
          throw new Error('This appointment is already ' + cur + ' and can no longer be changed.');
      }
      all[i] = Object.assign({}, all[i], { status: data.status || all[i].status, updatedAt: new Date().toISOString() });
      write(KEYS.appointments, all);
      return all[i];
    },

    async deleteAppointment(id) {
      if (API_MODE === 'live') return request('DELETE', '/appointments/' + id);
      await delay();
      if (!read(KEYS.appointments, []).some(x => x.id === id && x.doctorId === meId())) throw new Error('Appointment not found.');
      write(KEYS.appointments, read(KEYS.appointments, []).filter(x => x.id !== id));
      return null;
    },

    /* ---------------- SUS (spec 4) ---------------- */
    async submitSus(answers, respondent) {
      if (API_MODE === 'live') return request('POST', '/sus', { answers, respondent });
      await delay();
      if (!Array.isArray(answers) || answers.length !== 10 || answers.some(a => !(a >= 1 && a <= 5)))
        throw new Error('All ten statements must be answered with a value from 1 to 5.');
      // Standard SUS scoring: odd items -> (response - 1); even items -> (5 - response)
      let total = 0;
      for (let i = 0; i < 10; i++) total += (i % 2 === 0) ? (answers[i] - 1) : (5 - answers[i]);
      const score = total * 2.5;
      const all = read(KEYS.sus, []);
      const rec = { id: uid('sus'), answers, score, respondent: String(respondent || 'Anonymous').slice(0, 80),
                    submittedAt: new Date().toISOString() };
      all.unshift(rec); write(KEYS.sus, all);
      return rec;
    },

    async listSus() {
      if (API_MODE === 'live') return request('GET', '/sus');
      await delay();
      return read(KEYS.sus, []);
    },

    /* ---------------- Public contact form ---------------- */
    async submitContact(msg) {
      if (API_MODE === 'live') return request('POST', '/contact', msg);
      await delay();
      const all = read(KEYS.messages, []);
      const rec = { id: uid('msg'), name: String(msg.name).slice(0, 100), email: String(msg.email).slice(0, 120),
                    subject: String(msg.subject || '').slice(0, 120), message: String(msg.message).slice(0, 2000),
                    receivedAt: new Date().toISOString() };
      all.unshift(rec); write(KEYS.messages, all);
      return rec;
    },

    /* ---------------- Dashboard aggregate ---------------- */
    async stats() {
      const [patients, appointments] = await Promise.all([this.listPatients(), this.listAppointments()]);
      const by = s => patients.filter(p => p.status === s).length;
      const t = today();
      return {
        total: patients.length,
        active: by('active'),
        review: by('review'),
        critical: by('critical'),
        discharged: by('discharged'),
        upcoming: appointments.filter(a => (a.status === 'pending' || a.status === 'confirmed') && a.date >= t).length,
        images: patients.reduce((n, p) => n + (p.images || []).length, 0),
        byCondition: patients.reduce((acc, p) => {
          (p.chronicConditions || []).forEach(c => acc[c] = (acc[c] || 0) + 1); return acc;
        }, {}),
        recent: patients.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 5)
      };
    }
  };
})();
