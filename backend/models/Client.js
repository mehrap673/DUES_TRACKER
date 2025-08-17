import mongoose from 'mongoose';

const clientSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  contact: { type: String },
  email: { type: String },
  address: { type: String },
  notes: { type: String }, // Added field for additional client information
  createdAt: { type: Date, default: Date.now },
  notes: { type: String, default: "" }, // Added field for additional client information
});

// Add index for faster client lookups by name
clientSchema.index({ userId: 1, name: 1 });

const Client = mongoose.model('Client', clientSchema);

export default Client;