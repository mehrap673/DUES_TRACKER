// clientController.js
import Client from '../models/Client.js';
import UserLog from '../models/UserLog.js';
import { refreshUserStats } from './usageStatsController.js';

export const createClient = async (req, res) => {
    try {
        console.log("👉 Incoming request to create client:");
        console.log("Headers:", req.headers);
        console.log("User from token:", req.user);
        console.log("Request body:", req.body);

        const { name, contact, email, address } = req.body;

        if (!name || !contact || !email || !address) {
            return res.status(400).json({ message: 'All fields are required.' });
        }

        const newClient = new Client({
            userId: req.user.id,
            name,
            contact,
            email,
            address
        });

        const savedClient = await newClient.save();

        // Log user action
        const userLog = new UserLog({
            userId: req.user.id,
            action: 'client_created',
            detail: `Created client: ${name}`
        });
        await userLog.save();

        // Update usage stats
        await refreshUserStats(req.user.id);

        res.status(201).json(savedClient);
    } catch (error) {
        console.error("❌ Error creating client:", error.message);
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};


export const getClients = async (req, res) => {
    try {
        const clients = await Client.find({ userId: req.user.id });
        res.status(200).json(clients);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const getClientById = async (req, res) => {
    try {
        const client = await Client.findOne({
            _id: req.params.id,
            userId: req.user.id
        });

        if (!client) {
            return res.status(404).json({ message: 'Client not found' });
        }

        res.status(200).json(client);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const updateClient = async (req, res) => {
    try {
        const { name, contact, email, address } = req.body;

        const updatedClient = await Client.findOneAndUpdate(
            { _id: req.params.id, userId: req.user.id },
            { name, contact, email, address },
            { new: true }
        );

        if (!updatedClient) {
            return res.status(404).json({ message: 'Client not found' });
        }

        res.status(200).json(updatedClient);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

export const deleteClient = async (req, res) => {
    try {
        const deletedClient = await Client.findOneAndDelete({
            _id: req.params.id,
            userId: req.user.id
        });

        if (!deletedClient) {
            return res.status(404).json({ message: 'Client not found' });
        }

        res.status(200).json({ message: 'Client deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};