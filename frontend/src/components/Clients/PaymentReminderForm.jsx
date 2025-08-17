import React, { useState, useEffect } from 'react';
import { Mail, Clock, Send, User, Users, X, CheckCircle, AlertCircle, Calendar, MessageSquare, Eye, Trash2, Play, ChevronDown, DollarSign } from 'lucide-react';
import { useConfigStore } from '../../store/configStore';

const PaymentReminderForm = ({ dueId, dues, client, onSuccess, onCancel, showExistingReminders = false }) => {
  console.log('dueId:', dueId);
  console.log('dues:', dues);
  
  const [showForm, setShowForm] = useState(false);
  const [reminderType, setReminderType] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [existingReminders, setExistingReminders] = useState([]);
  const [loadingReminders, setLoadingReminders] = useState(false);
  const [selectedDueId, setSelectedDueId] = useState(dueId || '');
  const [showDueSelection, setShowDueSelection] = useState(!dueId && dues?.length > 1);
  const backendUrl = useConfigStore(state => state.backendUrl);
  
  const [formData, setFormData] = useState({
    recipientType: 'client',
    method: 'email',
    reminderDate: '',
    message: '',
    email: '',
    phone: ''
  });

  // Set default reminder date to current time + 1 hour for scheduled reminders
  useEffect(() => {
    if (reminderType === 'scheduled') {
      const defaultDate = new Date();
      defaultDate.setHours(defaultDate.getHours() + 1);
      setFormData(prev => ({
        ...prev,
        reminderDate: defaultDate.toISOString().slice(0, 16)
      }));
    }
  }, [reminderType]);

  // Set default email if client info is available
  useEffect(() => {
    if (client?.email && formData.recipientType === 'client') {
      setFormData(prev => ({
        ...prev,
        email: client.email,
        phone: client.contact || ''
      }));
    }
  }, [client, formData.recipientType]);

  // Load existing reminders when component mounts or selectedDueId changes
  useEffect(() => {
    if (showExistingReminders || selectedDueId) {
      loadExistingReminders();
    }
  }, [showExistingReminders, selectedDueId]);

  // Set initial selectedDueId if only one due is provided
  useEffect(() => {
    if (!selectedDueId && dues?.length === 1) {
      setSelectedDueId(dues[0]._id);
    }
  }, [dues, selectedDueId]);

  const loadExistingReminders = async () => {
    setLoadingReminders(true);
    try {
      const response = await fetch(`${backendUrl}/api/reminders`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (response.ok) {
        const reminders = await response.json();
        // Filter reminders for the selected due or all dues if showing existing reminders
        let filteredReminders = reminders;
        
        if (selectedDueId) {
          filteredReminders = reminders.filter(reminder => 
            reminder.dueId === selectedDueId || reminder.dueId?._id === selectedDueId
          );
        } else if (dues?.length > 0) {
          const dueIds = dues.map(due => due._id);
          filteredReminders = reminders.filter(reminder => 
            dueIds.includes(reminder.dueId) || dueIds.includes(reminder.dueId?._id)
          );
        }
        
        setExistingReminders(filteredReminders);
      }
    } catch (err) {
      console.error('Failed to load reminders:', err);
    } finally {
      setLoadingReminders(false);
    }
  };

  const getSelectedDue = () => {
    if (!selectedDueId || !dues) return null;
    return dues.find(due => due._id === selectedDueId);
  };

  const getClientFromDue = (due) => {
    if (client) return client;
    return due?.clientId || null;
  };

  const handleTypeSelection = (type) => {
    setReminderType(type);
    setShowForm(true);
    setError('');
    setSuccess(false);
  };

  const generateDefaultMessage = () => {
    const selectedDue = getSelectedDue();
    const currentClient = getClientFromDue(selectedDue) || client;
    const clientName = currentClient?.name || 'Client';
    const amount = selectedDue?.netDue || selectedDue?.amount || currentClient?.amount || currentClient?.netDue || 'the outstanding amount';
    
    if (formData.recipientType === 'client') {
      return `Dear ${clientName},\n\nThis is a friendly reminder that your payment of ₹${amount} is due. Please process the payment at your earliest convenience.\n\nThank you for your business.\n\nBest regards`;
    } else {
      return `Reminder: Follow up with ${clientName} regarding payment of ₹${amount} that is due.`;
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleDueSelection = (dueId) => {
    setSelectedDueId(dueId);
    const selectedDue = dues.find(due => due._id === dueId);
    const currentClient = getClientFromDue(selectedDue);
    
    // Update email and phone if client info is available
    if (currentClient?.email && formData.recipientType === 'client') {
      setFormData(prev => ({
        ...prev,
        email: currentClient.email,
        phone: currentClient.contact || ''
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!selectedDueId) {
      setError('Please select a due to send reminder for');
      return;
    }
    
    setLoading(true);
    setError('');

    try {
      const payload = {
        dueId: selectedDueId,
        recipientType: formData.recipientType,
        method: formData.method,
        message: formData.message || generateDefaultMessage(),
        isInstant: reminderType === 'instant'
      };

      // Add reminder date for scheduled reminders
      if (reminderType === 'scheduled') {
        payload.reminderDate = new Date(formData.reminderDate).toISOString();
      }

      // Add contact info if provided
      if (formData.email) payload.email = formData.email;
      if (formData.phone) payload.phone = formData.phone;

      const response = await fetch(`${backendUrl}/api/reminders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess(true);
        // Reload existing reminders
        loadExistingReminders();
        setTimeout(() => {
          onSuccess?.(data);
          handleClose();
        }, 2000);
      } else {
        setError(data.message || 'Failed to create reminder');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendNow = async (reminderId) => {
    try {
      const response = await fetch(`${backendUrl}/api/reminders/${reminderId}/send-now`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess(true);
        loadExistingReminders(); // Reload to show updated status
        setTimeout(() => setSuccess(false), 3000);
      } else {
        setError(data.message || 'Failed to send reminder');
        setTimeout(() => setError(''), 3000);
      }
    } catch (err) {
      setError('Network error. Please try again.');
      setTimeout(() => setError(''), 3000);
    }
  };

  const handleMarkAsSent = async (reminderId) => {
    try {
      const response = await fetch(`${backendUrl}/api/reminders/${reminderId}/mark-sent`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (response.ok) {
        loadExistingReminders(); // Reload to show updated status
      } else {
        const data = await response.json();
        setError(data.message || 'Failed to mark as sent');
        setTimeout(() => setError(''), 3000);
      }
    } catch (err) {
      setError('Network error. Please try again.');
      setTimeout(() => setError(''), 3000);
    }
  };

  const handleDeleteReminder = async (reminderId) => {
    if (!confirm('Are you sure you want to delete this reminder?')) return;

    try {
      const response = await fetch(`${backendUrl}/api/reminders/${reminderId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (response.ok) {
        loadExistingReminders(); // Reload to show updated list
      } else {
        const data = await response.json();
        setError(data.message || 'Failed to delete reminder');
        setTimeout(() => setError(''), 3000);
      }
    } catch (err) {
      setError('Network error. Please try again.');
      setTimeout(() => setError(''), 3000);
    }
  };

  const handleClose = () => {
    setShowForm(false);
    setReminderType('');
    setFormData({
      recipientType: 'client',
      method: 'email',
      reminderDate: '',
      message: '',
      email: '',
      phone: ''
    });
    setError('');
    setSuccess(false);
    onCancel?.();
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleString();
  };

  const getStatusColor = (reminder) => {
    if (reminder.sent) return 'text-green-600 bg-green-50';
    if (reminder.error) return 'text-red-600 bg-red-50';
    if (new Date(reminder.reminderDate) <= new Date()) return 'text-orange-600 bg-orange-50';
    return 'text-blue-600 bg-blue-50';
  };

  const getStatusText = (reminder) => {
    if (reminder.sent) return 'Sent';
    if (reminder.error) return 'Failed';
    if (new Date(reminder.reminderDate) <= new Date()) return 'Pending';
    return 'Scheduled';
  };

  const getDueDisplayInfo = (due) => {
    const currentClient = getClientFromDue(due);
    return {
      clientName: currentClient?.name || 'Unknown Client',
      amount: due.netDue || due.amount || 0,
      dueDate: due.dueDate ? new Date(due.dueDate).toLocaleDateString() : 'No due date',
      status: due.status || 'pending'
    };
  };

  // Show existing reminders if requested
  if (showExistingReminders && !showForm) {
    return (
      <div className="bg-white shadow-md rounded-2xl p-6 border border-gray-100">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold text-gray-800">Payment Reminders</h3>
          <button
            onClick={() => setShowForm(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center"
          >
            <Mail size={16} className="mr-2" />
            New Reminder
          </button>
        </div>

        {/* Due Selection for existing reminders */}
        {dues && dues.length > 1 && (
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">Filter by Due</label>
            <select
              value={selectedDueId}
              onChange={(e) => setSelectedDueId(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All Dues</option>
              {dues.map((due) => {
                const dueInfo = getDueDisplayInfo(due);
                return (
                  <option key={due._id} value={due._id}>
                    {dueInfo.clientName} - ₹{dueInfo.amount} (Due: {dueInfo.dueDate})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {loadingReminders ? (
          <div className="text-center py-8">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-gray-600 mt-2">Loading reminders...</p>
          </div>
        ) : existingReminders.length === 0 ? (
          <div className="text-center py-8">
            <Mail size={48} className="mx-auto text-gray-300 mb-4" />
            <p className="text-gray-600">No reminders found</p>
          </div>
        ) : (
          <div className="space-y-4">
            {existingReminders.map((reminder) => {
              const reminderDue = dues?.find(due => due._id === reminder.dueId || due._id === reminder.dueId?._id);
              const dueInfo = reminderDue ? getDueDisplayInfo(reminderDue) : null;
              
              return (
                <div key={reminder._id} className="border border-gray-200 rounded-xl p-4">
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(reminder)}`}>
                          {getStatusText(reminder)}
                        </span>
                        <span className="text-sm text-gray-500">
                          {reminder.method} to {reminder.recipientType}
                        </span>
                      </div>
                      {dueInfo && (
                        <div className="text-sm text-gray-600 mb-2">
                          <span className="font-medium">{dueInfo.clientName}</span> - ₹{dueInfo.amount}
                        </div>
                      )}
                      <p className="text-sm text-gray-600">
                        Scheduled: {formatDate(reminder.reminderDate)}
                      </p>
                      {reminder.sent && reminder.sentDate && (
                        <p className="text-sm text-green-600">
                          Sent: {formatDate(reminder.sentDate)}
                        </p>
                      )}
                      {reminder.error && (
                        <p className="text-sm text-red-600">
                          Error: {reminder.error}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {!reminder.sent && !reminder.error && (
                        <>
                          <button
                            onClick={() => handleSendNow(reminder._id)}
                            className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                            title="Send Now"
                          >
                            <Play size={16} />
                          </button>
                          <button
                            onClick={() => handleMarkAsSent(reminder._id)}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Mark as Sent"
                          >
                            <CheckCircle size={16} />
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => handleDeleteReminder(reminder._id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  {reminder.message && (
                    <div className="mt-2 p-2 bg-gray-50 rounded-lg">
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">{reminder.message}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!showForm) {
    return (
      <div className="bg-white shadow-md rounded-2xl p-6 border border-gray-100">
        <div className="space-y-3">
          <button 
            onClick={() => setShowForm(true)}
            className="w-full py-3 px-4 bg-blue-50 text-blue-700 rounded-xl hover:bg-blue-100 focus:ring-2 focus:ring-blue-200 focus:outline-none transition-colors flex items-center justify-center"
          >
            <Mail size={18} className="mr-3" /> Send Payment Reminder
          </button>
        </div>
      </div>
    );
  }

  if (showForm && !reminderType) {
    return (
      <div className="bg-white shadow-lg rounded-2xl p-6 border border-gray-100">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-lg font-semibold text-gray-800">Choose Reminder Type</h3>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Due Selection */}
        {showDueSelection && dues && dues.length > 0 && (
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-3">Select Due to Send Reminder For</label>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {dues.map((due) => {
                const dueInfo = getDueDisplayInfo(due);
                return (
                  <button
                    key={due._id}
                    onClick={() => handleDueSelection(due._id)}
                    className={`w-full p-4 border-2 rounded-xl text-left transition-all ${
                      selectedDueId === due._id
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <h4 className="font-medium text-gray-800">{dueInfo.clientName}</h4>
                        <p className="text-sm text-gray-600">Due Date: {dueInfo.dueDate}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-gray-800">₹{dueInfo.amount}</p>
                        <span className={`text-xs px-2 py-1 rounded-full ${
                          dueInfo.status === 'paid' ? 'bg-green-100 text-green-600' :
                          dueInfo.status === 'overdue' ? 'bg-red-100 text-red-600' :
                          'bg-yellow-100 text-yellow-600'
                        }`}>
                          {dueInfo.status}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            onClick={() => handleTypeSelection('instant')}
            disabled={!selectedDueId && showDueSelection}
            className="p-6 border-2 border-gray-200 rounded-xl hover:border-blue-300 hover:bg-blue-50 transition-all group disabled:opacity-50 disabled:hover:border-gray-200 disabled:hover:bg-white"
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mb-3 group-hover:bg-green-200 transition-colors">
                <Send size={24} className="text-green-600" />
              </div>
              <h4 className="font-semibold text-gray-800 mb-2">Send Now</h4>
              <p className="text-sm text-gray-600">Send the reminder immediately</p>
            </div>
          </button>

          <button
            onClick={() => handleTypeSelection('scheduled')}
            disabled={!selectedDueId && showDueSelection}
            className="p-6 border-2 border-gray-200 rounded-xl hover:border-blue-300 hover:bg-blue-50 transition-all group disabled:opacity-50 disabled:hover:border-gray-200 disabled:hover:bg-white"
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mb-3 group-hover:bg-blue-200 transition-colors">
                <Clock size={24} className="text-blue-600" />
              </div>
              <h4 className="font-semibold text-gray-800 mb-2">Schedule</h4>
              <p className="text-sm text-gray-600">Schedule for later delivery</p>
            </div>
          </button>
        </div>

        {!selectedDueId && showDueSelection && (
          <p className="text-sm text-orange-600 mt-4 text-center">
            Please select a due to continue
          </p>
        )}
      </div>
    );
  }

  const selectedDue = getSelectedDue();
  const currentClient = getClientFromDue(selectedDue) || client;

  return (
    <div className="bg-white shadow-lg rounded-2xl p-6 border border-gray-100">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">
            {reminderType === 'instant' ? 'Send Reminder Now' : 'Schedule Reminder'}
          </h3>
          {selectedDue && (
            <p className="text-sm text-gray-600 mt-1">
              For: {currentClient?.name || 'Client'} - ₹{selectedDue.netDue || selectedDue.amount || 0}
            </p>
          )}
        </div>
        <button
          onClick={handleClose}
          className="text-gray-400 hover:text-gray-600 transition-colors"
        >
          <X size={20} />
        </button>
      </div>

      {success && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-xl flex items-center">
          <CheckCircle size={20} className="text-green-600 mr-3" />
          <span className="text-green-800">
            Reminder {reminderType === 'instant' ? 'sent successfully!' : 'scheduled successfully!'}
          </span>
        </div>
      )}

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center">
          <AlertCircle size={20} className="text-red-600 mr-3" />
          <span className="text-red-800">{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Due Selection in Form */}
        {showDueSelection && dues && dues.length > 1 && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              <DollarSign size={16} className="inline mr-2" />
              Selected Due
            </label>
            <select
              value={selectedDueId}
              onChange={(e) => handleDueSelection(e.target.value)}
              required
              className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">Select a due...</option>
              {dues.map((due) => {
                const dueInfo = getDueDisplayInfo(due);
                return (
                  <option key={due._id} value={due._id}>
                    {dueInfo.clientName} - ₹{dueInfo.amount} (Due: {dueInfo.dueDate})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {/* Recipient Type */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-3">Send To</label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleInputChange({ target: { name: 'recipientType', value: 'client' }})}
              className={`p-3 rounded-xl border-2 transition-all flex items-center justify-center ${
                formData.recipientType === 'client'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <User size={18} className="mr-2" />
              Client
            </button>
            <button
              type="button"
              onClick={() => handleInputChange({ target: { name: 'recipientType', value: 'user' }})}
              className={`p-3 rounded-xl border-2 transition-all flex items-center justify-center ${
                formData.recipientType === 'user'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <Users size={18} className="mr-2" />
              Myself
            </button>
          </div>
        </div>

        {/* Method */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-3">Method</label>
          <select
            name="method"
            value={formData.method}
            onChange={handleInputChange}
            className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="email">Email</option>
            <option value="sms">SMS (Coming Soon)</option>
            {formData.recipientType === 'user' && (
              <option value="notification">In-App Notification (Coming Soon)</option>
            )}
          </select>
        </div>

        {/* Schedule Date (for scheduled reminders) */}
        {reminderType === 'scheduled' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              <Calendar size={16} className="inline mr-2" />
              Schedule Date & Time
            </label>
            <input
              type="datetime-local"
              name="reminderDate"
              value={formData.reminderDate}
              onChange={handleInputChange}
              min={new Date().toISOString().slice(0, 16)}
              required
              className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        )}

        {/* Contact Information */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              Email Address
              {formData.recipientType === 'client' && currentClient?.email && (
                <span className="text-xs text-gray-500 ml-1">(auto-filled)</span>
              )}
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleInputChange}
              placeholder={formData.recipientType === 'client' ? "Client's email" : "Your email"}
              className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              Phone Number (Optional)
            </label>
            <input
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={handleInputChange}
              placeholder="+91 98765 43210"
              className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        </div>

        {/* Message */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-3">
            <MessageSquare size={16} className="inline mr-2" />
            Message
          </label>
          <textarea
            name="message"
            value={formData.message}
            onChange={handleInputChange}
            placeholder={generateDefaultMessage()}
            className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-h-[120px]"
          />
          <p className="text-xs text-gray-500 mt-2">
            Leave blank to use default message template
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={handleClose}
            className="flex-1 py-3 px-4 border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 focus:ring-2 focus:ring-gray-200 focus:outline-none transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="flex-1 py-3 px-4 bg-blue-600 text-white rounded-xl hover:bg-blue-700 focus:ring-2 focus:ring-blue-200 focus:outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
            ) : reminderType === 'instant' ? (
              <Send size={18} className="mr-2" />
            ) : (
              <Clock size={18} className="mr-2" />
            )}
            {loading ? 'Processing...' : reminderType === 'instant' ? 'Send Now' : 'Schedule Reminder'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default PaymentReminderForm;