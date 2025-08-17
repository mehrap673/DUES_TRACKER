// routes/chatbotRoutes.js
import express from 'express';
import { processQuery } from '../controllers/DuesChatControllers.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

router.post('/query', processQuery);

export default router;