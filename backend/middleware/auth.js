// middleware/auth.js - Update to use config.jwtSecret
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { config } from '../routes/config.js'; // Add this import

export const protect = async (req, res, next) => {
  let token;

  // Extract token from the Authorization header
  if (req.headers.authorization?.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    // Use config.jwtSecret for consistency
    const decoded = jwt.verify(token, config.jwtSecret);

    // Verify user exists
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth Error:', error.message);
    res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

export const adminProtect = async (req, res, next) => {
  let token;

  // Extract token from the Authorization header
  if (req.headers.authorization?.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    // Use config.jwtSecret for consistency
    const decoded = jwt.verify(token, config.jwtSecret);

    // Ensure user is admin
    if (decoded.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized as admin' });
    }

    req.user = { id: decoded.id, role: decoded.role };
    next();
  } catch (error) {
    res.status(401).json({ message: 'Not authorized, token failed' });
  }
};