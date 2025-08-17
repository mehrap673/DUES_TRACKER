// utils/statsHelper.js
import User from '../models/User.js';
import Due from '../models/Due.js';
import Client from '../models/Client.js';

/**
 * Refreshes usage and statistical data for a user
 * @param {string} userId - The ID of the user to refresh stats for
 * @returns {Object} Updated user stats
 */
export const refreshUserStats = async (userId) => {
  try {
    // Get all dues for the user
    const dues = await Due.find({ userId });

    // Get all clients for the user
    const clients = await Client.find({ userId });

    // Calculate stats
    const totalDues = dues.length;
    const totalClients = clients.length;

    // Calculate financial stats - use netDue instead of amount
    const totalDueAmount = dues.reduce((sum, due) => {
      // Ensure we have a valid number and default to 0 if not
      const netDue = Number(due.netDue) || 0;
      return sum + netDue;
    }, 0);

    const paidDues = dues.filter(due => due.status === 'paid');
    const pendingDues = dues.filter(due => due.status === 'pending');
    const overdueDues = dues.filter(due => due.status === 'overdue');
    const partialDues = dues.filter(due => due.status === 'partial');

    // Use netDue for all calculations and ensure they're valid numbers
    const paidAmount = paidDues.reduce((sum, due) => sum + (Number(due.netDue) || 0), 0);
    const pendingAmount = pendingDues.reduce((sum, due) => sum + (Number(due.netDue) || 0), 0);
    const overdueAmount = overdueDues.reduce((sum, due) => sum + (Number(due.netDue) || 0), 0);
    const partialAmount = partialDues.reduce((sum, due) => sum + (Number(due.netDue) || 0), 0);

    // Calculate recovery rate
    const recoveryRate = totalDueAmount > 0 ? (paidAmount / totalDueAmount) * 100 : 0;

    // Calculate overdue rate
    const overdueRate = totalDues > 0 ? (overdueDues.length / totalDues) * 100 : 0;

    // Get upcoming dues (next 7 days)
    const now = new Date();
    const oneWeekLater = new Date();
    oneWeekLater.setDate(now.getDate() + 7);

    const upcomingDues = dues.filter(due => {
      const dueDate = new Date(due.dueDate);
      return dueDate >= now && dueDate <= oneWeekLater && due.status !== 'paid';
    });

    // Calculate client activity
    const activeClients = new Set(dues.map(due => due.clientId.toString())).size;
    const clientActivityRate = totalClients > 0 ? (activeClients / totalClients) * 100 : 0;

    // Find most active client
    const clientDueCount = {};
    dues.forEach(due => {
      const clientId = due.clientId.toString();
      clientDueCount[clientId] = (clientDueCount[clientId] || 0) + 1;
    });

    let mostActiveClientId = null;
    let maxDues = -1;

    Object.entries(clientDueCount).forEach(([clientId, count]) => {
      if (count > maxDues) {
        mostActiveClientId = clientId;
        maxDues = count;
      }
    });

    // Find a client with the highest total due amount
    const clientDueAmount = {};
    dues.forEach(due => {
      const clientId = due.clientId.toString();
      // Use netDue and ensure it's a valid number
      clientDueAmount[clientId] = (clientDueAmount[clientId] || 0) + (Number(due.netDue) || 0);
    });

    let highestAmountClientId = null;
    let maxAmount = -1;

    Object.entries(clientDueAmount).forEach(([clientId, amount]) => {
      if (amount > maxAmount) {
        highestAmountClientId = clientId;
        maxAmount = amount;
      }
    });

    // Calculate monthly stats
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();

    const thisMonthDues = dues.filter(due => {
      const dueDate = new Date(due.dueDate);
      return dueDate.getMonth() === thisMonth && dueDate.getFullYear() === thisYear;
    });

    // Use netDue for monthly calculations
    const thisMonthTotal = thisMonthDues.reduce((sum, due) => sum + (Number(due.netDue) || 0), 0);

    // Create the stats object with all fields explicitly defined
    const stats = {
      totalDues,
      totalClients,
      totalDueAmount,
      paidDues: paidDues.length,
      pendingDues: pendingDues.length,
      overdueDues: overdueDues.length,
      partialDues: partialDues.length,
      paidAmount,
      pendingAmount,
      overdueAmount,
      partialAmount,
      recoveryRate,
      overdueRate,
      upcomingDues: upcomingDues.length,
      upcomingAmount: upcomingDues.reduce((sum, due) => sum + (Number(due.netDue) || 0), 0),
      activeClients,
      clientActivityRate,
      mostActiveClientId,
      highestAmountClientId,
      thisMonthTotal,
      lastUpdated: new Date()
    };

    // Validate all numeric fields to prevent NaN
    for (const key in stats) {
      if (typeof stats[key] === 'number' && isNaN(stats[key])) {
        stats[key] = 0; // Replace any NaN with 0
      }
    }

    // Update user stats in database
    await User.findByIdAndUpdate(
      userId,
      { stats }, // Using direct assignment instead of $set operator to avoid path issues
      { new: true }
    );

    return stats;
  } catch (error) {
    console.error('Error refreshing user stats:', error);
    throw error;
  }
};

/**
 * Gets summarized stats for the user dashboard
 * @param {string} userId - The ID of the user to get stats for
 * @returns {Object} Dashboard stats
 */
export const getDashboardStats = async (userId) => {
  try {
    // First check if we have recent stats in the user document
    const user = await User.findById(userId);

    // If stats were updated in the last hour, use those
    if (user.stats && user.stats.lastUpdated) {
      const lastUpdated = new Date(user.stats.lastUpdated);
      const oneHourAgo = new Date();
      oneHourAgo.setHours(oneHourAgo.getHours() - 1);

      if (lastUpdated > oneHourAgo) {
        return user.stats;
      }
    }

    // Otherwise refresh stats
    return await refreshUserStats(userId);
  } catch (error) {
    console.error('Error getting dashboard stats:', error);
    throw error;
  }
};

/**
 * Gets insights based on user's dues data
 * @param {string} userId - The ID of the user to get insights for
 * @returns {Array} Array of insights with title and description
 */
export const getUserInsights = async (userId) => {
  try {
    const stats = await getDashboardStats(userId);
    const insights = [];

    // Recovery rate insight
    if (stats.recoveryRate < 50) {
      insights.push({
        title: 'Low Payment Recovery',
        description: `Your payment recovery rate is ${stats.recoveryRate.toFixed(1)}%. Consider sending reminders to clients with pending payments.`,
        type: 'warning'
      });
    } else if (stats.recoveryRate > 80) {
      insights.push({
        title: 'Excellent Payment Recovery',
        description: `Great job! Your payment recovery rate is ${stats.recoveryRate.toFixed(1)}%.`,
        type: 'success'
      });
    }

    // Overdue rate insight
    if (stats.overdueRate > 20) {
      insights.push({
        title: 'High Overdue Rate',
        description: `${stats.overdueRate.toFixed(1)}% of your dues are overdue. Consider reviewing your payment terms.`,
        type: 'warning'
      });
    }

    // Upcoming dues insight
    if (stats.upcomingDues > 0) {
      insights.push({
        title: 'Upcoming Payments',
        description: `You have ${stats.upcomingDues} payments due in the next 7 days, totaling $${stats.upcomingAmount.toFixed(2)}.`,
        type: 'info'
      });
    }

    // Client activity insight
    if (stats.clientActivityRate < 50 && stats.totalClients > 5) {
      insights.push({
        title: 'Inactive Clients',
        description: `Only ${stats.clientActivityRate.toFixed(1)}% of your clients are active. Consider reaching out to inactive clients.`,
        type: 'info'
      });
    }

    // Monthly earnings insight
    const now = new Date();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    const currentMonth = monthNames[now.getMonth()];

    insights.push({
      title: `${currentMonth} Earnings`,
      description: `Your total dues for ${currentMonth} are $${stats.thisMonthTotal.toFixed(2)}.`,
      type: 'info'
    });

    return insights;
  } catch (error) {
    console.error('Error getting user insights:', error);
    throw error;
  }
};

/**
 * Gets detailed stats for specific client
 * @param {string} userId - The ID of the user
 * @param {string} clientId - The ID of the client
 * @returns {Object} Client stats
 */
export const getClientStats = async (userId, clientId) => {
  try {
    // Get all dues for this client
    const dues = await Due.find({
      userId,
      clientId
    });

    if (dues.length === 0) {
      return {
        totalDues: 0,
        totalAmount: 0,
        paidAmount: 0,
        pendingAmount: 0,
        recoveryRate: 0
      };
    }

    // Calculate stats
    const totalAmount = dues.reduce((sum, due) => sum + due.amount, 0);
    const paidDues = dues.filter(due => due.status === 'paid');
    const pendingDues = dues.filter(due => due.status === 'pending');
    const overdueDues = dues.filter(due => due.status === 'overdue');

    const paidAmount = paidDues.reduce((sum, due) => sum + due.amount, 0);
    const pendingAmount = pendingDues.reduce((sum, due) => sum + due.amount, 0);
    const overdueAmount = overdueDues.reduce((sum, due) => sum + due.amount, 0);

    // Calculate recovery rate
    const recoveryRate = totalAmount > 0 ? (paidAmount / totalAmount) * 100 : 0;

    // Calculate average payment time
    let avgPaymentDays = 0;
    const paidDuesWithDates = paidDues.filter(due => due.paidDate);

    if (paidDuesWithDates.length > 0) {
      const totalDays = paidDuesWithDates.reduce((sum, due) => {
        const dueDate = new Date(due.dueDate);
        const paidDate = new Date(due.paidDate);
        const diffTime = Math.abs(paidDate - dueDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        return sum + diffDays;
      }, 0);

      avgPaymentDays = totalDays / paidDuesWithDates.length;
    }

    return {
      totalDues: dues.length,
      totalAmount,
      paidDues: paidDues.length,
      pendingDues: pendingDues.length,
      overdueDues: overdueDues.length,
      paidAmount,
      pendingAmount,
      overdueAmount,
      recoveryRate,
      avgPaymentDays
    };
  } catch (error) {
    console.error('Error getting client stats:', error);
    throw error;
  }
};