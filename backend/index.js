import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import passport from 'passport'; // Add passport import
import connectDB from './config/mongodb.js';
import routes from './routes/index.js';
import { config } from './routes/config.js';
import setupGoogleAuth from './middleware/googleAuth.js'; // Import your Google auth setup

dotenv.config();

const app = express();

// Middleware
app.use(cors({
  origin: ['https://dues-tracker.vercel.app', 'http://localhost:5173'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  credentials: true,
}));
app.use(express.json());

// Initialize Passport
app.use(passport.initialize());
setupGoogleAuth(); // Configure Google Strategy

// Use API routes
app.use('/', routes);

// Basic Route
app.get('/', (req, res) => {
  res.send('API is running...');
});

// Connect to MongoDB
connectDB();

// Start server
const PORT = process.env.PORT || 5000;
app.listen(config.port || PORT, () => {
  console.log(`Server running on port ${config.port || PORT}`);
});