const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { loginLimiter, accountUpdateLimiter } = require('../middleware/rateLimit');
const { login, updateAccount } = require('../controllers/authController');

router.post('/login', loginLimiter, login);
router.put('/update', auth, accountUpdateLimiter, updateAccount);

// There is deliberately no public setup route. To create an admin account,
// run `node scripts/create-admin.js` with access to the server's .env.

module.exports = router;
