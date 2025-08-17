import React, { useState, useEffect, createContext } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Auth/Login';
import Register from './components/Auth/Register';
import Dashboard from './components/Dashboard/Dashboard';
import ClientDetails from './components/Clients/ClientDetails';
import History from './components/History/History';
import Chatbot from './components/Chat/Chatbot';
import Sidebar from './components/Layout/Siderbar';
import ProtectedRoute from './components/Auth/ProtectedRoute';
import Clients from './components/Clients/Clients';
import AuthSuccessHandler from './components/Auth/AuthSuccessHandler';
import { authService } from './services/authService';

// Create an auth context to share authentication state
export const AuthContext = createContext({
  isAuthenticated: false,
  user: null,
  loading: true,
  logout: () => {},
  setAuth: () => {}
});

function App() {
  const [authState, setAuthState] = useState({
    isAuthenticated: false,
    user: null,
    loading: true
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Function to update auth state
  const setAuth = (isAuthenticated, user) => {
    setAuthState({
      isAuthenticated,
      user,
      loading: false
    });
  };

  // Handle logout
  const logout = () => {
    authService.logout();
    setAuth(false, null);
  };

  useEffect(() => {
    // Check authentication status only once on initial load
    const checkAuth = async () => {
      try {
        const isValid = await authService.checkToken();
        
        if (isValid) {
          const currentUser = authService.getCurrentUser();
          setAuth(true, currentUser);
        } else {
          setAuth(false, null);
        }
      } catch (error) {
        console.error("Authentication check error:", error);
        setAuth(false, null);
      }
    };
    
    checkAuth();
    
    // Listen for auth changes (from other components or tabs)
    const handleAuthChange = () => {
      const isAuthenticated = authService.isAuthenticated();
      const user = authService.getCurrentUser();
      setAuth(isAuthenticated, user);
    };
    
    // Set up event listeners for auth changes
    window.addEventListener('auth-change', handleAuthChange);
    
    return () => {
      window.removeEventListener('auth-change', handleAuthChange);
    };
  }, []);

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };
  
  // Show loading state while checking authentication
  if (authState.loading) {
    return <div className="w-screen h-screen flex items-center justify-center">Loading...</div>;
  }

  // Create the auth context value
  const authContextValue = {
    ...authState,
    logout,
    setAuth
  };

  return (
    <AuthContext.Provider value={authContextValue}>
      <Router>
        <div className="w-screen flex mx-auto h-screen bg-gray-100">
          {authState.isAuthenticated && (
            <Sidebar 
              isOpen={sidebarOpen} 
              toggleSidebar={toggleSidebar} 
              logout={logout} 
            />
          )}
          <div className={`flex-1 ${authState.isAuthenticated ? 'transition-all duration-300' : ''}`}>
            <Routes>
              <Route path="/login" element={
                authState.isAuthenticated ? <Navigate to="/dashboard" replace /> : <Login />
              } />
              <Route path="/register" element={
                authState.isAuthenticated ? <Navigate to="/dashboard" replace /> : <Register />
              } />
              <Route path="/auth/success" element={<AuthSuccessHandler />} />
              <Route path="/dashboard" element={
                <ProtectedRoute>
                  <Dashboard user={authState.user} />
                </ProtectedRoute>
              } />
              <Route path="/clients" element={
                <ProtectedRoute>
                  <Clients />
                </ProtectedRoute>
              } />
              <Route path="/clients/:id" element={
                <ProtectedRoute>
                  <ClientDetails />
                </ProtectedRoute>
              } />
              <Route path="/history" element={
                <ProtectedRoute>
                  <History />
                </ProtectedRoute>
              } />
              <Route path="/chatbot" element={
                <ProtectedRoute>
                  <Chatbot />
                </ProtectedRoute>
              } />
              <Route path="/" element={
                authState.isAuthenticated ? (
                  <Navigate to="/chatbot" replace />
                ) : (
                  <Navigate to="/login" replace />
                )
              } />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </div>
      </Router>
    </AuthContext.Provider>
  );
}

export default App;