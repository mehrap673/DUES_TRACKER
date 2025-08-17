import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Edit, Trash, Save, X, Plus, ArrowLeft, CreditCard, Mail, FileText, MessageSquare, Trash2, Zap, User, Phone, Calendar, Clock, MapPin, History, DollarSign, AlertCircle, CheckCircle } from 'lucide-react';
import axios from 'axios';
import { useConfigStore } from '../../store/configStore';
import PaymentReminderForm from './PaymentReminderForm';

const ClientDetails = () => {
  const { id } = useParams();
  const [client, setClient] = useState(null);
  const [dues, setDues] = useState([]);
  const [payments, setPayments] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [editedClient, setEditedClient] = useState({});
  const [editingPayment, setEditingPayment] = useState(null); // null means Add mode
  const today = new Date().toISOString().split('T')[0]; // Format: 'YYYY-MM-DD'
  const [newDue, setNewDue] = useState({ amount: '', dueDate: today, reason: '' });
  const [showAddDueForm, setShowAddDueForm] = useState(false);
  const [currentDue, setCurrentDue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [totalDueAmount, setTotalDueAmount] = useState(0);
  const [nextDueDate, setNextDueDate] = useState('N/A');
  const [showDueForm, setShowDueForm] = useState(false);
  const [showAddPaymentForm, setShowAddPaymentForm] = useState(false);
  const [showEditPaymentForm, setShowEditPaymentForm] = useState(false);
  const [totalAmount, setTotalAmount] = useState(0);
  const [totalPaidAmount, setTotalPaidAmount] = useState(0);
  const backendUrl = useConfigStore(state => state.backendUrl);
  const [expandedDueId, setExpandedDueId] = useState(null);
  const [activeDueForPayment, setActiveDueForPayment] = useState(null);
  const [newPayment, setNewPayment] = useState({
    amount: '',
    date: today,
    notes: '',
    status: 'Paid',
    type: 'taken'
  });

  useEffect(() => {
    const fetchClientData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Fetch client details
        const clientResponse = await axios.get(`${backendUrl}/api/clients/${id}`, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          },
        });
        const clientData = clientResponse.data;
        setClient(clientData);
        setEditedClient(clientData);

        // Fetch dues for this client
        try {
          const dueResponse = await axios.get(`${backendUrl}/api/dues/client/${id}`, {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`,
            },
          });

          console.log('dueResponse', dueResponse.data);

          if (dueResponse.data) {
            // Convert single due object to array if needed for consistency
            const duesArray = Array.isArray(dueResponse.data) ? dueResponse.data : [dueResponse.data];
            setDues(duesArray);

            // Calculate total amounts from all dues
            let totalTaken = 0;
            let totalPaid = 0;
            let totalNet = 0;

            duesArray.forEach(due => {
              totalTaken += due.totalTaken || 0;
              totalPaid += due.totalPaid || 0;
              totalNet += due.netDue || 0;
            });

            setTotalAmount(totalTaken);
            setTotalPaidAmount(totalPaid);
            setTotalDueAmount(totalNet);

            // Process upcoming dues
            const pendingDues = duesArray.filter(due =>
              due.status === 'pending' || due.status === 'partial' || due.status === 'overdue'
            );

            // Set next due date if applicable
            if (pendingDues.length > 0) {
              pendingDues.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
              setNextDueDate(new Date(pendingDues[0].dueDate).toLocaleDateString());
            }

            // Check if dues have individual payment/transaction arrays
            const allPayments = [];

            duesArray.forEach(due => {
              // Check for various possible payment history arrays in the due object
              const paymentArrays = [
                due.paymentsHistory,
                due.payments,
                due.transactions,
                due.paymentHistory,
                due.paymentRecords
              ];

              paymentArrays.forEach(paymentArray => {
                if (paymentArray && Array.isArray(paymentArray) && paymentArray.length > 0) {
                  paymentArray.forEach(payment => {
                    allPayments.push({
                      ...payment,
                      _id: payment._id || `${due._id}-${Date.now()}-${Math.random()}`,
                      dueId: due._id,
                      dueReason: due.reason,
                      notes: payment.notes || payment.description || due.paymentNotes || 'Payment',
                      date: payment.date || payment.createdAt || payment.timestamp,
                      type: payment.type || 'payment'
                    });
                  });
                }
              });
            });

            console.log('All processed payments:', allPayments);
            setPayments(allPayments);

            // If no payment arrays found, try to fetch from dedicated payments endpoint
            if (allPayments.length === 0) {
              // Create payment records from due data
              duesArray.forEach(due => {
                if (due.totalPaid > 0) {
                  allPayments.push({
                    _id: `${due._id}-payment`,
                    dueId: due._id,
                    dueReason: due.reason,
                    amount: due.totalPaid,
                    notes: due.paymentNotes || 'Payment',
                    date: due.paidDate || due.createdAt,
                    type: 'payment',
                    status: due.status
                  });
                }
              });

              console.log('Created payments from due data:', allPayments);
              setPayments(allPayments);
            }
          }
        } catch (dueError) {
          console.log('No dues found for this client:', dueError);
          setDues([]);
          setPayments([]);
          setTotalAmount(0);
          setTotalPaidAmount(0);
          setTotalDueAmount(0);
        }

        setLoading(false);
      } catch (error) {
        console.error('Error fetching client data:', error);
        setError('Failed to load client data. Please try again.');
        setLoading(false);
      }
    };

    if (id) {
      fetchClientData();
    }
  }, [id]);

  const handleAddPayment = async (e, dueId) => {
    e.preventDefault();

    try {
      // Find the due we're adding payment to
      const dueToUpdate = dues.find(due => due._id === dueId);
      if (!dueToUpdate) {
        alert('Due not found');
        return;
      }

      // Create payment record matching backend fields
      const paymentData = {
        dueId: dueId,
        userId: dueToUpdate.userId,
        clientId: dueToUpdate.clientId._id,
        amount: parseFloat(newPayment.amount),
        type: newPayment.type, // 'taken' or 'paid'
        notes: newPayment.notes || ''
      };

      // Send to API
      const response = await axios.post(
        `${backendUrl}/api/transactions`,
        paymentData,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );

      if (response.data.success) {
        // Update the dues list with updated due
        const updatedDues = dues.map(due => {
          if (due._id === dueId) {
            return {
              ...due,
              netDue: response.data.due.netDue,
              status: response.data.due.status
            };
          }
          return due;
        });

        setDues(updatedDues);

        // Recalculate total due amount correctly
        const updatedTotal = updatedDues.reduce((sum, due) => {
          if (due.status === 'pending' || due.status === 'partial' || due.status === 'overdue') {
            return sum + (due.netDue || 0);
          }
          return sum;
        }, 0);

        setTotalDueAmount(updatedTotal);

        // Add the new payment to the payments list
        setPayments([response.data.transaction, ...payments]);

        // Close the payment form and reset
        setActiveDueForPayment(null);
        setNewPayment({ amount: '', date: today, notes: '', status: 'taken' });

        alert('Payment added successfully!');
      }
    } catch (error) {
      console.error('Error adding payment:', error);
      alert('Failed to record payment. Please try again.');
    }
  };

  // Handle delete due
  const handleDeleteDue = async (dueId) => {
    if (!window.confirm('Are you sure you want to delete this due?')) {
      return;
    }

    try {
      await axios.delete(`${backendUrl}/api/dues/${dueId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });

      // Update dues list
      const updatedDues = dues.filter(due => due._id !== dueId);
      setDues(updatedDues);

      // Recalculate total
      const updatedTotal = updatedDues.reduce((sum, due) => {
        if (due.status === 'pending' || due.status === 'partial' || due.status === 'overdue') {
          return sum + (due.netDue || 0);
        }
        return sum;
      }, 0);

      setTotalDueAmount(updatedTotal);

      // Also remove related payments
      const updatedPayments = payments.filter(payment => payment.dueId !== dueId);
      setPayments(updatedPayments);

      alert('Due deleted successfully');
    } catch (error) {
      console.error('Error deleting due:', error);
      alert('Failed to delete due');
    }
  };

  const formatDate = (dateString) => {
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString(undefined, options);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'paid':
        return <span className="px-2 py-1 bg-green-100 text-green-800 rounded-full text-xs font-medium flex items-center"><CheckCircle size={12} className="mr-1" /> Paid</span>;
      case 'partial':
        return <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-medium flex items-center"><DollarSign size={12} className="mr-1" /> Partial</span>;
      case 'overdue':
        return <span className="px-2 py-1 bg-red-100 text-red-800 rounded-full text-xs font-medium flex items-center"><AlertCircle size={12} className="mr-1" /> Overdue</span>;
      default:
        return <span className="px-2 py-1 bg-yellow-100 text-yellow-800 rounded-full text-xs font-medium flex items-center"><Clock size={12} className="mr-1" /> Pending</span>;
    }
  };

  // Toggle due details
  const toggleDueDetails = (dueId) => {
    if (expandedDueId === dueId) {
      setExpandedDueId(null);
    } else {
      setExpandedDueId(dueId);
    }
  };

  // 2. Corrected handleEditPayment function
  const handleEditPayment = async (e) => {
    e.preventDefault();

    if (!editingPayment || !editingPayment._id) {
      alert('Please select a payment to edit');
      return;
    }

    try {
      // Find the due this payment belongs to
      const due = dues.find(due =>
        due.paymentsHistory && due.paymentsHistory.some(p => p._id === editingPayment._id)
      );

      if (!due) {
        alert('Could not find the due for this payment');
        return;
      }

      // Calculate the payment index in the paymentsHistory array
      const paymentIndex = due.paymentsHistory.findIndex(p => p._id === editingPayment._id);

      if (paymentIndex === -1) {
        alert('Payment not found in due record');
        return;
      }

      // Prepare data according to the backend API field names
      const paymentData = {
        paymentIndex,
        amount: parseFloat(editingPayment.amount),
        date: editingPayment.date,
        type: editingPayment.status,
        paymentNotes: editingPayment.notes
      };

      // Send request using the correct endpoint
      const response = await axios.put(
        `${backendUrl}/api/dues/${due._id}/payment/${paymentIndex}`,
        paymentData,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );

      // Update dues list with response data
      const updatedDues = dues.map(d =>
        d._id === due._id ? response.data : d
      );
      setDues(updatedDues);

      // Update payments list
      const updatedPayments = payments.map(p => {
        if (p._id === editingPayment._id) {
          return {
            ...p,
            amount: parseFloat(editingPayment.amount),
            date: editingPayment.date,
            notes: editingPayment.notes,
            type: editingPayment.status
          };
        }
        return p;
      });

      setPayments(updatedPayments);
      setEditingPayment(null);
      setShowEditPaymentForm(false);

      // Recalculate total due amount
      const updatedTotal = updatedDues.reduce((sum, due) => {
        if (due.status === 'pending' || due.status === 'partial' || due.status === 'overdue') {
          return sum + (due.netDue || 0);
        }
        return sum;
      }, 0);

      setTotalDueAmount(updatedTotal);

      alert('Payment updated successfully!');
    } catch (err) {
      console.error('Error updating payment:', err);
      alert('Failed to update payment.');
    }
  };

  // 3. Corrected handleEditSubmit function for client
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      // Update client details
      const response = await axios.put(
        `${backendUrl}/api/clients/${id}`,
        editedClient,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );

      // Make sure to use the response data
      setClient(response.data);
      setIsEditing(false);
      alert('Client updated successfully!');
    } catch (error) {
      console.error('Error updating client:', error);
      alert('Failed to update client. Please try again.');
    }
  };

  // Add this function to handle due creation
  const handleAddDue = async (e) => {
    e.preventDefault();

    try {
      const dueData = {
        clientId: id,
        amount: parseFloat(newDue.amount),
        dueDate: newDue.dueDate,
        reason: newDue.reason,
        initialPayment: parseFloat(newDue.initialPayment) || 0,
        initialTaken: parseFloat(newDue.initialTaken) || 0,
        paymentNotes: newDue.paymentNotes || ''
      };

      const response = await axios.post(
        `${backendUrl}/api/dues`,
        dueData,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );

      // Add the new due to dues array
      setDues([response.data, ...dues]);

      // Set total due amount using netDue from the response
      const updatedTotal = dues.reduce((sum, due) => {
        if (due.status === 'pending' || due.status === 'partial' || due.status === 'overdue') {
          return sum + (due.netDue || 0);
        }
        return sum;
      }, 0) + response.data.netDue;

      setTotalDueAmount(updatedTotal);

      setShowAddDueForm(false);
      setNewDue({
        amount: '',
        dueDate: today,
        reason: '',
        initialPayment: '',
        initialTaken: '',
        paymentNotes: ''
      });

      alert('Due added successfully!');
    } catch (error) {
      console.error('Error adding due:', error);
      if (error.response && error.response.status === 409) {
        alert('A due already exists for this client.');
      } else {
        alert('Failed to add due. Please try again.');
      }
    }
  };

  // 4. New function to update due date and reason
  // const handleUpdateDue = async (e) => {
  //   e.preventDefault();

  //   if (!currentDue || !currentDue._id) {
  //     alert('Please select a due to update');
  //     return;
  //   }

  //   try {
  //     const dueData = {
  //       dueDate: currentDue.dueDate,
  //       reason: currentDue.reason
  //     };

  //     // Send to the API
  //     const response = await axios.put(
  //       `${backendUrl}/api/dues/${currentDue._id}`,
  //       dueData,
  //       {
  //         headers: {
  //           Authorization: `Bearer ${localStorage.getItem('token')}`
  //         }
  //       }
  //     );

  //     // Update dues list
  //     const updatedDues = dues.map(due =>
  //       due._id === currentDue._id ? response.data : due
  //     );

  //     setDues(updatedDues);
  //     setShowDueForm(false);

  //     // Reset currentDue or clear the form
  //     setCurrentDue(null);

  //     alert('Due date updated successfully!');
  //   } catch (error) {
  //     console.error('Error updating due date:', error);
  //     alert('Failed to update due date. Please try again.');
  //   }
  // };

  const handleDeleteClient = async () => {
    if (window.confirm('Are you sure you want to delete this client?')) {
      try {
        await axios.delete(`${backendUrl}/api/clients/${id}`, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        });
        window.location.href = '/clients/all';
      } catch (error) {
        console.error('Error deleting client:', error);
        alert('Failed to delete client. Please try again.');
      }
    }
  };


  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="animate-pulse flex flex-col items-center">
          <div className="h-12 w-12 bg-blue-200 rounded-full mb-4"></div>
          <div className="h-4 w-48 bg-blue-200 rounded mb-3"></div>
          <div className="h-3 w-36 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="bg-white p-8 rounded-lg shadow-md max-w-md">
          <h3 className="text-xl font-bold text-red-600 mb-4">Error</h3>
          <p className="text-gray-700">{error}</p>
          <Link to="/clients/all" className="mt-6 inline-block px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
            Back to Clients
          </Link>
        </div>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="bg-white p-8 rounded-lg shadow-md max-w-md">
          <h3 className="text-xl font-bold text-gray-800 mb-4">Client Not Found</h3>
          <p className="text-gray-700">The client you're looking for doesn't exist or you don't have access to it.</p>
          <Link to="/clients/all" className="mt-6 inline-block px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
            Back to Clients
          </Link>
        </div>
      </div>
    );
  }

  // Find pending and upcoming dues
  const pendingDues = Array.isArray(dues) ?
    dues.filter(due => due.status === 'pending' || due.status === 'partial' || due.status === 'overdue') :
    (dues && (dues.status === 'pending' || dues.status === 'partial' || dues.status === 'overdue') ? [dues] : []);

  const upcomingDue = pendingDues.length > 0 ?
    pendingDues.reduce((closest, due) => {
      if (!closest) return due;
      return new Date(due.dueDate) < new Date(closest.dueDate) ? due : closest;
    }, null) : null;

  return (
    <div className="bg-gradient-to-br from-gray-50 to-gray-100 max-h-screen overflow-y-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header with background */}
        <div className="bg-white rounded-2xl shadow-lg mb-8 overflow-hidden">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-700 px-6 py-6 flex justify-between items-center">
            <div className="flex items-center">
              <Link to="/clients/" className="text-white hover:text-blue-100 flex items-center transition-all">
                <ArrowLeft size={20} className="mr-2 text-white" />
                <span className="font-medium text-white">Back</span>
              </Link>
              <h3 className="ml-8 text-2xl font-bold text-white">{client.name}</h3>
              <div className={`ml-4 px-3 py-1 inline-flex text-sm leading-5 font-medium rounded-full ${client.status === 'active' ? 'bg-green-400 text-green-900' : 'bg-gray-300 text-gray-800'
                }`}>
                {client.status}
              </div>
            </div>

            <div className="flex gap-3">
              {!isEditing ? (
                <>
                  <button
                    onClick={() => setIsEditing(true)}
                    className="px-4 py-2 bg-white text-blue-700 rounded-lg hover:bg-blue-50 flex items-center shadow-sm transition-all"
                  >
                    <Edit size={16} className="mr-2" /> Edit
                  </button>
                  <button
                    onClick={handleDeleteClient}
                    className="px-4 py-2 border border-white text-white rounded-lg hover:bg-red-500 flex items-center transition-all"
                  >
                    <Trash2 size={16} className="mr-2" /> Delete
                  </button>
                </>
              ) : (
                <>

                  <button
                    onClick={() => {
                      setIsEditing(false);
                      setEditedClient(client);
                    }}
                    className="px-4 py-2 border border-white text-white rounded-lg hover:bg-opacity-20 hover:bg-white flex items-center transition-all"
                  >
                    <X size={16} className="mr-2" /> Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Section - Client Summary */}
          <div className="lg:col-span-1 space-y-6">
            {/* Client Avatar & Quick Stats */}
            <div className="bg-white shadow-md rounded-2xl p-6 border border-gray-100">
              <div className="flex flex-col items-center text-center mb-4">
                <div className="w-24 h-24 bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full flex items-center justify-center text-white text-3xl font-bold mb-4">
                  {client.name.charAt(0)}
                </div>
                <h2 className="text-xl font-bold text-gray-800">{client.name}</h2>
                <p className="text-gray-500">{client.email}</p>
                <p className="text-gray-500">{client.phone}</p>
              </div>

              {/* Payment Status Card with more visual elements */}
              {/* Payment Status Card with comprehensive payment information */}
              <div className="my-6 py-4 border-y border-gray-100">
                <h3 className="font-semibold text-gray-800 mb-4">Payment Summary</h3>

                {/* Total Amount */}
                <div className="flex items-center justify-between mb-3">
                  <span className="text-gray-600">Total Amount:</span>
                  <span className="font-bold text-gray-800">${totalAmount.toLocaleString()}</span>
                </div>

                {/* Paid Amount */}
                <div className="flex items-center justify-between mb-3">
                  <span className="text-gray-600">Paid Amount:</span>
                  <span className="font-bold text-green-600">${totalPaidAmount.toLocaleString()}</span>
                </div>

                {/* Remaining Amount (Net Due) */}
                <div className="flex items-center justify-between mb-3">
                  <span className="text-gray-600">Remaining Balance:</span>
                  <span className={`font-bold ${totalDueAmount > 0 ? 'text-red-600' : 'text-green-600'}`}>
                    ${totalDueAmount.toLocaleString()}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="mt-4">
                  <div className="h-3 w-full bg-gray-200 rounded-full mb-2">
                    <div
                      className={`h-3 rounded-full ${totalAmount === 0 ? 'bg-green-500' :
                        totalDueAmount / totalAmount > 0.5 ? 'bg-red-500' :
                          totalDueAmount / totalAmount > 0.25 ? 'bg-yellow-500' : 'bg-green-500'
                        }`}
                      style={{ width: `${totalAmount === 0 ? 100 : (totalPaidAmount / totalAmount) * 100}%` }}
                    ></div>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>0%</span>
                    <span>50%</span>
                    <span>100%</span>
                  </div>
                </div>

                {/* Next Payment Due */}
                <div className="flex justify-between text-sm mt-4">
                  <span className="text-gray-600">Next payment due:</span>
                  <span className="font-medium text-gray-800">{nextDueDate || 'No upcoming payments'}</span>
                </div>
              </div>

            </div>

            {/* Payment Reminder Button */}
            <PaymentReminderForm client={client} dues={dues}/>



            <div className="space-y-4">
              {/* Three buttons to trigger different forms */}
              <div className="flex flex-col gap-4 flex-wrap p-5 bg-white shadow-md rounded-2xl border border-gray-100">
                {/* <button
                  onClick={() => {
                    setShowDueForm(true);

                    setShowEditPaymentForm(false);
                    setShowAddDueForm(false);
                  }}
                  className="flex items-center py-2.5 px-4 bg-gradient-to-r from-red-500 to-red-600 rounded-lg shadow-sm text-sm font-medium text-white hover:from-red-600 hover:to-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-all"
                >
                  <CreditCard size={18} className="mr-2" /> Update Due
                </button> */}

                <button
                  onClick={() => {
                    setShowAddDueForm(true);
                    setShowDueForm(false);
                    setShowAddPaymentForm(false);
                    setShowEditPaymentForm(false);
                  }}
                  className="flex items-center py-2.5 px-4 bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg shadow-sm text-sm font-medium text-white hover:from-purple-600 hover:to-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transition-all"
                >
                  <Plus size={18} className="mr-2" /> Add Due
                </button>
                {/* <button
                  onClick={() => {
                    setShowDueForm(false);
                    setShowAddPaymentForm(true);
                    setShowEditPaymentForm(false);
                    setShowAddDueForm(false);
                    setEditingPayment(null);
                    setNewPayment({ amount: '', date: today, notes: '' });
                  }}
                  className="flex items-center py-2.5 px-4 bg-yellow-500 rounded-lg shadow-sm text-sm font-medium text-white hover:bg-yellow-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-yellow-500 transition-all"
                >
                  <CreditCard size={18} className="mr-2" /> Add Payment
                </button> */}

                <button
                  onClick={() => {
                    setShowDueForm(false);
                    setShowAddPaymentForm(false);
                    setShowEditPaymentForm(true);
                    setShowAddDueForm(false);
                  }}
                  className="flex items-center py-2.5 px-4 bg-blue-500 rounded-lg shadow-sm text-sm font-medium text-white hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all"
                >
                  <Edit size={18} className="mr-2" /> Edit Payment
                </button>
              </div>

            </div>
          </div>

          {/* Center and Right Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Client Information Card */}
            <div className="bg-white shadow-md rounded-2xl overflow-hidden border border-gray-100">
              <div className="px-6 py-4 bg-gradient-to-r from-gray-50 to-blue-50 border-b border-gray-100">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                  <User size={18} className="mr-2 text-blue-600" /> Client Information
                </h2>
              </div>

              <div className="p-6">
                {isEditing ? (
                  <form id="edit-client-form" onSubmit={handleEditSubmit}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
                        <input
                          type="text"
                          value={editedClient.name || ''}
                          onChange={(e) => setEditedClient({ ...editedClient, name: e.target.value })}
                          className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                        <input
                          type="email"
                          value={editedClient.email || ''}
                          onChange={(e) => setEditedClient({ ...editedClient, email: e.target.value })}
                          className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                        <input
                          type="text"
                          value={editedClient.contact || ''}
                          onChange={(e) => setEditedClient({ ...editedClient, contact: e.target.value })}
                          className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                        <select
                          value={editedClient.status || ''}
                          onChange={(e) => setEditedClient({ ...editedClient, status: e.target.value })}
                          className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
                        <input
                          type="text"
                          value={editedClient.address || ''}
                          onChange={(e) => setEditedClient({ ...editedClient, address: e.target.value })}
                          className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                        <textarea
                          value={editedClient.notes || ''}
                          onChange={(e) => setEditedClient({ ...editedClient, notes: e.target.value })}
                          className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                          rows="3"
                        ></textarea>
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                      <button
                        type="submit"
                        className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-10">
                    <div className="flex items-start">
                      <div className="flex-shrink-0 w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center text-blue-600 mr-3">
                        <Mail size={16} />
                      </div>
                      <div>
                        <p className="text-sm text-gray-500">Email</p>
                        <p className="font-medium text-gray-800">{client.email}</p>
                      </div>
                    </div>

                    <div className="flex items-start">
                      <div className="flex-shrink-0 w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center text-green-600 mr-3">
                        <Phone size={16} />
                      </div>
                      <div>
                        <p className="text-sm text-gray-500">Contact No</p>
                        <p className="font-medium text-gray-800">{client.contact}</p>
                      </div>
                    </div>

                    <div className="flex items-start">
                      <div className="flex-shrink-0 w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center text-purple-600 mr-3">
                        <Calendar size={16} />
                      </div>
                      <div>
                        <p className="text-sm text-gray-500">Join Date</p>
                        <p className="font-medium text-gray-800">
                          {new Date(client.createdAt).toLocaleDateString("en-US", {
                            year: "numeric",
                            month: "long",
                            day: "numeric"
                          })}
                        </p>
                      </div>
                    </div>


                    <div className="flex items-start">
                      <div className="flex-shrink-0 w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center text-indigo-600 mr-3">
                        <MapPin size={16} />
                      </div>
                      <div>
                        <p className="text-sm text-gray-500">Address</p>
                        <p className="font-medium text-gray-800">{client.address}</p>
                      </div>
                    </div>

                    <div className="md:col-span-2 flex items-start">
                      <div className="flex-shrink-0 w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center text-red-600 mr-3">
                        <FileText size={16} />
                      </div>
                      <div>
                        <p className="text-sm text-gray-500">Notes</p>
                        <p className="font-medium text-gray-800">{client.notes}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Update Due Form - Hidden by default */}

            {showAddDueForm && (
              <div className="bg-white shadow-md rounded-2xl overflow-hidden border border-gray-100">
                <div className="px-6 py-4 bg-gradient-to-r from-gray-50 to-purple-50 border-b border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                    <Plus size={18} className="mr-2 text-purple-600" /> Add New Due
                  </h2>
                </div>

                <div className="p-6">
                  <form className="grid grid-cols-2 gap-6" onSubmit={handleAddDue}>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Amount ($)</label>
                      <input
                        type="number"
                        value={newDue.amount}
                        onChange={(e) => setNewDue({ ...newDue, amount: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-purple-500 focus:ring-purple-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Due Date</label>
                      <input
                        type="date"
                        value={newDue.dueDate}
                        onChange={(e) => setNewDue({ ...newDue, dueDate: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-purple-500 focus:ring-purple-500"
                        required
                      />
                    </div>

                    <div className='col-span-2'>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
                      <textarea
                        rows="2"
                        type="text"
                        value={newDue.reason}
                        onChange={(e) => setNewDue({ ...newDue, reason: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-purple-500 focus:ring-purple-500"
                        placeholder="e.g. Invoice #123, Product purchase"
                      ></textarea>
                    </div>


                    <div className="flex gap-2 col-span-2">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 px-4 bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg shadow-sm text-sm font-medium text-white hover:from-purple-600 hover:to-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transition-all"
                      >
                        Add Due
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddDueForm(false);
                          setNewDue({ amount: '', dueDate: today, reason: '', initialPayment: '', initialTaken: '', status: 'pending' });
                        }}
                        className="py-2.5 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* {showDueForm && (
              <div className="bg-white shadow-md rounded-2xl overflow-hidden border border-gray-100">
                <div className="px-6 py-4 bg-gradient-to-r from-gray-50 to-green-50 border-b border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                    <CreditCard size={18} className="mr-2 text-red-600" /> Update Due Date
                  </h2>
                </div>

                <div className="p-6">
                  <form className="grid grid-cols-2 gap-6" onSubmit={handleUpdateDue}>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Due Date</label>
                      <input
                        type="date"
                        value={currentDue?.dueDate ? new Date(currentDue.dueDate).toISOString().split('T')[0] : ""}
                        onChange={(e) => setCurrentDue({ ...currentDue, dueDate: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
                      <input
                        type="text"
                        value={currentDue?.reason || ""}
                        onChange={(e) => setCurrentDue({ ...currentDue, reason: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        placeholder="e.g. Invoice #123, Product purchase"
                      />
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 px-4 bg-gradient-to-r from-red-500 to-red-600 rounded-lg shadow-sm text-sm font-medium text-white hover:from-red-600 hover:to-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-all"
                      >
                        Update Due
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDueForm(false);
                          setCurrentDue(null);
                        }}
                        className="py-2.5 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )} */}

            {/* Add Payment Form - Hidden by default */}
            {/* Dues List */}
            <div className="bg-white shadow rounded-2xl overflow-hidden">
              <div className="px-6 py-4 bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-800">All Dues</h2>
              </div>

              {dues.length === 0 ? (
                <div className="p-6 text-center text-gray-500">
                  No dues found. Create a due to get started.
                </div>
              ) : (
                <ul className="divide-y divide-gray-200">
                  {dues.map((due) => (
                    <li key={due._id} className="group transition-all">
                      <div className="px-6 py-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-start space-x-3">
                            <div className="flex-shrink-0">
                              <div className="h-10 w-10 bg-gray-100 rounded-full flex items-center justify-center">
                                <span className="text-sm font-medium text-gray-600">
                                  {due.clientId?.name?.charAt(0) || "C"}
                                </span>
                              </div>
                            </div>
                            <div>
                              <h3 className="text-sm font-medium text-gray-900">
                                {due.clientId?.name || "Unknown Client"}
                              </h3>
                              <div className="mt-1 flex items-center">
                                <p className="text-xs text-gray-500">Due date: {formatDate(due.dueDate)}</p>
                                <span className="mx-2 text-gray-300">•</span>
                                <p className="text-xs text-gray-500">Amount: ${due.netDue?.toFixed(2)}</p>
                              </div>
                              <div className="mt-1">
                                {getStatusBadge(due.status)}
                              </div>
                            </div>
                          </div>

                          <div className="flex space-x-2">
                            {due.status !== 'paid' && (
                              <button
                                onClick={() => setActiveDueForPayment(activeDueForPayment === due._id ? null : due._id)}
                                className="py-1.5 px-3 text-xs bg-yellow-500 hover:bg-yellow-600 text-white rounded-lg flex items-center"
                              >
                                <Plus size={14} className="mr-1" /> Add Payment
                              </button>
                            )}
                            <button
                              onClick={() => toggleDueDetails(due._id)}
                              className="py-1.5 px-3 text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg"
                            >
                              {expandedDueId === due._id ? 'Hide Details' : 'View Details'}
                            </button>
                            <button
                              onClick={() => handleDeleteDue(due._id)}
                              className="py-1.5 px-2 text-xs bg-red-50 hover:bg-red-100 text-red-600 rounded-lg flex items-center"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Show due details when expanded */}
                        {expandedDueId === due._id && (
                          <div className="mt-3 bg-gray-50 p-3 rounded-lg text-sm">
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <p className="text-gray-600 font-medium">Reason:</p>
                                <p className="text-gray-800">{due.reason || "No reason provided"}</p>
                              </div>
                              <div>
                                <p className="text-gray-600 font-medium">Payment Notes:</p>
                                <p className="text-gray-800">{due.paymentNotes || "No notes"}</p>
                              </div>
                              <div>
                                <p className="text-gray-600 font-medium">Total Taken:</p>
                                <p className="text-gray-800">${due.totalTaken?.toFixed(2) || "0.00"}</p>
                              </div>
                              <div>
                                <p className="text-gray-600 font-medium">Total Paid:</p>
                                <p className="text-gray-800">${due.totalPaid?.toFixed(2) || "0.00"}</p>
                              </div>
                              <div>
                                <p className="text-gray-600 font-medium">Created:</p>
                                <p className="text-gray-800">{formatDate(due.createdAt)}</p>
                              </div>
                              {due.paidDate && (
                                <div>
                                  <p className="text-gray-600 font-medium">Paid Date:</p>
                                  <p className="text-gray-800">{formatDate(due.paidDate)}</p>
                                </div>
                              )}
                            </div>

                            {/* Payment History for this due */}
                            <div className="mt-3">
                              <p className="text-gray-600 font-medium mb-2">Payment History:</p>
                              {payments.filter(payment => payment.dueId === due._id).length > 0 ? (
                                <div className="max-h-40 overflow-y-auto divide-y divide-gray-100 bg-white rounded-lg border border-gray-100">
                                  {payments
                                    .filter(payment => payment.dueId === due._id)
                                    .map((payment) => (
                                      <div key={payment._id} className="p-2 flex justify-between items-center">
                                        <div>
                                          <p className="text-xs font-medium text-gray-800">
                                            ${payment.amount.toFixed(2)} - {payment.type === 'taken' ? 'Taken' : 'Paid'}
                                          </p>
                                          <p className="text-xs text-gray-500">{formatDate(payment.date)}</p>
                                        </div>
                                        {payment.notes && (
                                          <span className="text-xs italic text-gray-500">{payment.notes}</span>
                                        )}
                                      </div>
                                    ))}
                                </div>
                              ) : (
                                <p className="text-sm text-gray-500">No payment history</p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Add Payment Form */}
                        {activeDueForPayment === due._id && (
                          <div className="mt-4 bg-white rounded-lg border border-gray-200 shadow-sm p-4">
                            <h4 className="text-sm font-medium text-gray-800 flex items-center mb-3">
                              <CreditCard size={16} className="mr-2 text-yellow-600" /> Add Payment for {due.clientId?.name}
                            </h4>

                            <form onSubmit={(e) => handleAddPayment(e, due._id)} className="grid grid-cols-2 gap-4">
                              {/* Amount */}
                              <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Amount ($)</label>
                                <input
                                  type="number"
                                  value={newPayment.amount || ""}
                                  onChange={(e) => setNewPayment({ ...newPayment, amount: e.target.value })}
                                  className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-yellow-500 focus:ring-yellow-500 text-sm"
                                  required
                                />
                              </div>


                              {/* Date */}
                              <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Date</label>
                                <input
                                  type="date"
                                  value={newPayment.date || today}
                                  onChange={(e) => setNewPayment({ ...newPayment, date: e.target.value })}
                                  className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-yellow-500 focus:ring-yellow-500 text-sm"
                                  required
                                />
                              </div>

                              {/* Notes */}
                              <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Notes</label>
                                <input
                                  type="text"
                                  value={newPayment.notes || ""}
                                  onChange={(e) => setNewPayment({ ...newPayment, notes: e.target.value })}
                                  className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-yellow-500 focus:ring-yellow-500 text-sm"
                                  placeholder="Optional"
                                />
                              </div>

                              {/* Buttons */}
                              <div className="col-span-2 flex gap-2 mt-2">
                                <button
                                  type="submit"
                                  className="flex-1 py-2 px-3 bg-yellow-500 rounded-lg shadow-sm text-xs font-medium text-white hover:bg-yellow-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-yellow-500 transition-all"
                                >
                                  Add Payment
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveDueForPayment(null);
                                    setNewPayment({ amount: '', date: today, notes: '', status: 'taken' });
                                  }}
                                  className="py-2 px-3 border border-gray-300 rounded-lg shadow-sm text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-all"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Edit Payment Form - Hidden by default */}
            {showEditPaymentForm && (
              <div className="bg-white shadow-md rounded-2xl overflow-hidden border border-gray-100">
                <div className="px-6 py-4 bg-gradient-to-r from-gray-50 to-blue-50 border-b border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                    <Edit size={18} className="mr-2 text-blue-600" /> Edit Payment
                  </h2>
                </div>

                <div className="p-6">
                  <form onSubmit={handleEditPayment} className="space-y-5 grid grid-cols-2 gap-6">
                    {/* Payment Selector */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Select Payment</label>
                      <select
                        value={editingPayment?._id || ""}
                        onChange={(e) => {
                          const selectedPayment = payments.find(payment => payment._id === e.target.value);
                          if (selectedPayment) {
                            // Find the due this payment belongs to
                            const relatedDue = dues.find(due =>
                              due.partialPayments && due.partialPayments.some(p => p._id === selectedPayment._id)
                            );

                            setEditingPayment({
                              ...selectedPayment,
                              date: new Date(selectedPayment.date).toISOString().split('T')[0],
                              dueId: relatedDue?._id || selectedPayment.dueId // Ensure we have the dueId
                            });
                          }
                        }}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        required
                      >
                        <option value="">Select a payment</option>
                        {payments.map((payment) => (
                          <option key={payment._id} value={payment._id}>
                            ${payment.amount} - {new Date(payment.date).toLocaleDateString()} - {payment.reason || "No reason"}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Amount */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Amount ($)</label>
                      <input
                        type="number"
                        value={editingPayment?.amount || ""}
                        onChange={(e) => setEditingPayment({ ...editingPayment, amount: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        required
                      />
                    </div>

                    {/* Date */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                      <input
                        type="date"
                        value={editingPayment?.date ? new Date(editingPayment.date).toISOString().split('T')[0] : ""}
                        onChange={(e) => setEditingPayment({ ...editingPayment, date: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        required
                      />
                    </div>

                    {/* Status selection - renamed to Type to match backend */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Payment Type</label>
                      <select
                        value={editingPayment?.status || "taken"}
                        onChange={(e) => setEditingPayment({ ...editingPayment, status: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                      >
                        <option value="taken">Taken</option>
                        <option value="paid">Paid</option>
                      </select>
                    </div>

                    {/* Notes */}
                    <div className='md:col-span-2'>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                      <textarea
                        value={editingPayment?.notes || ""}
                        onChange={(e) => setEditingPayment({ ...editingPayment, notes: e.target.value })}
                        className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                        rows="2"
                      ></textarea>
                    </div>

                    {/* Buttons */}
                    <div className="flex gap-2 pt-2">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 px-4 bg-blue-500 rounded-lg shadow-sm text-sm font-medium text-white hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all"
                      >
                        Update Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPayment(null);
                          setShowEditPaymentForm(false);
                        }}
                        className="py-2.5 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* Transaction History Card */}
            <div className="bg-white shadow-md rounded-2xl overflow-hidden border border-gray-100">
              <div className="px-6 py-4 bg-gradient-to-r from-gray-50 to-indigo-50 border-b border-gray-100">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center">
                  <History size={18} className="mr-2 text-indigo-600" /> Payment History
                </h2>
              </div>

              <div className="p-6">
                {(!payments || payments.length === 0) ? (
                  <div className="flex flex-col items-center justify-center py-8 text-gray-500">
                    <DollarSign size={48} className="text-gray-300 mb-4" />
                    <p className="text-center">No transaction history available.</p>
                    <p className="text-sm text-center text-gray-400 mt-1">Individual transactions will appear here when recorded.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead>
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Date</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Amount</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Description</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Type</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {payments
                          .sort((a, b) => new Date(b.date || b.createdAt || b.timestamp) - new Date(a.date || a.createdAt || a.timestamp))
                          .map((payment, index) => (
                            <tr key={`payment-${payment._id || payment.id || index}`} className="hover:bg-gray-50 transition-colors">
                              <td className="px-6 py-4 whitespace-nowrap text-gray-700">
                                {new Date(payment.date || payment.createdAt || payment.timestamp || Date.now()).toLocaleDateString('en-US', {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric'
                                })}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap font-medium text-gray-900">
                                ${Math.abs(payment.amount || 0).toLocaleString()}
                              </td>
                              <td className="px-6 py-4 text-gray-700">
                                {payment.notes || payment.description || payment.reason || payment.paymentNotes || "Payment transaction"}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <span className={`px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${payment.type === 'taken' || payment.type === 'debit' ? 'bg-red-100 text-red-800' :
                                  payment.type === 'paid' || payment.type === 'credit' || payment.type === 'payment' ? 'bg-green-100 text-green-800' :
                                    'bg-blue-100 text-blue-800'
                                  }`}>
                                  {payment.type === 'taken' || payment.type === 'debit' ? 'Taken' :
                                    payment.type === 'paid' || payment.type === 'credit' || payment.type === 'payment' ? 'Paid' :
                                      payment.type || 'Payment'}
                                </span>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div >
  );
};

export default ClientDetails;