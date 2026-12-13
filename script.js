/* ============================================================
   SWACHHCITY — CITIZEN PORTAL  script.js  v3
   Full backend integration, GPS, Socket.io, no hardcoded data
   ============================================================ */
'use strict';

const SERVER_URL = (window.location.protocol.startsWith('http') && (!window.location.port || window.location.port === '5000'))
  ? window.location.origin
  : 'http://localhost:5000';
const API    = `${SERVER_URL}/api`;
const SOCKET = SERVER_URL;

/* ── Auth ── */
const Auth = {
  token     : () => localStorage.getItem('swc_token'),
  user      : () => JSON.parse(localStorage.getItem('swc_user') || 'null'),
  save      : (t, u) => { localStorage.setItem('swc_token', t); localStorage.setItem('swc_user', JSON.stringify(u)); },
  clear     : () => { localStorage.removeItem('swc_token'); localStorage.removeItem('swc_user'); },
  isLoggedIn: () => !!localStorage.getItem('swc_token'),
  update    : u => localStorage.setItem('swc_user', JSON.stringify(u)),
};

/* ── Redirect to login if not logged in ── */
if (!Auth.isLoggedIn()) { window.location.href = 'auth/login.html'; }

/* ── State ── */
const state = {
  page       : 'dashboard',
  loc        : null,   // { lat, lng, city, state, ward, address, display }
  locStatus  : 'detecting',
  myReports  : [],
  vehicles   : [],
  hotspots   : [],
  notifications: [],
  charts     : {},
  feedbackReportId: null,
  feedbackRating  : 0,
  currentRisk: 'all',
  socket     : null,
  backendOk  : false,
  selectedFile: null,
};

/* ── DOM helpers ── */
const $  = id  => document.getElementById(id);
const qs = sel => document.querySelector(sel);
const qsa= sel => document.querySelectorAll(sel);
const cap = s  => s ? String(s).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '';
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—';
const fmtTime = d => d ? new Date(d).toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', hour12:true }) : '—';
const fmtAgo  = d => {
  if (!d) return '—';
  const secs = Math.floor((Date.now() - new Date(d)) / 1000);
  if (secs < 60)  return 'Just now';
  if (secs < 3600) return `${Math.floor(secs/60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs/3600)}h ago`;
  return fmtDate(d);
};

/* ── API fetch ── */
async function api(endpoint, opts = {}) {
  const token = Auth.token();
  const headers = { 'Content-Type':'application/json', ...(token ? { Authorization:`Bearer ${token}` } : {}), ...(opts.headers||{}) };
  if (opts.body instanceof FormData) delete headers['Content-Type'];
  try {
    const res  = await fetch(`${API}${endpoint}`, { ...opts, headers });
    const data = await res.json();
    if (res.status === 401) { Auth.clear(); window.location.href = 'auth/login.html'; return; }
    if (!res.ok) throw new Error(data.message || `Error ${res.status}`);
    return data;
  } catch(err) {
    if (err.message.includes('fetch')) throw new Error('Cannot connect to server. Is the backend running?');
    throw err;
  }
}

/* ── Toast ── */
function toast(title, msg, type = 'success', ms = 4500) {
  const icons = { success:'fa-circle-check', error:'fa-circle-xmark', warning:'fa-triangle-exclamation', info:'fa-circle-info' };
  const wrap = $('toastWrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i class="fa-solid ${icons[type]||'fa-circle-info'} toast-icon"></i>
    <div class="toast-body"><div class="toast-title">${escHtml(title)}</div><div class="toast-msg">${escHtml(msg)}</div></div>
    <i class="fa-solid fa-xmark toast-close"></i>`;
  wrap.appendChild(el);
  el.querySelector('.toast-close').addEventListener('click', () => rmToast(el));
  setTimeout(() => rmToast(el), ms);
}
function rmToast(el) {
  if (!el.parentNode) return;
  el.style.animation='slideOutT .25s ease forwards';
  setTimeout(()=>el.remove(),250);
}

/* ── Badge helpers ── */
function badge(s) {
  const L = { pending:'Pending', verified:'Verified', assigned:'Assigned', in_progress:'In Progress',
              vehicle_dispatched:'Vehicle Dispatched', collected:'Collected', closed:'Closed ✅', rejected:'Rejected',
              low:'Low', medium:'Medium', high:'High', critical:'Critical 🚨',
              active:'🟢 Active', delayed:'🟡 Delayed', offline:'🔴 Offline', maintenance:'🔧 Maintenance' };
  return `<span class="badge badge-${(s||'').replace(' ','_')}">${L[s]||cap(s)}</span>`;
}

/* ── API health check ── */
async function checkAPI() {
  try {
    const d = await fetch(`${API}/health`).then(r=>r.json());
    state.backendOk = d.db === 'connected' || d.status === 'ok';
    const dot = $('apiDot'); if(dot) dot.className = state.backendOk ? 'api-dot online' : 'api-dot';
    const txt = $('apiText'); if(txt) txt.textContent = state.backendOk ? 'API Online' : `API ${cap(d.db||'offline')}`;
  } catch {
    state.backendOk = false;
    const dot=$('apiDot'); if(dot) dot.className='api-dot offline';
    const txt=$('apiText'); if(txt) txt.textContent='API Offline';
  }
}

/* ── GPS + Nominatim location ── */
async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`,{headers:{'Accept-Language':'en'}});
    const d = await r.json();
    const a = d.address || {};
    return {
      lat, lng,
      city    : a.city || a.town || a.village || a.county || '',
      state   : a.state || '',
      ward    : a.suburb || a.neighbourhood || a.quarter || '',
      address : d.display_name?.split(',').slice(0,3).join(',').trim() || '',
      display : `${a.suburb||a.neighbourhood||a.city||a.town||''}${a.city?', '+a.city:''}${a.state?', '+a.state:''}`.replace(/^,\s*/,'') || d.display_name?.split(',').slice(0,2).join(',').trim() || `${lat.toFixed(4)},${lng.toFixed(4)}`,
    };
  } catch {
    return { lat, lng, city:'', state:'', ward:'', address:`${lat.toFixed(4)},${lng.toFixed(4)}`, display:`${lat.toFixed(4)}, ${lng.toFixed(4)}` };
  }
}

async function detectLocation() {
  setLocationDisplay('Detecting...');
  const banner = $('locDeniedBanner');
  if (banner) banner.style.display = 'none';
  state.locStatus = 'detecting';
  if (!navigator.geolocation) { onLocError({code:0}); return; }
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const loc = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      state.loc = loc; state.locStatus = 'granted';
      setLocationDisplay(loc.display);
      toast('Location detected', `📍 ${loc.display}`, 'success', 3000);
      onLocationReady();
    },
    err => onLocError(err),
    { enableHighAccuracy:true, timeout:14000, maximumAge:0 }
  );
}

function onLocError(err) {
  const msgs = {0:'Geolocation not supported.',1:'Location permission denied.',2:'Location unavailable.',3:'Location timed out.'};
  state.locStatus = 'denied';
  const u = Auth.user();
  if (u && u.city) {
    const fallbackDisplay = [u.ward, u.city, u.state].filter(Boolean).join(', ');
    state.loc = { lat: u.homeLocation?.lat || 23.2156, lng: u.homeLocation?.lng || 72.6369, city: u.city, state: u.state || '', ward: u.ward || '', address: fallbackDisplay, display: fallbackDisplay };
    setLocationDisplay(fallbackDisplay);
    onLocationReady();
  } else {
    setLocationDisplay('Location not set');
    if ($('heroLocation')) $('heroLocation').textContent = msgs[err.code]||'Could not detect location.';
  }
  const b = $('locDeniedBanner');
  if(b) { b.style.display='flex'; $('locDeniedMsg').textContent = msgs[err.code]||'Location not detected.'; }
}

function setLocationDisplay(text) {
  const places = [$('headerLocation'), $('heroLocation')];
  places.forEach(el => { if(el) el.textContent = text; });
}

async function applyManualLocation(cityName) {
  if (!cityName.trim()) return;
  try {
    const res  = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cityName)}&format=json&limit=1&addressdetails=1`,{headers:{'Accept-Language':'en'}});
    const data = await res.json();
    if (data && data.length) {
      const loc = await reverseGeocode(parseFloat(data[0].lat), parseFloat(data[0].lon));
      loc.display = cityName.trim();
      state.loc = loc; state.locStatus = 'manual';
    } else {
      state.loc = { lat:23.2156, lng:72.6369, city:cityName.trim(), state:'', ward:'', address:cityName.trim(), display:cityName.trim() };
      state.locStatus = 'manual';
    }
    setLocationDisplay(state.loc.display);
    if ($('locDeniedBanner')) $('locDeniedBanner').style.display = 'none';
    closeManualLocModal();
    toast('Location set', `📍 ${state.loc.display}`, 'info', 3000);
    onLocationReady();
  } catch {
    state.loc = { lat:23.2156, lng:72.6369, city:cityName.trim(), state:'', ward:'', address:cityName.trim(), display:cityName.trim() };
    state.locStatus = 'manual';
    setLocationDisplay(state.loc.display);
    closeManualLocModal();
    onLocationReady();
  }
}

function onLocationReady() {
  if ($('page-dashboard')?.classList.contains('active')) loadDashboard();
  if ($('page-tracking')?.classList.contains('active')) loadVehicles();
  if ($('page-hotspots')?.classList.contains('active')) loadHotspots();
  if (state.loc && state.loc.display) {
    const ld = $('locDisplay');
    if (ld) { $('locDisplayText').textContent = state.loc.display; ld.style.display='flex'; }
    ['reportLat','reportLng','reportAddress','reportCity','reportState','reportWard'].forEach(id=>{
      const el=$(id); if(!el) return;
      if(id==='reportLat') el.value=state.loc.lat??'';
      else if(id==='reportLng') el.value=state.loc.lng??'';
      else if(id==='reportAddress') el.value=state.loc.address||'';
      else if(id==='reportCity') el.value=state.loc.city||'';
      else if(id==='reportState') el.value=state.loc.state||'';
      else if(id==='reportWard') el.value=state.loc.ward||'';
    });
  }
}

function closeManualLocModal() { if ($('manualLocModal')) $('manualLocModal').style.display='none'; }

/* ── User UI Sync ── */
function renderUserChrome(user) {
  if (!user) return;
  const initials = (user.name || 'C').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
  const avaHtml = user.avatar ? `<img src="${SERVER_URL}${user.avatar}" class="avatar-img" alt="avatar"/>` : initials;

  if ($('sidebarAva'))    $('sidebarAva').innerHTML = avaHtml;
  if ($('headerAva'))     $('headerAva').innerHTML = avaHtml;
  if ($('profileAva'))    $('profileAva').innerHTML = avaHtml;
  if ($('sidebarName'))   $('sidebarName').textContent = user.name || 'Citizen';
  if ($('sidebarPoints')) $('sidebarPoints').textContent = `${user.civicPoints || 0} pts`;
  if ($('myCivicPoints')) $('myCivicPoints').textContent = user.civicPoints || 0;

  const h = new Date().getHours();
  const greet = h < 12 ? 'Good Morning 👋' : h < 17 ? 'Good Afternoon ☀️' : 'Good Evening 🌙';
  if ($('heroGreeting')) $('heroGreeting').textContent = greet;
  if ($('heroName')) $('heroName').textContent = `Welcome back, ${user.name || 'Citizen'}!`;
}

async function refreshMe() {
  try {
    const d = await api('/auth/me');
    if (d && d.user) {
      Auth.update(d.user);
      renderUserChrome(d.user);
      return d.user;
    }
  } catch { /* silent */ }
  return Auth.user();
}

/* ── Navigation ── */
function navigateTo(page) {
  if (!page) return;
  qsa('.page').forEach(p => p.classList.remove('active'));
  qsa('.nav-link').forEach(l => l.classList.remove('active'));

  const target = $(`page-${page}`);
  if (target) target.classList.add('active');
  const navKey = page === 'complaint-detail' ? 'complaints' : page;
  qsa(`.nav-link[data-page="${navKey}"]`).forEach(l => l.classList.add('active'));

  state.page = page;
  if (window.innerWidth <= 768) closeSidebar();

  if (page === 'dashboard')     loadDashboard();
  if (page === 'report')        initReportStep(1);
  if (page === 'complaints')    loadComplaints();
  if (page === 'tracking')      loadVehicles();
  if (page === 'hotspots')      loadHotspots();
  if (page === 'notifications') loadNotifications();
  if (page === 'rewards')       loadRewards();
  if (page === 'profile')       loadProfile();
}

function openSidebar()  { $('sidebar')?.classList.add('open'); $('sidebarOverlay')?.classList.add('active'); }
function closeSidebar() { $('sidebar')?.classList.remove('open'); $('sidebarOverlay')?.classList.remove('active'); }

/* ── Dashboard ── */
async function loadDashboard() {
  try {
    const cityQ = state.loc?.city ? `?city=${encodeURIComponent(state.loc.city)}` : '';
    const [myRes, vRes, rStatsRes, vStatsRes, meUser] = await Promise.allSettled([
      api('/reports/my'),
      api('/vehicles'),
      api(`/reports/stats${cityQ}`),
      api('/vehicles/stats'),
      refreshMe(),
    ]);

    if (myRes.status === 'fulfilled' && myRes.value) {
      state.myReports = myRes.value.reports || [];
      const resolved = state.myReports.filter(r => ['collected','closed'].includes(r.status)).length;
      const pending  = state.myReports.filter(r => !['collected','closed','rejected'].includes(r.status)).length;

      if ($('myTotalReports')) $('myTotalReports').textContent = state.myReports.length;
      if ($('myResolved'))     $('myResolved').textContent = resolved;
      if ($('myPending'))      $('myPending').textContent = pending;

      const pb = $('pendingBadge');
      if (pb) {
        pb.textContent = pending;
        pb.style.display = pending > 0 ? 'inline-block' : 'none';
      }
      renderRecentReports(state.myReports.slice(0, 5));
    }

    if (vRes.status === 'fulfilled' && vRes.value) {
      state.vehicles = vRes.value.vehicles || [];
      renderNearbyVehicles(state.vehicles.slice(0, 4));
    }

    if (rStatsRes.status === 'fulfilled' && rStatsRes.value?.stats) {
      const s = rStatsRes.value.stats;
      if ($('cityTotal'))    $('cityTotal').textContent = s.total ?? 0;
      if ($('cityResolved')) $('cityResolved').textContent = s.resolved ?? 0;
      if ($('cityPending'))  $('cityPending').textContent = (s.pending || 0) + (s.inProgress || 0);
    }

    if (vStatsRes.status === 'fulfilled' && vStatsRes.value?.stats) {
      if ($('cityVehicles')) $('cityVehicles').textContent = vStatsRes.value.stats.active ?? 0;
    }

    if (meUser.status === 'fulfilled' && meUser.value) {
      if ($('myCivicPoints')) $('myCivicPoints').textContent = meUser.value.civicPoints || 0;
    }
  } catch (err) {
    toast('Dashboard', err.message, 'error');
  }
}

function renderRecentReports(list) {
  const el = $('recentReports');
  if (!el) return;
  if (!list.length) {
    el.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clipboard-list"></i><p>No reports yet. <a href="#" data-page="report" style="color:var(--green-d);font-weight:600">Report waste now!</a></p></div>`;
    return;
  }
  el.innerHTML = list.map(r => `
    <div class="recent-item" onclick="openComplaintDetail('${r._id}')">
      <div style="min-width:0">
        <div style="font-size:13px;font-weight:700">${escHtml(r.reportId || r._id.slice(-6))} · ${cap(r.wasteType)}</div>
        <div style="font-size:12px;color:var(--text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(r.location?.address || r.location?.city || 'Location recorded')} · ${fmtAgo(r.createdAt)}</div>
      </div>
      ${badge(r.status)}
    </div>`).join('');
}

function renderNearbyVehicles(list) {
  const el = $('nearbyVehicles');
  if (!el) return;
  if (!list.length) {
    el.innerHTML = '<div class="empty-state"><i class="fa-solid fa-truck"></i><p>No active vehicles nearby right now.</p></div>';
    return;
  }
  el.innerHTML = list.map(v => `
    <div class="recent-item" onclick="navigateTo('tracking')">
      <div>
        <div style="font-size:13px;font-weight:700"><i class="fa-solid fa-truck" style="color:var(--blue);margin-right:6px"></i>${escHtml(v.vehicleId)}</div>
        <div style="font-size:12px;color:var(--text3)">${escHtml(v.liveLocation?.address || v.routeName || v.city || 'On route')}</div>
      </div>
      ${badge(v.status)}
    </div>`).join('');
}

/* ── Multi-Step Waste Report Form ── */
function setReportStep(step) {
  qsa('.form-step').forEach(s => s.classList.remove('active'));
  $(`rStep${step}`)?.classList.add('active');
  qsa('.step-tab').forEach(t => {
    const n = parseInt(t.dataset.step);
    t.classList.remove('active', 'done');
    if (n === step) t.classList.add('active');
    else if (n < step) t.classList.add('done');
  });
  if (step === 2) onLocationReady();
  if (step === 3) updateReportSummary();
}

function initReportStep(step) {
  setReportStep(step);
}

function updateReportSummary() {
  const wt = $('selectedWasteType')?.value || '—';
  const pri = qs('input[name="priority"]:checked')?.value || 'medium';
  const locText = $('locDisplayText')?.textContent || $('manualAddress')?.value.trim() || state.loc?.display || '—';
  if ($('sumType'))     $('sumType').textContent = cap(wt);
  if ($('sumLocation')) $('sumLocation').textContent = locText;
  if ($('sumPriority')) $('sumPriority').textContent = $('isEmergency')?.checked ? 'Critical 🚨 (Emergency)' : cap(pri);
}

function bindReportForm() {
  qsa('.wt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      qsa('.wt-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      $('selectedWasteType').value = btn.dataset.type;
    });
  });

  $('reportDesc')?.addEventListener('input', e => {
    if ($('descCount')) $('descCount').textContent = e.target.value.length;
  });

  $('rStep1Next')?.addEventListener('click', () => {
    if (!$('selectedWasteType').value) { toast('Missing Waste Type', 'Please select a waste type.', 'warning'); return; }
    if (!$('reportDesc').value.trim()) { toast('Missing Description', 'Please describe the waste issue.', 'warning'); return; }
    setReportStep(2);
  });

  $('rStep2Back')?.addEventListener('click', () => setReportStep(1));
  $('rStep3Back')?.addEventListener('click', () => setReportStep(2));

  $('useGPSBtn')?.addEventListener('click', () => {
    if ($('manualLocForm')) $('manualLocForm').style.display = 'none';
    detectLocation();
  });

  $('manualLocFormBtn')?.addEventListener('click', () => {
    const f = $('manualLocForm');
    if (f) f.style.display = f.style.display === 'none' ? 'block' : 'none';
  });

  $('rStep2Next')?.addEventListener('click', async () => {
    const manualAddr = $('manualAddress')?.value.trim();
    if (manualAddr && (!$('reportLat').value || $('manualLocForm').style.display !== 'none')) {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(manualAddr)}&format=json&limit=1&addressdetails=1`, { headers:{ 'Accept-Language':'en' } });
        const data = await res.json();
        if (data && data.length) {
          const loc = await reverseGeocode(parseFloat(data[0].lat), parseFloat(data[0].lon));
          $('reportLat').value = loc.lat;
          $('reportLng').value = loc.lng;
          $('reportAddress').value = manualAddr;
          $('reportCity').value = loc.city || state.loc?.city || '';
          $('reportState').value = loc.state || state.loc?.state || '';
          $('reportWard').value = loc.ward || state.loc?.ward || '';
        } else {
          $('reportLat').value = state.loc?.lat || 23.2156;
          $('reportLng').value = state.loc?.lng || 72.6369;
          $('reportAddress').value = manualAddr;
        }
      } catch {
        $('reportLat').value = state.loc?.lat || 23.2156;
        $('reportLng').value = state.loc?.lng || 72.6369;
        $('reportAddress').value = manualAddr;
      }
      if ($('locDisplay')) {
        $('locDisplayText').textContent = manualAddr;
        $('locDisplay').style.display = 'flex';
      }
    }

    if (!$('reportLat').value || !$('reportLng').value) {
      if (state.loc?.lat && state.loc?.lng) {
        onLocationReady();
      } else {
        toast('Location Required', 'Click "Use My GPS Location" or enter an address manually.', 'warning');
        return;
      }
    }
    setReportStep(3);
  });

  // Photo upload
  const area = $('uploadArea');
  const fileInp = $('reportPhoto');
  if (area && fileInp) {
    area.addEventListener('click', e => {
      if (e.target.closest('#removePhoto')) return;
      fileInp.click();
    });
    area.addEventListener('dragover', e => { e.preventDefault(); area.style.borderColor = 'var(--green)'; });
    area.addEventListener('dragleave', () => { area.style.borderColor = ''; });
    area.addEventListener('drop', e => {
      e.preventDefault();
      area.style.borderColor = '';
      if (e.dataTransfer.files?.length) handlePhotoFile(e.dataTransfer.files[0]);
    });
    fileInp.addEventListener('change', () => {
      if (fileInp.files?.length) handlePhotoFile(fileInp.files[0]);
    });
  }

  $('removePhoto')?.addEventListener('click', e => {
    e.stopPropagation();
    clearPhotoPreview();
  });

  $('reportForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('submitReportBtn');
    const txt = $('submitText');
    const spn = $('submitSpinner');
    btn.disabled = true; txt.style.display = 'none'; spn.style.display = 'inline-block';

    try {
      const fd = new FormData();
      fd.append('wasteType', $('selectedWasteType').value);
      fd.append('description', $('reportDesc').value.trim());
      fd.append('priority', qs('input[name="priority"]:checked')?.value || 'medium');
      fd.append('isEmergency', $('isEmergency').checked ? 'true' : 'false');
      fd.append('lat', $('reportLat').value || state.loc?.lat || '23.2156');
      fd.append('lng', $('reportLng').value || state.loc?.lng || '72.6369');
      fd.append('address', $('reportAddress').value || $('manualAddress').value.trim() || state.loc?.address || '');
      fd.append('city', $('reportCity').value || state.loc?.city || '');
      fd.append('state', $('reportState').value || state.loc?.state || '');
      fd.append('ward', $('reportWard').value || state.loc?.ward || '');
      if (state.selectedFile) fd.append('image', state.selectedFile);

      const d = await api('/reports', { method:'POST', body: fd });
      toast('Report Submitted! 🎉', `Complaint ${d.report?.reportId || ''} created (+10 civic points).`, 'success');

      // Reset form
      $('reportForm').reset();
      qsa('.wt-btn').forEach(b => b.classList.remove('selected'));
      $('selectedWasteType').value = '';
      if ($('descCount')) $('descCount').textContent = '0';
      clearPhotoPreview();
      initReportStep(1);
      await refreshMe();
      navigateTo('complaints');
    } catch (err) {
      toast('Submission Failed', err.message, 'error');
    } finally {
      btn.disabled = false; txt.style.display = 'inline-flex'; spn.style.display = 'none';
    }
  });
}

function handlePhotoFile(file) {
  if (!file.type.startsWith('image/')) { toast('Invalid File', 'Please upload an image file.', 'error'); return; }
  if (file.size > 10 * 1024 * 1024) { toast('Too Large', 'Image must be under 10MB.', 'error'); return; }
  state.selectedFile = file;
  const reader = new FileReader();
  reader.onload = ev => {
    if ($('photoPreview')) { $('photoPreview').src = ev.target.result; $('photoPreview').style.display = 'block'; }
    if ($('uploadPlaceholder')) $('uploadPlaceholder').style.display = 'none';
    if ($('removePhoto')) $('removePhoto').style.display = 'grid';
  };
  reader.readAsDataURL(file);
}

function clearPhotoPreview() {
  state.selectedFile = null;
  if ($('reportPhoto')) $('reportPhoto').value = '';
  if ($('photoPreview')) { $('photoPreview').src = ''; $('photoPreview').style.display = 'none'; }
  if ($('uploadPlaceholder')) $('uploadPlaceholder').style.display = 'block';
  if ($('removePhoto')) $('removePhoto').style.display = 'none';
}

/* ── Complaints List & Detail ── */
async function loadComplaints() {
  const el = $('complaintsList');
  if (el) el.innerHTML = '<div class="loading-center"><i class="fa-solid fa-spinner fa-spin"></i> Loading complaints...</div>';
  try {
    const d = await api('/reports/my');
    state.myReports = d.reports || [];
    renderComplaints();
  } catch (err) {
    if (el) el.innerHTML = `<div class="empty-state"><i class="fa-solid fa-circle-exclamation"></i><p>${escHtml(err.message)}</p></div>`;
  }
}

function renderComplaints() {
  const el = $('complaintsList');
  if (!el) return;
  const filter = $('complaintFilter')?.value || '';
  const list = filter ? state.myReports.filter(r => r.status === filter) : state.myReports;
  if (!list.length) {
    el.innerHTML = `<div class="card empty-state"><i class="fa-solid fa-clipboard-list"></i><p>No complaints found${filter ? ` with status "${cap(filter)}"` : ''}. <a href="#" data-page="report" style="color:var(--green-d);font-weight:600">Submit a report</a></p></div>`;
    return;
  }
  el.innerHTML = list.map(r => `
    <div class="complaint-item ${escHtml(r.status)}" onclick="openComplaintDetail('${r._id}')">
      <div class="ci-header">
        <span class="ci-id">${escHtml(r.reportId || r._id.slice(-6))} · ${cap(r.wasteType)}</span>
        <div style="display:flex;gap:6px;align-items:center">${badge(r.priority || 'medium')}${badge(r.status)}</div>
      </div>
      <p style="font-size:13.5px;color:var(--text2)">${escHtml(r.description)}</p>
      <div class="ci-meta">
        <span><i class="fa-solid fa-location-dot"></i> ${escHtml(r.location?.address || r.location?.city || 'GPS Recorded')}</span>
        <span><i class="fa-solid fa-calendar"></i> ${fmtDate(r.createdAt)}</span>
        ${r.assignedVehicle ? `<span><i class="fa-solid fa-truck"></i> ${escHtml(r.assignedVehicle.vehicleId)}</span>` : ''}
      </div>
      ${['collected','closed'].includes(r.status) && !r.feedback?.rating ? `
        <div class="ci-actions" onclick="event.stopPropagation()">
          <button class="btn-primary sm" onclick="openFeedbackModal('${r._id}','${escHtml(r.reportId || r._id.slice(-6))}')"><i class="fa-solid fa-star"></i> Rate Service (+5 pts)</button>
        </div>` : ''}
    </div>`).join('');
}

async function openComplaintDetail(id) {
  navigateTo('complaint-detail');
  const el = $('complaintDetail');
  if (el) el.innerHTML = '<div class="loading-center"><i class="fa-solid fa-spinner fa-spin"></i> Loading complaint details...</div>';
  try {
    const d = await api(`/reports/${id}`);
    const r = d.report;
    const beforeImg = r.images?.find(i => i.type === 'before')?.url || r.collectionProof?.beforePhoto;
    const afterImg  = r.collectionProof?.afterPhoto || r.images?.find(i => i.type === 'after')?.url;
    const tl = r.timeline || [];

    el.innerHTML = `
      <div class="card">
        <div class="ci-header" style="flex-wrap:wrap;gap:10px">
          <div>
            <h3 style="font-size:18px;font-weight:800">${escHtml(r.reportId || r._id)}</h3>
            <p style="font-size:13px;color:var(--text3)">Submitted on ${fmtDate(r.createdAt)} at ${fmtTime(r.createdAt)}</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            ${badge(r.priority || 'medium')}
            ${badge(r.status)}
          </div>
        </div>

        <p style="font-size:14.5px;color:var(--text);margin-top:8px;line-height:1.5">${escHtml(r.description)}</p>

        <div class="detail-meta-grid">
          <div class="detail-meta-box"><span>Waste Type</span><strong>${cap(r.wasteType)}</strong></div>
          <div class="detail-meta-box"><span>Location</span><strong>${escHtml(r.location?.address || r.location?.city || '—')}</strong></div>
          <div class="detail-meta-box"><span>Assigned Vehicle</span><strong>${escHtml(r.assignedVehicle?.vehicleId || 'Not assigned yet')}</strong></div>
          <div class="detail-meta-box"><span>Driver</span><strong>${escHtml(r.assignedDriver?.name || r.assignedVehicle?.driverName || '—')}</strong></div>
        </div>

        ${(beforeImg || afterImg) ? `
          <h4 style="font-size:14px;font-weight:700;margin-top:18px">Photos</h4>
          <div class="before-after">
            ${beforeImg ? `<div class="ba-card"><div class="ba-label">Before (Reported)</div><img class="ba-img" src="${SERVER_URL}${beforeImg}" alt="Before"/></div>` : ''}
            ${afterImg  ? `<div class="ba-card"><div class="ba-label">After (Collected)</div><img class="ba-img" src="${SERVER_URL}${afterImg}" alt="After"/></div>` : ''}
          </div>` : ''}

        ${r.collectionProof?.wasteKg ? `
          <div class="loc-display" style="margin-top:14px">
            <i class="fa-solid fa-scale-balanced"></i>
            <span>Collected <strong>${r.collectionProof.wasteKg} kg</strong>${r.collectionProof.driverNote ? ` — "${escHtml(r.collectionProof.driverNote)}"` : ''}</span>
          </div>` : ''}

        <h4 style="font-size:14px;font-weight:700;margin-top:22px">Status Timeline</h4>
        <div class="timeline">
          ${tl.map((t, idx) => `
            <div class="tl-item">
              <div class="tl-dot ${idx === tl.length - 1 ? 'active' : 'done'}"><i class="fa-solid ${idx === tl.length - 1 ? 'fa-clock' : 'fa-check'}"></i></div>
              <div class="tl-content">
                <p>${cap(t.status)}</p>
                <small>${fmtDate(t.changedAt)} ${fmtTime(t.changedAt)}${t.note ? ` · ${escHtml(t.note)}` : ''}</small>
              </div>
            </div>`).join('')}
        </div>

        <div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap">
          ${['collected','closed'].includes(r.status) && !r.feedback?.rating ? `
            <button class="btn-primary" onclick="openFeedbackModal('${r._id}','${escHtml(r.reportId || r._id.slice(-6))}')"><i class="fa-solid fa-star"></i> Rate Service (+5 pts)</button>` : ''}
          ${r.feedback?.rating ? `
            <div class="loc-display"><i class="fa-solid fa-star" style="color:#f59e0b"></i> <span>You rated this service <strong>${r.feedback.rating}/5</strong>${r.feedback.comment ? ` — "${escHtml(r.feedback.comment)}"` : ''}</span></div>` : ''}
        </div>
      </div>`;
  } catch (err) {
    if (el) el.innerHTML = `<div class="card empty-state"><p>${escHtml(err.message)}</p></div>`;
  }
}

/* ── Feedback Modal ── */
function openFeedbackModal(reportId, refCode) {
  state.feedbackReportId = reportId;
  state.feedbackRating = 0;
  if ($('feedbackReportRef')) $('feedbackReportRef').textContent = `Complaint Reference: ${refCode}`;
  if ($('feedbackComment')) $('feedbackComment').value = '';
  qsa('#starsRow .star-icon').forEach(s => { s.classList.remove('active', 'fa-solid'); s.classList.add('fa-regular'); });
  qsa('input[name="recommend"]').forEach(r => { r.checked = false; });
  if ($('feedbackModal')) $('feedbackModal').style.display = 'grid';
}

function bindFeedbackModal() {
  qsa('#starsRow .star-icon').forEach(star => {
    star.classList.add('fa-regular');
    star.addEventListener('click', () => {
      const val = parseInt(star.dataset.v);
      state.feedbackRating = val;
      qsa('#starsRow .star-icon').forEach(s => {
        const sv = parseInt(s.dataset.v);
        s.classList.toggle('active', sv <= val);
        s.classList.toggle('fa-solid', sv <= val);
        s.classList.toggle('fa-regular', sv > val);
      });
    });
  });

  const closeFb = () => { if ($('feedbackModal')) $('feedbackModal').style.display = 'none'; };
  $('closeFeedbackModal')?.addEventListener('click', closeFb);
  $('closeFeedbackModal2')?.addEventListener('click', closeFb);

  $('submitFeedbackBtn')?.addEventListener('click', async () => {
    if (!state.feedbackReportId || !state.feedbackRating) {
      toast('Rating Required', 'Please select 1 to 5 stars.', 'warning');
      return;
    }
    const rec = qs('input[name="recommend"]:checked')?.value;
    try {
      await api(`/reports/${state.feedbackReportId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({
          rating: state.feedbackRating,
          comment: $('feedbackComment')?.value.trim() || '',
          wouldRecommend: rec === undefined ? undefined : rec === 'true',
        }),
      });
      closeFb();
      toast('Thank You! ⭐', 'Feedback submitted (+5 civic points).', 'success');
      await refreshMe();
      if (state.page === 'complaint-detail') openComplaintDetail(state.feedbackReportId);
      else loadComplaints();
    } catch (err) {
      toast('Feedback Error', err.message, 'error');
    }
  });
}

/* ── Live Vehicle Tracking ── */
async function loadVehicles() {
  const grid = $('vehiclesGrid');
  if (grid) grid.innerHTML = '<div class="loading-center"><i class="fa-solid fa-spinner fa-spin"></i> Loading vehicles...</div>';
  try {
    const d = await api('/vehicles');
    state.vehicles = d.vehicles || [];
    renderVehiclesTracking();
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="empty-state"><p>${escHtml(err.message)}</p></div>`;
  }
}

function renderVehiclesTracking() {
  const grid = $('vehiclesGrid');
  const pins = $('mapPins');
  const statusText = $('mapStatusText');
  const list = state.vehicles || [];

  if (statusText) {
    const activeCount = list.filter(v => v.status === 'active').length;
    statusText.textContent = `${activeCount} active vehicle${activeCount !== 1 ? 's' : ''} online${state.loc?.city ? ` near ${state.loc.city}` : ''}`;
  }

  if (pins) {
    pins.innerHTML = list.map((v, i) => {
      const left = 15 + ((i * 23) % 72);
      const top  = 22 + ((i * 29) % 58);
      return `<div class="map-pin ${escHtml(v.status)}" style="left:${left}%;top:${top}%" title="${escHtml(v.vehicleId)}"><i class="fa-solid fa-truck"></i></div>`;
    }).join('');
  }

  if (!grid) return;
  if (!list.length) {
    grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-truck"></i><p>No vehicles registered yet.</p></div>';
    return;
  }

  grid.innerHTML = list.map(v => `
    <div class="vehicle-card ${escHtml(v.status)}" id="vcard-${v._id}">
      <div class="vc-hdr">
        <div class="vc-id"><i class="fa-solid fa-truck"></i> ${escHtml(v.vehicleId)}</div>
        ${badge(v.status)}
      </div>
      <div class="vc-rows">
        <div class="vc-row"><span>Type</span><span>${cap(v.type)}</span></div>
        <div class="vc-row"><span>Route</span><span>${escHtml(v.routeName || v.assignedRoute?.routeLabel || '—')}</span></div>
        <div class="vc-row"><span>Location</span><span class="v-loc-txt">${escHtml(v.liveLocation?.address || v.city || '—')}</span></div>
        <div class="vc-row"><span>Speed</span><span class="v-spd-txt">${v.liveLocation?.speed || 0} km/h</span></div>
        <div class="vc-row"><span>Driver</span><span>${escHtml(v.driverName || v.assignedDriver?.name || '—')}</span></div>
        <div class="vc-row"><span>Last Update</span><span class="v-upd-txt">${fmtAgo(v.liveLocation?.lastUpdated)}</span></div>
      </div>
    </div>`).join('');
}

/* ── Waste Hotspots ── */
async function loadHotspots() {
  const grid = $('hotspotsGrid');
  if (grid) grid.innerHTML = '<div class="loading-center"><i class="fa-solid fa-spinner fa-spin"></i> Loading hotspots...</div>';
  try {
    const q = state.currentRisk && state.currentRisk !== 'all' ? `?riskLevel=${state.currentRisk}` : '';
    const d = await api(`/hotspots${q}`);
    state.hotspots = d.hotspots || [];
    if (!state.hotspots.length) {
      grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-fire"></i><p>No active waste hotspots in this filter.</p></div>';
      return;
    }
    grid.innerHTML = state.hotspots.map(h => `
      <div class="hotspot-card ${escHtml(h.riskLevel)}">
        <div class="hc-top">
          <div>
            <div class="hc-area">📍 ${escHtml(h.area)}</div>
            <div style="font-size:12px;color:var(--text3);margin-top:2px">${escHtml([h.zone || h.ward, h.city].filter(Boolean).join(' · ') || 'City Area')}</div>
          </div>
          ${badge(h.riskLevel)}
        </div>
        <div class="hc-rows">
          <div class="hc-row"><span>Est. Waste</span><strong>${escHtml(h.estimatedWaste || '—')}</strong></div>
          <div class="hc-row"><span>Weekly Trend</span><strong style="color:var(--red)">${escHtml(h.weeklyIncrease || '—')}</strong></div>
          <div class="hc-row"><span>Citizen Reports</span><strong>${h.reportCount || 0}</strong></div>
        </div>
        <div class="hc-action"><strong>Action:</strong> ${escHtml(h.suggestedAction || 'Monitor regularly')}</div>
      </div>`).join('');
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="empty-state"><p>${escHtml(err.message)}</p></div>`;
  }
}

/* ── Notifications ── */
async function loadNotifications() {
  const el = $('notificationsList');
  if (el) el.innerHTML = '<div class="loading-center"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</div>';
  try {
    const d = await api('/notifications');
    state.notifications = d.notifications || [];
    updateNotifBadges(d.unreadCount || 0);
    if (!el) return;
    if (!state.notifications.length) {
      el.innerHTML = '<div class="card empty-state"><i class="fa-solid fa-bell-slash"></i><p>No notifications yet.</p></div>';
      return;
    }
    el.innerHTML = state.notifications.map(n => `
      <div class="notif-item ${n.isRead ? '' : 'unread'}" onclick="markNotifRead('${n._id}')">
        <div class="notif-icon ${n.type?.includes('rejected') ? 'ni-error' : n.type?.includes('collected') || n.type?.includes('closed') ? 'ni-success' : 'ni-info'}">
          <i class="fa-solid fa-${escHtml(n.icon || 'bell')}"></i>
        </div>
        <div class="notif-content">
          <div class="notif-title">${escHtml(n.title)}</div>
          <div class="notif-msg">${escHtml(n.message)}</div>
          <div class="notif-time">${fmtAgo(n.createdAt)}</div>
        </div>
        ${n.isRead ? '' : '<div class="notif-unread-dot"></div>'}
      </div>`).join('');
  } catch (err) {
    if (el) el.innerHTML = `<div class="empty-state"><p>${escHtml(err.message)}</p></div>`;
  }
}

async function syncUnreadNotifs() {
  try {
    const d = await api('/notifications?unreadOnly=true&limit=1');
    if (d) updateNotifBadges(d.unreadCount || 0);
  } catch { /* silent */ }
}

function updateNotifBadges(count) {
  const side = $('notifBadgeSide');
  const dot = $('notifDot');
  if (side) { side.textContent = count; side.style.display = count > 0 ? 'inline-block' : 'none'; }
  if (dot)  dot.style.display = count > 0 ? 'block' : 'none';
}

async function markNotifRead(id) {
  try {
    await api(`/notifications/${id}/read`, { method:'PATCH' });
    loadNotifications();
  } catch { /* silent */ }
}

/* ── Rewards & Leaderboard ── */
async function loadRewards() {
  const user = await refreshMe();
  const pts = user?.civicPoints || 0;
  const levels = [
    { min:0,   max:50,  name:'Eco Starter 🌱',       desc:'Submit your first waste reports to climb the ranks!' },
    { min:50,  max:150, name:'Green Guardian 🌿',    desc:'Great job keeping your neighbourhood clean!' },
    { min:150, max:300, name:'Clean City Hero 🌳',   desc:'Your active reports make a real difference.' },
    { min:300, max:9999,name:'Swachh Ambassador 🏆', desc:'Top civic contributor in your city!' },
  ];
  const lvl = levels.find(l => pts < l.max) || levels[levels.length - 1];
  const pct = lvl.max === 9999 ? 100 : Math.min(100, Math.round(((pts - lvl.min) / (lvl.max - lvl.min)) * 100));

  if ($('myPointsBig')) $('myPointsBig').textContent = pts;
  if ($('rewardLevel')) $('rewardLevel').textContent = lvl.name;
  if ($('rewardDesc'))  $('rewardDesc').textContent = lvl.desc;
  if ($('pointsFill'))  $('pointsFill').style.width = `${pct}%`;
  if ($('pointsNext'))  $('pointsNext').textContent = lvl.max === 9999 ? 'Max level reached!' : `${lvl.max - pts} pts to next level`;

  const lb = $('leaderboardList');
  if (!lb) return;
  try {
    const d = await api('/analytics/leaderboard');
    const list = d.leaderboard || [];
    if (!list.length) {
      lb.innerHTML = '<div class="empty-state"><i class="fa-solid fa-ranking-star"></i><p>Leaderboard will populate as citizens submit reports.</p></div>';
      return;
    }
    lb.innerHTML = list.map((c, idx) => {
      const rankClass = idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : '';
      const isMe = user && c.name === user.name && c.civicPoints === user.civicPoints;
      return `
        <div class="leaderboard-item ${isMe ? 'lb-me' : ''}">
          <div class="lb-rank ${rankClass}">${c.rank}</div>
          <div style="flex:1">
            <strong style="font-size:13.5px">${escHtml(c.name)} ${isMe ? '(You)' : ''}</strong>
            <div style="font-size:11.5px;color:var(--text3)">${escHtml([c.ward, c.city].filter(Boolean).join(', ') || 'Citizen')} · ${c.totalReports || 0} reports</div>
          </div>
          <strong style="color:var(--green-d);font-size:14px">${c.civicPoints || 0} pts</strong>
        </div>`;
    }).join('');
  } catch (err) {
    lb.innerHTML = `<div class="empty-state"><p>${escHtml(err.message)}</p></div>`;
  }
}

/* ── Profile ── */
async function loadProfile() {
  const u = await refreshMe();
  if (!u) return;
  if ($('profileName'))   $('profileName').textContent = u.name || 'Citizen';
  if ($('profileRole'))   $('profileRole').textContent = cap(u.role || 'citizen');
  if ($('pTotalReports')) $('pTotalReports').textContent = u.totalReports ?? state.myReports.length ?? 0;
  if ($('pResolved'))     $('pResolved').textContent = u.resolvedReports ?? 0;
  if ($('pPoints'))       $('pPoints').textContent = u.civicPoints ?? 0;

  if ($('pfName'))  $('pfName').value  = u.name  || '';
  if ($('pfEmail')) $('pfEmail').value = u.email || '';
  if ($('pfPhone')) $('pfPhone').value = u.phone || '';
  if ($('pfCity'))  $('pfCity').value  = u.city  || '';
  if ($('pfState')) $('pfState').value = u.state || '';
  if ($('pfWard'))  $('pfWard').value  = u.ward  || '';
}

function bindProfileForms() {
  $('avatarUploadBtn')?.addEventListener('click', () => $('avatarInput')?.click());
  $('avatarInput')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('avatar', file);
    try {
      const d = await api('/auth/update-profile', { method:'PUT', body: fd });
      Auth.update(d.user);
      renderUserChrome(d.user);
      toast('Avatar Updated', 'Your profile picture has been saved.', 'success');
    } catch (err) {
      toast('Upload Error', err.message, 'error');
    }
  });

  $('profileForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('profileError'), okEl = $('profileSuccess');
    if (errEl) errEl.style.display = 'none';
    if (okEl)  okEl.style.display  = 'none';

    try {
      const d = await api('/auth/update-profile', {
        method: 'PUT',
        body: JSON.stringify({
          name:  $('pfName').value.trim(),
          phone: $('pfPhone').value.trim(),
          city:  $('pfCity').value.trim(),
          state: $('pfState').value.trim(),
          ward:  $('pfWard').value.trim(),
        }),
      });
      Auth.update(d.user);
      renderUserChrome(d.user);
      loadProfile();
      if (okEl) { okEl.textContent = 'Profile updated successfully!'; okEl.style.display = 'block'; }
      toast('Saved', 'Profile updated.', 'success');
    } catch (err) {
      if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
    }
  });

  $('pwForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('profileError'), okEl = $('profileSuccess');
    if (errEl) errEl.style.display = 'none';
    if (okEl)  okEl.style.display  = 'none';

    const currentPassword = $('pwCurrent').value;
    const newPassword     = $('pwNew').value;
    const confirmPassword = $('pwConfirm').value;
    if (newPassword.length < 6) {
      if (errEl) { errEl.textContent = 'New password must be at least 6 characters.'; errEl.style.display = 'block'; }
      return;
    }
    if (newPassword !== confirmPassword) {
      if (errEl) { errEl.textContent = 'New passwords do not match.'; errEl.style.display = 'block'; }
      return;
    }
    try {
      const d = await api('/auth/change-password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (d.token) Auth.save(d.token, d.user);
      $('pwForm').reset();
      if (okEl) { okEl.textContent = 'Password changed successfully!'; okEl.style.display = 'block'; }
      toast('Updated', 'Password changed.', 'success');
    } catch (err) {
      if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
    }
  });
}

/* ── Socket.IO Real-time Updates ── */
function initSocket() {
  if (typeof io !== 'function') return;
  const user = Auth.user();
  try {
    state.socket = io(SOCKET, { transports:['websocket','polling'] });
    state.socket.on('connect', () => {
      if (user) state.socket.emit('join', { userId: user.id || user._id, role: user.role });
    });
    state.socket.on('notification', n => {
      toast(n.title || 'Notification', n.message || '', 'info');
      syncUnreadNotifs();
      if (state.page === 'notifications') loadNotifications();
      if (state.page === 'dashboard') loadDashboard();
      if (state.page === 'complaints') loadComplaints();
    });
    state.socket.on('vehicle_location', data => {
      const card = $(`vcard-${data.vehicleId}`);
      if (card) {
        const locEl = card.querySelector('.v-loc-txt');
        const spdEl = card.querySelector('.v-spd-txt');
        const updEl = card.querySelector('.v-upd-txt');
        if (locEl && data.address) locEl.textContent = data.address;
        if (spdEl) spdEl.textContent = `${data.speed || 0} km/h`;
        if (updEl) updEl.textContent = 'Just now';
      }
    });
    state.socket.on('vehicle_status_changed', () => {
      if (state.page === 'tracking') loadVehicles();
    });
  } catch { /* socket optional */ }
}

/* ── Boot & Event Listeners ── */
document.addEventListener('DOMContentLoaded', async () => {
  // Navigation clicks
  qsa('.nav-link').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      navigateTo(link.dataset.page);
    });
  });

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-page]');
    if (btn && !btn.classList.contains('nav-link')) {
      e.preventDefault();
      navigateTo(btn.dataset.page);
    }
  });

  $('hamburger')?.addEventListener('click', () =>
    $('sidebar')?.classList.contains('open') ? closeSidebar() : openSidebar()
  );
  $('sidebarOverlay')?.addEventListener('click', closeSidebar);
  $('notifBtn')?.addEventListener('click', () => navigateTo('notifications'));
  $('headerAva')?.addEventListener('click', () => navigateTo('profile'));
  $('backToComplaints')?.addEventListener('click', () => navigateTo('complaints'));
  $('complaintFilter')?.addEventListener('change', renderComplaints);
  $('markAllReadBtn')?.addEventListener('click', async () => {
    await api('/notifications/read-all', { method:'PATCH' });
    loadNotifications();
    toast('Done', 'All notifications marked as read.', 'success');
  });

  qsa('.hotspot-filters .filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      qsa('.hotspot-filters .filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.currentRisk = btn.dataset.risk;
      loadHotspots();
    });
  });

  // Location controls
  $('refreshLocBtn')?.addEventListener('click', detectLocation);
  $('retryLocBtn')?.addEventListener('click', detectLocation);
  $('manualLocBtn')?.addEventListener('click', () => {
    if ($('manualLocModal')) $('manualLocModal').style.display = 'grid';
  });
  $('locationPill')?.addEventListener('click', e => {
    if (e.target.closest('#refreshLocBtn')) return;
    if ($('manualLocModal')) $('manualLocModal').style.display = 'grid';
  });
  $('confirmManualLoc')?.addEventListener('click', () => applyManualLocation($('manualLocInput')?.value || ''));
  qsa('.city-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if ($('manualLocInput')) $('manualLocInput').value = chip.dataset.city;
      applyManualLocation(chip.dataset.city);
    });
  });

  $('logoutBtn')?.addEventListener('click', () => {
    Auth.clear();
    window.location.href = 'auth/login.html';
  });

  bindReportForm();
  bindFeedbackModal();
  bindProfileForms();

  // Initial load
  renderUserChrome(Auth.user());
  checkAPI();
  initSocket();
  await refreshMe();
  loadDashboard();
  syncUnreadNotifs();
  detectLocation();
});
