// No test may send a real email.
jest.mock('../src/lib/email', () => ({ sendOtpEmail: jest.fn().mockResolvedValue(undefined) }));

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../src/models/User');
const Job = require('../src/models/Job');
const Application = require('../src/models/Application');
const Otp = require('../src/models/Otp');
const { sendOtpEmail } = require('../src/lib/email');

let mongo;

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret';
  process.env.CLIENT_URL = 'http://localhost:5173';
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([
    User.createIndexes(),
    Job.createIndexes(),
    Application.createIndexes(),
    Otp.createIndexes(),
  ]);
});

afterEach(async () => {
  sendOtpEmail.mockClear();
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});
