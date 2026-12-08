const { Subscriber } = require('../models');

const getAllSubscribers = async (req, res, next) => {
  try {
    let whereClause = {};
    if (req.user.role !== 'admin') {
      whereClause.authorEmail = req.user.email;
    }

    const subscribers = await Subscriber.findAll({
      where: whereClause,
      order: [['createdAt', 'DESC']]
    });

    res.status(200).json({ data: subscribers });
  } catch (error) {
    next(error);
  }
};

const createSubscriber = async (req, res, next) => {
  try {
    const { name, email, tag, status } = req.body;

    if (!name || !name.trim() || !email || !email.trim()) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Имя и email обязательны' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = await Subscriber.findOne({
      where: { email: cleanEmail, authorEmail: req.user.email }
    });
    if (existing) {
      return res.status(400).json({ error: 'Дубликат', message: 'Подписчик с таким адресом уже есть в вашем списке' });
    }

    const newSub = await Subscriber.create({
      name: name.trim(),
      email: cleanEmail,
      tag: tag || 'clients',
      status: status || 'active',
      authorEmail: req.user.email
    });

    res.status(201).json({ message: 'Подписчик добавлен', data: newSub });
  } catch (error) {
    next(error);
  }
};

const bulkImportSubscribers = async (req, res, next) => {
  try {
    const { subscribers } = req.body;

    if (!Array.isArray(subscribers) || subscribers.length === 0) {
      return res.status(400).json({ error: 'Ошибка импорта', message: 'Файл не содержит данных' });
    }

    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (const row of subscribers) {
      const rawEmail = (row.email || '').toString().trim().toLowerCase();
      const rawName = (row.name || '').toString().trim();

      if (!rawEmail || !rawEmail.includes('@')) {
        skipped++;
        continue;
      }

      const name = rawName || rawEmail.split('@')[0];
      const tag = (row.tag || 'clients').toString().trim().toLowerCase();
      const rawStatus = (row.status || 'active').toString().trim().toLowerCase();
      const status = (rawStatus === 'unsubscribed' || rawStatus === 'отписан') ? 'unsubscribed' : 'active';

      const existing = await Subscriber.findOne({
        where: { email: rawEmail, authorEmail: req.user.email }
      });

      if (existing) {
        await existing.update({ name, tag, status });
        updated++;
      } else {
        await Subscriber.create({
          name,
          email: rawEmail,
          tag,
          status,
          authorEmail: req.user.email
        });
        added++;
      }
    }

    res.status(200).json({
      message: `Импорт завершен: добавлено ${added}, обновлено ${updated}, пропущено ${skipped}`,
      stats: { added, updated, skipped }
    });
  } catch (error) {
    next(error);
  }
};

const bulkDeleteSubscribers = async (req, res, next) => {
  try {
    const { ids, onlyUnsubscribed } = req.body;
    const baseWhere = req.user.role === 'admin' ? {} : { authorEmail: req.user.email };

    if (onlyUnsubscribed) {
      const count = await Subscriber.destroy({
        where: { ...baseWhere, status: 'unsubscribed' }
      });
      return res.status(200).json({ message: `Удалено отписанных контактов: ${count}`, deletedCount: count });
    }

    if (Array.isArray(ids) && ids.length > 0) {
      const count = await Subscriber.destroy({
        where: { ...baseWhere, id: ids }
      });
      return res.status(200).json({ message: `Удалено выбранных контактов: ${count}`, deletedCount: count });
    }

    res.status(400).json({ error: 'Ошибка', message: 'Не указаны контакты для удаления' });
  } catch (error) {
    next(error);
  }
};

const updateSubscriber = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, email, tag, status } = req.body;

    const sub = await Subscriber.findByPk(id);
    if (!sub) {
      return res.status(404).json({ error: 'Не найдено', message: 'Подписчик не найден' });
    }

    if (req.user.role !== 'admin' && sub.authorEmail !== req.user.email) {
      return res.status(403).json({ error: 'Доступ запрещен' });
    }

    await sub.update({
      name: name ? name.trim() : sub.name,
      email: email ? email.trim().toLowerCase() : sub.email,
      tag: tag || sub.tag,
      status: status || sub.status
    });

    res.status(200).json({ message: 'Данные подписчика обновлены', data: sub });
  } catch (error) {
    next(error);
  }
};

const deleteSubscriber = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const sub = await Subscriber.findByPk(id);

    if (!sub) {
      return res.status(404).json({ error: 'Не найдено', message: 'Подписчик не найден' });
    }

    if (req.user.role !== 'admin' && sub.authorEmail !== req.user.email) {
      return res.status(403).json({ error: 'Доступ запрещен' });
    }

    await sub.destroy();
    res.status(200).json({ message: 'Подписчик удален', deletedId: id });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllSubscribers,
  createSubscriber,
  bulkImportSubscribers,
  bulkDeleteSubscribers,
  updateSubscriber,
  deleteSubscriber
};