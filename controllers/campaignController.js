const { Campaign, Subscriber, Template, CampaignOpen } = require('../models');
const { sendBulkEmail } = require('../services/mailer');

const PRIORITY_BY_TYPE = {
  transactional: 'high',
  promo: 'normal',
  newsletter: 'low'
};

const dispatchCampaignEmails = async (campaign, io) => {
  const whereSub = { status: 'active' };
  if (campaign.authorEmail) {
    whereSub.authorEmail = campaign.authorEmail;
  }
  if (campaign.targetTag && campaign.targetTag !== 'all') {
    whereSub.tag = campaign.targetTag;
  }

  let subscribers = await Subscriber.findAll({ where: whereSub });
  if (subscribers.length === 0 && !campaign.authorEmail) {
    subscribers = await Subscriber.findAll({ where: { status: 'active' } });
  }

  let emailHtml = `<h1>${campaign.title}</h1><p>${campaign.subject}</p>`;
  let chosenTemplate = null;

  if (campaign.templateId) {
    chosenTemplate = await Template.findByPk(campaign.templateId);
  }
  if (!chosenTemplate && campaign.template) {
    chosenTemplate = await Template.findOne({ where: { title: campaign.template } });
  }

  if (chosenTemplate) {
    emailHtml = chosenTemplate.htmlContent
      .replace(/\{\{title\}\}/g, campaign.title)
      .replace(/\{\{subject\}\}/g, campaign.subject);
  }

  for (const sub of subscribers) {
    try {
      await sendBulkEmail({
        to: sub.email,
        subject: campaign.subject,
        html: emailHtml,
        campaignId: campaign.id,
        subscriberId: sub.id
      });
    } catch {}
  }

  await campaign.update({
    status: 'sent',
    recipientsCount: subscribers.length
  });

  if (io) {
    io.emit('campaigns_sync', {
      action: 'sent',
      message: `Рассылка "${campaign.title}" отправлена (${subscribers.length} получателям)`
    });
  }

  return subscribers.length;
};

const getAllCampaigns = async (req, res, next) => {
  try {
    const { status } = req.query;
    let queryOptions = {
      order: [['createdAt', 'DESC']]
    };

    if (status) {
      queryOptions.where = { status: status.toLowerCase() };
    }

    const campaigns = await Campaign.findAll(queryOptions);

    res.status(200).json({
      total: campaigns.length,
      data: campaigns
    });
  } catch (error) {
    next(error);
  }
};

const getCampaignById = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Некорректный ID', message: 'ID должен быть числом' });
    }

    const campaign = await Campaign.findByPk(id);

    if (!campaign) {
      return res.status(404).json({ error: 'Не найдено', message: `Рассылка с ID ${id} не найдена` });
    }

    res.status(200).json({ data: campaign });
  } catch (error) {
    next(error);
  }
};

const createCampaign = async (req, res, next) => {
  try {
    const { title, subject, templateId, template, campaignType, targetTag, actionType, scheduledDate, authorEmail } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Поле title обязательно' });
    }
    if (!subject || !subject.trim()) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Поле subject обязательно' });
    }

    const type = PRIORITY_BY_TYPE[campaignType] ? campaignType : 'promo';
    const derivedPriority = PRIORITY_BY_TYPE[type];
    const tag = targetTag || 'all';
    const ownerEmail = req.user ? req.user.email : authorEmail;

    const whereSub = { status: 'active' };
    if (ownerEmail) whereSub.authorEmail = ownerEmail;
    if (tag !== 'all') whereSub.tag = tag;
    const expectedRecipients = await Subscriber.count({ where: whereSub });

    let initialStatus = 'draft';
    if (actionType === 'schedule') {
      initialStatus = 'scheduled';
    } else if (actionType === 'send_now') {
      if (expectedRecipients === 0) {
        return res.status(400).json({
          error: 'Нет получателей',
          message: 'В выбранном сегменте нет подписанных контактов. Добавьте подписчиков или сохраните как черновик.'
        });
      }
      initialStatus = 'draft';
    }

    let templateTitle = template || 'Стандартный шаблон';
    if (templateId) {
      const tmpl = await Template.findByPk(templateId);
      if (tmpl) templateTitle = tmpl.title;
    }

    const newCampaign = await Campaign.create({
      title: title.trim(),
      subject: subject.trim(),
      templateId: templateId || null,
      template: templateTitle,
      campaignType: type,
      targetTag: tag,
      status: initialStatus,
      priority: derivedPriority,
      recipientsCount: expectedRecipients,
      openRate: 0.0,
      scheduledDate: initialStatus === 'scheduled' ? scheduledDate : null,
      authorEmail: ownerEmail || null
    });

    const io = req.app.get('io');

    if (actionType === 'send_now') {
      await dispatchCampaignEmails(newCampaign, io);
    } else if (io) {
      io.emit('campaigns_sync', {
        action: 'created',
        message: `Создана новая рассылка: "${newCampaign.title}"`
      });
    }

    res.status(201).json({
      message: actionType === 'send_now' ? 'Рассылка создана и отправлена' : 'Email-рассылка успешно создана',
      data: newCampaign
    });
  } catch (error) {
    next(error);
  }
};

const updateCampaign = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Некорректный ID', message: 'ID должен быть числом' });
    }

    const { title, subject, templateId, template, campaignType, targetTag, actionType, scheduledDate } = req.body;

    if (!title || !subject) {
      return res.status(400).json({ error: 'Ошибка валидации', message: 'Поля title и subject обязательны' });
    }

    const campaign = await Campaign.findByPk(id);
    if (!campaign) {
      return res.status(404).json({ error: 'Не найдено', message: `Рассылка с ID ${id} не найдена` });
    }

    const type = PRIORITY_BY_TYPE[campaignType] ? campaignType : campaign.campaignType;
    const derivedPriority = PRIORITY_BY_TYPE[type] || 'normal';
    const tag = targetTag || campaign.targetTag;

    const whereSub = { status: 'active' };
    if (campaign.authorEmail) whereSub.authorEmail = campaign.authorEmail;
    if (tag !== 'all') whereSub.tag = tag;
    const expectedRecipients = await Subscriber.count({ where: whereSub });

    let nextStatus = campaign.status;
    if (campaign.status !== 'sent') {
      if (actionType === 'schedule') nextStatus = 'scheduled';
      else if (actionType === 'draft') nextStatus = 'draft';
    }

    if (actionType === 'send_now' && expectedRecipients === 0) {
      return res.status(400).json({
        error: 'Нет получателей',
        message: 'В выбранном сегменте нет подписанных контактов для отправки.'
      });
    }

    let templateTitle = template || campaign.template;
    if (templateId) {
      const tmpl = await Template.findByPk(templateId);
      if (tmpl) templateTitle = tmpl.title;
    }

    await campaign.update({
      title: title.trim(),
      subject: subject.trim(),
      templateId: templateId !== undefined ? templateId : campaign.templateId,
      template: templateTitle,
      campaignType: type,
      targetTag: tag,
      status: nextStatus,
      priority: derivedPriority,
      recipientsCount: campaign.status === 'sent' ? campaign.recipientsCount : expectedRecipients,
      scheduledDate: nextStatus === 'scheduled' ? (scheduledDate || campaign.scheduledDate) : null
    });

    const io = req.app.get('io');

    if (actionType === 'send_now') {
      await dispatchCampaignEmails(campaign, io);
    } else if (io) {
      io.emit('campaigns_sync', {
        action: 'updated',
        message: `Обновлена рассылка: "${campaign.title}"`
      });
    }

    res.status(200).json({
      message: 'Email-рассылка успешно обновлена',
      data: campaign
    });
  } catch (error) {
    next(error);
  }
};

const deleteCampaign = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Некорректный ID', message: 'ID должен быть числом' });
    }

    const campaign = await Campaign.findByPk(id);
    if (!campaign) {
      return res.status(404).json({ error: 'Не найдено', message: `Рассылка с ID ${id} не найдена` });
    }

    const title = campaign.title;
    await CampaignOpen.destroy({ where: { campaignId: id } });
    await campaign.destroy();

    const io = req.app.get('io');
    if (io) {
      io.emit('campaigns_sync', {
        action: 'deleted',
        message: `Удалена рассылка: "${title}"`
      });
    }

    res.status(200).json({
      message: 'Рассылка успешно удалена',
      deletedId: id
    });
  } catch (error) {
    next(error);
  }
};

const sendCampaignNow = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const campaign = await Campaign.findByPk(id);

    if (!campaign) {
      return res.status(404).json({ error: 'Не найдено', message: 'Рассылка не найдена' });
    }

    const whereSub = { status: 'active' };
    if (campaign.authorEmail) whereSub.authorEmail = campaign.authorEmail;
    if (campaign.targetTag && campaign.targetTag !== 'all') whereSub.tag = campaign.targetTag;

    const count = await Subscriber.count({ where: whereSub });
    if (count === 0) {
      return res.status(400).json({
        error: 'Нет получателей',
        message: 'В целевом сегменте нет подписанных контактов.'
      });
    }

    const io = req.app.get('io');
    const sentCount = await dispatchCampaignEmails(campaign, io);

    res.status(200).json({
      message: `Рассылка успешно отправлена (${sentCount} адресатов)`,
      data: campaign
    });
  } catch (error) {
    next(error);
  }
};

const trackOpen = async (req, res) => {
  try {
    const campaignId = parseInt(req.params.campaignId, 10);
    const subscriberId = parseInt(req.params.subscriberId, 10) || 0;

    if (!isNaN(campaignId)) {
      const campaign = await Campaign.findByPk(campaignId);
      if (campaign && campaign.status === 'sent' && subscriberId > 0) {
        const existingOpen = await CampaignOpen.findOne({
          where: { campaignId, subscriberId }
        });

        if (!existingOpen) {
          await CampaignOpen.create({ campaignId, subscriberId });
          const uniqueOpens = await CampaignOpen.count({ where: { campaignId } });
          const totalRecipients = Number(campaign.recipientsCount) || 1;
          const exactRate = Math.min(100, Math.round((uniqueOpens / totalRecipients) * 1000) / 10);

          await campaign.update({ openRate: exactRate });

          const io = req.app.get('io');
          if (io) {
            io.emit('campaigns_sync', {
              action: 'open_tracked',
              message: `Новое уникальное открытие "${campaign.title}" (${exactRate}%)`
            });
          }
        }
      }
    }
  } catch {}

  const pixel = Buffer.from(
    'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    'base64'
  );
  res.writeHead(200, {
    'Content-Type': 'image/gif',
    'Content-Length': pixel.length,
    'Cache-Control': 'no-store, no-cache, must-revalidate, private'
  });
  res.end(pixel);
};

module.exports = {
  getAllCampaigns,
  getCampaignById,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  sendCampaignNow,
  trackOpen,
  dispatchCampaignEmails
};