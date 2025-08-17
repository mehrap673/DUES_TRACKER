// reminderController.js
import Reminder from '../models/Reminder.js';
import Due from '../models/Due.js';
import Client from '../models/Client.js';
import User from '../models/User.js';
import UserLog from '../models/UserLog.js';
import sendEmail from '../utils/sendEmail.js';
import cron from 'node-cron';

/**
 * Create a new reminder
 */
export const createReminder = async (req, res) => {
  try {
    const { dueId, recipientType, method, reminderDate, message, email, phone, isInstant = false } = req.body;

    console.log(`[CREATE REMINDER] Starting creation process for due: ${dueId}`);

    // Verify due exists and belongs to user
    const due = await Due.findOne({
      _id: dueId,
      userId: req.user.id
    }).exec();

    if (!due) {
      console.log(`[CREATE REMINDER] Due not found: ${dueId}`);
      return res.status(404).json({ message: 'Due not found' });
    }

    console.log(`[CREATE REMINDER] Due found: ${due._id}, creating reminder`);

    // Create reminder object with validated fields
    const newReminder = new Reminder({
      userId: req.user.id,
      dueId,
      recipientType: recipientType || 'client',
      method: method || 'email',
      reminderDate: reminderDate || new Date(),
      subject: `Payment Reminder for ${due.reason || 'Unnamed Due'}`,
      message,
      email,
      phone,
      sent: false,
      isInstant
    });

    const savedReminder = await newReminder.save();
    console.log(`[CREATE REMINDER] Reminder saved to database, ID: ${savedReminder._id}`);

    // If this is an instant reminder, send it immediately
    if (isInstant) {
      console.log(`[CREATE REMINDER] Processing instant reminder: ${savedReminder._id}`);
      try {
        const sendResult = await processInstantReminder(savedReminder._id);
        
        if (sendResult.success) {
          console.log(`[CREATE REMINDER] Instant reminder sent successfully`);
          
          // Log the action
          const userLog = new UserLog({
            userId: req.user.id,
            action: 'reminder_sent_immediately',
            detail: `Created and sent immediate reminder for due: ${due.reason || 'Unnamed due'}`
          });
          await userLog.save();
          
          return res.status(201).json({
            ...savedReminder.toObject(),
            sent: true,
            sentDate: new Date(),
            message: 'Reminder created and sent immediately'
          });
        } else {
          console.error(`[CREATE REMINDER] Failed to send instant reminder: ${sendResult.error}`);
          return res.status(500).json({ 
            message: 'Reminder created but failed to send', 
            error: sendResult.error,
            reminder: savedReminder
          });
        }
      } catch (sendError) {
        console.error(`[CREATE REMINDER] Error sending instant reminder:`, sendError);
        return res.status(500).json({ 
          message: 'Reminder created but failed to send', 
          error: sendError.message,
          reminder: savedReminder
        });
      }
    }

    console.log(`[CREATE REMINDER] Scheduled reminder created successfully`);
    res.status(201).json(savedReminder);
  } catch (error) {
    console.error(`[CREATE REMINDER] Server error:`, error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Get all reminders for a user
 */
export const getReminders = async (req, res) => {
  try {
    const reminders = await Reminder.find({ userId: req.user.id })
      .populate({
        path: 'dueId',
        select: 'amount netDue dueDate status reason',
        populate: { path: 'clientId', select: 'name email contact' }
      })
      .sort({ reminderDate: 1 });

    res.status(200).json(reminders);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Update an existing reminder
 */
export const updateReminder = async (req, res) => {
  try {
    const { reminderDate, method, message, email, phone } = req.body;
    const allowedUpdates = { reminderDate, method, message, email, phone };
    
    // Filter out undefined values
    Object.keys(allowedUpdates).forEach(key => 
      allowedUpdates[key] === undefined && delete allowedUpdates[key]
    );

    const updatedReminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      allowedUpdates,
      { new: true }
    );

    if (!updatedReminder) {
      return res.status(404).json({ message: 'Reminder not found' });
    }

    res.status(200).json(updatedReminder);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Delete a reminder
 */
export const deleteReminder = async (req, res) => {
  try {
    const deletedReminder = await Reminder.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id
    });

    if (!deletedReminder) {
      return res.status(404).json({ message: 'Reminder not found' });
    }

    res.status(200).json({ message: 'Reminder deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Mark a reminder as sent manually
 */
export const markReminderAsSent = async (req, res) => {
  try {
    console.log(`[MARK AS SENT] Processing reminder ID: ${req.params.id}`);
    
    const updatedReminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { 
        sent: true,
        sentDate: new Date()
      },
      { new: true }
    );

    if (!updatedReminder) {
      console.log(`[MARK AS SENT] Reminder not found: ${req.params.id}`);
      return res.status(404).json({ message: 'Reminder not found' });
    }

    console.log(`[MARK AS SENT] Reminder marked as sent: ${updatedReminder._id}`);

    // Also update the due to mark that a reminder was sent
    if (updatedReminder.dueId) {
      console.log(`[MARK AS SENT] Updating due record: ${updatedReminder.dueId}`);
      await Due.findByIdAndUpdate(updatedReminder.dueId, {
        reminderSent: true,
        lastReminderDate: new Date()
      });
      console.log(`[MARK AS SENT] Due updated with reminder status`);
    }

    // Log the action
    const userLog = new UserLog({
      userId: req.user.id,
      action: 'reminder_marked_as_sent',
      detail: `Manually marked reminder ID: ${updatedReminder._id} as sent`
    });
    await userLog.save();
    console.log(`[MARK AS SENT] User action logged`);

    res.status(200).json(updatedReminder);
  } catch (error) {
    console.error(`[MARK AS SENT] Server error:`, error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Send a reminder immediately
 */
export const sendReminderNow = async (req, res) => {
  try {
    const reminderId = req.params.id;
    console.log(`[SEND NOW] Processing immediate send for reminder: ${reminderId}`);
    
    // Verify reminder exists and belongs to user
    const reminder = await Reminder.findOne({
      _id: reminderId,
      userId: req.user.id
    });

    if (!reminder) {
      console.log(`[SEND NOW] Reminder not found: ${reminderId}`);
      return res.status(404).json({ message: 'Reminder not found' });
    }

    if (reminder.sent) {
      console.log(`[SEND NOW] Reminder already sent: ${reminderId}`);
      return res.status(400).json({ message: 'Reminder has already been sent' });
    }

    console.log(`[SEND NOW] Processing reminder send: ${reminderId}`);
    
    // Process the reminder using the same logic as chatbot
    const result = await processInstantReminder(reminderId);
    
    if (result.success) {
      console.log(`[SEND NOW] Reminder sent successfully: ${reminderId}`);
      
      // Log the manual send action
      const userLog = new UserLog({
        userId: req.user.id,
        action: 'reminder_sent_manually',
        detail: `Manually sent reminder ID: ${reminderId}`
      });
      await userLog.save();
      
      res.status(200).json({ 
        message: 'Reminder sent successfully',
        reminder: result.reminder
      });
    } else {
      console.error(`[SEND NOW] Failed to send reminder: ${reminderId} - ${result.error}`);
      res.status(500).json({ 
        message: 'Failed to send reminder', 
        error: result.error
      });
    }
  } catch (error) {
    console.error(`[SEND NOW] Server error:`, error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Process and send an instant reminder - Updated with chatbot logic
 * @param {string} reminderId - The ID of the reminder to process
 * @returns {Promise<Object>} - Result with success boolean and data
 */
export async function processInstantReminder(reminderId) {
  console.log(`[INSTANT REMINDER] Processing reminder ID: ${reminderId}`);
  
  try {
    // Get reminder details
    const reminder = await Reminder.findById(reminderId).exec();
    
    if (!reminder) {
      console.error(`[INSTANT REMINDER] Reminder not found: ${reminderId}`);
      return { success: false, error: 'Reminder not found' };
    }
    
    console.log(`[INSTANT REMINDER] Reminder found, processing for ${reminder.recipientType}`);
    
    // Get due information - using the same verification as chatbot
    const due = await Due.findOne({
      _id: reminder.dueId,
      userId: reminder.userId
    }).exec();
    
    if (!due) {
      console.error(`[INSTANT REMINDER] Due not found for reminder ${reminderId}`);
      await Reminder.findByIdAndUpdate(reminderId, {
        error: 'Due not found',
        errorDate: new Date()
      });
      return { success: false, error: 'Due not found' };
    }
    
    console.log(`[INSTANT REMINDER] Due found: ${due._id}, status: ${due.status}`);
    
    // Handle different recipient types with the same logic as chatbot
    if (reminder.recipientType === 'client') {
      // Get client information - handle both populated and unpopulated clientId
      let client = null;

      // Check if clientId is already a populated client object (like in chatbot)
      if (due.clientId && typeof due.clientId === 'object' && due.clientId.name) {
        console.log(`[INSTANT REMINDER] ClientId is already a populated client object`);
        client = due.clientId;
      } else {
        // Extract client ID properly
        const clientId = due.clientId && due.clientId._id ?
          due.clientId._id.toString() :
          (due.clientId ? due.clientId.toString() : null);

        if (!clientId) {
          console.error(`[INSTANT REMINDER] No valid clientId found in the due`);
          await Reminder.findByIdAndUpdate(reminderId, {
            error: 'No valid clientId found',
            errorDate: new Date()
          });
          return { success: false, error: 'No valid clientId found' };
        } else {
          console.log(`[INSTANT REMINDER] Looking up client with ID: ${clientId}`);
          client = await Client.findOne({
            _id: clientId,
            userId: reminder.userId
          }).exec();
        }
      }
      
      if (!client) {
        console.error(`[INSTANT REMINDER] Client not found for reminder ${reminderId}`);
        await Reminder.findByIdAndUpdate(reminderId, {
          error: 'Client not found',
          errorDate: new Date()
        });
        return { success: false, error: 'Client not found' };
      }
      
      console.log(`[INSTANT REMINDER] Processing ${reminder.method} reminder for client: ${client.name}`);
      
      // Handle different methods
      switch (reminder.method) {
        case 'email':
          // Use provided email or fall back to client email (same as chatbot)
          const emailToUse = reminder.email || client.email;
          
          if (!emailToUse) {
            console.error(`[INSTANT REMINDER] No email address for client ${client.name}`);
            await Reminder.findByIdAndUpdate(reminderId, {
              error: 'No email address available',
              errorDate: new Date()
            });
            return { success: false, error: 'No email address available' };
          }
          
          console.log(`[INSTANT REMINDER] Client email found: ${emailToUse}`);
          
          // Get user for company name
          const user = await User.findById(reminder.userId).exec();
          const companyName = user?.businessName || 'Your Business';
          
          // Set up email options (same structure as chatbot)
          const emailOptions = {
            userId: reminder.userId,
            clientName: client.name,
            amount: due.netDue,
            dueDate: due.dueDate ? new Date(due.dueDate).toLocaleDateString() : '',
            companyName: companyName
          };
          
          console.log(`[INSTANT REMINDER] Sending email to ${emailToUse} for due: ${client.name}: ₹${due.netDue}`);
          
          // Send the email
          const sendResult = await sendEmail(
            emailToUse,
            "Payment Reminder",
            reminder.message,
            emailOptions
          );
          
          console.log('[INSTANT REMINDER] Email send result:', sendResult);
          
          if (sendResult && sendResult.success) {
            console.log(`[INSTANT REMINDER] Email sent successfully to ${emailToUse}`);
            
            // Update reminder as sent (same as chatbot)
            const updatedReminder = await Reminder.findByIdAndUpdate(reminderId, {
              sent: true,
              sentDate: new Date()
            }, { new: true });
            
            console.log(`[INSTANT REMINDER] Reminder ID: ${reminderId} marked as sent`);
            
            // Update due to mark that a reminder was sent (same as chatbot)
            await Due.findByIdAndUpdate(due._id, {
              reminderSent: true,
              lastReminderDate: new Date()
            });
            
            console.log(`[INSTANT REMINDER] Due ID: ${due._id} marked as reminder sent`);
            
            return { success: true, reminder: updatedReminder };
          } else {
            console.error(`[INSTANT REMINDER] Failed to send email: ${sendResult?.error || 'Unknown error'}`);
            await Reminder.findByIdAndUpdate(reminderId, {
              error: sendResult?.error || 'Failed to send email',
              errorDate: new Date()
            });
            return { success: false, error: sendResult?.error || 'Failed to send email' };
          }
        
        case 'sms':
          console.log(`[INSTANT REMINDER] SMS reminders not implemented yet`);
          await Reminder.findByIdAndUpdate(reminderId, {
            error: 'SMS sending not implemented',
            errorDate: new Date()
          });
          return { success: false, error: 'SMS sending not implemented' };
        
        default:
          console.error(`[INSTANT REMINDER] Unknown reminder method: ${reminder.method}`);
          await Reminder.findByIdAndUpdate(reminderId, {
            error: `Unknown reminder method: ${reminder.method}`,
            errorDate: new Date()
          });
          return { success: false, error: `Unknown reminder method: ${reminder.method}` };
      }
    } 
    else if (reminder.recipientType === 'user') {
      // Implementation for user reminders (same as original but with better error handling)
      const user = await User.findById(reminder.userId).exec();
      
      if (!user) {
        console.error(`[INSTANT REMINDER] User not found for reminder ${reminderId}`);
        await Reminder.findByIdAndUpdate(reminderId, {
          error: 'User not found',
          errorDate: new Date()
        });
        return { success: false, error: 'User not found' };
      }
      
      // Get client for reference (with same logic as chatbot)
      let client = null;
      if (due.clientId && typeof due.clientId === 'object' && due.clientId.name) {
        client = due.clientId;
      } else {
        const clientId = due.clientId && due.clientId._id ?
          due.clientId._id.toString() :
          (due.clientId ? due.clientId.toString() : null);
        
        if (clientId) {
          client = await Client.findById(clientId).exec();
        }
      }
      
      const clientName = client ? client.name : 'Unknown client';
      
      console.log(`[INSTANT REMINDER] Processing ${reminder.method} reminder for user: ${user.email || user._id}`);
      
      switch (reminder.method) {
        case 'email':
          const emailToUse = reminder.email || user.email;
          
          if (!emailToUse) {
            console.error(`[INSTANT REMINDER] No email address for user ${user._id}`);
            await Reminder.findByIdAndUpdate(reminderId, {
              error: 'No email address available',
              errorDate: new Date()
            });
            return { success: false, error: 'No email address available' };
          }
          
          // Set up email options
          const emailOptions = {
            userId: reminder.userId,
            clientName: user.name || 'User',
            amount: due.netDue,
            dueDate: due.dueDate ? new Date(due.dueDate).toLocaleDateString() : '',
            companyName: user.businessName || 'Your Business'
          };
          
          console.log(`[INSTANT REMINDER] Sending email to ${emailToUse}`);
          
          // Send the email
          const sendResult = await sendEmail(
            emailToUse,
            `Payment Reminder: ${clientName}`,
            reminder.message,
            emailOptions
          );
          
          if (sendResult && sendResult.success) {
            console.log(`[INSTANT REMINDER] Email sent successfully to ${emailToUse}`);
            
            // Update reminder as sent
            const updatedReminder = await Reminder.findByIdAndUpdate(reminderId, {
              sent: true,
              sentDate: new Date()
            }, { new: true });
            
            // Update due to mark that a reminder was sent
            await Due.findByIdAndUpdate(due._id, {
              reminderSent: true,
              lastReminderDate: new Date()
            });
            
            return { success: true, reminder: updatedReminder };
          } else {
            console.error(`[INSTANT REMINDER] Failed to send email: ${sendResult?.error || 'Unknown error'}`);
            await Reminder.findByIdAndUpdate(reminderId, {
              error: sendResult?.error || 'Failed to send email',
              errorDate: new Date()
            });
            return { success: false, error: sendResult?.error || 'Failed to send email' };
          }
        
        case 'sms':
        case 'notification':
          const methodName = reminder.method === 'sms' ? 'SMS' : 'In-app notification';
          console.log(`[INSTANT REMINDER] ${methodName} not implemented yet`);
          await Reminder.findByIdAndUpdate(reminderId, {
            error: `${methodName} sending not implemented`,
            errorDate: new Date()
          });
          return { success: false, error: `${methodName} sending not implemented` };
        
        default:
          console.error(`[INSTANT REMINDER] Unknown reminder method: ${reminder.method}`);
          await Reminder.findByIdAndUpdate(reminderId, {
            error: `Unknown reminder method: ${reminder.method}`,
            errorDate: new Date()
          });
          return { success: false, error: `Unknown reminder method: ${reminder.method}` };
      }
    }
    else {
      console.error(`[INSTANT REMINDER] Unknown recipient type: ${reminder.recipientType}`);
      await Reminder.findByIdAndUpdate(reminderId, {
        error: `Unknown recipient type: ${reminder.recipientType}`,
        errorDate: new Date()
      });
      return { success: false, error: `Unknown recipient type: ${reminder.recipientType}` };
    }
  } catch (error) {
    console.error(`[INSTANT REMINDER] Error processing reminder ${reminderId}:`, error);
    // Update reminder with error
    try {
      await Reminder.findByIdAndUpdate(reminderId, {
        error: error.message || 'Unknown processing error',
        errorDate: new Date()
      });
    } catch (updateError) {
      console.error(`[INSTANT REMINDER] Failed to update reminder with error status:`, updateError);
    }
    return { success: false, error: error.message || 'Unknown error' };
  }
}

/**
 * Process all scheduled reminders that are due to be sent - Updated with better logic
 */
async function processScheduledReminders() {
  console.log('===== SCHEDULED REMINDER PROCESSOR STARTED =====');
  console.log(`Running scheduled reminder check at: ${new Date().toISOString()}`);

  try {
    // Find all reminders that:
    // 1. Haven't been sent yet
    // 2. Are scheduled for a date that has passed or is now
    // 3. Are not marked as instant reminders (those are handled separately)
    // 4. Don't have errors from previous attempts
    const currentDate = new Date();

    console.log(`Looking for unsent reminders scheduled before: ${currentDate.toISOString()}`);
    const pendingReminders = await Reminder.find({
      sent: false,
      reminderDate: { $lte: currentDate },
      $or: [
        { isInstant: false },
        { isInstant: { $exists: false } }
      ],
      error: { $exists: false } // Don't retry failed reminders automatically
    }).exec();

    console.log(`Found ${pendingReminders.length} pending scheduled reminders to process`);

    // Process each reminder with the same logic as instant reminders
    for (const reminder of pendingReminders) {
      console.log(`Processing scheduled reminder ID: ${reminder._id}, due date: ${reminder.reminderDate}`);
      
      try {
        // Use the same process function for consistency (now with chatbot logic)
        const result = await processInstantReminder(reminder._id);
        
        if (result.success) {
          console.log(`Successfully processed scheduled reminder ID: ${reminder._id}`);
          
          // Log the action
          await new UserLog({
            userId: reminder.userId,
            action: 'scheduled_reminder_sent',
            detail: `Sent scheduled reminder ID: ${reminder._id}`
          }).save();
        } else {
          console.error(`Failed to process scheduled reminder ID: ${reminder._id} - ${result.error}`);
          
          // Log the failure
          await new UserLog({
            userId: reminder.userId,
            action: 'scheduled_reminder_failed',
            detail: `Failed to send scheduled reminder ID: ${reminder._id} - ${result.error}`
          }).save();
        }
      } catch (reminderError) {
        console.error(`Error in scheduled reminder processor for reminder ${reminder._id}:`, reminderError);
        
        // Mark reminder with error to prevent retry loops
        await Reminder.findByIdAndUpdate(reminder._id, {
          error: reminderError.message || 'Processing error',
          errorDate: new Date()
        }).catch(updateError => {
          console.error(`Failed to update reminder with error:`, updateError);
        });
      }
    }

    console.log(`Completed processing ${pendingReminders.length} pending scheduled reminders`);
  } catch (error) {
    console.error('Error in scheduled reminder processor:', error);
  }

  console.log('===== SCHEDULED REMINDER PROCESSOR COMPLETED =====');
}

/**
 * Initialize the scheduled reminder processor with cron
 * Default: Run every 15 minutes
 */
export function initScheduledReminderProcessor(schedule = '*/15 * * * *') {
  console.log(`Initializing scheduled reminder processor with schedule: ${schedule}`);

  // Schedule the job using node-cron
  cron.schedule(schedule, async () => {
    try {
      await processScheduledReminders();
    } catch (error) {
      console.error('Error in scheduled reminder cron job:', error);
    }
  });

  console.log('Scheduled reminder processor initialized successfully');

  // Run immediately on startup (optional)
  console.log('Running initial reminder check on startup...');
  processScheduledReminders().catch(error => {
    console.error('Error in initial reminder check:', error);
  });
}