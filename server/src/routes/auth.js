const express = require('express');
const { asyncHandler } = require('../httpError');
const { requireAuth } = require('../middleware/auth');
const auth = require('../controllers/authController');

const router = express.Router();

router.post('/send-otp', asyncHandler(auth.sendOtp));
router.post('/register', asyncHandler(auth.register));
router.post('/login', asyncHandler(auth.login));
router.get('/me', requireAuth, auth.me);

module.exports = router;
