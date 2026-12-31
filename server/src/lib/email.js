const nodemailer = require('nodemailer');

const SUBJECTS = {
  signup: 'Your GigStrand verification code',
};

let transporter;

function getTransporter() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    const err = new Error('GMAIL_USER and GMAIL_APP_PASSWORD are required');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
      // Fail quickly instead of hanging until Vercel stops the function.
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 8000,
    });
  }
  return transporter;
}

// Callers must await this: Vercel can freeze the function once a response is sent.
async function sendOtpEmail({ to, code, purpose, expiresInMinutes }) {
  await getTransporter().sendMail({
    from: { name: 'GigStrand', address: process.env.GMAIL_USER },
    to,
    subject: SUBJECTS[purpose] || 'Your GigStrand code',
    text: [
      `Your GigStrand code is ${code}.`,
      `It expires in ${expiresInMinutes} minutes and can be used once.`,
      'If you did not ask for this code, you can ignore this email.',
    ].join('\n\n'),
  });
}

module.exports = { sendOtpEmail };
