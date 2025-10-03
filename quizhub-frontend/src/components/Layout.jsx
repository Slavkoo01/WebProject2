import React from "react";
import {
  AppBar,
  Toolbar,
  Typography,
  Box,
  Button,
  Container,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

function isAdmin(user) {
  if (!user || typeof user !== "object") return false;

  const role = user.role;
  const roles = user.roles;
  const claims = user.claims;

  if (typeof role === "string" && role.toLowerCase() === "admin") return true;

  if (Array.isArray(roles)) {
    if (
      roles.some((r) => typeof r === "string" && r.toLowerCase() === "admin")
    ) {
      return true;
    }
  }

  if (Array.isArray(claims)) {
    if (
      claims.some((c) => typeof c === "string" && c.toLowerCase() === "admin")
    ) {
      return true;
    }
  }

  return false;
}

export default function Layout({ children }) {
  const { user, logout, loading } = useAuth(); // 👈 Dodaj loading iz AuthProvider

  if (loading) return null; // 👈 Ne prikazuj ništa dok se auth ne učita

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar position="static" color="inherit" elevation={1}>
        <Container maxWidth="lg">
          <Toolbar
            disableGutters
            sx={{ display: "flex", justifyContent: "space-between" }}
          >
            <Typography
              component={RouterLink}
              to="/"
              variant="h6"
              sx={{ textDecoration: "none", color: "inherit", fontWeight: 700 }}
            >
              QuizHub
            </Typography>

            <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
              {user ? (
                <>
                  {isAdmin(user) && (
                    <Button
                      component={RouterLink}
                      to="/createroom"
                      size="small"
                    >
                      Create Room
                    </Button>
                  )}
                  <Button component={RouterLink} to="/rooms" size="small">
                    Room
                  </Button>
                  <Button component={RouterLink} to="/Users/me" size="small">
                    {user.username}
                  </Button>
                  <Button component={RouterLink} to="/history" size="small">
                    My results
                  </Button>
                  <Button onClick={logout} color="error" size="small">
                    Logout
                  </Button>
                </>
              ) : (
                <Button component={RouterLink} to="/login" size="small">
                  Login
                </Button>
              )}
            </Box>
          </Toolbar>
        </Container>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 3 }}>
        {children}
      </Container>
    </Box>
  );
}
