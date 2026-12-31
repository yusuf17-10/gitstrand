const { request, app } = require('./helpers');
const { sendOtpEmail } = require('../src/lib/email');
const { consumeOtp } = require('../src/lib/otp');
const Otp = require('../src/models/Otp');
const User = require('../src/models/User');

const email = 'meera@example.com';
const purpose = 'signup';

function sendOtp(address = email) {
  return request(app).post('/api/auth/send-otp').send({ email: address });
}

function lastCode() {
  return sendOtpEmail.mock.calls.at(-1)[0].code;
}

function wrongCode() {
  return lastCode() === '000000' ? '111111' : '000000';
}

function endCooldown() {
  return Otp.updateOne({ email }, { lastSentAt: new Date(Date.now() - 61 * 1000) });
}

describe('sending a signup code', () => {
  test('emails a 6-digit code, stores only a hash, and never returns the code', async () => {
    const res = await sendOtp();
    expect(res.status).toBe(200);
    expect(sendOtpEmail).toHaveBeenCalledTimes(1);
    expect(sendOtpEmail.mock.calls[0][0]).toMatchObject({ to: email, purpose });

    const code = lastCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(res.body)).not.toContain(code);

    const stored = await Otp.findOne({ email }).lean();
    expect(stored.purpose).toBe(purpose);
    expect(stored.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.values(stored)).not.toContain(code);
    expect(stored.expiresAt.getTime() - stored.lastSentAt.getTime()).toBe(10 * 60 * 1000);
  });

  test('lowercases the email and rejects a bad one', async () => {
    expect((await sendOtp('  Meera@Example.COM ')).status).toBe(200);
    expect(sendOtpEmail.mock.calls[0][0].to).toBe(email);
    expect(await Otp.countDocuments({ email })).toBe(1);

    expect((await sendOtp('not-an-email')).status).toBe(400);
    expect((await request(app).post('/api/auth/send-otp').send({})).status).toBe(400);
    expect(sendOtpEmail).toHaveBeenCalledTimes(1);
  });

  test('blocks a resend for 60 seconds, then replaces the old code', async () => {
    await sendOtp();
    const tooSoon = await sendOtp();
    expect(tooSoon.status).toBe(429);
    expect(sendOtpEmail).toHaveBeenCalledTimes(1);

    await endCooldown();
    await Otp.updateOne({ email }, { attempts: 5 });
    expect((await sendOtp()).status).toBe(200);
    expect(sendOtpEmail).toHaveBeenCalledTimes(2);
    expect(await Otp.countDocuments({ email })).toBe(1);
    await expect(consumeOtp({ email, purpose, code: lastCode() })).resolves.toBeUndefined();
  });

  test('simultaneous requests send only one email', async () => {
    const results = await Promise.all([sendOtp(), sendOtp(), sendOtp()]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 429, 429]);
    expect(sendOtpEmail).toHaveBeenCalledTimes(1);
  });

  test('rejects an email that already has an account', async () => {
    await User.create({ name: 'Meera', phone: '9000000011', email, passwordHash: 'x', role: 'worker' });
    expect((await sendOtp('MEERA@example.com')).status).toBe(409);
    expect(sendOtpEmail).not.toHaveBeenCalled();
  });

  test('a failed send can be retried at once and does not log the code', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      sendOtpEmail.mockRejectedValueOnce(new Error('smtp down'));
      expect((await sendOtp()).status).toBe(502);
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain(lastCode());
      expect(await Otp.countDocuments({ email })).toBe(0);
      expect((await sendOtp()).status).toBe(200);
    } finally {
      log.mockRestore();
    }
  });
});

describe('checking a code', () => {
  test('the right code works once', async () => {
    await sendOtp();
    const code = lastCode();
    await expect(consumeOtp({ email, purpose, code })).resolves.toBeUndefined();
    await expect(consumeOtp({ email, purpose, code })).rejects.toMatchObject({ status: 400 });
  });

  test('an expired code is rejected', async () => {
    await sendOtp();
    await Otp.updateOne({ email }, { expiresAt: new Date(Date.now() - 1000) });
    await expect(consumeOtp({ email, purpose, code: lastCode() })).rejects.toMatchObject({ status: 400 });
  });

  test('five wrong tries block even the right code', async () => {
    await sendOtp();
    for (let i = 0; i < 5; i += 1) {
      await expect(consumeOtp({ email, purpose, code: wrongCode() })).rejects.toMatchObject({ status: 400 });
    }
    await expect(consumeOtp({ email, purpose, code: lastCode() })).rejects.toMatchObject({ status: 429 });
  });
});

describe('user email', () => {
  test('is unique, but many old users can have none', async () => {
    const base = { name: 'User', passwordHash: 'x', role: 'worker' };
    await User.create({ ...base, phone: '9000000011' });
    await User.create({ ...base, phone: '9000000012' });
    await User.create({ ...base, phone: '9000000013', email });
    await expect(
      User.create({ ...base, phone: '9000000014', email: 'MEERA@example.com' })
    ).rejects.toMatchObject({ code: 11000 });
  });
});
