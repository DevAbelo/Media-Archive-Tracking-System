import { createContext, useContext, useEffect, useState } from "react";

import { api, updateCsrfToken } from "../services/api";

const Auth = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    function clearSession() {
      updateCsrfToken(null);

      if (active) {
        setUser(null);
      }
    }

    window.addEventListener("archive:session-expired", clearSession);

    async function restoreSession() {
      try {
        const { data } = await api.get("/auth/me");

        if (active) {
          setUser(data);
        }
      } catch {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      active = false;

      window.removeEventListener("archive:session-expired", clearSession);
    };
  }, []);

  async function login(email, password) {
    const { data } = await api.post("/auth/login", {
      email,
      password,
    });

    updateCsrfToken(data.csrfToken);
    setUser(data.user);
  }

  async function logout() {
    try {
      await api.post("/auth/logout");
    } finally {
      updateCsrfToken(null);
      setUser(null);
    }
  }

  return (
    <Auth.Provider
      value={{
        user,
        loading,
        login,
        logout,
      }}
    >
      {children}
    </Auth.Provider>
  );
}

export const useAuth = () => useContext(Auth);
