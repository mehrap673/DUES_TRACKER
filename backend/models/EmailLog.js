import mongoose from 'mongoose';

// Define the EmailLog schema
const emailLogSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
    recipient: { type: String, required: true },
    subject: { type: String, required: true },
    status: { type: String, enum: ['sent', 'failed'], required: true },
    messageId: { type: String, required: true },
    error: { type: String, required: false }, // In case of failure, this will store the error message
    sentAt: { type: Date, default: Date.now }
});

// Create the EmailLog model
const EmailLog = mongoose.model('EmailLog', emailLogSchema);

export default EmailLog;
