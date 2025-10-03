import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Button,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  CircularProgress,
  TextField,
} from "@mui/material";
import api from "../api/axios";
import { useParams } from "react-router-dom";

export default function Leaderboard() {
  const params = useParams();
  const paramQuizId = params.quizId ?? null;

  const [selectedQuizId, setSelectedQuizId] = useState(paramQuizId);
  const [quizzes, setQuizzes] = useState([]);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [period, setPeriod] = useState("");
  const [topN, setTopN] = useState(50);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [currentUsername, setCurrentUsername] = useState(null);

  useEffect(() => {
    try {
      const token = sessionStorage.getItem("token") ?? "";
      if (!token) return;
      const parts = token.split(".");
      if (parts.length >= 2) {
        const payload = JSON.parse(
          atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
        );
        setCurrentUserId(payload.sub ?? payload.nameid ?? null);
        setCurrentUsername(
          payload.unique_name ??
            payload.preferred_username ??
            payload.name ??
            null
        );
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    api
      .get("/Quiz")
      .then((r) => {
        if (!mounted) return;
        const data = r?.data?.data ?? r?.data ?? [];
        setQuizzes(Array.isArray(data) ? data : []);
      })
      .catch((e) => {
        console.error("Failed to load quizzes for selector:", e);
      });
    return () => (mounted = false);
  }, []);

  useEffect(() => {
    if (!selectedQuizId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const q = `?topN=${encodeURIComponent(topN)}${
      period ? `&period=${encodeURIComponent(period)}` : ""
    }`;

    api
      .get(`/QuizAttempt/leaderboard/${selectedQuizId}${q}`)
      .then((res) => {
        const payload = res?.data?.data ?? res?.data ?? [];
        const arr = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.entries)
          ? payload.entries
          : [];
        setEntries(arr);
      })
      .catch((err) => {
        console.error("Failed to load leaderboard:", err);
        setError("Unable to load leaderboard.");
        setEntries([]);
      })
      .finally(() => setLoading(false));
  }, [selectedQuizId, period, topN]);

  function getScore(e) {
    if (!e) return 0;
    if (typeof e.score === "number") return e.score;
    const s = e.score ?? e.Score ?? e.points ?? e.Points;
    const n = Number(s);
    return Number.isNaN(n) ? 0 : n;
  }

  function getCompletedAt(e) {
    const v =
      e.completedAt ?? e.CompletedAt ?? e.finishedAt ?? e.timestamp ?? null;
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  const entriesWithRank = useMemo(() => {
    if (!Array.isArray(entries)) return [];
    const normalized = entries.map((e, idx) => ({
      raw: e,
      score: getScore(e),
      percentage: e.percentage ?? e.Percentage ?? null,
      username: e.username ?? e.Username ?? e.userName ?? e.user ?? null,
      userId: e.userId ?? e.UserId ?? null,
      attemptId: e.attemptId ?? e.AttemptId ?? null,
      completedAt: getCompletedAt(e),
      serverRank: e.rank ?? e.Rank ?? null,
      originalIndex: idx,
    }));

    normalized.sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      const ad = a.completedAt ? a.completedAt.getTime() : Infinity;
      const bd = b.completedAt ? b.completedAt.getTime() : Infinity;
      if (ad !== bd) return ad - bd;
      return a.originalIndex - b.originalIndex;
    });

    let currentRank = 0;
    let lastScore = null;
    let lastCompleted = null;
    return normalized.map((item, i) => {
      if (
        i === 0 ||
        item.score !== lastScore ||
        (item.completedAt &&
          lastCompleted &&
          item.completedAt.getTime() !== lastCompleted.getTime())
      ) {
        currentRank = i + 1;
      }
      lastScore = item.score;
      lastCompleted = item.completedAt;
      return { ...item, rank: item.serverRank ?? currentRank };
    });
  }, [entries]);

  function formatDateTime(d) {
    if (!d) return "-";
    try {
      return d.toLocaleString();
    } catch {
      return d.toISOString();
    }
  }

  return (
    <Box sx={{ p: 3 }}>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 2,
        }}
      >
        <Typography variant="h5">Quiz leaderboard</Typography>
        <Typography variant="body2" color="text.secondary">
          Showing <strong>{entriesWithRank.length}</strong> results
        </Typography>
      </Box>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Box
          sx={{
            display: "flex",
            gap: 2,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <FormControl sx={{ minWidth: 220 }}>
            <InputLabel>Quiz</InputLabel>
            <Select
              value={selectedQuizId ?? ""}
              label="Quiz"
              onChange={(e) => setSelectedQuizId(e.target.value)}
            >
              <MenuItem value="">Select quiz...</MenuItem>
              {quizzes.map((q) => (
                <MenuItem key={q.id} value={q.id}>
                  {q.title ?? `#${q.id}`}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl sx={{ minWidth: 140 }}>
            <InputLabel>Period</InputLabel>
            <Select
              value={period}
              label="Period"
              onChange={(e) => setPeriod(e.target.value)}
            >
              <MenuItem value="">All time</MenuItem>
              <MenuItem value="weekly">Weekly</MenuItem>
              <MenuItem value="monthly">Monthly</MenuItem>
            </Select>
          </FormControl>

          <TextField
            label="Top N"
            type="number"
            value={topN}
            onChange={(e) => setTopN(Number(e.target.value || 0))}
            sx={{ width: 120 }}
          />

          <Button
            variant="outlined"
            onClick={() => {
              setSelectedQuizId((s) => s);
            }}
          >
            Refresh
          </Button>
        </Box>
      </Paper>

      <Paper>
        {loading ? (
          <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
            <CircularProgress />
          </Box>
        ) : error ? (
          <Box sx={{ p: 3, color: "error.main" }}>{error}</Box>
        ) : entriesWithRank.length === 0 ? (
          <Box sx={{ p: 3, color: "text.secondary" }}>
            No results for this quiz / period.
          </Box>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Score</TableCell>
                <TableCell>Percentage</TableCell>
                <TableCell>Time achieved</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {entriesWithRank.map((row) => {
                const e = row.raw;
                const isCurrent =
                  (currentUserId != null &&
                    String(row.userId) === String(currentUserId)) ||
                  (currentUsername != null &&
                    String((row.username ?? "").toLowerCase()) ===
                      String(currentUsername).toLowerCase()) ||
                  Boolean(e?.isCurrentUser || e?.isSelf || e?.currentUser);
                return (
                  <TableRow
                    key={row.attemptId ?? row.originalIndex}
                    sx={{
                      backgroundColor: isCurrent
                        ? "action.selected"
                        : undefined,
                    }}
                  >
                    <TableCell>{row.rank ?? row.originalIndex + 1}</TableCell>
                    <TableCell sx={{ fontWeight: "medium" }}>
                      {row.username ?? "—"}
                    </TableCell>
                    <TableCell>{row.score}</TableCell>
                    <TableCell>
                      {row.percentage != null
                        ? `${Number(row.percentage).toFixed(2)}%`
                        : "—"}
                    </TableCell>
                    <TableCell>{formatDateTime(row.completedAt)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Paper>
    </Box>
  );
}
