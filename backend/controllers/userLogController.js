// userLogController.js
import UserLog from '../models/UserLog.js';

export const createUserLog = async (req, res) => {
  try {
    const { action, detail } = req.body;
    
    const newUserLog = new UserLog({
      userId: req.user.id,
      action,
      detail
    });
    
    const savedUserLog = await newUserLog.save();
    res.status(201).json(savedUserLog);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getUserLogs = async (req, res) => {
  try {
    const logs = await UserLog.find({ userId: req.user.id })
      .sort({ timestamp: -1 });
    
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getUserLogsByAction = async (req, res) => {
  try {
    const { action } = req.params;
    
    const logs = await UserLog.find({ 
      userId: req.user.id,
      action 
    }).sort({ timestamp: -1 });
    
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getRecentUserLogs = async (req, res) => {
  try {
    const { days = 7 } = req.query;
    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - parseInt(days));
    
    const logs = await UserLog.find({ 
      userId: req.user.id,
      timestamp: { $gte: daysAgo }
    }).sort({ timestamp: -1 });
    
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Admin functions to view all user logs
export const getAllUserLogs = async (req, res) => {
  try {
    const logs = await UserLog.find()
      .populate('userId', 'name email')
      .sort({ timestamp: -1 });
    
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getUserLogsById = async (req, res) => {
  try {
    const { userId } = req.params;
    
    const logs = await UserLog.find({ userId })
      .sort({ timestamp: -1 });
    
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};