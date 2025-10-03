import React, { createContext, useContext, useEffect, useState } from "react";
import api from "../api/axios";

const AuthContext = createContext();

function parseJwt(token) {
  try {
    const payload = token.split(".")[1];
    const json = decodeURIComponent(
      atob(payload)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function buildValidationMessage(errBody) {
  if (!errBody) return "Unknown server error";
  if (errBody.title) {
    let msg = errBody.title;
    if (errBody.errors) {
      const parts = [];
      for (const k of Object.keys(errBody.errors)) {
        const v = errBody.errors[k];
        if (Array.isArray(v)) parts.push(`${k}: ${v.join(", ")}`);
        else parts.push(`${k}: ${JSON.stringify(v)}`);
      }
      msg += " — " + parts.join(" | ");
    }
    return msg;
  }
  return JSON.stringify(errBody);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  function applyToken(token) {
    if (!token) return;
    sessionStorage.setItem("accessToken", token);
    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  }

  useEffect(() => {
    (async () => {
      const token = sessionStorage.getItem("accessToken");
      if (!token) {
        setLoading(false);
        return;
      }

      applyToken(token);

      try {
        // 🔐 Pokušaj da dobavi podatke sa /Users/me — uvek je najtačnije
        const me = await api.get("/Users/me");
        setUser({
          ...me.data,
          role: me.data.role,
          roles: me.data.roles,
          claims: me.data.claims,
        });
      } catch (err) {
        console.warn("GET /Users/me failed, decoding token as fallback", err);

        const payload = parseJwt(token);
        console.log("Decoded JWT payload (fallback):", payload);

        if (payload) {
          setUser({
            id: payload.sub ? Number(payload.sub) : null,
            username: payload.name ?? payload.username ?? payload.email ?? "",
            role: payload.role,
            roles: payload.roles,
            claims: payload.claims,
          });
        } else {
          sessionStorage.removeItem("accessToken");
          delete api.defaults.headers.common["Authorization"];
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = async (emailOrUsername, password) => {
    try {
      const body = { emailOrUsername, password };
      console.log("Auth: POST /Auth/login payload:", body);

      const res = await api.post("/Auth/login", body);
      console.log("Auth login raw response:", res.status, res.data);

      const token =
        res?.data?.data ??
        res?.data?.Data ??
        res?.data?.token ??
        res?.data?.accessToken ??
        null;

      if (!token) {
        console.error("No token in response (login):", res.data);
        throw new Error("No token returned by server");
      }

      applyToken(token);

      try {
        const me = await api.get("/Users/me");
        console.log("Fetched user from /Users/me:", me.data);

        setUser({
          ...me.data,
          role: me.data.role,
          roles: me.data.roles,
          claims: me.data.claims,
        });

        return me.data;
      } catch (err) {
        console.warn("GET /Users/me failed, decoding token as fallback", err);

        const payload = parseJwt(token);
        console.log("Decoded JWT payload (fallback):", payload);

        const userFromToken = {
          id: payload?.sub ? Number(payload.sub) : null,
          username: payload?.name ?? payload?.username ?? payload?.email ?? "",
          role: payload?.role,
          roles: payload?.roles,
          claims: payload?.claims,
        };

        setUser(userFromToken);
        return userFromToken;
      }
    } catch (err) {
      console.error("Login failed raw error:", err);
      const body = err?.response?.data;
      const message = buildValidationMessage(body);
      alert("Login failed: " + message);
      throw err;
    }
  };

  const logout = async () => {
    sessionStorage.removeItem("accessToken");
    delete api.defaults.headers.common["Authorization"];
    setUser(null);
  };

  const register = async (username, email, password) => {
    const body = { username, email, password };
    await api.post("/Auth/register", body);
    return login(email, password);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, register, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
