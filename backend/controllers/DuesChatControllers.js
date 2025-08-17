// DuesChatbotProcessor.js
import { GoogleGenerativeAI } from '@google/generative-ai';
import ConversationLog from '../models/ConversationLog.js';
import UserLog from '../models/UserLog.js';
import { refreshUserStats } from '../utils/statsHelper.js';
import * as dueController from './DuesControllers.js';
import Client from '../models/Client.js';
import Due from '../models/Due.js';
import mongoose from 'mongoose';
import Transaction from '../models/Transaction.js';
// Function to classify user intent from query text using NLP
import nlp from 'compromise';
import Reminder from '../models/Reminder.js';
import sendEmail from '../utils/sendEmail.js';

// Initialize Gemini API
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Store conversation state for users
const userSessions = {};

// Function to classify user intent from query text
const intentKeywords = {
    addClient: ['add', 'new', ['client', 'customer']],
    listClients: ['list', 'clients'],
    updateClient: ['update', 'client'],
    addPayment: ['add', 'payment'],
    duesSummarySingle: [['dues', 'pending', 'balance', 'summary'], 'for'],
    duesSummaryAll: [['dues', 'summary', 'report'], ['all', 'overall', 'total']],
    listTransactions: [
        'list', 'show', 'display', 'get', 'view', 'check', 'see',
        'transaction', 'transactions', 'payment', 'payments',
        'record', 'records', 'history', 'recent', 'all'
    ],
    sendReminderNow: [
        ['send reminder now', 'send now', 'send instant reminder', 'remind now', 'immediate reminder']
    ],
    setReminder: [
        ['set reminder', 'create reminder', 'schedule reminder', 'setup reminder']  // ⚠️ removed plain 'remind'
    ],
    updateReminder: [
        ['update reminder', 'change reminder', 'edit reminder', 'modify reminder']
    ],
    listReminders: ['list', 'reminders'],
    // deleteReminder: ['delete', 'reminder'],
    addDue: ['add', 'due'],
    updateDue: ['update', 'due'],
    deleteDue: ['delete', 'due'],
    getDueDetails: ['details', 'due'],
    clientDues: ['dues', ['client', 'of', 'for']],
    listDues: ['list', 'dues'],
    calculateTotalDues: ['total', 'dues'],
    findDuesByAmount: ['find', 'amount'],
    updateDueStatus: ['mark', 'due', 'paid'],
    help: ['help']
};

// Define specific patterns that should take precedence
const specificPatterns = [
    {
        intent: 'duesSummarySingle',
        pattern: (query) => {
            return query.includes('dues') &&
                query.includes('summary') &&
                query.includes('for');
        }
    },
    {
        intent: 'duesSummaryAll',
        pattern: (query) => {
            return query.includes('dues') &&
                query.includes('summary') &&
                !query.includes('for');
        }
    }
];

// Improved matching function that calculates a score
function calculateIntentScore(query, keywords) {
    let score = 0;
    const totalKeywords = keywords.length;

    for (const keyword of keywords) {
        if (Array.isArray(keyword)) {
            // For OR conditions (any match counts)
            if (keyword.some(option => query.includes(option))) {
                score++;
            }
        } else if (query.includes(keyword)) {
            score++;
        }
    }

    return score / totalKeywords;
}


function detectUserIntent(query) {
    const lowerQuery = query.toLowerCase().trim();
    console.log("This is the Query", lowerQuery);

    // First check for specific patterns that should take precedence
    for (const { intent, pattern } of specificPatterns) {
        if (pattern(lowerQuery)) {
            console.log(`INTENT TRIGGERED: ${intent} (via specific pattern)`);
            return intent;
        }
    }

    // Calculate scores for each intent
    const scores = {};
    for (const [intent, keywords] of Object.entries(intentKeywords)) {
        scores[intent] = calculateIntentScore(lowerQuery, keywords);
    }

    // Get intents with all required keywords present
    // This is for intents that need ALL keywords to match
    const completeMatches = [];
    for (const [intent, keywords] of Object.entries(intentKeywords)) {
        // Check if all keywords are present (or at least one from OR arrays)
        const allPresent = keywords.every(keyword => {
            if (Array.isArray(keyword)) {
                return keyword.some(option => lowerQuery.includes(option));
            }
            return lowerQuery.includes(keyword);
        });

        if (allPresent) {
            completeMatches.push(intent);
        }
    }

    // If we have complete matches, sort them by specificity (number of keywords)
    if (completeMatches.length > 0) {
        completeMatches.sort((a, b) => {
            return intentKeywords[b].length - intentKeywords[a].length;
        });
        console.log(`INTENT TRIGGERED: ${completeMatches[0]} (via complete match)`);
        return completeMatches[0];
    }

    // Otherwise, find the intent with the highest score
    let bestIntent = null;
    let highestScore = 0;

    for (const [intent, score] of Object.entries(scores)) {
        if (score > highestScore) {
            highestScore = score;
            bestIntent = intent;
        }
    }

    // Only accept if the score is above a threshold
    if (highestScore >= 0.5) {
        console.log(`INTENT TRIGGERED: ${bestIntent} (score: ${highestScore.toFixed(2)})`);
        return bestIntent;
    }

    // Fallbacks for common commands (unchanged from your original)
    if (['cancel', 'stop', 'exit'].some(word => lowerQuery.includes(word))) {
        console.log("INTENT TRIGGERED: cancel");
        return 'cancel';
    }

    if (
        lowerQuery.includes('how much') ||
        (lowerQuery.includes('total') && lowerQuery.includes('due')) ||
        (lowerQuery.includes('sum') && (lowerQuery.includes('due') || lowerQuery.includes('amount'))) ||
        (lowerQuery.includes('how many') && (lowerQuery.includes('due') || lowerQuery.includes('owe')))
    ) {
        console.log("INTENT TRIGGERED: calculateTotalDues");
        return 'calculateTotalDues';
    }

    if (lowerQuery.includes('clear') && (lowerQuery.includes('due') || lowerQuery.includes('payment'))) {
        console.log("INTENT TRIGGERED: updateDueStatus");
        return 'updateDueStatus';
    }

    if (
        lowerQuery.includes('help') ||
        lowerQuery.includes('what can you do') ||
        lowerQuery.includes('how to use')
    ) {
        console.log("INTENT TRIGGERED: help");
        return 'help';
    }

    console.log("INTENT TRIGGERED: general");
    return 'general';
}
// Helper functions for processing queries

// Extract client name from natural language query
function extractClientNameFromQuery(query) {
    console.log("Attempting to extract client name from:", query);

    const normalizedQuery = query.toLowerCase().trim();
    const doc = nlp(query); // use original case for NLP accuracy

    // Step 1: Try to extract person name using NLP
    const people = doc.people().out('array');
    if (people.length > 0) {
        console.log("NLP detected name:", people[0]);
        return people[0];
    }

    // Step 2: Try exact pattern match for "for [name]" at the end of the query
    // This fixes the "dues summary for chirag" case
    const forPatternEnd = /\bfor\s+([a-z\s]+)$/i;
    const forMatchEnd = normalizedQuery.match(forPatternEnd);
    if (forMatchEnd && forMatchEnd[1]) {
        const nameCandidate = forMatchEnd[1].trim();
        console.log("Extracted via 'for [name]' pattern at end:", nameCandidate);
        return toTitleCase(nameCandidate);
    }

    // Step 3: Try more flexible preposition patterns with keywords
    const keywords = ['dues', 'payments', 'records', 'info', 'details', 'summary'];
    const prepositions = ['for', 'of', 'from', 'by'];

    for (const prep of prepositions) {
        // Try pattern: [preposition] [name]
        const prepPattern = new RegExp(`\\b${prep}\\s+([a-z\\s]+)(\\s|$)`, 'i');
        const prepMatch = normalizedQuery.match(prepPattern);
        if (prepMatch && prepMatch[1]) {
            const nameCandidate = prepMatch[1].trim();
            if (isValidName(nameCandidate)) {
                console.log(`Extracted via '${prep} [name]' pattern:`, nameCandidate);
                return toTitleCase(nameCandidate);
            }
        }

        // Try pattern: [keyword] [preposition] [name]
        for (const keyword of keywords) {
            const pattern = new RegExp(`${keyword}\\s+${prep}\\s+([a-z\\s]+)(\\s|$)`, 'i');
            const match = normalizedQuery.match(pattern);
            if (match && match[1]) {
                const nameCandidate = match[1].trim();
                if (isValidName(nameCandidate)) {
                    console.log(`Extracted via '${keyword} ${prep} [name]' pattern:`, nameCandidate);
                    return toTitleCase(nameCandidate);
                }
            }
        }
    }

    // Step 4: Direct name at end of sentence
    const directPattern = /\b(?:client|customer|name)\s+([a-z\s]+)$/i;
    const directMatch = normalizedQuery.match(directPattern);
    if (directMatch && directMatch[1]) {
        const name = directMatch[1].trim();
        if (isValidName(name)) {
            console.log("Direct pattern name match:", name);
            return toTitleCase(name);
        }
    }

    // Step 5: Look for the last word in the query that's not a common word
    const words = normalizedQuery.split(/\s+/);
    const commonWords = [
        'dues', 'summary', 'payments', 'show', 'me', 'get', 'view', 'check',
        'the', 'can', 'you', 'please', 'let', 'know', 'what', 'is', 'are',
        'list', 'all', 'pending', 'paid', 'amount', 'total'
    ];

    for (let i = words.length - 1; i >= 0; i--) {
        const word = words[i];
        if (!commonWords.includes(word) && isValidName(word)) {
            console.log("Extracted potential name from last non-common word:", word);
            return toTitleCase(word);
        }
    }

    // Step 6: If the query is very short, consider it a name
    const wordCount = normalizedQuery.split(/\s+/).length;
    if (wordCount <= 2 && isValidName(normalizedQuery)) {
        console.log("Short query assumed to be name:", normalizedQuery);
        return toTitleCase(normalizedQuery);
    }

    console.log("No client name extracted");
    return null;
}

function isValidName(name) {
    if (!name) return false;

    // Remove non-alphabetic characters except spaces
    const cleanName = name.replace(/[^a-z\s]/gi, '').trim();

    // Check if name has at least one character
    if (cleanName.length < 1) return false;

    // Check if name contains only alphabetic characters and spaces
    if (!/^[a-z\s]+$/i.test(cleanName)) return false;

    // Check if name is not just a common word
    const commonWords = [
        'dues', 'summary', 'payments', 'show', 'me', 'get', 'view', 'check',
        'the', 'can', 'you', 'please', 'let', 'know', 'what', 'is', 'are',
        'list', 'all', 'pending', 'paid', 'amount', 'total'
    ];

    if (commonWords.includes(cleanName.toLowerCase())) return false;

    return true;
}

function toTitleCase(str) {
    return str.replace(/\b\w/g, char => char.toUpperCase());
}

// Helper function to fetch due total taken amount
async function fetchSelectedDueTotalTaken(dueId) {
    try {
        const due = await Due.findById(dueId);
        return due ? due.totalTaken : 0;
    } catch (error) {
        console.error('Error fetching due details:', error);
        return 0;
    }
}

// Helper function to show field selection options
function showFieldSelectionOptions(selectedDue, contextInfo) {
    contextInfo.systemInstruction = {
        message: `You've selected ${selectedDue.clientId.name}'s due of $${selectedDue.netDue}. What would you like to update?`,
        options: [
            { id: 'reason', label: 'Reason' },
            { id: 'paymentNotes', label: 'Payment Notes' },
            { id: 'totalTaken', label: 'Total Taken' },
            { id: 'totalPaid', label: 'Total Paid' },
            { id: 'dueDate', label: 'Due Date' }
        ]
    };
}

async function handleClientDuesRetrieval(selectedClient, session, contextInfo) {
    console.log(`Selected client for immediate dues retrieval: ${JSON.stringify(selectedClient)}`);

    // Make sure we have the Due model and correct client ID
    const Due = mongoose.model('Due');
    const clientId = selectedClient._id;

    // Get the userId from the client's userId field if session.userId is undefined
    const userId = session.userId || selectedClient.userId;

    console.log(`Looking for dues with clientId: ${clientId} and userId: ${userId}`);

    try {
        // Direct query to get dues
        const clientDues = await Due.find({
            clientId: clientId,
            userId: userId
        }).lean();

        console.log(`Direct query found ${clientDues.length} dues`);

        // Sort the results manually
        clientDues.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

        // If no dues found, handle that case
        if (clientDues.length === 0) {
            session.currentState = 'idle';
            session.pendingData = {};
            contextInfo.systemInstruction = `No dues found for client ${selectedClient.name}. Let the user know and ask if they would like to add a due for this client or check dues for another client.`;
            return {
                success: true,
                message: "No dues found for this client"
            };
        }

        // Calculate totals
        const totalOutstanding = clientDues
            .filter(d => d.status !== 'paid')
            .reduce((sum, d) => sum + (d.netDue || 0), 0);

        const totalPaid = clientDues
            .filter(d => d.status === 'paid')
            .reduce((sum, d) => sum + (d.netDue || 0), 0);

        session.currentState = 'idle';
        session.pendingData = {};

        // Create the response
        const clientDuesResponse = `**Client:** ${selectedClient.name}
**Contact:** ${selectedClient.contact || 'Not specified'}
**Email:** ${selectedClient.email || 'Not specified'}

**Summary:**
Total Outstanding: $${totalOutstanding.toFixed(2)}
Total Paid: $${totalPaid.toFixed(2)}
Number of Dues: ${clientDues.length}

**DUES DETAILS:**
${clientDues.map((d, index) => {
            const formattedDue =
                `Due ${index + 1}:
Amount: $${d.netDue || 0}
Due Date: ${new Date(d.dueDate).toLocaleDateString()}
Status: ${d.status}${d.paidDate ? `\nPaid Date: ${new Date(d.paidDate).toLocaleDateString()}` : ''}${d.reason ? `\nReason: ${d.reason}` : ''}${d.paymentNotes ? `\nPayment Notes: ${d.paymentNotes}` : ''}${d.paymentsHistory?.length > 0 ? `\nPayment History: ${d.paymentsHistory.map(p => `${p.type === 'taken' ? 'Taken' : 'Paid'} $${p.amount} on ${new Date(p.date).toLocaleDateString()}${p.notes ? ` (${p.notes})` : ''}`).join('; ')}` : ''}`;
            return formattedDue;
        }).join('\n\n')}`;

        // Add raw data to context for frontend processing
        contextInfo.duesData = {
            clientName: selectedClient.name,
            clientContact: selectedClient.contact || 'Not specified',
            clientEmail: selectedClient.email || 'Not specified',
            summary: {
                totalOutstanding,
                totalPaid,
                totalDues: clientDues.length
            },
            dues: clientDues
        };

        // THIS IS THE CRITICAL FIX: Make sure the response is properly set
        contextInfo.fixedResponse = clientDuesResponse;
        contextInfo.systemInstruction = `The user wants to see dues for client ${selectedClient.name}. The complete dues information has been found.`;

        // THIS LINE IS CRITICAL: Setting this property ensures the response is displayed
        contextInfo.assistantResponse = clientDuesResponse;

        console.log("Dues retrieval successful, response prepared", clientDuesResponse);

        return {
            success: true,
            data: clientDuesResponse,
            rawDues: clientDues
        };


    } catch (error) {
        console.error("Error in dues retrieval:", error);
        session.currentState = 'idle';
        session.pendingData = {};
        contextInfo.systemInstruction = `Error finding dues for client ${selectedClient.name}: ${error.message}. Please let the user know there was an issue retrieving the dues information and suggest they try again.`;

        return {
            success: false,
            message: `Error retrieving dues: ${error.message}`
        };
    }
}

function parseTransactionQueryParams(query) {
    const queryLower = query.toLowerCase();
    const params = {
        limit: 5,      // Default to 5 recent transactions
        fromDate: null,
        toDate: null,
        showAll: false
    };

    // Check if user wants all transactions
    if (queryLower.includes('all')) {
        params.showAll = true;
        params.limit = null;
    }

    // Extract specific number of transactions
    const numberMatch = queryLower.match(/\b(\d+)\s*(recent|transactions|payments?|records?)\b/) ||
        queryLower.match(/\b(recent|latest|last)\s+(\d+)\b/);

    if (numberMatch) {
        const num = parseInt(numberMatch[1]) || parseInt(numberMatch[2]);
        if (!isNaN(num) && num > 0) {
            params.limit = num;
            params.showAll = false;
        }
    }

    // Extract date range with flexible date formats
    const dateRangeMatch = queryLower.match(
        /from\s+(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\/\-\.]\d{1,2}|\w+\s+\d{1,2}|\d{1,2}\s+\w+)\s+to\s+(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\/\-\.]\d{1,2}|\w+\s+\d{1,2}|\d{1,2}\s+\w+)/
    );

    if (dateRangeMatch) {
        try {
            params.fromDate = new Date(dateRangeMatch[1]);
            params.toDate = new Date(dateRangeMatch[2]);

            // Set end of day for toDate
            params.toDate.setHours(23, 59, 59, 999);

            // Validate dates
            if (isNaN(params.fromDate.getTime()) || isNaN(params.toDate.getTime())) {
                throw new Error("Invalid date format");
            }

            // Use date range instead of limit
            params.limit = null;
            params.showAll = false;
        } catch (error) {
            console.error("Error parsing date range:", error);
            params.fromDate = null;
            params.toDate = null;
        }
    }

    return params;
}

function buildTransactionFilter(userId, params) {
    const filter = { userId: new mongoose.Types.ObjectId(userId) };

    // Add date range if provided
    if (params.fromDate && params.toDate) {
        filter.date = { $gte: params.fromDate, $lte: params.toDate };
    }

    return filter;
}

/**
 * Fetches transactions based on filter and params
 * @param {Object} filter - MongoDB filter
 * @param {Object} params - Query parameters
 * @return {Array} Transactions
 */
async function fetchTransactions(filter, params) {
    // Build query
    let transactionQuery = Transaction.find(filter).sort({ date: -1 });

    // Apply limit if not showing all
    if (!params.showAll && params.limit) {
        transactionQuery = transactionQuery.limit(params.limit);
    }

    // Execute query
    return await transactionQuery.exec();
}

/**
 * Formats transactions with additional client and due details
 * @param {Array} transactions - Raw transactions
 * @return {Array} Formatted transactions
 */
async function formatTransactionsWithDetails(transactions) {
    const clientIds = transactions
        .filter(t => t.clientId)
        .map(t => new mongoose.Types.ObjectId(t.clientId));

    const dueIds = transactions
        .filter(t => t.dueId)
        .map(t => new mongoose.Types.ObjectId(t.dueId));

    const [clientsMap, duesMap] = await Promise.all([
        fetchEntitiesMap(Client, clientIds),
        fetchEntitiesMap(Due, dueIds)
    ]);

    return transactions.map((transaction, index) => {
        const clientName = transaction.clientId
            ? (clientsMap[transaction.clientId.toString()]?.name || 'Unknown Client')
            : 'Unknown Client';

        const dueReason = transaction.dueId
            ? (duesMap[transaction.dueId.toString()]?.reason || '')
            : '';

        const txDate = new Date(transaction.date);
        const formattedDate = txDate.toLocaleDateString(undefined, {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });

        const typeDisplay = getTransactionTypeDisplay(transaction.type);
        const notes = transaction.notes || '';

        // Build structured multi-line string
        const displayText = `
Transaction Details:
  - Date: ${formattedDate}
  - Client: ${clientName}
  - Amount: ₹${transaction.amount}
  - Type: ${typeDisplay}${dueReason ? `\n  - Due Info: ${dueReason}` : ''}${notes ? `\n  - Notes: ${notes}` : ''}
  - Note: confirm
`.trim();

        return {
            id: transaction._id.toString(),
            index: index + 1,
            date: formattedDate,
            client: clientName,
            amount: transaction.amount,
            type: typeDisplay,
            notes,
            dueInfo: dueReason ? ` - ${dueReason}` : '',
            rawDate: txDate,
            displayText // 👈 nicely formatted text
        };
    });
}

/**
 * Fetches entities and creates a map by ID
 * @param {Model} model - Mongoose model
 * @param {Array} ids - Array of entity IDs
 * @return {Object} Map of entities by ID
 */
async function fetchEntitiesMap(model, ids) {
    const map = {};

    if (ids.length > 0) {
        const entities = await model.find({ _id: { $in: ids } });
        entities.forEach(entity => {
            map[entity._id.toString()] = entity;
        });
    }

    return map;
}

/**
 * Gets display-friendly transaction type
 * @param {string} type - Raw transaction type
 * @return {string} Display-friendly type
 */
function getTransactionTypeDisplay(type) {
    const typeMap = {
        'paid': 'Payment Received',
        'taken': 'Amount Given',
        'adjustment': 'Adjustment'
    };

    return typeMap[type] || type;
}

/**
 * Creates display message for transactions
 * @param {Array} transactions - Formatted transactions
 * @param {Object} params - Query parameters
 * @return {string} Formatted display message
 */
function createTransactionDisplayMessage(transactions, params) {
    // Create appropriate header
    let header;
    if (params.fromDate && params.toDate) {
        header = `Transactions from ${params.fromDate.toLocaleDateString()} to ${params.toDate.toLocaleDateString()}`;
    } else if (params.showAll) {
        header = `All transactions`;
    } else {
        header = `${params.limit} most recent transactions`;
    }

    // Use the preformatted displayText field for each transaction
    const transactionsList = transactions.map(t => t.displayText).join('\n\n');

    // Build complete message with structured layout
    return `**${header}** (${transactions.length} total)\n\n${transactionsList}\n\nYou can view more transactions, filter by date, or add a new payment by simply asking.`;
}


function formatCurrency(amount) {
    return `₹${amount.toLocaleString('en-IN')}`;
}

/**
* Helper function to format date
*/
function formatDate(date) {
    const d = new Date(date);
    return `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getFullYear()}`;
}


// Process user queries and handle dues operations
export const processQuery = async (req, res) => {
    try {
        const { query } = req.body;
        console.log("This is the Query", query);

        const userId = req.user.id;

        // Initialize or get user session
        if (!userSessions[userId]) {
            userSessions[userId] = {
                currentState: 'idle',
                pendingAction: null,
                pendingData: {},
                history: [],
                lastActivity: Date.now()
            };
        } else {
            // Update last activity timestamp
            userSessions[userId].lastActivity = Date.now();
        }

        const session = userSessions[userId];

        // Get user data for context (moved before intent detection for potential use in detection)
        const duesData = await Due.find({ userId })
            .populate('clientId', 'name contact email')
            .sort({ dueDate: 1 });

        const clientsData = await Client.find({ userId });

        // Enhanced intent detection with context
        const intent = await detectUserIntent(query, {
            currentState: session.currentState,
            duesData,
            clientsData
        });

        // Process user input based on current state
        let response;
        const contextInfo = {
            duesData,
            clientsData,
            userId
        };

        // Determine response based on STATE + INTENT
        if (session.currentState === 'idle') {
            // Handle intents when user is in idle state
            switch (intent) {
                case 'setReminder':
                    console.log("INTENT TRIGGERED: setReminder");
                    session.currentState = 'setting_reminder';
                    session.pendingData = {
                        step: 'due',
                        reminder: {}
                    };

                    if (duesData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to set a reminder but has no dues yet. Inform them they need to add a due first and ask if they want to do that.";
                    } else {
                        contextInfo.duesList = duesData.map((d, i) => {
                            const client = clientsData.find(c => c._id.toString() === d.clientId.toString());
                            return `${i + 1}. ${client ? client.name : 'Unknown'}: ₹${d.netDue} (${d.status})`;
                        }).join('\n');
                        contextInfo.systemInstruction = "The user wants to set a reminder. Ask them to select a due from the list provided. Include the dues list in your response.";
                    }
                    break;

                case 'updateReminder':
                    console.log("INTENT TRIGGERED: updateReminder");
                    session.currentState = 'updating_reminder';
                    session.pendingData = {
                        step: 'select',
                        reminder: {}
                    };

                    if (remindersData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to update a reminder but has no reminders yet. Inform them they need to create a reminder first and ask if they want to do that.";
                    } else {
                        contextInfo.remindersList = remindersData.map((r, i) => {
                            const due = duesData.find(d => d._id.toString() === r.dueId.toString());
                            const client = clientsData.find(c => due && c._id.toString() === due.clientId.toString());
                            return `${i + 1}. ${r.recipientType === 'user' ? 'Self' : client ? client.name : 'Unknown'}: ${r.method}, ${new Date(r.reminderDate).toLocaleDateString()}`;
                        }).join('\n');
                        contextInfo.systemInstruction = "The user wants to update a reminder. Ask them to select a reminder from the list provided. Include the reminders list in your response.";
                    }
                    break;

                case 'sendReminderNow':
                    console.log("INTENT TRIGGERED: sendReminderNow");
                    session.currentState = 'sending_reminder';
                    session.pendingData = {
                        step: 'due',
                        reminder: {
                            sendImmediately: true
                        }
                    };

                    try {
                        // ✅ Fetch fresh data
                        const duesData = await Due.find();
                        const clientsData = await Client.find();
                        console.log("Dues:", duesData);
                        console.log("Clients:", clientsData);


                        if (!duesData || duesData.length === 0) {
                            session.currentState = 'idle';
                            contextInfo.systemInstruction = "The user wants to send a reminder, but there are no pending dues in the system.";
                            break;
                        }

                        const relevantDues = duesData.filter(d => ['pending', 'overdue', 'partial'].includes(d.status));

                        if (relevantDues.length === 0) {
                            session.currentState = 'idle';
                            contextInfo.systemInstruction = "No pending or overdue dues.";
                            break;
                        }

                        contextInfo.duesList = relevantDues.map((d, i) => {
                            const client = clientsData.find(c => c._id.toString() === d.clientId.toString());
                            const reminderStatus = d.reminderSent ? " [Reminded before]" : "";
                            return `${i + 1}. ${client ? client.name : 'Unknown'}: ₹${d.netDue} (${d.status})${reminderStatus}`;
                        }).join('\n');

                        contextInfo.systemInstruction = "The user wants to send a payment reminder immediately. Ask them to select a due...";
                    } catch (error) {
                        console.error("Error in sendReminderNow intent:", error);
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "There was an error processing the reminder request.";
                    }
                    break;

                case 'addClient':
                    console.log("INTENT TRIGGERED: adding a new clients or customer");
                    session.currentState = 'adding_client';
                    session.pendingData = {
                        step: 'name',
                        client: {}
                    };
                    contextInfo.systemInstruction = "The user wants to add a new client. Ask for the client's name in a conversational way.";
                    break;

                case 'listClients':
                    console.log("INTENT TRIGGERED: listing all the clients or customer");
                    if (clientsData.length === 0) {
                        contextInfo.systemInstruction = "The user wants to see their clients but they don't have any. Let them know and ask if they want to add one.";
                    } else {
                        contextInfo.clientsListResponse = clientsData.map(c =>
                            `Name: ${c.name}, Contact: ${c.contact}, Email: ${c.email || 'N/A'}, Address: ${c.address || 'N/A'}`
                        ).join('\n\n');

                        contextInfo.systemInstruction = "Show the user their clients list and ask if they need more information about any of them. Include the clients list in your response.";
                    }
                    break;

                case 'addPayment':
                    console.log("INTENT TRIGGERED: addPayment");
                    console.log("Before setting state: ", session.currentState);
                    session.currentState = 'adding_payment';
                    console.log("After setting state: ", session.currentState);
                    session.pendingData = {
                        step: 'client',
                        payment: {}
                    };

                    // SOLUTION: Immediately create client options and set system instruction
                    // This ensures clickable options are shown without needing another message
                    contextInfo.clientOptions = clientsData.map((client) => ({
                        id: client._id.toString(),
                        label: client.name,
                        data: { name: client.name }
                    }));

                    contextInfo.systemInstruction = {
                        message: "Please select a client for the payment:",
                        options: contextInfo.clientOptions
                    };
                    break;

                case 'listTransactions':
                    console.log("INTENT TRIGGERED: listTransactions");
                    session.currentState = 'idle';

                    try {
                        // Extract query parameters
                        const queryParams = parseTransactionQueryParams(query);

                        // Build filter based on extracted parameters
                        const filter = buildTransactionFilter(userId, queryParams);

                        // Fetch and format transactions
                        const transactions = await fetchTransactions(filter, queryParams);

                        if (transactions.length === 0) {
                            contextInfo.systemInstruction = "No transactions found matching your criteria. You can try adjusting your search parameters or viewing recent transactions.";
                            break;
                        }

                        // Format transactions with additional details
                        const formattedTransactions = await formatTransactionsWithDetails(transactions);

                        // Prepare display message with header based on filter type
                        const displayMessage = createTransactionDisplayMessage(formattedTransactions, queryParams);

                        // Add transaction details to context for potential follow-up
                        contextInfo.transactions = formattedTransactions;

                        // Return results without selection options
                        contextInfo.systemInstruction = displayMessage;

                    } catch (error) {
                        console.error('Error processing transactions:', error);
                        contextInfo.systemInstruction = `I encountered an issue while retrieving your transactions. Please try again or refine your search criteria.`;
                    }
                    break;

                case 'duesSummarySingle':
                    console.log("INTENT TRIGGERED: duesSummarySingle");
                    session.currentState = 'idle';

                    try {
                        // STEP 1: Extract client name from query (similar to clientDues)
                        console.log("This is the Query", query);
                        const extractedName = extractClientNameFromQuery(query);
                        console.log("Extracted name from initial query:", extractedName);

                        if (!extractedName) {
                            contextInfo.systemInstruction = "I couldn't identify which client you're asking about. Please provide a client name, for example 'Show dues summary for John'.";
                            break;
                        }

                        // STEP 2: Try to find matching clients by name (similar to clientDues)
                        console.log("Attempting to find client with name:", extractedName);
                        const clientsData = await Client.find({ userId });

                        const matchingClients = clientsData.filter(client =>
                            client.name.toLowerCase().includes(extractedName.toLowerCase())
                        );
                        console.log(`Found ${matchingClients.length} matching clients`);

                        // STEP 3: Handle different matching scenarios (similar to clientDues)
                        if (matchingClients.length === 0) {
                            contextInfo.systemInstruction = `I couldn't find a client named "${extractedName}" in your records. Please check the spelling or try with a different client name.`;
                            break;
                        } else if (matchingClients.length > 1) {
                            const clientList = matchingClients.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                            contextInfo.systemInstruction = `Found multiple clients matching "${extractedName}". Please specify which one you mean:\n${clientList}`;
                            break;
                        }

                        // STEP 4: We have exactly one match, use that client
                        const client = matchingClients[0];

                        // Fetch all dues for this client using the ID
                        const dues = await Due.find({
                            userId,
                            clientId: client._id
                        }).sort({ dueDate: 1 });

                        if (dues.length === 0) {
                            contextInfo.systemInstruction = `There are no dues recorded for client ${client.name} (ID: ${client._id}).`;
                            break;
                        }

                        // Fetch all transactions for this client using the ID
                        const transactions = await Transaction.find({
                            userId,
                            clientId: client._id
                        });

                        // Calculate totals
                        let totalTaken = 0;
                        let totalPaid = 0;

                        transactions.forEach(transaction => {
                            if (transaction.type === 'taken') {
                                totalTaken += transaction.amount;
                            } else if (transaction.type === 'paid') {
                                totalPaid += transaction.amount;
                            }
                        });

                        const outstandingBalance = totalTaken - totalPaid;

                        // Count pending dues
                        const pendingDues = dues.filter(due => due.status === 'pending' || due.status === 'overdue' || due.status === 'partial');
                        const numberOfPendingDues = pendingDues.length;

                        // Get next due date
                        const nextDue = pendingDues.length > 0 ? pendingDues[0] : null;
                        const nextDueDate = nextDue ? formatDate(nextDue.dueDate) : 'None';

                        // Get latest note
                        const latestTransaction = transactions.sort((a, b) => b.date - a.date)[0];
                        const latestNote = latestTransaction ? latestTransaction.notes : '';

                        // Prepare pending dues list
                        const pendingDuesList = pendingDues.map(due => {
                            const dueTransactions = transactions.filter(t => t.dueId.toString() === due._id.toString());
                            let dueTaken = 0;
                            let duePaid = 0;

                            dueTransactions.forEach(t => {
                                if (t.type === 'taken') dueTaken += t.amount;
                                if (t.type === 'paid') duePaid += t.amount;
                            });

                            const remaining = dueTaken - duePaid;

                            return {
                                date: formatDate(due.dueDate),
                                amount: formatCurrency(remaining),
                                reason: due.reason || 'Not specified',
                                status: due.status
                            };
                        });

                        // Format the summary message (similar to clientDues result handling)
                        let summaryMessage = `**Client Name:** ${client.name}\n`;
                        summaryMessage += `**Total Dues Taken:** ${formatCurrency(totalTaken)}\n`;
                        summaryMessage += `**Total Payments Made:** ${formatCurrency(totalPaid)}\n`;
                        summaryMessage += `**Outstanding Balance:** ${formatCurrency(outstandingBalance)}\n`;
                        summaryMessage += `**Number of Pending Dues:** ${numberOfPendingDues}\n`;
                        summaryMessage += `**Next Due Date:** ${nextDueDate}\n`;

                        if (latestNote) {
                            summaryMessage += `**Latest Note:** "${latestNote}"\n`;
                        }

                        // Add pending dues list if there are any
                        if (pendingDuesList.length > 0) {
                            summaryMessage += '\n**Pending Dues:**\n';
                            pendingDuesList.forEach((due, index) => {
                                summaryMessage += `${index + 1}. Due on ${due.date}: ${due.amount} - "${due.reason}" (${due.status})\n`;
                            });
                        }

                        // Store the client and dues info in context for potential follow-up (similar to clientDues)
                        contextInfo.currentClient = client;
                        contextInfo.clientDues = pendingDuesList;

                        // Use fixedResponse like in clientDues
                        contextInfo.fixedResponse = summaryMessage;
                        contextInfo.systemInstruction = `CRITICAL INSTRUCTION: The user wants to see the dues summary for a specific client. YOU MUST RESPOND WITH THE EXACT TEXT PROVIDED BELOW WITHOUT ANY MODIFICATIONS:\n\n${summaryMessage}`;

                    } catch (error) {
                        console.error('Error fetching client dues summary:', error);
                        contextInfo.systemInstruction = `I encountered an issue while retrieving the dues summary. Please try again later.`;
                    }
                    break;

                case 'duesSummaryAll':
                    console.log("INTENT TRIGGERED: duesSummaryAll");
                    session.currentState = 'idle';

                    try {
                        // STEP 1: Fetch all clients for this user
                        console.log("Fetching all clients for user:", userId);
                        const clientsData = await Client.find({ userId });

                        if (clientsData.length === 0) {
                            contextInfo.systemInstruction = "You don't have any clients in your records yet. Would you like to add a client first?";
                            break;
                        }

                        // STEP 2: Fetch all dues for all clients
                        const allDues = await Due.find({ userId });

                        // STEP 3: Fetch all transactions for all clients
                        const allTransactions = await Transaction.find({ userId });

                        // STEP 4: Calculate aggregated data
                        let totalOutstandingAmount = 0;
                        let totalDuesTaken = 0;
                        let totalPaymentsReceived = 0;
                        let clientsWithDues = 0;

                        // Object to track individual client balances
                        const clientBalances = {};

                        // Process all transactions to calculate client balances
                        allTransactions.forEach(transaction => {
                            const clientId = transaction.clientId.toString();

                            // Initialize client balance if not exist
                            if (!clientBalances[clientId]) {
                                clientBalances[clientId] = {
                                    taken: 0,
                                    paid: 0,
                                    balance: 0,
                                    clientRef: null
                                };
                            }

                            // Update based on transaction type
                            if (transaction.type === 'taken') {
                                clientBalances[clientId].taken += transaction.amount;
                                totalDuesTaken += transaction.amount;
                            } else if (transaction.type === 'paid') {
                                clientBalances[clientId].paid += transaction.amount;
                                totalPaymentsReceived += transaction.amount;
                            }

                            // Recalculate balance
                            clientBalances[clientId].balance = clientBalances[clientId].taken - clientBalances[clientId].paid;
                        });

                        // Link client data to balances and count clients with dues
                        clientsData.forEach(client => {
                            const clientId = client._id.toString();

                            // Create entry if client has no transactions yet
                            if (!clientBalances[clientId]) {
                                clientBalances[clientId] = {
                                    taken: 0,
                                    paid: 0,
                                    balance: 0,
                                    clientRef: client
                                };
                            } else {
                                clientBalances[clientId].clientRef = client;
                            }

                            // Count clients with outstanding balance
                            if (clientBalances[clientId].balance > 0) {
                                clientsWithDues++;
                                totalOutstandingAmount += clientBalances[clientId].balance;
                            }
                        });

                        // STEP 5: Get top clients with highest dues
                        const clientsArray = Object.values(clientBalances)
                            .filter(data => data.balance > 0)
                            .sort((a, b) => b.balance - a.balance);

                        const topClients = clientsArray.slice(0, 3).map(data => ({
                            name: data.clientRef.name,
                            balance: data.balance
                        }));

                        // STEP 6: Format the summary message
                        let summaryMessage = `📊 **Overall Dues Summary**\n`;
                        summaryMessage += `**Total Clients with Dues:** ${clientsWithDues}\n`;
                        summaryMessage += `**Total Outstanding Amount:** ${formatCurrency(totalOutstandingAmount)}\n`;
                        summaryMessage += `**Total Dues Taken:** ${formatCurrency(totalDuesTaken)}\n`;
                        summaryMessage += `**Total Payments Received:** ${formatCurrency(totalPaymentsReceived)}\n`;

                        if (topClients.length > 0) {
                            summaryMessage += `\n**Top ${Math.min(3, topClients.length)} Clients with Highest Dues:**\n`;
                            topClients.forEach((client, index) => {
                                summaryMessage += `${index + 1}. ${client.name} – ${formatCurrency(client.balance)}\n`;
                            });
                        }

                        // Store summary data in context for potential follow-up
                        contextInfo.clientsSummary = {
                            totalClients: clientsData.length,
                            clientsWithDues,
                            totalOutstanding: totalOutstandingAmount,
                            totalTaken: totalDuesTaken,
                            totalPaid: totalPaymentsReceived,
                            topClients
                        };

                        // Set fixed response for assistant
                        contextInfo.fixedResponse = summaryMessage;
                        contextInfo.systemInstruction = `CRITICAL INSTRUCTION: The user wants to see the overall dues summary for all clients. YOU MUST RESPOND WITH THE EXACT TEXT PROVIDED BELOW WITHOUT ANY MODIFICATIONS:\n\n${summaryMessage}`;

                    } catch (error) {
                        console.error('Error generating overall dues summary:', error);
                        contextInfo.systemInstruction = `I encountered an issue while retrieving the overall dues summary. Please try again later.`;
                    }
                    break;

                case 'addDue':
                    console.log("INTENT TRIGGERED: addDue");
                    session.currentState = 'adding_due';
                    session.pendingData = {
                        step: 'client',
                        due: {}
                    };

                    if (clientsData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to add a new due but has no clients yet. Inform them they need to add a client first and ask if they want to do that.";
                    } else {
                        contextInfo.clientList = clientsData.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                        contextInfo.systemInstruction = "The user wants to add a new due. Ask them to select a client from the list provided. Include the client list in your response.";
                    }
                    break;

                case 'updateDue':
                    console.log("INTENT TRIGGERED: updateDue");
                    console.log("Before setting state: ", session.currentState);
                    session.currentState = 'updating_due';
                    console.log("After setting state: ", session.currentState);
                    session.pendingData = {
                        step: 'select_due'
                    };

                    // SOLUTION: Immediately handle the updating_due state here
                    // This ensures clickable options are shown without needing another message

                    // Create clickable options for dues selection
                    contextInfo.duesList = duesData.map((d) => ({
                        id: d._id, // Use the actual due ID as the option ID
                        label: `${d.clientId.name}: $${d.netDue} (Due: ${new Date(d.dueDate).toLocaleDateString()})`,
                        data: {
                            client: d.clientId.name,
                            amount: d.netDue,
                            dueDate: new Date(d.dueDate).toLocaleDateString(),
                            status: d.status
                        }
                    }));

                    contextInfo.systemInstruction = {
                        message: "Select a due by clicking on one of the options below:",
                        options: contextInfo.duesList
                    };
                    break;

                case 'updateDueStatus':
                    console.log("INTENT TRIGGERED: updateDueStatus");

                    session.currentState = 'updating_due_status';
                    session.pendingData = {
                        step: 'select_due'
                    };

                    if (duesData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to update a due status but has no dues yet. Inform them they need to add dues first and ask if they want to do that.";
                    } else {
                        contextInfo.duesList = duesData.map((d, i) =>
                            `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                        ).join('\n');

                        contextInfo.systemInstruction = "The user wants to update a due status. Ask them to select a due from the list provided. Include the dues list in your response.";
                    }
                    break;

                case 'deleteDue':
                    console.log("INTENT TRIGGERED: deleteDue");
                    session.currentState = 'deleting_due';
                    session.pendingData = {
                        step: 'select_due'
                    };

                    if (duesData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to delete a due but has no dues yet. Inform them they need to add dues first and ask if they want to do that.";
                    } else {
                        contextInfo.duesList = duesData.map((d, i) =>
                            `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                        ).join('\n');

                        contextInfo.systemInstruction = "The user wants to delete a due. Ask them to select a due from the list provided. Include the dues list in your response.";
                    }
                    break;

                case 'getDueDetails':
                    console.log("INTENT TRIGGERED: getDueDetails");
                    session.currentState = 'getting_due_details';
                    session.pendingData = {
                        step: 'select_due'
                    };

                    if (duesData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to see due details but has no dues yet. Inform them they need to add dues first and ask if they want to do that.";
                    } else {
                        contextInfo.duesList = duesData.map((d, i) =>
                            `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                        ).join('\n');

                        contextInfo.systemInstruction = "The user wants to see due details. Ask them to select a due from the list provided. Include the dues list in your response.";
                    }
                    break;

                case 'listDues':
                    console.log("INTENT TRIGGERED: listDues");
                    console.log("Query:", query);

                    if (duesData.length === 0) {
                        contextInfo.systemInstruction = "The user wants to see their dues but they don't have any. Let them know and ask if they want to add one.";
                    } else {
                        const statusFilter = query.toLowerCase().includes('paid') ? 'paid' :
                            query.toLowerCase().includes('pending') ? 'pending' :
                                query.toLowerCase().includes('partial') ? 'partial' :
                                    query.toLowerCase().includes('overdue') ? 'overdue' : null;

                        console.log("Status filter applied:", statusFilter);

                        let filteredDues = duesData;
                        if (statusFilter) {
                            filteredDues = duesData.filter(d => d.status === statusFilter);
                        }

                        if (filteredDues.length === 0) {
                            contextInfo.statusFilter = statusFilter;
                            contextInfo.systemInstruction = `The user wants to see their ${statusFilter || ''} dues but they don't have any with that status. Let them know and suggest options.`;
                        } else {
                            // Format dues as plain text with clear separators
                            const duesListFormatted = filteredDues.map(d => {
                                // Format payment history if it exists
                                const paymentHistory = d.paymentsHistory && d.paymentsHistory.length > 0
                                    ? `\nPayment History: ${d.paymentsHistory.map(p =>
                                        `${p.type === 'taken' ? 'Taken' : 'Paid'} $${p.amount} on ${new Date(p.date).toLocaleDateString()}${p.notes ? ` (${p.notes})` : ''}`
                                    ).join('; ')}`
                                    : '';

                                return `Client: ${d.clientId.name}\nNet Due: $${d.netDue}\nOriginal Amount: $${d.totalTaken}\nPaid So Far: $${d.totalPaid}${paymentHistory}\nDue Date: ${new Date(d.dueDate).toLocaleDateString()}${d.paidDate ? `\nPaid Date: ${new Date(d.paidDate).toLocaleDateString()}` : ''}\nStatus: ${d.status}${d.reason ? `\nReason: ${d.reason}` : ''}${d.paymentNotes ? `\nPayment Notes: ${d.paymentNotes}` : ''}`;
                            }).join('\n\n----------------------------------------\n\n');

                            contextInfo.duesListResponse = duesListFormatted;
                            contextInfo.statusFilter = statusFilter;
                            contextInfo.fixedResponse = `Here's a list of your ${statusFilter || 'current'} dues:\n\n${duesListFormatted}\n\nIs there anything specific you'd like to know about any of these dues?`;
                            contextInfo.systemInstruction = `CRITICAL INSTRUCTION: The user is asking to see their dues list. YOU MUST RESPOND WITH THE EXACT TEXT PROVIDED BELOW WITHOUT ANY MODIFICATIONS: ${contextInfo.fixedResponse}`;
                        }
                    }
                    break;

                case 'calculateTotalDues':
                    console.log("INTENT TRIGGERED: calculateTotalDues");
                    console.log("Query:", query);

                    if (duesData.length === 0) {
                        contextInfo.systemInstruction = "The user wants to know the total amount due, but they don't have any dues records. Let them know and ask if they want to add one.";
                    } else {
                        // Check if query is asking about money they owe vs money owed to them
                        const isOwingQuery = (
                            query.toLowerCase().includes('i owe') ||
                            (query.toLowerCase().includes('owe') && !query.toLowerCase().includes('owe me') && !query.toLowerCase().includes('owes') && !query.toLowerCase().includes('owing')) ||
                            query.toLowerCase().includes('my debt') ||
                            query.toLowerCase().includes('i need to pay') ||
                            query.toLowerCase().includes('i borrowed')
                        );

                        console.log("Is owing query:", isOwingQuery);

                        // Calculate total outstanding dues
                        let totalOutstanding = 0;
                        let clientsWithDues = new Set();

                        // Special handling for queries about specific clients
                        const clientNameQuery = query.match(/does (.*?) owe|owes (.*?)(?: |$)|(.*?) owes|(.*?) dues/i);
                        const clientName = clientNameQuery ?
                            (clientNameQuery[1] || clientNameQuery[2] || clientNameQuery[3] || clientNameQuery[4]) : null;

                        console.log("Client name from query:", clientName);

                        // Detailed breakdown for response
                        const duesBreakdown = duesData
                            .filter(due => due.status !== 'paid')
                            // If a specific client name was mentioned, filter for just that client
                            .filter(due => {
                                if (!clientName) return true;
                                const clientFullName = due.clientId && due.clientId.name ? due.clientId.name.toLowerCase() : '';
                                return clientFullName.includes(clientName.toLowerCase());
                            })
                            .map(due => {
                                const dueAmount = isOwingQuery ? -due.netDue : due.netDue;

                                if (dueAmount > 0) {  // Only count positive amounts based on perspective
                                    totalOutstanding += dueAmount;
                                    if (due.clientId && due.clientId._id) {
                                        clientsWithDues.add(due.clientId._id.toString());
                                    }

                                    return {
                                        name: due.clientId && due.clientId.name ? due.clientId.name : 'Unknown Client',
                                        amount: dueAmount.toFixed(2),
                                        status: due.status
                                    };
                                }
                                return null;
                            })
                            .filter(item => item !== null);  // Remove null entries

                        console.log("Total outstanding:", totalOutstanding);
                        console.log("Clients with dues:", clientsWithDues.size);
                        console.log("Dues breakdown count:", duesBreakdown.length);

                        // Format response based on results
                        if (duesBreakdown.length === 0) {
                            if (clientName) {
                                if (isOwingQuery) {
                                    contextInfo.fixedResponse = `Based on your records, you don't currently owe any money to ${clientName}.`;
                                } else {
                                    contextInfo.fixedResponse = `Based on your records, ${clientName} doesn't currently owe you any money.`;
                                }
                            } else if (isOwingQuery) {
                                contextInfo.fixedResponse = `Based on your records, you don't currently owe any money to your clients.`;
                            } else {
                                contextInfo.fixedResponse = `Based on your records, none of your clients currently owe you any money.`;
                            }
                        } else {
                            // Format the breakdown text
                            const breakdownText = duesBreakdown.map(item =>
                                `${item.name}: $${item.amount} (${item.status})`
                            ).join('\n');

                            contextInfo.totalDuesAmount = totalOutstanding.toFixed(2);
                            contextInfo.pendingClientsCount = clientsWithDues.size;

                            if (clientName) {
                                if (isOwingQuery) {
                                    contextInfo.fixedResponse = `The total amount you owe to ${clientName} is ${totalOutstanding.toFixed(2)}.\n\nHere's the breakdown:\n${breakdownText}\n\nWould you like to update any of these records or add a new payment?`;
                                } else {
                                    contextInfo.fixedResponse = `${clientName} still owes you a total of ${totalOutstanding.toFixed(2)}.\n\nHere's the breakdown:\n${breakdownText}\n\nWould you like to update any of these dues or add a new payment?`;
                                }
                            } else if (isOwingQuery) {
                                contextInfo.fixedResponse = `The total amount you owe to your clients is ${totalOutstanding.toFixed(2)} to ${clientsWithDues.size} client${clientsWithDues.size !== 1 ? 's' : ''}.\n\nHere's the breakdown:\n${breakdownText}\n\nWould you like to update any of these records or add a new payment?`;
                            } else {
                                contextInfo.fixedResponse = `The total amount you still need to collect is ${totalOutstanding.toFixed(2)} from ${clientsWithDues.size} client${clientsWithDues.size !== 1 ? 's' : ''}.\n\nHere's the breakdown:\n${breakdownText}\n\nWould you like to update any of these dues or add a new payment?`;
                            }
                        }

                        contextInfo.systemInstruction = `CRITICAL INSTRUCTION: The user is asking about the total dues amount. YOU MUST RESPOND WITH THE EXACT TEXT PROVIDED BELOW WITHOUT ANY MODIFICATIONS: ${contextInfo.fixedResponse}`;
                    }
                    break;

                case 'clientDues':
                    console.log("INTENT TRIGGERED: clientDues");

                    if (clientsData.length === 0) {
                        session.currentState = 'idle';
                        contextInfo.systemInstruction = "The user wants to see dues for a client but has no clients yet. Inform them they need to add a client first and ask if they want to do that.";
                    } else {
                        // STEP 1: Always extract name from query
                        console.log("This is the Query", query);
                        const extractedName = extractClientNameFromQuery(query);
                        console.log("Extracted name from initial query:", extractedName);

                        // STEP 2: Set state
                        session.currentState = 'finding_client_dues';

                        // STEP 3: Store pending data
                        session.pendingData = {
                            step: 'select_client',
                            initialQuery: query,
                            extractedName: extractedName
                        };

                        // STEP 4: Try to find the client immediately
                        if (extractedName) {
                            console.log("Attempting to find client with name:", extractedName);
                            const matchingClients = clientsData.filter(client =>
                                client.name.toLowerCase().includes(extractedName.toLowerCase())
                            );
                            console.log(`Found ${matchingClients.length} matching clients`);

                            if (matchingClients.length === 1) {
                                const selectedClient = matchingClients[0];
                                console.log("Auto-selected client:", selectedClient.name);

                                const result = await handleClientDuesRetrieval(selectedClient, session, contextInfo);

                                console.log("Result from dues retrieval:", result);

                                if (result && result.success && result.data) {
                                    contextInfo.fixedResponse = result.data;
                                    contextInfo.systemInstruction = `CRITICAL INSTRUCTION: The user wants to see the dues for a specific client. YOU MUST RESPOND WITH THE EXACT TEXT PROVIDED BELOW WITHOUT ANY MODIFICATIONS:\n\n${result.data}`;
                                }

                            } else if (matchingClients.length > 1) {
                                session.pendingData.matchingClients = matchingClients;
                                contextInfo.clientList = matchingClients.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                                contextInfo.systemInstruction = `Found multiple clients matching "${extractedName}". Ask the user to select one from the list:\n${contextInfo.clientList}`;
                            } else {
                                contextInfo.clientList = clientsData.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                                contextInfo.systemInstruction = `No clients found matching "${extractedName}". Ask the user to select a client from the list:\n${contextInfo.clientList}`;
                            }
                        } else {
                            contextInfo.clientList = clientsData.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                            contextInfo.systemInstruction = "The user wants to see dues for a client. Ask them to select a client from the list provided.";
                        }
                    }
                    break;

                case 'cancel':
                    console.log("INTENT TRIGGERED: cancel");
                    // Reset any ongoing process
                    session.currentState = 'idle';
                    session.pendingData = {};
                    contextInfo.systemInstruction = "The user wants to cancel the current operation. Acknowledge this and ask how else you can help them.";
                    break;

                case 'help':
                    console.log("INTENT TRIGGERED: help");
                    contextInfo.systemInstruction = "The user is asking for help. Explain what the dues tracking assistant can do, including adding clients, adding dues, updating statuses, and viewing information. Be friendly and conversational.";
                    break;

                default:
                    console.log("INTENT TRIGGERED: default (unrecognized intent)", intent);
                    // Let Gemini handle general conversation without special instructions
                    break;
            }

        } else if (session.currentState === 'setting_reminder') {
            // Handle setting reminder state
            const { step, reminder } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled setting a reminder. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'due':
                        // Find due by ID or reference number
                        let selectedDue;

                        if (!isNaN(query.trim())) {
                            // User selected by number
                            const index = parseInt(query.trim()) - 1;
                            if (index >= 0 && index < duesData.length) {
                                selectedDue = duesData[index];
                            }
                        } else {
                            // User selected by client name (find the first due for that client)
                            const clientName = query.trim().toLowerCase();
                            const client = clientsData.find(c => c.name.toLowerCase() === clientName);

                            if (client) {
                                selectedDue = duesData.find(d => d.clientId.toString() === client._id.toString());
                            }
                        }

                        if (!selectedDue) {
                            contextInfo.duesList = duesData.map((d, i) => {
                                const client = clientsData.find(c => c._id.toString() === d.clientId.toString());
                                return `${i + 1}. ${client ? client.name : 'Unknown'}: ₹${d.netDue} (${d.status})`;
                            }).join('\n');

                            contextInfo.systemInstruction = "The user tried to select a due but the selection was not found. Ask them to select a due by number or client name from the list. Include the dues list in your response.";
                        } else {
                            const client = clientsData.find(c => c._id.toString() === selectedDue.clientId.toString());

                            reminder.dueId = selectedDue._id;
                            reminder.userId = userId;
                            reminder.dueName = `${client ? client.name : 'Unknown'}: ₹${selectedDue.netDue}`; // For reference

                            // Move to recipient type step
                            session.pendingData.step = 'recipientType';
                            contextInfo.systemInstruction = `The user has selected the due for ${reminder.dueName}. Now ask who the reminder is for - themselves (user) or the client.`;
                        }
                        break;

                    case 'recipientType':
                        const recipientInput = query.trim().toLowerCase();

                        if (recipientInput.includes('me') || recipientInput.includes('myself') || recipientInput.includes('user')) {
                            reminder.recipientType = 'user';
                            session.pendingData.step = 'method';
                            contextInfo.systemInstruction = "The user wants to set a reminder for themselves. Ask which method they prefer: email, SMS, or notification.";
                        } else if (recipientInput.includes('client') || recipientInput.includes('customer')) {
                            reminder.recipientType = 'client';
                            session.pendingData.step = 'method';
                            contextInfo.systemInstruction = "The user wants to set a reminder for the client. Ask which method they prefer: email or SMS.";
                        } else {
                            contextInfo.systemInstruction = "The user's selection wasn't clear. Ask them to specify whether the reminder is for themselves or for the client.";
                        }
                        break;

                    case 'method':
                        const methodInput = query.trim().toLowerCase();

                        if (methodInput.includes('email')) {
                            reminder.method = 'email';
                            session.pendingData.step = 'contactInfo';

                            if (reminder.recipientType === 'user') {
                                // For user, we might already have their email
                                reminder.email = userData.email || '';

                                if (reminder.email) {
                                    session.pendingData.step = 'date';
                                    contextInfo.systemInstruction = `The user has selected email as the method. We'll use their account email: ${reminder.email}. Now ask for the reminder date (format: YYYY-MM-DD).`;
                                } else {
                                    contextInfo.systemInstruction = "The user has selected email as the method. Ask for their email address.";
                                }
                            } else {
                                // For client, try to get email from client data
                                const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                                const client = clientsData.find(c => c._id.toString() === due.clientId.toString());
                                reminder.email = client && client.email ? client.email : '';

                                if (reminder.email) {
                                    session.pendingData.step = 'date';
                                    contextInfo.systemInstruction = `The user has selected email as the method. We'll use the client's email: ${reminder.email}. Now ask for the reminder date (format: YYYY-MM-DD).`;
                                } else {
                                    contextInfo.systemInstruction = "The user has selected email as the method. Ask for the client's email address.";
                                }
                            }
                        } else if (methodInput.includes('sms') || methodInput.includes('text') || methodInput.includes('message')) {
                            reminder.method = 'sms';
                            session.pendingData.step = 'contactInfo';

                            if (reminder.recipientType === 'user') {
                                // For user, we might already have their phone
                                reminder.phone = userData.phone || '';

                                if (reminder.phone) {
                                    session.pendingData.step = 'date';
                                    contextInfo.systemInstruction = `The user has selected SMS as the method. We'll use their account phone number: ${reminder.phone}. Now ask for the reminder date (format: YYYY-MM-DD).`;
                                } else {
                                    contextInfo.systemInstruction = "The user has selected SMS as the method. Ask for their phone number.";
                                }
                            } else {
                                // For client, try to get phone from client data
                                const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                                const client = clientsData.find(c => c._id.toString() === due.clientId.toString());
                                reminder.phone = client && client.contact ? client.contact : '';

                                if (reminder.phone) {
                                    session.pendingData.step = 'date';
                                    contextInfo.systemInstruction = `The user has selected SMS as the method. We'll use the client's phone: ${reminder.phone}. Now ask for the reminder date (format: YYYY-MM-DD).`;
                                } else {
                                    contextInfo.systemInstruction = "The user has selected SMS as the method. Ask for the client's phone number.";
                                }
                            }
                        } else if (reminder.recipientType === 'user' && (methodInput.includes('notification') || methodInput.includes('app'))) {
                            reminder.method = 'notification';
                            session.pendingData.step = 'date';
                            contextInfo.systemInstruction = "The user has selected in-app notification as the method. Now ask for the reminder date (format: YYYY-MM-DD).";
                        } else {
                            contextInfo.systemInstruction = "The user's selection wasn't clear. Ask them to specify the reminder method: email, SMS, or notification (for self only).";
                        }
                        break;

                    case 'contactInfo':
                        const contactInfo = query.trim();

                        if (reminder.method === 'email') {
                            // Validate email format
                            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                            if (emailRegex.test(contactInfo)) {
                                reminder.email = contactInfo;
                                session.pendingData.step = 'date';
                                contextInfo.systemInstruction = "Email has been recorded. Now ask for the reminder date (format: YYYY-MM-DD).";
                            } else {
                                contextInfo.systemInstruction = "The email format appears to be invalid. Please ask the user to enter a valid email address.";
                            }
                        } else if (reminder.method === 'sms') {
                            // Basic phone validation (can be enhanced)
                            if (contactInfo.replace(/[^0-9]/g, '').length >= 10) {
                                reminder.phone = contactInfo;
                                session.pendingData.step = 'date';
                                contextInfo.systemInstruction = "Phone number has been recorded. Now ask for the reminder date (format: YYYY-MM-DD).";
                            } else {
                                contextInfo.systemInstruction = "The phone number appears to be invalid. Please ask the user to enter a valid phone number.";
                            }
                        }
                        break;

                    case 'date':
                        let reminderDate;

                        if (query.toLowerCase() === 'today') {
                            reminderDate = new Date();
                        } else if (query.toLowerCase() === 'tomorrow') {
                            reminderDate = new Date();
                            reminderDate.setDate(reminderDate.getDate() + 1);
                        } else {
                            try {
                                reminderDate = new Date(query);
                                if (isNaN(reminderDate.getTime())) {
                                    contextInfo.systemInstruction = "The user provided an invalid date format. Ask them to use YYYY-MM-DD format or say 'today' or 'tomorrow'.";
                                    break;
                                }
                            } catch (error) {
                                contextInfo.systemInstruction = "The user provided an invalid date format. Ask them to use YYYY-MM-DD format or say 'today' or 'tomorrow'.";
                                break;
                            }
                        }

                        reminder.reminderDate = reminderDate;
                        session.pendingData.step = 'message';
                        contextInfo.systemInstruction = "The reminder date has been set. Now ask for the reminder message content.";
                        break;

                    case 'message':
                        reminder.message = query.trim();
                        session.pendingData.step = 'confirmation';

                        // Prepare confirmation details
                        const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                        const client = clientsData.find(c => c._id.toString() === due.clientId.toString());

                        const reminderDetails = {
                            recipient: reminder.recipientType === 'user' ? 'Self' : `Client (${client ? client.name : 'Unknown'})`,
                            method: reminder.method.charAt(0).toUpperCase() + reminder.method.slice(1),
                            contact: reminder.method === 'email' ? reminder.email :
                                reminder.method === 'sms' ? reminder.phone : 'App notification',
                            date: reminder.reminderDate.toLocaleDateString(),
                            message: reminder.message,
                            due: reminder.dueName
                        };

                        contextInfo.reminderDetails = reminderDetails;
                        contextInfo.systemInstruction = `Please confirm the details of this reminder with the user: ${JSON.stringify(reminderDetails)}. Ask if they want to proceed.`;
                        break;

                    case 'confirmation':
                        const confirmResponse = query.trim().toLowerCase();

                        if (confirmResponse.includes('yes') || confirmResponse.includes('confirm') || confirmResponse.includes('proceed') || confirmResponse.includes('ok')) {
                            try {
                                // Check if due exists
                                const due = await Due.findOne({
                                    _id: reminder.dueId,
                                    userId: userId
                                });

                                if (!due) {
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = "Due not found. Please apologize to the user and suggest they try again with a valid due.";
                                    break;
                                }

                                // Create new reminder
                                const newReminder = new Reminder({
                                    userId: userId,
                                    dueId: reminder.dueId,
                                    recipientType: reminder.recipientType,
                                    email: reminder.method === 'email' ? reminder.email : undefined,
                                    phone: reminder.method === 'sms' ? reminder.phone : undefined,
                                    method: reminder.method,
                                    reminderDate: reminder.reminderDate,
                                    message: reminder.message,
                                    sent: false,
                                    isInstant: false
                                });

                                const savedReminder = await newReminder.save();

                                // Log the action
                                const userLog = new UserLog({
                                    userId: userId,
                                    action: 'reminder_created',
                                    detail: `Created reminder for due: ${due.reason || 'Unnamed due'}, Method: ${reminder.method}`
                                });
                                await userLog.save();

                                // Reset state
                                session.currentState = 'idle';
                                session.pendingData = {};

                                contextInfo.systemInstruction = `Reminder has been scheduled! It will be sent on ${savedReminder.reminderDate.toLocaleDateString()} via ${savedReminder.method}. Confirm this to the user and ask if there's anything else they'd like to do.`;
                            } catch (error) {
                                console.error('Error processing reminder:', error);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `There was an error scheduling the reminder: ${error.message}. Please apologize to the user and suggest they try again.`;
                            }
                        } else {
                            // User didn't confirm
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = "The user didn't confirm the reminder. Acknowledge this and ask how else you can help them.";
                        }
                        break;
                }
            }
        } else if (session.currentState === 'sending_reminder') {
            // Handle setting reminder state - now optimized for immediate sending
            console.log(`[REMINDER PROCESS] Starting reminder process in state: ${session.currentState}`);
            const { step, reminder } = session.pendingData;
            console.log(`[REMINDER PROCESS] Current step: ${step}, Reminder data:`, JSON.stringify(reminder));

            if (query.toLowerCase() === 'cancel') {
                console.log(`[REMINDER PROCESS] User canceled reminder process`);
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled sending a reminder. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    // Fixed code for the "due" step in the sending_reminder process
                    case 'due':
                        console.log(`[REMINDER PROCESS][STEP:DUE] Starting due selection with query: "${query}"`);
                        // Find due by ID, reference number or client name with improved matching
                        let selectedDue = null;
                        let matchedByName = false;
                        let clientMatchInfo = null;

                        if (!isNaN(query.trim())) {
                            // User selected by number
                            const index = parseInt(query.trim()) - 1;
                            console.log(`[REMINDER PROCESS][STEP:DUE] User provided numeric input: ${query.trim()}, parsing as index: ${index}`);

                            // FIXED: Make sure we're using the correct data array (relevantDues)
                            const relevantDues = duesData.filter(d => ['pending', 'overdue', 'partial'].includes(d.status));

                            if (index >= 0 && index < relevantDues.length) {
                                selectedDue = relevantDues[index];
                                console.log(`[REMINDER PROCESS][STEP:DUE] Selected due by number: ${index + 1}`, selectedDue);
                            } else {
                                console.log(`[REMINDER PROCESS][STEP:DUE] Invalid index: ${index}, valid range is 0-${relevantDues.length - 1}`);
                            }
                        } else {
                            // Try to find by client name
                            const clientNameInput = query.trim().toLowerCase();
                            console.log(`[REMINDER PROCESS][STEP:DUE] Searching for client by name: "${clientNameInput}"`);

                            // Log available clients for debugging
                            console.log("[REMINDER PROCESS][STEP:DUE] Available clients:", clientsData.map(c => ({
                                id: c._id.toString(),
                                name: c.name,
                                nameLower: c.name.toLowerCase()
                            })));

                            // Try exact match first
                            let client = clientsData.find(c =>
                                c.name.toLowerCase() === clientNameInput
                            );
                            console.log(`[REMINDER PROCESS][STEP:DUE] Exact match attempt result:`, client ? `Found: ${client.name}` : "No exact match");

                            // If no exact match, try partial match (contains)
                            if (!client) {
                                console.log(`[REMINDER PROCESS][STEP:DUE] Attempting partial match for "${clientNameInput}"`);
                                client = clientsData.find(c =>
                                    c.name.toLowerCase().includes(clientNameInput) ||
                                    clientNameInput.includes(c.name.toLowerCase())
                                );
                                console.log(`[REMINDER PROCESS][STEP:DUE] Partial match attempt result:`, client ? `Found: ${client.name}` : "No partial match");
                            }

                            if (client) {
                                console.log(`[REMINDER PROCESS][STEP:DUE] Found matching client: ${client.name} (${client._id})`);
                                matchedByName = true;
                                clientMatchInfo = {
                                    id: client._id.toString(),
                                    name: client.name
                                };

                                // Find any due for this client
                                console.log(`[REMINDER PROCESS][STEP:DUE] Searching for dues for client ID: ${client._id}`);

                                // FIXED: Filter by relevantDues (pending, overdue, partial) first
                                const relevantDues = duesData.filter(d => ['pending', 'overdue', 'partial'].includes(d.status));

                                selectedDue = relevantDues.find(d => {
                                    const match = d.clientId.toString() === client._id.toString();
                                    if (match) {
                                        console.log(`[REMINDER PROCESS][STEP:DUE] Found matching due for client ${client.name}:`, d);
                                    }
                                    return match;
                                });

                                if (!selectedDue) {
                                    console.log(`[REMINDER PROCESS][STEP:DUE] No dues found for client: ${client.name} (${client._id})`);
                                }
                            } else {
                                console.log(`[REMINDER PROCESS][STEP:DUE] No matching client found for: "${clientNameInput}"`);
                            }
                        }

                        if (!selectedDue) {
                            console.log(`[REMINDER PROCESS][STEP:DUE] No due selected, providing feedback to user`);
                            // If matched by name but no due, provide specific feedback
                            if (matchedByName && clientMatchInfo) {
                                console.log(`[REMINDER PROCESS][STEP:DUE] Found client but no dues: ${clientMatchInfo.name}`);
                                contextInfo.systemInstruction = `Found client ${clientMatchInfo.name} but they don't have any pending dues. Please inform the user and ask them to select a due from the list below.`;
                            } else {
                                console.log(`[REMINDER PROCESS][STEP:DUE] No client match found`);
                                contextInfo.systemInstruction = "The user tried to select a due but the selection was not found. Ask them to select a due by number from the list.";
                            }

                            // FIXED: Always work with relevantDues (pending, overdue, partial)
                            const relevantDues = duesData.filter(d => ['pending', 'overdue', 'partial'].includes(d.status));

                            // Always provide the dues list with complete details
                            console.log(`[REMINDER PROCESS][STEP:DUE] Preparing dues list for user selection`);
                            contextInfo.duesList = relevantDues.map((d, i) => {
                                // FIXED: Get client information properly
                                const client = clientsData.find(c => c._id.toString() === d.clientId.toString());
                                return `${i + 1}. ${client ? client.name : 'Unknown'}: ₹${d.netDue} (${d.status})`;
                            }).join('\n');
                            console.log(`[REMINDER PROCESS][STEP:DUE] Prepared dues list with ${relevantDues.length} items`);
                        } else {
                            console.log(`[REMINDER PROCESS][STEP:DUE] Due selected successfully, ID: ${selectedDue._id}`);
                            // Get client details

                            // FIXED: Handle the case where clientId is already a fully populated client object
                            let client = null;

                            // Check if clientId is already a populated client object
                            if (selectedDue.clientId && typeof selectedDue.clientId === 'object' && selectedDue.clientId.name) {
                                console.log(`[REMINDER PROCESS][STEP:DUE] ClientId is already a populated client object`);
                                client = selectedDue.clientId;
                            } else {
                                // Extract client ID properly
                                const clientId = selectedDue.clientId && selectedDue.clientId._id ?
                                    selectedDue.clientId._id.toString() :
                                    (selectedDue.clientId ? selectedDue.clientId.toString() : null);

                                if (!clientId) {
                                    console.log(`[REMINDER PROCESS][STEP:DUE] No valid clientId found in the due`);
                                } else {
                                    console.log(`[REMINDER PROCESS][STEP:DUE] Looking up client with ID: ${clientId}`);
                                    client = clientsData.find(c => c._id.toString() === clientId);
                                }
                            }

                            console.log(`[REMINDER PROCESS][STEP:DUE] Client lookup result:`, client ? `Found: ${client.name}` : "Not found");

                            if (!client) {
                                console.log(`[REMINDER PROCESS][STEP:DUE] Client not found for due ${selectedDue._id} with clientId ${clientId}`);
                                contextInfo.systemInstruction = "Client not found for this due. Please ask the user to select another due.";
                                break;
                            }

                            console.log(`[REMINDER PROCESS][STEP:DUE] Processing reminder for due ${selectedDue._id} client ${client.name}`);

                            if (!client.email) {
                                console.log(`[REMINDER PROCESS][STEP:DUE] Client ${client.name} has no email address`);
                                contextInfo.systemInstruction = `Client ${client.name} does not have an email address. Please ask the user to update client details or select another due.`;
                                break;
                            }
                            console.log(`[REMINDER PROCESS][STEP:DUE] Client email found: ${client.email}`);

                            // Set up reminder with client's email automatically
                            console.log(`[REMINDER PROCESS][STEP:DUE] Setting up reminder details`);
                            reminder.dueId = selectedDue._id;
                            reminder.userId = userId;
                            reminder.dueName = `${client.name}: ₹${selectedDue.netDue}`;
                            reminder.recipientType = 'client';
                            reminder.method = 'email';
                            reminder.email = client.email;
                            reminder.reminderDate = new Date(); // Current date - always immediate
                            reminder.sendImmediately = true;  // Always set to true
                            console.log(`[REMINDER PROCESS][STEP:DUE] Reminder details set:`, JSON.stringify(reminder));

                            // Directly go to message step
                            console.log(`[REMINDER PROCESS][STEP:DUE] Moving to message step`);
                            session.pendingData.step = 'message';
                            contextInfo.systemInstruction = `Using client's email (${client.email}) for immediate payment reminder to ${client.name}. Ask the user for the reminder message content.`;
                        }
                        break;

                    case 'message':
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Processing message step with input length: ${query.length}`);
                        reminder.message = query.trim();
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Message content set (first 50 chars): ${reminder.message.substring(0, 50)}...`);

                        // Skip all other steps and go directly to confirmation
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Moving to confirmation step`);
                        session.pendingData.step = 'confirmation';

                        // Prepare confirmation details
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Preparing confirmation details`);
                        const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Found due:`, due ? `ID: ${due._id}` : "Not found");

                        const client = clientsData.find(c => c._id.toString() === due.clientId.toString());
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Found client:`, client ? `Name: ${client.name}` : "Not found");

                        const reminderDetails = {
                            recipient: `Client (${client ? client.name : 'Unknown'})`,
                            method: 'Email',
                            contact: reminder.email,
                            message: reminder.message,
                            due: reminder.dueName,
                            sending: 'Immediately'
                        };
                        console.log(`[REMINDER PROCESS][STEP:MESSAGE] Reminder details prepared:`, reminderDetails);

                        contextInfo.reminderDetails = reminderDetails;
                        contextInfo.systemInstruction = `Please confirm the details of this reminder to send immediately to the user: ${JSON.stringify(reminderDetails)}. Ask if they want to proceed.`;
                        break;

                    case 'confirmation':
                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Processing confirmation step with response: "${query}"`);
                        const confirmResponse = query.trim().toLowerCase();
                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Normalized response: "${confirmResponse}"`);

                        if (confirmResponse.includes('yes') || confirmResponse.includes('confirm') || confirmResponse.includes('proceed') || confirmResponse.includes('ok')) {
                            console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] User confirmed sending reminder`);
                            try {
                                // Check if due exists
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Verifying due exists, ID: ${reminder.dueId}`);
                                const due = await Due.findOne({
                                    _id: reminder.dueId,
                                    userId: userId
                                }).exec();
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Due verification result:`, due ? "Found" : "Not found");

                                if (!due) {
                                    console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Due not found, aborting`);
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = "Due not found. Please apologize to the user and suggest they try again with a valid due.";
                                    break;
                                }

                                // Get client data - this time directly from database for accuracy
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Verifying client exists, ID: ${due.clientId}`);
                                const client = await Client.findOne({
                                    _id: due.clientId,
                                    userId: userId
                                }).exec();
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Client verification result:`, client ? `Found: ${client.name}` : "Not found");

                                if (!client) {
                                    console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Client not found, aborting`);
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = "Client not found. Please apologize to the user and suggest they try again.";
                                    break;
                                }

                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Creating new reminder record`);
                                // Always create reminder with isInstant set to true
                                const newReminder = new Reminder({
                                    userId: userId,
                                    dueId: reminder.dueId,
                                    recipientType: 'client',
                                    email: client.email,
                                    method: 'email',
                                    reminderDate: new Date(), // Current date
                                    message: reminder.message,
                                    sent: false, // Will be updated after sending
                                    isInstant: true, // Always true for immediate sending
                                    sentDate: null // Will be set after successful sending
                                });
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] New reminder object created:`, JSON.stringify(newReminder));

                                const savedReminder = await newReminder.save();
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Reminder saved to database, ID: ${savedReminder._id}`);

                                // Always process the send operation immediately
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Processing immediate email reminder to ${client.email}`);

                                try {
                                    // Set up email options
                                    console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Setting up email options`);
                                    const emailOptions = {
                                        userId: userId,
                                        clientName: client.name,
                                        amount: due.netDue,
                                        dueDate: due.dueDate ? new Date(due.dueDate).toLocaleDateString() : '',
                                        companyName: "Your Business"
                                    };
                                    console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Email options:`, emailOptions);

                                    // Send email and get result
                                    console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Sending immediate email to: ${client.email} for due: ${reminder.dueName}`);
                                    const sendResult = await sendEmail(client.email, "Payment Reminder", reminder.message, emailOptions);
                                    console.log('[REMINDER PROCESS][STEP:CONFIRMATION] Email send result:', sendResult);

                                    if (sendResult && sendResult.success) {
                                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Email sent successfully, updating records`);
                                        // Update the reminder as successfully sent
                                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Updating reminder record to mark as sent`);
                                        await Reminder.findByIdAndUpdate(savedReminder._id, {
                                            sent: true,
                                            sentDate: new Date()
                                        });
                                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Reminder ID: ${savedReminder._id} marked as sent`);

                                        // Also update the due to mark that a reminder was sent
                                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Updating due record to mark reminder sent`);
                                        await Due.findByIdAndUpdate(due._id, {
                                            reminderSent: true
                                        });
                                        console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Due ID: ${due._id} marked as reminder sent`);
                                    } else {
                                        console.error(`[REMINDER PROCESS][STEP:CONFIRMATION] Email send failed:`, sendResult?.error || 'Unknown error');
                                        throw new Error(sendResult?.error || 'Failed to send reminder email');
                                    }
                                } catch (sendError) {
                                    console.error('[REMINDER PROCESS][STEP:CONFIRMATION] Error sending reminder email:', sendError);
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = `Reminder was created but failed to send: ${sendError.message}. Please inform the user that the reminder is saved but couldn't be sent.`;
                                    break;
                                }

                                // Log the action
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Creating user action log`);
                                const userLog = new UserLog({
                                    userId: userId,
                                    action: 'reminder_sent_immediately',
                                    detail: `Created and sent immediate reminder for due: ${due.reason || 'Unnamed due'}, to client: ${client.name}`
                                });
                                await userLog.save();
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] User action logged successfully`);

                                // Reset state
                                console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] Process completed successfully, resetting state`);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `Success! Reminder has been sent immediately to ${client.name} via email (${client.email}). Confirm this to the user and ask if there's anything else they'd like to do.`;
                            } catch (error) {
                                console.error('[REMINDER PROCESS][STEP:CONFIRMATION] Error processing reminder:', error);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `There was an error sending the reminder: ${error.message}. Please apologize to the user and suggest they try again.`;
                            }
                        } else {
                            // User didn't confirm
                            console.log(`[REMINDER PROCESS][STEP:CONFIRMATION] User did not confirm sending the reminder`);
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = "The user didn't confirm sending the reminder. Acknowledge this and ask how else you can help them.";
                        }
                        break;
                }
            }
        } else if (session.currentState === 'updating_reminder') {
            // Handle updating reminder state
            const { step, reminder, reminderId } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled updating the reminder. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'select':
                        // Find reminder by ID or reference number
                        let selectedReminder;

                        if (!isNaN(query.trim())) {
                            // User selected by number
                            const index = parseInt(query.trim()) - 1;
                            if (index >= 0 && index < remindersData.length) {
                                selectedReminder = remindersData[index];
                            }
                        }

                        if (!selectedReminder) {
                            contextInfo.remindersList = remindersData.map((r, i) => {
                                const due = duesData.find(d => d._id.toString() === r.dueId.toString());
                                const client = clientsData.find(c => due && c._id.toString() === due.clientId.toString());
                                return `${i + 1}. ${r.recipientType === 'user' ? 'Self' : client ? client.name : 'Unknown'}: ${r.method}, ${new Date(r.reminderDate).toLocaleDateString()}`;
                            }).join('\n');

                            contextInfo.systemInstruction = "The user tried to select a reminder but the selection was not found. Ask them to select a reminder by number from the list. Include the reminders list in your response.";
                        } else {
                            // Store the selected reminder details
                            session.pendingData.reminderId = selectedReminder._id;
                            session.pendingData.reminder = {
                                dueId: selectedReminder.dueId,
                                userId: selectedReminder.userId,
                                recipientType: selectedReminder.recipientType,
                                method: selectedReminder.method,
                                email: selectedReminder.email,
                                phone: selectedReminder.phone,
                                reminderDate: selectedReminder.reminderDate,
                                message: selectedReminder.message
                            };

                            // Retrieve the client and due information for later reference
                            const due = duesData.find(d => d._id.toString() === selectedReminder.dueId.toString());
                            const client = clientsData.find(c => due && c._id.toString() === due.clientId.toString());
                            session.pendingData.dueName = `${client ? client.name : 'Unknown'}: ₹${due ? due.netDue : 'Unknown'}`;

                            // Move to asking what to update
                            session.pendingData.step = 'field';
                            contextInfo.systemInstruction = "The user has selected a reminder. Ask what they would like to update: date, message, method, or recipient details.";
                        }
                        break;

                    case 'field':
                        const fieldInput = query.trim().toLowerCase();

                        if (fieldInput.includes('date')) {
                            session.pendingData.step = 'update_date';
                            contextInfo.systemInstruction = "The user wants to update the reminder date. Ask for the new date (format: YYYY-MM-DD).";
                        }
                        else if (fieldInput.includes('message') || fieldInput.includes('content')) {
                            session.pendingData.step = 'update_message';
                            contextInfo.systemInstruction = "The user wants to update the reminder message. Ask for the new message content.";
                        }
                        else if (fieldInput.includes('method')) {
                            session.pendingData.step = 'update_method';
                            contextInfo.systemInstruction = "The user wants to update the reminder method. Ask which method they prefer: email, SMS, or notification (for self only).";
                        }
                        else if (fieldInput.includes('contact') || fieldInput.includes('email') || fieldInput.includes('phone') || fieldInput.includes('recipient')) {
                            if (reminder.recipientType === 'user') {
                                session.pendingData.step = 'update_recipientType';
                                contextInfo.systemInstruction = "The user wants to update recipient information. Ask if they want to change to send to client instead of themselves.";
                            } else {
                                session.pendingData.step = 'update_recipientType';
                                contextInfo.systemInstruction = "The user wants to update recipient information. Ask if they want to change to send to themselves instead of the client.";
                            }
                        }
                        else {
                            contextInfo.systemInstruction = "The user's selection wasn't clear. Ask them to specify what they want to update: date, message, method, or recipient details.";
                        }
                        break;

                    case 'update_date':
                        let newReminderDate;

                        if (query.toLowerCase() === 'today') {
                            newReminderDate = new Date();
                        } else if (query.toLowerCase() === 'tomorrow') {
                            newReminderDate = new Date();
                            newReminderDate.setDate(newReminderDate.getDate() + 1);
                        } else {
                            try {
                                newReminderDate = new Date(query);
                                if (isNaN(newReminderDate.getTime())) {
                                    contextInfo.systemInstruction = "The user provided an invalid date format. Ask them to use YYYY-MM-DD format or say 'today' or 'tomorrow'.";
                                    break;
                                }
                            } catch (error) {
                                contextInfo.systemInstruction = "The user provided an invalid date format. Ask them to use YYYY-MM-DD format or say 'today' or 'tomorrow'.";
                                break;
                            }
                        }

                        reminder.reminderDate = newReminderDate;
                        session.pendingData.step = 'confirmation';

                        // Prepare confirmation details for updated reminder
                        const dateReminderDetails = {
                            recipient: reminder.recipientType === 'user' ? 'Self' : `Client (${session.pendingData.dueName})`,
                            method: reminder.method.charAt(0).toUpperCase() + reminder.method.slice(1),
                            contact: reminder.method === 'email' ? reminder.email :
                                reminder.method === 'sms' ? reminder.phone : 'App notification',
                            date: reminder.reminderDate.toLocaleDateString(),
                            message: reminder.message,
                            due: session.pendingData.dueName
                        };

                        contextInfo.reminderDetails = dateReminderDetails;
                        contextInfo.systemInstruction = `The reminder date has been updated to ${newReminderDate.toLocaleDateString()}. Please confirm the updated details with the user: ${JSON.stringify(dateReminderDetails)}. Ask if they want to proceed with these changes.`;
                        break;

                    case 'update_message':
                        reminder.message = query.trim();
                        session.pendingData.step = 'confirmation';

                        // Prepare confirmation details for updated reminder
                        const messageReminderDetails = {
                            recipient: reminder.recipientType === 'user' ? 'Self' : `Client (${session.pendingData.dueName})`,
                            method: reminder.method.charAt(0).toUpperCase() + reminder.method.slice(1),
                            contact: reminder.method === 'email' ? reminder.email :
                                reminder.method === 'sms' ? reminder.phone : 'App notification',
                            date: reminder.reminderDate.toLocaleDateString(),
                            message: reminder.message,
                            due: session.pendingData.dueName
                        };

                        contextInfo.reminderDetails = messageReminderDetails;
                        contextInfo.systemInstruction = `The reminder message has been updated. Please confirm the updated details with the user: ${JSON.stringify(messageReminderDetails)}. Ask if they want to proceed with these changes.`;
                        break;

                    case 'update_recipientType':
                        const recipientInput = query.trim().toLowerCase();
                        const oldRecipientType = reminder.recipientType;

                        if (recipientInput.includes('me') || recipientInput.includes('myself') || recipientInput.includes('user') ||
                            (oldRecipientType === 'client' && (recipientInput.includes('yes') || recipientInput.includes('change')))) {
                            reminder.recipientType = 'user';

                            // Reset contact info
                            reminder.email = userData.email || '';
                            reminder.phone = userData.phone || '';

                            if (reminder.method === 'email') {
                                if (reminder.email) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The recipient has been changed to the user. We'll use their account email: ${reminder.email}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The recipient has been changed to the user. Ask for their email address.";
                                }
                            } else if (reminder.method === 'sms') {
                                if (reminder.phone) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The recipient has been changed to the user. We'll use their account phone: ${reminder.phone}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The recipient has been changed to the user. Ask for their phone number.";
                                }
                            } else {
                                // For notification method
                                reminder.method = 'notification';
                                reminder.email = undefined;
                                reminder.phone = undefined;
                                session.pendingData.step = 'confirmation';
                                contextInfo.systemInstruction = "The recipient has been changed to the user with in-app notification method.";
                            }
                        } else if (recipientInput.includes('client') || recipientInput.includes('customer') ||
                            (oldRecipientType === 'user' && (recipientInput.includes('yes') || recipientInput.includes('change')))) {
                            reminder.recipientType = 'client';

                            // Get client contact info from database
                            const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                            const client = clientsData.find(c => c._id.toString() === due.clientId.toString());

                            if (reminder.method === 'notification') {
                                // Clients can't receive notifications, switch to email
                                reminder.method = 'email';
                                reminder.email = client && client.email ? client.email : '';
                            }

                            if (reminder.method === 'email') {
                                reminder.email = client && client.email ? client.email : '';

                                if (reminder.email) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The recipient has been changed to the client. We'll use the client's email: ${reminder.email}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The recipient has been changed to the client. Ask for the client's email address.";
                                }
                            } else if (reminder.method === 'sms') {
                                reminder.phone = client && client.contact ? client.contact : '';

                                if (reminder.phone) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The recipient has been changed to the client. We'll use the client's phone: ${reminder.phone}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The recipient has been changed to the client. Ask for the client's phone number.";
                                }
                            }
                        } else {
                            contextInfo.systemInstruction = "The user's selection wasn't clear. Ask them to specify whether the reminder should be for themselves or for the client.";
                        }
                        break;

                    case 'update_method':
                        const methodInput = query.trim().toLowerCase();

                        if (methodInput.includes('email')) {
                            const oldMethod = reminder.method;
                            reminder.method = 'email';
                            reminder.phone = undefined;

                            if (reminder.recipientType === 'user') {
                                // For user, we might already have their email
                                reminder.email = userData.email || '';

                                if (reminder.email) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The method has been changed to email. We'll use the user's account email: ${reminder.email}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The method has been changed to email. Ask for the user's email address.";
                                }
                            } else {
                                // For client, try to get email from client data
                                const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                                const client = clientsData.find(c => c._id.toString() === due.clientId.toString());
                                reminder.email = client && client.email ? client.email : '';

                                if (reminder.email) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The method has been changed to email. We'll use the client's email: ${reminder.email}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The method has been changed to email. Ask for the client's email address.";
                                }
                            }
                        } else if (methodInput.includes('sms') || methodInput.includes('text')) {
                            const oldMethod = reminder.method;
                            reminder.method = 'sms';
                            reminder.email = undefined;

                            if (reminder.recipientType === 'user') {
                                // For user, we might already have their phone
                                reminder.phone = userData.phone || '';

                                if (reminder.phone) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The method has been changed to SMS. We'll use the user's account phone: ${reminder.phone}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The method has been changed to SMS. Ask for the user's phone number.";
                                }
                            } else {
                                // For client, try to get phone from client data
                                const due = duesData.find(d => d._id.toString() === reminder.dueId.toString());
                                const client = clientsData.find(c => c._id.toString() === due.clientId.toString());
                                reminder.phone = client && client.contact ? client.contact : '';

                                if (reminder.phone) {
                                    session.pendingData.step = 'confirmation';
                                    contextInfo.systemInstruction = `The method has been changed to SMS. We'll use the client's phone: ${reminder.phone}.`;
                                } else {
                                    session.pendingData.step = 'update_contact';
                                    contextInfo.systemInstruction = "The method has been changed to SMS. Ask for the client's phone number.";
                                }
                            }
                        } else if (reminder.recipientType === 'user' && (methodInput.includes('notification') || methodInput.includes('app'))) {
                            const oldMethod = reminder.method;
                            reminder.method = 'notification';
                            reminder.email = undefined;
                            reminder.phone = undefined;
                            session.pendingData.step = 'confirmation';

                            const notificationReminderDetails = {
                                recipient: 'Self',
                                method: 'Notification',
                                contact: 'App notification',
                                date: reminder.reminderDate.toLocaleDateString(),
                                message: reminder.message,
                                due: session.pendingData.dueName
                            };

                            contextInfo.reminderDetails = notificationReminderDetails;
                            contextInfo.systemInstruction = `The method has been changed to in-app notification. Please confirm the updated details with the user: ${JSON.stringify(notificationReminderDetails)}. Ask if they want to proceed with these changes.`;
                        } else {
                            contextInfo.systemInstruction = "The user's selection wasn't clear. Ask them to specify the reminder method: email, SMS, or notification (for self only).";
                        }
                        break;

                    case 'update_contact':
                        const contactInfo = query.trim();

                        if (reminder.method === 'email') {
                            // Validate email format
                            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                            if (emailRegex.test(contactInfo)) {
                                reminder.email = contactInfo;
                                session.pendingData.step = 'confirmation';

                                // Prepare confirmation details for updated reminder
                                const emailReminderDetails = {
                                    recipient: reminder.recipientType === 'user' ? 'Self' : `Client (${session.pendingData.dueName})`,
                                    method: 'Email',
                                    contact: reminder.email,
                                    date: reminder.reminderDate.toLocaleDateString(),
                                    message: reminder.message,
                                    due: session.pendingData.dueName
                                };

                                contextInfo.reminderDetails = emailReminderDetails;
                                contextInfo.systemInstruction = `Email has been updated. Please confirm the updated details with the user: ${JSON.stringify(emailReminderDetails)}. Ask if they want to proceed with these changes.`;
                            } else {
                                contextInfo.systemInstruction = "The email format appears to be invalid. Please ask the user to enter a valid email address.";
                            }
                        } else if (reminder.method === 'sms') {
                            // Basic phone validation (can be enhanced)
                            if (contactInfo.replace(/[^0-9]/g, '').length >= 10) {
                                reminder.phone = contactInfo;
                                session.pendingData.step = 'confirmation';

                                // Prepare confirmation details for updated reminder
                                const smsReminderDetails = {
                                    recipient: reminder.recipientType === 'user' ? 'Self' : `Client (${session.pendingData.dueName})`,
                                    method: 'SMS',
                                    contact: reminder.phone,
                                    date: reminder.reminderDate.toLocaleDateString(),
                                    message: reminder.message,
                                    due: session.pendingData.dueName
                                };

                                contextInfo.reminderDetails = smsReminderDetails;
                                contextInfo.systemInstruction = `Phone number has been updated. Please confirm the updated details with the user: ${JSON.stringify(smsReminderDetails)}. Ask if they want to proceed with these changes.`;
                            } else {
                                contextInfo.systemInstruction = "The phone number appears to be invalid. Please ask the user to enter a valid phone number.";
                            }
                        }
                        break;

                    case 'confirmation':
                        const confirmResponse = query.trim().toLowerCase();

                        if (confirmResponse.includes('yes') || confirmResponse.includes('confirm') || confirmResponse.includes('proceed') || confirmResponse.includes('ok')) {
                            try {
                                // Update the reminder
                                const updatedReminder = await Reminder.findByIdAndUpdate(
                                    reminderId,
                                    {
                                        recipientType: reminder.recipientType,
                                        email: reminder.method === 'email' ? reminder.email : undefined,
                                        phone: reminder.method === 'sms' ? reminder.phone : undefined,
                                        method: reminder.method,
                                        reminderDate: reminder.reminderDate,
                                        message: reminder.message,
                                        // Reset sent status if it was already sent but date is in the future
                                        ...(reminder.reminderDate > new Date() ? { sent: false, sentAt: null } : {})
                                    },
                                    { new: true }
                                );

                                if (!updatedReminder) {
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = "Reminder not found. Please apologize to the user and suggest they try again.";
                                    break;
                                }

                                // Log the action
                                const userLog = new UserLog({
                                    userId: userId,
                                    action: 'reminder_updated',
                                    detail: `Updated reminder for ${updatedReminder._id}`
                                });
                                await userLog.save();

                                // Reset state
                                session.currentState = 'idle';
                                session.pendingData = {};

                                contextInfo.systemInstruction = `Reminder has been updated! It will be sent on ${updatedReminder.reminderDate.toLocaleDateString()} via ${updatedReminder.method}. Confirm this to the user and ask if there's anything else they'd like to do.`;
                            } catch (error) {
                                console.error('Error updating reminder:', error);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `There was an error updating the reminder: ${error.message}. Please apologize to the user and suggest they try again.`;
                            }
                        } else {
                            // User didn't confirm
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = "The user didn't confirm the reminder update. Acknowledge this and ask how else you can help them.";
                        }
                        break;
                }
            }
        } else if (session.currentState === 'adding_client') {
            // Instead of hardcoded handling, let Gemini respond with proper context
            const { step, client } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled adding a client. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'name':
                        client.name = query.trim();
                        session.pendingData.step = 'contact';
                        contextInfo.systemInstruction = `The user has provided the client name: ${client.name}. Now ask for the client's contact number in a friendly way.`;
                        break;

                    case 'contact':
                        client.contact = query.trim();
                        session.pendingData.step = 'email';
                        contextInfo.systemInstruction = `The user has provided the contact number for client ${client.name}. Now ask for the client's email address, and mention they can say 'skip' if not available.`;
                        break;

                    case 'email':
                        if (query.toLowerCase() !== 'skip') {
                            client.email = query.trim();
                        }
                        session.pendingData.step = 'address';
                        contextInfo.systemInstruction = `The user has ${query.toLowerCase() === 'skip' ? 'skipped providing' : 'provided'} the email for client ${client.name}. Now ask for the client's address, and mention they can say 'skip' if not available.`;
                        break;

                    case 'address':
                        if (query.toLowerCase() !== 'skip') {
                            client.address = query.trim();
                        }
                        // Change to ask for notes next
                        session.pendingData.step = 'notes';
                        contextInfo.systemInstruction = `The user has ${query.toLowerCase() === 'skip' ? 'skipped providing' : 'provided'} the address for client ${client.name}. Now ask for any additional notes about this client, and mention they can say 'skip' if none.`;
                        break;

                    case 'notes':
                        if (query.toLowerCase() !== 'skip') {
                            client.notes = query.trim();
                        }

                        try {
                            // Save the client to database
                            const newClient = new Client({
                                userId,
                                name: client.name,
                                contact: client.contact,
                                email: client.email || '',
                                address: client.address || '',
                                // Add notes if provided
                                notes: client.notes || ''
                            });

                            const savedClient = await newClient.save();

                            // Log the action
                            const userLog = new UserLog({
                                userId,
                                action: 'client_created',
                                detail: `Created client: ${client.name}`
                            });
                            await userLog.save();

                            // Update usage stats
                            await refreshUserStats(userId);

                            // Reset state
                            session.currentState = 'idle';
                            session.pendingData = {};

                            contextInfo.systemInstruction = `The client ${client.name} has been successfully added to the database. Confirm this to the user and ask if they would like to add another client or perhaps add a due for this client.`;
                        } catch (error) {
                            session.currentState = 'idle';
                            console.error('Error saving client:', error);
                            contextInfo.systemInstruction = `There was an error saving the client: ${error.message}. Apologize to the user and suggest trying again.`;
                        }
                        break;
                }
            }
        } else if (session.currentState === 'adding_payment') {
            // Handle adding payment state
            const { step, payment } = session.pendingData;
            console.log("PAYMENT FLOW - Current step:", step);
            console.log("PAYMENT FLOW - Current query:", query);
            console.log("PAYMENT FLOW - Current payment data:", JSON.stringify(session.pendingData.payment || {}));

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled adding a payment. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'client':
                        // First check if we received a client ID directly (clicked option)
                        const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(query);
                        if (isValidObjectId) {
                            const selectedClient = clientsData.find(c => c._id.toString() === query);
                            if (selectedClient) {
                                console.log("Found client by ID:", selectedClient.name);

                                // We found a client! Process it and move to getting dues
                                payment.clientId = selectedClient._id;
                                payment.clientName = selectedClient.name;
                                console.log("Selected client:", payment.clientName);

                                // IMPORTANT: Immediately fetch and show dues for this client
                                try {
                                    const clientDues = await Due.find({
                                        clientId: selectedClient._id,
                                        userId: userId,
                                        status: 'pending'
                                    }).sort({ dueDate: 1 });

                                    console.log(`Found ${clientDues.length} dues for client ${selectedClient.name}`);

                                    if (clientDues.length === 0) {
                                        session.currentState = 'idle';
                                        session.pendingData = {};
                                        contextInfo.systemInstruction = `${selectedClient.name} doesn't have any pending dues. Would you like to create a new due instead?`;
                                        break;
                                    }

                                    // Create clickable options for dues
                                    contextInfo.dueOptions = clientDues.map((due, index) => ({
                                        id: due._id.toString(),
                                        label: `${index + 1}. ₹${due.netDue} - Due: ${new Date(due.dueDate).toLocaleDateString()} - ${due.reason}`,
                                        data: {
                                            amount: due.netDue,
                                            dueDate: new Date(due.dueDate).toLocaleDateString(),
                                            reason: due.reason
                                        }
                                    }));

                                    // Store dues for reference
                                    session.pendingData.clientDues = clientDues;

                                    // IMPORTANT: Move to due selection step
                                    session.pendingData.step = 'selectDue';
                                    contextInfo.systemInstruction = {
                                        message: `${selectedClient.name}'s pending dues:`,
                                        options: contextInfo.dueOptions
                                    };
                                } catch (error) {
                                    console.error('Error fetching client dues:', error);
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = `There was an error fetching dues for ${selectedClient.name}: ${error.message}. Please try again.`;
                                }
                                break;
                            }
                        }

                        // If we didn't find a client by ID, try other methods
                        // Check for name match or numeric selection
                        let selectedClient = null;

                        // Check for number selection (1, 2, 3)
                        if (/^\d+$/.test(query.trim())) {
                            const index = parseInt(query.trim()) - 1;
                            if (index >= 0 && index < clientsData.length) {
                                selectedClient = clientsData[index];
                                console.log("Found client by number:", selectedClient.name);
                            }
                        }
                        // Check for name match (Chirag Jeevanani)
                        else {
                            const searchName = query.trim().toLowerCase();

                            // Try exact match
                            selectedClient = clientsData.find(c =>
                                c.name.toLowerCase() === searchName
                            );

                            // Try partial match
                            if (!selectedClient) {
                                selectedClient = clientsData.find(c =>
                                    c.name.toLowerCase().includes(searchName)
                                );
                            }

                            console.log("Found client by name:", selectedClient?.name);
                        }

                        // If no client found, try again but with a better message
                        if (!selectedClient) {
                            contextInfo.systemInstruction = {
                                message: `I couldn't match "${query}" to a client. Please select one:`,
                                options: contextInfo.clientOptions
                            };
                            break;
                        }

                        // We found a client! Process it and move to getting dues
                        payment.clientId = selectedClient._id;
                        payment.clientName = selectedClient.name;
                        console.log("Selected client:", payment.clientName);

                        // IMPORTANT: Immediately fetch and show dues for this client
                        try {
                            const clientDues = await Due.find({
                                clientId: selectedClient._id,
                                userId: userId,
                                status: 'pending'
                            }).sort({ dueDate: 1 });

                            console.log(`Found ${clientDues.length} dues for client ${selectedClient.name}`);

                            if (clientDues.length === 0) {
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `${selectedClient.name} doesn't have any pending dues. Would you like to create a new due instead?`;
                                break;
                            }

                            // Create clickable options for dues
                            contextInfo.dueOptions = clientDues.map((due, index) => ({
                                id: due._id.toString(),
                                label: `${index + 1}. ₹${due.netDue} - Due: ${new Date(due.dueDate).toLocaleDateString()} - ${due.reason}`,
                                data: {
                                    amount: due.netDue,
                                    dueDate: new Date(due.dueDate).toLocaleDateString(),
                                    reason: due.reason
                                }
                            }));

                            // Store dues for reference
                            session.pendingData.clientDues = clientDues;

                            // IMPORTANT: Move to due selection step
                            session.pendingData.step = 'selectDue';
                            contextInfo.systemInstruction = {
                                message: `${selectedClient.name}'s pending dues:`,
                                options: contextInfo.dueOptions
                            };
                        } catch (error) {
                            console.error('Error fetching client dues:', error);
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = `There was an error fetching dues for ${selectedClient.name}: ${error.message}. Please try again.`;
                        }
                        break;

                    case 'selectDue':
                        const { clientDues } = session.pendingData;

                        // First check if we received a due ID directly (clicked option)
                        const isDueIdValid = /^[0-9a-fA-F]{24}$/.test(query);
                        if (isDueIdValid) {
                            const selectedDue = clientDues.find(d => d._id.toString() === query);
                            if (selectedDue) {
                                console.log("Found due by ID:", query);

                                // We found a due! Process it and move to amount immediately
                                payment.dueId = selectedDue._id;
                                payment.outstanding = selectedDue.netDue;
                                payment.dueReason = selectedDue.reason;

                                // IMPORTANT: Move to amount step
                                session.pendingData.step = 'amount';
                                contextInfo.systemInstruction = {
                                    message: `Selected: ₹${selectedDue.netDue} for "${selectedDue.reason}". Enter payment amount:`,
                                    inputType: 'number'
                                };
                                break;
                            }
                        }

                        // If due not found by ID, try other methods
                        let selectedDue = null;

                        // Check for number selection (1, 2, 3)
                        if (/^\d+$/.test(query.trim())) {
                            const index = parseInt(query.trim()) - 1;
                            if (index >= 0 && index < clientDues.length) {
                                selectedDue = clientDues[index];
                                console.log("Found due by number");
                            }
                        }
                        // Try to match due by other means
                        else {
                            // Try to extract number from the format "1. ₹500 - Due: 1/5/2025 - notes"
                            const numberMatch = query.match(/^(\d+)\./);
                            if (numberMatch && numberMatch[1]) {
                                const index = parseInt(numberMatch[1]) - 1;
                                if (index >= 0 && index < clientDues.length) {
                                    selectedDue = clientDues[index];
                                    console.log("Found due by extracted number");
                                }
                            }

                            // Try to extract amount "₹500"
                            if (!selectedDue) {
                                const amountMatch = query.match(/₹(\d+)/);
                                if (amountMatch && amountMatch[1]) {
                                    const amount = parseFloat(amountMatch[1]);
                                    selectedDue = clientDues.find(d => d.netDue === amount);
                                    console.log("Found due by amount");
                                }
                            }

                            // Try to match by reason
                            if (!selectedDue) {
                                for (const due of clientDues) {
                                    if (query.toLowerCase().includes(due.reason.toLowerCase())) {
                                        selectedDue = due;
                                        console.log("Found due by reason");
                                        break;
                                    }
                                }
                            }
                        }

                        // Auto-select if there's only one due
                        if (!selectedDue && clientDues.length === 1) {
                            selectedDue = clientDues[0];
                            console.log("Auto-selected only available due");
                        }

                        if (!selectedDue) {
                            contextInfo.systemInstruction = {
                                message: `I couldn't identify which due you're selecting. Please choose one:`,
                                options: contextInfo.dueOptions
                            };
                            break;
                        }

                        // We found a due! Process it and move to amount
                        payment.dueId = selectedDue._id;
                        payment.outstanding = selectedDue.netDue;
                        payment.dueReason = selectedDue.reason;

                        // IMPORTANT: Move to amount step
                        session.pendingData.step = 'amount';
                        contextInfo.systemInstruction = {
                            message: `Selected: ₹${selectedDue.netDue} for "${selectedDue.reason}". Enter payment amount:`,
                            inputType: 'number'
                        };
                        break;

                    case 'amount':
                        // Rest of the cases follow the same pattern...
                        // Clean up the query to extract numeric values
                        let cleanedQuery = query.replace(/[^\d.]/g, '');
                        const amount = parseFloat(cleanedQuery);

                        if (isNaN(amount) || amount <= 0) {
                            contextInfo.systemInstruction = {
                                message: "Please enter a valid payment amount (a positive number):",
                                inputType: 'number'
                            };
                            break;
                        }

                        if (amount > payment.outstanding) {
                            session.pendingData.step = 'confirmOverpayment';
                            session.pendingData.proposedAmount = amount;
                            contextInfo.systemInstruction = {
                                message: `The amount (₹${amount}) exceeds the outstanding due (₹${payment.outstanding}). Would you like to:`,
                                options: [
                                    { id: 'overpay', label: `Pay full amount: ₹${amount}` },
                                    { id: 'exact', label: `Pay exact outstanding: ₹${payment.outstanding}` }
                                ]
                            };
                            break;
                        }

                        // Save amount and move to notes
                        payment.amount = amount;
                        payment.type = 'paid';
                        session.pendingData.step = 'notes';
                        contextInfo.systemInstruction = {
                            message: `Payment amount: ₹${amount}. Add notes (or type 'skip'):`,
                            inputType: 'text'
                        };
                        break;

                    case 'confirmOverpayment':
                        const confirmResponse = query.trim().toLowerCase();

                        if (confirmResponse === 'overpay' || confirmResponse.includes('yes') || confirmResponse.includes('full')) {
                            payment.amount = session.pendingData.proposedAmount;
                        } else if (confirmResponse === 'exact' || confirmResponse.includes('no') || confirmResponse.includes('exact')) {
                            payment.amount = payment.outstanding;
                        } else {
                            contextInfo.systemInstruction = {
                                message: `Please select one option:`,
                                options: [
                                    { id: 'overpay', label: `Pay full amount: ₹${session.pendingData.proposedAmount}` },
                                    { id: 'exact', label: `Pay exact outstanding: ₹${payment.outstanding}` }
                                ]
                            };
                            break;
                        }

                        // Set type and move to notes
                        payment.type = 'paid';
                        session.pendingData.step = 'notes';
                        contextInfo.systemInstruction = {
                            message: `You'll pay ₹${payment.amount}. Add notes (or type 'skip'):`,
                            inputType: 'text'
                        };
                        break;

                    case 'notes':
                        payment.notes = query.trim().toLowerCase() === 'skip' ? '' : query.trim();

                        // Move to confirmation
                        session.pendingData.step = 'confirmation';
                        const paymentDetails = {
                            client: payment.clientName,
                            amount: payment.amount,
                            type: 'Payment received',
                            outstandingBefore: payment.outstanding,
                            outstandingAfter: Math.max(0, payment.outstanding - payment.amount),
                            dueReason: payment.dueReason,
                            notes: payment.notes || 'None'
                        };

                        const summary = [
                            `Client: ${payment.clientName}`,
                            `Amount: ₹${payment.amount}`,
                            `Type: Payment received`,
                            `Outstanding before: ₹${payment.outstanding}`,
                            `Outstanding after: ₹${Math.max(0, payment.outstanding - payment.amount)}`,
                            `Due reason: ${payment.dueReason}`,
                            `Notes: ${payment.notes || 'None'}`
                        ].join('\n');

                        contextInfo.paymentDetails = paymentDetails;
                        contextInfo.summary = summary;

                        contextInfo.systemInstruction = {
                            message: `Please review the payment details:\n\n${summary}\n\nDo you want to proceed?`,
                            options: [
                                { id: 'yes', label: 'Yes, record payment' },
                                { id: 'no', label: 'No, cancel' }
                            ]
                        };
                        break;

                    case 'confirmation':
                        const confirmPayment = query.trim().toLowerCase();

                        if (confirmPayment === 'yes' || confirmPayment.includes('yes') || confirmPayment.includes('confirm') || confirmPayment.includes('proceed') || confirmPayment.includes('ok')) {
                            try {
                                // Find the due to update
                                const due = await Due.findOne({
                                    _id: payment.dueId,
                                    userId: userId
                                });

                                if (!due) {
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = "Due record not found. Please apologize to the user and suggest they try again.";
                                    break;
                                }

                                // Create the payment transaction
                                const newTransaction = new Transaction({
                                    dueId: payment.dueId,
                                    userId: userId,
                                    clientId: payment.clientId,
                                    amount: payment.amount,
                                    type: 'paid',
                                    notes: payment.notes || 'Payment received',
                                    date: new Date()
                                });

                                const savedTransaction = await newTransaction.save();

                                // Update the due record
                                due.totalPaid += payment.amount;
                                due.netDue = Math.max(0, due.totalTaken - due.totalPaid);



                                // Update status if fully paid
                                if (due.netDue <= 0) {
                                    due.status = 'paid';
                                }

                                const updatedDue = await due.save();

                                // Log the action
                                const userLog = new UserLog({
                                    userId: userId,
                                    action: 'payment_received',
                                    detail: `Received payment of ₹${payment.amount} from client: ${payment.clientName}`
                                });
                                await userLog.save();

                                // Refresh user stats if that function is available
                                if (typeof refreshUserStats === 'function') {
                                    await refreshUserStats(userId);
                                }

                                // Reset state
                                session.currentState = 'idle';
                                session.pendingData = {};

                                contextInfo.systemInstruction = {
                                    message: `✅ Payment recorded successfully!\n\nReceived payment of ₹${payment.amount} from ${payment.clientName}\nCurrent due balance: ₹${updatedDue.netDue}\nStatus: "${updatedDue.status}"\n\nIs there anything else you'd like to do?`,
                                    options: [
                                        { id: 'addAnotherPayment', label: 'Add another payment' },
                                        { id: 'viewDues', label: 'View dues' },
                                        { id: 'done', label: 'I\'m done for now' }
                                    ]
                                };
                            } catch (error) {
                                console.error('Error processing payment:', error);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `There was an error processing the payment: ${error.message}. Please apologize to the user and suggest they try again.`;
                            }
                        } else if (confirmPayment === 'no' || confirmPayment.includes('no') || confirmPayment.includes('cancel')) {
                            // User explicitly canceled
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = {
                                message: "Payment canceled. What would you like to do instead?",
                                options: [
                                    { id: 'tryAgain', label: 'Try again' },
                                    { id: 'viewDues', label: 'View dues' },
                                    { id: 'mainMenu', label: 'Back to main menu' }
                                ]
                            };
                        } else {
                            // User response unclear, provide options again
                            contextInfo.systemInstruction = {
                                message: "Would you like to proceed with recording this payment?",
                                options: [
                                    { id: 'yes', label: 'Yes, record payment' },
                                    { id: 'no', label: 'No, cancel' }
                                ]
                            };
                        }
                        break;

                    default:
                        // Handle invalid state
                        console.error(`Invalid payment step: ${step}`);
                        session.pendingData.step = 'client';
                        contextInfo.systemInstruction = {
                            message: "Let's try again. Please select a client:",
                            options: contextInfo.clientOptions
                        };
                        break;
                }
            }
        } else if (session.currentState === 'adding_due') {
            // Handle adding due state
            const { step, due } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled adding a due. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'client':
                        // Find client by name or number
                        let selectedClient;

                        if (!isNaN(query.trim())) {
                            // User selected by number
                            const index = parseInt(query.trim()) - 1;
                            if (index >= 0 && index < clientsData.length) {
                                selectedClient = clientsData[index];
                            }
                        } else {
                            // User selected by name
                            selectedClient = clientsData.find(c =>
                                c.name.toLowerCase() === query.trim().toLowerCase()
                            );
                        }

                        if (!selectedClient) {
                            contextInfo.clientList = clientsData.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                            contextInfo.systemInstruction = "The user tried to select a client but the selection was not found. Ask them to select a client by number or exact name from the list. Include the client list in your response.";
                        } else {
                            due.clientId = selectedClient._id;
                            due.clientName = selectedClient.name; // For reference

                            // Move to amount step
                            session.pendingData.step = 'amount';
                            contextInfo.systemInstruction = `The user has selected client: ${selectedClient.name}. Now ask for the amount of the transaction.`;
                        }
                        break;

                    case 'amount':
                        const amount = parseFloat(query.replace(/[^0-9.]/g, ''));

                        if (isNaN(amount) || amount <= 0) {
                            contextInfo.systemInstruction = "The user provided an invalid amount. Ask them to enter a valid amount (a positive number) in a friendly way.";
                        } else {
                            due.amount = amount;
                            // Set type as 'taken' automatically without asking
                            due.type = 'taken';

                            // Skip the type step, move directly to reason
                            session.pendingData.step = 'reason';
                            contextInfo.systemInstruction = `The user has provided the amount: $${amount}. Now ask for a reason for this loan (e.g., "Monthly rent", "Birthday loan").`;
                        }
                        break;

                    case 'reason':
                        due.reason = query.trim();

                        // Add a new step for notes after reason
                        session.pendingData.step = 'notes';
                        contextInfo.systemInstruction = `The user has provided the reason: "${query.trim()}". Now ask for any additional notes or details about this loan.`;
                        break;

                    case 'notes':
                        due.notes = query.trim();

                        // Since it's automatically 'taken', we need a due date
                        session.pendingData.step = 'dueDate';
                        contextInfo.systemInstruction = `The user has provided notes: "${query.trim()}". Now ask for the due date, mentioning they can use YYYY-MM-DD format or say 'today'.`;
                        break;

                    case 'dueDate':
                        let dueDate;

                        if (query.toLowerCase() === 'today') {
                            dueDate = new Date();
                        } else {
                            try {
                                dueDate = new Date(query);
                                if (isNaN(dueDate.getTime())) {
                                    contextInfo.systemInstruction = "The user provided an invalid date format. Ask them to use YYYY-MM-DD format or say 'today'.";
                                    break;
                                }
                            } catch (error) {
                                contextInfo.systemInstruction = "The user provided an invalid date format. Ask them to use YYYY-MM-DD format or say 'today'.";
                                break;
                            }
                        }

                        due.dueDate = dueDate;
                        session.pendingData.step = 'confirmation';

                        // Prepare confirmation details
                        const transactionDetails = {
                            client: due.clientName,
                            amount: due.amount,
                            type: 'Loan given', // Always taken/loan
                            reason: due.reason,
                            notes: due.notes,
                            dueDate: dueDate.toLocaleDateString()
                        };

                        contextInfo.transactionDetails = transactionDetails;
                        contextInfo.systemInstruction = `Please confirm the details of this loan with the user: ${JSON.stringify(transactionDetails)}. Ask if they want to proceed.`;
                        break;

                    case 'confirmation':
                        const confirmResponse = query.trim().toLowerCase();

                        if (confirmResponse.includes('yes') || confirmResponse.includes('confirm') || confirmResponse.includes('proceed') || confirmResponse.includes('ok')) {
                            try {
                                // Check if client exists
                                const client = await Client.findOne({
                                    _id: due.clientId,
                                    userId: userId
                                });

                                if (!client) {
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = "Client not found. Please apologize to the user and suggest they try again with a valid client.";
                                    break;
                                }

                                // Create new due with initial values
                                const newDue = new Due({
                                    userId: userId,
                                    clientId: due.clientId,
                                    totalTaken: due.amount,
                                    totalPaid: 0,
                                    netDue: due.amount,
                                    dueDate: due.dueDate || new Date(),
                                    reason: due.reason,
                                    paymentNotes: due.notes,
                                    paymentsHistory: [],
                                    status: 'pending'
                                });

                                // Save the due first to get an ID
                                const savedDue = await newDue.save();

                                // Create initial transaction
                                const initialTransaction = new Transaction({
                                    dueId: savedDue._id,
                                    userId: userId,
                                    clientId: due.clientId,
                                    amount: due.amount,
                                    type: 'taken',
                                    notes: 'Initial due created',
                                    date: new Date()
                                });

                                await initialTransaction.save();

                                // Already calculated but just to be explicit
                                savedDue.totalTaken = due.amount;
                                savedDue.totalPaid = 0;
                                savedDue.netDue = due.amount;
                                savedDue.status = 'pending';

                                // Save due with updated values
                                const finalDue = await savedDue.save();

                                // Log the action
                                const userLog = new UserLog({
                                    userId: userId,
                                    action: 'due_created',
                                    detail: `Created due of ₹${due.amount} for client: ${client.name}`
                                });
                                await userLog.save();

                                // Refresh user stats if that function is available
                                if (typeof refreshUserStats === 'function') {
                                    await refreshUserStats(userId);
                                }

                                // Reset state
                                session.currentState = 'idle';
                                session.pendingData = {};

                                contextInfo.systemInstruction = `Loan has been recorded! Loan given of ${due.amount} to ${due.clientName}. Current due balance: ${finalDue.netDue}, Status: "${finalDue.status}". Confirm this to the user and ask if there's anything else they'd like to do.`;
                            } catch (error) {
                                console.error('Error processing transaction:', error);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `There was an error processing the loan: ${error.message}. Please apologize to the user and suggest they try again.`;
                            }
                        } else {
                            // User didn't confirm
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = "The user didn't confirm the loan. Acknowledge this and ask how else you can help them.";
                        }
                        break;
                }
            }
        } else if (session.currentState === 'updating_due') {
            const { step } = session.pendingData;
            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled updating the due. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'select_due':
                        // Create clickable options for dues selection if not already created
                        if (!contextInfo.duesList) {
                            contextInfo.duesList = duesData.map((d) => ({
                                id: d._id, // Use the actual due ID as the option ID
                                label: `${d.clientId.name}: $${d.netDue} (Due: ${new Date(d.dueDate).toLocaleDateString()})`,
                                data: {
                                    client: d.clientId.name,
                                    amount: d.netDue,
                                    dueDate: new Date(d.dueDate).toLocaleDateString(),
                                    status: d.status
                                }
                            }));

                            contextInfo.systemInstruction = {
                                message: "Select a due by clicking on one of the options below:",
                                options: contextInfo.duesList
                            };
                        }

                        // If a due ID was provided in the query (from clicking an option)
                        if (query) {
                            console.log("Processing due selection with query:", query);

                            // First check if the query is a valid MongoDB ObjectId
                            const isValidObjectId = /^[0-9a-fA-F]{24}$/.test(query);

                            if (isValidObjectId) {
                                // Try to find the due by its ID directly
                                const selectedDue = duesData.find(d => d._id.toString() === query);

                                if (selectedDue) {
                                    console.log("Found due by ID:", selectedDue._id);

                                    session.pendingData.dueId = selectedDue._id;
                                    session.pendingData.dueName = `${selectedDue.clientId.name}'s due of $${selectedDue.netDue}`;
                                    session.pendingData.originalDue = selectedDue;
                                    session.pendingData.step = 'field';

                                    // Show field selection options
                                    showFieldSelectionOptions(selectedDue, contextInfo);
                                } else {
                                    console.log("Due ID not found in duesData:", query);
                                    contextInfo.systemInstruction = {
                                        message: "I couldn't find that due. Please select one from the options below:",
                                        options: contextInfo.duesList
                                    };
                                }
                            } else if (!isNaN(query)) {
                                // Handle legacy numeric selection (if still needed)
                                const index = parseInt(query) - 1;
                                if (index >= 0 && index < duesData.length) {
                                    const selectedDue = duesData[index];
                                    session.pendingData.dueId = selectedDue._id;
                                    session.pendingData.dueName = `${selectedDue.clientId.name}'s due of $${selectedDue.netDue}`;
                                    session.pendingData.originalDue = selectedDue;
                                    session.pendingData.step = 'field';

                                    // Show field selection options
                                    showFieldSelectionOptions(selectedDue, contextInfo);
                                } else {
                                    contextInfo.systemInstruction = {
                                        message: "Invalid selection. Please choose one of the options below:",
                                        options: contextInfo.duesList
                                    };
                                }
                            } else {
                                contextInfo.systemInstruction = {
                                    message: "I didn't understand your selection. Please click on one of the options below:",
                                    options: contextInfo.duesList
                                };
                            }
                        }
                        break;

                    case 'field':
                        // Rest of the code remains the same
                        const field = query.trim().toLowerCase();

                        // Check if the field is valid (clicked option would send the ID directly)
                        const validFields = ['reason', 'paymentnotes', 'totaltaken', 'totalpaid', 'duedate'];

                        if (!validFields.includes(field)) {
                            // If invalid or no selection yet, show the field options again
                            contextInfo.systemInstruction = {
                                message: "Please select a field to update:",
                                options: [
                                    { id: 'reason', label: 'Reason' },
                                    { id: 'paymentNotes', label: 'Payment Notes' },
                                    { id: 'totalTaken', label: 'Total Taken' },
                                    { id: 'totalPaid', label: 'Total Paid' },
                                    { id: 'dueDate', label: 'Due Date' }
                                ]
                            };
                            break;
                        }

                        session.pendingData.field = field;
                        session.pendingData.step = 'value';

                        const originalValue = (() => {
                            switch (field) {
                                case 'reason': return session.pendingData.originalDue.reason || 'Not specified';
                                case 'paymentnotes': return session.pendingData.originalDue.paymentNotes || 'Not specified';
                                case 'totaltaken': return session.pendingData.originalDue.totalTaken;
                                case 'totalpaid': return session.pendingData.originalDue.totalPaid;
                                case 'duedate': return new Date(session.pendingData.originalDue.dueDate).toLocaleDateString();
                                default: return 'Not specified';
                            }
                        })();

                        contextInfo.systemInstruction = {
                            message: `The current value for ${field} is "${originalValue}". Please enter the new value:`,
                            inputType: field === 'duedate' ? 'date' : field.includes('total') ? 'number' : 'text'
                        };
                        break;

                    case 'value':
                        // Code for handling value input remains the same
                        const { field: updateField } = session.pendingData;
                        let updateValue = query.trim();
                        let isValid = true;

                        if (updateField === 'totaltaken' || updateField === 'totalpaid') {
                            const amount = parseFloat(updateValue.replace(/[^0-9.]/g, ''));
                            if (isNaN(amount) || amount < 0) {
                                contextInfo.systemInstruction = {
                                    message: "The amount you entered is invalid. Please enter a valid positive number:",
                                    inputType: 'number'
                                };
                                isValid = false;
                            } else {
                                updateValue = amount;
                            }
                        } else if (updateField === 'duedate') {
                            try {
                                let dueDate;
                                if (updateValue.toLowerCase() === 'today') {
                                    dueDate = new Date();
                                } else {
                                    dueDate = new Date(updateValue);
                                    if (isNaN(dueDate.getTime())) {
                                        contextInfo.systemInstruction = {
                                            message: "The date you entered is invalid. Please use YYYY-MM-DD format or select 'today':",
                                            inputType: 'date'
                                        };
                                        isValid = false;
                                    }
                                }
                                if (isValid) {
                                    updateValue = dueDate;
                                }
                            } catch (error) {
                                contextInfo.systemInstruction = {
                                    message: "The date you entered is invalid. Please use YYYY-MM-DD format or select 'today':",
                                    inputType: 'date'
                                };
                                isValid = false;
                            }
                        }

                        if (!isValid) break;

                        session.pendingData.updateData = {
                            [updateField]: updateValue
                        };

                        if (updateField === 'totalpaid') {
                            const totalTaken = session.pendingData.originalDue.totalTaken;
                            const netDue = totalTaken - updateValue;
                            session.pendingData.updateData.netDue = netDue;
                        }

                        session.pendingData.step = 'confirm_update';
                        const displayValue = updateField === 'duedate' ? updateValue.toLocaleDateString() : updateValue;

                        // Use clickable yes/no options for confirmation
                        contextInfo.systemInstruction = {
                            message: `You entered "${displayValue}" as the new value for ${updateField}. Do you want to proceed?`,
                            options: [
                                { id: 'yes', label: 'Yes' },
                                { id: 'no', label: 'No' }
                            ]
                        };
                        break;

                    case 'confirm_update':
                        if (query.toLowerCase() === 'yes') {
                            try {
                                const updateData = session.pendingData.updateData;
                                const dueId = session.pendingData.dueId;

                                // Map field names to schema
                                const mappedUpdates = {};
                                for (const key in updateData) {
                                    const schemaKey = key === 'totaltaken' ? 'totalTaken' :
                                        key === 'paymentnotes' ? 'paymentNotes' :
                                            key === 'duedate' ? 'dueDate' : key;
                                    mappedUpdates[schemaKey] = updateData[key];
                                }

                                // Recalculate netDue if needed
                                if (mappedUpdates.totalTaken || mappedUpdates.totalPaid) {
                                    const currentDue = await Due.findById(dueId);
                                    const newTotalTaken = mappedUpdates.totalTaken ?? currentDue.totalTaken;
                                    const newTotalPaid = mappedUpdates.totalPaid ?? currentDue.totalPaid;
                                    mappedUpdates.netDue = newTotalTaken - newTotalPaid;
                                }

                                const updatedDue = await Due.findByIdAndUpdate(
                                    dueId,
                                    { $set: mappedUpdates },
                                    { new: true }
                                );

                                if (!updatedDue) throw new Error('Due not found');

                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `Due updated successfully! New values: ${Object.entries(mappedUpdates)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(', ')
                                    }`;

                            } catch (error) {
                                console.error('Update error:', error);
                                contextInfo.systemInstruction = `Update failed: ${error.message}`;
                            }
                        }
                        break;
                }
            }
        } else if (session.currentState === 'updating_due_status') {
            // Handle updating due status state
            const { step } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled updating the due status. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'select_due':
                        if (isNaN(query.trim())) {
                            contextInfo.duesList = duesData.map((d, i) =>
                                `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                            ).join('\n');
                            contextInfo.systemInstruction = "The user provided an invalid selection. Ask them to select a due by entering its number from the list. Include the dues list in your response.";
                            break;
                        }

                        const index = parseInt(query.trim()) - 1;
                        if (index < 0 || index >= duesData.length) {
                            contextInfo.duesList = duesData.map((d, i) =>
                                `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                            ).join('\n');
                            contextInfo.systemInstruction = "The user selected an out-of-range number. Ask them to select a valid due by its number from the list. Include the dues list in your response.";
                            break;
                        }

                        const selectedDue = duesData[index];
                        session.pendingData.dueId = selectedDue._id;
                        session.pendingData.dueName = `${selectedDue.clientId.name}'s due of $${selectedDue.netDue}`;
                        session.pendingData.step = 'status';

                        contextInfo.systemInstruction = `The user has selected ${selectedDue.clientId.name}'s due of $${selectedDue.netDue}, current status: ${selectedDue.status}. Ask what status they would like to update it to (pending, paid, partial, overdue).`;
                        break;

                    case 'status':
                        const status = query.trim().toLowerCase();

                        if (!['pending', 'paid', 'partial', 'overdue'].includes(status)) {
                            contextInfo.systemInstruction = "The user provided an invalid status. Ask them to enter a valid status: pending, paid, partial, or overdue.";
                            break;
                        }

                        // Store the status in pendingData for later steps
                        session.pendingData.status = status;

                        // If status is partial, we need to ask for the amount paid
                        if (status === 'partial') {
                            session.pendingData.step = 'amount_paid';
                            contextInfo.systemInstruction = "The user selected 'partial' status. Ask them to enter the amount that has been paid so far.";
                            break;
                        }

                        // For other statuses, we can proceed directly to updating
                        session.pendingData.step = 'confirm_update';

                        // Prepare the update data based on status
                        const updateData = { status };

                        if (status === 'paid') {
                            // If paid, automatically set totalPaid to equal totalTaken (full payment)
                            updateData.totalPaid = session.pendingData.selectedDueTotalTaken;
                            updateData.netDue = 0; // Net due becomes zero
                            updateData.paidDate = new Date(); // Set paid date to current date
                            contextInfo.systemInstruction = `The user wants to mark the due as paid. Confirm that they want to update the status to "paid" and set the paid amount to the full amount.`;
                        } else if (status === 'pending' || status === 'overdue') {
                            contextInfo.systemInstruction = `The user wants to update the status to "${status}". Ask them to confirm this change.`;
                        }

                        session.pendingData.updateData = updateData;
                        break;

                    case 'amount_paid':
                        const amountPaid = parseFloat(query.trim().replace(/[$,]/g, ''));

                        if (isNaN(amountPaid) || amountPaid < 0) {
                            contextInfo.systemInstruction = "The user provided an invalid amount. Ask them to enter a valid positive number for the amount paid.";
                            break;
                        }

                        // Get the selected due from the session or fetch it again if needed
                        const selectedDueTotalTaken = session.pendingData.selectedDueTotalTaken || await fetchSelectedDueTotalTaken(session.pendingData.dueId);

                        if (amountPaid > selectedDueTotalTaken) {
                            contextInfo.systemInstruction = `The amount paid ($${amountPaid}) is greater than the total amount due ($${selectedDueTotalTaken}). Ask the user to enter a valid amount that doesn't exceed the total due.`;
                            break;
                        }

                        // Calculate the net due
                        const netDue = selectedDueTotalTaken - amountPaid;

                        // Store update data
                        session.pendingData.updateData = {
                            status: 'partial',
                            totalPaid: amountPaid,
                            netDue: netDue
                        };

                        session.pendingData.step = 'confirm_update';
                        contextInfo.systemInstruction = `The user entered $${amountPaid} as the amount paid, which leaves $${netDue} still due. Ask them to confirm this update.`;
                        break;

                    case 'confirm_update':
                        if (query.toLowerCase() !== 'yes' && query.toLowerCase() !== 'confirm') {
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = "The user did not confirm the update. Let them know the update was cancelled and ask if there's anything else they'd like to do.";
                            break;
                        }

                        try {
                            // Direct database update instead of calling updateDue function
                            const dueId = session.pendingData.dueId;
                            const updateData = session.pendingData.updateData;
                            const status = updateData.status;

                            // Find the due record to update
                            const due = await Due.findOne({
                                _id: dueId,
                                userId: userId
                            }).populate('clientId', 'name');

                            if (!due) {
                                throw new Error('Due not found');
                            }

                            // Update status and related fields
                            due.status = status;

                            // Handle payment and status updates based on the status
                            switch (status) {
                                case 'paid':
                                    // Mark as fully paid
                                    due.totalPaid = due.totalTaken;
                                    due.netDue = 0;
                                    due.paidDate = new Date();
                                    break;

                                case 'partial':
                                    // For partial status, update with the provided totalPaid
                                    if (updateData.totalPaid !== undefined) {
                                        due.totalPaid = updateData.totalPaid;
                                        due.netDue = due.totalTaken - due.totalPaid;

                                        // Set paid date if it doesn't exist and amount is positive
                                        if (!due.paidDate && due.totalPaid > 0) {
                                            due.paidDate = new Date();
                                        }
                                    }
                                    break;

                                case 'pending':
                                case 'overdue':
                                    // Only update payment info if specifically provided
                                    if (updateData.totalPaid !== undefined) {
                                        due.totalPaid = updateData.totalPaid;
                                        due.netDue = due.totalTaken - due.totalPaid;

                                        // Clear paid date if totalPaid is reset to 0
                                        if (updateData.totalPaid === 0 && due.paidDate) {
                                            due.paidDate = null;
                                        }
                                    }
                                    break;
                            }

                            // Save the updated due in the database
                            const updatedDue = await due.save();

                            if (!updatedDue) throw new Error('Due not found so status is not updated');

                            // Log the action
                            const userLog = new UserLog({
                                userId: userId,
                                action: 'due_updated',
                                detail: `Updated due for client: ${due.clientId.name}`
                            });
                            await userLog.save();

                            // Reset state
                            const statusText = status;
                            let successMessage = `The due status has been updated to "${statusText}" successfully!`;

                            if (statusText === 'paid') {
                                successMessage += " The due has been marked as fully paid.";
                            } else if (statusText === 'partial') {
                                const amountPaid = updateData.totalPaid;
                                const netDue = updateData.netDue;
                                successMessage += ` The paid amount has been set to $${amountPaid} with $${netDue} still due.`;
                            }

                            // Reset session state
                            session.currentState = 'idle';
                            session.pendingData = {};

                            contextInfo.systemInstruction = `${successMessage} Confirm this to the user and ask if there's anything else they'd like to do.`;
                        } catch (error) {
                            console.error('Error updating due status:', error);
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = `There was an error updating the due status: ${error.message}. Please apologize to the user and suggest they try again.`;
                        }
                        break;
                }
            }
        } else if (session.currentState === 'deleting_due') {
            // Handle deleting due state
            const { step } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled deleting the due. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'select_due':
                        if (isNaN(query.trim())) {
                            contextInfo.duesList = duesData.map((d, i) =>
                                `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                            ).join('\n');
                            contextInfo.systemInstruction = "The user provided an invalid selection. Ask them to select a due by entering its number from the list. Include the dues list in your response.";
                            break;
                        }

                        const index = parseInt(query.trim()) - 1;
                        if (index < 0 || index >= duesData.length) {
                            contextInfo.duesList = duesData.map((d, i) =>
                                `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                            ).join('\n');
                            contextInfo.systemInstruction = "The user selected an out-of-range number. Ask them to select a valid due by its number from the list. Include the dues list in your response.";
                            break;
                        }

                        const selectedDue = duesData[index];
                        session.pendingData.dueId = selectedDue._id;
                        session.pendingData.dueName = `${selectedDue.clientId.name}'s due of $${selectedDue.netDue}`;
                        session.pendingData.step = 'confirmation';

                        contextInfo.systemInstruction = `The user has selected ${selectedDue.clientId.name}'s due of $${selectedDue.netDue}. Ask them to confirm if they really want to delete this due, warning that this action cannot be undone.`;
                        break;

                    case 'confirmation':
                        const confirmResponse = query.trim().toLowerCase();

                        if (confirmResponse.includes('yes') || confirmResponse.includes('confirm') || confirmResponse.includes('proceed') || confirmResponse.includes('delete')) {
                            try {
                                // Create mock request and response objects
                                const mockReq = {
                                    params: { id: session.pendingData.dueId },
                                    user: { id: userId }
                                };

                                const mockRes = {
                                    status: function (code) {
                                        this.statusCode = code;
                                        return this;
                                    },
                                    json: function (data) {
                                        this.responseData = data;
                                        return this;
                                    }
                                };

                                // Call the actual dueController.deleteDue function
                                await dueController.deleteDue(mockReq, mockRes);

                                if (mockRes.statusCode === 200) {
                                    // Reset state
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = `The due ${session.pendingData.dueName} has been deleted successfully! Confirm this to the user and ask if there's anything else they'd like to do.`;
                                } else {
                                    // Error occurred
                                    session.currentState = 'idle';
                                    session.pendingData = {};
                                    contextInfo.systemInstruction = `There was an error deleting the due: ${mockRes.responseData.error || 'Unknown error'}. Please apologize to the user and suggest they try again.`;
                                }
                            } catch (error) {
                                console.error('Error deleting due:', error);
                                session.currentState = 'idle';
                                session.pendingData = {};
                                contextInfo.systemInstruction = `There was an error deleting the due: ${error.message}. Please apologize to the user and suggest they try again.`;
                            }
                        } else {
                            // User didn't confirm
                            session.currentState = 'idle';
                            session.pendingData = {};
                            contextInfo.systemInstruction = "The user didn't confirm deleting the due. Acknowledge this and ask how else you can help them.";
                        }
                        break;
                }
            }
        } else if (session.currentState === 'getting_due_details') {
            // Handle getting due details state
            const { step } = session.pendingData;

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled getting due details. Acknowledge this and ask how else you can help them.";
            } else {
                switch (step) {
                    case 'select_due':
                        if (isNaN(query.trim())) {
                            contextInfo.duesList = duesData.map((d, i) =>
                                `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                            ).join('\n');
                            contextInfo.systemInstruction = "The user provided an invalid selection. Ask them to select a due by entering its number from the list. Include the dues list in your response.";
                            break;
                        }

                        const index = parseInt(query.trim()) - 1;
                        if (index < 0 || index >= duesData.length) {
                            contextInfo.duesList = duesData.map((d, i) =>
                                `${i + 1}. Client: ${d.clientId.name}, Amount: $${d.netDue}, Due Date: ${new Date(d.dueDate).toLocaleDateString()}, Status: ${d.status}`
                            ).join('\n');
                            contextInfo.systemInstruction = "The user selected an out-of-range number. Ask them to select a valid due by its number from the list. Include the dues list in your response.";
                            break;
                        }

                        const selectedDue = duesData[index];

                        // Format payment history if it exists
                        const paymentHistory = selectedDue.paymentsHistory && selectedDue.paymentsHistory.length > 0
                            ? `\nPayment History: ${selectedDue.paymentsHistory.map(p =>
                                `${p.type === 'taken' ? 'Taken' : 'Paid'} $${p.amount} on ${new Date(p.date).toLocaleDateString()}${p.notes ? ` (${p.notes})` : ''}`
                            ).join('; ')}`
                            : '\nNo payment history available.';

                        // Calculate days overdue or days remaining
                        const today = new Date();
                        const dueDate = new Date(selectedDue.dueDate);
                        const diffTime = dueDate.getTime() - today.getTime();
                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                        const daysMessage = diffDays > 0
                            ? `\n${diffDays} day${diffDays !== 1 ? 's' : ''} remaining until due date.`
                            : diffDays < 0
                                ? `\n${Math.abs(diffDays)} day${Math.abs(diffDays) !== 1 ? 's' : ''} overdue.`
                                : '\nDue today.';

                        // Format client contact info
                        const clientInfo = selectedDue.clientId
                            ? `\nClient Information:
  - Name: ${selectedDue.clientId.name || 'Not specified'}
  - Contact: ${selectedDue.clientId.contact || 'Not specified'}
  - Email: ${selectedDue.clientId.email || 'Not specified'}`
                            : '\nNo detailed client information available.';

                        // Prepare the full details string
                        const dueDetails = `
Due Details:
  - Client: ${selectedDue.clientId.name}
  - Net Due: $${selectedDue.netDue}
  - Original Amount: $${selectedDue.totalTaken || selectedDue.amount || 0}
  - Paid So Far: $${selectedDue.totalPaid || 0}
  - Due Date: ${new Date(selectedDue.dueDate).toLocaleDateString()}${selectedDue.paidDate ? `\n  - Paid Date: ${new Date(selectedDue.paidDate).toLocaleDateString()}` : ''}
  - Status: ${selectedDue.status}${selectedDue.reason ? `\n  - Reason: ${selectedDue.reason}` : ''}${selectedDue.paymentNotes ? `\n  - Payment Notes: ${selectedDue.paymentNotes}` : ''}
${paymentHistory}${daysMessage}
${clientInfo}

What would you like to do with this due? You can update it, delete it, or ask to go back to the main menu.`;

                        // Reset state to idle since we're just showing info
                        session.currentState = 'idle';
                        session.pendingData = {};

                        contextInfo.fixedResponse = dueDetails;
                        contextInfo.systemInstruction = `CRITICAL INSTRUCTION: The user wants to see detailed information about a due. YOU MUST RESPOND WITH THE EXACT TEXT PROVIDED BELOW WITHOUT ANY MODIFICATIONS: ${dueDetails}`;
                        break;
                }
            }
        } else if (session.currentState === 'finding_client_dues') {
            const { step, extractedName, clientAlreadySelected, selectedClient } = session.pendingData || {};
            console.log("Now finding Client Dues");

            // If client is already selected from intent handler, process it
            if (clientAlreadySelected && selectedClient) {
                console.log("Client already selected in intent handler, processing dues");
                const result = await handleClientDuesRetrieval(selectedClient, session, contextInfo);

                // Make sure to check the result and ensure the response is properly forwarded
                if (result && result.success && result.data) {
                    // Ensure the response is set in contextInfo for the frontend
                    if (!contextInfo.assistantResponse) {
                        contextInfo.assistantResponse = result.data;
                    }
                }
                return;
            }

            if (query.toLowerCase() === 'cancel') {
                session.currentState = 'idle';
                session.pendingData = {};
                contextInfo.systemInstruction = "The user has canceled finding client dues. Acknowledge this and ask how else you can help them.";
                return;
            }

            console.log("Processing query:", query);
            const searchName = extractedName || query.trim();
            console.log("Search name to use:", searchName);

            // Find matching clients
            let matchedClient = null;

            // Log all client names for debugging
            console.log("Available clients:", clientsData.map(c => c.name));

            // Try exact match first (case-insensitive)
            const exactMatch = clientsData.find(c =>
                c.name.toLowerCase() === searchName.toLowerCase()
            );

            if (exactMatch) {
                console.log("Found exact match:", exactMatch.name);
                matchedClient = exactMatch;
            } else {
                // Try partial match
                const searchTerms = searchName.toLowerCase().split(/\s+/).filter(term => term.length > 2);

                const matchingClients = clientsData.filter(c => {
                    const clientNameLower = c.name.toLowerCase();
                    return clientNameLower.includes(searchName.toLowerCase()) ||
                        searchTerms.some(term => clientNameLower.includes(term));
                });

                console.log(`Found ${matchingClients.length} matching clients`);

                if (matchingClients.length === 1) {
                    matchedClient = matchingClients[0];
                    console.log("Auto-selected client:", matchedClient.name);
                } else if (matchingClients.length > 1) {
                    contextInfo.clientList = matchingClients.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                    contextInfo.systemInstruction = `Found multiple clients matching "${searchName}". Please select one by number or full name:\n${contextInfo.clientList}`;
                    return;
                }
            }

            if (!matchedClient) {
                // No matches found
                contextInfo.clientList = clientsData.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
                contextInfo.systemInstruction = `No client found matching "${searchName}". Please select a client by number or name from the complete list:\n${contextInfo.clientList}`;
                return;
            }

            // Process dues for the matched client
            console.log("Processing dues for client:", matchedClient.name);
            const result = await handleClientDuesRetrieval(matchedClient, session, contextInfo);

            // Make sure to check the result and ensure the response is properly forwarded
            if (result && result.success && result.data) {
                // Ensure the response is set in contextInfo for the frontend
                if (!contextInfo.assistantResponse) {
                    contextInfo.assistantResponse = result.data;
                }
            }
        }

        // Clean sessions older than 30 minutes
        const now = Date.now();
        const sessionTimeout = 30 * 60 * 1000; // 30 minutes in milliseconds

        Object.keys(userSessions).forEach(sessionId => {
            if (now - userSessions[sessionId].lastActivity > sessionTimeout) {
                console.log(`Cleaning up expired session for user ${sessionId}`);
                delete userSessions[sessionId];
            }
        });

        // Log the conversation for analytics
        await ConversationLog.create({
            userId,
            query,
            response: response, // This will be filled by Gemini's response
            timestamp: new Date()
        });

        // Update user usage statistics
        await refreshUserStats(userId);

        // If there's a fixed response defined, we'll send that directly
        if (contextInfo.fixedResponse) {
            return res.status(200).json({
                response: contextInfo.fixedResponse,
                systemMessage: contextInfo.systemInstruction || 'Using fixed response'
            });
        }
        try {
            // Use the getGeminiResponse function instead of direct implementation
            const response = await getGeminiResponse(
                query,
                session,
                {
                    duesData: contextInfo.duesData || [],
                    clientsData: contextInfo.clientsData || [],
                    systemInstruction: contextInfo.systemInstruction,
                    duesListResponse: contextInfo.duesListResponse,
                    clientsListResponse: contextInfo.clientsListResponse,
                    clientList: contextInfo.clientList,
                    duesList: contextInfo.duesList
                }
            );

            // Update session history (keep last 10 exchanges for context)
            session.history.push({ role: 'human', text: query });
            session.history.push({ role: 'ai', text: response });

            if (session.history.length > 20) {
                session.history = session.history.slice(-20);
            }

            // Save session
            userSessions[userId] = session;

            // Log user activity
            await UserLog.create({
                userId,
                action: 'chat_question',
                details: { question: query },
                timestamp: new Date()
            });

            return res.status(200).json({
                response,
                systemMessage: contextInfo.systemInstruction || 'Using Gemini response'
            });
        } catch (error) {
            console.error('Error generating response:', error);
            return res.status(500).json({ error: 'Failed to generate response. Please try again.' });
        }
    } catch (error) {
        console.error('Error processing query:', error);
        return res.status(500).json({ error: 'An error occurred while processing your request.' });
    }
};

export async function getGeminiResponse(query, session, context = {}) {
    try {
        const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

        const {
            duesData = [],
            clientsData = [],
            systemInstruction = "",
            duesListResponse = "",
            clientsListResponse = "",
            clientList = "",
            duesList = ""
        } = context;

        // Build system prompt with all context information
        const systemPrompt = `You are a friendly, helpful dues tracking assistant created by Pankaj Mehra. You help users manage their dues and payments, but you can also engage in casual conversation. Always be conversational, friendly and natural. Use a conversational tone with personality. Keep responses relatively concise but helpful. If asked about who created you or this dues tracking system, mention that it was created by Pankaj Mehra. The current user has ${duesData.length} dues and ${clientsData.length} clients. 
  ${systemInstruction ? systemInstruction + "\n\n" : ""} 
  ${duesListResponse ? "Here are the dues to display:\n" + duesListResponse + "\n\n" : ""} 
  ${clientsListResponse ? "Here are the clients to display:\n" + clientsListResponse + "\n\n" : ""} 
  ${clientList ? "Here's the client list to display:\n" + clientList + "\n\n" : ""} 
  ${duesList ? "Here's the dues list to display:\n" + duesList + "\n\n" : ""}`;

        // Format conversation history for context
        let conversationHistory = "";
        if (session.history && session.history.length > 0) {
            // Take last 6 messages for context window management
            conversationHistory = session.history.slice(-6).map(msg =>
                `${msg.role === "human" ? "User" : "Assistant"}: ${msg.text}`
            ).join("\n");
        }

        // Complete prompt with history and current query
        const prompt = `${systemPrompt}\n\n${conversationHistory ? "Recent conversation summary:\n" + conversationHistory + "\n\n" : ""}User query: ${query}`;

        console.log("Sending request to Gemini API");

        // Request generation from Gemini
        const result = await model.generateContent(prompt);

        // Extract response text safely with fallbacks
        const rawResponse = result.response;
        if (!rawResponse || !rawResponse.candidates || rawResponse.candidates.length === 0) {
            console.warn("Received empty response from Gemini API");
            return "I'm sorry, I couldn't process your request properly. How else can I help with your dues tracking?";
        }

        const textResponse = rawResponse.candidates[0]?.content?.parts?.[0]?.text ||
            "I'm sorry, I encountered an issue generating a response.";

        return textResponse;

    } catch (error) {
        console.error("Error getting Gemini response:", error);
        // Provide more specific error messages based on error type
        if (error.message?.includes("quota")) {
            return "I'm sorry, we've reached our API usage limit. Please try again later.";
        } else if (error.message?.includes("timeout")) {
            return "I'm sorry, the request timed out. Please try asking a simpler question.";
        }
        return "I'm sorry, I'm having trouble processing your request right now. How else can I help you with your dues tracking?";
    }
}

// Function to purge expired user sessions (can be called periodically)
export const cleanupExpiredSessions = () => {
    const now = Date.now();
    const sessionTimeout = 30 * 60 * 1000; // 30 minutes

    let expiredCount = 0;
    Object.keys(userSessions).forEach(userId => {
        if (now - userSessions[userId].lastActivity > sessionTimeout) {
            delete userSessions[userId];
            expiredCount++;
        }
    });

    console.log(`Cleaned up ${expiredCount} expired sessions`);
    return expiredCount;
};

// Export functions for external use
export default {
    processQuery,
    detectUserIntent,
    cleanupExpiredSessions
};