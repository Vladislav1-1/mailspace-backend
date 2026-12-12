const { Subscriber } = require('../models');

const normalizeTag = (val) => {
  const s = (val || '').toString().trim().toLowerCase();
  if (s === 'vip' || s.includes('vip')) return 'vip';
  if (s === 'newsletter' || s.includes('новост')) return 'newsletter';
  if (s === 'partners' || s.includes('партн')) return 'partners';
  return 'clients';
};

const normalizeStatus = (val) => {
  const s = (val || '').toString().trim().toLowerCase();
  if (s === 'unsubscribed' || s.includes('отпис')) return 'unsubscribed';
  return 'active';
};

const getAllSubscribers = async (req, res, next) => {
  try {
    const subscribers = await Subscriber.findAll({
      where: { authorEmail: req.user.email },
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
      tag: normalizeTag(tag),
      status: normalizeStatus(status),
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
      const tag = normalizeTag(row.tag);
      const status = normalizeStatus(row.status);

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
    res.status(400).json({ error: 'Ошибка импорта', message: error.message });
  }
};

const bulkDeleteSubscribers = async (req, res, next) => {
  try {
    const { ids, onlyUnsubscribed } = req.body;
    const baseWhere = { authorEmail: req.user.email };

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

    if (sub.authorEmail !== req.user.email) {
      return res.status(403).json({ error: 'Доступ запрещен' });
    }

    await sub.update({
      name: name ? name.trim() : sub.name,
      email: email ? email.trim().toLowerCase() : sub.email,
      tag: tag ? normalizeTag(tag) : sub.tag,
      status: status ? normalizeStatus(status) : sub.status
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

    if (sub.authorEmail !== req.user.email) {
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