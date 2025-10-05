// src/api/axios.js
import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL, // važno: '/api' uključen
  // withCredentials: true, // ne treba za Bearer token; koristi se sa cookie-based auth
});

// Ako ima token u sessionStorage, odmah ga postavi kao default header
const token = sessionStorage.getItem("accessToken");
if (token) {
  api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
}

// Optional: interceptor -> log request for debugging
api.interceptors.request.use((config) => {
  // console.log("API request:", config.method, config.url, "auth:", config.headers.Authorization);
  return config;
});

export default api;
