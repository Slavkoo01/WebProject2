// src/pages/Room.jsx
import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Box, Paper, Typography, Divider, Button, List, ListItem, FormControlLabel, Checkbox, Radio } from "@mui/material";
import useRoomSocket from "../../hooks/useRoomSocket";
import Timer from "../../components/Timer"; // optional, as you shared

export default function Room() {
  const { id } = useParams();
  const roomId = Number(id) || 0;

  const wsUrl =
    import.meta?.env?.VITE_WS_URL ??
    `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname}:5009/ws`;

  const {
    connected,
    users,
    me,
    question,
    index,
    total,
    waiting,
    scoreboard,
    sendNext,
  } = useRoomSocket({ roomId, wsUrl });

  const [answers, setAnswers] = useState({}); // qid -> { selected:[], text:"" }

  const isLast = total > 0 && index >= total - 1;

  function toggleOption(questionId, optionId, checked) {
    setAnswers(prev => {
      const cur = prev[questionId] ?? { selected: [], text: "" };
      const isMultiple = true; // by default multiple unless you mark type; keep simple
      if (isMultiple) {
        const nextSel = checked ? Array.from(new Set([...(cur.selected||[]), optionId])) : (cur.selected||[]).filter(x=>x!==optionId);
        return { ...prev, [questionId]: { ...cur, selected: nextSel } };
      } else {
        return { ...prev, [questionId]: { ...cur, selected: checked ? [optionId] : [] } };
      }
    });
  }

  function changeTextAnswer(questionId, text) {
    setAnswers(prev => {
      const cur = prev[questionId] ?? { selected: [], text: "" };
      return { ...prev, [questionId]: { ...cur, text } };
    });
  }

  function handleNext() {
    if (!question) return;
    const entry = answers[question.id] ?? { selected: [], text: "" };
    sendNext({
      questionId: question.id,
      selectedOptionIds: entry.selected ?? [],
      answerText: entry.text ?? ""
    });
  }

  const statusText = useMemo(() => {
    if (waiting) return "Waiting for the other player…";
    if (!connected) return "Disconnected";
    return "Ready";
  }, [waiting, connected]);

  return (
    <Box sx={{ maxWidth: 1100, mx: "auto", p: 2 }}>
      {/* Top meta */}
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h5">Room #{roomId}</Typography>
        <Typography sx={{ mt: 0.5 }}>
          WS: <span style={{ color: connected ? "#2ecc71" : "#c0392b" }}>{connected ? "Connected" : "Disconnected"}</span>
        </Typography>
        <Typography>You: {me?.username ?? "Guest"}</Typography>
        <Typography>Status: {statusText}</Typography>
      </Paper>

      <Box sx={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 2 }}>
        {/* Left: players + scoreboard */}
        <Box>
          <Paper sx={{ p: 2, mb: 2 }}>
            <Typography variant="h6">Players</Typography>
            <Typography sx={{ mb: 1, color: "#777" }}>{users?.length ?? 0} joined</Typography>
            <Divider sx={{ mb: 1 }} />
            {users?.length ? users.map(u => (
              <Paper key={`${u.id}-${u.username}`} sx={{ p: 1, mb: 1 }}>
                <Typography fontWeight={600}>{u.username || "Guest"} {me && u.id === me.id ? <small>(you)</small> : null}</Typography>
                {u.email ? <Typography sx={{ fontSize: 12, color: "#666" }}>{u.email}</Typography> : null}
              </Paper>
            )) : <Typography sx={{ color: "#777" }}>No users yet</Typography>}
          </Paper>

          <Paper sx={{ p: 2 }}>
            <Typography variant="h6">Scoreboard</Typography>
            <Divider sx={{ my: 1 }} />
            {scoreboard?.length ? (
              <ol style={{ paddingLeft: 16, margin: 0 }}>
                {scoreboard.map(s => (
                  <li key={s.userId}>
                    <strong>{s.username}</strong> — {s.score} pts
                  </li>
                ))}
              </ol>
            ) : (
              <Typography sx={{ color: "#777" }}>No scores yet</Typography>
            )}
          </Paper>
        </Box>

        {/* Right: question */}
        <Box>
          {question ? (
            <Paper sx={{ p: 2 }}>
              <Typography variant="subtitle2" sx={{ color: "#888" }}>
                Question {index + 1} / {total}
              </Typography>
              <Typography variant="h6" sx={{ mt: 1 }}>{question.text}</Typography>

              {Array.isArray(question.options) && question.options.length > 0 ? (
                <List sx={{ mt: 1 }}>
                  {question.options.map(opt => {
                    const selected = (answers[question.id]?.selected || []).includes(opt.id);
                    return (
                      <ListItem key={opt.id} disableGutters>
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={selected}
                              onChange={(e) => toggleOption(question.id, opt.id, e.target.checked)}
                            />
                          }
                          label={opt.text || "(empty)"}
                        />
                      </ListItem>
                    );
                  })}
                </List>
              ) : (
                <textarea
                  style={{ width: "100%", minHeight: 120, marginTop: 12 }}
                  value={answers[question.id]?.text ?? ""}
                  onChange={(e) => changeTextAnswer(question.id, e.target.value)}
                  placeholder="Type your answer..."
                />
              )}

              <Box sx={{ display: "flex", gap: 1, mt: 2 }}>
                <Button
                  variant="contained"
                  onClick={handleNext}
                  disabled={!connected}
                >
                  {isLast ? "Finish" : waiting ? "Waiting..." : "Next"}
                </Button>
              </Box>
            </Paper>
          ) : (
            <Paper sx={{ p: 2 }}>
              <Typography>No question right now.</Typography>
            </Paper>
          )}
        </Box>
      </Box>

      {/* Optional global per-user timer UI (you can wire a real value or hide it) */}
      {/* <Timer timeLimit={600} showLabel /> */}
    </Box>
  );
}
