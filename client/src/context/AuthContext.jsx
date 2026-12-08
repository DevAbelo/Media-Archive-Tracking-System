import { createContext, useContext, useEffect, useState } from "react";
import { api, setToken } from "../services/api";
const Auth = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  useEffect(() => {
    const clear = () => {
      setUser(null);
      setToken(null);
    };
    window.addEventListener("archive:session-expired", clear);
    return () => window.removeEventListener("archive:session-expired", clear);
  }, []);
  async function login(email, password) {
    const { data } = await api.post("/auth/login", { email, password });
    setToken(data.token);
    setUser(data.user);
  }
  async function logout() {
    await api.post("/auth/logout");
    setToken(null);
    setUser(null);
  }
  return (
    <Auth.Provider value={{ user, login, logout }}>{children}</Auth.Provider>
  );
}
export const useAuth = () => useContext(Auth);
