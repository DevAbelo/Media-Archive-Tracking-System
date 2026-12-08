import axios from "axios";
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 20000,
});
let token = null;
export function setToken(value) {
  token = value;
}
api.interceptors.request.use((config) => {
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (
      error.response?.status === 401 &&
      !error.config?.url?.endsWith("/auth/login")
    )
      window.dispatchEvent(new Event("archive:session-expired"));
    return Promise.reject(error);
  },
);
export const errorMessage = (e) =>
  e.response?.data?.message || e.message || "Something went wrong.";
export const bytes = (n) => {
  const v = Number(n || 0);
  return v >= 1e12
    ? (v / 1e12).toFixed(2) + " TB"
    : (v / 1e9).toFixed(1) + " GB";
};
export const date = (d) => (d ? String(d).slice(0, 10) : "Not specified");
