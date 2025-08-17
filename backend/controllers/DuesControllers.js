// dueController.js
import Due from '../models/Due.js';
import Client from '../models/Client.js';
import UserLog from '../models/UserLog.js';
import Transaction from '../models/Transaction.js';
import { refreshUserStats } from '../utils/statsHelper.js';

export const createDue = async (req, res) => {
    try {
        const {
            clientId,
            amount,
            dueDate,
            reason,
            initialPayment,
            initialTaken,
            paymentNotes
        } = req.body;

        // Check if client exists - same as chatbot validation
        const client = await Client.findOne({
            _id: clientId,
            userId: req.user.id
        });

        if (!client) {
            return res.status(404).json({ message: 'Client not found' });
        }

        // Validate amount - similar to chatbot's amount validation
        if (!amount || isNaN(amount) || amount <= 0) {
            return res.status(400).json({ message: 'Valid amount is required' });
        }

        // Validate due date
        let parsedDueDate;
        try {
            parsedDueDate = dueDate ? new Date(dueDate) : new Date();
            if (isNaN(parsedDueDate.getTime())) {
                return res.status(400).json({ message: 'Invalid due date format' });
            }
        } catch (error) {
            return res.status(400).json({ message: 'Invalid due date format' });
        }

        // Create new due with initial values - similar to chatbot's due creation
        const newDue = new Due({
            userId: req.user.id,
            clientId,
            totalTaken: amount,
            totalPaid: 0,
            netDue: amount,
            dueDate: parsedDueDate,
            reason: reason || '',
            paymentNotes: paymentNotes || '',
            paymentsHistory: [],
            status: 'pending'
        });

        // Save the due first to get an ID - same approach as chatbot
        const savedDue = await newDue.save();

        // Create initial transaction for the loan amount - matches chatbot flow
        const initialTransaction = new Transaction({
            dueId: savedDue._id,
            userId: req.user.id,
            clientId,
            amount,
            type: 'taken',
            notes: 'Initial due created',
            date: new Date()
        });

        await initialTransaction.save();

        // Handle additional initial amount if provided
        if (initialTaken && !isNaN(initialTaken) && initialTaken > 0) {
            const additionalTransaction = new Transaction({
                dueId: savedDue._id,
                userId: req.user.id,
                clientId,
                amount: initialTaken,
                type: 'taken',
                notes: 'Additional amount given on creation',
                date: new Date()
            });

            await additionalTransaction.save();
            
            // Update due with additional taken amount
            savedDue.totalTaken += initialTaken;
            savedDue.netDue += initialTaken;
        }

        // Handle initial payment if provided
        if (initialPayment && !isNaN(initialPayment) && initialPayment > 0) {
            const paymentTransaction = new Transaction({
                dueId: savedDue._id,
                userId: req.user.id,
                clientId,
                amount: initialPayment,
                type: 'paid',
                notes: 'Initial payment on creation',
                date: new Date()
            });

            await paymentTransaction.save();
            
            // Update due with payment amount
            savedDue.totalPaid += initialPayment;
            savedDue.netDue = savedDue.totalTaken - savedDue.totalPaid;
        }

        // Update status based on payment amounts - similar to chatbot logic
        if (savedDue.netDue <= 0) {
            savedDue.status = 'paid';
            savedDue.paidDate = new Date();
        } else if (savedDue.totalPaid > 0) {
            savedDue.status = 'partial';
        } else {
            savedDue.status = 'pending';
        }

        // Save due with updated values
        const finalDue = await savedDue.save();

        // Log the action - same as chatbot
        const userLog = new UserLog({
            userId: req.user.id,
            action: 'due_created',
            detail: `Created due of ₹${finalDue.totalTaken} for client: ${client.name}`
        });
        await userLog.save();

        // Refresh user stats - same as chatbot
        await refreshUserStats(req.user.id);

        res.status(201).json(finalDue);
    } catch (error) {
        console.error('Create Due Error:', error);
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const getDues = async (req, res) => {
    try {
        const { status, clientId, startDate, endDate } = req.query;
        const query = { userId: req.user.id };

        if (status) query.status = status;
        if (clientId) query.clientId = clientId;

        // Add date range filtering if provided
        if (startDate || endDate) {
            query.dueDate = {};
            if (startDate) query.dueDate.$gte = new Date(startDate);
            if (endDate) query.dueDate.$lte = new Date(endDate);
        }

        const dues = await Due.find(query)
            .populate('clientId', 'name contact email')
            .sort({ dueDate: 1 });

        res.status(200).json(dues);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const getDueById = async (req, res) => {
    try {
        const dueId = req.params.id;
        const userId = req.user.id;

        const due = await Due.findOne({
            _id: dueId,
            userId: userId
        }).populate('clientId', 'name contact email');

        if (!due) {
            return res.status(404).json({ message: 'Due not found' });
        }

        res.status(200).json(due);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const getDuesByClientId = async (req, res) => {
    try {
        const clientId = req.params.clientId;
        const userId = req.user.id;

        // Modified to return all dues for a client instead of just one
        const dues = await Due.find({
            clientId: clientId,
            userId: userId
        }).populate('clientId', 'name contact email')
            .sort({ dueDate: 1 });

        if (!dues || dues.length === 0) {
            return res.status(404).json({ message: 'No dues found for this client' });
        }

        res.status(200).json(dues); // Return array of dues
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const updateDue = async (req, res) => {
    try {
        const { dueDate, reason, paymentNotes, totalTaken, totalPaid } = req.body;

        // Find due and verify it exists - same approach as chatbot
        const due = await Due.findOne({
            _id: req.params.id,
            userId: req.user.id
        }).populate('clientId', 'name');

        if (!due) {
            return res.status(404).json({ message: 'Due not found' });
        }

        // Update basic fields - following chatbot's field-by-field approach
        if (reason !== undefined) {
            due.reason = reason;
        }

        if (paymentNotes !== undefined) {
            due.paymentNotes = paymentNotes;
        }

        // Handle due date update - with validation like chatbot
        if (dueDate !== undefined) {
            try {
                const parsedDueDate = new Date(dueDate);
                if (isNaN(parsedDueDate.getTime())) {
                    return res.status(400).json({ message: 'Invalid due date format' });
                }
                due.dueDate = parsedDueDate;
            } catch (error) {
                return res.status(400).json({ message: 'Invalid due date format' });
            }
        }

        // Handle total taken update - with amount validation like chatbot
        if (totalTaken !== undefined) {
            if (isNaN(totalTaken) || totalTaken < 0) {
                return res.status(400).json({ message: 'Total taken must be a positive number' });
            }
            due.totalTaken = totalTaken;
            // Create transaction for change in amount if it's different
            if (totalTaken != due.totalTaken) {
                const amountDifference = totalTaken - due.totalTaken;
                if (amountDifference !== 0) {
                    const transaction = new Transaction({
                        dueId: due._id,
                        userId: req.user.id,
                        clientId: due.clientId._id,
                        amount: Math.abs(amountDifference),
                        type: amountDifference > 0 ? 'taken' : 'adjustment',
                        notes: 'Manual update to total loan amount',
                        date: new Date()
                    });
                    await transaction.save();
                }
            }
        }

        // Handle total paid update - with amount validation like chatbot
        if (totalPaid !== undefined) {
            if (isNaN(totalPaid) || totalPaid < 0) {
                return res.status(400).json({ message: 'Total paid must be a positive number' });
            }
            
            // Create transaction for change in payment if it's different
            if (totalPaid != due.totalPaid) {
                const paymentDifference = totalPaid - due.totalPaid;
                if (paymentDifference !== 0) {
                    const transaction = new Transaction({
                        dueId: due._id,
                        userId: req.user.id,
                        clientId: due.clientId._id,
                        amount: Math.abs(paymentDifference),
                        type: paymentDifference > 0 ? 'paid' : 'adjustment',
                        notes: 'Manual update to payment amount',
                        date: new Date()
                    });
                    await transaction.save();
                }
            }
            
            due.totalPaid = totalPaid;
            
            // Set paid date if payment is being added for the first time
            if (totalPaid > 0 && due.totalPaid === 0) {
                due.paidDate = new Date();
            }
            // Clear paid date if payment is being reset to zero
            else if (totalPaid === 0 && due.totalPaid > 0) {
                due.paidDate = null;
            }
        }

        // Recalculate net due - matches chatbot calculation logic
        due.netDue = due.totalTaken - due.totalPaid;

        // Update status based on payment amounts - matches chatbot status logic
        if (due.netDue <= 0) {
            due.status = 'paid';
            if (!due.paidDate) {
                due.paidDate = new Date();
            }
        } else if (due.totalPaid > 0) {
            due.status = 'partial';
        } else {
            due.status = 'pending';
        }

        const updatedDue = await due.save();

        // Log the action - same as chatbot
        const userLog = new UserLog({
            userId: req.user.id,
            action: 'due_updated',
            detail: `Updated due for client: ${due.clientId.name}`
        });
        await userLog.save();

        // Refresh user stats - same as chatbot
        await refreshUserStats(req.user.id);

        res.status(200).json(updatedDue);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const addPaymentToDue = async (req, res) => {
    try {
        const { amount, notes } = req.body;
        const dueId = req.params.id;
        
        // Validate payment amount
        if (!amount || isNaN(amount) || amount <= 0) {
            return res.status(400).json({ message: 'Valid payment amount is required' });
        }
        
        // Find the due to update - same approach as chatbot payment
        const due = await Due.findOne({
            _id: dueId,
            userId: req.user.id
        }).populate('clientId', 'name');

        if (!due) {
            return res.status(404).json({ message: 'Due not found' });
        }

        // Create the payment transaction - same as chatbot
        const newTransaction = new Transaction({
            dueId: due._id,
            userId: req.user.id,
            clientId: due.clientId._id,
            amount: amount,
            type: 'paid',
            notes: notes || 'Payment received',
            date: new Date()
        });

        const savedTransaction = await newTransaction.save();

        // Update the due record - same logic as chatbot
        due.totalPaid += amount;
        due.netDue = Math.max(0, due.totalTaken - due.totalPaid);

        // Update status if fully paid - same logic as chatbot
        if (due.netDue <= 0) {
            due.status = 'paid';
            due.paidDate = new Date();
        } else if (due.totalPaid > 0) {
            due.status = 'partial';
            if (!due.paidDate) {
                due.paidDate = new Date();
            }
        }

        const updatedDue = await due.save();

        // Log the action - same as chatbot
        const userLog = new UserLog({
            userId: req.user.id,
            action: 'payment_received',
            detail: `Received payment of ₹${amount} from client: ${due.clientId.name}`
        });
        await userLog.save();

        // Refresh user stats - same as chatbot
        await refreshUserStats(req.user.id);

        res.status(200).json({
            transaction: savedTransaction,
            due: updatedDue
        });
        
    } catch (error) {
        console.error('Error processing payment:', error);
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const deleteDue = async (req, res) => {
    try {
        const due = await Due.findOne({
            _id: req.params.id,
            userId: req.user.id
        }).populate('clientId', 'name');

        if (!due) {
            return res.status(404).json({ message: 'Due not found' });
        }

        // Delete all associated transactions first - same as chatbot's clean up
        await Transaction.deleteMany({
            dueId: due._id,
            userId: req.user.id
        });

        // Then delete the due
        await Due.findByIdAndDelete(due._id);

        // Log the action - same as chatbot
        const userLog = new UserLog({
            userId: req.user.id,
            action: 'due_deleted',
            detail: `Deleted due for client: ${due.clientId.name}`
        });
        await userLog.save();

        // Update usage stats - same as chatbot
        await refreshUserStats(req.user.id);

        res.status(200).json({ message: 'Due deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};