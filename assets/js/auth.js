/* ==========================================================================
   auth.js — password strength, validation, image upload helpers
   ========================================================================== */

/* ---------- strong password suggestion (spec 2) ---------- */
function generateStrongPassword(len) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ', lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789', symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;
  const pick = s => s[Math.floor(Math.random() * s.length)];
  let out = [pick(upper), pick(lower), pick(digits), pick(symbols), pick(upper), pick(lower)];
  const n = (len || 14) - out.length;
  for (let i = 0; i < n; i++) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

function scorePassword(pw) {
  let score = 0;
  if (!pw) return { score: 0, label: 'Empty', colour: '#E3E8E5' };
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const map = [
    { label: 'Very weak', colour: '#D64545', pct: 15 },
    { label: 'Weak',      colour: '#D64545', pct: 30 },
    { label: 'Fair',      colour: '#E9A100', pct: 50 },
    { label: 'Good',      colour: '#B4F105', pct: 72 },
    { label: 'Strong',    colour: '#4C7A0B', pct: 88 },
    { label: 'Very strong', colour: '#4C7A0B', pct: 100 }
  ];
  return { score, ...map[Math.min(score, 5)] };
}

function wirePasswordMeter(inputId, barId, textId, suggestBtnId) {
  const input = document.getElementById(inputId);
  const bar = document.getElementById(barId);
  const text = document.getElementById(textId);
  if (!input || !bar) return;

  const update = () => {
    const r = scorePassword(input.value);
    bar.style.width = (input.value ? r.pct : 0) + '%';
    bar.style.background = r.colour;
    if (text) { text.textContent = input.value ? r.label : 'Use 12+ characters with upper and lower case, a number and a symbol.'; text.style.color = input.value ? r.colour : ''; }
  };
  input.addEventListener('input', update);
  update();

  const btn = suggestBtnId && document.getElementById(suggestBtnId);
  if (btn) btn.addEventListener('click', e => {
    e.preventDefault();
    input.value = generateStrongPassword(14);
    input.type = 'text';
    update();
    toast('Suggested password generated — copy it somewhere safe.');
  });
}

/* Password policy shown to the user on the registration and reset forms (12+ chars, mixed case, digit, symbol) */
function passwordProblems(pw) {
  const p = String(pw || ''), out = [];
  if (p.length < 12) out.push('at least 12 characters');
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p)) out.push('upper and lower case letters');
  if (!/[0-9]/.test(p)) out.push('a number');
  if (!/[^A-Za-z0-9]/.test(p)) out.push('a symbol');
  return out;
}

/* ---------- email format ---------- */
function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim()); }

/* ---------- alert box ---------- */
function showAlert(containerId, message, kind) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = '<div class="alert-soft ' + (kind || 'info') + '">' + esc(message) + '</div>';
  box.style.display = message ? 'block' : 'none';
}
function clearAlert(containerId) { showAlert(containerId, '', 'info'); }

/* ---------- image upload with live preview (spec 3.2) ---------- */
function wireImageUpload(opts) {
  const zone = document.getElementById(opts.zoneId);
  const input = document.getElementById(opts.inputId);
  const preview = document.getElementById(opts.previewId);
  if (!zone || !input || !preview) return;

  // the demonstration store keeps images in the browser (about 5 MB in total), so the limit is lower there
  const MAX = (typeof Api !== 'undefined' && Api.isMock && Api.isMock()) ? 2 * 1024 * 1024 : 4 * 1024 * 1024;

  function show(file) {
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type)) {
      toast('Only image files can be attached (PNG, JPG, GIF, WebP).', 'danger'); input.value = ''; return;
    }
    if (file.size > MAX) { toast('That image is larger than ' + (MAX / 1048576) + ' MB.', 'danger'); input.value = ''; return; }
    const fr = new FileReader();
    fr.onload = () => {
      preview.innerHTML =
        '<div><img src="' + fr.result + '" alt="Preview of the attached clinical image">' +
        '<div class="fs-xs text-muted-soft mt-1">' + esc(file.name) + ' • ' + Math.round(file.size / 1024) + ' KB</div></div>';
      preview.style.display = 'flex';
      if (opts.onReady) opts.onReady(file, fr.result);
    };
    fr.readAsDataURL(file);
  }

  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', () => show(input.files[0]));
  ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('dragover'); }));
  zone.addEventListener('drop', e => { if (e.dataTransfer.files.length) { input.files = e.dataTransfer.files; show(e.dataTransfer.files[0]); } });
}

/* ---------- datepicker (spec 3.2 — Flatpickr from a JS lib) ---------- */
function initDatepickers() {
  if (typeof flatpickr !== 'function') return;
  document.querySelectorAll('.datepicker').forEach(el => {
    if (el._flatpickr) return;               // safe to call again: never stacks a second picker on a field
    flatpickr(el, {
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'j F Y',
      allowInput: false,
      maxDate: el.dataset.max === 'today' ? 'today' : (el.dataset.max || null),
      minDate: el.dataset.min === 'today' ? 'today' : (el.dataset.min || null),
      defaultDate: el.dataset.default || null,
      static: !!el.closest('.modal'),         // keeps the calendar inside a modal's focus trap
      onReady: function (sel, str, fp) {
        // the visible copy replaces the labelled input: give it the label text for screen readers
        const label = fp.input.id && document.querySelector('label[for="' + fp.input.id + '"]');
        if (label && fp.altInput) fp.altInput.setAttribute('aria-label', label.textContent.replace('*', '').trim());
      }
    });
  });
}
/* Clear a datepicker field whether or not Flatpickr is active */
function resetDatepicker(el, value) {
  if (!el) return;
  if (el._flatpickr) { value ? el._flatpickr.setDate(value, true) : el._flatpickr.clear(); }
  else el.value = value || '';
}
