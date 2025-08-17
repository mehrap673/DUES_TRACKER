// routes/userRoutes.js
import express from 'express';
import { 
  getProfile, 
  updateProfile, 
  changePassword,
  linkGoogleAccount,
  unlinkGoogleAccount 
} from '../controllers/UserControllers.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// All user routes are protected
router.use(protect);
router.get('/profile', getProfile);
router.put('/profile', updateProfile);
router.put('/change-password', changePassword);
router.post('/link-google', linkGoogleAccount);
router.post('/unlink-google', unlinkGoogleAccount);

export default router;