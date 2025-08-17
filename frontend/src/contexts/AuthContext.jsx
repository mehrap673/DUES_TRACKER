import { createContext, useContext, useState, useEffect } from "react";
import { toast } from "react-toastify";
import 'react-toastify/dist/ReactToastify.css';

export const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedUser = localStorage.getItem("duesTrackerUser");
    if (storedUser) {
      setCurrentUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  const login = (email, password) => {
    if (email === "demo@example.com" && password === "password") {
      const user = { id: "1", email, name: "Demo User" };
      setCurrentUser(user);
      localStorage.setItem("duesTrackerUser", JSON.stringify(user));
      toast.success("Login successful!");
      return true;
    } else {
      toast.error("Invalid email or password");
      return false;
    }
  };

  const signup = (name, email, password) => {
    const user = { id: Date.now().toString(), email, name };
    setCurrentUser(user);
    localStorage.setItem("duesTrackerUser", JSON.stringify(user));
    toast.success("Signup successful!");
    return true;
  };

  const logout = () => {
    setCurrentUser(null);
    localStorage.removeItem("duesTrackerUser");
    toast.info("Logged out successfully");
  };

  const value = {
    currentUser,
    login,
    signup,
    logout,
    loading,
  };

  return <AuthContext.Provider value={value}>{!loading && children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
