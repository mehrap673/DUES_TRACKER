import mongoose from 'mongoose';

const conversationLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  query: { type: String, required: true },
  response: { type: String },
  intent: { type: String }, // Added to track identified user intent
  timestamp: { type: Date, default: Date.now },
  success: { type: Boolean, default: true }
});

const ConversationLog = mongoose.model('ConversationLog', conversationLogSchema);

export default ConversationLog;
