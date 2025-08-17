// routes/clientRoutes.js
import express from 'express';
import { 
  createClient, 
  getClients, 
  getClientById, 
  updateClient, 
  deleteClient 
} from '../controllers/ClientControlles.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

router.post('/', createClient);
router.get('/', getClients);
router.get('/:id', getClientById);
router.put('/:id', updateClient);
router.delete('/:id', deleteClient);

export default router;