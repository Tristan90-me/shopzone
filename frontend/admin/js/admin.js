/* ============================================
   admin.js — helpers shared by every admin page
   Requires ../js/config.js to be loaded first (for API_BASE).
============================================ */

const API = API_BASE;

// Make any value safe to insert into HTML (text or a quoted attribute).
// Use it for EVERYTHING that came from a customer or a form: names, phones,
// addresses, notes, messages, product names, image URLs, etc.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Headers for authenticated admin requests.
// Pass { json: false } when sending FormData (e.g. product images).
function authHeaders({ json = true } = {}) {
  const headers = { 'Authorization': `Bearer ${localStorage.getItem('adminToken')}` };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

function requireAuth() {
  if (!localStorage.getItem('adminToken')) window.location.href = 'login.html';
}

function logout() {
  localStorage.removeItem('adminToken');
  localStorage.removeItem('adminUser');
  window.location.href = 'login.html';
}

// The login has expired or was revoked (e.g. password changed on another device).
function sessionExpired() {
  localStorage.removeItem('adminToken');
  localStorage.removeItem('adminUser');
  window.location.href = 'login.html?expired=1';
}

// Any admin API call answered with 401 means the session is no longer valid,
// so send the admin to the login page instead of showing "Failed to load".
// /auth/ requests are left alone: there a 401 means "wrong password".
(function watchForExpiredSession() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await realFetch(input, init);
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (res.status === 401 && url.startsWith(API) && !url.startsWith(API + '/auth/')) {
      sessionExpired();
    }
    return res;
  };
})();

function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('mobileOverlay').classList.add('open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('mobileOverlay').classList.remove('open');
}

function showToast(msg, type = 'success') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// ── Currency (from store settings) ──
// Until the settings load (or if they can't), use the default from js/config.js
let _adminCurrency = { ...globalThis.DEFAULT_CURRENCY };

async function loadAdminCurrency() {
  try {
    const s = await fetch(`${API}/settings`).then(r => r.json());
    _adminCurrency = {
      symbol:   s.currencySymbol   || DEFAULT_CURRENCY.symbol,
      position: s.currencyPosition || DEFAULT_CURRENCY.position,
    };
  } catch {}
}

function formatCurrency(n) {
  const num = Number(n).toFixed(2);
  return _adminCurrency.position === 'after'
    ? num + _adminCurrency.symbol
    : _adminCurrency.symbol + num;
}
