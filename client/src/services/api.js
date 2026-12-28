import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 20000,
  withCredentials: true,
});

let csrfToken = null;
let csrfRequest = null;

async function getCsrfToken() {
  if (csrfToken) return csrfToken;

  // Reuse an in-flight request if multiple requests need CSRF at once.
  if (!csrfRequest) {
    csrfRequest = api
      .get("/auth/csrf")
      .then(({ data }) => {
        csrfToken = data.csrfToken;
        return csrfToken;
      })
      .finally(() => {
        csrfRequest = null;
      });
  }

  return csrfRequest;
}

export function updateCsrfToken(value) {
  csrfToken = value || null;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method || "get").toLowerCase();
  const requiresCsrf = !["get", "head", "options"].includes(method);

  if (requiresCsrf) {
    const token = await getCsrfToken();

    config.headers = config.headers || {};
    config.headers["X-CSRF-Token"] = token;
  }

  // Do not send an old Bearer token if one was previously set.
  if (config.headers?.Authorization) {
    delete config.headers.Authorization;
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
      updateCsrfToken(null);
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
