import React, { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { Box, TextField, Button, Typography, Paper, Link } from "@mui/material";
import { useAuth } from "../auth/AuthProvider";

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [emailOrUsername, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(emailOrUsername, password);
      nav("/");
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 420, mx: "auto", mt: 10 }}>
      <Paper sx={{ p: 4 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Login
        </Typography>
        <Box
          component="form"
          onSubmit={submit}
          sx={{ display: "grid", gap: 2 }}
        >
          <TextField
            value={emailOrUsername}
            onChange={(e) => setEmail(e.target.value)}
            label="Email or username"
            required
          />
          <TextField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            label="Password"
            type="password"
            required
          />
          <Button type="submit" variant="contained" disabled={loading}>
            {loading ? "Signing in..." : "Login"}
          </Button>
        </Box>

        <Box
          sx={{
            mt: 2,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Typography variant="body2">No account?</Typography>
          <Link component={RouterLink} to="/register">
            Create one
          </Link>
        </Box>
      </Paper>
    </Box>
  );
}
