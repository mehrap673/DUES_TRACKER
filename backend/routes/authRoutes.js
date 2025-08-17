// routes/authRoutes.js
import express from 'express';
import { 
  register, 
  login, 
  googleAuth,
  googleCallback,
} from '../controllers/UserControllers.js';

const router = express.Router();

// Public authentication routes
router.post('/register', register);
router.post('/login', login);

// Google OAuth routes
router.get('/google', googleAuth);
router.get('/google/callback', googleCallback);

export default router;