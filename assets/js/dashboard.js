/* ==========================================================================
   dashboard.js — charts and dashboard interactions
   ========================================================================== */

/* ---------- lightweight SVG charts (no external chart library needed) --------
   Charts are drawn from the real patient data returned by the API layer,
   so the numbers on screen always match the records in the database.       */

function donutChart(el, segments, centreLabel, centreValue) {
  if (!el) return;
  const size = 220, r = 82, cx = size / 2, cy = size / 2, stroke = 26;
  const total = segments.reduce((n, s) => n + s.value, 0) || 1;
  let offset = 0;
  const circ = 2 * Math.PI * r;

  const rings = segments.map(s => {
    const len = (s.value / total) * circ;
    const ring = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + s.colour +
      '" stroke-width="' + stroke + '" stroke-dasharray="' + len + ' ' + (circ - len) +
      '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"></circle>';
    offset += len;
    return ring;
  }).join('');

  el.innerHTML =
    '<svg viewBox="0 0 ' + size + ' ' + size + '" width="100%" height="220" role="img" aria-label="' + esc(centreLabel) + ': ' + esc(centreValue) + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#EDF1EF" stroke-width="' + stroke + '"></circle>' +
      rings +
      '<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" font-size="12" fill="#6B7A72">' + esc(centreLabel) + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 22) + '" text-anchor="middle" font-size="26" font-weight="800" fill="#0B130F">' + esc(centreValue) + '</text>' +
    '</svg>';
}

function barChart(el, labels, series, height) {
  if (!el) return;
  const h = height || 260, padTop = 20, padBottom = 34, padLeft = 34, padRight = 12;
  const w = 640;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const plotH = h - padTop - padBottom;
  const plotW = w - padLeft - padRight;
  const groupW = plotW / labels.length;
  const barW = Math.min(20, (groupW - 8) / series.length);

  let bars = '', grid = '', axis = '';
  for (let g = 0; g <= 4; g++) {
    const y = padTop + (plotH / 4) * g;
    const val = Math.round(max - (max / 4) * g);
    grid += '<line x1="' + padLeft + '" y1="' + y + '" x2="' + (w - padRight) + '" y2="' + y + '" stroke="#EDF1EF" stroke-width="1"></line>';
    axis += '<text x="' + (padLeft - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#6B7A72">' + val + '</text>';
  }
  labels.forEach((lab, i) => {
    const gx = padLeft + groupW * i + groupW / 2;
    bars += '<text x="' + gx + '" y="' + (h - 12) + '" text-anchor="middle" font-size="11" fill="#6B7A72">' + esc(lab) + '</text>';
    series.forEach((s, si) => {
      const v = s.values[i] || 0;
      const bh = (v / max) * plotH;
      const x = gx - (series.length * barW) / 2 + si * barW;
      bars += '<rect x="' + x + '" y="' + (padTop + plotH - bh) + '" width="' + (barW - 3) + '" height="' + bh +
        '" rx="3" fill="' + s.colour + '"><title>' + esc(lab + ' — ' + s.name + ': ' + v) + '</title></rect>';
    });
  });

  el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="Bar chart">' +
    grid + axis + bars + '</svg>';
}

function sparkline(el, values, colour) {
  if (!el || !values.length) return;
  const w = 220, h = 46, max = Math.max(...values), min = Math.min(...values);
  const span = (max - min) || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1 || 1)) * w;
    const y = h - 4 - ((v - min) / span) * (h - 12);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
    '<polyline points="' + pts + '" fill="none" stroke="' + (colour || '#B4F105') + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></polyline></svg>';
}
