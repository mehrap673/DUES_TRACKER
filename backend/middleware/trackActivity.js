import UserLog from '../models/UserLog.js';
import { refreshUserStats } from '../controllers/usageStatsController.js';

export const trackActivity = async (req, res, next) => {
  const originalSend = res.send;
  
  res.send = function(data) {
    const userId = req.user?.id;
    const method = req.method;
    const path = req.path;
    
    // Only track for successful operations and authenticated users
    if (userId && res.statusCode >= 200 && res.statusCode < 300) {
      // Determine the action based on the request
      let action = 'unknown';
      let detail = `${method} ${path}`;
      
      if (path.includes('/api/clients')) {
        action = method === 'POST' ? 'client_created' : 
                method === 'PUT' ? 'client_updated' :
                method === 'DELETE' ? 'client_deleted' : 'client_viewed';
      } else if (path.includes('/api/dues')) {
        action = method === 'POST' ? 'due_created' : 
                method === 'PUT' ? 'due_updated' :
                method === 'DELETE' ? 'due_deleted' : 
                path.includes('/status') ? 'due_status_updated' : 'due_viewed';
      } else if (path.includes('/api/chatbot')) {
        action = 'chatbot_used';
      } else if (path.includes('/api/reminders')) {
        action = method === 'POST' ? 'reminder_created' : 
                method === 'PUT' ? 'reminder_updated' :
                method === 'DELETE' ? 'reminder_deleted' : 
                path.includes('/mark-sent') ? 'reminder_marked_sent' : 'reminder_viewed';
      }
      
      // Log the action asynchronously (don't await)
      UserLog.create({
        userId,
        action,
        detail
      }).catch(err => console.error('Error logging user activity:', err));
      
      // Update user stats asynchronously (don't await)
      refreshUserStats(userId).catch(err => console.error('Error updating user stats:', err));
    }
    
    originalSend.apply(res, arguments);
  };
  
  next();
};