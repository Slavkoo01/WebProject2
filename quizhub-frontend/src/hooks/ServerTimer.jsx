import React, { useEffect, useRef, useState } from "react";
import { Box, Typography, Paper } from "@mui/material";

/**
 * Props:
 *  - timeLimit: number | null  (server-authoritative remaining seconds)
 *  - onExpire:  () => Promise<void> | void
 *  - showLabel: boolean
 */
export default function Timer({
  timeLimit = null,
  onExpire = null,
  showLabel = true,
}) {
  const [remaining, setRemaining] = useState(
    typeof timeLimit === "number" ? Math.max(0, Math.floor(timeLimit)) : null
  );
  const expiredRef = useRef(false);

  // Whenever server pushes a new remaining value, update display
  useEffect(() => {
    if (typeof timeLimit === "number") {
      setRemaining(Math.max(0, Math.floor(timeLimit)));
    } else {
      setRemaining(null);
    }
    // reset expire guard when timer restarts
    expiredRef.current = false;
  }, [timeLimit]);

  // Fire onExpire once when remaining hits 0
  useEffect(() => {
    if (remaining === 0 && !expiredRef.current) {
      expiredRef.current = true;
      (async () => {
        try {
          if (typeof onExpire === "function") await onExpire();
        } catch (err) {
          console.error("Timer onExpire failed:", err);
        }
      })();
    }
  }, [remaining, onExpire]);

  if (remaining == null) return null;

  function format(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60).toString().padStart(2, "0");
    const ss = Math.floor(s % 60).toString().padStart(2, "0");
    return hh > 0 ? `${hh.toString().padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  const low = remaining <= 30;

  // 🎨 Dark theme styling
  const cardBg = low ? "#3A1E1E" : "#2A2A2A";
  const textColor = low ? "#FF5C5C" : "#FFFFFF";
  const labelColor = "#A3A3A3";
  const borderColor = low ? "rgba(255, 92, 92, 0.4)" : "rgba(255,255,255,0.1)";
  const glow = low ? "0 0 10px rgba(255, 92, 92, 0.3)" : "0 0 6px rgba(22, 136, 62, 0.3)";

  return (
    <Box aria-live="polite" sx={{ position: "fixed", top: 16, right: 16, zIndex: 2000 }}>
      <Paper
        elevation={6}
        sx={{
          p: 1.2,
          minWidth: 110,
          textAlign: "center",
          bgcolor: cardBg,
          border: `1px solid ${borderColor}`,
          boxShadow: glow,
          borderRadius: "0.5rem",
        }}
      >
        {showLabel && (
          <Typography variant="caption" sx={{ display: "block", color: labelColor }}>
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
