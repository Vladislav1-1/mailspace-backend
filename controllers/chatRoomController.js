const jwt = require('jsonwebtoken');
const ChatRoom = require('../models/ChatRoom');
const ChatMessage = require('../models/ChatMessage');

const DEFAULT_ROOMS = [
  { slug: 'general', name: 'Общий зал', allowedRoles: ['admin', 'user', 'guest'], createdBy: 'system' },
  { slug: 'support', name: 'Техподдержка', allowedRoles: ['admin', 'user', 'guest'], createdBy: 'system' },
  { slug: 'templates', name: 'Обсуждение шаблонов', allowedRoles: ['admin', 'user'], createdBy: 'system' }
];

const ensureDefaultRooms = async () => {
  const count = await ChatRoom.countDocuments();
  if (count === 0) {
    await ChatRoom.insertMany(DEFAULT_ROOMS);
  }
};

const getAccessibleRooms = async (req, res, next) => {
  try {
    await ensureDefaultRooms();

    let userRole = 'guest';
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userRole = decoded.role || 'user';
      } catch {
        userRole = 'guest';
      }
    }

    const allRooms = await ChatRoom.find().sort({ createdAt: 1 });
    const filtered = userRole === 'admin'
      ? allRooms
      : allRooms.filter((r) => r.allowedRoles.includes(userRole));

    res.status(200).json({ data: filtered });
  } catch (error) {
    next(error);
  }
};

const createRoom = async (req, res, next) => {
  try {
    const { name, allowUsers, allowGuests } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Введите название комнаты' });
    }

    const allowedRoles = ['admin'];
    if (allowUsers) allowedRoles.push('user');
    if (allowGuests) allowedRoles.push('guest');

    const slug = `room_${Date.now()}`;

    const newRoom = await ChatRoom.create({
      slug,
      name: name.trim(),
      allowedRoles,
      createdBy: req.user.username || req.user.email
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('rooms_updated', { action: 'created', room: newRoom });
    }

    res.status(201).json({ message: 'Комната создана', data: newRoom });
  } catch (error) {
    next(error);
  }
};

const deleteRoom = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const totalCount = await ChatRoom.countDocuments();

    if (totalCount <= 1) {
      return res.status(400).json({ error: 'Запрещено', message: 'Нельзя удалить последнюю оставшуюся комнату' });
    }

    const deleted = await ChatRoom.findOneAndDelete({ slug });
    if (!deleted) {
      return res.status(404).json({ error: 'Не найдено', message: 'Комната не найдена' });
    }

    await ChatMessage.deleteMany({ room: slug });

    const io = req.app.get('io');
    if (io) {
      io.emit('rooms_updated', { action: 'deleted', deletedSlug: slug });
    }

    res.status(200).json({ message: 'Комната удалена', deletedSlug: slug });
  } catch (error) {
    next(error);
  }
};

module.exports = { getAccessibleRooms, createRoom, deleteRoom };