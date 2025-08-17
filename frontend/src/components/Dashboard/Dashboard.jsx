import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, AreaChart, Area, ResponsiveContainer } from 'recharts';
import { BarChart2, LineChart, FileText, Calendar, ChevronRight, Loader } from 'lucide-react';
import { useConfigStore } from '../../store/configStore';

const Dashboard = () => {
  const [activeView, setActiveView] = useState('barChart');
  const [dues, setDues] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalClients: 0,
    paidClients: 0,
    pendingClients: 0,
    totalDues: 0,
    collectedDues: 0
  });
  const [barData, setBarData] = useState([]);
  const [areaData, setAreaData] = useState([]);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [upcomingDues, setUpcomingDues] = useState([]);
  const backendUrl = useConfigStore(state => state.backendUrl);

  // Fetch data from API
  // Fetch data from API
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem('token');

        // Fetch dues data with populated client info
        const duesResponse = await axios.get(`${backendUrl}/api/dues`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        // Fetch clients data
        const clientsResponse = await axios.get(`${backendUrl}/api/clients`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        // Fetch transactions data
        const transactionsResponse = await axios.get(`${backendUrl}/api/transactions`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        // Fetch transactions data
        let transactionsData = [];
        let transactionTotals = null;

        if (transactionsResponse.data) {
          transactionsData = transactionsResponse.data.transactions || [];
          transactionTotals = transactionsResponse.data.totals || null;
        }

        setDues(duesResponse.data);
        setClients(clientsResponse.data);

        // Process the data with the extracted transactions and totals
        processData(
          duesResponse.data,
          clientsResponse.data,
          transactionsData,
          transactionTotals
        );

      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [backendUrl]);

  // Process the data for the dashboard
  // Update processData function definition and how it uses totals
  const processData = (duesData, clientsData, transactionsData = [], transactionTotals = null) => {
    // Process clients stats
    const paidClientIds = new Set();
    const pendingClientIds = new Set();

    // Process dues data
    let totalDuesAmount = 0;
    let collectedAmount = 0;

    // For transaction history
    const transactions = [];
    const upcoming = [];

    // For charts data
    const monthlyData = {};
    const revenueData = {};

    // Process each due
    duesData.forEach(due => {
      if (!due.clientId) return;

      const client = typeof due.clientId === 'object' ? due.clientId : { _id: due.clientId, name: 'Unknown Client' };
      const clientId = client._id;

      // Add to total due amount
      totalDuesAmount += due.netDue || 0;

      // Categorize clients
      if (due.status === 'paid') {
        paidClientIds.add(clientId);
        collectedAmount += due.totalPaid || 0;
      } else {
        pendingClientIds.add(clientId);
      }

      // Upcoming dues
      if (due.status !== 'paid') {
        upcoming.push({
          id: due._id,
          clientName: client.name,
          clientId: clientId,
          amount: due.netDue || 0,
          dueDate: new Date(due.dueDate).toLocaleDateString()
        });
      }

      // Process monthly data for charts
      const dueDate = new Date(due.dueDate);
      const dueMonth = dueDate.toLocaleString('default', { month: 'short' });
      const dueYear = dueDate.getFullYear();
      const monthKey = `${dueMonth} ${dueYear}`;

      if (!monthlyData[monthKey]) {
        monthlyData[monthKey] = { name: dueMonth, collected: 0, pending: 0 };
      }

      if (due.status === 'paid') {
        monthlyData[monthKey].collected += due.totalPaid || 0;
      } else {
        monthlyData[monthKey].pending += due.netDue || 0;
      }

      // For area chart - revenue trend
      if (!revenueData[dueMonth]) {
        revenueData[dueMonth] = { month: dueMonth, revenue: 0 };
      }

      if (due.status === 'paid') {
        revenueData[dueMonth].revenue += due.totalPaid || 0;
      }
    });

    // Process transactions for the recent transactions list
    if (Array.isArray(transactionsData)) {
      transactionsData.forEach(transaction => {
        const clientObj = clientsData.find(c => c._id === transaction.clientId);
        const clientName = clientObj ? clientObj.name : 'Unknown Client';

        transactions.push({
          id: transaction._id,
          clientName: clientName,
          amount: transaction.amount,
          date: new Date(transaction.date).toLocaleDateString(),
          status: transaction.type || 'paid',
          notes: transaction.notes || ''
        });
      });
    }

    // Use transaction totals if available, otherwise use calculated values
    const finalTotalDues = transactionTotals?.taken || totalDuesAmount;
    const finalCollectedDues = transactionTotals?.paid || collectedAmount;

    // Set stats
    setStats({
      totalClients: clientsData.length,
      paidClients: paidClientIds.size,
      pendingClients: pendingClientIds.size,
      totalDues: finalTotalDues,
      collectedDues: finalCollectedDues
    });

    // Set charts data
    setBarData(Object.values(monthlyData).sort((a, b) => {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return months.indexOf(a.name) - months.indexOf(b.name);
    }));

    setAreaData(Object.values(revenueData).sort((a, b) => {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return months.indexOf(a.month) - months.indexOf(b.month);
    }));

    // Set transactions and upcoming dues
    setRecentTransactions(transactions.sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 10));
    setUpcomingDues(upcoming.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 10));
  };

  // Function to handle marking a due as paid
  const handleMarkPaid = async (dueId) => {
    try {
      const token = localStorage.getItem('token');
      await axios.patch(`${backendUrl}/api/dues/${dueId}`,
        { status: 'paid' },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Refresh data after update
      const duesResponse = await axios.get(`${backendUrl}/api/dues?populate=clientId`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      const transactionsResponse = await axios.get(`${backendUrl}/api/transactions?populate=clientId`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setDues(duesResponse.data);
      processData(duesResponse.data, clients, transactionsResponse.data);
    } catch (error) {
      console.error("Error marking due as paid:", error);
    }
  };

  // Function to send a reminder
  const handleSendReminder = async (dueId) => {
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${backendUrl}/api/dues/${dueId}/reminder`,
        {}, // empty body
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Update the UI to show reminder was sent
      setDues(dues.map(due =>
        due._id === dueId ? { ...due, reminderSent: true } : due
      ));
    } catch (error) {
      console.error("Error sending reminder:", error);
    }
  };

  // Colored stat cards with gradient backgrounds
  const statCards = [
    {
      title: "Total Clients",
      value: stats.totalClients,
      subValue1: `${stats.paidClients} Paid`,
      subValue2: `${stats.pendingClients} Pending`,
      bgClass: "from-blue-400 to-blue-800",
      iconClass: "bg-blue-900"
    },
    {
      title: "Total Revenue",
      value: `$${stats.totalDues.toLocaleString()}`,
      subValue1: `$${stats.collectedDues.toLocaleString()} Collected`,
      subValue2: `$${(stats.totalDues - stats.collectedDues).toLocaleString()} Pending`,
      bgClass: "from-green-400 to-green-700",
      iconClass: "bg-green-800"
    },
    {
      title: "Collection Rate",
      value: `${stats.totalDues ? Math.round((stats.collectedDues / stats.totalDues) * 100) : 0}%`,
      subValue1: "On Track",
      subValue2: stats.totalDues && stats.collectedDues / stats.totalDues > 0.5 ? "Good" : "Needs Attention",
      bgClass: "from-purple-400 to-purple-800",
      iconClass: "bg-purple-900"
    },
    {
      title: "Upcoming Dues",
      value: `$${upcomingDues.reduce((total, due) => total + due.amount, 0).toLocaleString()}`,
      subValue1: `${upcomingDues.length} clients`,
      subValue2: "This week",
      bgClass: "from-pink-400 to-pink-700",
      iconClass: "bg-pink-800"
    }
  ];

  // Render active view component
  const renderActiveView = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center h-96">
          <Loader className="animate-spin w-12 h-12 text-blue-500" />
          <span className="ml-3 text-lg font-medium text-gray-700">Loading data...</span>
        </div>
      );
    }

    switch (activeView) {
      case 'barChart':
        return (
          <div className="bg-white rounded-3xl shadow-md p-6 hover:shadow-lg transition-shadow flex flex-col justify-center w-full h-full">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-gray-800">Monthly Collections</h2>
              <div className="inline-flex items-center text-xs font-medium text-gray-500 bg-gray-100 rounded-md px-2 py-1">
                Last {barData.length} months
              </div>
            </div>
            {barData.length > 0 ? (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={barData}
                    margin={{ top: 10, right: 30, left: 0, bottom: 10 }}
                    barSize={30}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} />
                    <YAxis axisLine={false} tickLine={false} width={40} />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}
                      formatter={(value) => [`$${value}`, undefined]}
                    />
                    <Legend iconType="circle" />
                    <Bar dataKey="collected" fill="#38bdf8" radius={[4, 4, 0, 0]} name="Collected" />
                    <Bar dataKey="pending" fill="#fb923c" radius={[4, 4, 0, 0]} name="Pending" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex items-center justify-center h-80 text-gray-500">
                No collection data available
              </div>
            )}
          </div>
        );

      case 'lineChart':
        return (
          <div className="bg-white rounded-3xl shadow-md p-8 hover:shadow-lg transition-shadow flex flex-col justify-center w-full h-full">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-semibold text-gray-800">Revenue Trend</h2>
              <div className="inline-flex items-center text-xs font-medium text-gray-500 bg-gray-100 rounded-md px-2 py-1">
                Last {areaData.length} months
              </div>
            </div>
            {areaData.length > 0 ? (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={areaData}
                    margin={{ top: 10, right: 30, left: 0, bottom: 10 }}
                  >
                    <defs>
                      <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.1} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} />
                    <YAxis axisLine={false} tickLine={false} width={40} />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}
                      formatter={(value) => [`$${value}`, 'Revenue']}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#38bdf8"
                      fillOpacity={1}
                      fill="url(#colorRevenue)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex items-center justify-center h-80 text-gray-500">
                No revenue trend data available
              </div>
            )}
          </div>
        );

      case 'transactions':
        return (
          <div className="bg-white rounded-3xl shadow-md p-6 hover:shadow-lg transition-shadow flex flex-col justify-center w-full h-full">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-gray-800">Recent Transactions</h2>
              <button className="text-sm font-medium text-blue-600 hover:text-blue-800">
                View All →
              </button>
            </div>
            <div className="overflow-auto rounded-2xl max-h-96">
              {recentTransactions.length > 0 ? (
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-100 sticky top-0">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Amount</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {recentTransactions.map((transaction, idx) => (
                      <tr key={transaction.id || idx} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-blue-600 font-medium">
                            {transaction.clientName}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-gray-500 font-medium">${transaction.amount.toLocaleString()}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-gray-500">{transaction.date}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">
                            {transaction.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="flex items-center justify-center h-40 text-gray-500">
                  No recent transactions found
                </div>
              )}
            </div>
          </div>
        );

      case 'upcomingDues':
        return (
          <div className="bg-white rounded-3xl shadow-md p-6 hover:shadow-lg w-full flex flex-col justify-center transition-shadow h-full">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-gray-800">Upcoming Dues</h2>
              <button className="text-sm font-medium text-blue-600 hover:text-blue-800">
                View All Clients →
              </button>
            </div>
            <div className="overflow-auto rounded-2xl max-h-96">
              {upcomingDues.length > 0 ? (
                <table className="w-full">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Amount</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Due Date</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {upcomingDues.map((due, idx) => (
                      <tr key={due.id || idx} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-blue-600 font-medium">
                            {due.clientName}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-gray-500 font-medium">${due.amount.toLocaleString()}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-gray-500">{due.dueDate}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <button
                            className="px-3 py-1 text-xs font-medium rounded bg-blue-100 text-blue-700 hover:bg-blue-200 mr-2"
                            onClick={() => handleSendReminder(due.id)}
                          >
                            Remind
                          </button>
                          <button
                            className="px-3 py-1 text-xs font-medium rounded bg-green-100 text-green-700 hover:bg-green-200"
                            onClick={() => handleMarkPaid(due.id)}
                          >
                            Mark Paid
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="flex items-center justify-center h-40 text-gray-500">
                  No upcoming dues found
                </div>
              )}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="bg-gray-50 h-full overflow-auto">
      {/* Header and content container */}
      <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {statCards.map((card, index) => (
            <div key={index} className={`rounded-3xl shadow-lg p-6 bg-gradient-to-br ${card.bgClass} text-white`}>
              <div className="flex justify-between">
                <h2 className="text-sm uppercase tracking-wider opacity-90">{card.title}</h2>
                <div className={`w-10 h-10 ${card.iconClass} rounded-full flex items-center justify-center`}>
                  {index === 0 && <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20"><path d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v3h8v-3zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-3a5.972 5.972 0 00-.75-2.906A3.005 3.005 0 0119 15v3h-3zM4.75 12.094A5.973 5.973 0 004 15v3H1v-3a3 3 0 015-2.906z"></path></svg>}
                  {index === 1 && <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M4 4a2 2 0 00-2 2v4a2 2 0 002 2V6h10a2 2 0 00-2-2H4zm2 6a2 2 0 012-2h8a2 2 0 012 2v4a2 2 0 01-2 2H8a2 2 0 01-2-2v-4zm6 4a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd"></path></svg>}
                  {index === 2 && <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 2a8 8 0 100 16 8 8 0 000-16zm1 11.414l-1-1V6h-2v6.414l2.293 2.293 1.414-1.414-2-2L9 10.586V8h2v3.414z" clipRule="evenodd"></path></svg>}
                  {index === 3 && <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd"></path></svg>}
                </div>
              </div>
              <p className="text-3xl font-bold mt-4">{card.value}</p>
              <div className="flex justify-between items-center mt-4 text-sm">
                <span className="opacity-90">{card.subValue1}</span>
                <span className="opacity-90">{card.subValue2}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Main content area with sidebar - revised for better responsiveness */}
        <div className="flex flex-col lg:flex-row bg-gradient-to-br from-blue-600 to-gray-900 rounded-3xl shadow-xl overflow-hidden">
          {/* Main content area - white background */}
          <div className="flex-grow order-2 lg:order-1">
            <div className="bg-white flex flex-col justify-center items-center rounded-3xl shadow-lg w-full h-full p-1">
              {renderActiveView()}
            </div>
          </div>

          {/* Right sidebar navigation */}
          <div className="lg:w-64 w-full flex-shrink-0 text-white px-4 py-6 order-1 lg:order-2">
            <h2 className="text-lg font-medium mb-6">Dashboard Views</h2>

            <div className="flex flex-row lg:flex-col overflow-x-auto lg:overflow-visible pb-2 lg:pb-0">
              <button
                className={`flex items-center min-w-max lg:w-full p-3 rounded-2xl mb-2 mr-2 lg:mr-0 transition-all ${activeView === 'barChart' ? 'bg-blue-500 shadow-lg' : 'hover:bg-gray-700 bg-gray-500 bg-opacity-30'}`}
                onClick={() => setActiveView('barChart')}
              >
                <BarChart2 size={20} className="mr-3" />
                <span>Monthly Collections</span>
                <ChevronRight size={16} className="ml-auto hidden lg:block" />
              </button>

              <button
                className={`flex items-center min-w-max lg:w-full p-3 rounded-2xl mb-2 mr-2 lg:mr-0 transition-all ${activeView === 'lineChart' ? 'bg-blue-500 shadow-lg' : 'hover:bg-gray-700 bg-gray-500 bg-opacity-30'}`}
                onClick={() => setActiveView('lineChart')}
              >
                <LineChart size={20} className="mr-3" />
                <span>Revenue Trend</span>
                <ChevronRight size={16} className="ml-auto hidden lg:block" />
              </button>

              <button
                className={`flex items-center min-w-max lg:w-full p-3 rounded-2xl mb-2 mr-2 lg:mr-0 transition-all ${activeView === 'transactions' ? 'bg-blue-500 shadow-lg' : 'hover:bg-gray-700 bg-gray-500 bg-opacity-30'}`}
                onClick={() => setActiveView('transactions')}
              >
                <FileText size={20} className="mr-3" />
                <span>Recent Transactions</span>
                <ChevronRight size={16} className="ml-auto hidden lg:block" />
              </button>

              <button
                className={`flex items-center min-w-max lg:w-full p-3 rounded-2xl mb-2 mr-2 lg:mr-0 transition-all ${activeView === 'upcomingDues' ? 'bg-blue-600 shadow-lg' : 'hover:bg-gray-700 bg-gray-500 bg-opacity-30'}`}
                onClick={() => setActiveView('upcomingDues')}
              >
                <Calendar size={20} className="mr-3" />
                <span>Upcoming Dues</span>
                <ChevronRight size={16} className="ml-auto hidden lg:block" />
              </button>
            </div>

            {/* Styled Quick Summary card that takes up remaining space */}
            {/* Styled Quick Summary card that takes up remaining space */}
            <div className=" bg-opacity-20 rounded-2xl p-3 shadow-md backdrop-blur-sm mt-4">
              <h3 className="font-medium mb-3 text-white">Quick Summary</h3>
              <div className="text-sm text-white">
                <div className="flex justify-between mb-2">
                  <span>Total Due:</span>
                  <span className="font-medium">${stats.totalDues.toLocaleString()}</span>
                </div>
                <div className="flex justify-between mb-2">
                  <span>Collected:</span>
                  <span className="font-medium text-green-200">${stats.collectedDues.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Success Rate:</span>
                  <span className="font-medium text-blue-200">
                    {stats.totalDues ? Math.round((stats.collectedDues / stats.totalDues) * 100) : 0}%
                  </span>
                </div>
              </div>

              {/* Add progress bar */}
              <div className="mt-4">
                <div className="w-full bg-gray-700 rounded-full h-2">
                  <div
                    className="bg-gradient-to-r from-blue-400 to-green-400 h-2 rounded-full transition-all duration-500"
                    style={{ width: `${stats.totalDues ? Math.round((stats.collectedDues / stats.totalDues) * 100) : 0}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;