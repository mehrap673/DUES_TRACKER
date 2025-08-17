// routes/conversationLogRoutes.js
import express from 'express';
import { logConversation, getConversationLogs } from '../controllers/ConversationLogs.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

router.post('/', logConversation);
router.get('/', getConversationLogs);

export default router;