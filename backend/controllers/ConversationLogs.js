// conversationLogController.js
import ConversationLog from '../models/ConversationLog.js';

export const logConversation = async (req, res) => {
  try {
    const { query, response, success } = req.body;
    
    const newLog = new ConversationLog({
      userId: req.user.id,
      query,
      response,
      success
    });
    
    const savedLog = await newLog.save();
    res.status(201).json(savedLog);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getConversationLogs = async (req, res) => {
  try {
    const logs = await ConversationLog.find({ userId: req.user.id })
      .sort({ timestamp: -1 });
    
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};