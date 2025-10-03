import React, { useEffect, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  MenuItem,
  Select,
  InputLabel,
  FormControl,
} from "@mui/material";
import { useNavigate } from "react-router-dom";
import api from "../../api/axios"; // your axios instance

function authHeaders() {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export default function CreateRoom({ onCreated }) {
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [quizzes, setQuizzes] = useState([]);
  const [selectedQuizId, setSelectedQuizId] = useState("");
  const [selectedQuizTitle, setSelectedQuizTitle] = useState("");
  const [startAt, setStartAt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchQuizzes();
  }, []);

  async function fetchQuizzes() {
    try {
      const res = await api.get("/Quiz", { headers: authHeaders() });
      const list = res?.data?.data ?? [];
      setQuizzes(list);
      if (list.length > 0) {
        setSelectedQuizId(list[0].id);
        setSelectedQuizTitle(list[0].title);
      }
    } catch (err) {
      console.error("Failed to load quizzes", err);
      setError("Could not fetch quizzes.");
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    if (!name || !selectedQuizId) {
      setError("Please enter a room name and select a quiz.");
      return;
    }
    setLoading(true);
    try {
      const payload = {
        name,
        quizId: selectedQuizId,
        quizTitle: selectedQuizTitle,
        startAt: startAt ? new Date(startAt).toISOString() : null,
      };

      const res = await api.post("/Rooms", payload, {
        headers: authHeaders(),
      });
      const created = res?.data;

      if (onCreated) {
        try {
          onCreated(created);
        } catch {
          /* ignore parent errors */
        }
      }

      navigate("/rooms");
    } catch (err) {
      console.error(err);
      setError(
        err?.response?.data?.message ??
          "An error occurred while creating the room."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Box sx={{ maxWidth: 520, mx: "auto", mt: 8 }}>
      <Paper sx={{ p: 4 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Create New Room
        </Typography>

        <Box
          component="form"
          onSubmit={handleCreate}
          sx={{ display: "grid", gap: 2 }}
        >
          <TextField
            label="Room name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            fullWidth
          />

          <FormControl fullWidth>
            <InputLabel id="quiz-label">Quiz</InputLabel>
            <Select
              labelId="quiz-label"
              value={selectedQuizId || ""}
              label="Quiz"
              onChange={(e) => {
                const id = Number(e.target.value);
                setSelectedQuizId(id);
                const found = quizzes.find((q) => q.id === id);
                setSelectedQuizTitle(found?.title ?? "");
              }}
              required
            >
              {quizzes.map((q) => (
                <MenuItem key={q.id} value={q.id}>
                  {q.title} ({q.numberOfQuestions} questions)
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Start time"
            type="datetime-local"
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            InputLabelProps={{ shrink: true }}
            fullWidth
          />
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            Leave empty to make the room active immediately.
          </Typography>

          {error && (
            <Typography color="error" variant="body2">
              {error}
            </Typography>
          )}

          <Box sx={{ display: "flex", gap: 2 }}>
            <Button type="submit" variant="contained" disabled={loading}>
              {loading ? "Creating..." : "Create room"}
            </Button>
            <Button
              type="button"
              variant="outlined"
              onClick={() => {
                setName("");
                if (quizzes.length > 0) {
                  setSelectedQuizId(quizzes[0].id);
                  setSelectedQuizTitle(quizzes[0].title);
                }
                setStartAt("");
              }}
            >
              Reset
            </Button>
          </Box>
        </Box>
      </Paper>
    </Box>
  );
}
