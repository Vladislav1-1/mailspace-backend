const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { User, VerificationCode } = require('../models');
const { sendVerificationEmail } = require('../services/mailer');

const ADMIN_KEY = process.env.ADMIN_SECRET_KEY || 'mailspace_admin_2026';

const getAuthStatus = async (req, res, next) => {
  try {
    const count = await User.count();
    res.status(200).json({ hasUsers: count > 0 });
  } catch (error) {
    next(error);
  }
};

const sendRegistrationCode = async (req, res, next) => {
  try {
    const { username, email, password, role, adminKey } = req.body;

    if (!username || !username.trim() || !email || !email.trim() || !password) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Заполните никнейм, email и пароль' });
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanUsername.length < 2 || cleanUsername.length > 30) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Никнейм должен быть от 2 до 30 символов' });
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
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const pendingPayload = JSON.stringify({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      role: assignedRole
    });

    await VerificationCode.destroy({ where: { email: cleanEmail } });
    await VerificationCode.create({
      email: cleanEmail,
      code,
      payload: pendingPayload,
      expiresAt
    });

    try {
      await sendVerificationEmail(cleanEmail, code);
    } catch (mailError) {
      return res.status(500).json({
        error: 'Почтовая служба недоступна',
        message: 'Не удалось доставить письмо с кодом. Проверьте запуск Mailpit.'
      });
    }

    res.status(200).json({
      message: 'Код подтверждения отправлен на вашу почту',
      email: cleanEmail
    });
  } catch (error) {
    next(error);
  }
};

const verifyCodeAndRegister = async (req, res, next) => {
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Укажите email и 6-значный код' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.toString().trim();

    const record = await VerificationCode.findOne({
      where: {
        email: cleanEmail,
        code: cleanCode
      }
    });

    if (!record) {
      return res.status(400).json({ error: 'Неверный код', message: 'Введен неверный код подтверждения' });
    }

    if (new Date() > new Date(record.expiresAt)) {
      await record.destroy();
      return res.status(400).json({ error: 'Код просрочен', message: 'Срок действия кода истек. Запросите новый.' });
    }

    const userData = JSON.parse(record.payload);

    const newUser = await User.create({
      username: userData.username,
      email: userData.email,
      passwordHash: userData.passwordHash,
      role: userData.role
    });

    await record.destroy();

    const token = jwt.sign(
      { id: newUser.id, username: newUser.username, email: newUser.email, role: newUser.role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.status(201).json({
      message: 'Регистрация успешно подтверждена',
      token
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
        [Op.or]: [{ email: identifier.toLowerCase() }, { username: identifier }]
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

module.exports = {
  getAuthStatus,
  sendRegistrationCode,
  verifyCodeAndRegister,
  login,
  getProfile
};