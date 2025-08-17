import express from 'express';
import adminRoutes from './adminRoutes.js';
import userRoutes from './userRoutes.js';
import authRoutes from './authRoutes.js'; // Added auth routes
import clientRoutes from './clientRoutes.js';
import dueRoutes from './dueRoutes.js';
import reminderRoutes from './reminderRoutes.js';
import logRoutes from './logRoutes.js';
import conversationLogRoutes from './conversationLogRoutes.js';
import chatbotRoutes from './chatbotRoutes.js';
import userLogRoutes from './userLogRoutes.js';
import usageStatsRoutes from './usageStatsRoutes.js';
import transactionRoutes from './transactionRoutes.js';
import { protect } from '../middleware/auth.js';
import { trackActivity } from '../middleware/trackActivity.js';

const router = express.Router();

// Public auth routes
router.use('/api/auth', authRoutes);

// Protected routes
router.use('/api/admin', adminRoutes);
router.use('/api/users', userRoutes);

// Apply trackActivity middleware to routes that should be tracked
router.use('/api/clients', protect, trackActivity, clientRoutes);
router.use('/api/dues', protect, trackActivity, dueRoutes);
router.use('/api/reminders', protect, trackActivity, reminderRoutes);
router.use('/api/logs', protect, logRoutes);
router.use('/api/conversation-logs', protect, conversationLogRoutes);
router.use('/api/chatbot', protect, trackActivity, chatbotRoutes);
router.use('/api/user-logs', protect, userLogRoutes);
router.use('/api/usage-stats', protect, usageStatsRoutes);
router.use('/api/transactions', protect, trackActivity, transactionRoutes);

export default router;