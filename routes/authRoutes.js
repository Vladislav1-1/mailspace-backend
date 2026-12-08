const express = require('express');
const router = express.Router();
const {
  getAuthStatus,
  sendRegistrationCode,
  verifyCodeAndRegister,
  login,
  getProfile
} = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');

router.get('/status', getAuthStatus);
router.post('/send-code', sendRegistrationCode);
router.post('/verify-register', verifyCodeAndRegister);
router.post('/login', login);
router.get('/profile', verifyToken, getProfile);

module.exports = router;