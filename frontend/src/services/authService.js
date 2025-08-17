// src/services/authService.js
import axios from 'axios';
import { jwtDecode } from 'jwt-decode';
import { useConfigStore } from '../store/configStore';

// Create axios instance for auth requests
const createAuthApi = () => {
  const backendUrl = useConfigStore.getState().backendUrl;
  
  const api = axios.create({
    baseURL: backendUrl,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  // Add interceptor to handle 401 errors globally
  api.interceptors.response.use(
    (response) => response,
    (error) => {
      // Only handle 401 errors that aren't from the login endpoint
      if (error.response && 
          error.response.status === 401 && 
          !error.config.url.includes('/login')) {
        // Clear auth data but don't trigger a page refresh
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        
        // We'll let the application handle redirect through React Router
        // This prevents refresh loops
        return Promise.reject({ ...error, isAuthError: true });
      }
      return Promise.reject(error);
    }
  );

  // Add authorization header to requests if token exists
  api.interceptors.request.use(
    (config) => {
      const token = localStorage.getItem('token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    },
    (error) => Promise.reject(error)
  );

  return api;
};

// Initialize the API
const authApi = createAuthApi();

// Authentication service
const authService = {
  // Check if user is authenticated and token is valid
  isAuthenticated: () => {
    const token = localStorage.getItem('token');
    if (!token) return false;

    try {
      const decodedToken = jwtDecode(token);
      const currentTime = Date.now() / 1000;
      
      // Check if token has expired
      return decodedToken.exp > currentTime;
    } catch (error) {
      console.error('Invalid token:', error);
      return false;
    }
  },

  // Get current user data
  getCurrentUser: () => {
    const userStr = localStorage.getItem('user');
    if (!userStr) return null;
    
    try {
      return JSON.parse(userStr);
    } catch (error) {
      console.error('Error parsing user data:', error);
      localStorage.removeItem('user');
      return null;
    }
  },

  // Set authentication data
  setAuthData: (token, user) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    
    // Dispatch a custom event so other tabs can be notified
    window.dispatchEvent(new Event('auth-change'));
    
    return { token, user };
  },

  // Clear authentication data
  clearAuthData: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    
    // Dispatch a custom event so other tabs can be notified
    window.dispatchEvent(new Event('auth-change'));
  },

  // Login user
  login: async (email, password) => {
    try {
      const response = await authApi.post('/api/users/login', { email, password });
      
      if (response.data.token) {
        authService.setAuthData(response.data.token, response.data.user);
      }
      
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Register user
  register: async (userData) => {
    try {
      const response = await authApi.post('/api/users/register', userData);
      
      if (response.data.token) {
        authService.setAuthData(response.data.token, response.data.user);
      }
      
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Logout user (without page refresh)
  logout: () => {
    authService.clearAuthData();
  },

  // Google authentication
  googleAuth: () => {
    const backendUrl = useConfigStore.getState().backendUrl;
    window.location.href = `${backendUrl}/api/auth/google`;
  },

  // Check token validity (without refreshing page on failure)
  checkToken: async () => {
    if (!authService.isAuthenticated()) {
      authService.clearAuthData();
      return false;
    }
    return true;
  },
  
  // Handle OAuth success (used by AuthSuccessHandler)
  handleOAuthSuccess: (token, userData) => {
    if (!token || !userData) return false;
    
    try {
      // Validate token before storing
      const decodedToken = jwtDecode(token);
      const currentTime = Date.now() / 1000;
      
      // Check if token has expired
      if (decodedToken.exp <= currentTime) {
        throw new Error('Token has already expired');
      }
      
      // Store data
      authService.setAuthData(token, userData);
      return true;
    } catch (error) {
      console.error('OAuth auth error:', error);
      return false;
    }
  }
};

// Export the service and the API for direct access
export { authService, authApi };