const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { User } = require('../models');

const ADMIN_KEY = process.env.ADMIN_SECRET_KEY || 'mailspace_admin_2026';

const getAuthStatus = async (req, res, next) => {
  try {
    const count = await User.count();
    res.status(200).json({ hasUsers: count > 0 });
  } catch (error) {
    next(error);
  }
};

const register = async (req, res, next) => {
  try {
    const { username, email, password, role, adminKey } = req.body;

    if (!username || !username.trim() || !email || !password) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Имя пользователя, email и пароль обязательны' });
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim();

    if (cleanUsername.length < 2 || cleanUsername.length > 30) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Имя пользователя должно быть от 2 до 30 символов' });
    }

    const existingUser = await User.findOne({
      where: {
        [Op.or]: [{ email: cleanEmail }, { username: cleanUsername }]
      }
    });

    if (existingUser) {
      return res.status(400).json({ error: 'Ошибка', message: 'Пользователь с таким email или ником уже существует' });
    }

    const userCount = await User.count();
    let assignedRole = 'user';

    if (userCount === 0) {
      assignedRole = 'admin';
    } else if (role === 'admin') {
      if (adminKey !== ADMIN_KEY) {
        return res.status(403).json({ error: 'Доступ запрещен', message: 'Неверный секретный ключ администратора' });
      }
      assignedRole = 'admin';
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      role: assignedRole
    });

    res.status(201).json({
      message: 'Пользователь успешно зарегистрирован',
      data: { id: newUser.id, username: newUser.username, email: newUser.email, role: newUser.role }
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const identifier = (req.body.login || req.body.email || '').trim();
    const { password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Укажите логин/email и пароль' });
    }

    const user = await User.findOne({
      where: {
        [Op.or]: [{ email: identifier }, { username: identifier }]
      }
    });

    if (!user) {
      return res.status(401).json({ error: 'Ошибка входа', message: 'Неверные учетные данные или пароль' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Ошибка входа', message: 'Неверные учетные данные или пароль' });
    }

    const displayUsername = user.username || user.email.split('@')[0];

    const token = jwt.sign(
      { id: user.id, username: displayUsername, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.status(200).json({
      message: 'Успешный вход в систему',
      token
    });
  } catch (error) {
    next(error);
  }
};

const getProfile = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ['id', 'username', 'email', 'role', 'createdAt']
    });

    if (!user) {
      return res.status(404).json({ error: 'Не найдено', message: 'Пользователь не найден' });
    }

    const profileData = {
      id: user.id,
      username: user.username || user.email.split('@')[0],
      email: user.email,
      role: user.role,
      createdAt: user.createdAt
    };

    if (user.role === 'admin') {
      profileData.adminKey = ADMIN_KEY;
    }

    res.status(200).json({ profile: profileData });
  } catch (error) {
    next(error);
  }
};

module.exports = { getAuthStatus, register, login, getProfile };