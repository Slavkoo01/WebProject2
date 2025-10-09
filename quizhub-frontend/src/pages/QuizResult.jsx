import React, { useEffect, useState } from "react";
import { useParams, useLocation, useNavigate } from "react-router-dom";
import {
  Box,
  Typography,
  Paper,
  CircularProgress,
  Button,
  Alert,
  Grid,
  Divider,
} from "@mui/material";
import api from "../api/axios";

/** Normalize various shapes the API may return */
function normalizeAttempt(a) {
  if (!a) return null;
  const id = a.attemptId ?? a.AttemptId ?? a.id ?? a.ID ?? null;
  const quizId = a.quizId ?? a.QuizId ?? a.quiz?.id ?? a.quiz?.quizId ?? null;
  const quizTitle = a.quizTitle ?? a.QuizTitle ?? a.quiz?.title ?? null;
  const score = a.score ?? a.Score ?? a.points ?? a.Points ?? null;
  const percentage = a.percentage ?? a.Percentage ?? null;
  const completedAtRaw =
    a.completedAt ?? a.CompletedAt ?? a.finishedAt ?? a.FinishedAt ?? null;

  return {
    attemptId: id,
    quizId,
    quizTitle,
    score,
    percentage,
    completedAt: completedAtRaw ? new Date(completedAtRaw) : null,
    raw: a,
  };
}


/** Merge attempts list with the current one and sort by time (oldest→newest) */
function mergeAndSortAttempts(arr, currentNormalized) {
  const map = new Map();
  (arr || []).forEach((x) => {
    if (!x) return;
    if (x.attemptId != null) map.set(String(x.attemptId), x);
    else map.set(JSON.stringify(x), x);
  });
  if (currentNormalized && currentNormalized.attemptId != null) {
    map.set(String(currentNormalized.attemptId), currentNormalized);
  } else if (currentNormalized) {
    map.set(`current-${Date.now()}`, currentNormalized);
  }
  const merged = Array.from(map.values());
  merged.sort((a, b) => {
    const at = a.completedAt?.getTime?.() ?? 0;
    const bt = b.completedAt?.getTime?.() ?? 0;
    return at - bt; // oldest → newest (flip for newest first)
  });
  return merged;
}

/** Small SVG sparkline of attempt percentages */
function ProgressChart({ attempts, width = 760, height = 190, onPointClick }) {
  if (!attempts || attempts.length === 0) {
    return (
      <Typography variant="body2">
        Not enough attempts for a progress chart.
      </Typography>
    );
  }

  const padding = { top: 12, right: 12, bottom: 28, left: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const percentages = attempts.map((a) =>
    a.percentage != null ? Number(a.percentage) : null
  );
  const validPerc = percentages.filter((p) => p != null && !Number.isNaN(p));
  const yMax = validPerc.length > 0 ? Math.max(100, Math.max(...validPerc)) : 100;
  const yMin = 0;

  const n = attempts.length;
  const xs = attempts.map((_, i) =>
    n === 1
      ? padding.left + innerW / 2
      : padding.left + (i * innerW) / (n - 1)
  );

  const toY = (p) => {
    if (p == null || Number.isNaN(p)) return padding.top + innerH;
    const clamped = Math.max(yMin, Math.min(yMax, Number(p)));
    const ratio = (clamped - yMin) / (yMax - yMin || 1);
    return padding.top + (1 - ratio) * innerH;
  };

  const points = attempts.map((a, i) => {
    const x = xs[i];
    const y = toY(a.percentage);
    return { x, y, attempt: a, index: i };
  });

  const pathD = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");

  const yLabels = [yMax, Math.round(yMax / 2), 0];

  return (
    <Box sx={{ overflowX: "auto" }}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height}>
        {yLabels.map((lab) => {
          const y = toY(lab);
          return (
            <g key={lab}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#e6e6e6"
                strokeWidth={1}
              />
              <text x={8} y={y + 4} fontSize={11} fill="#6b7280">
                {lab}%
              </text>
            </g>
          );
        })}

        <path
          d={pathD}
          fill="none"
          stroke="#4f46e5"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d={`${pathD} L ${padding.left + innerW} ${padding.top + innerH} L ${
            padding.left
          } ${padding.top + innerH} Z`}
          fill="#eef2ff"
          opacity={0.6}
        />

        {points.map((pt) => (
          <g
            key={pt.index}
            transform={`translate(${pt.x},${pt.y})`}
            style={{ cursor: pt.attempt.attemptId ? "pointer" : "default" }}
            onClick={() => {
              if (pt.attempt.attemptId && onPointClick) {
                onPointClick(pt.attempt.attemptId);
              }
            }}
          >
            <circle cx={0} cy={0} r={4} fill="#fff" stroke="#4f46e5" strokeWidth={2} />
            <title>
              {pt.attempt.attemptId ?? "(no id)"} — {pt.attempt.percentage ?? "—"}% —{" "}
              {pt.attempt.completedAt
                ? pt.attempt.completedAt.toLocaleString()
                : "no date"}
            </title>
          </g>
        ))}

        {attempts.map((a, i) => {
          const x = xs[i];
          const dateLabel = a.completedAt
            ? a.completedAt.toLocaleDateString()
            : `#${i + 1}`;
          return (
            <text
              key={i}
              x={x}
              y={height - 6}
              fontSize={11}
              fill="#6b7280"
              textAnchor="middle"
            >
              {dateLabel}
            </text>
          );
        })}
      </svg>
    </Box>
  );
}

/** Main page */
export default function QuizResult() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const rawParam =
    params.id ?? params.attemptId ?? params.attemptid ?? params.attemptID ?? null;
  const attemptIdFromState =
    location.state?.attemptId ?? location.state?.attemptid ?? null;
  const attemptId = Number(rawParam ?? attemptIdFromState);

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [attemptsForChart, setAttemptsForChart] = useState([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);

  useEffect(() => {
    if (!rawParam && !attemptIdFromState) {
      setError("Invalid attemptId in URL or location.state.");
      setLoading(false);
      return;
    }
    if (Number.isNaN(attemptId) || attemptId <= 0) {
      setError("Invalid attemptId (parsed).");
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const authHeader =
          location.state?.token ??
          api.defaults?.headers?.common?.Authorization ??
          null;

        const config = authHeader ? { headers: { Authorization: authHeader } } : {};
        const res = await api.get(`/QuizAttempt/attempt/${attemptId}`, config);
         

        const data = res?.data ?? null;
        const payload = data?.data ?? data;
        if (!payload) {
          setError("Server returned an empty response for this attempt.");
        } else {
          await loadAttemptsForChart(payload, authHeader);
          setResult(payload);
        }
      } catch (e) {
        const errResp = e?.response;
        if (errResp) {
          if (errResp.status === 401 || errResp.status === 403) {
            setError("You are not authorized to view this attempt.");
          } else if (errResp.status === 404) {
            setError(`Attempt with id=${attemptId} not found.`);
          } else {
            const msg =
              errResp.data?.message ?? errResp.data ?? `Server error (${errResp.status})`;
            setError(typeof msg === "string" ? msg : JSON.stringify(msg));
          }
        } else {
          setError("Network error while fetching attempt.");
        }
      } finally {
        setLoading(false);
      }
    };

    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, rawParam, attemptIdFromState, attemptId, location.state]);

  /** Load attempts for the same quiz to draw the chart */
  async function loadAttemptsForChart(resultPayload, authHeader) {
    setLoadingAttempts(true);
    setAttemptsForChart([]);
    
    try {
      // Prefer embedded history if present
      const embedded =
        resultPayload.attempts ??
        resultPayload.userAttempts ??
        resultPayload.pastAttempts ??
        resultPayload.history ??
        resultPayload.attemptHistory ??
        null;

      // Determine quizId from the current result
      const quizId =
        resultPayload.quizId ??
        resultPayload.QuizId ??
        resultPayload.quiz?.id ??
        resultPayload.quiz?.quizId ??
        null;

      if (Array.isArray(embedded) && embedded.length > 0) {
        const normalized = embedded.map(normalizeAttempt).filter(Boolean);
        const filtered = quizId
          ? normalized.filter((a) => String(a.quizId) === String(quizId))
          : normalized;
        const currentNormalized = normalizeAttempt(resultPayload);
        setAttemptsForChart(mergeAndSortAttempts(filtered, currentNormalized));
        setLoadingAttempts(false);
        return;
      }

      // Ask server for filtered history
      if (quizId) {
        try {
          const config = authHeader ? { headers: { Authorization: authHeader } } : {};
          const res = await api.get(
            `/QuizAttempt/history1/${quizId}`,
            config
          );
          console.log("res", res.data);
          const payload = res?.data ?? res?.data?.data ?? [];
          const arr = Array.isArray(payload) ? payload : payload?.entries ?? [];
          const normalized = arr.map(normalizeAttempt);
          setAttemptsForChart(normalized);
          setLoadingAttempts(false);
          return;
        } catch {
          // fall through to unfiltered history
        }
      }

      // Fallback: unfiltered history → filter client-side
      try {
        const config = authHeader ? { headers: { Authorization: authHeader } } : {};
        const res = await api.get(`/QuizAttempt/history`, config);
        const payload = res?.data ?? res?.data?.data ?? [];
        const arr = Array.isArray(payload) ? payload : payload?.entries ?? [];
        const normalized = arr.map(normalizeAttempt).filter(Boolean);
        const filtered = quizId
          ? normalized.filter((a) => String(a.quizId) === String(quizId))
          : normalized;
        const currentNormalized = normalizeAttempt(resultPayload);
        setAttemptsForChart(mergeAndSortAttempts(filtered, currentNormalized));
        setLoadingAttempts(false);
        return;
      } catch {
        // ignore; try any last embedded shapes below
      }

      // Final fallback: look for any other embedded history-like arrays
      const fallbackArr =
        resultPayload.previousScores ??
        resultPayload.scoreHistory ??
        resultPayload.pastScores ??
        null;

      if (Array.isArray(fallbackArr) && fallbackArr.length > 0) {
        const normalizedArr = (fallbackArr || []).map((s, idx) => {
          if (typeof s === "number") {
            return {
              attemptId: `hist-${idx}`,
              quizId: quizId ?? null,
              quizTitle: resultPayload.quizTitle ?? resultPayload.QuizTitle ?? null,
              score: null,
              percentage: s,
              completedAt: null,
              raw: s,
            };
          }
          return normalizeAttempt(s);
        }).filter(Boolean);

        const currentNormalized = normalizeAttempt(resultPayload);
        setAttemptsForChart(mergeAndSortAttempts(normalizedArr, currentNormalized));
        setLoadingAttempts(false);
        return;
      }

      setAttemptsForChart([]);
      setLoadingAttempts(false);
    } catch {
      setAttemptsForChart([]);
      setLoadingAttempts(false);
    }
  }

  // --------- Render ----------

  if (loading) {
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <CircularProgress />
      </Box>
    );
  }
  if (error) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
        <Button variant="outlined" onClick={() => navigate(-1)}>
          Back
        </Button>
      </Box>
    );
  }
  if (!result) {
    return <Box sx={{ p: 4 }}>No result.</Box>;
  }

  const questionResults =
    result?.questionResults ??
    result?.QuestionResults ??
    result?.questions ??
    [];

  const quizTitle =
    result?.quizTitle ?? result?.QuizTitle ?? result?.quiz?.title ?? "Quiz";

  const score = result?.score ?? result?.Score ?? 0;
  const percentage = result?.percentage ?? result?.Percentage ?? 0;
  const duration = result?.duration ?? result?.Duration ?? result?.durationStr ?? "";

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h5" gutterBottom>
        {quizTitle}
      </Typography>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            <Typography variant="subtitle2">Attempt</Typography>
            <Typography>{attemptId}</Typography>
          </Grid>
          <Grid item xs={12} md={4}>
            <Typography variant="subtitle2">Score</Typography>
            <Typography>
              {score} ({percentage}%)
            </Typography>
          </Grid>
          <Grid item xs={12} md={4}>
            <Typography variant="subtitle2">Duration</Typography>
            <Typography>{String(duration)}</Typography>
          </Grid>
        </Grid>
      </Paper>

      <Box sx={{ mb: 3 }}>
        <Typography variant="h6">Progress</Typography>
        {loadingAttempts ? (
          <Typography variant="body2" color="text.secondary">
            Loading attempts for progress chart...
          </Typography>
        ) : attemptsForChart && attemptsForChart.length > 0 ? (
          <Paper sx={{ p: 2 }}>
            <ProgressChart
              attempts={attemptsForChart}
              width={760}
              height={200}
              onPointClick={(id) =>
                navigate(`/QuizAttempt/attempt/${id}`, { state: { attemptId: id } })
              }
            />
            <Typography variant="caption" color="text.secondary">
              Click a point to view that attempt.
            </Typography>
          </Paper>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Not enough attempts to draw a progress chart.
          </Typography>
        )}
      </Box>

      <Divider sx={{ my: 2 }} />

      <Box>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Questions
        </Typography>
        <Grid container spacing={2}>
          {(questionResults ?? []).map((q) => {
            const isCorrect = q.isCorrect ?? q.IsCorrect;
            const qId = q.questionId ?? q.QuestionId ?? q.id ?? Math.random();
            return (
              <Grid key={qId} item xs={12}>
                <Paper
                  sx={{
                    p: 2,
                    backgroundColor: isCorrect
                      ? "rgba(16,185,129,0.06)"
                      : "rgba(239,68,68,0.06)",
                  }}
                >
                  <Typography variant="subtitle1">
                    {q.questionText ?? q.QuestionText}
                  </Typography>
                  <Typography variant="body2">
                    Your: {q.userAnswer ?? q.UserAnswer ?? "—"}
                  </Typography>
                  <Typography variant="body2">
                    Correct: {q.correctAnswer ?? q.CorrectAnswer ?? "—"}
                  </Typography>
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      </Box>

      <Box sx={{ mt: 3 }}>
        <Button variant="outlined" onClick={() => navigate("/", { replace: true })}>
          Back
        </Button>
      </Box>
    </Box>
  );
}
