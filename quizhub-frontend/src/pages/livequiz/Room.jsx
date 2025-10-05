import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "react-router-dom";
import api from "../../api/axios";
import useRoomSocket from "../../hooks/useRoomSocket";

import {
  Paper,
  Typography,
  TextField,
  List,
  ListItem,
  FormControlLabel,
  Checkbox,
  Radio,
  Button,
  Divider,
} from "@mui/material";

function authHeaders() {
  const token =
    sessionStorage.getItem("accessToken") ||
    sessionStorage.getItem("access_token") ||
    sessionStorage.getItem("token") ||
    null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function parseUtcIso(iso) {
  if (!iso) return null;
  iso = String(iso).trim();
  if (!/[zZ]|[+\-]\d{2}:\d{2}$/.test(iso)) iso = iso + "Z";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

function formatLocal(iso) {
  const d = parseUtcIso(iso);
  if (!d) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function RoomPage() {
  const { id } = useParams();
  const roomId = Number(id) || 0;

  const [room, setRoom] = useState(null);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [roomError, setRoomError] = useState("");

  const [questions, setQuestions] = useState([]);
  const questionsRef = useRef(questions);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsError, setQuestionsError] = useState("");
  const [answers, setAnswers] = useState({});
  const [attemptId, setAttemptId] = useState(null);

  const [localScoreboard, setLocalScoreboard] = useState([]);
  const [tick, setTick] = useState(0);
  const [nextPending, setNextPending] = useState(false);

  // Prefer env if present; fallback to host:5009
  const wsUrl =
    import.meta.env.VITE_WS_URL ??
    `${window.location.protocol === "https:" ? "wss" : "ws"}://${
      window.location.hostname
    }:5009/ws`;

  const {
    user,
    users,
    connected,
    statusText,
    scoreboard,
    sendSwitch,
    sendMessage,
    sendScoreUpdate,
    sendFinish, // <-- added
    subscribe,
  } = useRoomSocket({ roomId, wsUrl });

  // -------------------- LOAD ROOM --------------------
  useEffect(() => {
    let mounted = true;
    async function loadRoom() {
      setLoadingRoom(true);
      setRoomError("");
      try {
        const res = await api.get(`/Rooms/${roomId}`, {
          headers: authHeaders(),
        });
        const payload = res?.data?.data ?? res?.data ?? null;
        if (!mounted) return;
        setRoom(payload);
      } catch (err) {
        console.error(err);
        setRoomError("Cannot load room (check console)");
      } finally {
        if (mounted) setLoadingRoom(false);
      }
    }
    if (roomId > 0) loadRoom();
    else {
      setRoomError("Invalid room ID in path");
      setLoadingRoom(false);
    }
    return () => (mounted = false);
  }, [roomId]);

  // -------------------- SYNC SCOREBOARD --------------------
  useEffect(() => {
    if (!Array.isArray(scoreboard)) {
      setLocalScoreboard([]);
      return;
    }

    const normalized = scoreboard.map((s) => ({
      userId: Number(s.userId) || 0,
      username: s.username ?? s.UserName ?? "",
      score: Number(s.score ?? 0),
      percentage: Number(s.percentage ?? 0),
      attemptId: s.attemptId ?? null,
      questionId: s.questionId ?? null,
    }));

    const uid = Number(user?.id ?? 0);
    if (uid && !normalized.find((x) => x.userId === uid)) {
      normalized.push({
        userId: uid,
        username: user?.username ?? "You",
        score: 0,
        percentage: 0,
        attemptId: attemptId ?? null,
        questionId: null,
      });
    }

    normalized.sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
    setLocalScoreboard(normalized);
  }, [scoreboard, user, attemptId]);

  // -------------------- TICK FOR START --------------------
  useEffect(() => {
    if (!room?.startAt) return;
    const sd = parseUtcIso(room.startAt);
    if (!sd) return;
    const ms = sd.getTime() - Date.now();
    if (ms <= 0) {
      setTick((t) => t + 1);
      return;
    }
    const t = setTimeout(() => setTick((x) => x + 1), Math.max(0, ms + 20));
    return () => clearTimeout(t);
  }, [room?.startAt]);

  // -------------------- LOAD QUESTIONS --------------------
  const quizStartTime = room?.startAt ? parseUtcIso(room.startAt) : null;
  const hasStartTime = !!quizStartTime;
  const startedByTime = hasStartTime ? quizStartTime.getTime() <= Date.now() : true;
  const enoughPlayers = (users?.length ?? 0) >= 2;
  const quizReadyToStart = startedByTime && enoughPlayers;

  useEffect(() => {
    async function loadQuestions() {
      if (!room?.quizId) return;
      setLoadingQuestions(true);
      setQuestionsError("");
      try {
        const res = await api.get(`/Quiz/GetQuizQuestions/${room.quizId}`, {
          headers: authHeaders(),
        });
        const list = res?.data?.data ?? res?.data ?? [];
        setQuestions(list);
        setCurrentQIndex(0);
        setQuizFinished(false);
        const initial = {};
        list.forEach((q) => (initial[q.id] = { selected: [], text: "" }));
        setAnswers(initial);
      } catch (err) {
        console.error(err);
        setQuestionsError("Cannot fetch questions (check console)");
      } finally {
        setLoadingQuestions(false);
      }
    }
    if (quizReadyToStart && questions.length === 0 && !loadingQuestions)
      loadQuestions();
  }, [quizReadyToStart, room?.quizId, loadingQuestions, tick, users.length, questions.length]);

  // -------------------- AUTO-START ATTEMPT --------------------
  useEffect(() => {
    async function startAttempt() {
      try {
        const res = await api.post(
          "/QuizAttempt/start",
          { quizId: room.quizId },
          { headers: authHeaders() }
        );
        const payload = res?.data?.data ?? res?.data ?? null;
        if (payload)
          setAttemptId(Number(payload.attemptId ?? payload.AttemptId ?? null));
      } catch (e) {
        // ignore (could already exist)
        console.warn("[RoomPage] startAttempt warn:", e?.response?.data ?? e?.message ?? e);
      }
    }
    if (quizReadyToStart && !attemptId && room?.quizId && connected && user)
      startAttempt();
  }, [quizReadyToStart, connected, user, room?.quizId, attemptId]);

  // -------------------- ANSWER HANDLERS --------------------
  function toggleOption(questionId, optionId, checked) {
    setAnswers((prev) => {
      const cur = prev[questionId] ?? { selected: [], text: "" };
      const q = questions.find((qq) => qq.id === questionId);
      if (!q) return prev;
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

  function buildSavePayloadForQuestion(question) {
    if (!question) return null;
    const qid = question.id;
    const entry = answers[qid] ?? { selected: [], text: "" };
    const payload = { questionId: qid };

    if (question.type === 4) {
      payload.answerText = entry.text ?? "";
      return payload;
    }

    const hasOptions =
      Array.isArray(question.answerOptions) &&
      question.answerOptions.length > 0;
    if (!hasOptions) {
      payload.answerText = entry.text ?? "";
      return payload;
    }

    const isMultiple = question.type === 2 || question.type === undefined;
    if (isMultiple) {
      const arr =
        Array.isArray(entry.selected) && entry.selected.length > 0
          ? entry.selected.slice()
          : null;
      payload.selectedOptionIds = arr ?? null;
      payload.answerOptionId = arr ?? null;
    } else {
      const sel = (entry.selected && entry.selected[0]) ?? null;
      payload.answerOptionId = sel !== null && sel !== undefined ? [sel] : null;
    }
    return payload;
  }

  function buildAnswersArrayForFinish() {
    return Object.keys(answers)
      .map((qidStr) => {
        const qid = Number(qidStr);
        const questionObj = questions.find((q) => q.id === qid);
        if (!questionObj) return null;
        const entry = answers[qid] ?? { selected: [], text: "" };
        const obj = { questionId: qid };
        if (
          questionObj.type === 4 ||
          !questionObj.answerOptions ||
          questionObj.answerOptions.length === 0
        ) {
          obj.answerText = entry.text ?? "";
          return obj;
        }
        const isMultiple =
          questionObj.type === 2 || questionObj.type === undefined;
        if (isMultiple) {
          const arr =
            Array.isArray(entry.selected) && entry.selected.length > 0
              ? entry.selected.slice()
              : null;
          obj.selectedOptionIds = arr ?? null;
          obj.answerOptionId = arr ?? null;
        } else {
          const sel = (entry.selected && entry.selected[0]) ?? null;
          obj.answerOptionId = sel !== null && sel !== undefined ? [sel] : null;
        }
        return obj;
      })
      .filter(Boolean);
  }

  // -------------------- HANDLE NEXT --------------------
  const handleNext = useCallback(async () => {
    if (!connected || !quizReadyToStart || !attemptId) return;

    const question = questions[currentQIndex];
    if (!question) return;

    const answerPayload = buildSavePayloadForQuestion(question);
    if (!answerPayload) return;

    setNextPending(true);
    try {
      const submitRes = await api.patch(
        `/QuizAttempt/${attemptId}/submit`,
        answerPayload,
        {
          headers: { ...authHeaders(), "Content-Type": "application/json" },
        }
      );
      const submitResult = submitRes?.data?.data ?? submitRes?.data ?? null;

      setAnswers((prev) => ({
        ...prev,
        [question.id]: {
          selected:
            Array.isArray(answerPayload.answerOptionId) &&
            answerPayload.answerOptionId.length > 0
              ? answerPayload.answerOptionId
              : [],
          text: answerPayload.answerText || "",
        },
      }));

      const totalPoints =
        submitResult?.totalPoints ??
        submitResult?.score ??
        submitResult?.Score ??
        0;
      const totalQuestionsFromServer =
        submitResult?.totalQuestions ??
        submitResult?.TotalQuestions ??
        questions.length;
      const percentage =
        submitResult?.percentage ??
        (totalPoints / totalQuestionsFromServer) * 100;

      // Local optimistic update for your scoreboard card
      setLocalScoreboard((prev) => {
        const uid = user?.id ?? 0;
        const entry = {
          userId: uid,
          username: user?.username ?? "You",
          score: Number(totalPoints),
          percentage: Number(percentage),
          attemptId: attemptId ? Number(attemptId) : null,
          questionId: question?.id ?? null,
        };
        const idx = prev.findIndex((x) => x.userId === entry.userId);
        let next;
        if (idx >= 0)
          next = prev.map((x) =>
            x.userId === entry.userId ? { ...x, ...entry } : x
          );
        else next = [...prev, entry];
        next.sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
        return next;
      });

      // Briefly wait for server WS confirmations to arrive for this question
      await new Promise((resolve) => {
        let settled = false;
        const to = setTimeout(() => {
          if (!settled) {
            settled = true;
            unsub();
            resolve("timeout");
          }
        }, 1);

        const unsub = subscribe((parsed) => {
          if (!parsed || !parsed.msg) return;
          const m = parsed.msg;
          if (m.type === "fastest_awarded" && m.questionId === question.id) {
            if (!settled) {
              settled = true;
              clearTimeout(to);
              unsub();
              resolve("fastest");
            }
            return;
          }
          if (m.type === "score_update" && m.questionId === question.id) {
            if (!settled) {
              settled = true;
              clearTimeout(to);
              unsub();
              resolve("score");
            }
            return;
          }
          if (m.type === "scoreboard_update") {
            const sb = Array.isArray(m.scoreboard) ? m.scoreboard : [];
            const me = sb.find((s) => Number(s.userId) === Number(user?.id));
            if (me) {
              const attemptMatches =
                attemptId && me.attemptId
                  ? Number(me.attemptId) === Number(attemptId)
                  : true;
              const questionMatches =
                me.questionId != null
                  ? Number(me.questionId) === Number(question.id)
                  : true;
              if (attemptMatches && questionMatches && !settled) {
                settled = true;
                clearTimeout(to);
                unsub();
                resolve("scoreboard");
              }
            }
          }
        });
      });

      // Send WS score update (authoritative server also updates)
      if (typeof sendScoreUpdate === "function") {
        sendScoreUpdate(
          Number(totalPoints),
          Number(percentage),
          attemptId ? Number(attemptId) : null,
          question?.id ?? null
        );
      }

      const isLast = currentQIndex >= questions.length - 1;
      if (isLast) {
        const answersArray = [
          ...buildAnswersArrayForFinish(),
          {
            questionId: question.id,
            selectedOptionIds: Array.isArray(answerPayload.answerOptionId)
              ? answerPayload.answerOptionId
              : [],
            answerOptionId: Array.isArray(answerPayload.answerOptionId)
              ? answerPayload.answerOptionId
              : [],
            answerText: answerPayload.answerText || "",
          },
        ];

        const finishPayload = { attemptId, answers: answersArray };

        const finishRes = await api.post("/QuizAttempt/finish", finishPayload, {
          headers: { ...authHeaders(), "Content-Type": "application/json" },
        });
        const finishResult = finishRes?.data?.data ?? finishRes?.data ?? null;

        setQuizFinished(true);

        const finTotal = finishResult?.totalPoints ?? totalPoints;
        const finPercentage = finishResult?.percentage ?? percentage;
        setLocalScoreboard((prev) => {
          const uid = user?.id ?? 0;
          const idx = prev.findIndex((x) => x.userId === uid);
          const entry = {
            userId: uid,
            username: user?.username ?? "You",
            score: finTotal,
            percentage: finPercentage,
            attemptId: attemptId,
          };
          if (idx >= 0) prev[idx] = entry;
          else prev.push(entry);
          return [...prev].sort((a, b) => b.score - a.score);
        });

        // 🔔 tell WS server we finished so it can flush room totals
        if (typeof sendFinish === "function") {
          sendFinish(attemptId ?? null);
        }
      }

      // Mark switch for this question (server decides first-switch & fastest)
      sendSwitch(question?.id ?? null, attemptId ? Number(attemptId) : null);
    } catch (e) {
      alert("Error submitting answer/finish. Check console.");
      console.error("[RoomPage] handleNext error", e);
    } finally {
      // a small UX cooldown to avoid accidental double NEXT
      setTimeout(() => setNextPending(false), 900);
    }
  }, [
    connected,
    quizReadyToStart,
    attemptId,
    questions,
    currentQIndex,
    sendScoreUpdate,
    sendSwitch,
    subscribe,
    sendFinish,
    user,
  ]);

  // -------------------- WS SUBSCRIBE --------------------
  useEffect(() => {
    const unsub = subscribe((parsed) => {
      if (!parsed || !parsed.msg) return;
      const msg = parsed.msg;

      if (msg.type === "switch_done") {
        setNextPending(false);
        if (typeof msg.nextIndex === "number" && !Number.isNaN(msg.nextIndex)) {
          const idx = Math.max(
            0,
            Math.min(msg.nextIndex, (questionsRef.current?.length ?? 1) - 1)
          );
          setCurrentQIndex(idx);
          if (idx >= (questionsRef.current?.length ?? 0) - 1)
            setQuizFinished(true);
          return;
        }
        if (typeof msg.questionId === "number") {
          const idx = (questionsRef.current || []).findIndex(
            (q) => q.id === msg.questionId
          );
          if (idx >= 0) {
            const target = idx + 1;
            if (target >= (questionsRef.current?.length ?? 0)) {
              setQuizFinished(true);
              return;
            }
            setCurrentQIndex(target);
            return;
          }
        }
        setCurrentQIndex((ci) => {
          const qlen =
            (questionsRef.current && questionsRef.current.length) || 0;
          const next = ci + 1;
          if (qlen === 0) return ci;
          if (next >= qlen) {
            setQuizFinished(true);
            return ci;
          }
          return next;
        });
      }
    });

    return () => unsub();
  }, [subscribe]);

  const currentQuestion =
    questions && questions.length > 0 ? questions[currentQIndex] : null;

  // -------------------- RENDER --------------------
  return (
    <div style={{ maxWidth: 980, margin: "18px auto", padding: 16 }}>
      <Typography variant="h4" gutterBottom>
        Room
      </Typography>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography>
          <strong>Route / ID:</strong> {id} (roomId = {roomId})
        </Typography>
        <Typography>
          <strong>WS URL:</strong> {wsUrl}
        </Typography>
        <Typography>
          <strong>StartAt (local):</strong>{" "}
          {room?.startAt ? formatLocal(room.startAt) : "Not set"}
        </Typography>
        <Typography>
          <strong>Players joined:</strong> {users?.length ?? 0}
        </Typography>
        <Typography>
          <strong>AttemptId:</strong> {attemptId ?? "(not started yet)"}
        </Typography>
      </Paper>

      <div style={{ display: "flex", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <Paper sx={{ p: 2, mb: 2 }}>
            <Typography variant="h6">
              {room?.name ?? "(loading...)"}{" "}
              <Typography
                component="span"
                sx={{ fontWeight: 400, color: "#666", ml: 1 }}
              >
                {room?.quizTitle}
              </Typography>
            </Typography>

            <Typography
              sx={{ mt: 1, color: quizReadyToStart ? "#2a7f2a" : "#c0392b" }}
            >
              {quizReadyToStart
                ? "Quiz started"
                : "Waiting for start or players"}
            </Typography>
          </Paper>

          {loadingQuestions && <Typography>Loading questions...</Typography>}
          {questionsError && (
            <Typography color="error">{questionsError}</Typography>
          )}

          {quizReadyToStart && currentQuestion && (
            <Paper
              sx={{ p: 2, border: "1px solid #eee", borderRadius: 2, mt: 2 }}
            >
              <Typography variant="subtitle1" fontWeight={700}>
                Question {currentQIndex + 1} of {questions.length}
              </Typography>
              <Typography sx={{ mt: 1 }}>{currentQuestion.text}</Typography>

              {currentQuestion.type === 4 ||
              !currentQuestion.answerOptions ||
              currentQuestion.answerOptions.length === 0 ? (
                <TextField
                  multiline
                  rows={5}
                  fullWidth
                  value={answers[currentQuestion.id]?.text ?? ""}
                  onChange={(e) =>
                    changeTextAnswer(currentQuestion.id, e.target.value)
                  }
                  sx={{ mt: 2 }}
                  placeholder="Type your answer here..."
                />
              ) : (
                <List>
                  {currentQuestion.answerOptions.map((opt) => {
                    const selected = (
                      answers[currentQuestion.id]?.selected || []
                    ).includes(opt.id);
                    const isMultiple =
                      currentQuestion.type === 2 ||
                      currentQuestion.type === undefined;
                    return (
                      <ListItem key={opt.id} disablePadding>
                        <FormControlLabel
                          control={
                            isMultiple ? (
                              <Checkbox
                                checked={selected}
                                onChange={(e) =>
                                  toggleOption(
                                    currentQuestion.id,
                                    opt.id,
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
                                    opt.id,
                                    e.target.checked
                                  )
                                }
                              />
                            )
                          }
                          label={opt.text || "(empty answer)"}
                        />
                      </ListItem>
                    );
                  })}
                </List>
              )}
            </Paper>
          )}

          {quizFinished && (
            <Paper
              sx={{
                p: 2,
                mt: 2,
                background: "#f6fffa",
                border: "1px solid #e6f7ea",
              }}
            >
              <Typography fontWeight={700}>Quiz finished 🎉</Typography>
              <Typography sx={{ mt: 1 }}>No more questions.</Typography>
            </Paper>
          )}

          <div style={{ display: "flex", gap: 8, mt: 2 }}>
            <Button
              variant="contained"
              onClick={handleNext}
              disabled={
                !connected || !quizReadyToStart || nextPending || quizFinished
              }
            >
              {nextPending ? "Waiting..." : "NEXT"}
            </Button>

            <div style={{ marginLeft: "auto" }}>
              <Typography>
                <strong>WS:</strong>{" "}
                <span style={{ color: connected ? "#2ecc71" : "#c0392b" }}>
                  {connected ? "Connected" : "Disconnected"}
                </span>
              </Typography>
            </div>
          </div>
        </div>

        <div style={{ width: 360 }}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6">Players</Typography>
            <Typography sx={{ mb: 1, color: "#666" }}>
              {users?.length ?? 0} players
            </Typography>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {users && users.length > 0 ? (
                users.map((u) => (
                  <Paper
                    key={`${u.id}-${u.username}`}
                    sx={{ p: 1, background: "#fafafa" }}
                  >
                    <Typography fontWeight={600}>
                      {u.username || "Guest"}{" "}
                      {user && u.id === user.id ? <small>(you)</small> : null}
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: "#666" }}>
                      {u.email || ""}
                    </Typography>
                  </Paper>
                ))
              ) : (
                <Typography sx={{ color: "#777" }}>No users yet</Typography>
              )}
            </div>

            <Divider sx={{ my: 2 }} />

            <Typography variant="h6">Scoreboard (live)</Typography>
            {localScoreboard && localScoreboard.length > 0 ? (
              <ol style={{ paddingLeft: 16 }}>
                {localScoreboard.map((s) => (
                  <li key={s.userId}>
                    <strong>{s.username}</strong> — {s.score} pts (
                    {Math.round(s.percentage)}%)
                  </li>
                ))}
              </ol>
            ) : (
              <Typography sx={{ color: "#666" }}>No results yet</Typography>
            )}
          </Paper>
        </div>
      </div>
    </div>
  );
}
