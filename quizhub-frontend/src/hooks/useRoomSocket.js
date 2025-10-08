// src/hooks/useRoomSocket.js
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

export default function useRoomSocket({ roomId, wsUrl }) {
  const room = String(roomId);
  const wsRef = useRef(null);

  const [connected, setConnected] = useState(false);
  const [users, setUsers] = useState([]);
  const [me, setMe] = useState(null);

  const [question, setQuestion] = useState(null);   // { id, text, options[] }
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);

  const [waiting, setWaiting] = useState(false);
  const [scoreboard, setScoreboard] = useState([]); // [{ userId, username, score }]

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
        const payload = { type: "join", room, user: profile };
        try { ws.send(JSON.stringify(payload)); } catch (e) { log("send join failed", e); }
      };

      ws.onmessage = (ev) => {
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }

        switch (msg?.type) {
          case "room_users": {
            const list = Array.isArray(msg.users) ? msg.users.map(normalizeUser) : [];
            setUsers(list);
            break;
          }
          case "user_joined": {
            const u = normalizeUser(msg.user);
            setUsers((prev) => (prev.some(x => x.id === u.id) ? prev : [...prev, u]));
            break;
          }
          case "user_left": {
            const u = normalizeUser(msg.user);
            setUsers((prev) => prev.filter((x) => x.id !== u.id));
            break;
          }
          case "question": {
            const q = msg.question ?? null;
            setIndex(msg.index ?? 0);
            setTotal(msg.total ?? 0);
            setQuestion(q ? { id: q.id, text: q.text, options: q.options || [] } : null);
            setWaiting(false);
            break;
          }
          case "advance": {
            const q = msg.question ?? null;
            setIndex(msg.toIndex ?? 0);
            setTotal(msg.total ?? 0);
            setQuestion(q ? { id: q.id, text: q.text, options: q.options || [] } : null);
            setWaiting(false);
            break;
          }
          case "finish": {
            setQuestion(null);
            setWaiting(false);
            break;
          }
          case "next_ack": {
            setWaiting(!msg.allReady);
            break;
          }
          case "scoreboard_update": {
            const sb = Array.isArray(msg.scoreboard) ? msg.scoreboard : [];
            setScoreboard(sb.map(s => ({
              userId: Number(s.userId) || 0,
              username: s.username ?? "",
              score: Number(s.score ?? 0)
            })).sort((a,b)=>b.score-a.score));
            break;
          }
          case "score_update": {
            const u = msg.user || {};
            const uid = Number(u.id) || 0;
            const username = u.username ?? "";
            const score = Number(msg.score ?? 0) || 0;
            setScoreboard(prev => {
              const map = new Map(prev.map(p => [p.userId, { ...p }]));
              const ex = map.get(uid);
              if (ex) map.set(uid, { ...ex, username, score });
              else map.set(uid, { userId: uid, username, score });
              return Array.from(map.values()).sort((a,b)=>b.score-a.score);
            });
            break;
          }
          case "fastest_awarded": {
            // purely informational; scoreboard will already reflect via score_update
            break;
          }
          default: break;
        }
      };

      ws.onclose = () => setConnected(false);
      ws.onerror = (e) => log("WS error", e);
    })();

    return () => {
      cancelled = true;
      try {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "leave" }));
          ws.close();
        }
      } catch {}
      setConnected(false);
      wsRef.current = null;
    };
  }, [wsUrl, room, log]);

  function sendNext({ questionId, selectedOptionIds = [], answerText = "" }) {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({
        type: "next",
        room,
        questionId,
        selectedOptionIds,
        answerText
      }));
      return true;
    } catch { return false; }
  }

  return {
    connected,
    users,
    me,
    question,    // { id, text, options[] }
    index,
    total,
    waiting,
    scoreboard,
    sendNext
  };
}
