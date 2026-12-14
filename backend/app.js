const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

// CORS — only the storefront and local development may call the API
const allowedOrigins = [
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'https://baabahanson.com',
  'https://www.baabahanson.com',
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/products', require('./routes/products'));
app.use('/api/orders',   require('./routes/orders'));
app.use('/api/auth',     require('./routes/auth'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/messages', require('./routes/messages'));

// Root route
app.get('/', (req, res) => {
  res.json({
    message: '🚀 ShopZone API is running!',
    status: 'ok',
    version: '1.0.0',
    endpoints: {
      products: '/api/products',
      orders:   '/api/orders',
      auth:     '/api/auth/login',
      settings: '/api/settings',
    }
  });
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// TEMPORARY (rate limiting prep): shows the caller only their own address as
// the app sees it, to learn how Hostinger forwards it. Remove after use.
app.get('/api/_whoami', (req, res) => {
  const h = req.headers;
  res.json({
    socket: req.socket.remoteAddress,
    xForwardedFor: h['x-forwarded-for'] || null,
    xRealIp: h['x-real-ip'] || null,
    forwarded: h['forwarded'] || null,
    cfConnectingIp: h['cf-connecting-ip'] || null,
    trueClientIp: h['true-client-ip'] || null,
    xClientIp: h['x-client-ip'] || null,
    other: Object.keys(h).filter(k => /ip|forward|client|hcdn|via/i.test(k)),
  });
});

// Unknown routes
app.use((req, res) => res.status(404).json({ message: 'Not found' }));

// Last-resort error handler: log the details, never send them to the client.
// Catches malformed JSON, CORS rejections, upload errors and anything uncaught.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode;
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid request body' });
  }
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ message: 'Origin not allowed' });
  }
  if (err.name === 'MulterError') {
    const reasons = {
      LIMIT_FILE_SIZE: 'Each image must be 5 MB or smaller',
      LIMIT_FILE_COUNT: 'A product can have at most 10 images',
      LIMIT_UNEXPECTED_FILE: 'A product can have at most 10 images',
    };
    return res.status(400).json({ message: reasons[err.code] || 'Image upload failed: ' + err.code });
  }
  if (err.expose && status >= 400 && status < 500) {
    return res.status(status).json({ message: err.message });
  }
  console.error('Unhandled error:', err);
  res.status(status >= 400 && status < 500 ? status : 500)
    .json({ message: status >= 400 && status < 500 ? 'Bad request' : 'Server error' });
});

module.exports = app;
