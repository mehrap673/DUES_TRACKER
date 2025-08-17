// components/Layout/Sidebar.jsx
import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Users, Clock, MessageSquare, Menu, LogOut, ChevronLeft, ChevronRight, User } from 'lucide-react';

const Sidebar = () => {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [userData, setUserData] = useState(null);

  // Load user data from localStorage
  useEffect(() => {
    const userString = localStorage.getItem('user');
    if (userString) {
      try {
        const parsedUser = JSON.parse(userString);
        setUserData(parsedUser);
      } catch (error) {
        console.error('Error parsing user data:', error);
      }
    }
  }, []);

  // Check if screen is mobile
  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth < 768) {
        setIsOpen(false);
      }
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);

    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  const toggleSidebar = () => {
    setIsOpen(!isOpen);
  };

  const isActiveRoute = (path) => {
    return location.pathname === path;
  };

  const handleLogout = () => {
    // Remove both token and user data from localStorage
    localStorage.removeItem('user');
    localStorage.removeItem('token');

    // Force a page reload to reset the application state
    window.location.href = '/login';
  };

  // For mobile - render overlay if sidebar is open
  if (isMobile) {
    return (
      <>
        <div className={`fixed z-20 top-0 left-0 h-full bg-gradient-to-b from-blue-900 to-indigo-800 shadow-xl transform transition-transform duration-300 ease-in-out ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex flex-col h-full w-72">
            <SidebarContent
              isOpen={true}
              isActiveRoute={isActiveRoute}
              handleLogout={handleLogout}
              toggleSidebar={toggleSidebar}
              isMobile={true}
              userData={userData}
            />
          </div>
        </div>

        {/* Mobile toggle button */}
        <button
          onClick={toggleSidebar}
          className="fixed z-30 bottom-6 left-6 p-4 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg hover:shadow-xl hover:from-blue-700 hover:to-indigo-700 focus:outline-none transition-all duration-300 transform hover:scale-105"
        >
          <Menu size={24} />
        </button>

        {/* Overlay when sidebar is open on mobile */}
        {isOpen && (
          <div
            className="fixed inset-0 bg-black bg-opacity-40 backdrop-blur-sm z-10 transition-all duration-300"
            onClick={toggleSidebar}
          />
        )}
      </>
    );
  }

  // Desktop version
  return (
    <div className={`relative h-full ${isOpen ? 'w-72' : 'w-20'} bg-gradient-to-b from-blue-900 to-indigo-800 text-white transition-all duration-300 ease-in-out flex flex-col shadow-xl`}>
      <SidebarContent
        isOpen={isOpen}
        isActiveRoute={isActiveRoute}
        handleLogout={handleLogout}
        toggleSidebar={toggleSidebar}
        isMobile={false}
        userData={userData}
      />
    </div>
  );
};

// Extracted sidebar content component
const SidebarContent = ({ isOpen, isActiveRoute, handleLogout, toggleSidebar, isMobile, userData }) => {
  return (
    <>
      <div className="p-6 max-h-screen flex items-center justify-between border-b border-blue-700/50">
        {isOpen && (
          <div className="flex items-center ">
            <h3 className="text-2xl font-bold text-white">Dues Tracker</h3>
          </div>
        )}
        <button
          onClick={toggleSidebar}
          className="p-2 rounded-full bg-blue-800/50 hover:bg-blue-700/70 focus:outline-none transition-all duration-200 flex items-center justify-center ml-auto"
          aria-label="Toggle sidebar"
        >
          {isMobile ? <ChevronLeft size={18} /> : (isOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />)}
        </button>
      </div>



      <div className="flex-1 py-6 overflow-y-auto">
        <nav className="space-y-2 px-4 text-white">
          <NavItem
            to="/chatbot"
            icon={<MessageSquare size={20} className="flex-shrink-0" />}
            label="Chatbot"
            isActive={isActiveRoute('/chatbot')}
            isOpen={isOpen}
          />
          <NavItem
            to="/dashboard"
            icon={<Home size={20} className="flex-shrink-0" />}
            label="Dashboard"
            isActive={isActiveRoute('/dashboard')}
            isOpen={isOpen}
          />
          <NavItem
            to="/clients"
            icon={<Users size={20} className="flex-shrink-0" />}
            label="Clients"
            isActive={isActiveRoute('/clients')}
            isOpen={isOpen}
          />
          <NavItem
            to="/history"
            icon={<Clock size={20} className="flex-shrink-0" />}
            label="History"
            isActive={isActiveRoute('/history')}
            isOpen={isOpen}
          />
        </nav>
      </div>

      {/* User Profile Section */}
      {userData && (
        <div className={`p-4 border-y border-blue-700/30 ${isOpen ? '' : 'flex justify-center'}`}>
          <div className={`flex ${isOpen ? 'items-start' : 'flex-col items-center'} space-x-3`}>
            {userData.picture ? (
              <img
                src={userData.picture}
                alt="Profile"
                className="w-12 h-12 rounded-full border-2 border-blue-400"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-blue-700 flex items-center justify-center">
                <User size={24} />
              </div>
            )}

            {isOpen && (
              <div className="flex flex-col overflow-hidden">
                <span className="font-medium text-white truncate">{userData.name}</span>
                <span className="text-xs text-blue-200 truncate">{userData.email}</span>
                <Link to="/profile" className="text-xs text-blue-300 hover:text-blue-100 mt-1">
                  View Profile
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="p-4 border-t border-blue-700/30">
        <button
          onClick={handleLogout}
          className={`flex items-center justify-center w-full py-3 px-4 bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 rounded-xl shadow-md hover:shadow-lg text-white font-medium transition-all duration-200 transform hover:translate-y-px ${isOpen ? '' : 'p-3'}`}
        >
          {isOpen ? (
            <>
              <LogOut size={18} className="mr-2" /> Logout
            </>
          ) : (
            <LogOut size={18} />
          )}
        </button>
      </div>
    </>
  );
};

// NavItem component for cleaner code
const NavItem = ({ to, icon, label, isActive, isOpen }) => {
  return (
    <Link
      to={to}
      className={`flex items-center p-3  rounded-xl transition-all duration-200 ${isActive
        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md'
        : 'text-blue-100 hover:bg-blue-800/50 hover:text-white'
        } ${isOpen ? '' : 'justify-center'}`}
    >
      <div className={`${isActive ? 'bg-white/20' : ''} p-1 rounded-lg`}>
        {icon}
      </div>
      {isOpen && <span className="ml-3 font-medium">{label}</span>}

      {/* Active indicator */}
      {isActive && !isOpen && (
        <span className="absolute left-0 w-1 h-10 bg-white rounded-r-full"></span>
      )}
    </Link>
  );
};

export default Sidebar;