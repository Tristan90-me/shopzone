const express = require('express');
const router = express.Router();
const { login } = require('../controllers/authController');

router.post('/login', login);

// There is deliberately no public setup route. To create an admin account,
// run `node scripts/create-admin.js` with access to the server's .env.

module.exports = router;
