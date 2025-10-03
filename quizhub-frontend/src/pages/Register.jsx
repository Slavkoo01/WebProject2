import React, { useState } from "react";
import { useNavigate, Link as RouterLink } from "react-router-dom";
import {
  Container,
  Box,
  TextField,
  Button,
  Typography,
  Alert,
  Link,
  CircularProgress,
} from "@mui/material";
import api from "../api/axios";

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  function updateField(name, value) {
    setForm((s) => ({ ...s, [name]: value }));
  }

  function validate() {
    if (!form.email || !form.email.trim()) return "Email is required.";
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRe.test(form.email)) return "Enter a valid email.";
    if (!form.username || form.username.trim().length < 3)
      return "Username must be at least 3 characters.";
    if (!form.password || form.password.length < 6)
      return "Password must be at least 6 characters.";
    return null;
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const vErr = validate();
    if (vErr) {
      setError(vErr);
      return;
    }

    setLoading(true);
    try {
      const payload = {
        email: form.email.trim(),
        username: form.username.trim(),
        password: form.password,
      };

      const res = await api.post("/Auth/register", payload);
      const token = res?.data?.token;
      const message = res?.data?.message ?? "Registration successful";

      if (!token) {
        setError("Registration succeeded but no token was returned.");
        setLoading(false);
        return;
      }

      sessionStorage.setItem("token", token);
      setSuccessMsg(message);
      setTimeout(() => navigate("/"), 400);
    } catch (err) {
      console.error(err);
      const serverData = err?.response?.data;
      let msg = "Registration failed.";
      if (serverData) {
        msg =
          serverData.message ??
          serverData.error ??
          (typeof serverData === "string"
            ? serverData
            : JSON.stringify(serverData));
      } else {
        msg = err.message || String(err);
      }

      // mapiraj tipične poruke u user-friendly engleske
      if (/username/i.test(msg) && /exist/i.test(msg))
        msg = "This username is already taken.";
      if (/email/i.test(msg) && /exist|in use/i.test(msg))
        msg = "This email is already in use.";

      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Container maxWidth="sm" sx={{ mt: 10 }}>
      <Box
        sx={{
          p: 4,
          borderRadius: 2,
          boxShadow: 3,
          bgcolor: "background.paper",
        }}
      >
        <Typography variant="h6" sx={{ mb: 2 }}>
          Register
        </Typography>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {successMsg && (
          <Alert severity="success" sx={{ mb: 2 }}>
            {successMsg}
          </Alert>
        )}

        <Box component="form" onSubmit={onSubmit} noValidate>
          <TextField
            label="Email"
            type="email"
            required
            fullWidth
            margin="normal"
            value={form.email}
            onChange={(e) => updateField("email", e.target.value)}
            placeholder="user@example.com"
          />

          <TextField
            label="Username"
            required
            fullWidth
            margin="normal"
            value={form.username}
            onChange={(e) => updateField("username", e.target.value)}
            placeholder="your username"
          />

          <TextField
            label="Password"
            type="password"
            required
            fullWidth
            margin="normal"
            value={form.password}
            onChange={(e) => updateField("password", e.target.value)}
            placeholder="Choose a secure password"
          />

          <Box sx={{ display: "flex", alignItems: "center", gap: 2, mt: 3 }}>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={loading}
              startIcon={loading ? <CircularProgress size={18} /> : null}
            >
              {loading ? "Registering..." : "Register"}
            </Button>

            <Box sx={{ ml: "auto" }}>
              <Typography variant="body2">
                Already have an account?{" "}
                <Link component={RouterLink} to="/login" underline="hover">
                  Login
                </Link>
              </Typography>
            </Box>
          </Box>
        </Box>
      </Box>
    </Container>
  );
}
