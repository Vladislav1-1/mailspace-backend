const express = require('express');
const router = express.Router();
const { getAccessibleRooms, createRoom, deleteRoom } = require('../controllers/chatRoomController');
const { verifyToken } = require('../middleware/auth');

const isAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ error: 'Доступ запрещен', message: 'Только администратор может управлять комнатами' });
  }
};

router.get('/', getAccessibleRooms);
router.post('/', verifyToken, isAdmin, createRoom);
router.delete('/:slug', verifyToken, isAdmin, deleteRoom);

module.exports = router;