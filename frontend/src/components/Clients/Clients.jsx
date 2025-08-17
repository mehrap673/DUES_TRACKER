import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Edit, Trash, Plus, Search, Filter, RefreshCw, X, User, Mail, Phone, MapPin, Pencil } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { useConfigStore } from '../../store/configStore';

const Clients = () => {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    contact: '',
    email: '',
    address: ''
  });
  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [duesLoading, setDuesLoading] = useState(false);
  const token = localStorage.getItem('token');
  const backendUrl = useConfigStore(state => state.backendUrl);

  const fetchClients = async () => {
    setLoading(true);

    // Get the authentication token from localStorage or wherever you store it
    if (!token) {
      throw new Error('Authentication token not found');
    }

    try {
      const response = await fetch(`${backendUrl}/api/clients`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to fetch clients');
      }

      const data = await response.json();

      // Set initial clients without dues information
      setClients(data);

      // After setting clients, fetch dues for all clients
      fetchDuesForAllClients(data);

      setError(null);
    } catch (err) {
      setError(err.message);
      // Fallback to mock data if API is not available
      const mockData = [
        { id: 1, name: 'John Doe', email: 'john.doe@example.com', contact: '555-1234', dueAmount: 1500, status: 'active' },
        { id: 2, name: 'Jane Smith', email: 'jane.smith@example.com', contact: '555-5678', dueAmount: 2000, status: 'active' },
        { id: 3, name: 'Robert Johnson', email: 'robert.j@example.com', contact: '555-9012', dueAmount: 0, status: 'inactive' },
        { id: 4, name: 'Emily Wilson', email: 'emily.w@example.com', contact: '555-3456', dueAmount: 750, status: 'active' }
      ];

      setClients(mockData);
    } finally {
      setLoading(false);
    }
  };

  const fetchDuesForAllClients = async (clientsData) => {
    setDuesLoading(true);

    try {
      const duesResponse = await fetch(`${backendUrl}/api/dues`, {
        headers: {
          'Authorization': `Bearer ${token}`
        },
        method: 'GET'
      });

      if (!duesResponse.ok) {
        throw new Error('Failed to fetch dues');
      }

      const duesData = await duesResponse.json();
      console.log('Fetched dues:', duesData);

      // Group dues by client ID and calculate total remaining amount for each client
      const clientDuesMap = {};

      duesData.forEach(due => {
        const clientId = due.clientId._id || due.clientId;

        // Initialize client entry if it doesn't exist
        if (!clientDuesMap[clientId]) {
          clientDuesMap[clientId] = {
            totalDues: [],
            totalRemainingAmount: 0,
            clientName: due.clientId.name || 'Unknown Client'
          };
        }

        // Add this due to the client's dues array
        clientDuesMap[clientId].totalDues.push(due);

        // Calculate remaining amount for this specific due
        // totalTaken - totalPaid = remaining amount
        const remainingAmount = (due.totalTaken || 0) - (due.totalPaid || 0);

        // Add to total remaining amount for this client
        clientDuesMap[clientId].totalRemainingAmount += remainingAmount;
      });

      console.log('Client dues map:', clientDuesMap);

      // Update clients with their total remaining dues
      const updatedClients = clientsData.map(client => {
        const clientId = client.id || client._id;
        const clientDuesInfo = clientDuesMap[clientId];

        if (clientDuesInfo) {
          return {
            ...client,
            dueAmount: clientDuesInfo.totalRemainingAmount,
            totalDues: clientDuesInfo.totalDues.length,
            duesDetails: clientDuesInfo.totalDues // Store all dues for this client
          };
        } else {
          return {
            ...client,
            dueAmount: 0,
            totalDues: 0,
            duesDetails: []
          };
        }
      });

      setClients(updatedClients);
    } catch (err) {
      console.error('Error fetching dues:', err);

      // Fallback: set all clients to have no dues
      const updatedClients = clientsData.map(client => ({
        ...client,
        dueAmount: "No dues",
        totalDues: 0,
        duesDetails: []
      }));

      setClients(updatedClients);
    } finally {
      setDuesLoading(false);
    }
  };


  useEffect(() => {
    fetchClients();
  }, []);

  const handleDeleteClient = async (clientId) => {
    if (window.confirm('Are you sure you want to delete this client?')) {
      try {
        const response = await fetch(`http://localhost:5000/api/clients/${clientId}`, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Failed to delete client');
        }

        // Refresh the client list
        fetchClients();
      } catch (err) {
        setError(err.message);
      }
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
    // Clear error for this field when user types
    if (formErrors[name]) {
      setFormErrors({ ...formErrors, [name]: null });
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.name.trim()) errors.name = 'Name is required';
    if (!formData.email.trim()) errors.email = 'Email is required';
    if (!formData.contact.trim()) errors.contact = 'Contact is required';
    if (!formData.address.trim()) errors.address = 'Address is required';

    // Email validation
    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = 'Please enter a valid email address';
    }

    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate form
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsSubmitting(true);

    try {
      // 🧪 Log token to make sure it's present
      console.log("Token being sent:", token);

      const response = await fetch(`${backendUrl}/api/clients`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });

      // Log response for debugging
      console.log("Create client response status:", response.status);

      // If request fails, parse and show error
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to create client');
      }

      const createdClient = await response.json();
      console.log("Client created successfully:", createdClient);

      // Clear form and close modal
      setFormData({
        name: '',
        contact: '',
        email: '',
        address: '',


      });
      setModalOpen(false);

      // Refresh client list
      fetchClients();

    } catch (err) {
      console.error('Client creation failed:', err);
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };


  const filteredClients = clients.filter(client =>
    client.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    client.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Function to display due amount properly
  const displayDueAmount = (dueAmount) => {
    if (dueAmount === "No dues") {
      return <span className="text-green-600">No dues</span>;
    }

    const amount = typeof dueAmount === 'number' ? dueAmount : parseFloat(dueAmount);
    if (isNaN(amount)) {
      return <span className="text-green-600">$0</span>;
    }

    return (
      <span className={amount > 0 ? 'text-red-600' : 'text-green-600'}>
        ${amount.toLocaleString()}
      </span>
    );
  };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-8 bg-gray-50 min-h-screen">
      <div className="w-full flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <h1 className="text-3xl font-bold text-gray-800">Client Management</h1>
        <Button
          onClick={() => setModalOpen(true)}
          className="px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center shadow-sm transition-all"
        >
          <Plus size={18} className="mr-2" /> Add New Client
        </Button>
      </div>

      {error && (
        <div className="mb-4 bg-red-50 border-l-4 border-red-500 p-4 rounded-md">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-500" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-red-700">{error}</p>
              <p className="text-xs text-red-500 mt-1">Using mock data instead</p>
            </div>
          </div>
        </div>
      )}

      {/* Search and Filter Bar */}
      <div className="mb-6 flex flex-col sm:flex-row gap-4">
        <div className="w-full sm:w-1/2 relative flex border border-gray-300 rounded-lg shadow-sm">
          <div className="inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search size={18} className="text-gray-400" />
          </div>
          <input
            type="text"
            className="block w-full pl-10 pr-3 py-2 border-none rounded-lg focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            placeholder="Search clients..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <button className="px-4 py-2 bg-white border text-gray-700 border-gray-300 rounded-lg hover:bg-gray-50 flex items-center shadow-sm">
            <Filter size={16} className="mr-2 text-gray-700" /> Filter
          </button>
          <button
            onClick={fetchClients}
            className="px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center shadow-sm"
          >
            <RefreshCw size={16} className="mr-2 text-gray-500" /> Refresh
          </button>
        </div>
      </div>

      <div className="w-full bg-white shadow-md rounded-xl overflow-hidden border border-gray-100">
        {loading ? (
          <div className="p-8 flex justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Client</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Email</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Contact</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Due Amount</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-4 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredClients.length > 0 ? (
                  filteredClients.map(client => (
                    <tr key={client.id || client._id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Link to={`/clients/${client.id || client._id}`} className="text-blue-600 hover:text-blue-800 font-medium">
                          {client.name}
                        </Link>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-gray-600">{client.email}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-gray-600">{client.contact}</td>
                      <td className="px-6 py-4 whitespace-nowrap font-medium">
                        {duesLoading ? (
                          <div className="h-4 w-16 animate-pulse bg-gray-200 rounded"></div>
                        ) : (
                          displayDueAmount(client.dueAmount)
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${client.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                          {client.status}
                        </span>
                      </td>
                      <td className="py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className=" justify-end gap-2">
                          <Link to={`/clients/${client.id || client._id}`} className="text-blue-600 flex items-center hover:text-blue-800">
                            <Edit size={16} className="inline mr-1" /> Edit
                          </Link>
                          <button
                            onClick={() => handleDeleteClient(client.id || client._id)}
                            className="text-red-600 flex items-center hover:text-red-800"
                          >
                            <Trash size={16} className="inline mr-1" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="6" className="px-6 py-10 text-center text-gray-500">
                      No clients found. Add a new client or try a different search term.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Improved Add Client Modal using shadcn/ui Dialog component */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg bg-white rounded-xl shadow-xl p-0 text-black">
          <div className="bg-blue-600 p-6 rounded-t-xl">
            <DialogHeader className="text-white">
              <DialogTitle className="text-2xl font-bold">Add New Client</DialogTitle>
              <DialogDescription className="text-blue-100 mt-1">
                Enter client details below to create a new client record.
              </DialogDescription>
            </DialogHeader>
          </div>

          <form onSubmit={handleSubmit} className="p-6">
            <div className="grid grid-cols-1 gap-5">
              <div className="space-y-2 col-span-2" >
                <Label htmlFor="name" className="text-gray-700 font-medium flex items-center">
                  <User size={14} className="mr-1.5 text-blue-600" /> Name <span className="text-red-500 ml-0.5">*</span>
                </Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="Client Name"
                  value={formData.name}
                  onChange={handleInputChange}
                  className={`rounded-lg shadow-sm border ${formErrors.name ? "border-red-500" : "border-gray-300"} focus:ring-blue-500 transition-all`}
                />
                {formErrors.name && <p className="text-red-500 text-xs mt-1">{formErrors.name}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email" className="text-gray-700 font-medium flex items-center">
                  <Mail size={14} className="mr-1.5 text-blue-600" /> Email <span className="text-red-500 ml-0.5">*</span>
                </Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="client@example.com"
                  value={formData.email}
                  onChange={handleInputChange}
                  className={`rounded-lg shadow-sm border ${formErrors.email ? "border-red-500" : "border-gray-300"} focus:ring-blue-500 transition-all`}
                />
                {formErrors.email && <p className="text-red-500 text-xs mt-1">{formErrors.email}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="contact" className="text-gray-700 font-medium flex items-center">
                  <Phone size={14} className="mr-1.5 text-blue-600" /> Contact Number <span className="text-red-500 ml-0.5">*</span>
                </Label>
                <Input
                  id="contact"
                  name="contact"
                  placeholder="Phone Number"
                  value={formData.contact}
                  onChange={handleInputChange}
                  className={`rounded-lg shadow-sm border ${formErrors.contact ? "border-red-500" : "border-gray-300"} focus:ring-blue-500 transition-all`}
                />
                {formErrors.contact && <p className="text-red-500 text-xs mt-1">{formErrors.contact}</p>}
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="address" className="text-gray-700 font-medium flex items-center">
                  <MapPin size={14} className="mr-1.5 text-blue-600" /> Address <span className="text-red-500 ml-0.5">*</span>
                </Label>
                <Textarea
                  id="address"
                  name="address"
                  placeholder="Full Address"
                  value={formData.address}
                  onChange={handleInputChange}
                  className={`rounded-lg shadow-sm border ${formErrors.address ? "border-red-500" : "border-gray-300"} focus:ring-blue-500 transition-all`}
                  rows={3}
                />
                {formErrors.address && <p className="text-red-500 text-xs mt-1">{formErrors.address}</p>}
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="notes" className="text-gray-700 font-medium flex items-center">
                  <Pencil size={14} className="mr-1.5 text-blue-600" /> Notes
                </Label>
                <Textarea
                  id="notes"
                  name="notes"
                  placeholder="Add Notes (optional)"
                  value={formData.notes}
                  onChange={handleInputChange}
                  className={`rounded-lg shadow-sm border ${formErrors.notes ? "border-red-500" : "border-gray-300"} focus:ring-blue-500 transition-all`}
                  rows={3}
                />
                {formErrors.notes && <p className="text-red-500 text-xs mt-1">{formErrors.notes}</p>}
              </div>
            </div>

            <DialogFooter className="flex justify-end gap-3 mt-8 border-t pt-4">
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg"
                >
                  Cancel
                </Button>
              </DialogClose>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg shadow-sm transition-all"
              >
                {isSubmitting ? (
                  <>
                    <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"></div>
                    Creating...
                  </>
                ) : (
                  <>
                    <Plus size={16} className="mr-1.5" /> Create Client
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Clients;