import React from "react";
import {
  Box,
  Button,
  Container,
  Typography,
  Stack,
  Paper,
  Divider,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

function isAdmin(user) {
  if (!user || typeof user !== "object") return false;
  const role = (user.role ?? "").toString().toLowerCase();
  if (role === "admin") return true;
  const roles = (user.roles ?? []).map(r => (r ?? "").toString().toLowerCase());
  const claims = (user.claims ?? []).map(c => (c ?? "").toString().toLowerCase());
  return roles.includes("admin") || claims.includes("admin");
}

export default function Layout({ children }) {
  const { user, logout, loading } = useAuth();
  if (loading) return null;

  // gradient used in the screenshot
  const gradient =
    "linear-gradient(90deg, #17377F 0%, #0080FF 60%, #2B6FBC 100%)";

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", color: "text.primary" }}>
      {/* Pill Navbar */}
      <Box
        sx={{
          position: "sticky",
          top: 16,
          zIndex: 1200,
          display: "flex",
          justifyContent: "center",
          px: 2,
        }}
      >
        <Box
          sx={{
            width: "100%",
            maxWidth: 1155,
            px: 2.5,
            py: 1.25,
            mb: 1,
            borderRadius: 9999, // pill
            background: gradient,
            border: (t) => `0px solid ${t.palette.divider}`,
            boxShadow:
              "0 10px 24px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)",
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
            <Typography
              component={RouterLink}
              to="/"
              sx={{
                color: "#fff",
                textDecoration: "none",
                fontWeight: 800,
                letterSpacing: 1,
                fontSize: 18,
              }}
            >
              Quizzes
            </Typography>

            <Stack direction="row" spacing={1.5} alignItems="center">
              {user ? (
                <>
                  {isAdmin(user) && (
                    <Button
                      component={RouterLink}
                      to="/createroom"
                      size="small"
                      variant="contained"
                      sx={{
                        bgcolor: '#199c47ff',        // accent-green
                        color: '#FFFFFF',          // text-main
                        textTransform: 'none',
                        '&:hover': { bgcolor: '#127235' }, // a bit darker on hover
                       }}
                    >
                      Create Room
                    </Button>

                  )}
                  <Button component={RouterLink} to="/rooms" size="small" sx={{ color: "#fff" }}>
                    Room
                  </Button>
                  <Button component={RouterLink} to="/Users/me" size="small" sx={{ color: "#fff" }}>
                    {user.username}
                  </Button>
                  <Button component={RouterLink} to="/history" size="small" sx={{ color: "#fff" }}>
                    My results
                  </Button>
                  <Button onClick={logout} size="small" color="error" variant="contained">
                    Logout
                  </Button>
                </>
              ) : (
                <Button
                  component={RouterLink}
                  to="/login"
                  size="small"
                  variant="contained"
                  color="success"
                  sx={{ color: "#fff" }}
                >
                  Login
                </Button>
              )}
            </Stack>
          </Stack>
        </Box>
      </Box>

      {/* Main content area */}
      <Container maxWidth="lg" sx={{ py: 4 }}>
        {/* Outer “card” wrapper to match the screenshot’s boxed sections */}
        <Paper sx={{ p: 3 }}>
          {children}
        </Paper>
      </Container>

      <Container maxWidth="lg" sx={{ pb: 4 }}>
        <Paper sx={{ p: 2, bgcolor: "background.default", borderRadius: 12 }}>
          <Typography variant="body2" color="text.secondary" align="center">
            © {new Date().getFullYear()} QuizHub
          </Typography>
        </Paper>
      </Container>
    </Box>
  );
}
