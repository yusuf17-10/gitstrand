const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../models/User');
const { HttpError, parseOrThrow } = require('../httpError');
const { presentUser } = require('../lib/present');
const { issueOtp, consumeOtp } = require('../lib/otp');

const emailSchema = z
  .string({ message: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Enter a valid email')
  .email('Enter a valid email');

const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80),
    phone: z.string().trim().regex(/^\d{10}$/, 'Phone must be 10 digits'),
    email: emailSchema,
    otp: z
      .string({ message: 'Verification code is required' })
      .trim()
      .regex(/^\d{6}$/, 'Verification code must be 6 digits'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    role: z.enum(['owner', 'worker'], { message: 'Role must be owner or worker' }),
    hirerType: z.enum(['individual', 'business']).optional(),
    shopName: z.string().trim().min(1).max(80).optional(),
    shopType: z.string().trim().max(80).optional(),
    shopAddress: z.string().trim().min(1).max(200).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role !== 'owner') return;
    const hirerType = data.hirerType || (data.shopName ? 'business' : 'individual');
    if (hirerType === 'business' && !data.shopName) {
      ctx.addIssue({ code: 'custom', message: 'Shop or business name is required' });
    }
  });

const sendOtpSchema = z.object({ email: emailSchema });

const loginSchema = z.object({
  phone: z.string().trim().regex(/^\d{10}$/, 'Phone must be 10 digits'),
  password: z.string().min(1, 'Password is required'),
});

function signToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new HttpError(500, 'Server auth is not configured');
  }
  return jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
}

async function sendOtp(req, res) {
  const { email } = parseOrThrow(sendOtpSchema, req.body);
  if (await User.exists({ email })) throw new HttpError(409, 'Email already registered');
  await issueOtp({ email, purpose: 'signup' });
  res.json({ message: 'Verification code sent' });
}

async function register(req, res) {
  const data = parseOrThrow(registerSchema, req.body);
  const hirerType = data.role === 'owner'
    ? data.hirerType || (data.shopName ? 'business' : 'individual')
    : undefined;

  // Check for duplicates first, so a taken phone number does not use up the code.
  if (await User.exists({ phone: data.phone })) throw new HttpError(409, 'Phone number already registered');
  if (await User.exists({ email: data.email })) throw new HttpError(409, 'Email already registered');
  await consumeOtp({ email: data.email, purpose: 'signup', code: data.otp });

  const passwordHash = await bcrypt.hash(data.password, 10);
  try {
    const user = await User.create({
      name: data.name,
      phone: data.phone,
      email: data.email,
      passwordHash,
      role: data.role,
      ...(data.role === 'owner'
        ? {
            hirerType,
            ...(hirerType === 'business'
              ? { shopName: data.shopName, shopType: data.shopType, shopAddress: data.shopAddress }
              : {}),
          }
        : {}),
    });
    res.status(201).json({ token: signToken(user), user: presentUser(user, { includePhone: true }) });
  } catch (err) {
    // Another signup may have taken the phone or email since the check above.
    if (err.code === 11000) {
      throw new HttpError(409, err.keyPattern?.email ? 'Email already registered' : 'Phone number already registered');
    }
    throw err;
  }
}

async function login(req, res) {
  const data = parseOrThrow(loginSchema, req.body);
  const user = await User.findOne({ phone: data.phone }).select('+passwordHash');
  if (!user) throw new HttpError(401, 'Invalid phone or password');
  const matches = await bcrypt.compare(data.password, user.passwordHash);
  if (!matches) throw new HttpError(401, 'Invalid phone or password');
  res.json({ token: signToken(user), user: presentUser(user, { includePhone: true }) });
}

function me(req, res) {
  res.json(presentUser(req.user, { includePhone: true }));
}

module.exports = { sendOtp, register, login, me };
