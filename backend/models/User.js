// models/User.js
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { 
    type: String, 
    // Make password not required for Google auth users
    required: function() {
      return !this.googleId;
    }
  },
  // Add Google authentication fields
  googleId: {
    type: String,
    unique: true,
    sparse: true
  },
  picture: {
    type: String
  },
  stats: {
    totalDues: { type: Number, default: 0 },
    totalClients: { type: Number, default: 0 },
    totalDueAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    pendingAmount: { type: Number, default: 0 },
    overdueAmount: { type: Number, default: 0 },
    recoveryRate: { type: Number, default: 0 },
    lastUpdated: { type: Date }
  },
  preferences: {
    reminderSettings: { type: Boolean, default: true },
    defaultDueDays: { type: Number, default: 30 },
    currency: { type: String, default: 'USD' }
  },
  createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);

export default User;