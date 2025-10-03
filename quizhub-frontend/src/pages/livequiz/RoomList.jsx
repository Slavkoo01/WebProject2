import React, { useEffect, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  Button,
  CircularProgress,
  Stack,
} from "@mui/material";
import api from "../../api/axios";

function authHeaders() {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function parseUtcIso(iso) {
  if (!iso) return null;
  iso = iso.toString().trim();
  if (!/[zZ]|[+\-]\d{2}:\d{2}$/.test(iso)) {
    iso = iso + "Z";
  }
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

function formatLocal(iso) {
  const d = parseUtcIso(iso);
  if (!d) return "—";
  const opts = {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  return d.toLocaleString(undefined, opts);
}

export default function RoomsList() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchRooms();

    const interval = setInterval(() => {
      fetchRooms();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  async function fetchRooms() {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/Rooms", { headers: authHeaders() });
      const list = res?.data?.data ?? res?.data ?? [];
      setRooms(list);
    } catch (err) {
      console.error("Failed to fetch rooms", err);
      setError("Failed to fetch rooms.");
    } finally {
      setLoading(false);
    }
  }

  function canJoinRoom(room) {
    if (!room) return false;
    if (!room.startAt) return true;
    const d = parseUtcIso(room.startAt);
    if (!d) return true;
    return d.getTime() > Date.now();
  }

  function handleJoin(room) {
    window.location.href = `/room/${room.id}`;
  }

  return (
    <Box sx={{ maxWidth: 900, mx: "auto", mt: 6, px: 2 }}>
      <Typography variant="h5" sx={{ mb: 3 }}>
        Active Rooms
      </Typography>

      {loading && (
        <Box sx={{ display: "flex", justifyContent: "center", my: 4 }}>
          <CircularProgress />
        </Box>
      )}

      {error && (
        <Typography color="error" sx={{ mb: 2 }}>
          {error}
        </Typography>
      )}

      {!loading && rooms.length === 0 && (
        <Typography>No rooms have been created.</Typography>
      )}

      <Stack spacing={2}>
        {[...rooms]
          .sort((a, b) => {
            const now = Date.now();

            const aActive = canJoinRoom(a);
            const bActive = canJoinRoom(b);
            if (aActive !== bActive) return aActive ? -1 : 1;

            const aTime = parseUtcIso(a.startAt)?.getTime() ?? Infinity;
            const bTime = parseUtcIso(b.startAt)?.getTime() ?? Infinity;

            return aTime - bTime;
          })
          .map((r) => {
            const joinAllowed = canJoinRoom(r);
            const startLabel = r.startAt ? formatLocal(r.startAt) : "Not set";
            const startedText =
              r.startAt &&
              parseUtcIso(r.startAt) &&
              parseUtcIso(r.startAt).getTime() <= Date.now()
                ? "Started"
                : `Starts: ${startLabel}`;

            return (
              <Paper
                key={`${r.id}-${r.quizTitle}`}
                sx={{
                  p: 2,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Box>
                  <Typography variant="subtitle1" fontWeight={600}>
                    {r.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {r.quizTitle || "— (no quiz)"}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{
                      mt: 0.5,
                      color: joinAllowed ? "success.main" : "error.main",
                    }}
                  >
                    {joinAllowed
                      ? "Open for joining"
                      : `Closed — ${startedText}`}
                  </Typography>
                  {r.startAt && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ mt: 0.5 }}
                    >
                      {`Start time (local): ${startLabel}`}
                    </Typography>
                  )}
                </Box>

                <Button
                  variant="contained"
                  onClick={() => handleJoin(r)}
                  disabled={!joinAllowed}
                >
                  {joinAllowed ? "Join" : "Can't join"}
                </Button>
              </Paper>
            );
          })}
      </Stack>
    </Box>
  );
}
