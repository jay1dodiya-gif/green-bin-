/* ============================================================
   SWACHHCITY — Admin Panel  script.js  v3 (FINAL)
   All issues fixed. All pages working. Auto-reconnect included.
   ============================================================ */
'use strict';

/* ============================================================
   CONFIG
   ============================================================ */
const SERVER_URL = (window.location.protocol.startsWith('http') && (!window.location.port || window.location.port === '5000'))
  ? window.location.origin
  : 'http://localhost:5000';
const API = `${SERVER_URL}/api`;

/* ============================================================
   AUTH
   ============================================================ */
const Auth = {
  token    : ()       => localStorage.getItem('admin_token'),
  user     : ()       => JSON.parse(localStorage.getItem('admin_user') || 'null'),
  save     : (t, u)   => { localStorage.setItem('admin_token', t); localStorage.setItem('admin_user', JSON.stringify(u)); },
  clear    : ()       => { localStorage.removeItem('admin_token'); localStorage.removeItem('admin_user'); },
  isLoggedIn: ()      => !!localStorage.getItem('admin_token'),
};

/* ============================================================
   STATE
   ============================================================ */
const S = {
  page             : 'dashboard',
  reports          : [],
  vehicles         : [],
  hotspots         : [],
  routes           : [],
  users            : [],
  charts           : {},
  reportPage       : 1,
  reportFilters    : {},
  vehicleFormBound : false,
  currentReportId  : null,
  currentVehicleId : null,
  pollingTimer     : null,
};

/* ============================================================
   HELPERS
   ============================================================ */
const $ = id => document.getElementById(id);
function cap(s) { return s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : ''; }
function fmtDate(d) { return d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'; }
function fmtTime(d) { return d ? new Date(d).toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', hour12:true }) : '—'; }
function esc(s)  { return (s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'&quot;'); }
function set(id, val) { const el=$(id); if (el) el.textContent = val; }

/* ============================================================
   API FETCH  — auto-logout on 401
   ============================================================ */
async function apiFetch(endpoint, opts = {}) {
  const token = Auth.token();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {}),
  };
  if (opts.body instanceof FormData) delete headers['Content-Type'];

  let res, data;
  try {
    res  = await fetch(`${API}${endpoint}`, { ...opts, headers });
    data = await res.json();
  } catch {
    throw new Error('Cannot reach server. Is the backend running on port 5000?');
  }

  if (res.status === 401) {
    Auth.clear();
    toast('Session Expired', 'Please log in again.', 'warning');
    setTimeout(showLoginPage, 1500);
    throw new Error((data && data.message) || 'Session expired');
  }

  if (!res.ok) throw new Error((data && data.message) || `Error ${res.status}`);
  return data;
}

/* ============================================================
   TOAST
   ============================================================ */
function toast(title, msg, type = 'success', ms = 4000) {
  const icons = { success:'fa-circle-check', error:'fa-circle-xmark', warning:'fa-triangle-exclamation', info:'fa-circle-info' };
  const tc = $('toastContainer'); if (!tc) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <i class="fa-solid ${icons[type]||'fa-circle-info'} toast-icon"></i>
    <div class="toast-body"><div class="toast-title">${title}</div><div class="toast-msg">${msg}</div></div>
    <i class="fa-solid fa-xmark toast-close"></i>`;
  tc.appendChild(el);
  el.querySelector('.toast-close').addEventListener('click', () => rmToast(el));
  setTimeout(() => rmToast(el), ms);
}
function rmToast(el) {
  if (!el.parentNode) return;
  el.style.animation = 'slideOut .25s ease forwards';
  setTimeout(() => el.remove(), 250);
}

/* ============================================================
   BADGE
   ============================================================ */
function badge(s) {
  const L = { pending:'Pending', verified:'Verified', assigned:'Assigned', in_progress:'In Progress',
              vehicle_dispatched:'Dispatched', collected:'Collected', closed:'Closed', resolved:'Resolved', rejected:'Rejected',
              active:'Active', delayed:'Delayed', offline:'Offline', maintenance:'Maintenance', inactive:'Inactive',
              high:'High Risk', medium:'Medium Risk', low:'Low Risk', critical:'Critical',
              citizen:'Citizen', supervisor:'Supervisor', admin:'Admin' };
  return `<span class="badge badge-${s||'pending'}">${L[s] || cap(s)}</span>`;
}

/* ============================================================
   API STATUS
   ============================================================ */
async function checkAPI() {
  try {
    const d = await fetch(`${API}/health`).then(r => r.json());
    const ok = d.db === 'connected';
    const dot = $('apiDot'); if (dot) dot.className = ok ? 'status-dot online' : 'status-dot';
    set('apiStatusText', ok ? 'API Online · DB Connected' : `API · DB ${cap(d.db)}`);
  } catch {
    const dot = $('apiDot'); if (dot) dot.className = 'status-dot offline';
    set('apiStatusText', 'API Offline');
  }
}

/* ============================================================
   CLOCK
   ============================================================ */
function startClock() {
  const tick = () => set('headerTime', new Date().toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:true }));
  tick(); setInterval(tick, 1000);
}

/* ============================================================
   POLLING  — refresh every 30 s
   ============================================================ */
function startPolling() {
  stopPolling();
  S.pollingTimer = setInterval(() => {
    checkAPI();
    if (S.page === 'dashboard') loadDashboard(false);
    if (S.page === 'vehicles')  loadVehicles(false);
    if (S.page === 'reports')   loadReports(S.reportPage, false);
  }, 30000);
}
function stopPolling() { if (S.pollingTimer) { clearInterval(S.pollingTimer); S.pollingTimer = null; } }

/* ============================================================
   LOGIN / LOGOUT
   ============================================================ */
function showLoginPage() {
  stopPolling();
  $('loginPage').style.display = 'grid';
  $('adminApp').style.display  = 'none';
  $('loginEmail').value = ''; $('loginPassword').value = '';
  $('loginError').style.display = 'none';
}

function showAdminApp() {
  $('loginPage').style.display = 'none';
  $('adminApp').style.display  = 'flex';
  const u = Auth.user() || {};
  set('sidebarName',   u.name || 'Admin');
  set('sidebarRole',   cap(u.role || 'admin'));
  const av = $('sidebarAvatar'); if (av) av.textContent = (u.name || 'AD').slice(0,2).toUpperCase();
  // Hide "Add Vehicle" for supervisor
  if (u.role === 'supervisor') {
    document.querySelectorAll('.admin-only').forEach(el => { el.parentElement.style.display = 'none'; });
  }
  checkAPI(); startClock(); loadDashboard(); startPolling();
}

// Login form
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('loginEmail').value.trim();
  const pw    = $('loginPassword').value;
  const btn   = $('loginBtn');
  const spin  = $('loginSpinner');
  const errEl = $('loginError');

  btn.disabled = true; spin.style.display = 'inline'; set('loginBtnText', 'Logging in...');
  errEl.style.display = 'none';

  try {
    const d = await apiFetch('/auth/login', { method:'POST', body: JSON.stringify({ email, password: pw }) });
    if (!['admin','supervisor'].includes(d.user.role)) {
      throw new Error('Access denied. Citizens must use the main portal.');
    }
    Auth.save(d.token, d.user);
    toast('Welcome!', `Logged in as ${d.user.name} (${cap(d.user.role)})`, 'success');
    showAdminApp();
  } catch (ex) {
    errEl.textContent = ex.message; errEl.style.display = 'block';
  } finally {
    btn.disabled = false; spin.style.display = 'none'; set('loginBtnText', 'Login to Admin Panel');
  }
});

// Password eye
$('togglePwd').addEventListener('click', () => {
  const i = $('loginPassword');
  i.type = i.type === 'password' ? 'text' : 'password';
  $('togglePwd').className = `fa-solid ${i.type === 'password' ? 'fa-eye' : 'fa-eye-slash'}`;
  $('togglePwd').style.cssText = 'cursor:pointer;position:absolute;right:14px;left:auto;color:#94a3b8';
});

// Logout
$('logoutBtn').addEventListener('click', () => {
  Auth.clear(); destroyAllCharts();
  toast('Logged Out', 'See you soon!', 'info', 2000);
  setTimeout(showLoginPage, 600);
});

// Boot
if (Auth.isLoggedIn()) showAdminApp(); else showLoginPage();

/* ============================================================
   NAVIGATION
   ============================================================ */
document.querySelectorAll('.nav-link').forEach(l =>
  l.addEventListener('click', e => { e.preventDefault(); navigateTo(l.dataset.page); })
);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-page]');
  if (b && !b.classList.contains('nav-link') && !b.closest('#loginPage') && !b.closest('.modal')) {
    e.preventDefault(); navigateTo(b.dataset.page);
  }
});

const PAGE_TITLES = {
  dashboard   : ['Dashboard',         'Overview of all operations'],
  reports     : ['Citizen Reports',   'Manage and resolve citizen reports'],
  vehicles    : ['Live Vehicles',     'Track and manage collection vehicles'],
  hotspots    : ['Waste Hotspots',    'Monitor and manage waste hotspots'],
  routes      : ['Collection Routes', 'Manage waste collection routes'],
  analytics   : ['Analytics',         'Charts, stats and insights'],
  users       : ['Registered Citizens','View all registered citizens'],
  'add-vehicle':['Add Vehicle',       'Register a new collection vehicle'],
};

function navigateTo(pg) {
  if (!pg) return;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
  const pageEl = $(`page-${pg}`); if (pageEl) pageEl.classList.add('active');
  document.querySelectorAll(`.nav-link[data-page="${pg}"]`).forEach(l => l.classList.add('active'));
  S.page = pg;
  const [title, sub] = PAGE_TITLES[pg] || [pg, ''];
  set('pageTitle', title); set('headerSub', sub);

  if (pg === 'dashboard')    loadDashboard();
  if (pg === 'reports')      loadReports();
  if (pg === 'vehicles')     loadVehicles();
  if (pg === 'hotspots')     loadHotspots();
  if (pg === 'routes')       loadRoutes();
  if (pg === 'analytics')    loadAnalytics();
  if (pg === 'users')        loadUsers();
  if (pg === 'add-vehicle')  initAddVehicleForm();

  if (window.innerWidth <= 768) closeSidebar();
}

$('hamburger').addEventListener('click', () =>
  $('sidebar').classList.contains('open') ? closeSidebar() : openSidebar()
);
$('sidebarOverlay').addEventListener('click', closeSidebar);
$('refreshBtn').addEventListener('click', () => { checkAPI(); navigateTo(S.page); });

function openSidebar()  { $('sidebar').classList.add('open');    $('sidebarOverlay').classList.add('active'); }
function closeSidebar() { $('sidebar').classList.remove('open'); $('sidebarOverlay').classList.remove('active'); }

/* ============================================================
   DASHBOARD
   ============================================================ */
async function loadDashboard(spinner = true) {
  try {
    const [rStats, vStats, uData, hotData, recent] = await Promise.allSettled([
      apiFetch('/reports/stats'),
      apiFetch('/vehicles/stats'),
      apiFetch('/users?limit=1'),
      apiFetch('/hotspots'),
      apiFetch('/reports?limit=8'),
    ]);

    if (rStats.status === 'fulfilled') {
      const s = rStats.value.stats;
      set('totalReports',      s.total ?? '—');
      set('pendingReports',    `${s.pending ?? 0} pending`);
      set('resolvedReports',   s.resolved ?? '—');
      set('inProgressReports', `${s.inProgress ?? 0} in progress`);
      set('navPendingCount',   s.pending ?? 0);
      renderWeeklyChart(s.weekly || []);
      renderStatusChart({ pending: s.pending||0, inProgress: s.inProgress||0, resolved: s.resolved||0 });
    }
    if (vStats.status === 'fulfilled') {
      const s = vStats.value.stats;
      set('activeVehicles',  s.active  ?? '—');
      set('offlineVehicles', `${(s.offline||0)+(s.maintenance||0)} offline/maintenance`);
    }
    if (uData.status === 'fulfilled')   set('totalUsers',    uData.value.count   ?? '—');
    if (hotData.status === 'fulfilled') set('activeHotspots', hotData.value.count ?? '—');
    if (recent.status === 'fulfilled')  renderDashReports(recent.value.reports || []);

  } catch (err) { toast('Dashboard Error', err.message, 'error'); }
}

function renderDashReports(reports) {
  const tb = $('dashReportsBody'); if (!tb) return;
  if (!reports.length) {
    tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:20px;color:#94a3b8">No reports yet. Citizens need to submit reports.</td></tr>';
    return;
  }
  tb.innerHTML = reports.map(r => `
    <tr>
      <td><strong>${r.reportId || r._id?.slice(-6)}</strong></td>
      <td>${cap(r.wasteType)}</td>
      <td>${r.location?.address || r.location?.city || '—'}</td>
      <td>${r.reportedBy?.name || 'Citizen'}</td>
      <td>${fmtDate(r.createdAt)}</td>
      <td>${badge(r.status)}</td>
      <td><button class="btn-action btn-edit" onclick="openReportModal('${r._id}','${esc(r.reportId||r._id?.slice(-6))}','${esc(r.description||'')}','${r.status}')">Update</button></td>
    </tr>`).join('');
}

/* ============================================================
   REPORTS
   ============================================================ */
async function loadReports(page = 1, spinner = true) {
  S.reportPage = page;
  const { status, wasteType, city } = S.reportFilters;
  let q = `?page=${page}&limit=15`;
  if (status)    q += `&status=${status}`;
  if (wasteType) q += `&wasteType=${wasteType}`;
  if (city)      q += `&city=${encodeURIComponent(city)}`;

  try {
    const tb = $('reportsBody');
    if (spinner && tb) tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:#94a3b8"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</td></tr>';

    const d = await apiFetch(`/reports${q}`);
    S.reports = d.reports || [];
    set('reportsPageInfo', `${d.total || 0} reports found`);
    renderReportsTable(S.reports);
    renderPagination('reportsPagination', d.page, d.pages, loadReports);
  } catch (err) { toast('Reports', err.message, 'error'); }
}

function renderReportsTable(reports) {
  const tb = $('reportsBody'); if (!tb) return;
  if (!reports.length) {
    tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:#94a3b8">No reports match your filters.</td></tr>';
    return;
  }
  tb.innerHTML = reports.map(r => `
    <tr>
      <td><strong>${r.reportId || r._id?.slice(-6)}</strong></td>
      <td>${cap(r.wasteType)}</td>
      <td style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.description||'')}">${(r.description||'').slice(0,40)}${(r.description||'').length>40?'…':''}</td>
      <td>${r.location?.address || r.location?.city || '—'}</td>
      <td>${r.reportedBy?.name || 'Citizen'}</td>
      <td>${fmtDate(r.createdAt)}</td>
      <td>${badge(r.priority || 'medium')}</td>
      <td>${badge(r.status)}</td>
      <td>
        <button class="btn-action btn-edit" onclick="openReportModal('${r._id}','${esc(r.reportId||r._id?.slice(-6))}','${esc(r.description||'')}','${r.status}')">Update</button>
        ${!['collected','closed','resolved'].includes(r.status) ? `<button class="btn-action btn-resolve" onclick="quickResolve('${r._id}')">✓ Resolve</button>` : ''}
      </td>
    </tr>`).join('');
}

$('applyFilters')?.addEventListener('click', () => {
  S.reportFilters = { status: $('filterStatus').value, wasteType: $('filterType').value, city: $('filterCity').value.trim() };
  loadReports(1);
});
$('clearFilters')?.addEventListener('click', () => {
  S.reportFilters = {};
  ['filterStatus','filterType','filterCity'].forEach(id => { const el=$(id); if(el) el.value=''; });
  loadReports(1);
});

async function quickResolve(id) {
  try {
    await apiFetch(`/reports/${id}/status`, { method:'PATCH', body: JSON.stringify({ status:'closed', note:'Resolved by admin/supervisor', remarks:'Resolved by admin/supervisor' }) });
    toast('Resolved', 'Report marked as closed/resolved.', 'success');
    loadReports(S.reportPage, false);
    if (S.page === 'dashboard') loadDashboard(false);
  } catch (err) { toast('Error', err.message, 'error'); }
}

async function openReportModal(id, reportId, description, curStatus) {
  S.currentReportId = id;
  const ri = $('modalReportId');   if (ri)  ri.value   = reportId || id;
  const rd = $('modalReportDesc'); if (rd)  rd.value   = description;
  const rs = $('modalStatus');     if (rs)  rs.value   = curStatus === 'resolved' ? 'closed' : curStatus;
  const rr = $('modalRemarks');    if (rr)  rr.value   = '';
  const vsel = $('modalAssignVehicle');
  if (vsel) {
    vsel.innerHTML = '<option value="">— Select Vehicle —</option>';
    try {
      if (!S.vehicles.length) {
        const vd = await apiFetch('/vehicles');
        S.vehicles = vd.vehicles || [];
      }
      S.vehicles.forEach(v => {
        const opt = document.createElement('option');
        opt.value = v._id;
        opt.textContent = `${v.vehicleId} (${v.routeName || v.city || v.status})`;
        vsel.appendChild(opt);
      });
      const rpt = S.reports.find(x => x._id === id);
      if (rpt?.assignedVehicle?._id) vsel.value = rpt.assignedVehicle._id;
    } catch { /* ignore */ }
  }
  $('reportModal').style.display = 'grid';
}

$('saveReportStatus')?.addEventListener('click', async () => {
  if (!S.currentReportId) return;
  try {
    const payload = {
      status: $('modalStatus').value,
      note: $('modalRemarks').value,
      remarks: $('modalRemarks').value,
    };
    const veh = $('modalAssignVehicle')?.value;
    if (veh) payload.assignedVehicle = veh;
    await apiFetch(`/reports/${S.currentReportId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    closeModal('reportModal');
    toast('Updated', 'Report status updated successfully.', 'success');
    loadReports(S.reportPage, false);
    if (S.page === 'dashboard') loadDashboard(false);
  } catch (err) { toast('Error', err.message, 'error'); }
});

/* ============================================================
   VEHICLES
   ============================================================ */
async function loadVehicles(spinner = true) {
  const st = $('filterVehicleStatus')?.value || '';
  try {
    const grid = $('vehiclesGrid');
    if (spinner && grid) grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;color:#94a3b8"><i class="fa-solid fa-spinner fa-spin" style="font-size:28px"></i><p style="margin-top:12px">Loading vehicles...</p></div>';

    const d = await apiFetch(`/vehicles${st ? `?status=${st}` : ''}`);
    S.vehicles = d.vehicles || [];
    set('vehicleCountText', `${S.vehicles.length} vehicle${S.vehicles.length !== 1 ? 's' : ''} found`);
    renderVehiclesGrid(S.vehicles);
  } catch (err) { toast('Vehicles', err.message, 'error'); }
}

function renderVehiclesGrid(vehicles) {
  const el = $('vehiclesGrid'); if (!el) return;
  if (!vehicles.length) {
    el.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;color:#94a3b8"><i class="fa-solid fa-truck" style="font-size:36px;opacity:.3"></i><p style="margin-top:14px">No vehicles found. Register one from the sidebar.</p></div>';
    return;
  }
  el.innerHTML = vehicles.map(v => `
    <div class="vehicle-card ${v.status}">
      <div class="vehicle-card-hdr">
        <div class="vehicle-card-id"><i class="fa-solid fa-truck"></i> ${v.vehicleId}</div>
        ${badge(v.status)}
      </div>
      <div class="vehicle-rows">
        <div class="vehicle-row"><span>Area</span><span>${v.liveLocation?.address || v.currentLocation?.address || v.city || '—'}</span></div>
        <div class="vehicle-row"><span>Route</span><span>${v.routeName || '—'}</span></div>
        <div class="vehicle-row"><span>Driver</span><span>${v.driverName || '—'}</span></div>
        <div class="vehicle-row"><span>Driver Phone</span><span>${v.driverPhone || '—'}</span></div>
        <div class="vehicle-row"><span>Last GPS Update</span><span>${(v.liveLocation?.lastUpdated || v.currentLocation?.lastUpdated) ? fmtTime(v.liveLocation?.lastUpdated || v.currentLocation?.lastUpdated) : '—'}</span></div>
      </div>
      <div class="vehicle-actions">
        <button class="btn-action btn-edit" onclick="openVehicleModal('${v._id}','${v.vehicleId}','${v.status}')">Update Status</button>
        <button class="btn-action btn-reject" onclick="deactivateVehicle('${v._id}','${v.vehicleId}')">Deactivate</button>
      </div>
    </div>`).join('');
}

$('applyVehicleFilter')?.addEventListener('click', loadVehicles);
$('clearVehicleFilter')?.addEventListener('click', () => {
  const el = $('filterVehicleStatus'); if(el) el.value = '';
  loadVehicles();
});

function openVehicleModal(id, vehicleId, curStatus) {
  S.currentVehicleId = id;
  const vi = $('modalVehicleId');     if (vi) vi.value = vehicleId;
  const vs = $('modalVehicleStatus'); if (vs) vs.value = curStatus;
  $('vehicleModal').style.display = 'grid';
}

$('saveVehicleStatus')?.addEventListener('click', async () => {
  if (!S.currentVehicleId) return;
  try {
    await apiFetch(`/vehicles/${S.currentVehicleId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: $('modalVehicleStatus').value }),
    });
    closeModal('vehicleModal');
    toast('Updated', 'Vehicle status updated.', 'success');
    loadVehicles(false);
  } catch (err) { toast('Error', err.message, 'error'); }
});

async function deactivateVehicle(id, vehicleId) {
  if (!confirm(`Deactivate vehicle ${vehicleId}? It will be removed from active list.`)) return;
  try {
    await apiFetch(`/vehicles/${id}`, { method: 'DELETE' });
    toast('Done', `${vehicleId} has been deactivated.`, 'success');
    loadVehicles(false);
  } catch (err) { toast('Error', err.message, 'error'); }
}

/* ============================================================
   ADD VEHICLE FORM  (bind once)
   ============================================================ */
function initAddVehicleForm() {
  if (S.vehicleFormBound) { loadVehicleStats(); return; }
  S.vehicleFormBound = true;

  const form = $('addVehicleForm'); if (!form) return;
  loadVehicleStats();

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('addVehicleBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Registering...'; }

    try {
      const body = {
        vehicleNumber : ($('vehicleNumber')?.value  || '').trim().toUpperCase(),
        vehicleType   : $('vehicleType')?.value      || 'compactor',
        driverName    : ($('driverName')?.value      || '').trim(),
        driverPhone   : ($('driverPhone')?.value     || '').trim(),
        city          : ($('vehicleCity')?.value     || '').trim(),
        state         : ($('vehicleState')?.value    || '').trim(),
        stateCode     : ($('vehicleStateCode')?.value|| '').trim().toUpperCase(),
        capacity      : parseInt($('vehicleCapacity')?.value || '5000'),
        status        : $('vehicleStatus')?.value    || 'active',
        routeName     : ($('vehicleRoute')?.value    || '').trim(),
      };
      if (!body.vehicleNumber) { toast('Missing', 'Vehicle plate number is required.', 'error'); return; }
      if (!body.city)          { toast('Missing', 'City is required.', 'error'); return; }

      await apiFetch('/vehicles', { method: 'POST', body: JSON.stringify(body) });
      toast('Registered!', `Vehicle ${body.vehicleNumber} added successfully.`, 'success');
      form.reset();
      loadVehicleStats();
    } catch (err) {
      toast('Error', err.message, 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Register Vehicle'; }
    }
  });
}

async function loadVehicleStats() {
  try {
    const d = await apiFetch('/vehicles/stats');
    const s = d.stats;
    set('miniTotalVehicles',   s.total   ?? '—');
    set('miniActiveVehicles',  s.active  ?? '—');
    set('miniOfflineVehicles', (s.offline||0) + (s.maintenance||0));
  } catch { /* silent */ }
}

/* ============================================================
   HOTSPOTS
   ============================================================ */
async function loadHotspots() {
  const risk = $('filterRisk')?.value || '';
  const content = $('hotspotsContent');
  if (content) content.innerHTML = '<div style="text-align:center;padding:40px;color:#94a3b8"><i class="fa-solid fa-spinner fa-spin" style="font-size:28px"></i><p style="margin-top:12px">Loading hotspots...</p></div>';

  try {
    const d = await apiFetch(`/hotspots${risk ? `?riskLevel=${risk}` : ''}`);
    S.hotspots = d.hotspots || [];
    renderHotspotsContent(S.hotspots);
  } catch (err) {
    if (content) content.innerHTML = `<div style="text-align:center;padding:32px;color:#ef4444">⚠️ ${err.message}</div>`;
  }
}

function renderHotspotsContent(hotspots) {
  const el = $('hotspotsContent'); if (!el) return;
  if (!hotspots.length) {
    el.innerHTML = '<div style="text-align:center;padding:40px;color:#94a3b8"><i class="fa-solid fa-fire" style="font-size:36px;opacity:.3"></i><p style="margin-top:14px">No active hotspots found.</p></div>';
    return;
  }
  el.innerHTML = `<div class="hotspots-grid">${hotspots.map(h => `
    <div class="hotspot-card ${h.riskLevel}-risk">
      <div class="hotspot-hdr">
        <div class="hotspot-area">📍 ${h.area}</div>
        ${badge(h.riskLevel)}
      </div>
      <div style="font-size:11.5px;color:#64748b;margin:4px 0 8px">${h.zone||''} · ${h.city||''}</div>
      <div class="hotspot-rows">
        <div class="hotspot-row"><span>Est. Waste</span><span>${h.estimatedWaste||'—'}</span></div>
        <div class="hotspot-row"><span>Weekly Increase</span><span style="color:#ef4444;font-weight:700">${h.weeklyIncrease||'—'}</span></div>
        <div class="hotspot-row"><span>Report Count</span><span>${h.reportCount||0}</span></div>
        <div class="hotspot-row"><span>Created</span><span>${fmtDate(h.createdAt)}</span></div>
      </div>
      <div class="hotspot-action"><strong>Suggested Action:</strong> ${h.suggestedAction||'—'}</div>
      <div class="hotspot-actions">
        <button class="btn-action btn-resolve" onclick="resolveHotspot('${h._id}')"><i class="fa-solid fa-check"></i> Resolve</button>
      </div>
    </div>`).join('')}</div>`;
}

$('applyHotspotFilter')?.addEventListener('click', loadHotspots);
$('clearHotspotFilter')?.addEventListener('click', () => {
  const el = $('filterRisk'); if(el) el.value = '';
  loadHotspots();
});

$('btnAddHotspot')?.addEventListener('click', () => {
  $('hotspotModal').style.display = 'grid';
});

$('saveHotspot')?.addEventListener('click', async () => {
  const area = $('hsArea')?.value.trim();
  const risk = $('hsRisk')?.value;
  if (!area) { toast('Missing', 'Area name is required.', 'error'); return; }
  try {
    await apiFetch('/hotspots', {
      method: 'POST',
      body: JSON.stringify({
        area, riskLevel: risk,
        city     : $('hsCity')?.value.trim()     || '',
        zone     : $('hsZone')?.value.trim()     || '',
        estimatedWaste  : $('hsWaste')?.value.trim()    || '',
        weeklyIncrease  : $('hsIncrease')?.value.trim() || '',
        suggestedAction : $('hsAction')?.value.trim()   || '',
        location: {
          type       : 'Point',
          coordinates: [ parseFloat($('hsLng')?.value) || 0, parseFloat($('hsLat')?.value) || 0 ],
        },
      }),
    });
    closeModal('hotspotModal');
    toast('Hotspot Added', `${area} added as ${risk} risk hotspot.`, 'success');
    loadHotspots();
    if (S.page === 'dashboard') loadDashboard(false);
    // Clear form
    ['hsArea','hsCity','hsZone','hsWaste','hsIncrease','hsAction','hsLat','hsLng'].forEach(id => { const e=$(id); if(e) e.value=''; });
  } catch (err) { toast('Error', err.message, 'error'); }
});

async function resolveHotspot(id) {
  if (!confirm('Mark this hotspot as resolved?')) return;
  try {
    await apiFetch(`/hotspots/${id}/resolve`, { method: 'PATCH' });
    toast('Resolved', 'Hotspot has been resolved.', 'success');
    loadHotspots();
    if (S.page === 'dashboard') loadDashboard(false);
  } catch (err) { toast('Error', err.message, 'error'); }
}

/* ============================================================
   ROUTES
   ============================================================ */
async function loadRoutes() {
  const content = $('routesContent');
  if (content) content.innerHTML = '<div style="text-align:center;padding:40px;color:#94a3b8"><i class="fa-solid fa-spinner fa-spin" style="font-size:28px"></i><p style="margin-top:12px">Loading routes...</p></div>';

  const st = $('filterRouteStatus')?.value || '';
  try {
    const d = await apiFetch(`/routes${st ? `?status=${st}` : ''}`);
    S.routes = d.routes || [];
    renderRoutesContent(S.routes);
  } catch (err) {
    if (content) content.innerHTML = `<div style="text-align:center;padding:32px;color:#ef4444">⚠️ ${err.message}</div>`;
  }
}

function renderRoutesContent(routes) {
  const el = $('routesContent'); if (!el) return;
  if (!routes.length) {
    el.innerHTML = '<div style="text-align:center;padding:40px;color:#94a3b8"><i class="fa-solid fa-route" style="font-size:36px;opacity:.3"></i><p style="margin-top:14px">No routes found.</p></div>';
    return;
  }
  el.innerHTML = `<div class="routes-grid">${routes.map(r => `
    <div class="route-card">
      <div class="route-hdr">
        <div class="route-name"><i class="fa-solid fa-route"></i>${r.routeLabel || r.name}</div>
        ${badge(r.status)}
      </div>
      <div class="route-points">${(r.collectionPoints||[]).map(p=>`<span class="route-point">📌 ${p.area}</span>`).join('')}</div>
      <div class="route-rows">
        <div class="route-row"><span>Distance</span><span>${r.totalDistance||'—'}</span></div>
        <div class="route-row"><span>Duration</span><span>${r.estimatedTime||'—'}</span></div>
        <div class="route-row"><span>Vehicles Assigned</span><span>${r.vehiclesAssigned||1}</span></div>
        <div class="route-row"><span>City</span><span>${r.city||'—'}</span></div>
      </div>
      <div class="route-actions">
        <button class="btn-action btn-edit" onclick="optimizeRoute('${r._id}')"><i class="fa-solid fa-wand-magic-sparkles"></i> Optimize</button>
        ${r.status !== 'completed' ? `<button class="btn-action btn-resolve" onclick="setRouteStatus('${r._id}','completed')">Mark Complete</button>` : ''}
        ${r.status === 'completed' ? `<button class="btn-action btn-edit" onclick="setRouteStatus('${r._id}','active')">Reactivate</button>` : ''}
      </div>
    </div>`).join('')}</div>`;
}

$('applyRouteFilter')?.addEventListener('click', loadRoutes);
$('clearRouteFilter')?.addEventListener('click', () => { const el=$('filterRouteStatus'); if(el) el.value=''; loadRoutes(); });

async function optimizeRoute(id) {
  try {
    const d = await apiFetch(`/routes/${id}/optimize`, { method: 'PATCH' });
    toast('Optimized', d.message || 'Route optimization queued.', 'success');
    loadRoutes();
  } catch (err) { toast('Error', err.message, 'error'); }
}

async function setRouteStatus(id, status) {
  try {
    await apiFetch(`/routes/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    toast('Updated', `Route status set to ${status}.`, 'success');
    loadRoutes();
  } catch (err) { toast('Error', err.message, 'error'); }
}

/* ============================================================
   CITIZENS / USERS
   ============================================================ */
async function loadUsers() {
  const tb = $('usersBody');
  if (tb) tb.innerHTML = '<tr><td colspan="11" style="text-align:center;padding:28px;color:#94a3b8"><i class="fa-solid fa-spinner fa-spin"></i> Loading citizens...</td></tr>';

  try {
    const role   = $('userRoleFilter')?.value  || 'all';
    const search = $('searchUsers')?.value.trim() || '';
    const sort   = $('userSort')?.value || 'newest';
    let q = `?limit=200&sort=${sort}`;
    if (role && role !== 'all') q += `&role=${role}`;
    if (search) q += `&search=${encodeURIComponent(search)}`;

    const d = await apiFetch(`/users${q}`);
    S.users = d.users || [];
    set('userCountText', `Showing ${S.users.length} of ${d.count || S.users.length} citizens`);
    renderUsersTable(S.users);
  } catch (err) {
    const tb2 = $('usersBody');
    if (tb2) tb2.innerHTML = `<tr><td colspan="11" style="text-align:center;padding:24px;color:#ef4444">⚠️ ${err.message}</td></tr>`;
  }
}

function renderUsersTable(users) {
  const tb = $('usersBody'); if (!tb) return;
  if (!users.length) {
    tb.innerHTML = '<tr><td colspan="11" style="text-align:center;padding:28px;color:#94a3b8">No citizens match your search.</td></tr>';
    return;
  }
  tb.innerHTML = users.map((u, i) => `
    <tr style="cursor:pointer" onclick="showCitizenDetails('${u._id}')">
      <td>${i + 1}</td>
      <td><code style="font-size:10px;color:#94a3b8">${u._id?.slice(-6)}</code></td>
      <td><strong>${u.name}</strong></td>
      <td>${u.email}</td>
      <td>${u.phone || '—'}</td>
      <td>${u.city  || '—'}</td>
      <td>${u.ward  || '—'}</td>
      <td>${badge(u.role)}</td>
      <td><strong>${u.totalReports || 0}</strong></td>
      <td><strong style="color:#22c55e">${u.civicPoints || 0}</strong></td>
      <td>${fmtDate(u.createdAt)}</td>
    </tr>`).join('');
}

function showCitizenDetails(userId) {
  const u = S.users.find(x => x._id === userId);
  if (!u) return;
  const content = $('citizenModalContent'); if (!content) return;
  content.innerHTML = `
    <div style="padding:24px;display:flex;align-items:center;gap:16px;border-bottom:1px solid #f1f5f9;background:#f8fafc">
      <div style="width:64px;height:64px;border-radius:50%;background:linear-gradient(135deg,#16a34a,#0d9488);display:grid;place-items:center;font-size:20px;font-weight:800;color:#fff;flex-shrink:0">${(u.name||'?').slice(0,2).toUpperCase()}</div>
      <div>
        <div style="font-size:18px;font-weight:700">${u.name}</div>
        <div style="font-size:13px;color:#64748b;margin-top:2px">${u.email}</div>
        <div style="margin-top:8px">${badge(u.role)}</div>
      </div>
    </div>
    <div style="padding:20px;display:grid;grid-template-columns:1fr 1fr;gap:12px">
      <div class="detail-row"><span>Phone</span><strong>${u.phone||'—'}</strong></div>
      <div class="detail-row"><span>City</span><strong>${u.city||'—'}</strong></div>
      <div class="detail-row"><span>Ward / Area</span><strong>${u.ward||'—'}</strong></div>
      <div class="detail-row"><span>State</span><strong>${u.state||'—'}</strong></div>
      <div class="detail-row"><span>Total Reports</span><strong style="color:#3b82f6">${u.totalReports||0}</strong></div>
      <div class="detail-row"><span>Civic Points</span><strong style="color:#22c55e">⭐ ${u.civicPoints||0}</strong></div>
      <div class="detail-row"><span>Account Status</span><strong style="color:${u.isActive?'#22c55e':'#ef4444'}">${u.isActive?'Active':'Deactivated'}</strong></div>
      <div class="detail-row"><span>Joined</span><strong>${fmtDate(u.createdAt)}</strong></div>
    </div>`;
  $('citizenModal').style.display = 'grid';
}

// User filter bindings
['searchUsers','userRoleFilter','userSort'].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener('input', loadUsers);
});
$('resetUserFilters')?.addEventListener('click', () => {
  const si = $('searchUsers');     if (si) si.value = '';
  const ri = $('userRoleFilter');  if (ri) ri.value = 'all';
  const so = $('userSort');        if (so) so.value = 'newest';
  loadUsers();
});

$('exportUsersCsv')?.addEventListener('click', () => {
  if (!S.users.length) { toast('No data', 'No users to export.', 'warning'); return; }
  const h = ['#','Name','Email','Phone','City','Ward','Role','Reports','Points','Joined'];
  const rows = S.users.map((u,i) => [i+1,u.name,u.email,u.phone||'',u.city||'',u.ward||'',u.role,u.totalReports||0,u.civicPoints||0,fmtDate(u.createdAt)]);
  const csv  = [h,...rows].map(r => r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const a = Object.assign(document.createElement('a'), { href:URL.createObjectURL(new Blob([csv],{type:'text/csv'})), download:'citizens.csv' });
  a.click();
  toast('Exported', `${S.users.length} citizens exported as CSV.`, 'success');
});

/* ============================================================
   ANALYTICS
   ============================================================ */
async function loadAnalytics() {
  const el = $('analyticsContent'); if (!el) return;
  el.innerHTML = `
    <div class="charts-row" style="margin-bottom:20px">
      <div class="card chart-card"><div class="card-hdr"><h3><i class="fa-solid fa-chart-pie"></i> Waste Type Distribution</h3></div><canvas id="wasteTypeChart" height="280"></canvas></div>
      <div class="card chart-card"><div class="card-hdr"><h3><i class="fa-solid fa-chart-bar"></i> Monthly Trend</h3></div><canvas id="monthlyChart" height="280"></canvas></div>
    </div>
    <div class="card" style="margin-bottom:20px"><div class="card-hdr"><h3><i class="fa-solid fa-truck"></i> Vehicle Status</h3></div><canvas id="vehicleChart" height="180"></canvas></div>
    <div class="card"><div class="card-hdr"><h3><i class="fa-solid fa-table-list"></i> Summary Stats</h3></div><div id="analyticsSummary" style="padding:8px"></div></div>`;

  try {
    const [rData, vStats, hData] = await Promise.allSettled([
      apiFetch('/reports?limit=500'),
      apiFetch('/vehicles/stats'),
      apiFetch('/hotspots'),
    ]);

    if (rData.status === 'fulfilled') {
      const all = rData.value.reports || [];
      const typeCounts = {};
      all.forEach(r => { typeCounts[r.wasteType] = (typeCounts[r.wasteType] || 0) + 1; });
      renderWasteTypeChart(typeCounts);
      renderMonthlyChart(all);
      const sm = $('analyticsSummary');
      if (sm) sm.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px">
          <div class="mini-stat-box"><div class="ms-num">${rData.value.total||0}</div><div class="ms-lbl">Total Reports</div></div>
          <div class="mini-stat-box"><div class="ms-num" style="color:#ef4444">${all.filter(r=>r.wasteType==='hazardous').length}</div><div class="ms-lbl">Hazardous Reports</div></div>
          <div class="mini-stat-box"><div class="ms-num" style="color:#22c55e">${all.filter(r=>['collected','closed','resolved'].includes(r.status)).length}</div><div class="ms-lbl">Resolved Reports</div></div>
          <div class="mini-stat-box"><div class="ms-num" style="color:#f97316">${all.filter(r=>r.status==='pending').length}</div><div class="ms-lbl">Pending Reports</div></div>
        </div>`;
    }
    if (vStats.status === 'fulfilled') renderVehicleChart(vStats.value.stats);
  } catch (err) { toast('Analytics', err.message, 'error'); }
}

/* ============================================================
   CHARTS
   ============================================================ */
function destroyChart(key) { if (S.charts[key]) { try { S.charts[key].destroy(); } catch{} S.charts[key] = null; } }
function destroyAllCharts() { Object.keys(S.charts).forEach(destroyChart); }

function renderWeeklyChart(data) {
  destroyChart('weekly');
  const ctx = $('weeklyChart')?.getContext('2d'); if (!ctx) return;
  const labels = Array.from({length:7}, (_,i)=>{ const d=new Date(); d.setDate(d.getDate()-6+i); return d.toLocaleDateString('en-IN',{weekday:'short'}); });
  S.charts.weekly = new Chart(ctx, {
    type:'line',
    data:{ labels, datasets:[{ label:'Reports', data: data.length===7?data:Array(7).fill(0), borderColor:'#22c55e', backgroundColor:'rgba(34,197,94,.1)', borderWidth:2, tension:.4, fill:true, pointBackgroundColor:'#22c55e', pointRadius:5 }] },
    options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{display:false} }, scales:{ x:{grid:{display:false},ticks:{font:{family:'Inter',size:11}}}, y:{beginAtZero:true,ticks:{stepSize:1,font:{family:'Inter',size:11}}} } },
  });
}

function renderStatusChart(counts) {
  destroyChart('status');
  const ctx = $('statusChart')?.getContext('2d'); if (!ctx) return;
  S.charts.status = new Chart(ctx, {
    type:'doughnut',
    data:{ labels:['Pending','In Progress','Resolved'], datasets:[{ data:[counts.pending||0,counts.inProgress||0,counts.resolved||0], backgroundColor:['#fde68a','#bfdbfe','#bbf7d0'], borderColor:['#f59e0b','#3b82f6','#22c55e'], borderWidth:2, hoverOffset:6 }] },
    options:{ responsive:true, maintainAspectRatio:false, cutout:'60%', plugins:{ legend:{position:'bottom',labels:{font:{family:'Inter',size:11},boxWidth:10,padding:10}} } },
  });
}

function renderWasteTypeChart(typeCounts) {
  destroyChart('wasteType');
  const ctx = $('wasteTypeChart')?.getContext('2d'); if (!ctx) return;
  const labels = Object.keys(typeCounts).map(cap);
  const vals   = Object.values(typeCounts);
  const colors = ['rgba(34,197,94,.8)','rgba(59,130,246,.8)','rgba(249,115,22,.8)','rgba(14,165,233,.8)','rgba(168,85,247,.8)','rgba(239,68,68,.8)'];
  S.charts.wasteType = new Chart(ctx, {
    type:'doughnut',
    data:{ labels, datasets:[{ data:vals, backgroundColor:colors, borderWidth:2, borderColor:'#fff', hoverOffset:6 }] },
    options:{ responsive:true, maintainAspectRatio:false, cutout:'55%', plugins:{ legend:{position:'bottom',labels:{font:{family:'Inter',size:11},boxWidth:10,padding:8}} } },
  });
}

function renderMonthlyChart(reports) {
  destroyChart('monthly');
  const ctx = $('monthlyChart')?.getContext('2d'); if (!ctx) return;
  const months = {};
  for (let i=5;i>=0;i--) {
    const d = new Date(new Date().getFullYear(), new Date().getMonth()-i, 1);
    months[d.toLocaleDateString('en-IN',{month:'short',year:'2-digit'})] = 0;
  }
  reports.forEach(r => {
    const k = new Date(r.createdAt).toLocaleDateString('en-IN',{month:'short',year:'2-digit'});
    if (months[k] !== undefined) months[k]++;
  });
  S.charts.monthly = new Chart(ctx, {
    type:'bar',
    data:{ labels:Object.keys(months), datasets:[{ label:'Reports', data:Object.values(months), backgroundColor:'rgba(59,130,246,.78)', borderRadius:6, borderSkipped:false }] },
    options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{display:false} }, scales:{ x:{grid:{display:false},ticks:{font:{family:'Inter',size:11}}}, y:{beginAtZero:true,ticks:{stepSize:1,font:{family:'Inter',size:11}}} } },
  });
}

function renderVehicleChart(stats) {
  destroyChart('vehicle');
  const ctx = $('vehicleChart')?.getContext('2d'); if (!ctx || !stats) return;
  S.charts.vehicle = new Chart(ctx, {
    type:'bar',
    data:{ labels:['Active','Delayed','Offline','Maintenance'], datasets:[{ label:'Vehicles', data:[stats.active||0,stats.delayed||0,stats.offline||0,stats.maintenance||0], backgroundColor:['rgba(34,197,94,.82)','rgba(249,115,22,.82)','rgba(239,68,68,.82)','rgba(139,92,246,.82)'], borderRadius:7, borderSkipped:false }] },
    options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{display:false} }, scales:{ x:{grid:{display:false},ticks:{font:{family:'Inter',size:12}}}, y:{beginAtZero:true,ticks:{stepSize:1,font:{family:'Inter',size:12}}} } },
  });
}

/* ============================================================
   PAGINATION
   ============================================================ */
function renderPagination(containerId, currentPage, totalPages, loadFn) {
  const el = $(containerId); if (!el) return;
  if (!totalPages || totalPages <= 1) { el.innerHTML = ''; return; }
  const pages = [];
  pages.push(`<button class="page-btn" ${currentPage===1?'disabled':''} data-p="${currentPage-1}">‹</button>`);
  for (let i = 1; i <= totalPages; i++) {
    pages.push(`<button class="page-btn ${i===currentPage?'active':''}" data-p="${i}">${i}</button>`);
  }
  pages.push(`<button class="page-btn" ${currentPage===totalPages?'disabled':''} data-p="${currentPage+1}">›</button>`);
  el.innerHTML = pages.join('');
  el.querySelectorAll('.page-btn:not([disabled])').forEach(btn => {
    btn.addEventListener('click', () => loadFn(parseInt(btn.dataset.p)));
  });
}

/* ============================================================
   MODAL
   ============================================================ */
function closeModal(id) { const el = $(id); if (el) el.style.display = 'none'; }

document.querySelectorAll('.modal-overlay').forEach(ov =>
  ov.addEventListener('click', e => { if (e.target === ov) ov.style.display = 'none'; })
);
