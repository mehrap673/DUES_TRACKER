import Customer from '../models/Customer.js';
import { validateCustomerData } from '../utils/validationUtils.js';

export const createCustomer = async (req, res) => {
  try {
    const { name, contact, email } = req.body;
    const userId = req.user.id;

    // Validate customer data
    const validationError = validateCustomerData({ name, contact, email });
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const customer = new Customer({
      name,
      contact,
      email,
      userId
    });

    await customer.save();
    res.status(201).json(customer);
  } catch (error) {
    res.status(500).json({ message: 'Error creating customer', error: error.message });
  }
};

export const updateCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, contact, email } = req.body;
    const userId = req.user.id;

    // Validate customer data
    const validationError = validateCustomerData({ name, contact, email });
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const customer = await Customer.findOneAndUpdate(
      { _id: id, userId },
      { name, contact, email },
      { new: true }
    );

    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    res.json(customer);
  } catch (error) {
    res.status(500).json({ message: 'Error updating customer', error: error.message });
  }
};

export const getCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const customer = await Customer.findOne({ _id: id, userId })
      .populate('dues');

    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    res.json(customer);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching customer', error: error.message });
  }
};

export const listCustomers = async (req, res) => {
  try {
    const userId = req.user.id;
    const customers = await Customer.find({ userId })
      .populate('dues')
      .sort({ name: 1 });

    res.json(customers);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching customers', error: error.message });
  }
};

export const deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const customer = await Customer.findOneAndDelete({ _id: id, userId });

    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    res.json({ message: 'Customer deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting customer', error: error.message });
  }
}; 