const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');

module.exports = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }

  const token = authHeader.split(' ')[1];
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ message: 'Token is not valid' });
  }

  try {
    // The account must still exist, and the token must not predate a password change.
    const admin = await Admin.findById(decoded.id).select('_id username passwordChangedAt');
    if (!admin) return res.status(401).json({ message: 'Token is not valid' });
    if (admin.passwordChangedAt &&
        decoded.iat < Math.floor(admin.passwordChangedAt.getTime() / 1000)) {
      return res.status(401).json({ message: 'Session expired, please log in again' });
    }
    req.admin = { id: String(admin._id), username: admin.username };
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};
