import mongoose from 'mongoose';

const userLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  detail: { type: String },
  timestamp: { type: Date, default: Date.now }
});

const UserLog = mongoose.model('UserLog', userLogSchema);

export default UserLog;
