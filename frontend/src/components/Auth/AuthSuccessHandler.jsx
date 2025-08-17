// src/components/AuthSuccessHandler.jsx
import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { authService } from '../../services/authService';

const AuthSuccessHandler = () => {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Parse query parameters
    const queryParams = new URLSearchParams(location.search);
    const token = queryParams.get('token');
    const encodedUserData = queryParams.get('userData');
    
    if (token && encodedUserData) {
      try {
        // Decode the base64 user data using browser APIs instead of Buffer
        const decodedString = atob(encodedUserData);
        const decodedUserData = JSON.parse(decodedString);
        
        // Handle the successful OAuth login
        const success = authService.handleOAuthSuccess(token, decodedUserData);
        
        if (success) {
          // Redirect to dashboard or home page
          navigate('/dashboard');
        } else {
          // Handle authentication failure
          navigate('/login?error=auth_failed');
        }
      } catch (error) {
        console.error('Error processing authentication:', error);
        navigate('/login?error=processing_error');
      }
    } else {
      // Missing token or user data
      navigate('/login?error=missing_auth_data');
    }
  }, [navigate, location]);

  // Show loading state while processing
  return <div>Processing authentication...</div>;
};

export default AuthSuccessHandler;