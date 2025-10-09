import React, { useMemo, useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Box, Paper, Typography, Divider, Button, List, ListItem, FormControlLabel, Checkbox, Radio
} from "@mui/material";
import useRoomSocket from "../../hooks/useRoomSocket";
import Timer from "../../components/Timer";

export default function Room() {
  const { id } = useParams();
  const roomId = Number(id) || 0;
  const navigate = useNavigate();

  const wsUrl =
    import.meta?.env?.VITE_WS_URL ??
    `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname}:5009/ws`;

  const {
    connected, me, users, scoreboard,
    lobby, question, index, total, waiting, atEnd, myAttemptId,
    myRemaining,
    sendLobbyReady, sendNext, sendFinish
  } = useRoomSocket({ roomId, wsUrl, expectedPlayers: 2 });

  // local answer state for current question
  const [selected, setSelected] = useState([]);
  const [text, setText] = useState("");

  useEffect(() => {
    if (myAttemptId) navigate(`/QuizAttempt/attempt/${myAttemptId}`);
  }, [myAttemptId, navigate]);

  // reset local answer when question changes
  useEffect(() => {
    setSelected([]);
    setText("");
  }, [question?.id]);

  const isMultiple = useMemo(() => {
    // backend: 1=single, 2=multiple, 3=true/false, 4=text ; if not provided assume multiple
    const t = Number(question?.type ?? 2);
    return t === 2 || t === 0 || Number.isNaN(t);
  }, [question?.type]);

  function toggleOption(optId, checked) {
    if (isMultiple) {
      setSelected((prev) => checked ? Array.from(new Set([...prev, optId])) : prev.filter(x => x !== optId));
    } else {
      setSelected(checked ? [optId] : []);
    }
  }

  function handleNextClick() {
    if (!question) return;
    const payload = {
      questionId: question.id,
      selectedOptionIds: Array.isArray(question.options) && question.options.length > 0 ? selected : [],
      answerText: (!question.options || question.options.length === 0 || Number(question.type) === 4) ? text : ""
    };
    sendNext(payload);
  }

  function handleFinishClick() {
    sendFinish();
  }

  return (
    <Box sx={{ maxWidth: 1100, mx: "auto", p: 2, display: "grid", gridTemplateColumns: "320px 1fr", gap: 2 }}>
      {/* Server-driven timer for THIS player */}

     {typeof myRemaining === "number" && myRemaining >= 0 && (
        <Timer timeLimit={myRemaining} paused={waiting} showLabel />
      )}

      {/* LEFT: Scoreboard & Lobby */}
      <Paper sx={{ p: 2 }}>
        <Typography variant="h6">Players</Typography>
        <Typography sx={{ color: "#777" }}>{users?.length ?? 0} joined</Typography>
        <Divider sx={{ my: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {users?.map(u => (
            <Paper key={`${u.id}-${u.username}`} sx={{ p: 1, background: "#2A2A2A" }}>
              <Typography fontWeight={600}>
                {u.username || "Guest"} {me && u.id === me.id ? <small>(you)</small> : null}
              </Typography>
              {u.email ? <Typography sx={{ fontSize: 12, color: "#aaa" }}>{u.email}</Typography> : null}
            </Paper>
          ))}
          {!users?.length && <Typography sx={{ color: "#777" }}>No users yet</Typography>}
        </div>

        <Divider sx={{ my: 2 }} />
        <Typography variant="h6">Scoreboard</Typography>
        {scoreboard?.length ? (
          <ol style={{ paddingLeft: 16 }}>
            {scoreboard.map((s) => (
              <li key={s.userId}><strong>{s.username}</strong> — {s.score} pts</li>
            ))}
          </ol>
        ) : <Typography sx={{ color: "#777" }}>No scores yet</Typography>}

        {!lobby.started && (
          <>
            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle2">Lobby</Typography>
            <Typography sx={{ color: "#888" }}>
              Ready: {lobby.ready}/{lobby.total} (expected {lobby.expected})
            </Typography>
            <Button sx={{ mt: 1 }} variant="contained" disabled={!connected} onClick={sendLobbyReady}>
              I’m ready
            </Button>
            <Typography sx={{ mt: 1, color: "#aaa", fontSize: 12 }}>
              Game will start only when everyone is in the room AND pressed ready.
            </Typography>
          </>
        )}
      </Paper>

      {/* RIGHT: Question / Controls */}
      <Box>
        <Paper sx={{ p: 2, mb: 2 }}>
          <Typography><strong>Room:</strong> {roomId}</Typography>
          <Typography>
            <strong>WS:</strong>{" "}
            <span style={{ color: connected ? "#2ecc71" : "#c0392b" }}>
              {connected ? "Connected" : "Disconnected"}
            </span>
          </Typography>
          <Typography><strong>You:</strong> {me?.username ?? "Guest"}</Typography>
        </Paper>

        {lobby.started ? (
          <>
            {question ? (
              <Paper sx={{ p: 2, border: "1px solid #0080FF", borderRadius: 2 }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Question {index + 1} of {total}
                </Typography>
                <Typography sx={{ mt: 1 }}>{question.text}</Typography>

                {/* Options or text */}
                {(!question.options || question.options.length === 0 || Number(question.type) === 4) ? (
                  <textarea
                    rows={5}
                    style={{ width: "100%", marginTop: 12 }}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Type your answer…"
                  />
                ) : (
                  <List>
                    {question.options.map((opt) => {
                      const checked = selected.includes(opt.id);
                      return (
                        <ListItem key={opt.id} disablePadding>
                          <FormControlLabel
                            control={isMultiple ? (
                              <Checkbox checked={checked} onChange={(e) => toggleOption(opt.id, e.target.checked)} />
                            ) : (
                              <Radio checked={checked} onChange={(e) => toggleOption(opt.id, e.target.checked)} />
                            )}
                            label={opt.text || "(empty)"}
                          />
                        </ListItem>
                      );
                    })}
                  </List>
                )}

                <Box sx={{ display: "flex", gap: 1, mt: 2 }}>
                  {!atEnd ? (
                    <Button variant="contained" onClick={handleNextClick} disabled={waiting}>
                      {waiting ? "Waiting for the other player…" : "Next"}
                    </Button>
                  ) : (
                    <Button color="success" variant="contained" onClick={handleFinishClick}>
                      Finish
                    </Button>
                  )}
                </Box>
              </Paper>
            ) : (
              <Paper sx={{ p: 2 }}><Typography>Waiting for the first question…</Typography></Paper>
            )}
          </>
        ) : (
          <Paper sx={{ p: 2 }}><Typography>Waiting in lobby… Everyone must join and press “I’m ready”.</Typography></Paper>
        )}
      </Box>
    </Box>
  );
}
