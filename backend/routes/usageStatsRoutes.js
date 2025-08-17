// routes/usageStatsRoutes.js
import express from 'express';
import { 
  getUserStats, 
  updateUserStats,
  getAllUserStats,
  getUserStatsById
} from '../controllers/usageStatsController.js';
import { protect, adminProtect } from '../middleware/auth.js';

const router = express.Router();

// User routes - protected
router.use(protect);
router.get('/', getUserStats);
router.patch('/update-activity', updateUserStats);

// Admin routes
router.get('/all', adminProtect, getAllUserStats);
router.get('/user/:userId', adminProtect, getUserStatsById);

export default router;