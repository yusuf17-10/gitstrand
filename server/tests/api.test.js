const Job = require('../src/models/Job');
const Application = require('../src/models/Application');
const { request, app, bearer, worker, owner, future, register, postJob, apply } = require('./helpers');

describe('health and auth', () => {
  test('health reports a connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: 'connected' });
  });

  test('register and login hide the password', async () => {
    const created = await register(worker('9000000011', 'Meera'));
    expect(created.user.passwordHash).toBeUndefined();
    expect(created.user.password).toBeUndefined();
    expect(created.user.phone).toBe('9000000011');
    expect(JSON.stringify(created)).not.toContain('passwordHash');

    const login = await request(app).post('/api/auth/login').send({
      phone: '9000000011',
      password: 'password123',
    });
    expect(login.status).toBe(200);
    expect(login.body.user.passwordHash).toBeUndefined();

    const me = await request(app).get('/api/auth/me').set(bearer(login.body.token));
    expect(me.status).toBe(200);
    expect(me.body.name).toBe('Meera');
    expect(me.body.passwordHash).toBeUndefined();
  });

  test('rejects bad input, duplicate phones, and missing tokens', async () => {
    const badPhone = await request(app).post('/api/auth/register').send({ ...worker('123', 'A'), otp: '123456' });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error).toBe('Phone must be 10 digits');

    const individualHirer = await register({
      name: 'Asha',
      phone: '9000000001',
      email: 'asha@example.com',
      password: 'password123',
      role: 'owner',
    });
    expect(individualHirer.user.hirerType).toBe('individual');

    const duplicate = await request(app).post('/api/auth/register').send({ ...owner('9000000001'), otp: '123456' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('Phone number already registered');

    const login = await request(app).post('/api/auth/login').send({
      phone: '9000000001',
      password: 'wrong-password',
    });
    expect(login.status).toBe(401);

    const me = await request(app).get('/api/auth/me');
    expect(me.status).toBe(401);
  });
});

describe('jobs', () => {
  test('a worker within 5 km sees a job and a farther query does not', async () => {
    const shop = await register(owner('9000000001'));
    const person = await register(worker('9000000011'));
    const near = await postJob(shop.token, {
      title: 'Near job',
      location: { lat: 12.975, lng: 77.5946 },
    });
    const far = await postJob(shop.token, {
      title: 'Far job',
      location: { lat: 13.05, lng: 77.5946 },
    });
    expect(near.status).toBe(201);
    expect(far.status).toBe(201);
    expect(near.body.owner.phone).toBe('9000000001');

    const close = await request(app)
      .get('/api/jobs/nearby')
      .query({ lat: 12.9716, lng: 77.5946 })
      .set(bearer(person.token));
    expect(close.status).toBe(200);
    const closeIds = close.body.map((job) => job._id);
    expect(closeIds).toContain(near.body._id);
    expect(closeIds).not.toContain(far.body._id);
    expect(close.body.some((job) => job.phone || job.owner?.phone)).toBe(false);

    const away = await request(app)
      .get('/api/jobs/nearby')
      .query({ lat: 13.2, lng: 77.5946, radiusKm: 5 })
      .set(bearer(person.token));
    expect(away.body.map((job) => job._id)).not.toContain(near.body._id);
  });

  test('nearby jobs are nearest first and skip expired jobs', async () => {
    const shop = await register(owner('9000000001'));
    const person = await register(worker('9000000011'));
    const closer = await postJob(shop.token, {
      title: 'Closer',
      location: { lat: 12.972, lng: 77.5946 },
    });
    const farther = await postJob(shop.token, {
      title: 'Farther',
      location: { lat: 12.99, lng: 77.5946 },
    });
    const expired = await postJob(shop.token, { title: 'Expired' });
    await Job.updateOne({ _id: expired.body._id }, { startTime: new Date(Date.now() - 60 * 60 * 1000) });

    const feed = await request(app)
      .get('/api/jobs/nearby')
      .query({ lat: 12.9716, lng: 77.5946, radiusKm: 5 })
      .set(bearer(person.token));
    expect(feed.body.map((job) => job.title)).toEqual(['Closer', 'Farther']);
    expect(feed.body[0].distanceKm).toBeLessThan(feed.body[1].distanceKm);
    expect(closer.body._id).toBe(feed.body[0]._id);
    expect(farther.status).toBe(201);
  });

  test('a worker calling an owner route gets 403', async () => {
    const person = await register(worker('9000000011'));
    const res = await postJob(person.token);
    expect(res.status).toBe(403);

    const shop = await register(owner('9000000001'));
    const nearby = await request(app)
      .get('/api/jobs/nearby')
      .query({ lat: 12.97, lng: 77.59 })
      .set(bearer(shop.token));
    expect(nearby.status).toBe(403);
  });

  test('only the owner can cancel, and complete waits until the start time', async () => {
    const shop = await register(owner('9000000001'));
    const other = await register(owner('9000000002', { shopType: 'bakery', shopName: 'Bilal Bakes' }));
    const person = await register(worker('9000000011'));
    const created = await postJob(shop.token);
    const jobId = created.body._id;

    const stranger = await request(app).patch(`/api/jobs/${jobId}/cancel`).set(bearer(other.token));
    expect(stranger.status).toBe(403);

    const applied = await apply(person.token, jobId);
    const approved = await request(app)
      .patch(`/api/applications/${applied.body._id}/approve`)
      .set(bearer(shop.token));
    expect(approved.status).toBe(200);

    const tooSoon = await request(app).patch(`/api/jobs/${jobId}/complete`).set(bearer(shop.token));
    expect(tooSoon.status).toBe(409);

    await Job.updateOne({ _id: jobId }, { startTime: new Date(Date.now() - 60 * 60 * 1000) });
    const done = await request(app).patch(`/api/jobs/${jobId}/complete`).set(bearer(shop.token));
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('completed');

    const cancelDone = await request(app).patch(`/api/jobs/${jobId}/cancel`).set(bearer(shop.token));
    expect(cancelDone.status).toBe(409);
  });
});

describe('applications', () => {
  async function queueFixture() {
    const shop = await register(owner('9000000001'));
    const workerA = await register(worker('9000000011', 'Meera'));
    const workerB = await register(worker('9000000012', 'Ravi'));
    const created = await postJob(shop.token);
    const first = await apply(workerA.token, created.body._id);
    await new Promise((resolve) => setTimeout(resolve, 15));
    const second = await apply(workerB.token, created.body._id);
    return { shop, workerA, workerB, jobId: created.body._id, first, second };
  }

  test('only the earliest applicant can be approved', async () => {
    const { shop, workerA, jobId, first, second } = await queueFixture();
    const tooSoon = await request(app)
      .patch(`/api/applications/${second.body._id}/approve`)
      .set(bearer(shop.token));
    expect(tooSoon.status).toBe(409);

    const hidden = await request(app).get(`/api/jobs/${jobId}/applications`).set(bearer(shop.token));
    expect(hidden.body.every((item) => item.worker.phone === undefined)).toBe(true);

    const approved = await request(app)
      .patch(`/api/applications/${first.body._id}/approve`)
      .set(bearer(shop.token));
    expect(approved.status).toBe(200);

    const job = await Job.findById(jobId);
    expect(job.status).toBe('filled');
    expect(String(job.assignedWorkerId)).toBe(String(workerA.user._id));

    const queue = await request(app).get(`/api/jobs/${jobId}/applications`).set(bearer(shop.token));
    const byId = new Map(queue.body.map((item) => [item._id, item]));
    expect(byId.get(first.body._id).status).toBe('approved');
    expect(byId.get(first.body._id).worker.phone).toBe('9000000011');
    expect(byId.get(second.body._id).status).toBe('rejected');
    expect(byId.get(second.body._id).worker.phone).toBeUndefined();

    const asWorker = await request(app).get(`/api/jobs/${jobId}`).set(bearer(workerA.token));
    expect(asWorker.body.owner.phone).toBe('9000000001');
    const feed = await request(app)
      .get('/api/jobs/nearby')
      .query({ lat: 12.9716, lng: 77.5946 })
      .set(bearer(workerA.token));
    expect(feed.body.map((item) => item._id)).not.toContain(jobId);
  });

  test('rejecting the first applicant lets the next one be approved', async () => {
    const { shop, workerB, jobId, first, second } = await queueFixture();
    const rejected = await request(app)
      .patch(`/api/applications/${first.body._id}/reject`)
      .set(bearer(shop.token));
    expect(rejected.status).toBe(200);

    const approved = await request(app)
      .patch(`/api/applications/${second.body._id}/approve`)
      .set(bearer(shop.token));
    expect(approved.status).toBe(200);
    const job = await Job.findById(jobId);
    expect(String(job.assignedWorkerId)).toBe(String(workerB.user._id));
  });

  test('withdrawing the first applicant lets the next one be approved', async () => {
    const { shop, workerA, workerB, jobId, first, second } = await queueFixture();
    const withdrawn = await request(app)
      .patch(`/api/applications/${first.body._id}/withdraw`)
      .set(bearer(workerA.token));
    expect(withdrawn.status).toBe(200);

    const approved = await request(app)
      .patch(`/api/applications/${second.body._id}/approve`)
      .set(bearer(shop.token));
    expect(approved.status).toBe(200);
    const job = await Job.findById(jobId);
    expect(String(job.assignedWorkerId)).toBe(String(workerB.user._id));
  });

  test('applying twice returns 409', async () => {
    const shop = await register(owner('9000000001'));
    const person = await register(worker('9000000011'));
    const created = await postJob(shop.token);
    expect((await apply(person.token, created.body._id)).status).toBe(201);
    expect((await apply(person.token, created.body._id)).status).toBe(409);
  });

  test('two simultaneous approvals assign only one worker', async () => {
    const { shop, workerA, jobId, first } = await queueFixture();
    const [left, right] = await Promise.all([
      request(app).patch(`/api/applications/${first.body._id}/approve`).set(bearer(shop.token)),
      request(app).patch(`/api/applications/${first.body._id}/approve`).set(bearer(shop.token)),
    ]);
    expect([left.status, right.status].sort((a, b) => a - b)).toEqual([200, 409]);
    const job = await Job.findById(jobId);
    expect(job.status).toBe('filled');
    expect(String(job.assignedWorkerId)).toBe(String(workerA.user._id));
    expect(await Application.countDocuments({ jobId, status: 'approved' })).toBe(1);
  });

  test('a worker is not approved for two overlapping jobs', async () => {
    const firstShop = await register(owner('9000000001'));
    const secondShop = await register(
      owner('9000000002', { shopName: 'Bilal Bakes', shopType: 'bakery' })
    );
    const person = await register(worker('9000000011'));
    const start = new Date(Date.now() + 72 * 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    const morning = await postJob(firstShop.token, { startTime: start.toISOString(), durationHours: 4 });
    const clash = await postJob(secondShop.token, {
      startTime: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
      durationHours: 2,
    });
    const later = await postJob(secondShop.token, {
      startTime: new Date(start.getTime() + 5 * 60 * 60 * 1000).toISOString(),
      durationHours: 2,
    });

    const firstApp = await apply(person.token, morning.body._id);
    const clashApp = await apply(person.token, clash.body._id);
    const laterApp = await apply(person.token, later.body._id);
    expect(
      (await request(app).patch(`/api/applications/${firstApp.body._id}/approve`).set(bearer(firstShop.token)))
        .status
    ).toBe(200);
    expect(
      (await request(app).patch(`/api/applications/${clashApp.body._id}/approve`).set(bearer(secondShop.token)))
        .status
    ).toBe(409);
    expect(
      (await request(app).patch(`/api/applications/${laterApp.body._id}/approve`).set(bearer(secondShop.token)))
        .status
    ).toBe(200);
  });

  test('an expired open job cannot be approved', async () => {
    const shop = await register(owner('9000000001'));
    const person = await register(worker('9000000011'));
    const created = await postJob(shop.token, { startTime: future(2) });
    const application = await apply(person.token, created.body._id);
    await Job.updateOne({ _id: created.body._id }, { startTime: new Date(Date.now() - 60 * 1000) });
    const res = await request(app)
      .patch(`/api/applications/${application.body._id}/approve`)
      .set(bearer(shop.token));
    expect(res.status).toBe(409);
    expect((await Job.findById(created.body._id)).status).toBe('open');
  });

  test('my applications lists the worker queue and shares the owner phone after approval', async () => {
    const shop = await register(owner('9000000001', { name: 'Asha' }));
    const person = await register(worker('9000000011'));
    const created = await postJob(shop.token);
    const application = await apply(person.token, created.body._id);
    const before = await request(app).get('/api/applications/mine').set(bearer(person.token));
    expect(before.body).toHaveLength(1);
    expect(before.body[0].job.owner.phone).toBeUndefined();

    await request(app).patch(`/api/applications/${application.body._id}/approve`).set(bearer(shop.token));
    const after = await request(app).get('/api/applications/mine').set(bearer(person.token));
    expect(after.body[0].status).toBe('approved');
    expect(after.body[0].job.owner.phone).toBe('9000000001');
    expect(after.body[0].job.owner.name).toBe('Asha');
  });
});
