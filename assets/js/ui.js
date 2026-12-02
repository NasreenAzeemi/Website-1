/* ==========================================================================
   ui.js — shared UI helpers (nav shell, toasts, formatting)
   ========================================================================== */

/* ---------- small helpers ---------- */
const $  = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* A date-only value (YYYY-MM-DD) is a calendar day, not a moment in UTC: build it in local time
   so it never shifts to the previous day in time zones west of UTC. */
function parseDay(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(v);
}
function todayLocal() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = parseDay(iso);
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function ageFrom(dob) {
  if (!dob) return '—';
  const b = parseDay(dob), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  const m = n.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && n.getDate() < b.getDate())) a--;
  return isNaN(a) ? '—' : a + ' yrs';
}

function bmi(p) {
  if (!p.heightCm || !p.weightKg) return '—';
  const m = p.heightCm / 100;
  return (p.weightKg / (m * m)).toFixed(1);
}

function statusPill(status) {
  const map = { active: 'pill-active', review: 'pill-review', discharged: 'pill-discharged', critical: 'pill-critical' };
  const label = { active: 'Active', review: 'Under Review', discharged: 'Discharged', critical: 'Critical' };
  const s = (status || 'active').toLowerCase();
  return '<span class="pill ' + (map[s] || 'pill-neutral') + '">' + esc(label[s] || status) + '</span>';
}

function initials(a, b) { return ((a || '?')[0] + (b || '')[0]).toUpperCase(); }

/* Patient picture: the patient's own photo when one is on file, otherwise their initials.
   (Never a stock photo chosen by list position, which put different faces on one patient.) */
function patientAvatar(p, size) {
  const px = size || 36;
  if (p.photo) return '<img src="' + esc(p.photo) + '" alt="" style="width:' + px + 'px;height:' + px + 'px;border-radius:50%;object-fit:cover;flex:none">';
  return '<span class="avatar-initials" aria-hidden="true" style="width:' + px + 'px;height:' + px + 'px;font-size:' + Math.round(px * 0.38) + 'px">' +
         esc(initials(p.firstName, p.lastName)) + '</span>';
}

/* CSV cell: quoted, and neutralised against spreadsheet formula injection (=, +, -, @) */
function csvCell(v) {
  let t = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}

/* One-shot message that survives a page change (e.g. "Record created" after a redirect) */
function flash(message, kind) {
  try { sessionStorage.setItem('ehr_flash', JSON.stringify({ message: message, kind: kind || 'ok' })); } catch (e) {}
}
function takeFlash() {
  try {
    const v = sessionStorage.getItem('ehr_flash');
    if (!v) return null;
    sessionStorage.removeItem('ehr_flash');
    return JSON.parse(v);
  } catch (e) { return null; }
}

/* ---------- toasts ---------- */
function toast(message, kind) {
  let stack = $('#toastStack');
  if (!stack) {
    stack = document.createElement('div'); stack.id = 'toastStack';
    stack.setAttribute('role', 'status'); stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = 'toast-item' + (kind === 'danger' ? ' danger' : '');
  el.innerHTML = '<i class="bi ' + (kind === 'danger' ? 'bi-exclamation-triangle' : 'bi-check-circle') + '"></i><span>' + esc(message) + '</span>';
  stack.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; }, 3200);
  setTimeout(() => el.remove(), 3600);
}

/* ---------- page mounting ---------- */
/* Pages call Api.mount(html) instead of innerHTML on a looked-up element.
   Works whichever order the shell and the page content run in. */

/* ---------- tabs ---------- */
function initTabs(root) {
  const scope = root || document;
  $$('.tabs-nav button', scope).forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      $$('.tabs-nav button', scope).forEach(b => b.classList.toggle('active', b === btn));
      $$('.tab-panel', scope).forEach(p => p.classList.toggle('active', p.dataset.panel === target));
    });
  });
}
