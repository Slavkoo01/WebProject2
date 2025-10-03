import React, { useEffect, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  List,
  ListItem,
  ListItemText,
  Button,
  CircularProgress,
  Alert,
} from "@mui/material";
import api from "../api/axios";
import { useAuth } from "../auth/AuthProvider";

function authHeaders() {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export default function History() {
  const { user } = useAuth();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    api
      .get("/QuizAttempt/history", { headers: authHeaders() })
      .then((res) => {
        const data = res?.data?.data ?? res?.data ?? [];
        setHistory(Array.isArray(data) ? data : []);
        setError(null);
      })
      .catch((err) => {
        console.error(err);
        setError("Something went wrong loading history.");
      })
      .finally(() => setLoading(false));
  }, [user]);

  if (loading)
    return (
      <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
        <CircularProgress />
      </Box>
    );
  if (error)
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">{error}</Alert>
      </Box>
    );

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h5" gutterBottom>
        My results
      </Typography>

      {history.length === 0 ? (
        <Typography color="text.secondary">
          You have no saved results yet.
        </Typography>
      ) : (
        <Paper>
          <List>
            {history.map((item) => (
              <ListItem key={item.attemptId} divider>
                <ListItemText
                  primary={item.quizTitle}
                  secondary={`${new Date(
                    item.completedAt
                  ).toLocaleString()} • ${
                    item.percentage?.toFixed?.(2) ?? item.percentage
                  }% • ${item.score} points`}
                />
                <Button
                  variant="contained"
                  size="small"
                  href={`/QuizAttempt/attempt/${item.attemptId}`}
                >
                  View details
                </Button>
              </ListItem>
            ))}
          </List>
        </Paper>
      )}
    </Box>
  );
}
