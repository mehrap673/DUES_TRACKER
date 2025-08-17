import { create } from 'zustand';

export const useConfigStore = create(() => ({
  backendUrl: import.meta.env.VITE_BACKEND_URL
}));


