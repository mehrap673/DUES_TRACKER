// routes/userLogRoutes.js
import express from 'express';
import { 
  createUserLog, 
  getUserLogs, 
  getUserLogsByAction, 
  getRecentUserLogs,
  getAllUserLogs,
  getUserLogsById
} from '../controllers/userLogController.js';
import { protect, adminProtect } from '../middleware/auth.js';

const router = express.Router();

// User routes - protected
router.use(protect);
router.post('/', createUserLog);
router.get('/', getUserLogs);
router.get('/action/:action', getUserLogsByAction);
router.get('/recent', getRecentUserLogs);

// Admin routes
router.get('/all', adminProtect, getAllUserLogs);
router.get('/user/:userId', adminProtect, getUserLogsById);

export default router;