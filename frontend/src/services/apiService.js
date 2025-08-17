// src/services/apiService.js
import axios from 'axios';
import { useConfigStore } from '../store/configStore';

// Create a custom instance of axios with interceptors
const createApiClient = () => {
  const backendUrl = useConfigStore.getState().backendUrl;
  
  const apiClient = axios.create({
    baseURL: backendUrl,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  // Request interceptor - add auth token to all requests
  apiClient.interceptors.request.use(
    (config) => {
      const token = localStorage.getItem('token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    },
    (error) => {
      return Promise.reject(error);
    }
  );

  // Response interceptor - handle 401 Unauthorized errors
  apiClient.interceptors.response.use(
    (response) => {
      return response;
    },
    (error) => {
      // Handle token expiration or authentication errors
      if (error.response && error.response.status === 401) {
        console.log('Authentication error - clearing token');
        // Clear any stored auth data
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        
        // Redirect to login page
        window.location.href = '/login?expired=true';
      }
      return Promise.reject(error);
    }
  );

  return apiClient;
};

// Create and export the API client instance
const apiClient = createApiClient();

export default apiClient;