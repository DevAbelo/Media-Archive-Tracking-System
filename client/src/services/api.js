import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 20000,
});

let token = sessionStorage.getItem("archive_token");

export function setToken(value) {
  token = value;

  if (value) {
    sessionStorage.setItem("archive_token", value);
  } else {
    sessionStorage.removeItem("archive_token");
  }
}

api.interceptors.request.use((config) => {
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      !error.config?.url?.endsWith("/auth/login")
    ) {
      window.dispatchEvent(new Event("archive:session-expired"));
    }

    return Promise.reject(error);
  },
);

export const errorMessage = (error) =>
  error.response?.data?.message || error.message || "Something went wrong.";

export const bytes = (n) => {
  const value = Number(n || 0);

  return value >= 1e12
    ? (value / 1e12).toFixed(2) + " TB"
    : (value / 1e9).toFixed(1) + " GB";
};
