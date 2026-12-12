const { Op } = require('sequelize');
const jwt = require('jsonwebtoken');
const { Template } = require('../models');

const getOptionalUser = (req) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
};

const getAllTemplates = async (req, res, next) => {
  try {
    const user = getOptionalUser(req);
    let whereCondition;

    if (!user) {
      whereCondition = {
        [Op.or]: [{ isSystem: true }, { isPublic: true }]
      };
    } else if (user.role === 'admin') {
      whereCondition = {};
    } else {
      whereCondition = {
        [Op.or]: [
          { isSystem: true },
          { isPublic: true },
          { authorEmail: user.email }
        ]
      };
    }

    const templates = await Template.findAll({
      where: whereCondition,
      order: [['isSystem', 'DESC'], ['createdAt', 'DESC']]
    });

    const sanitized = templates.map((t) => {
      const obj = t.toJSON();
      const isOwner = user && obj.authorEmail === user.email;
      return {
        id: obj.id,
        slug: obj.slug,
        title: obj.title,
        category: obj.category,
        htmlContent: obj.htmlContent,
        isPublic: obj.isPublic,
        isSystem: obj.isSystem,
        authorName: obj.authorName || (obj.isSystem ? 'MailSpace' : 'Пользователь'),
        isMine: Boolean(isOwner),
        createdAt: obj.createdAt
      };
    });

    res.status(200).json({ data: sanitized });
  } catch (error) {
    next(error);
  }
};

const createTemplate = async (req, res, next) => {
  try {
    const { title, category, htmlContent, isPublic } = req.body;

    if (!title || !title.trim() || !htmlContent || !htmlContent.trim()) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Название и HTML-код шаблона обязательны' });
    }

    const authorName = req.user.username || req.user.email.split('@')[0];

    const newTemplate = await Template.create({
      title: title.trim(),
      category: category || 'marketing',
      htmlContent,
      isPublic: Boolean(isPublic),
      isSystem: false,
      authorName,
      authorEmail: req.user.email
    });

    res.status(201).json({ message: 'Шаблон успешно создан', data: newTemplate });
  } catch (error) {
    next(error);
  }
};

const updateTemplate = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, category, htmlContent, isPublic } = req.body;

    const template = await Template.findByPk(id);
    if (!template) {
      return res.status(404).json({ error: 'Не найдено', message: 'Шаблон не найден' });
    }

    if (template.isSystem) {
      return res.status(403).json({ error: 'Запрещено', message: 'Системные шаблоны нельзя изменять' });
    }

    if (req.user.role !== 'admin' && template.authorEmail !== req.user.email) {
      return res.status(403).json({ error: 'Доступ запрещен', message: 'Вы можете редактировать только свои шаблоны' });
    }

    await template.update({
      title: title ? title.trim() : template.title,
      category: category || template.category,
      htmlContent: htmlContent || template.htmlContent,
      isPublic: isPublic !== undefined ? Boolean(isPublic) : template.isPublic
    });

    res.status(200).json({ message: 'Шаблон успешно обновлен', data: template });
  } catch (error) {
    next(error);
  }
};

const deleteTemplate = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const template = await Template.findByPk(id);

    if (!template) {
      return res.status(404).json({ error: 'Не найдено', message: 'Шаблон не найден' });
    }

    if (template.isSystem) {
      return res.status(403).json({ error: 'Запрещено', message: 'Системные шаблоны нельзя удалять' });
    }

    if (req.user.role !== 'admin' && template.authorEmail !== req.user.email) {
      return res.status(403).json({ error: 'Доступ запрещен', message: 'Вы можете удалять только свои шаблоны' });
    }

    await template.destroy();
    res.status(200).json({ message: 'Шаблон удален', deletedId: id });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate
};