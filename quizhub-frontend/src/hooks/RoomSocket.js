import { useEffect, useRef, useState, useCallback } from "react";
import api from "../api/axios";

function normalizeUser(u) {
  return {
    id: Number(u?.id ?? u?.Id ?? 0) || 0,
    username: String(u?.username ?? u?.Username ?? "Guest"),
    email: String(u?.email ?? u?.Email ?? ""),
  };
}

function readToken() {
  const c = {
    token: sessionStorage.getItem("token"),
    access_token: sessionStorage.getItem("access_token"),
    accessToken: sessionStorage.getItem("accessToken"),
    auth: sessionStorage.getItem("auth"),
    local_token: localStorage.getItem("token"),
  };
  return c.accessToken ?? c.access_token ?? c.token ?? c.auth ?? c.local_token ?? null;
}

async function fetchProfile() {
  const token = readToken();
  if (!token) return null;
  try {
    const res = await api.get("/Users/me", { headers: { Authorization: `Bearer ${token}` } });
    const payload = res?.data?.data ?? res?.data ?? null;
    return payload ? { id: payload.id, username: payload.username, email: payload.email } : null;
  } catch {
    return null;
  }
}

export default function useRoomSocket({ roomId, wsUrl, expectedPlayers = 2 }) {
  const room = String(roomId);
  const wsRef = useRef(null);

  const [connected, setConnected] = useState(false);
  const [me, setMe] = useState(null);
  const [users, setUsers] = useState([]);
  const [scoreboard, setScoreboard] = useState([]);
  const [lobby, setLobby] = useState({ ready: 0, total: 0, expected: expectedPlayers, started: false });

  const [question, setQuestion] = useState(null);
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [myAttemptId, setMyAttemptId] = useState(null);

  // Timers: full map + derived "mine"
  const [timers, setTimers] = useState({});   // { [userId]: remainingSeconds }
  const [myRemaining, setMyRemaining] = useState(null);

  const log = useCallback((...a) => console.log("[useRoomSocket]", ...a), []);

  useEffect(() => {
    let ws;
    let cancelled = false;

    (async () => {
      const profile = (await fetchProfile()) ?? { id: 0, username: "Guest", email: "" };

      try {
        const token = readToken();
        const url = token ? `${wsUrl}?access_token=${encodeURIComponent(token)}` : wsUrl;
        ws = new WebSocket(url);
        wsRef.current = ws;
      } catch (e) {
        log("WS ctor failed", e);
        return;
      }

      ws.onopen = () => {
        if (cancelled) return;
        setConnected(true);
        setMe(profile);
        const payload = { type: "join", room, user: profile, expectedPlayers };
        try { ws.send(JSON.stringify(payload)); } catch (e) { log("send join failed", e); }
      };

      ws.onmessage = (ev) => {
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }

        switch (msg?.type) {
          case "room_snapshot": {
            setUsers(Array.isArray(msg.users) ? msg.users.map(normalizeUser) : []);
            const sb = msg.scoreboard || [];
            setScoreboard(
              sb.map(s => ({
                userId: Number(s.userId) || 0,
                username: s.username ?? "",
                score: Number(s.score) || 0,
              })).sort((a, b) => b.score - a.score)
            );
            setLobby({ ...(msg.lobby || {}), started: !!msg.started });
            setIndex(Number(msg.index) || 0);
            setTotal(Number(msg.total) || 0);
            setAtEnd(!!msg.atEnd);
            setQuestion(msg.question ?? null);
            setWaiting(!!msg.waiting);

            // timers snapshot
            if (Array.isArray(msg.timers)) {
              const map = {};
              for (const t of msg.timers) {
                const uid = Number(t.userId);
                if (!Number.isNaN(uid)) map[uid] = Number(t.remaining) || 0;
              }
              setTimers(map);
            }
            // optional direct myRemaining
            if (typeof msg.myRemaining === "number") {
              setMyRemaining(Number(msg.myRemaining));
            }
            break;
          }

          case "room_users":
            setUsers(Array.isArray(msg.users) ? msg.users.map(normalizeUser) : []);
            break;

          case "lobby_ready_update":
            setLobby((l) => ({
              ...l, ready: msg.ready ?? 0, total: msg.total ?? 0, expected: msg.expected ?? expectedPlayers
            }));
            break;

          case "start":
            setLobby((l) => ({ ...l, started: true }));
            setIndex(0);
            setTotal(Number(msg.total) || 0);
            setAtEnd(false);
            if (typeof msg.timeLimitSeconds === "number") setMyRemaining(Number(msg.timeLimitSeconds));
            break;

          case "question":
            setIndex(Number(msg.index) || 0);
            setTotal(Number(msg.total) || 0);
            setQuestion(msg.question ?? null);
            setWaiting(false);
            break;

          case "advance":
            setIndex(Number(msg.toIndex) || 0);
            setTotal(Number(msg.total) || 0);
            setQuestion(msg.question ?? null);
            setWaiting(false);
            break;

          case "end_of_questions":
            setAtEnd(true);
            setWaiting(false);
            break;

          case "scoreboard_update": {
            const sb2 = msg.scoreboard || [];
            setScoreboard(
              sb2.map(s => ({
                userId: Number(s.userId) || 0,
                username: s.username ?? "",
                score: Number(s.score) || 0,
              })).sort((a, b) => b.score - a.score)
            );
            break;
          }

          case "waiting_other":
            setWaiting(true);
            break;

          case "finish":
            setAtEnd(true);
            if (typeof msg.attemptId === "number" && msg.attemptId > 0) setMyAttemptId(msg.attemptId);
            break;

          case "timer_update": {
            if (Array.isArray(msg.players)) {
              const map = {};
              for (const p of msg.players) {
                const uid = Number(p.userId);
                if (!Number.isNaN(uid)) map[uid] = Number(p.remaining) || 0;
              }
              setTimers(map);
            }
            break;
          }

          default:
            break;
        }
      };

      ws.onclose = () => setConnected(false);
      ws.onerror  = (e) => log("WS error", e);
    })();

    return () => {
      cancelled = true;
      try {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "leave" }));
          ws.close();
        }
      } catch {console.error("Bruh")}
      setConnected(false);
      wsRef.current = null;
    };
  }, [wsUrl, room, expectedPlayers, log]);

  // Derive myRemaining from timers + me.id every time either changes
  useEffect(() => {
    const meId = Number(me?.id ?? 0);
    if (meId && timers && Object.prototype.hasOwnProperty.call(timers, meId)) {
      setMyRemaining(Number(timers[meId]) || 0);
    }
  }, [me?.id, timers]);

  // API (unchanged, no timer responsibility here)
  function sendLobbyReady() {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try { ws.send(JSON.stringify({ type: "lobby_ready", room })); return true; } catch { return false; }
  }

  function sendNext({ questionId, selectedOptionIds = [], answerText = "" }) {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({ type: "next", room, questionId, selectedOptionIds, answerText }));
      return true;
    } catch {
      return false;
    }
  }

  function sendFinish() {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try { ws.send(JSON.stringify({ type: "finish", room })); return true; } catch { return false; }
  }

  return {
    connected, me, users, scoreboard,
    lobby, question, index, total, waiting, atEnd, myAttemptId,
    myRemaining, timers,
    sendLobbyReady, sendNext, sendFinish
  };
}
