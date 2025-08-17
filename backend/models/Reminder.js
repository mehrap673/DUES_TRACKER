import mongoose from 'mongoose';

const reminderSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  dueId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Due',
    required: true
  },
  recipientType: {
    type: String,
    enum: ['user', 'client'],
    required: true
  },
  email: {
    type: String,
    required: function () { return this.method === 'email'; }
  },
  phone: {
    type: String,
    required: function () { return this.method === 'sms'; }
  },
  method: {
    type: String,
    enum: ['email', 'sms', 'notification', 'chatbot'],
    default: 'email'
  },
  subject: {
    type: String,
    default: 'Payment Reminder'
  },
  reminderDate: {
    type: Date,
    required: true
  },
  message: {
    type: String,
    default: 'Reminder: You have a due payment.'
  },
  sent: {
    type: Boolean,
    default: false
  },
  sentDate: {
    type: Date
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  isInstant: {
    type: Boolean,
    default: false
  }
});

const Reminder = mongoose.model('Reminder', reminderSchema);
export default Reminder;
