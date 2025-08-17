// routes/transactionRoutes.js
import express from 'express';
import { 
  createTransaction,
  getTransactionById,
  updateTransaction,
  deleteTransaction,
  listTransactions,
  getTransactionReports,
  getTransactionsByClientAndUser
} from '../controllers/transactionController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

// Transaction management
router.post('/', createTransaction);
router.get('/', listTransactions);
router.get('/reports', getTransactionReports);
router.get('/client/:clientId', getTransactionsByClientAndUser);
router.get('/:id', getTransactionById);
router.put('/:id', updateTransaction);
router.delete('/:id', deleteTransaction);

export default router;