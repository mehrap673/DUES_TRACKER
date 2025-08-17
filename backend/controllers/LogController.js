// logController.js
import Log from '../models/Log.js';

export const createLog = async (req, res) => {
  try {
    const { type, query, response } = req.body;
    
    const newLog = new Log({
      userId: req.user.id,
      type,
      query,
      response
    });
    
    const savedLog = await newLog.save();
    res.status(201).json(savedLog);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getLogs = async (req, res) => {
  try {
    const { type } = req.query;
    const query = { userId: req.user.id };
    
    if (type) query.type = type;
    
    const logs = await Log.find(query).sort({ timestamp: -1 });
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};