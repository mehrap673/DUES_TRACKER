import React, { useContext } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../../App'; // Import the auth context

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading } = useContext(AuthContext);
  const location = useLocation();
  
  // If still loading auth state, show a simple loading indicator
  if (loading) {
    return <div className="w-full h-full flex items-center justify-center">Verifying authentication...</div>;
  }
  
  // If not authenticated, redirect to login with the intended destination
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  
  // If authenticated, render the protected component
  return children;
};

export default ProtectedRoute;