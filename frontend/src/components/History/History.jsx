// components/History/History.jsx
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Download, Search, Filter, ChevronDown, ArrowUpDown, CreditCard, Clock, CheckCircle, AlertCircle } from 'lucide-react';
import axios from 'axios';
import { useConfigStore } from '../../store/configStore';

const History = () => {
  const [transactions, setTransactions] = useState([]);
  const [filteredTransactions, setFilteredTransactions] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: 'date', direction: 'desc' });
  const [selectedTransactions, setSelectedTransactions] = useState([]);
  const [isSelectAll, setIsSelectAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const backendUrl = useConfigStore(state => state.backendUrl);

  useEffect(() => {
    const fetchTransactionsData = async () => {
      try {
        setLoading(true);
        const token = localStorage.getItem('token');
        if (!token) {
          throw new Error('Authentication token not found');
        }

        const response = await axios.get(`${backendUrl}/api/transactions/`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        // Debug the response format
        console.log("Transaction API response:", response.data);

        // Check if response.data is an array, if not, handle accordingly
        const transactionsArray = Array.isArray(response.data) ? response.data :
          (response.data.transactions ? response.data.transactions : []);

        // Transform transaction data to include client information
        const transformedTransactions = await Promise.all(transactionsArray.map(async (transaction) => {
          // Fetch client details if not populated
          let clientName = 'Unknown Client';
          let clientId = transaction.clientId;

          if (typeof transaction.clientId === 'string') {
            try {
              const clientResponse = await axios.get(`${backendUrl}/api/clients/${transaction.clientId}`, {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              });
              clientName = clientResponse.data.name || 'Unknown Client';
            } catch (err) {
              console.error('Error fetching client details:', err);
            }
          } else if (transaction.clientId && transaction.clientId.name) {
            clientName = transaction.clientId.name;
            clientId = transaction.clientId._id;
          }

          // Return formatted transaction
          return {
            id: transaction._id,
            clientId: clientId,
            clientName: clientName,
            amount: transaction.amount || 0,
            date: transaction.date,
            notes: transaction.notes || '',
            status: transaction.type || 'pending', // 'taken' or 'paid'
            dueId: transaction.dueId,
            type: 'transaction'
          };
        }));

        setTransactions(transformedTransactions);
        setFilteredTransactions(transformedTransactions);
        setLoading(false);
      } catch (err) {
        console.error('Error fetching transactions data:', err);
        setError(`Failed to load transaction data: ${err.message}`);
        setLoading(false);
      }
    };

    fetchTransactionsData();
  }, [backendUrl]);

  useEffect(() => {
    // Filter transactions based on search term and filters
    let filtered = transactions;

    // Search term filter
    if (searchTerm) {
      filtered = filtered.filter(t =>
        t.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.notes && t.notes.toLowerCase().includes(searchTerm.toLowerCase()))
      );
    }

    // Date filter
    if (dateFilter !== 'all') {
      const today = new Date();
      const lastMonth = new Date();
      lastMonth.setMonth(lastMonth.getMonth() - 1);

      if (dateFilter === 'thisMonth') {
        filtered = filtered.filter(t => {
          const transactionDate = new Date(t.date);
          return transactionDate.getMonth() === today.getMonth() &&
            transactionDate.getFullYear() === today.getFullYear();
        });
      } else if (dateFilter === 'lastMonth') {
        filtered = filtered.filter(t => {
          const transactionDate = new Date(t.date);
          return transactionDate.getMonth() === lastMonth.getMonth() &&
            transactionDate.getFullYear() === lastMonth.getFullYear();
        });
      }
    }

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(t => t.status === statusFilter);
    }

    // Sort the filtered transactions
    if (sortConfig.key) {
      filtered.sort((a, b) => {
        if (a[sortConfig.key] < b[sortConfig.key]) {
          return sortConfig.direction === 'asc' ? -1 : 1;
        }
        if (a[sortConfig.key] > b[sortConfig.key]) {
          return sortConfig.direction === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }

    setFilteredTransactions(filtered);
  }, [searchTerm, dateFilter, statusFilter, transactions, sortConfig]);

  const handleExport = () => {
    // Generate and download CSV file
    if (filteredTransactions.length === 0) {
      alert('No transactions to export');
      return;
    }

    // Create CSV content
    const headers = ['Date', 'Client', 'Amount', 'Type', 'Notes'];
    const csvContent = [
      headers.join(','),
      ...filteredTransactions.map(t => [
        formatDateForCSV(t.date),
        `"${t.clientName.replace(/"/g, '""')}"`,
        t.amount,
        t.status,
        `"${(t.notes || '').replace(/"/g, '""')}"`
      ].join(','))
    ].join('\n');

    // Create and trigger download
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('hidden', '');
    a.setAttribute('href', url);
    a.setAttribute('download', `transactions-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const formatDateForCSV = (dateString) => {
    return new Date(dateString).toISOString().split('T')[0];
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString(undefined, options);
  };

  // Calculate total amounts
  const totalPaid = filteredTransactions
    .filter(t => t.status === 'paid')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalTaken = filteredTransactions
    .filter(t => t.status === 'taken')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalAmount = totalPaid + totalTaken;

  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const toggleSelectTransaction = (id) => {
    if (selectedTransactions.includes(id)) {
      setSelectedTransactions(selectedTransactions.filter(itemId => itemId !== id));
    } else {
      setSelectedTransactions([...selectedTransactions, id]);
    }
  };

  const toggleSelectAll = () => {
    if (isSelectAll) {
      setSelectedTransactions([]);
    } else {
      setSelectedTransactions(filteredTransactions.map(t => t.id));
    }
    setIsSelectAll(!isSelectAll);
  };

  // Get status badge style
  const getStatusBadge = (status) => {
    switch (status) {
      case 'paid':
        return {
          bgColor: 'bg-green-100',
          textColor: 'text-green-800',
          icon: <CheckCircle size={14} className="mr-1 text-green-600" />
        };
      case 'taken':
        return {
          bgColor: 'bg-purple-100',
          textColor: 'text-purple-800',
          icon: <CreditCard size={14} className="mr-1 text-purple-600" />
        };
      default:
        return {
          bgColor: 'bg-gray-100',
          textColor: 'text-gray-800',
          icon: <Clock size={14} className="mr-1 text-gray-600" />
        };
    }
  };

  // Retry loading data
  const handleRetry = () => {
    setError(null);
    setLoading(true);
    // This will trigger the useEffect again
    const fetchTransactionsData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          throw new Error('Authentication token not found');
        }

        const response = await axios.get(`${backendUrl}/api/transactions/`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        // Debug the response format
        console.log("Transaction API response:", response.data);

        // Check if response.data is an array, if not, handle accordingly
        const transactionsArray = Array.isArray(response.data) ? response.data :
          (response.data.transactions ? response.data.transactions : []);

        // Transform transaction data to include client information
        const transformedTransactions = await Promise.all(transactionsArray.map(async (transaction) => {
          // Fetch client details if not populated
          let clientName = 'Unknown Client';
          let clientId = transaction.clientId;

          if (typeof transaction.clientId === 'string') {
            try {
              const clientResponse = await axios.get(`${backendUrl}/api/clients/${transaction.clientId}`, {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              });
              clientName = clientResponse.data.name || 'Unknown Client';
            } catch (err) {
              console.error('Error fetching client details:', err);
            }
          } else if (transaction.clientId && transaction.clientId.name) {
            clientName = transaction.clientId.name;
            clientId = transaction.clientId._id;
          }

          // Return formatted transaction
          return {
            id: transaction._id,
            clientId: clientId,
            clientName: clientName,
            amount: transaction.amount || 0,
            date: transaction.date,
            notes: transaction.notes || '',
            status: transaction.type || 'pending', // 'taken' or 'paid'
            dueId: transaction.dueId,
            type: 'transaction'
          };
        }));

        setTransactions(transformedTransactions);
        setFilteredTransactions(transformedTransactions);
        setLoading(false);
      } catch (err) {
        console.error('Error fetching transactions data:', err);
        setError(`Failed to load transaction data: ${err.message}`);
        setLoading(false);
      }
    };

    fetchTransactionsData();
  };

  return (
    <div className="w-full bg-slate-50 max-h-screen">
      {/* Header section with gradient background */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-700 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-3xl font-bold text-white mb-1">Transaction History</h1>
              <p className="text-blue-100 text-sm">Manage and track your financial transactions</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setShowFilters(!showFilters)}
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-400 flex items-center transition-all shadow-sm"
              >
                <Filter size={16} className="mr-2" />
                {showFilters ? 'Hide Filters' : 'Show Filters'}
              </button>
              <button
                onClick={handleExport}
                className="px-4 py-2 bg-white text-blue-700 rounded-lg hover:bg-blue-50 flex items-center transition-all shadow-sm"
              >
                <Download size={16} className="mr-2" /> Export
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards - Moved inside main content area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Negative margin to overlap with the header */}
        <div className="relative -mt-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <div className="bg-white shadow-lg rounded-xl p-4 px-5 border border-gray-100 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-500 mb-1">Total Transactions</p>
                  <p className="text-2xl font-bold text-gray-800">{filteredTransactions.length}</p>
                </div>
                <div className="p-3 bg-blue-100 rounded-full text-blue-600">
                  <CreditCard size={22} />
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100">
                <p className="text-xs text-gray-500 flex items-center">
                  <span className="inline-block w-2 h-2 rounded-full bg-blue-400 mr-2"></span>
                  Updated today
                </p>
              </div>
            </div>

            <div className="bg-white shadow-lg rounded-xl p-4 px-5 border border-gray-100 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-500 mb-1">Total Amount</p>
                  <p className="text-2xl font-bold text-gray-800">${totalAmount.toLocaleString()}</p>
                </div>
                <div className="p-3 bg-purple-100 rounded-full text-purple-600">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" />
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z" clipRule="evenodd" />
                  </svg>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100">
                <p className="text-xs text-gray-500 flex items-center">
                  <span className="inline-block w-2 h-2 rounded-full bg-purple-400 mr-2"></span>
                  All time total
                </p>
              </div>
            </div>

            <div className="bg-white shadow-lg rounded-xl p-4 px-5 border border-gray-100 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-500 mb-1">Total Paid</p>
                  <p className="text-2xl font-bold text-green-600">${totalPaid.toLocaleString()}</p>
                </div>
                <div className="p-3 bg-green-100 rounded-full text-green-600">
                  <CheckCircle size={22} />
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100">
                <div className="w-full bg-gray-100 rounded-full h-1.5">
                  <div className="bg-green-500 h-1.5 rounded-full" style={{ width: `${totalAmount > 0 ? (totalPaid / totalAmount) * 100 : 0}%` }}></div>
                </div>
                <p className="text-xs text-gray-500 mt-1">{totalAmount > 0 ? Math.round((totalPaid / totalAmount) * 100) : 0}% of total</p>
              </div>
            </div>

            <div className="bg-white shadow-lg rounded-xl p-4 px-5 border border-gray-100 hover:shadow-xl transition-all duration-300">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-500 mb-1">Total Taken</p>
                  <p className="text-2xl font-bold text-amber-600">${totalTaken.toLocaleString()}</p>
                </div>
                <div className="p-3 bg-amber-100 rounded-full text-amber-600">
                  <Clock size={22} />
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100">
                <div className="w-full bg-gray-100 rounded-full h-1.5">
                  <div className="bg-amber-500 h-1.5 rounded-full" style={{ width: `${totalAmount > 0 ? (totalTaken / totalAmount) * 100 : 0}%` }}></div>
                </div>
                <p className="text-xs text-gray-500 mt-1">{totalAmount > 0 ? Math.round((totalTaken / totalAmount) * 100) : 0}% of total</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main content section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ">
        {/* Search and Filters */}
        <div className={`transition-all duration-300 ease-in-out overflow-hidden ${showFilters ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'}`}>
          <div className="bg-white shadow-lg rounded-xl p-6 mb-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Search Transactions</label>
                <div className="relative rounded-md">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Search size={16} className="text-gray-400" />
                  </div>
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="block w-full pl-10 pr-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 shadow-sm"
                    placeholder="Client name or notes"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Date Range</label>
                <div className="relative">
                  <select
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="block w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 appearance-none shadow-sm"
                  >
                    <option value="all">All Time</option>
                    <option value="thisMonth">This Month</option>
                    <option value="lastMonth">Last Month</option>
                  </select>
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                    <ChevronDown size={16} className="text-gray-500" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Type</label>
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="block w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 appearance-none shadow-sm"
                  >
                    <option value="all">All Types</option>
                    <option value="paid">Paid</option>
                    <option value="taken">Taken</option>
                  </select>
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                    <ChevronDown size={16} className="text-gray-500" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="bg-white shadow-lg rounded-xl overflow-hidden">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center px-6 py-4 border-b border-gray-200">
            <div>
              <h2 className="text-lg font-bold text-gray-800">Transactions</h2>
              <p className="text-sm text-gray-500">
                {selectedTransactions.length > 0
                  ? `${selectedTransactions.length} transactions selected`
                  : `Showing ${filteredTransactions.length} of ${transactions.length} total transactions`
                }
              </p>
            </div>
            {selectedTransactions.length > 0 && (
              <div className="flex gap-2 mt-3 lg:mt-0">
                <button className="px-3 py-1.5 bg-red-50 text-red-700 text-sm rounded hover:bg-red-100 transition-colors">
                  Delete Selected
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex justify-center items-center p-12">
              <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
            </div>
          ) : error ? (
            <div className="p-12 text-center">
              <AlertCircle size={48} className="mx-auto mb-4 text-red-500" />
              <p className="text-red-500 mb-4">{error}</p>
              <button
                onClick={handleRetry}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Retry Loading
              </button>
            </div>
          ) : (
            <div className="max-h-[350px] overflow-y-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50 sticky top-0 z-10">
                  <tr>
                    <th className="px-6 py-3 text-left">
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          checked={isSelectAll}
                          onChange={toggleSelectAll}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 mr-2"
                        />
                        <button
                          onClick={() => handleSort('date')}
                          className="group flex items-center text-xs font-medium text-gray-500 uppercase"
                        >
                          Date
                          <ArrowUpDown size={14} className="ml-1 text-gray-400 group-hover:text-gray-500" />
                        </button>
                      </div>
                    </th>
                    <th className="px-6 py-3 text-left">
                      <button
                        onClick={() => handleSort('clientName')}
                        className="group flex items-center text-xs font-medium text-gray-500 uppercase"
                      >
                        Client
                        <ArrowUpDown size={14} className="ml-1 text-gray-400 group-hover:text-gray-500" />
                      </button>
                    </th>
                    <th className="px-6 py-3 text-left">
                      <button
                        onClick={() => handleSort('amount')}
                        className="group flex items-center text-xs font-medium text-gray-500 uppercase"
                      >
                        Amount
                        <ArrowUpDown size={14} className="ml-1 text-gray-400 group-hover:text-gray-500" />
                      </button>
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Notes</th>
                    <th className="px-6 py-3 text-left">
                      <button
                        onClick={() => handleSort('status')}
                        className="group flex items-center text-xs font-medium text-gray-500 uppercase"
                      >
                        Type
                        <ArrowUpDown size={14} className="ml-1 text-gray-400 group-hover:text-gray-500" />
                      </button>
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredTransactions.length > 0 ? (
                    filteredTransactions.map(transaction => {
                      const statusBadge = getStatusBadge(transaction.status);
                      return (
                        <tr key={transaction.id} className="hover:bg-blue-50 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <input
                                type="checkbox"
                                checked={selectedTransactions.includes(transaction.id)}
                                onChange={() => toggleSelectTransaction(transaction.id)}
                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 mr-3"
                              />
                              <div className="text-sm text-gray-900 font-medium">{formatDate(transaction.date)}</div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <Link to={`/clients/${transaction.clientId}`} className="flex items-center group">
                              <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-600 font-medium text-sm mr-3">
                                {transaction.clientName.split(' ').map(n => n[0]).join('')}
                              </div>
                              <div>
                                <div className="text-sm font-medium text-blue-600 group-hover:text-blue-800">
                                  {transaction.clientName}
                                </div>
                                <div className="text-xs text-gray-500">Due ID: {transaction.dueId ? transaction.dueId.substring(0, 8) : 'N/A'}...</div>
                              </div>
                            </Link>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className={`text-sm font-medium ${transaction.status === 'taken' ? 'text-red-600' : 'text-green-600'}`}>
                              ${transaction.amount.toLocaleString()}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm text-gray-600 truncate max-w-xs">{transaction.notes || 'No notes'}</div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${statusBadge.bgColor} ${statusBadge.textColor}`}>
                              {statusBadge.icon}
                              {transaction.status.charAt(0).toUpperCase() + transaction.status.slice(1)}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <Link to={`/dues/${transaction.dueId}`} className="text-blue-600 hover:text-blue-800 text-sm font-medium">
                              View Due
                            </Link>
                          </td>
                        </tr>
                      );
                    }
                    )) : (
                    <tr>
                      <td colSpan="6" className="px-6 py-4 text-center text-gray-500">
                        No transactions found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default History;