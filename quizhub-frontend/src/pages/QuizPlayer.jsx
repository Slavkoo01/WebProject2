import React, { useEffect, useState } from "react";
import { useParams, useLocation, useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  CircularProgress,
  Typography,
  Paper,
  Grid,
  Alert,
} from "@mui/material";
import api from "../api/axios";
import QuestionCard from "../components/QuestionCard";

/**
 * QuizPlayer - MUI version
 * Keeps original logic: start attempt if needed, fetch questions, send answers, finish
 */
export default function QuizPlayer() {
  const params = useParams();
  const attemptIdParam = params.attemptId ? Number(params.attemptId) : null;
  const location = useLocation();
  const navigate = useNavigate();
  const quizIdFromState = location.state?.quizId ?? null;

  const [attemptId, setAttemptId] = useState(attemptIdParam);
  const [quizId, setQuizId] = useState(quizIdFromState);
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let mounted = true;

    (async () => {
      setLoading(true);
      setError(null);

      try {
        if (!attemptId) {
          if (quizIdFromState) {
            const startRes = await api.post("/QuizAttempt/start", { quizId: quizIdFromState });
            const startPayload = startRes?.data?.data ?? startRes?.data ?? null;
            const newAttemptId = startPayload?.attemptId ?? startPayload?.AttemptId ?? startPayload?.attempt?.attemptId ?? null;
            if (!newAttemptId) throw new Error("Server didn't return attemptId on start.");
            if (mounted) {
              setAttemptId(Number(newAttemptId));
              setQuizId(quizIdFromState);
              navigate(`/quiz-play/${newAttemptId}`, { replace: true, state: { quizId: quizIdFromState } });
            }
          } else {
            throw new Error("No attemptId and no quizId in state - can't start quiz.");
          }
        }

        if (!quizId && attemptId) {
          const attRes = await api.get(`/QuizAttempt/attempt/${attemptId}`);
          const attPayload = attRes?.data?.data ?? attRes?.data ?? null;
          const gotQuizId = attPayload?.quizId ?? attPayload?.QuizId ?? attPayload?.quiz?.id ?? null;
          if (!gotQuizId) throw new Error("Server didn't return quizId for attempt.");
          if (mounted) setQuizId(Number(gotQuizId));
        }

        const idToUse = quizId ?? quizIdFromState;
        if (!idToUse) throw new Error("Missing quizId for loading questions.");

        const qRes = await api.get(`/Quiz/GetQuizQuestions/${idToUse}`);
        const qPayload = qRes?.data?.data ?? qRes?.data ?? [];
        if (mounted) {
          setQuestions(Array.isArray(qPayload) ? qPayload : []);
          setCurrentIndex(0);
        }
      } catch (err) {
        console.error("Failed to load quiz/attempt:", err?.response?.data ?? err);
        if (mounted) setError(err?.response?.data ?? err.message ?? "Greška pri učitavanju kviza.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => (mounted = false);
    // eslint-disable-next-line
  }, [attemptIdParam, quizIdFromState]);

  if (loading) return <Box sx={{ p: 4, textAlign: "center" }}><CircularProgress /></Box>;
  if (error) return <Box sx={{ p: 4 }}><Alert severity="error">{String(error)}</Alert></Box>;
  if (!questions || questions.length === 0) return <Box sx={{ p: 4 }}>Nema pitanja u kvizu.</Box>;

  const currentQuestion = questions[currentIndex];

  function handleLocalAnswerChange(questionId, payload) {
    setAnswers((prev) => ({ ...prev, [questionId]: { ...(prev[questionId] || {}), ...payload } }));
  }

  async function submitAnswerToServer(qId) {
    const ans = answers[qId];
    if (!ans) return;
    if (!attemptId) {
      console.warn("No attemptId, skipping server save.");
      return;
    }
    try {
      const body = {
        questionId: Number(qId),
        answerOptionId: ans.answerOptionId ?? null,
        answerText: ans.answerText ?? null,
      };
      await api.patch(`/QuizAttempt/${attemptId}/answer`, body);
    } catch (err) {
      console.warn("Failed to save answer (continuing locally):", err?.response?.data ?? err);
    }
  }

  async function goNext() {
    await submitAnswerToServer(currentQuestion.id);
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1);
    } else {
      await finishAttempt();
    }
  }

  async function finishAttempt() {
    if (!attemptId) {
      alert("Internal error: missing attemptId.");
      return;
    }
    try {
      const answersArray = Object.keys(answers).map((qid) => {
        const a = answers[qid];
        return {
          questionId: Number(qid),
          answerOptionId: a.answerOptionId ?? null,
          answerText: a.answerText ?? null,
          selectedOptionIds: a.selectedOptionIds ?? null,
        };
      });
      const payload = { attemptId: Number(attemptId), answers: answersArray };
      const res = await api.post("/QuizAttempt/finish", payload);
      const data = res?.data?.data ?? res?.data ?? null;
      setResult(data);
    } catch (err) {
      console.error("Finish failed:", err?.response?.data ?? err);
      alert("Ne mogu da završim kviz. Provjeri konzolu.");
    }
  }

  if (result) {
    return (
      <Box sx={{ p: 3 }}>
        <Paper sx={{ p: 2, mb: 2 }}>
          <Typography variant="h6">Rezultat</Typography>
          <Typography>Ukupno pitanja: {result.totalQuestions ?? result.TotalQuestions}</Typography>
          <Typography>Tačnih: {result.correctAnswers ?? result.CorrectAnswers}</Typography>
          <Typography>Procenat: {result.percentage ?? result.Percentage}%</Typography>
          <Typography>Bodovi: {result.score ?? result.Score}</Typography>
        </Paper>
        <Button variant="outlined" onClick={() => navigate("/")}>Nazad na listu</Button>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>{/* optionally quiz title */}</Typography>
        <Box sx={{ mb: 2 }}>
          <QuestionCard
            question={currentQuestion}
            value={answers[currentQuestion.id] ?? answers[String(currentQuestion.id)]}
            onChange={(payload) => handleLocalAnswerChange(currentQuestion.id, payload)}
          />
        </Box>

        <Box sx={{ display: "flex", gap: 2 }}>
          {currentIndex > 0 && <Button variant="outlined" onClick={() => setCurrentIndex((i) => i - 1)}>Nazad</Button>}
          <Button variant="contained" onClick={goNext}>
            {currentIndex + 1 < questions.length ? "Dalje" : "Završi"}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
