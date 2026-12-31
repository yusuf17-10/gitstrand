const request = require('supertest');
const app = require('../src/app');
const { sendOtpEmail } = require('../src/lib/email');
const BASE = { lat: 12.9716, lng: 77.5946 };

function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}

function worker(phone, name = 'Worker') {
  return { name, phone, email: `${phone}@example.com`, password: 'password123', role: 'worker' };
}

function owner(phone, extra = {}) {
  return {
    name: extra.name || 'Owner',
    phone,
    email: `${phone}@example.com`,
    password: 'password123',
    role: 'owner',
    shopName: 'Corner Shop',
    shopType: 'retail',
    shopAddress: '1 Main Street',
    ...extra,
    phone,
    role: 'owner',
  };
}

function future(hours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

// Requests a signup code and returns the one given to the mocked email sender.
async function getOtp(email) {
  const res = await request(app).post('/api/auth/send-otp').send({ email });
  if (res.status !== 200) {
    throw new Error(`send-otp failed ${res.status} ${JSON.stringify(res.body)}`);
  }
  const sent = sendOtpEmail.mock.calls.filter(([mail]) => mail.to === email.toLowerCase());
  return sent.at(-1)[0].code;
}

async function register(body) {
  const otp = await getOtp(body.email);
  const res = await request(app).post('/api/auth/register').send({ ...body, otp });
  if (res.status !== 201) {
    throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

async function postJob(token, overrides = {}) {
  return request(app)
    .post('/api/jobs')
    .set(bearer(token))
    .send({
      title: 'Counter helper',
      description: 'Help during the rush.',
      payAmount: 400,
      startTime: future(24),
      durationHours: 4,
      address: '12 Market Road',
      location: { lat: 12.975, lng: 77.5946 },
      ...overrides,
    });
}

async function apply(token, jobId) {
  return request(app).post(`/api/jobs/${jobId}/apply`).set(bearer(token));
}

module.exports = { request, app, bearer, worker, owner, future, getOtp, register, postJob, apply, BASE };
