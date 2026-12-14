const Admin = require('../models/Admin');
const jwt = require('jsonwebtoken');

// POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ message: 'Username and password are required' });
    }

    const admin = await Admin.findOne({ username });
    if (!admin) return res.status(401).json({ message: 'Invalid credentials' });

    const isMatch = await admin.matchPassword(password);
    if (!isMatch) return res.status(401).json({ message: 'Invalid credentials' });

    const token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, username: admin.username });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,40}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

// PUT /api/auth/update (admin) — change username and/or password.
// Requires the current password. Returns a fresh token, because changing the
// password invalidates every token issued before it (including this one).
exports.updateAccount = async (req, res) => {
  try {
    const { currentPassword, newUsername, newPassword } = req.body || {};

    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ message: 'Enter your current password' });
    }
    const wantsUsername = newUsername !== undefined && newUsername !== '';
    const wantsPassword = newPassword !== undefined && newPassword !== '';
    if (!wantsUsername && !wantsPassword) {
      return res.status(400).json({ message: 'Enter a new username or a new password' });
    }

    const admin = await Admin.findById(req.admin.id);
    if (!admin) return res.status(401).json({ message: 'Token is not valid' });
    if (!(await admin.matchPassword(currentPassword))) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    if (wantsUsername) {
      const username = typeof newUsername === 'string' ? newUsername.trim() : '';
      if (!USERNAME_RE.test(username)) {
        return res.status(400).json({
          message: 'Username must be 3–40 characters: letters, numbers, dot, dash or underscore',
        });
      }
      if (username !== admin.username) {
        const taken = await Admin.exists({ username, _id: { $ne: admin._id } });
        if (taken) return res.status(409).json({ message: 'That username is already taken' });
        admin.username = username;
      }
    }

    if (wantsPassword) {
      if (typeof newPassword !== 'string' ||
          newPassword.length < MIN_PASSWORD || newPassword.length > MAX_PASSWORD) {
        return res.status(400).json({
          message: `New password must be ${MIN_PASSWORD}–${MAX_PASSWORD} characters`,
        });
      }
      if (await admin.matchPassword(newPassword)) {
        return res.status(400).json({ message: 'New password must be different from the current one' });
      }
      admin.password = newPassword; // hashed and passwordChangedAt set by the model
    }

    await admin.save();

    const token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({
      message: wantsPassword ? 'Account updated. Other sessions have been signed out.' : 'Account updated',
      token,
      username: admin.username,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ message: 'That username is already taken' });
    }
    console.error('Update account error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};
