// routes/reminderRoutes.js
import express from 'express';
import { 
  createReminder, 
  getReminders, 
  updateReminder, 
  deleteReminder,
  markReminderAsSent,
  sendReminderNow
} from '../controllers/ReminderControllers.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

// Create a new reminder
router.post('/', createReminder);

// Get all reminders for a user
router.get('/', getReminders);

// Update an existing reminder
router.put('/:id', updateReminder);

// Delete a reminder
router.delete('/:id', deleteReminder);

// Mark a reminder as sent manually
router.patch('/:id/mark-sent', markReminderAsSent);

// Send a reminder immediately
router.post('/:id/send-now', sendReminderNow);

export default router;