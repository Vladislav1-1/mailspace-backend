const express = require('express');
const router = express.Router();
const { getAuthStatus, register, login, getProfile } = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');

router.get('/status', getAuthStatus);
router.post('/register', register);
router.post('/login', login);
router.get('/profile', verifyToken, getProfile);

module.exports = router;