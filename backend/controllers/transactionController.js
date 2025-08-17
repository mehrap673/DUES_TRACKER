// controllers/transactionController.js
import Transaction from '../models/Transaction.js';
import Due from '../models/Due.js';
import mongoose from 'mongoose';
import { isValidObjectId } from 'mongoose';

/**
 * Create a new transaction
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 * @param {Function} next - Next middleware function
 */
export const createTransaction = async (req, res, next) => {
  try {
    const { dueId, userId, clientId, amount, type, notes } = req.body;

    // Validate required fields
    if (!dueId || !userId || !clientId || !amount || !type) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    // Validate ObjectIds
    if (!isValidObjectId(dueId) || !isValidObjectId(userId) || !isValidObjectId(clientId)) {
      return res.status(400).json({ message: 'Invalid ID format' });
    }

    // Validate amount
    if (isNaN(amount) || amount <= 0) {
      return res.status(400).json({ message: 'Amount must be a positive number' });
    }

    // Validate type
    if (!['taken', 'paid'].includes(type)) {
      return res.status(400).json({ message: "Type must be either 'taken' or 'paid'" });
    }

    // Create new transaction
    const transaction = new Transaction({
      dueId,
      userId,
      clientId,
      amount,
      type,
      notes: notes || '',
      date: new Date()
    });

    await transaction.save();

    // Update the due amount
    const due = await Due.findById(dueId);
    if (due) {
      if (type === 'paid') {
        due.totalPaid = (due.totalPaid || 0) + amount;
        due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

        // Update status if fully paid
        if (due.netDue <= 0) {
          due.status = 'paid';
        }
      } else if (type === 'taken') {
        due.totalTaken = (due.totalTaken || 0) + amount;
        due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

        // Ensure status is pending if there's still a balance
        if (due.netDue > 0) {
          due.status = 'pending';
        }
      }
      await due.save();
    }

    res.status(201).json({
      success: true,
      transaction,
      due: {
        id: due._id,
        netDue: due.netDue,
        status: due.status
      }
    });
  } catch (error) {
    console.error('Error creating transaction:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Get transaction by ID
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
export const getTransactionById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid transaction ID' });
    }

    const transaction = await Transaction.findById(id);
    if (!transaction) {
      return res.status(404).json({ message: 'Transaction not found' });
    }

    res.status(200).json(transaction);
  } catch (error) {
    console.error('Error getting transaction:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Get transactions by client ID and user ID
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
export const getTransactionsByClientAndUser = async (req, res) => {
  try {
    const { clientId } = req.params;
    const userId = req.user.id;

    if (!isValidObjectId(clientId) || !isValidObjectId(userId)) {
      return res.status(400).json({ message: 'Invalid client or user ID' });
    }

    // Create query for both client and user IDs
    const query = {
      clientId,
      userId
    };

    // Execute query with sorting by date (most recent first)
    const transactions = await Transaction.find(query)
      .sort({ date: -1 })
      .lean();

    // Calculate totals
    const totals = await Transaction.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$type',
          total: { $sum: '$amount' }
        }
      }
    ]);

    const totalTaken = totals.find(t => t._id === 'taken')?.total || 0;
    const totalPaid = totals.find(t => t._id === 'paid')?.total || 0;

    res.status(200).json({
      success: true,
      transactions,
      totals: {
        taken: totalTaken,
        paid: totalPaid,
        balance: totalPaid - totalTaken
      }
    });
  } catch (error) {
    console.error('Error fetching client transactions:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Update a transaction
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
export const updateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, notes, date } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid transaction ID' });
    }

    // Find the transaction first
    const transaction = await Transaction.findById(id);
    if (!transaction) {
      return res.status(404).json({ message: 'Transaction not found' });
    }

    // Calculate amount difference if amount is being updated
    let amountDiff = 0;
    if (amount !== undefined) {
      // Validate new amount
      if (isNaN(amount) || amount <= 0) {
        return res.status(400).json({ message: 'Amount must be a positive number' });
      }
      amountDiff = amount - transaction.amount;
    }

    // Update allowed fields
    if (amount !== undefined) transaction.amount = amount;
    if (notes !== undefined) transaction.notes = notes;
    if (date !== undefined) transaction.date = new Date(date);

    await transaction.save();

    // Update the due amount if amount changed
    if (amountDiff !== 0) {
      const due = await Due.findById(transaction.dueId);
      if (due) {
        if (transaction.type === 'paid') {
          due.totalPaid = Math.max(0, (due.totalPaid || 0) + amountDiff);
          due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

          // Update status based on new balance
          due.status = due.netDue <= 0 ? 'paid' : 'pending';
        } else if (transaction.type === 'taken') {
          due.totalTaken = Math.max(0, (due.totalTaken || 0) + amountDiff);
          due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

          // Ensure status is pending if there's still a balance
          if (due.netDue > 0) {
            due.status = 'pending';
          }
        }
        await due.save();

        // Include updated due info in response
        res.status(200).json({
          success: true,
          transaction,
          due: {
            id: due._id,
            netDue: due.netDue,
            status: due.status
          }
        });
      } else {
        res.status(200).json({ success: true, transaction });
      }
    } else {
      res.status(200).json({ success: true, transaction });
    }
  } catch (error) {
    console.error('Error updating transaction:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Delete a transaction
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
export const deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid transaction ID' });
    }

    const transaction = await Transaction.findById(id);
    if (!transaction) {
      return res.status(404).json({ message: 'Transaction not found' });
    }

    // Save transaction data before deletion for due update
    const transactionData = {
      dueId: transaction.dueId,
      amount: transaction.amount,
      type: transaction.type
    };

    // Delete the transaction
    await transaction.deleteOne();

    // Update the due
    const due = await Due.findById(transactionData.dueId);
    if (due) {
      if (transactionData.type === 'paid') {
        due.totalPaid = Math.max(0, (due.totalPaid || 0) - transactionData.amount);
        due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

        // Update status based on new balance
        due.status = due.netDue <= 0 ? 'paid' : 'pending';
      } else if (transactionData.type === 'taken') {
        due.totalTaken = Math.max(0, (due.totalTaken || 0) - transactionData.amount);
        due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

        // Update status based on new balance
        due.status = due.netDue <= 0 ? 'paid' : 'pending';
      }
      await due.save();

      res.status(200).json({
        success: true,
        id,
        due: {
          id: due._id,
          netDue: due.netDue,
          status: due.status
        }
      });
    } else {
      res.status(200).json({ success: true, id });
    }
  } catch (error) {
    console.error('Error deleting transaction:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * List transactions with filtering and pagination
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
export const listTransactions = async (req, res) => {
  try {
    const {
      dueId,
      userId,
      clientId,
      type,
      startDate,
      endDate,
      page = 1,
      limit = 10,
      sortBy = 'date',
      sortOrder = 'desc'
    } = req.query;

    const query = {};

    // Apply filters
    if (dueId && isValidObjectId(dueId)) {
      query.dueId = dueId;
    }

    if (userId && isValidObjectId(userId)) {
      query.userId = userId;
    }

    if (clientId && isValidObjectId(clientId)) {
      query.clientId = clientId;
    }

    if (type && ['taken', 'paid'].includes(type)) {
      query.type = type;
    }

    // Date range filtering
    if (startDate || endDate) {
      query.date = {};
      if (startDate) {
        query.date.$gte = new Date(startDate);
      }
      if (endDate) {
        query.date.$lte = new Date(endDate);
      }
    }

    // Pagination setup
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Sorting
    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    // Execute query
    const [transactions, total] = await Promise.all([
      Transaction.find(query)
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Transaction.countDocuments(query)
    ]);

    // Calculate totals
    const totals = await Transaction.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$type',
          total: { $sum: '$amount' }
        }
      }
    ]);

    const totalTaken = totals.find(t => t._id === 'taken')?.total || 0;
    const totalPaid = totals.find(t => t._id === 'paid')?.total || 0;

    res.status(200).json({
      success: true,
      transactions,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      },
      totals: {
        taken: totalTaken,
        paid: totalPaid,
        balance: totalPaid - totalTaken
      }
    });
  } catch (error) {
    console.error('Error listing transactions:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * Get transaction reports/summary
 * @param {Object} req - Request object
 * @param {Object} res - Response object
 */
export const getTransactionReports = async (req, res) => {
  try {
    const { userId, clientId, startDate, endDate } = req.query;

    const query = {};

    // Apply filters
    if (userId && isValidObjectId(userId)) {
      query.userId = new mongoose.Types.ObjectId(userId);
    }

    if (clientId && isValidObjectId(clientId)) {
      query.clientId = new mongoose.Types.ObjectId(clientId);
    }

    // Date range filtering
    if (startDate || endDate) {
      query.date = {};
      if (startDate) {
        query.date.$gte = new Date(startDate);
      }
      if (endDate) {
        query.date.$lte = new Date(endDate);
      }
    }

    // Aggregate for reports
    const reports = await Transaction.aggregate([
      { $match: query },
      {
        $group: {
          _id: {
            type: '$type',
            month: { $month: '$date' },
            year: { $year: '$date' }
          },
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    // Format results
    const monthlyData = {};

    reports.forEach(item => {
      const monthKey = `${item._id.year}-${item._id.month.toString().padStart(2, '0')}`;

      if (!monthlyData[monthKey]) {
        monthlyData[monthKey] = {
          paid: 0,
          taken: 0,
          paidCount: 0,
          takenCount: 0
        };
      }

      if (item._id.type === 'paid') {
        monthlyData[monthKey].paid = item.total;
        monthlyData[monthKey].paidCount = item.count;
      } else {
        monthlyData[monthKey].taken = item.total;
        monthlyData[monthKey].takenCount = item.count;
      }
    });

    // Calculate totals
    let totalPaid = 0;
    let totalTaken = 0;
    let totalPaidCount = 0;
    let totalTakenCount = 0;

    Object.values(monthlyData).forEach(item => {
      totalPaid += item.paid;
      totalTaken += item.taken;
      totalPaidCount += item.paidCount;
      totalTakenCount += item.takenCount;
    });

    res.status(200).json({
      success: true,
      monthlyData,
      summary: {
        totalPaid,
        totalTaken,
        balance: totalPaid - totalTaken,
        totalPaidCount,
        totalTakenCount,
        totalTransactions: totalPaidCount + totalTakenCount
      }
    });
  } catch (error) {
    console.error('Error generating transaction reports:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};