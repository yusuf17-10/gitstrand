const crypto = require('node:crypto');
const Otp = require('../models/Otp');
const { HttpError } = require('../httpError');
const { sendOtpEmail } = require('./email');

const EXPIRY_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 60;

function generateCode() {
  return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}

// Keyed hash: a plain hash of 6 digits could be guessed quickly from a leaked database.
function hashCode({ email, purpose, code }) {
  if (!process.env.JWT_SECRET) {
    throw new HttpError(500, 'Server auth is not configured');
  }
  return crypto
    .createHmac('sha256', process.env.JWT_SECRET)
    .update(`otp:${purpose}:${email}:${code}`)
    .digest('hex');
}

async function throwCooldown(email, purpose) {
  const existing = await Otp.findOne({ email, purpose });
  const elapsed = existing ? (Date.now() - existing.lastSentAt.getTime()) / 1000 : 0;
  const wait = Math.max(1, Math.ceil(COOLDOWN_SECONDS - elapsed));
  throw new HttpError(429, `Please wait ${wait} seconds before asking for another code`);
}

// `email` must already be lowercase and trimmed.
async function issueOtp({ email, purpose }) {
  const code = generateCode();
  const codeHash = hashCode({ email, purpose, code });
  const now = Date.now();

  let otp;
  try {
    // Matches only when the cooldown is over. During the cooldown nothing matches, so the
    // upsert tries to insert a second record and the unique index rejects it.
    otp = await Otp.findOneAndUpdate(
      { email, purpose, lastSentAt: { $lte: new Date(now - COOLDOWN_SECONDS * 1000) } },
      {
        $set: {
          codeHash,
          attempts: 0,
          lastSentAt: new Date(now),
          expiresAt: new Date(now + EXPIRY_MINUTES * 60 * 1000),
        },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    if (err.code === 11000) return throwCooldown(email, purpose);
    throw err;
  }

  try {
    await sendOtpEmail({ to: email, code, purpose, expiresInMinutes: EXPIRY_MINUTES });
  } catch (err) {
    // Remove the unsent code so the user can retry without waiting.
    await Otp.deleteOne({ _id: otp._id, codeHash });
    // Log only the error codes, never the message, address or code.
    console.error('OTP email failed:', err.code || 'UNKNOWN', err.responseCode || '');
    throw new HttpError(502, 'Could not send the email. Please try again');
  }
}

// Resolves if the code is right, and uses it up. Throws otherwise.
async function consumeOtp({ email, purpose, code }) {
  const now = new Date();
  // Count the try before comparing, so parallel guesses cannot get past the limit.
  const otp = await Otp.findOneAndUpdate(
    { email, purpose, expiresAt: { $gt: now }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!otp) {
    const blocked = await Otp.exists({ email, purpose, expiresAt: { $gt: now } });
    if (blocked) throw new HttpError(429, 'Too many wrong codes. Please ask for a new code');
    throw new HttpError(400, 'Code is invalid or has expired');
  }

  const expected = Buffer.from(otp.codeHash, 'hex');
  const actual = Buffer.from(hashCode({ email, purpose, code }), 'hex');
  if (!crypto.timingSafeEqual(expected, actual)) {
    throw new HttpError(400, 'Code is invalid or has expired');
  }

  // Only one request can delete the record, so a code works only once.
  const { deletedCount } = await Otp.deleteOne({ _id: otp._id, codeHash: otp.codeHash });
  if (deletedCount !== 1) throw new HttpError(400, 'Code is invalid or has expired');
}

module.exports = { issueOtp, consumeOtp };
