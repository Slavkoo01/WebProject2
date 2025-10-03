import React, { useEffect, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  TextField,
  List,
  ListItem,
  ListItemIcon,
  Checkbox,
  Radio,
  Button,
  CircularProgress,
  Alert,
} from "@mui/material";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios";
import Timer from "../components/Timer";

export default function QuestionPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const quizId = location.state?.quizId;
  const tokenRaw =
    location.state?.token ?? api.defaults?.headers?.common?.Authorization;
  const attemptId = location.state?.attemptId;
  const timeLimitFromState = location.state?.timeLimit ?? null;

  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState({});

  function authHeaderValue(raw) {
    if (!raw) return null;
    return raw.startsWith("Bearer ") ? raw : `Bearer ${raw}`;
  }
  const authHeader = authHeaderValue(tokenRaw);

  function parseTimeStringToSeconds(raw) {
    if (raw == null) return null;
    if (typeof raw === "number" && !Number.isNaN(raw)) {
      return raw > 100000 ? Math.floor(raw / 1000) : Math.floor(raw);
    }
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (/^\d+$/.test(trimmed)) {
        const n = Number(trimmed);
        return n > 100000 ? Math.floor(n / 1000) : Math.floor(n);
      }
      if (/^\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(trimmed)) {
        const parts = trimmed.split(":").map((p) => Number(p));
        if (parts.length === 3)
          return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
      }
      const n = Number(trimmed);
      if (!Number.isNaN(n))
        return n > 100000 ? Math.floor(n / 1000) : Math.floor(n);
      return null;
    }
    return null;
  }
  const parsedTimeLimit = parseTimeStringToSeconds(timeLimitFromState);

  useEffect(() => {
    if (!quizId) {
      setError("Nedostaje quizId.");
      setLoading(false);
      return;
    }
    if (!attemptId) {
      setError("Nedostaje attemptId.");
      setLoading(false);
      return;
    }
    if (!authHeader) {
      setError("Nedostaje authorization token.");
      setLoading(false);
      return;
    }

    async function fetchQuestions() {
      try {
        const res = await api.get(`/Quiz/GetQuizQuestions/${quizId}`, {
          headers: { Authorization: authHeader },
        });
        const qs = res?.data?.data ?? [];
        setQuestions(qs);
        const initial = {};
        qs.forEach((q) => {
          initial[q.id] = { selected: [], text: "" };
        });
        setAnswers(initial);
      } catch (e) {
        console.error("Failed to fetch questions:", e);
        setError("Greška pri učitavanju pitanja.");
      } finally {
        setLoading(false);
      }
    }
    fetchQuestions();
  }, [quizId, attemptId, authHeader]);

  function buildSavePayload(question) {
    if (!question) return null;
    const qid = question.id;
    const entry = answers[qid] ?? { selected: [], text: "" };
    const payload = { QuestionId: qid, questionId: qid };

    if (question.type === 4) {
      payload.AnswerText = entry.text ?? "";
      payload.answerText = entry.text ?? "";
      payload.AnswerOptionId = null;
      payload.answerOptionId = null;
      return payload;
    }

    const hasOptions =
      Array.isArray(question.answerOptions) &&
      question.answerOptions.length > 0;
    if (!hasOptions) {
      payload.AnswerText = entry.text ?? "";
      payload.answerText = entry.text ?? "";
      payload.AnswerOptionId = null;
      payload.answerOptionId = null;
      return payload;
    }

    const isMultiple = question.type === 2 || question.type === undefined;
    if (isMultiple) {
      const arr =
        Array.isArray(entry.selected) && entry.selected.length > 0
          ? entry.selected.slice()
          : null;
      payload.SelectedOptionIds = arr ?? null;
      payload.selectedOptionIds = arr ?? null;
      payload.AnswerOptionId = arr ?? null;
      payload.answerOptionId = arr ?? null;
    } else {
      const sel = (entry.selected && entry.selected[0]) ?? null;
      payload.AnswerOptionId = sel !== null && sel !== undefined ? [sel] : null;
      payload.answerOptionId = sel !== null && sel !== undefined ? [sel] : null;
    }
    return payload;
  }

  async function saveAnswerForQuestion(question) {
    if (!question) return false;
    const payload = buildSavePayload(question);
    if (!payload) return false;
    try {
      await api.patch(`/QuizAttempt/${attemptId}/answer`, payload, {
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json",
        },
      });
      return true;
    } catch (e) {
      console.error("Failed to save answer:", e);
      alert("Neuspešno čuvanje odgovora. Pogledaj konzolu.");
      return false;
    }
  }

  async function handleNext() {
    const question = questions[currentIndex];
    const ok = await saveAnswerForQuestion(question);
    if (!ok) return;
    if (currentIndex < questions.length - 1) setCurrentIndex((i) => i + 1);
  }

  async function handlePrev() {
    const question = questions[currentIndex];
    const ok = await saveAnswerForQuestion(question);
    if (!ok) return;
    if (currentIndex > 0) setCurrentIndex((i) => i - 1);
  }

  async function handleFinish() {
    const question = questions[currentIndex];
    const ok = await saveAnswerForQuestion(question);
    if (!ok) return;

    const answersArray = Object.keys(answers)
      .map((qidStr) => {
        const qid = Number(qidStr);
        const questionObj = questions.find((q) => q.id === qid);
        if (!questionObj) return null;
        const entry = answers[qid] ?? { selected: [], text: "" };
        const obj = { QuestionId: qid, questionId: qid };
        if (questionObj.type === 4) {
          obj.AnswerText = entry.text ?? "";
          obj.answerText = entry.text ?? "";
          obj.AnswerOptionId = null;
          obj.answerOptionId = null;
          return obj;
        }
        const hasOptions =
          Array.isArray(questionObj.answerOptions) &&
          questionObj.answerOptions.length > 0;
        if (!hasOptions) {
          obj.AnswerText = entry.text ?? "";
          obj.answerText = entry.text ?? "";
          obj.AnswerOptionId = null;
          obj.answerOptionId = null;
          return obj;
        }
        const isMultiple =
          questionObj.type === 2 || questionObj.type === undefined;
        if (isMultiple) {
          const arr =
            Array.isArray(entry.selected) && entry.selected.length > 0
              ? entry.selected.slice()
              : null;
          obj.SelectedOptionIds = arr ?? null;
          obj.selectedOptionIds = arr ?? null;
          obj.AnswerOptionId = arr ?? null;
          obj.answerOptionId = arr ?? null;
        } else {
          const sel = (entry.selected && entry.selected[0]) ?? null;
          obj.AnswerOptionId = sel !== null && sel !== undefined ? [sel] : null;
          obj.answerOptionId = sel !== null && sel !== undefined ? [sel] : null;
        }
        return obj;
      })
      .filter(Boolean);

    try {
      const finishPayload = {
        AttemptId: attemptId,
        attemptId: attemptId,
        Answers: answersArray,
        answers: answersArray,
      };
      await api.post("/QuizAttempt/finish", finishPayload, {
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json",
        },
      });
      navigate(`/QuizAttempt/attempt/${attemptId}`, {
        state: { token: authHeader, attemptId, quizId },
      });
    } catch (e) {
      console.error("Failed to finish attempt:", e);
      alert("Neuspešno završavanje pokušaja. Pogledaj konzolu.");
    }
  }

  function toggleOption(questionId, optionId, checked) {
    setAnswers((prev) => {
      const cur = prev[questionId] ?? { selected: [], text: "" };
      const q = questions.find((qq) => qq.id === questionId);
      if (!q) return prev;
      if (q.type === 4) return prev;
      const isMultiple = q?.type === 2 || q?.type === undefined;
      if (isMultiple) {
        const nextSelected = checked
          ? Array.from(new Set([...cur.selected, optionId]))
          : cur.selected.filter((x) => x !== optionId);
        return { ...prev, [questionId]: { ...cur, selected: nextSelected } };
      } else {
        return {
          ...prev,
          [questionId]: { ...cur, selected: checked ? [optionId] : [] },
        };
      }
    });
  }

  function changeTextAnswer(questionId, text) {
    setAnswers((prev) => {
      const cur = prev[questionId] ?? { selected: [], text: "" };
      return { ...prev, [questionId]: { ...cur, text } };
    });
  }

  if (loading)
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <CircularProgress />
      </Box>
    );
  if (error)
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  if (!questions || questions.length === 0)
    return <Box sx={{ p: 4 }}>Nema pitanja za ovaj kviz.</Box>;

  const currentQuestion = questions[currentIndex];

  return (
    <Box sx={{ p: 3 }}>
      <Paper
        sx={{
          p: 2,
          mb: 2,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Typography variant="subtitle1">
          Pitanje {currentIndex + 1} od {questions.length}
        </Typography>
        <Timer
          timeLimit={parsedTimeLimit}
          onExpire={handleFinish}
          attemptId={attemptId}
          authHeader={authHeader}
        />
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
          {currentQuestion.text}
        </Typography>

        {currentQuestion.type === 4 ||
        !currentQuestion.answerOptions ||
        currentQuestion.answerOptions.length === 0 ? (
          <TextField
            multiline
            rows={5}
            value={answers[currentQuestion.id]?.text ?? ""}
            onChange={(e) =>
              changeTextAnswer(currentQuestion.id, e.target.value)
            }
            fullWidth
            placeholder="Unesite svoj odgovor ovde..."
          />
        ) : (
          <List>
            {currentQuestion.answerOptions.map((option) => {
              const selected = (
                answers[currentQuestion.id]?.selected || []
              ).includes(option.id);
              const isMultiple =
                currentQuestion.type === 2 ||
                currentQuestion.type === undefined;
              return (
                <ListItem key={option.id} dense>
                  <ListItemIcon>
                    {isMultiple ? (
                      <Checkbox
                        edge="start"
                        checked={selected}
                        onChange={(e) =>
                          toggleOption(
                            currentQuestion.id,
                            option.id,
                            e.target.checked
                          )
                        }
                      />
                    ) : (
                      <Radio
                        checked={selected}
                        onChange={(e) =>
                          toggleOption(
                            currentQuestion.id,
                            option.id,
                            e.target.checked
                          )
                        }
                      />
                    )}
                  </ListItemIcon>
                  <Box component="span">{option.text}</Box>
                </ListItem>
              );
            })}
          </List>
        )}

        <Box sx={{ mt: 2, display: "flex", gap: 1 }}>
          {currentIndex > 0 && (
            <Button variant="outlined" onClick={handlePrev}>
              Prethodno
            </Button>
          )}
          {currentIndex < questions.length - 1 ? (
            <Button variant="contained" onClick={handleNext}>
              Sledeće
            </Button>
          ) : (
            <Button variant="contained" color="success" onClick={handleFinish}>
              Završi pokušaj
            </Button>
          )}
        </Box>
      </Paper>
    </Box>
  );
}
