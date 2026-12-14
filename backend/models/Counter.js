const mongoose = require('mongoose');

// Named sequence counters. Incremented with a single atomic $inc so that
// concurrent requests never receive the same value.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

module.exports = mongoose.model('Counter', counterSchema);
