import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  TextField,
  Select,
  MenuItem,
  Button,
  Grid,
  Chip,
  CircularProgress,
  Stack,
  OutlinedInput,
} from "@mui/material";
import api from "../api/axios";
import { useNavigate } from "react-router-dom";

const CATEGORY_MAP = {
  1: "Programming",
  2: "History",
  3: "Geography",
  4: "Literature",
  5: "Art",
  6: "Music",
  7: "Sports",
  8: "Movies",
};

const CATEGORY_VALUES = Object.values(CATEGORY_MAP);

export default function QuizList() {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  // now multiple categories (array of names)
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedDifficulty, setSelectedDifficulty] = useState("all");

  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    api
      .get("/Quiz")
      .then((r) => {
        const data = r?.data?.data ?? r?.data ?? [];
        if (mounted) setQuizzes(Array.isArray(data) ? data : []);
      })
      .catch((e) => {
        console.error("Failed to load quizzes:", e?.response?.data ?? e);
        if (mounted) {
          setQuizzes([]);
          setError("Cannot load quizzes at the moment.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => (mounted = false);
  }, []);

  // helpers -- time helpers unchanged (omitted here for brevity but you already have them)
  function parseTimeStringToSeconds(raw) {
    if (raw == null) return null;
    if (typeof raw === "number" && !Number.isNaN(raw)) {
      return raw > 100000 ? Math.floor(raw / 1000) : Math.floor(raw);
    }
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (/^\d+$/.test(trimmed)) {
        const n = Number(trimmed);
        return n > 100000 ? Math.floor(n / 1000) : Math.floor(n);
      }
      if (/^\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(trimmed)) {
        const parts = trimmed.split(":").map((p) => Number(p));
        if (parts.length === 3)
          return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
      }
      const n = Number(trimmed);
      if (!Number.isNaN(n))
        return n > 100000 ? Math.floor(n / 1000) : Math.floor(n);
      return null;
    }
    return null;
  }

  function formatSecondsToClock(sec) {
    if (sec == null) return "-";
    const s = Number(sec);
    if (Number.isNaN(s)) return "-";
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = Math.floor(s % 60);
    if (hh > 0) {
      return `${hh.toString().padStart(2, "0")}:${mm
        .toString()
        .padStart(2, "0")}:${ss.toString().padStart(2, "0")}`;
    }
    return `${mm.toString().padStart(2, "0")}:${ss
      .toString()
      .padStart(2, "0")}`;
  }

  // NEW: robust extractor that returns array of category NAMES (strings) for a quiz object q
  function getQuizCategories(q) {
    if (!q) return [];

    const results = new Set();

    // 1) try canonical fields (Categories / categories)
    const candArrays = [q.Categories, q.categories, q.Categorys, q.Categoryies];
    for (const arr of candArrays) {
      if (!arr) continue;
      if (Array.isArray(arr)) {
        for (const it of arr) {
          if (it == null) continue;
          // it might be number, string or object { category: X } or { Category: X }
          if (typeof it === "number") {
            if (CATEGORY_MAP[it]) results.add(CATEGORY_MAP[it]);
            else results.add(String(it));
          } else if (typeof it === "string") {
            const s = it.trim();
            // if numeric string:
            const n = Number(s);
            if (!Number.isNaN(n) && CATEGORY_MAP[n])
              results.add(CATEGORY_MAP[n]);
            else results.add(s);
          } else if (typeof it === "object") {
            const v =
              it.category ??
              it.Category ??
              it.CategoryId ??
              it.categoryId ??
              it.value;
            if (v == null) continue;
            if (typeof v === "number") {
              if (CATEGORY_MAP[v]) results.add(CATEGORY_MAP[v]);
              else results.add(String(v));
            } else {
              const s = String(v).trim();
              const n = Number(s);
              if (!Number.isNaN(n) && CATEGORY_MAP[n])
                results.add(CATEGORY_MAP[n]);
              else results.add(s);
            }
          }
        }
        if (results.size > 0) return Array.from(results);
      }
    }

    // 2) other candidate fields (tags, topic, etc.)
    const otherCandidates = [
      q.tags,
      q.tag,
      q.topic,
      q.topics,
      q.category,
      q.categoryName,
      q.category_name,
      q.quizCategory,
    ];
    for (const cand of otherCandidates) {
      if (!cand) continue;
      if (Array.isArray(cand)) {
        for (const t of cand) {
          if (!t) continue;
          const s = String(t).trim();
          // map to standard name if possible
          for (const v of CATEGORY_VALUES) {
            if (v.toLowerCase() === s.toLowerCase()) {
              results.add(v);
              break;
            }
          }
        }
        if (results.size > 0) return Array.from(results);
      } else {
        const s = String(cand).trim();
        for (const v of CATEGORY_VALUES) {
          if (v.toLowerCase() === s.toLowerCase()) {
            results.add(v);
            break;
          }
        }
        if (results.size > 0) return Array.from(results);
      }
    }

    return Array.from(results);
  }

  function getQuizDifficultyValue(q) {
    if (!q) return null;
    if (typeof q.difficulty === "number") return q.difficulty;
    if (typeof q.difficulty === "string") {
      const lc = q.difficulty.toLowerCase();
      if (lc.includes("easy") || lc.includes("lako")) return 1;
      if (lc.includes("medium") || lc.includes("sred")) return 2;
      if (lc.includes("hard") || lc.includes("tež") || lc.includes("tesko"))
        return 3;
      const n = Number(q.difficulty);
      if (!Number.isNaN(n)) return n;
    }
    if (typeof q.difficultyLevel === "number") return q.difficultyLevel;
    if (typeof q.level === "number") return q.level;
    return null;
  }

  function difficultyLabel(d) {
    if (d == null) return "-";
    if (typeof d === "number") {
      if (d <= 1) return "Easy";
      if (d === 2) return "Medium";
      return "Hard";
    }
    const s = String(d).toLowerCase();
    if (s.includes("easy") || s.includes("lako")) return "Easy";
    if (s.includes("medium") || s.includes("sred")) return "Medium";
    if (s.includes("hard") || s.includes("tež") || s.includes("tesko"))
      return "Hard";
    return String(d);
  }

  const categories = useMemo(() => CATEGORY_VALUES, []);
  const filteredQuizzes = useMemo(() => {
    const kw = (search ?? "").trim().toLowerCase();
    return quizzes.filter((q) => {
      if (kw) {
        const hay =
          (q.title ?? "") +
          " " +
          (q.description ?? "") +
          " " +
          (Array.isArray(q.tags) ? q.tags.join(" ") : "");
        if (!hay.toLowerCase().includes(kw)) return false;
      }

      // categories: if user selected none => "all"
      if (selectedCategories && selectedCategories.length > 0) {
        const qCats = getQuizCategories(q) || [];
        if (qCats.length === 0) return false;
        // require that quiz has at least one selected category
        const found = qCats.some((qc) =>
          selectedCategories.some(
            (sel) => String(sel).toLowerCase() === String(qc).toLowerCase()
          )
        );
        if (!found) return false;
      }

      if (selectedDifficulty && selectedDifficulty !== "all") {
        const dv = getQuizDifficultyValue(q);
        if (dv == null) return false;
        if (Number(dv) !== Number(selectedDifficulty)) return false;
      }
      return true;
    });
  }, [quizzes, search, selectedCategories, selectedDifficulty]);

  async function startQuiz(quiz) {
    try {
      const quizId = quiz?.id;
      const res = await api.post("/QuizAttempt/start", { quizId });
      const payload = res?.data?.data ?? res?.data ?? null;

      const attemptId =
        payload?.attemptId ??
        payload?.AttemptId ??
        payload?.Attempt?.attemptId ??
        null;

      if (!attemptId) {
        alert("Server did not return an attemptId.");
        return;
      }

      const payloadTimeLimit =
        payload?.timeLimit ??
        payload?.TimeLimit ??
        payload?.Attempt?.timeLimit ??
        null;
      const quizTimeLimit =
        quiz?.TimeLimit ??
        quiz?.timeLimit ??
        quiz?.time_limit ??
        quiz?.timeLimitSeconds ??
        null;
      const raw = payloadTimeLimit ?? quizTimeLimit ?? null;
      const normalizedTimeLimit = parseTimeStringToSeconds(raw);

      navigate("/question-page", {
        state: {
          quizId,
          attemptId,
          token: api.defaults.headers.common.Authorization,
          timeLimit: normalizedTimeLimit,
        },
      });
    } catch (err) {
      console.error("Failed to start attempt:", err?.response?.data ?? err);
      if (err?.response?.status === 401) {
        alert("You are not authenticated — please log in and try again.");
      } else {
        alert("Unable to start quiz. See console for details.");
      }
    }
  }

  if (loading)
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
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
        <Typography variant="h5">Quizzes</Typography>
        <Typography variant="body2">
          Showing: <strong>{filteredQuizzes.length}</strong> / {quizzes.length}
        </Typography>
      </Box>

      <Paper sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={5}>
            <TextField
              fullWidth
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
            />
          </Grid>

          <Grid item xs={6} md={2}>
            <Select
              multiple
              fullWidth
              displayEmpty
              value={selectedCategories}
              onChange={(e) => {
                const val = e.target.value;
                // ensure array of strings
                setSelectedCategories(Array.isArray(val) ? val : [val]);
              }}
              input={<OutlinedInput label="Categories" />}
              renderValue={(selected) => {
                if (!selected || selected.length === 0) return "All categories";
                return (
                  <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                    {selected.map((v) => (
                      <Chip key={v} size="small" label={v} />
                    ))}
                  </Box>
                );
              }}
            >
              {categories.map((c) => (
                <MenuItem key={c} value={c}>
                  {c}
                </MenuItem>
              ))}
            </Select>
          </Grid>

          <Grid item xs={6} md={2}>
            <Select
              fullWidth
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value)}
            >
              <MenuItem value="all">All difficulties</MenuItem>
              <MenuItem value={1}>Easy</MenuItem>
              <MenuItem value={2}>Medium</MenuItem>
              <MenuItem value={3}>Hard</MenuItem>
            </Select>
          </Grid>

          <Grid
            item
            xs={12}
            md={3}
            sx={{ textAlign: { xs: "left", md: "right" } }}
          >
            <Button
              variant="outlined"
              onClick={() => {
                setSearch("");
                setSelectedCategories([]);
                setSelectedDifficulty("all");
              }}
            >
              Reset filters
            </Button>
          </Grid>
        </Grid>
      </Paper>

      <Stack spacing={2}>
        {filteredQuizzes.length === 0 && (
          <Paper sx={{ p: 3 }}>No quizzes found.</Paper>
        )}

        {filteredQuizzes.map((q) => {
          const timeRaw =
            q?.TimeLimit ??
            q?.timeLimit ??
            q?.time_limit ??
            q?.timeLimitSeconds ??
            q?.timeLimitInSeconds ??
            null;
          const parsed = parseTimeStringToSeconds(timeRaw);
          const timeLabel = parsed != null ? formatSecondsToClock(parsed) : "-";
          const cats = getQuizCategories(q) ?? ["-"];
          const diffVal = getQuizDifficultyValue(q);
          const diffLabel = difficultyLabel(diffVal);
          const numQuestions =
            q?.numberOfQuestions ??
            q?.numberOfQuestion ??
            q?.questionsCount ??
            "-";

          return (
            <Paper
              key={q.id}
              sx={{
                p: 2,
                display: "flex",
                gap: 2,
                alignItems: "center",
                justifyContent: "space-between",
                flexDirection: { xs: "column", md: "row" },
              }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 2,
                  }}
                >
                  <Box sx={{ width: { md: "65%" } }}>
                    <Typography variant="h6" noWrap>
                      {q.title}
                    </Typography>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ mt: 1 }}
                    >
                      {q.description}
                    </Typography>
                  </Box>
                </Box>

                <Box sx={{ mt: 2, display: "flex", gap: 1, flexWrap: "wrap" }}>
                  <Chip label={`Questions: ${numQuestions}`} />
                  <Chip label={`Difficulty: ${diffLabel}`} />
                  <Chip label={`Time limit: ${timeLabel}`} />
                  {cats.length > 0 ? (
                    <Chip label={`Category: ${cats.join(", ")}`} />
                  ) : null}
                </Box>
              </Box>

              <Box sx={{ mt: { xs: 1, md: 0 }, display: "flex", gap: 1 }}>
                <Button variant="contained" onClick={() => startQuiz(q)}>
                  Start
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => navigate(`/leaderboard/${q.id}`)}
                >
                  Leaderboard
                </Button>
              </Box>
            </Paper>
          );
        })}
      </Stack>
    </Box>
  );
}
