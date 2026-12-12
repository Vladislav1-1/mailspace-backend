require('dotenv').config();
const helmet = require('helmet');
const http = require('http');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');

const { sequelize, Template, Campaign } = require('./models');
const ChatMessage = require('./models/ChatMessage');
const ChatRoom = require('./models/ChatRoom');
const { dispatchCampaignEmails } = require('./controllers/campaignController');

const campaignRoutes = require('./routes/campaignRoutes');
const authRoutes = require('./routes/authRoutes');
const templateRoutes = require('./routes/templateRoutes');
const subscriberRoutes = require('./routes/subscriberRoutes');
const campaignMongoRoutes = require('./routes/campaignMongoRoutes');
const chatRoomRoutes = require('./routes/chatRoomRoutes');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  },
  pingInterval: 5000,
  pingTimeout: 5000
});

app.set('io', io);

const getOnlineCount = () => {
  const uniqueUsers = new Set();
  for (const [, s] of io.sockets.sockets) {
    if (s.username) {
      uniqueUsers.add(s.username);
    }
  }
  return uniqueUsers.size;
};

const seedSystemTemplates = async () => {
  const defaults = [
    {
      slug: 'default_template',
      title: 'Стандартный шаблон',
      category: 'general',
      htmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff;"><h2 style="color: #1e293b; margin-bottom: 12px;">{{title}}</h2><p style="color: #475569; font-size: 15px; line-height: 1.6;">{{subject}}</p><hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" /><p style="font-size: 12px; color: #94a3b8;">Отправлено через платформу MailSpace</p></div>',
      isPublic: true,
      isSystem: true,
      authorEmail: 'system@mailspace.com'
    },
    {
      slug: 'promo_sale',
      title: 'Рекламная распродажа',
      category: 'marketing',
      htmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #eef2ff; padding: 24px; border-radius: 12px;"><div style="background: #4338ca; color: #ffffff; padding: 20px; border-radius: 8px; text-align: center;"><h1 style="margin: 0; font-size: 24px;">{{title}}</h1></div><div style="background: #ffffff; padding: 20px; border-radius: 8px; margin-top: 16px;"><p style="font-size: 16px; color: #0f172a; line-height: 1.5;">{{subject}}</p><div style="text-align: center; margin-top: 20px;"><span style="display: inline-block; background: #4338ca; color: #ffffff; padding: 12px 24px; border-radius: 6px; font-weight: bold;">Воспользоваться предложением</span></div></div></div>',
      isPublic: true,
      isSystem: true,
      authorEmail: 'system@mailspace.com'
    },
    {
      slug: 'digest_news',
      title: 'Новостной дайджест',
      category: 'digest',
      htmlContent: '<div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px;"><span style="font-size: 11px; text-transform: uppercase; color: #4338ca; font-weight: bold;">Еженедельный выпуск</span><h1 style="color: #0f172a; margin: 8px 0 16px;">{{title}}</h1><p style="font-size: 15px; color: #334155; line-height: 1.7;">{{subject}}</p></div>',
      isPublic: true,
      isSystem: true,
      authorEmail: 'system@mailspace.com'
    },
    {
      slug: 'survey_feedback',
      title: 'Опрос клиентов',
      category: 'survey',
      htmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 2px solid #10b981; border-radius: 12px; background: #ffffff;"><h2 style="color: #047857; margin-top: 0;">{{title}}</h2><p style="color: #334155; font-size: 15px;">{{subject}}</p><p style="background: #ecfdf5; padding: 12px; border-radius: 6px; color: #065f46; font-size: 13px;">Ваше мнение помогает сделать наш сервис лучше!</p></div>',
      isPublic: true,
      isSystem: true,
      authorEmail: 'system@mailspace.com'
    },
    {
      slug: 'service_notice',
      title: 'Сервисное оповещение',
      category: 'service',
      htmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border-left: 4px solid #dc2626; background: #fef2f2; border-radius: 6px;"><h2 style="color: #991b1b; margin-top: 0;">{{title}}</h2><p style="color: #7f1d1d; font-size: 14px; line-height: 1.6;">{{subject}}</p></div>',
      isPublic: true,
      isSystem: true,
      authorEmail: 'system@mailspace.com'
    }
  ];

  for (const item of defaults) {
    const exists = await Template.findOne({ where: { slug: item.slug } });
    if (!exists) {
      await Template.create(item);
    }
  }
};

const PORT = process.env.PORT || 3000;

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors());
app.use(express.json({ limit: '5mb' }));

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mailspace_mongo')
  .then(() => console.log('MongoDB connected successfully'))
  .catch((err) => console.error('MongoDB connection error:', err));

sequelize.sync({ alter: true })
  .then(async () => {
    console.log('PostgreSQL synchronized successfully');
    try {
      await sequelize.query('ALTER TABLE "Subscribers" DROP CONSTRAINT IF EXISTS "Subscribers_email_key";');
    } catch {}
    await seedSystemTemplates();
  })
  .catch((err) => console.error('PostgreSQL sync error:', err));

setInterval(async () => {
  try {
    const scheduled = await Campaign.findAll({
      where: {
        status: 'scheduled',
        scheduledDate: { [Op.ne]: null }
      }
    });
    const now = new Date();
    for (const camp of scheduled) {
      const schedTime = new Date(camp.scheduledDate);
      if (!isNaN(schedTime.getTime()) && schedTime <= now) {
        await dispatchCampaignEmails(camp, io);
      }
    }
  } catch {}
}, 15000);

const logsDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

app.use((req, res, next) => {
  const logLine = `[${new Date().toISOString()}] ${req.method} ${req.url}\n`;
  console.log(logLine.trim());
  fs.appendFile(path.join(logsDir, 'server.log'), logLine, () => {});
  next();
});

app.get('/', (req, res) => {
  res.json({
    project: 'MailSpace Backend',
    databases: ['PostgreSQL', 'MongoDB'],
    realtime: 'Socket.IO enabled',
    modules: ['Campaigns', 'Templates', 'Subscribers', 'SupportChat']
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

app.use('/auth', authRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/subscribers', subscriberRoutes);
app.use('/api/mongo/campaigns', campaignMongoRoutes);
app.use('/api/chat-rooms', chatRoomRoutes);

io.on('connection', (socket) => {
  const username = socket.handshake.auth?.username || 'Гость';
  const userRole = socket.handshake.auth?.role || 'guest';
  socket.username = username;
  socket.userRole = userRole;

  io.emit('online_count', getOnlineCount());

  socket.on('join_room', async (roomSlug) => {
    const roomDoc = await ChatRoom.findOne({ slug: roomSlug });
    if (roomDoc && socket.userRole !== 'admin' && !roomDoc.allowedRoles.includes(socket.userRole)) {
      socket.emit('room_error', { message: 'Нет доступа к этой комнате' });
      return;
    }

    try {
      const history = await ChatMessage.find({ room: roomSlug }).sort({ createdAt: 1 }).limit(50);
      socket.emit('chat_history', history);
    } catch {
      socket.emit('chat_history', []);
    }

    socket.emit('online_count', getOnlineCount());

    if (socket.currentRoom === roomSlug) {
      return;
    }

    if (socket.currentRoom) {
      socket.leave(socket.currentRoom);
      socket.to(socket.currentRoom).emit('system_message', {
        text: `${socket.username} покинул(а) комнату`
      });
    }

    socket.join(roomSlug);
    socket.currentRoom = roomSlug;

    socket.to(roomSlug).emit('system_message', {
      text: `${socket.username} присоединился(ась) к комнате`
    });
  });

  socket.on('send_message', async ({ room, text, replyTo }) => {
    if (!text || !text.trim() || !room) return;

    try {
      const roomDoc = await ChatRoom.findOne({ slug: room });
      if (roomDoc && socket.userRole !== 'admin' && !roomDoc.allowedRoles.includes(socket.userRole)) {
        return;
      }

      const savedMessage = await ChatMessage.create({
        room,
        sender: socket.username,
        role: socket.userRole,
        text: text.trim(),
        replyTo: replyTo || null
      });

      io.to(room).emit('receive_message', savedMessage);

      const lowerText = text.toLowerCase();
      for (const [, clientSocket] of io.sockets.sockets) {
        if (clientSocket.username === socket.username) continue;

        const hasAccess = !roomDoc || clientSocket.userRole === 'admin' || roomDoc.allowedRoles.includes(clientSocket.userRole);
        if (!hasAccess) continue;

        const targetNick = `@${clientSocket.username.toLowerCase()}`;
        const isMentioned = lowerText.includes(targetNick);
        const isReplied = replyTo && replyTo.sender === clientSocket.username;

        if (isMentioned || isReplied) {
          clientSocket.emit('chat_mention_notification', {
            room,
            roomName: roomDoc ? roomDoc.name : room,
            message: savedMessage
          });
        }
      }
    } catch (err) {
      console.error('Ошибка сохранения сообщения:', err);
    }
  });

  socket.on('delete_message', async ({ messageId, room }) => {
    if (socket.userRole !== 'admin') return;

    try {
      await ChatMessage.findByIdAndDelete(messageId);
      io.to(room).emit('message_deleted', { messageId });
    } catch (err) {
      console.error('Ошибка удаления сообщения:', err);
    }
  });

  socket.on('typing', ({ room }) => {
    socket.to(room).emit('user_typing', { username: socket.username });
  });

  socket.on('stop_typing', ({ room }) => {
    socket.to(room).emit('user_stop_typing', { username: socket.username });
  });

  socket.on('disconnect', () => {
    io.emit('online_count', getOnlineCount());
    if (socket.currentRoom) {
      socket.to(socket.currentRoom).emit('system_message', {
        text: `${socket.username} вышел(ла) из сети`
      });
    }
  });
});

app.use((req, res, next) => {
  res.status(404).json({
    error: 'Маршрут не найден',
    message: `Путь ${req.originalUrl} отсутствует на сервере`
  });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: 'Внутренняя ошибка сервера',
    message: err.message || 'Ошибка сервера'
  });
});

server.listen(PORT, () => {
  console.log(`Сервер MailSpace запущен на порту ${PORT}`);
});