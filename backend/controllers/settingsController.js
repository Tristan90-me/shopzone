const Settings = require('../models/Settings');

// Text that is shown on storefront pages must not contain HTML.
const NO_HTML = /[<>]/;

// Each updatable field: a function that returns the cleaned value, or throws
// a message explaining what is wrong.
const FIELDS = {
  storeName: (v) => text(v, 'Store name', 1, 60),
  pickupAddress: (v) => text(v, 'Pickup address', 0, 300),
  deliveryEnabled: (v) => bool(v, 'Delivery enabled'),
  pickupEnabled: (v) => bool(v, 'Pickup enabled'),
  deliveryFee: (v) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1000000) {
      throw 'Delivery fee must be a number of 0 or more';
    }
    return Math.round(n * 100) / 100;
  },
  currencyCode: (v) => {
    const code = typeof v === 'string' ? v.trim().toUpperCase() : '';
    if (!/^[A-Z]{3}$/.test(code)) throw 'Currency code must be 3 letters, e.g. GHS';
    return code;
  },
  currencySymbol: (v) => text(v, 'Currency symbol', 1, 5),
  currencyPosition: (v) => {
    if (v !== 'before' && v !== 'after') throw "Currency position must be 'before' or 'after'";
    return v;
  },
};

function text(v, label, min, max) {
  if (typeof v !== 'string') throw `${label} must be text`;
  const s = v.trim();
  if (s.length < min) throw `${label} is required`;
  if (s.length > max) throw `${label} must be at most ${max} characters`;
  if (NO_HTML.test(s)) throw `${label} cannot contain < or >`;
  return s;
}

function bool(v, label) {
  if (typeof v !== 'boolean') throw `${label} must be true or false`;
  return v;
}

// GET /api/settings
exports.getSettings = async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = await Settings.create({});
    res.json(settings);
  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/settings (admin)
// Only the fields listed in FIELDS can be changed, and each one is validated.
// Fields that are left out keep their current value.
exports.updateSettings = async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ message: 'Invalid settings' });
  }

  const unknown = Object.keys(body).filter(k => !Object.hasOwn(FIELDS, k));
  if (unknown.length) {
    return res.status(400).json({ message: `Unknown setting: ${unknown.join(', ')}` });
  }

  const updates = {};
  for (const [key, value] of Object.entries(body)) {
    try {
      updates[key] = FIELDS[key](value);
    } catch (msg) {
      return res.status(400).json({ message: String(msg) });
    }
  }

  try {
    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();
    settings.set(updates);
    await settings.save();
    res.json(settings);
  } catch (err) {
    console.error('Update settings error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};
