// Create an admin account, or reset an existing admin's password.
// Replaces the old public POST /api/auth/setup endpoint.
//
// Usage (from the backend folder, with MONGO_URI available in .env):
//   node scripts/create-admin.js <username> <password>
//
// Run it where the server's .env lives, then clear your shell history if it
// keeps commands, since the password is passed on the command line.
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const Admin = require('../models/Admin');

async function main() {
  const [username, password] = process.argv.slice(2);
  if (!username || !password) {
    console.error('Usage: node scripts/create-admin.js <username> <password>');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('Password must be at least 8 characters.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  let admin = await Admin.findOne({ username });
  if (admin) {
    admin.password = password; // hashed by the model's pre-save hook
    await admin.save();
    console.log(`Password reset for existing admin "${username}".`);
  } else {
    await Admin.create({ username, password });
    console.log(`Admin "${username}" created.`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
