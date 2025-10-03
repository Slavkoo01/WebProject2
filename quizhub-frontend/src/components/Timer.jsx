import React, { useEffect, useRef, useState } from "react";
import { Box, Typography, Paper } from "@mui/material";
import api from "../api/axios";

function parseToSeconds(raw) {
  if (raw == null) return null;
  if (typeof raw === "number" && !Number.isNaN(raw)) {
    // treat large numbers as ms (heuristic): >100000 -> ms
    if (raw > 100000) return Math.floor(raw / 1000);
    return Math.floor(raw);
  }
  if (typeof raw === "string") {
    const s = raw.trim();
    // HH:mm:ss or mm:ss
    if (/^\d{1,2}:\d{2}:\d{2}$/.test(s)) {
      const [h, m, sec] = s.split(":").map(Number);
      return h * 3600 + m * 60 + sec;
    }
    if (/^\d{1,2}:\d{2}$/.test(s)) {
      const [m, sec] = s.split(":").map(Number);
      return m * 60 + sec;
    }
    // plain number string
    const n = Number(s);
    if (!Number.isNaN(n)) {
      if (n > 100000) return Math.floor(n / 1000);
      return Math.floor(n);
    }
  }
  return null;
}

export default function Timer({
  timeLimit = null,
  onExpire = null,
  attemptId = null,
  authHeader = null,
  showLabel = true,
}) {
  const [remaining, setRemaining] = useState(() => parseToSeconds(timeLimit));
  const intervalRef = useRef(null);
  const expiredRef = useRef(false);

  useEffect(() => {
    setRemaining(parseToSeconds(timeLimit));
    expiredRef.current = false;
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [timeLimit]);

  useEffect(() => {
    if (remaining == null) return;
    // clear if already running
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    intervalRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r == null) return null;
        if (r <= 1) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
          return 0;
        }
        return r - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [remaining !== null]); // restart effect when remaining becomes non-null

  useEffect(() => {
    if (remaining === 0 && !expiredRef.current) {
      expiredRef.current = true;

      (async () => {
        try {
          if (typeof onExpire === "function") {
            await onExpire();
            return;
          }

          // fallback: try to finish attempt using attemptId + authHeader
          if (!attemptId || !authHeader) {
            console.warn("Timer expired but no onExpire and missing attemptId/authHeader fallback.");
            return;
          }

          await api.post(
            "/QuizAttempt/finish",
            { attemptId, AttemptId: attemptId },
            { headers: { Authorization: authHeader, "Content-Type": "application/json" } }
          );
        } catch (err) {
          console.error("Timer auto-finish failed:", err);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  if (remaining == null) return null;

  // Format HH:MM:SS if >= 3600 else MM:SS
  function format(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60)
      .toString()
      .padStart(2, "0");
    const ss = Math.floor(s % 60)
      .toString()
      .padStart(2, "0");
    return hh > 0 ? `${hh.toString().padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  // color warning when low
  const low = remaining <= 30;
  const warnBg = low ? "#fff1f0" : "#ffffff";
  const border = low ? "1px solid rgba(220, 38, 38, 0.12)" : "1px solid rgba(0,0,0,0.06)";
  const textColor = low ? "#dc2626" : "inherit";

  return (
    <Box aria-live="polite" sx={{ position: "fixed", top: 16, right: 16, zIndex: 2000 }}>
      <Paper
        elevation={3}
        sx={{
          p: 1,
          minWidth: 100,
          textAlign: "center",
          bgcolor: warnBg,
          border,
        }}
      >
        {showLabel && (
          <Typography variant="caption" sx={{ display: "block", color: "#6b7280" }}>
            Preostalo
          </Typography>
        )}
        <Typography variant="h6" sx={{ fontWeight: 700, color: textColor }}>
          {format(remaining)}
        </Typography>
      </Paper>
    </Box>
  );
}
