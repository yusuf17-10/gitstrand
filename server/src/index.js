require('dotenv').config();

const app = require('./app');
const { connectDb } = require('./db');
const User = require('./models/User');
const Job = require('./models/Job');
const Application = require('./models/Application');
const Otp = require('./models/Otp');

const port = process.env.PORT || 5000;

connectDb(process.env.MONGO_URI)
  .then(async () => {
    await Promise.all([
      User.createIndexes(),
      Job.createIndexes(),
      Application.createIndexes(),
      Otp.createIndexes(),
    ]);
    app.listen(port, () => {
      console.log(`API listening on http://localhost:${port}`);
    });
  })
  .catch((err) => {
    console.error('Could not start API. Is MongoDB running?');
    console.error(err.message);
    process.exit(1);
  });
