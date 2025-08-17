// routes/adminRoutes.js
import express from 'express';
import { register, login } from '../controllers/AdminContollers.js';
import { adminProtect } from '../middleware/auth.js';

const router = express.Router();

router.post('/register', register);
router.post('/login', login);

// Protected admin routes can be added here
router.get('/verify', adminProtect, (req, res) => {
  res.status(200).json({ message: 'Admin verified' });
});

export default router;