// routes/dueRoutes.js
import express from 'express';
import { 
  createDue, 
  getDues, 
  getDueById,
  getDuesByClientId,
  updateDue, 
  deleteDue,
} from '../controllers/DuesControllers.js'; // Fixed controller file name case
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

// Due management
router.post('/', createDue);
router.get('/', getDues);
router.get('/:id', getDueById);
router.get('/client/:clientId', getDuesByClientId);
router.put('/:id', updateDue);
router.delete('/:id', deleteDue);

export default router;