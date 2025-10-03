import React, { useEffect, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Button,
  Stack,
  CircularProgress,
  List,
  ListItem,
  ListItemText,
} from "@mui/material";
import {
  Link as RouterLink,
  useParams,
  useNavigate,
  useLocation,
} from "react-router-dom";
import api from "../../api/axios";

function authHeaders() {
  const t = sessionStorage.getItem("token");
  return t ? { Authorization: `Bearer ${t}` } : {};
}

const typeMap = {
  1: "One Correct",
  2: "Multiple Correct",
  3: "True/False",
  4: "FillIn The Blank",
};

export default function QuizQuestions() {
  const { id } = useParams();
  const location = useLocation();
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  function extractTitleFromPayload(payload) {
    if (!payload) return null;
    if (payload.title) return payload.title;
    if (payload.name) return payload.name;
    if (payload.quiz && (payload.quiz.title || payload.quiz.name))
      return payload.quiz.title || payload.quiz.name;
    if (payload.data && (payload.data.title || payload.data.name))
      return payload.data.title || payload.data.name;
    if (payload.meta && (payload.meta.title || payload.meta.name))
      return payload.meta.title || payload.meta.name;
    if (payload.quizTitle) return payload.quizTitle;
    return null;
  }

  async function fetchQuizMetaFallback() {
    try {
      const res = await api.get(`/Quiz/GetQuizWithoutQuestions/${id}`, {
        headers: authHeaders(),
      });
      const p = res?.data ?? res;
      const title =
        extractTitleFromPayload(p) ||
        p?.title ||
        p?.name ||
        (p?.data && (p.data.title || p.data.name));
      return title ?? null;
    } catch (err) {
      console.warn("Failed fetch quiz meta fallback:", err);
      return null;
    }
  }

  async function load() {
    setLoading(true);
    try {
      const res = await api.get(`/Quiz/GetQuizQuestions/${id}`, {
        headers: authHeaders(),
      });
      const payload = res?.data ?? res;
      let qList = [];
      if (Array.isArray(payload)) qList = payload;
      else if (Array.isArray(payload.data)) qList = payload.data;
      else if (Array.isArray(payload.questions)) qList = payload.questions;
      else if (Array.isArray(payload.items)) qList = payload.items;
      else if (Array.isArray(payload.result)) qList = payload.result;
      else qList = [];

      let title = extractTitleFromPayload(payload);
      if (!title && location?.state?.quizTitle)
        title = location.state.quizTitle;
      if (!title) {
        const fallbackTitle = await fetchQuizMetaFallback();
        if (fallbackTitle) title = fallbackTitle;
      }
      if (!title) title = `Quiz #${id}`;

      setQuiz({ id, title });
      setQuestions(qList);
    } catch (err) {
      console.error(err);
      setQuiz({ id, title: `Quiz #${id}` });
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  async function handleDelete(qId) {
    if (!window.confirm("Delete question?")) return;
    try {
      await api.delete(`/Questions/delete/${qId}`, { headers: authHeaders() });
      await load();
    } catch (err) {
      console.error(err);
      alert("Error deleting question.");
    }
  }

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 3 }}>
        <Typography variant="h5">
          Quiz questions: {quiz?.title ?? `Quiz #${id}`}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button component={RouterLink} to="/quizzes" variant="outlined">
            Back to quizzes
          </Button>
          <Button
            component={RouterLink}
            to={`/question/new?quizId=${id}`}
            variant="contained"
          >
            New Question
          </Button>
        </Stack>
      </Box>

      {loading ? (
        <Box sx={{ textAlign: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <Stack spacing={2}>
          {questions.length === 0 && (
            <Paper sx={{ p: 2 }}>There are no questions for this quiz..</Paper>
          )}

          {questions.map((q) => (
            <Paper
              key={q.id ?? `${q.text?.slice(0, 20)}-${Math.random()}`}
              sx={{ p: 2 }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                <Box sx={{ pr: 2, flex: 1 }}>
                  <Typography variant="subtitle1">
                    {q.text || q.questionText || "—"}
                  </Typography>
                  {q.type != null && (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ mt: 0.5 }}
                    >
                      Type: {typeMap[q.type] ?? q.type}
                    </Typography>
                  )}

                  {Number(q.type) !== 4 &&
                    Array.isArray(q.answerOptions) &&
                    q.answerOptions.length > 0 && (
                      <Box sx={{ mt: 1 }}>
                        <Typography variant="body2" fontWeight={600}>
                          Answer options:
                        </Typography>
                        <List dense>
                          {q.answerOptions.map((opt, idx) => (
                            <ListItem
                              key={idx}
                              disablePadding
                              secondaryAction={
                                opt.isCorrect ? (
                                  <Typography color="success.main">
                                    ✓
                                  </Typography>
                                ) : null
                              }
                            >
                              <ListItemText primary={opt.text} />
                            </ListItem>
                          ))}
                        </List>
                      </Box>
                    )}

                  {q.correctAnswerText != null && (
                    <Typography variant="body2" sx={{ mt: 1 }}>
                      Correct answer text:{" "}
                      <strong>{q.correctAnswerText}</strong>
                    </Typography>
                  )}
                </Box>

                <Stack spacing={1} sx={{ minWidth: 140 }}>
                  <Button
                    variant="outlined"
                    onClick={() => navigate(`/question/edit/${q.id}`)}
                    disabled={!q.id}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="contained"
                    color="error"
                    onClick={() => handleDelete(q.id)}
                    disabled={!q.id}
                  >
                    Delete
                  </Button>
                </Stack>
              </Box>
            </Paper>
          ))}
        </Stack>
      )}
    </Box>
  );
}
