const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema({
  room: {
    type: String,
    required: true,
    trim: true
  },
  sender: {
    type: String,
    required: true
  },
  role: {
    type: String,
    default: 'guest'
  },
  text: {
    type: String,
    required: true
  },
  replyTo: {
    messageId: { type: String, default: null },
    sender: { type: String, default: null },
    text: { type: String, default: null }
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

module.exports = ChatMessage;