// usageStatsController.js
import UsageStats from '../models/UsageStats.js';
import Client from '../models/Client.js';
import Due from '../models/Due.js';

export const getUserStats = async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Find or create user stats
    let userStats = await UsageStats.findOne({ userId });
    
    if (!userStats) {
      userStats = new UsageStats({ userId });
    }
    
    // Update stats with latest data
    const totalClients = await Client.countDocuments({ userId });
    const totalDues = await Due.countDocuments({ userId });
    const totalPaid = await Due.countDocuments({ userId, status: 'paid' });
    
    userStats.totalClients = totalClients;
    userStats.totalDues = totalDues;
    userStats.totalPaid = totalPaid;
    userStats.lastActivity = new Date();
    
    await userStats.save();
    
    res.status(200).json(userStats);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const updateUserStats = async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Find or create user stats
    let userStats = await UsageStats.findOne({ userId });
    
    if (!userStats) {
      userStats = new UsageStats({ userId });
    }
    
    // Update last activity
    userStats.lastActivity = new Date();
    await userStats.save();
    
    res.status(200).json({ message: 'User stats updated' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// A utility function to update stats after important actions
export const refreshUserStats = async (userId) => {
  try {
    // Find or create user stats
    let userStats = await UsageStats.findOne({ userId });
    
    if (!userStats) {
      userStats = new UsageStats({ userId });
    }
    
    // Update stats with latest data
    const totalClients = await Client.countDocuments({ userId });
    const totalDues = await Due.countDocuments({ userId });
    const totalPaid = await Due.countDocuments({ userId, status: 'paid' });
    
    userStats.totalClients = totalClients;
    userStats.totalDues = totalDues;
    userStats.totalPaid = totalPaid;
    userStats.lastActivity = new Date();
    
    await userStats.save();
    
    return userStats;
  } catch (error) {
    console.error('Error refreshing user stats:', error);
    return null;
  }
};

// Admin functions to view all user stats
export const getAllUserStats = async (req, res) => {
  try {
    const stats = await UsageStats.find()
      .populate('userId', 'name email');
    
    res.status(200).json(stats);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getUserStatsById = async (req, res) => {
  try {
    const { userId } = req.params;
    
    const stats = await UsageStats.findOne({ userId })
      .populate('userId', 'name email');
    
    if (!stats) {
      return res.status(404).json({ message: 'Stats not found for this user' });
    }
    
    res.status(200).json(stats);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};