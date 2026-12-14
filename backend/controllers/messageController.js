const crypto = require('crypto');
const mongoose = require('mongoose');
const Message = require('../models/Message');

// No 0/O, 1/I/L, so codes are easy to read back over the phone.
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const REF_LENGTH = 6; // 31^6 ≈ 887 million combinations
const REF_RE = new RegExp(`^MSG-[${REF_ALPHABET}]{${REF_LENGTH}}$`);

function generateReference() {
  let code = '';
  for (let i = 0; i < REF_LENGTH; i++) code += REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)];
  return 'MSG-' + code;
}

// Accept what a customer might type: lower case, spaces, missing "MSG-".
function normalizeReference(input) {
  if (typeof input !== 'string') return null;
  const raw = input.toUpperCase().replace(/[\s-]/g, '').replace(/^MSG/, '');
  const ref = 'MSG-' + raw;
  return REF_RE.test(ref) ? ref : null;
}

// Only what the help center shows the customer. No name, email or internal ids.
function publicThread(m) {
  return {
    reference: m.reference || null,
    message: m.message,
    orderNumber: m.orderNumber || '',
    status: m.status,
    createdAt: m.createdAt,
    replies: (m.replies || []).map(r => ({ text: r.text, sentAt: r.sentAt })),
  };
}

function cleanText(v, max) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// POST /api/messages — customer sends a message (public)
exports.createMessage = async (req, res) => {
  try {
    const body = req.body || {};
    const name = cleanText(body.name, 100);
    const phone = cleanText(body.phone, 30);
    const message = cleanText(body.message, 5000);

    if (!name || !phone || !message) {
      return res.status(400).json({ message: 'Name, phone and message are required' });
    }

    const doc = {
      name, phone, message,
      email: cleanText(body.email, 200),
      orderNumber: cleanText(body.orderNumber, 30),
    };

    // Retry on the (very unlikely) chance of a duplicate reference.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const created = await Message.create({ ...doc, reference: generateReference() });
        return res.status(201).json({ reference: created.reference, createdAt: created.createdAt });
      } catch (err) {
        if (err?.code === 11000 && attempt < 4) continue;
        throw err;
      }
    }
  } catch (err) {
    console.error('Create message error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/messages/lookup?phone=...&reference=MSG-XXXXXX — customer reads one thread (public)
// TEMPORARY: without a reference, falls back to the old phone-only lookup so the
// currently deployed help center keeps working. Remove that fallback (step 4c)
// once the new help center page is uploaded.
exports.lookupMessages = async (req, res) => {
  try {
    const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    if (!phone) return res.status(400).json({ message: 'Phone number is required' });

    if (req.query.reference !== undefined) {
      const reference = normalizeReference(req.query.reference);
      if (!reference) {
        return res.status(400).json({ message: 'That reference code doesn\'t look right. It looks like MSG-ABC234.' });
      }
      const m = await Message.findOne({ reference });
      // Compare digits only, so "024 400 0000" matches "0244000000".
      const digits = (s) => String(s || '').replace(/\D/g, '');
      const match = m && digits(m.phone) !== '' && digits(m.phone) === digits(phone);
      // Same answer whether the code is wrong or the phone doesn't match.
      return res.json(match ? [publicThread(m)] : []);
    }

    // Legacy phone-only lookup (to be removed in step 4c)
    const messages = await Message.find({ phone }).sort({ createdAt: -1 });
    res.json(messages.map(publicThread));
  } catch (err) {
    console.error('Lookup messages error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/messages — admin views all messages
exports.getMessages = async (req, res) => {
  try {
    const messages = await Message.find().sort({ createdAt: -1 });
    res.json(messages);
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

function validId(req, res) {
  if (mongoose.isValidObjectId(req.params.id)) return true;
  res.status(404).json({ message: 'Message not found' });
  return false;
}

// POST /api/messages/:id/reply — admin replies to a message
exports.replyToMessage = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const text = cleanText(req.body?.text, 5000);
    if (!text) return res.status(400).json({ message: 'Reply text is required' });

    const message = await Message.findById(req.params.id);
    if (!message) return res.status(404).json({ message: 'Message not found' });

    message.replies.push({ text });
    message.status = 'replied';
    await message.save();

    res.json(message);
  } catch (err) {
    console.error('Reply to message error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/messages/:id/read — admin marks as read
exports.markAsRead = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const message = await Message.findById(req.params.id);
    if (!message) return res.status(404).json({ message: 'Message not found' });
    if (message.status === 'new') {
      message.status = 'read';
      await message.save();
    }
    res.json(message);
  } catch (err) {
    console.error('Mark as read error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/messages/:id — admin deletes
exports.deleteMessage = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const message = await Message.findByIdAndDelete(req.params.id);
    if (!message) return res.status(404).json({ message: 'Message not found' });
    res.json({ message: 'Message deleted' });
  } catch (err) {
    console.error('Delete message error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports._test = { generateReference, normalizeReference };
