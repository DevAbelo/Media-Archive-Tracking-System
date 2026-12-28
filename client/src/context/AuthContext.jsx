import { createContext, useContext, useEffect, useState } from "react";
import { api, setToken } from "../services/api";

const Auth = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    let active = true;

    const clear = () => {
      setToken(null);

      if (active) {
        setUser(null);
      }
    };

    window.addEventListener("archive:session-expired", clear);

    async function restoreSession() {
      if (!sessionStorage.getItem("archive_token")) {
        return;
      }

      try {
        const { data } = await api.get("/auth/me");

        if (active) {
          setUser(data);
        }
      } catch {
        clear();
      }
    }

    restoreSession();

    return () => {
      active = false;
      window.removeEventListener("archive:session-expired", clear);
    };
  }, []);

  async function login(email, password) {
    const { data } = await api.post("/auth/login", {
      email,
      password,
    });

    setToken(data.token);
    setUser(data.user);
  }

  async function logout() {
    try {
      await api.post("/auth/logout");
    } finally {
      setToken(null);
      setUser(null);
    }
  }

  return (
    <Auth.Provider value={{ user, login, logout }}>{children}</Auth.Provider>
  );
}

export const useAuth = () => useContext(Auth);
