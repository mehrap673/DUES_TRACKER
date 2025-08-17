import mongoose from 'mongoose';

const usageStatsSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  totalClients: { type: Number, default: 0 },
  totalDues: { type: Number, default: 0 },
  totalPaid: { type: Number, default: 0 },
  lastActivity: { type: Date }
});

const UsageStats = mongoose.model('UsageStats', usageStatsSchema);

export default UsageStats;
