/* ==========================================================================
   shell.js — the single, reliable way every authenticated page renders.
   --------------------------------------------------------------------------
   There is exactly one entry point: Shell.page(html, activeKey).
   It builds the chrome (sidebar + topbar) on first call, then mounts content.
   It cannot render a blank page: if anything throws, the error is printed.
   ========================================================================== */

(function () {
  'use strict';

  var NAV = [
    { section: 'Clinical' },
    { key: 'dashboard',     href: 'dashboard.html',     icon: 'bi-grid-1x2',         label: 'Dashboard' },
    { key: 'patients',      href: 'patients.html',      icon: 'bi-people',           label: 'Patient Records' },
    { key: 'patient-form',  href: 'patient-form.html',  icon: 'bi-person-plus',      label: 'Register Patient' },
    { key: 'appointments',  href: 'appointments.html',  icon: 'bi-calendar2-check',  label: 'Appointments' },
    { key: 'billing',       href: 'billing.html',       icon: 'bi-receipt',          label: 'Billing & Invoices' },
    { section: 'Insights' },
    { key: 'reports',       href: 'reports.html',       icon: 'bi-bar-chart',        label: 'Reports & Statistics' },
    { key: 'sus',           href: 'sus.html',           icon: 'bi-clipboard2-pulse', label: 'SUS Evaluation' },
    { section: 'Account' },
    { key: 'profile',       href: 'profile.html',       icon: 'bi-person-badge',     label: 'My Profile' },
    { section: 'Public site' },
    { key: 'home',          href: 'index.html',         icon: 'bi-box-arrow-up-left', label: 'Back to website' }
  ];

  var built = false;

  function currentKey() {
    var f = (window.location.pathname.split('/').pop() || 'dashboard.html').replace('.html', '');
    return f === '' ? 'dashboard' : f;
  }

  function buildChrome(activeKey) {
    var doc = (typeof Api !== 'undefined' && Api.currentDoctor) ? (Api.currentDoctor() || {}) : {};

    var items = NAV.map(function (n) {
      if (n.section) return '<div class="nav-section-label">' + n.section + '</div>';
      var on = n.key === activeKey ? ' active' : '';
      return '<a class="nav-link' + on + '" href="' + n.href + '" data-nav="' + n.key + '"' + (on ? ' aria-current="page"' : '') + '>' +
             '<i class="bi ' + n.icon + '"></i><span>' + n.label + '</span></a>';
    }).join('');

    var sidebar = document.createElement('aside');
    sidebar.className = 'sidebar-wrapper';
    sidebar.id = 'appSidebar';
    sidebar.innerHTML =
      '<a class="sidebar-brand" href="index.html" title="Back to the public website"><span class="brand-mark"><i class="bi bi-heart-pulse-fill"></i></span>' +
        '<span>MediCare <span style="color:var(--brand-lime)">EHR</span></span></a>' +
      '<nav class="sidebar-nav">' + items + '</nav>' +
      '<div class="sidebar-user">' +
        '<img src="assets/img/doctor-avatar.png" alt="">' +
        '<div style="min-width:0">' +
          '<div class="fs-sm" style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(doc.fullName || 'Clinician') + '</div>' +
          '<div class="fs-xs" style="color:rgba(255,255,255,.55)">' + esc(doc.speciality || 'Physician') + '</div>' +
        '</div>' +
      '</div>';

    var overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    overlay.id = 'sidebarOverlay';

    var shell = document.createElement('div');
    shell.className = 'app-shell';
    shell.innerHTML =
      '<header class="topbar">' +
        '<button class="icon-btn" id="sidebarToggle" aria-label="Open navigation menu" style="display:none"><i class="bi bi-list"></i></button>' +
        '<label class="topbar-search">' +
          '<i class="bi bi-search text-muted-soft"></i>' +
          '<input type="search" id="globalSearch" placeholder="Search patients, appointments or records..." aria-label="Search">' +
        '</label>' +
        '<div style="margin-left:auto;display:flex;align-items:center;gap:.5rem">' +
          '<a class="icon-btn" href="sus.html" title="SUS Evaluation" style="text-decoration:none"><i class="bi bi-clipboard2-pulse"></i></a>' +
          '<a class="icon-btn" href="profile.html" title="My Profile" style="text-decoration:none">' +
            '<img src="assets/img/doctor-avatar.png" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">' +
          '</a>' +
          '<a class="icon-btn" href="index.html" title="Back to the public website" style="text-decoration:none"><i class="bi bi-house"></i></a>' +
          '<button class="icon-btn" id="logoutBtn" title="Sign out to the home page"><i class="bi bi-box-arrow-right"></i></button>' +
        '</div>' +
      '</header>' +
      '<main class="app-content" id="appContent"></main>';

    document.body.appendChild(shell);
    document.body.appendChild(overlay);
    document.body.appendChild(sidebar);

    // remove the placeholder <main id="pageMain"> if the page has one
    var pm = document.getElementById('pageMain');
    if (pm && pm.parentNode) pm.parentNode.removeChild(pm);

    // mobile sidebar toggle
    var t = document.getElementById('sidebarToggle');
    function showToggle() { if (t) t.style.display = window.innerWidth <= 1100 ? 'grid' : 'none'; }
    showToggle();
    window.addEventListener('resize', showToggle);
    if (t) t.addEventListener('click', function (e) {
      e.stopPropagation();
      sidebar.classList.toggle('show');
      overlay.classList.toggle('show', sidebar.classList.contains('show'));
    });
    overlay.addEventListener('click', function () {
      sidebar.classList.remove('show'); overlay.classList.remove('show');
    });

    // sign out
    var lo = document.getElementById('logoutBtn');
    if (lo) lo.addEventListener('click', function () {
      Api.logout();
      window.location.href = 'index.html';
    });

    // global search: a page that can filter its own table (patients, appointments, billing) does so
    // live via window.onGlobalSearch; on any other page, Enter opens the patient list with the term.
    var gs = document.getElementById('globalSearch');
    if (gs) {
      gs.addEventListener('input', function () {
        if (typeof window.onGlobalSearch === 'function') window.onGlobalSearch(gs.value);
      });
      gs.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && gs.value.trim() && typeof window.onGlobalSearch !== 'function') {
          window.location.href = 'patients.html?q=' + encodeURIComponent(gs.value.trim());
        }
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { sidebar.classList.remove('show'); overlay.classList.remove('show'); }
    });

    // one-shot confirmation carried over from the previous page (e.g. after saving a record)
    if (typeof takeFlash === 'function' && typeof toast === 'function') {
      var f = takeFlash();
      if (f) setTimeout(function () { toast(f.message, f.kind === 'danger' ? 'danger' : undefined); }, 150);
    }

    built = true;
  }

  function render(html, activeKey) {
    var key = activeKey || currentKey();
    try {
      if (!built) buildChrome(key);
      var el = document.getElementById('appContent');
      if (!el) {
        // chrome gone for any reason — rebuild once, then mount
        built = false;
        buildChrome(key);
        el = document.getElementById('appContent');
      }
      el.innerHTML = html;
      return el;
    } catch (err) {
      document.body.insertAdjacentHTML('beforeend',
        '<div class="alert-soft err" style="margin:1.5rem">Page error: ' + (err && err.message ? err.message : err) + '</div>');
      return null;
    }
  }

  var api = { page: render, key: currentKey, nav: NAV };
  window.Shell = api;
  if (typeof globalThis !== 'undefined') globalThis.Shell = api;
})();

/* Also expose a bare global so page scripts can call Shell.* either way. */
var Shell = window.Shell;
