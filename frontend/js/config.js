/* ============================================
   config.js — site-wide settings
   This is the ONLY place the API address and default currency are set.
   If the backend moves, change it here and re-upload this file.
   Load this before any other script on every page.
============================================ */

// Set as a global property (not const/var) so it can't clash with another script
// that declares API_BASE itself, e.g. an older cached api.js during an upload.
globalThis.API_BASE = 'https://api.baabahanson.com/api';

// Currency used only if the store settings can't be loaded. The real currency
// is chosen in Admin > Settings; keep this the same as that. (\u20B5 is the cedi sign.)
globalThis.DEFAULT_CURRENCY = { code: 'GHS', symbol: '\u20B5', position: 'before' };
