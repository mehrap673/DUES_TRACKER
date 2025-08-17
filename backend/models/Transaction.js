// models/Transaction.js
import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema({
  dueId: { type: mongoose.Schema.Types.ObjectId, ref: 'Due', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
  
  amount: { type: Number, required: true },
  type: { type: String, enum: ['taken', 'paid'], required: true },
  notes: { type: String, default: '' },
  date: { type: Date, default: Date.now }
}, {
  timestamps: true  // Adds createdAt and updatedAt automatically
});


// Indexes
transactionSchema.index({ dueId: 1 });
transactionSchema.index({ userId: 1 });
transactionSchema.index({ clientId: 1 });
transactionSchema.index({ date: 1 });

const Transaction = mongoose.model('Transaction', transactionSchema);

export default Transaction;