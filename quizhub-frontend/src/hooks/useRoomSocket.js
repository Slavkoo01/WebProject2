import { useEffect, useRef, useState, useCallback } from "react";
import api from "../api/axios";

function normalizeUser(u) {
  const rawId = u?.id ?? u?.Id ?? 0;
  const id = Number(rawId) || 0;
  const username = (u?.username ?? u?.Username ?? "") + "";
  const email = (u?.email ?? u?.Email ?? "") + "";
  return { id, username, email };
}

export default function useRoomSocket({ roomId, wsUrl }) {
  const roomName = `room-${roomId}`;
  const wsRef = useRef(null);
  const seqRef = useRef(0);
  const subscribersRef = useRef(new Set());

  const [connected, setConnected] = useState(false);
  const [user, setUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [statusText, setStatusText] = useState("Još nije prebačeno");
  const [lastRaw, setLastRaw] = useState("");
  const [parsedLast, setParsedLast] = useState(null);
  const [parsedSeq, setParsedSeq] = useState(0);
  const [logs, setLogs] = useState([]);
  const [scoreboard, setScoreboard] = useState([]);

  const log = useCallback((...args) => {
    console.log("[useRoomSocket]", ...args);
    setLogs((l) => {
      const next = [
        ...l,
        args
          .map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a)))
          .join(" "),
      ];
      return next.slice(-200);
    });
  }, []);

  useEffect(() => {
    connect();
    return () => disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsUrl, roomId]);

  function subscribe(fn) {
    if (typeof fn !== "function") return () => {};
    subscribersRef.current.add(fn);
    return () => subscribersRef.current.delete(fn);
  }

  function notifySubscribers(parsed) {
    try {
      for (const fn of Array.from(subscribersRef.current)) {
        try {
          fn(parsed);
        } catch (e) {
          console.error("[useRoomSocket] subscriber error:", e);
        }
      }
    } catch (e) {
      console.error("[useRoomSocket] notifySubscribers error:", e);
    }
  }

  function readTokenFromStorage() {
    const candidates = {
      token: sessionStorage.getItem("token"),
      access_token: sessionStorage.getItem("access_token"),
      accessToken: sessionStorage.getItem("accessToken"),
      auth: sessionStorage.getItem("auth"),
      local_token: localStorage.getItem("token"),
    };
    return (
      candidates.accessToken ??
      candidates.access_token ??
      candidates.token ??
      candidates.auth ??
      candidates.local_token ??
      null
    );
  }

  async function fetchProfile() {
    try {
      const token = readTokenFromStorage();
      if (!token) return null;
      const res = await api.get("/Users/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = res?.data?.data ?? res?.data ?? null;
      return payload;
    } catch (e) {
      log(
        "fetch profile failed",
        e?.response?.status ?? "no-status",
        e?.response?.data ?? e?.message ?? e
      );
      return null;
    }
  }

  async function connect() {
    if (wsRef.current) {
      const rs = wsRef.current.readyState;
      if (rs === WebSocket.OPEN || rs === WebSocket.CONNECTING) return;
    }

    const token = readTokenFromStorage();
    const url = token
      ? `${wsUrl}?access_token=${encodeURIComponent(token)}`
      : wsUrl;

    try {
      wsRef.current = new WebSocket(url);
    } catch (e) {
      log("WebSocket constructor failed", e);
      return;
    }

    wsRef.current.onopen = async () => {
      log("WS onopen", url);
      setConnected(true);

      const profile = await fetchProfile();
      setUser(profile);

      const payload = {
        type: "join",
        room: roomName,
        user: {
          id: profile?.id ?? 0,
          username: profile?.username ?? profile?.Username ?? "Guest",
          email: profile?.email ?? profile?.Email ?? "",
        },
      };
      try {
        wsRef.current.send(JSON.stringify(payload));
        log("sent join payload", payload);
      } catch (e) {
        log("send join failed", e);
      }
    };

    wsRef.current.onmessage = (ev) => {
      const seq = ++seqRef.current;
      setLastRaw(ev.data);

      let msg = null;
      try {
        msg = JSON.parse(ev.data);
      } catch (err) {
        const newParsed = { raw: ev.data, msg: null, seq };
        setParsedLast(() => newParsed);
        setParsedSeq(seq);
        notifySubscribers(newParsed);
        log("invalid json", err);
        return;
      }

      const newParsed = { raw: ev.data, msg, seq };
      setParsedLast(() => newParsed);
      setParsedSeq(seq);
      notifySubscribers(newParsed);

      // ---------- Authoritative scoreboard snapshot ----------
      if (msg?.type === "scoreboard_update") {
        // Expecting payload: { type: "scoreboard_update", scoreboard: [ ... ] }
        try {
          const rawSb = Array.isArray(msg.scoreboard) ? msg.scoreboard : [];
          // normalize items to expected local shape
          const normalized = rawSb.map((s) => ({
            userId: Number(s.userId) || 0,
            username: s.username ?? s.UserName ?? "",
            score: Number(s.score ?? 0),
            percentage: Number(s.percentage ?? 0),
            attemptId: s.attemptId ?? null,
            questionId: s.questionId ?? null,
            isCompleted: !!s.isCompleted,
          }));
          // replace authoritative scoreboard atomically
          setScoreboard(normalized);
          console.info(
            "[useRoomSocket] applied authoritative scoreboard_update",
            normalized
          );
        } catch (e) {
          console.error(
            "[useRoomSocket] error applying scoreboard_update",
            e,
            msg
          );
        }
        // continue: subscribers already got parsed message above
      }

      // ---------- Score / Fastest (partial / incremental) ----------
      if (msg?.type === "score_update") {
        const u = normalizeUser(msg.user ?? {});
        const scoreNum = Number(msg.score ?? 0) || 0;
        const percNum = Number(msg.percentage ?? 0) || 0;
        const entry = {
          userId: u.id,
          username: u.username,
          score: scoreNum,
          percentage: percNum,
          attemptId: msg.attemptId ?? null,
          questionId: msg.questionId ?? null,
        };
        log("WS received score_update:", ev.data, "parsed:", entry);

        setScoreboard((prev) => {
          // merge into existing map but don't overwrite the entire authoritative snapshot if it was just applied
          const byId = new Map(prev.map((p) => [Number(p.userId), { ...p }]));
          const existing = byId.get(entry.userId);
          if (existing) {
            byId.set(entry.userId, { ...existing, ...entry });
          } else {
            byId.set(entry.userId, entry);
          }
          const next = Array.from(byId.values())
            .map((x) => ({ ...x }))
            .sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
          return next;
        });
      }

      if (msg?.type === "fastest_awarded") {
        const u = normalizeUser(msg.user ?? {});
        const pointsBonus = Number(msg.points ?? 1) || 0;
        log("fastest_awarded received:", {
          userId: u.id,
          pointsBonus,
          questionId: msg.questionId,
        });

        setScoreboard((prev) => {
          const byId = new Map(prev.map((p) => [Number(p.userId), { ...p }]));
          const existing = byId.get(u.id);
          if (existing) {
            byId.set(u.id, {
              ...existing,
              score: Number(existing.score ?? 0) + pointsBonus,
            });
          } else {
            byId.set(u.id, {
              userId: u.id,
              username: u.username,
              score: pointsBonus,
              percentage: 0,
            });
          }
          const next = Array.from(byId.values())
            .map((x) => ({ ...x }))
            .sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
          return next;
        });

        setStatusText(
          msg.text ??
            `Fastest awarded to ${u.username ?? "someone"} (+${pointsBonus})`
        );
      }

      if (msg?.type === "fastest_reset") {
        setStatusText(msg.text ?? "Fastest indikator resetovan");
      }

      // ---------- Other message types ----------
      switch (msg.type) {
        case "room_users":
          {
            const normalizedUsers = (msg.users || []).map(normalizeUser);
            setUsers(normalizedUsers);
            // Ensure scoreboard has entries for users if missing (but don't overwrite authoritative scoreboard)
            setScoreboard((prev) => {
              const byId = new Map(prev.map((p) => [Number(p.userId), p]));
              for (const u of normalizedUsers) {
                if (!byId.has(u.id)) {
                  byId.set(u.id, {
                    userId: u.id,
                    username: u.username,
                    score: 0,
                    percentage: 0,
                  });
                } else {
                  const existing = byId.get(u.id);
                  if (existing.username !== u.username) {
                    byId.set(u.id, { ...existing, username: u.username });
                  }
                }
              }
              const next = Array.from(byId.values()).sort(
                (a, b) => Number(b.score || 0) - Number(a.score || 0)
              );
              return next;
            });
          }
          break;

        case "user_joined": {
          const u = normalizeUser(msg.user);
          setUsers((prev) => {
            if (prev.find((x) => x.id === u.id && x.username === u.username))
              return prev;
            return [...prev, u];
          });
          setScoreboard((prev) => {
            if (prev.find((x) => x.userId === u.id)) return prev;
            return [
              ...prev,
              { userId: u.id, username: u.username, score: 0, percentage: 0 },
            ].sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
          });
          break;
        }

        case "user_left": {
          const u = normalizeUser(msg.user);
          setUsers((prev) =>
            prev.filter((x) => !(x.id === u.id && x.username === u.username))
          );
          setScoreboard((prev) => prev.filter((x) => x.userId !== u.id));
          break;
        }

        case "switch_progress":
          setStatusText(msg.text ?? `Progress: ${msg.user ?? ""}`);
          break;
        case "switch_done":
          setStatusText(msg.text ?? "Prebačeno");
          break;
        case "message":
          log("chat message", msg);
          break;
        default:
          // unknown types already notified to subscribers
          break;
      }
    };

    wsRef.current.onclose = (ev) => {
      log("WS onclose", ev.code, ev.reason, ev.wasClean);
      setConnected(false);
    };

    wsRef.current.onerror = (err) => {
      log("WS onerror", err);
    };
  }

  function disconnect() {
    if (!wsRef.current) return;
    try {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: "leave" }));
        } catch {}
      }
      wsRef.current.close();
    } catch (e) {
      log("disconnect error", e);
    } finally {
      wsRef.current = null;
      setConnected(false);
    }
  }

  function sendMessage(text) {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      log("sendMessage aborted, WS not open", wsRef.current?.readyState);
      return false;
    }
    const payload = {
      type: "message",
      room: roomName,
      text,
      from: user?.username ?? "Guest",
    };
    log("sendMessage payload", payload);
    wsRef.current.send(JSON.stringify(payload));
    return true;
  }

  function sendSwitch(questionId = null, attemptId = null) {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      log("sendSwitch aborted, WS not open", wsRef.current?.readyState);
      return false;
    }

    const payload = {
      type: "switch",
      room: roomName,
      user: {
        id: user?.id ?? 0,
        username: user?.username ?? "Guest",
        email: user?.email ?? "",
      },
      ...(questionId != null ? { questionId } : {}),
      ...(attemptId != null ? { attemptId } : {}),
    };

    console.trace("sendSwitch called", { payload });
    try {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    } catch (e) {
      log("sendSwitch send failed", e);
      return false;
    }
  }

  function sendScoreUpdate(
    score,
    percentage,
    attemptId = null,
    questionId = null
  ) {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      log("sendScoreUpdate aborted, WS not open", wsRef.current?.readyState);
      return false;
    }

    const payload = {
      type: "score",
      room: roomName,
      user: { id: user?.id ?? 0, username: user?.username ?? "Guest" },
      score,
      percentage,
      ...(attemptId != null ? { attemptId } : {}),
      ...(questionId != null ? { questionId } : {}),
    };

    console.trace(
      "sendScoreUpdate payload",
      payload,
      "WS readyState:",
      wsRef.current.readyState
    );
    try {
      wsRef.current.send(JSON.stringify(payload));
      log("sendScoreUpdate actually sent payload");
      return true;
    } catch (e) {
      log("sendScoreUpdate send failed", e);
      return false;
    }
  }

  return {
    wsRef,
    connected,
    user,
    users,
    statusText,
    lastRaw,
    parsedLast,
    parsedSeq,
    logs,
    scoreboard,
    subscribe,
    connect,
    disconnect,
    sendMessage,
    sendSwitch,
    sendScoreUpdate,
  };
}
