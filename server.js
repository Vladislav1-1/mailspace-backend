require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');

const { sequelize } = require('./models');
const ChatMessage = require('./models/ChatMessage');
const ChatRoom = require('./models/ChatRoom');
const campaignRoutes = require('./routes/campaignRoutes');
const authRoutes = require('./routes/authRoutes');
const campaignMongoRoutes = require('./routes/campaignMongoRoutes');
const chatRoomRoutes = require('./routes/chatRoomRoutes');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  }
});

app.set('io', io);

const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mailspace_mongo')
  .then(() => console.log('MongoDB connected successfully'))
  .catch((err) => console.error('MongoDB connection error:', err));

sequelize.sync({ alter: true })
  .then(() => console.log('PostgreSQL synchronized successfully'))
  .catch((err) => console.error('PostgreSQL sync error:', err));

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
    realtime: 'Socket.IO enabled'
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

app.use('/api/campaigns', campaignRoutes);
app.use('/auth', authRoutes);
app.use('/api/mongo/campaigns', campaignMongoRoutes);
app.use('/api/chat-rooms', chatRoomRoutes);

io.on('connection', (socket) => {
  const username = socket.handshake.auth?.username || 'Гость';
  const userRole = socket.handshake.auth?.role || 'guest';
  socket.username = username;
  socket.userRole = userRole;

  console.log(`Подключился: ${socket.username} (${socket.id})`);
  io.emit('online_count', io.sockets.sockets.size);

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

    socket.emit('online_count', io.sockets.sockets.size);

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
    console.log(`Отключился: ${socket.username} (${socket.id})`);
    io.emit('online_count', io.sockets.sockets.size);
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