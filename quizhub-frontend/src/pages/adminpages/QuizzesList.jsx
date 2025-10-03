import React, { useEffect, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Button,
  Stack,
  CircularProgress,
  Chip,
  List,
  ListItem,
  ListItemText,
} from "@mui/material";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import api from "../../api/axios";

function authHeaders() {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const difficultyMap = { 1: "Easy", 2: "Medium", 3: "Hard" };
const categoryMap = {
  1: "Programming",
  2: "History",
  3: "Geography",
  4: "Literature",
  5: "Art",
  6: "Music",
  7: "Sports",
  8: "Movies",
};

// utility: extract category names (array) - tolerant to many shapes
function getQuizCategories(q) {
  const results = new Set();
  if (!q) return [];

  const candArrays = [q.Categories, q.categories, q.Categorys, q.categorys];
  for (const arr of candArrays) {
    if (!arr) continue;
    if (Array.isArray(arr)) {
      for (const it of arr) {
        if (!it) continue;
        if (typeof it === "number") {
          if (categoryMap[it]) results.add(categoryMap[it]);
          else results.add(String(it));
        } else if (typeof it === "string") {
          const s = it.trim();
          const n = Number(s);
          if (!Number.isNaN(n) && categoryMap[n]) results.add(categoryMap[n]);
          else results.add(s);
        } else if (typeof it === "object") {
          const v = it.category ?? it.Category ?? it.value;
          if (v == null) continue;
          if (typeof v === "number") {
            if (categoryMap[v]) results.add(categoryMap[v]);
            else results.add(String(v));
          } else {
            const s = String(v).trim();
            const n = Number(s);
            if (!Number.isNaN(n) && categoryMap[n]) results.add(categoryMap[n]);
            else results.add(s);
          }
        }
      }
      if (results.size > 0) return Array.from(results);
    }
  }

  // fallback to single fields
  const singleCandidates = [q.category, q.categoryName, q.tag, q.tags];
  for (const cand of singleCandidates) {
    if (!cand) continue;
    if (Array.isArray(cand)) {
      for (const t of cand) results.add(String(t));
      if (results.size > 0) return Array.from(results);
    } else results.add(String(cand));
  }

  return Array.from(results);
}

export default function QuizzesList() {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function load() {
    setLoading(true);
    try {
      const res = await api.get("/Quiz", { headers: authHeaders() });
      const payload = res?.data ?? res;
      let items = [];
      if (Array.isArray(payload)) items = payload;
      else if (Array.isArray(payload.data)) items = payload.data;
      else if (Array.isArray(payload.items)) items = payload.items;
      else if (Array.isArray(payload.quizzes)) items = payload.quizzes;
      else if (Array.isArray(payload.result)) items = payload.result;
      else items = [];
      setQuizzes(items);
    } catch (e) {
      console.error("Failed loading quizzes:", e);
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDelete(id) {
    if (!window.confirm("Obrisati kviz?")) return;
    try {
      await api.delete(`/Quiz/delete/${id}`, { headers: authHeaders() });
      await load();
    } catch (err) {
      console.error(err);
      alert("Error deleting quiz.");
    }
  }

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 3 }}>
        <Typography variant="h5">Quiz management</Typography>
        <Stack direction="row" spacing={1}>
          <Button component={RouterLink} to="/Users/me" variant="outlined">
            Back to profile
          </Button>
          <Button component={RouterLink} to="/quiz/new" variant="contained">
            New Quiz
          </Button>
        </Stack>
      </Box>

      {loading ? (
        <Box sx={{ textAlign: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <Stack spacing={2}>
          {quizzes.length === 0 && (
            <Paper sx={{ p: 2 }}>No quizzes found.</Paper>
          )}

          {quizzes.map((q) => {
            const cats = getQuizCategories(q);
            return (
              <Paper
                key={q.id ?? `${q.title ?? "quiz"}-${Math.random()}`}
                sx={{ p: 2 }}
              >
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 2,
                  }}
                >
                  {/* Left: info */}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="subtitle1" noWrap>
                      {q.title || q.name || `Quiz ${q.id ?? ""}`}
                    </Typography>

                    {q.description ? (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mt: 0.5 }}
                        noWrap
                      >
                        {q.description}
                      </Typography>
                    ) : null}

                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ mt: 1, flexWrap: "wrap" }}
                    >
                      {q.numberOfQuestions != null && (
                        <Chip
                          label={`Questions: ${q.numberOfQuestions}`}
                          size="small"
                        />
                      )}
                      {q.difficulty != null && (
                        <Chip
                          label={`Difficulty: ${
                            difficultyMap[q.difficulty] ?? q.difficulty
                          }`}
                          size="small"
                        />
                      )}
                      {/* render all categories */}
                      {cats.length > 0 ? (
                        <Chip
                          label={`Category: ${cats.join(", ")}`}
                          size="small"
                        />
                      ) : null}

                      {q.timeLimit ? (
                        <Chip label={`Time: ${q.timeLimit}`} size="small" />
                      ) : null}
                    </Stack>

                    {/* optionally show extra details (collapsed list) */}
                    {Array.isArray(q.tags) && q.tags.length > 0 && (
                      <List dense sx={{ mt: 1, display: "inline-block" }}>
                        {q.tags.slice(0, 5).map((t, idx) => (
                          <ListItem key={idx} disablePadding>
                            <ListItemText
                              primary={t}
                              sx={{
                                "& .MuiListItemText-primary": { fontSize: 12 },
                              }}
                            />
                          </ListItem>
                        ))}
                      </List>
                    )}
                  </Box>

                  {/* Right: actions */}
                  <Stack
                    spacing={1}
                    sx={{ minWidth: 140, alignItems: "flex-end" }}
                  >
                    <Button
                      variant="outlined"
                      fullWidth
                      onClick={() => navigate(`/quiz/edit/${q.id}`)}
                      disabled={!q.id}
                    >
                      Edit
                    </Button>

                    <Button
                      variant="contained"
                      color="error"
                      fullWidth
                      onClick={() => handleDelete(q.id)}
                      disabled={!q.id}
                    >
                      Delete
                    </Button>

                    <Button
                      variant="text"
                      fullWidth
                      onClick={() => navigate(`/quiz/${q.id}/questions`)}
                      disabled={!q.id}
                    >
                      Questions
                    </Button>
                  </Stack>
                </Box>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
