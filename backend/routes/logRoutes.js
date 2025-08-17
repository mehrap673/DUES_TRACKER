// routes/logRoutes.js
import express from 'express';
import { createLog, getLogs } from '../controllers/LogController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

router.post('/', createLog);
router.get('/', getLogs);

export default router;

