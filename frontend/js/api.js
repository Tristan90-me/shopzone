/* ============================================
   api.js — Centralized API calls
============================================ */

// API_BASE comes from js/config.js, which must be loaded first.

async function apiFetch(endpoint, options = {}) {
  const token = localStorage.getItem('adminToken');
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Request failed');
  }
  return res.json();
}

const ProductsAPI = {
  getAll: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/products${qs ? '?' + qs : ''}`);
  },
  getOne: (id) => apiFetch(`/products/${id}`),
  getBestSellers: () => apiFetch('/products/best-sellers'),
};

const OrdersAPI = {
  place: (data) => apiFetch('/orders', { method: 'POST', body: JSON.stringify(data) }),
};

const SettingsAPI = {
  get: () => apiFetch('/settings'),
};

// ── Currency formatter ──
// Loads once and caches for the session
let _currencySettings = null;

async function loadCurrencySettings() {
  if (_currencySettings) return _currencySettings;
  try {
    const s = await SettingsAPI.get();
    const d = globalThis.DEFAULT_CURRENCY || {};
    _currencySettings = {
      symbol:   s.currencySymbol   || d.symbol,
      code:     s.currencyCode     || d.code,
      position: s.currencyPosition || d.position,
    };
  } catch {
    _currencySettings = { ...globalThis.DEFAULT_CURRENCY };
  }
  return _currencySettings;
}

// Without settings (not loaded yet, or failed) the default from js/config.js is used
function formatCurrencyWith(amount, settings) {
  settings = settings || _currencySettings || globalThis.DEFAULT_CURRENCY;
  const num = Number(amount).toFixed(2);
  return settings.position === 'after'
    ? `${num}${settings.symbol}`
    : `${settings.symbol}${num}`;
}