// Small in-memory rate limiter (no extra package needed).
//
// Counts requests per client address in fixed time windows. The address comes
// from req.ip, which relies on app.set('trust proxy', ...) in app.js: on
// Hostinger the proxy puts the visitor's real address last in X-Forwarded-For.
//
// Counts live in this process's memory, so they reset when the app restarts.

const limiters = [];

function minutesText(ms) {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  return mins === 1 ? '1 minute' : `${mins} minutes`;
}

/**
 * @param {object} opts
 * @param {number} opts.windowMs     length of the window
 * @param {number} opts.max          requests allowed per address per window
 * @param {string} opts.message      shown to the user, "try again in N minutes" is added
 * @param {boolean} [opts.onlyFailures] count only requests that end in an error (status >= 400)
 */
function rateLimit({ windowMs, max, message, onlyFailures = false }) {
  const hits = new Map(); // key -> { count, resetAt }
  limiters.push(hits);

  return function rateLimiter(req, res, next) {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    if (entry.count >= max) {
      const wait = entry.resetAt - now;
      res.set('Retry-After', String(Math.ceil(wait / 1000)));
      return res.status(429).json({ message: `${message} Please try again in ${minutesText(wait)}.` });
    }

    entry.count++;
    if (onlyFailures) {
      // Give the attempt back if it succeeded
      res.on('finish', () => {
        if (res.statusCode < 400 && entry.count > 0) entry.count--;
      });
    }
    next();
  };
}

// Forget expired entries now and then so memory doesn't grow
const sweep = setInterval(() => {
  const now = Date.now();
  for (const hits of limiters) {
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }
}, 10 * 60 * 1000);
sweep.unref();

const MIN = 60 * 1000;

module.exports = {
  rateLimit,
  loginLimiter: rateLimit({
    windowMs: 15 * MIN, max: 10, onlyFailures: true,
    message: 'Too many failed login attempts.',
  }),
  accountUpdateLimiter: rateLimit({
    windowMs: 15 * MIN, max: 10, onlyFailures: true,
    message: 'Too many failed attempts.',
  }),
  orderLimiter: rateLimit({
    windowMs: 60 * MIN, max: 20,
    message: 'Too many orders from your network.',
  }),
  messageLimiter: rateLimit({
    windowMs: 60 * MIN, max: 10,
    message: 'Too many messages sent from your network.',
  }),
  lookupLimiter: rateLimit({
    windowMs: 15 * MIN, max: 30,
    message: 'Too many lookups.',
  }),
};
