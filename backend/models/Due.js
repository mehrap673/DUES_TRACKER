// models/Due.js
import mongoose from 'mongoose';
const dueSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },

  dueDate: { type: Date, required: true },
  paidDate: { type: Date },

  reason: { type: String },
  status: { type: String, enum: ['pending', 'paid', 'partial', 'overdue'], default: 'pending' },
  paymentNotes: { type: String },

  reminderSent: { type: Boolean, default: false },

  // Cached totals
  totalTaken: { type: Number, default: 0 },
  totalPaid: { type: Number, default: 0 },
  netDue: { type: Number, default: 0 },

  createdAt: { type: Date, default: Date.now }
});

// Indexes
dueSchema.index({ userId: 1, status: 1 });
dueSchema.index({ userId: 1, dueDate: 1 });
dueSchema.index({ userId: 1, clientId: 1 });

const Due = mongoose.model('Due', dueSchema);

export default Due;
