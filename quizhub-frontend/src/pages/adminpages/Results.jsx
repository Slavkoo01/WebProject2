import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Switch,
  IconButton,
} from "@mui/material";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import api from "../../api/axios";

function authHeaders() {
  const t = sessionStorage.getItem("token");
  return t ? { Authorization: `Bearer ${t}` } : {};
}

function normalizeAttempt(a) {
  if (!a) return null;
  const attemptId = a.attemptId ?? a.AttemptId ?? a.id ?? a.ID ?? null;
  const userId =
    a.userId ?? a.UserId ?? a.user?.id ?? a.userId ?? a.user?.userId ?? null;
  const username =
    a.username ??
    a.userName ??
    a.user?.username ??
    a.user?.name ??
    a.user?.email ??
    null;
  const email = a.user?.email ?? a.email ?? null;
  const quizId = a.quizId ?? a.QuizId ?? a.quiz?.id ?? null;
  const quizTitle = a.quizTitle ?? a.QuizTitle ?? a.quiz?.title ?? null;
  const score = a.score ?? a.Score ?? a.points ?? a.Points ?? null;
  const percentage = a.percentage ?? a.Percentage ?? a.percent ?? null;
  const completedAt =
    a.completedAt ??
    a.CompletedAt ??
    a.finishedAt ??
    a.FinishedAt ??
    a.timestamp ??
    a.Timestamp ??
    null;
  return {
    attemptId,
    userId,
    username,
    email,
    quizId,
    quizTitle,
    score,
    percentage,
    completedAt: completedAt ? new Date(completedAt) : null,
    raw: a,
  };
}

function formatDate(d) {
  if (!d) return "-";
  try {
    return d.toLocaleString();
  } catch {
    return String(d);
  }
}

export default function AllResults() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const q = new URLSearchParams(location.search);
  const quizIdFromQuery = q.get("quizId");
  const quizIdFromParams = params.quizId ?? params.id ?? null;
  const quizId = quizIdFromQuery ?? quizIdFromParams ?? null;

  const [loading, setLoading] = useState(false);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [error, setError] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [showIndividual, setShowIndividual] = useState(false);
  const [expandedUsers, setExpandedUsers] = useState(() => new Set());

  useEffect(() => {
    async function load() {
      setError(null);
      if (quizId) {
        setLoadingLeaderboard(true);
        try {
          const res = await api.get(
            `/QuizAttempt/leaderboard/${encodeURIComponent(quizId)}`,
            { headers: authHeaders() }
          );
          const payload = res?.data ?? res;
          const arr = Array.isArray(payload)
            ? payload
            : Array.isArray(payload.data)
            ? payload.data
            : Array.isArray(payload.entries)
            ? payload.entries
            : [];
          const normalized = arr.map(normalizeAttempt).filter(Boolean);
          setLeaderboard(normalized);
        } catch (err) {
          // fallback
          try {
            const res2 = await api.get(`/QuizAttempt/allresults`, {
              headers: authHeaders(),
            });
            const p = res2?.data ?? res2;
            let arr2 = Array.isArray(p)
              ? p
              : Array.isArray(p.data)
              ? p.data
              : Array.isArray(p.entries)
              ? p.entries
              : [];
            arr2 = arr2.filter((a) => {
              const qid = a.quizId ?? a.QuizId ?? a.quiz?.id ?? null;
              return qid == null ? false : String(qid) === String(quizId);
            });
            const normalized = arr2.map(normalizeAttempt).filter(Boolean);
            setLeaderboard(normalized);
          } catch (e2) {
            setError("Failed to load leaderboards.");
          }
        } finally {
          setLoadingLeaderboard(false);
        }
      } else {
        setLoading(true);
        try {
          const res = await api.get(`/QuizAttempt/allresults`, {
            headers: authHeaders(),
          });
          const payload = res?.data ?? res;
          const arr = Array.isArray(payload)
            ? payload
            : Array.isArray(payload.data)
            ? payload.data
            : Array.isArray(payload.entries)
            ? payload.entries
            : [];
          const normalized = arr.map(normalizeAttempt).filter(Boolean);
          setAttempts(normalized);
        } catch (err) {
          setError("NFailed to load attempt history.");
        } finally {
          setLoading(false);
        }
      }
    }
    load();
  }, [quizId]);

  const aggregatedByUser = useMemo(() => {
    if (!attempts || attempts.length === 0) return [];
    const map = new Map();
    for (const a of attempts) {
      const key = a.userId ?? a.username ?? a.email ?? `anon-${a.attemptId}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(a);
    }
    const rows = [];
    for (const [key, arr] of map.entries()) {
      const sorted = [...arr].sort((x, y) => {
        const dx = x.completedAt ? x.completedAt.getTime() : 0;
        const dy = y.completedAt ? y.completedAt.getTime() : 0;
        return dy - dx;
      });
      const latest = sorted[0];
      const bestScore = sorted.reduce((acc, cur) => {
        const p = Number(cur.percentage ?? cur.score ?? -Infinity);
        if (Number.isFinite(p)) return Math.max(acc, p);
        return acc;
      }, -Infinity);
      rows.push({
        userKey: key,
        userId: latest.userId,
        username: latest.username ?? latest.email ?? key,
        email: latest.email ?? null,
        lastAttemptAt: latest.completedAt,
        lastAttemptId: latest.attemptId,
        bestScore: bestScore === -Infinity ? null : bestScore,
        attemptsCount: sorted.length,
        raw: sorted,
      });
    }
    rows.sort((a, b) => {
      const pa = a.bestScore ?? -Infinity;
      const pb = b.bestScore ?? -Infinity;
      if (pb !== pa) return pb - pa;
      const ta = a.lastAttemptAt ? a.lastAttemptAt.getTime() : 0;
      const tb = b.lastAttemptAt ? b.lastAttemptAt.getTime() : 0;
      return tb - ta;
    });
    return rows;
  }, [attempts]);

  const leaderboardRows = useMemo(() => {
    if (!leaderboard || leaderboard.length === 0) return [];
    return leaderboard.map((a) => ({
      userId: a.userId,
      username: a.username ?? a.email ?? `user-${a.userId ?? a.attemptId}`,
      email: a.email ?? null,
      lastAttemptAt: a.completedAt,
      attemptId: a.attemptId,
      score: a.percentage ?? a.score ?? null,
      raw: a,
    }));
  }, [leaderboard]);

  function toggleUserExpand(userKey) {
    setExpandedUsers((prev) => {
      const copy = new Set(prev);
      if (copy.has(userKey)) copy.delete(userKey);
      else copy.add(userKey);
      return copy;
    });
  }

  const attemptsSorted = useMemo(() => {
    return [...attempts].sort((a, b) => {
      const ta = a.completedAt ? a.completedAt.getTime() : 0;
      const tb = b.completedAt ? b.completedAt.getTime() : 0;
      return tb - ta;
    });
  }, [attempts]);

  if (loading || loadingLeaderboard)
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <CircularProgress />
      </Box>
    );
  if (error)
    return (
      <Box sx={{ p: 4 }}>
        <Typography color="error">{error}</Typography>
      </Box>
    );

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
        <Typography variant="h5">
          {quizId ? `Leaderboard for quiz ${quizId}` : "All users results"}
        </Typography>
        <Box>
          <Typography component="span" sx={{ mr: 1 }}>
            Show individual
          </Typography>
          <Switch
            checked={showIndividual}
            onChange={(e) => setShowIndividual(e.target.checked)}
          />
          <Button
            onClick={() => {
              if (quizId)
                navigate(
                  location.pathname + location.search + `&r=${Date.now()}`
                );
              else navigate(location.pathname + `?r=${Date.now()}`);
            }}
          >
            Refresh
          </Button>
        </Box>
      </Box>

      {quizId ? (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Score</TableCell>
                <TableCell>Last attempt</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {leaderboardRows.map((r, i) => (
                <TableRow key={r.userId ?? i}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell>{r.username}</TableCell>
                  <TableCell>{r.score ?? "-"}</TableCell>
                  <TableCell>{formatDate(r.lastAttemptAt)}</TableCell>
                  <TableCell>
                    {r.attemptId ? (
                      <Button
                        size="small"
                        onClick={() =>
                          navigate(`/QuizAttempt/attempt/${r.attemptId}`, {
                            state: { attemptId: r.attemptId },
                          })
                        }
                      >
                        View
                      </Button>
                    ) : (
                      <span>No attempt id</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : showIndividual ? (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Quiz</TableCell>
                <TableCell>Score</TableCell>
                <TableCell>Completed</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {attemptsSorted.map((a, i) => (
                <TableRow key={a.attemptId ?? i}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell>{a.username ?? a.email ?? "-"}</TableCell>
                  <TableCell>{a.quizTitle ?? "-"}</TableCell>
                  <TableCell>{a.percentage ?? a.score ?? "-"}</TableCell>
                  <TableCell>{formatDate(a.completedAt)}</TableCell>
                  <TableCell>
                    {a.attemptId ? (
                      <Button
                        size="small"
                        onClick={() =>
                          navigate(`/QuizAttempt/attempt/${a.attemptId}`, {
                            state: { attemptId: a.attemptId },
                          })
                        }
                      >
                        View
                      </Button>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Best</TableCell>
                <TableCell>Attempts</TableCell>
                <TableCell>Last attempt</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {aggregatedByUser.map((r, i) => (
                <React.Fragment key={r.userKey}>
                  <TableRow>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell>{r.username}</TableCell>
                    <TableCell>{r.bestScore ?? "-"}</TableCell>
                    <TableCell>{r.attemptsCount}</TableCell>
                    <TableCell>{formatDate(r.lastAttemptAt)}</TableCell>
                    <TableCell>
                      {r.lastAttemptId ? (
                        <Button
                          size="small"
                          onClick={() =>
                            navigate(
                              `/QuizAttempt/attempt/${r.lastAttemptId}`,
                              { state: { attemptId: r.lastAttemptId } }
                            )
                          }
                        >
                          View last
                        </Button>
                      ) : (
                        "—"
                      )}
                      <Button
                        size="small"
                        onClick={() => toggleUserExpand(r.userKey)}
                      >
                        {expandedUsers.has(r.userKey) ? "Collapse" : "Expand"}
                      </Button>
                    </TableCell>
                  </TableRow>
                  {expandedUsers.has(r.userKey) && (
                    <TableRow>
                      <TableCell colSpan={6}>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell>#</TableCell>
                              <TableCell>Quiz</TableCell>
                              <TableCell>Score</TableCell>
                              <TableCell>Completed</TableCell>
                              <TableCell>Action</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {r.raw.map((a, idx) => (
                              <TableRow key={a.attemptId ?? idx}>
                                <TableCell>{idx + 1}</TableCell>
                                <TableCell>{a.quizTitle ?? "-"}</TableCell>
                                <TableCell>
                                  {a.percentage ?? a.score ?? "-"}
                                </TableCell>
                                <TableCell>
                                  {formatDate(a.completedAt)}
                                </TableCell>
                                <TableCell>
                                  {a.attemptId ? (
                                    <Button
                                      size="small"
                                      onClick={() =>
                                        navigate(
                                          `/QuizAttempt/attempt/${a.attemptId}`,
                                          { state: { attemptId: a.attemptId } }
                                        )
                                      }
                                    >
                                      View
                                    </Button>
                                  ) : (
                                    "—"
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}
