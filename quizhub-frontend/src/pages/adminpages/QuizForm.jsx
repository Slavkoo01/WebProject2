import React, { useEffect, useState } from "react";
import {
  Box,
  TextField,
  Typography,
  Paper,
  Grid,
  Button,
  MenuItem,
  CircularProgress,
  Alert,
  Stack,
  Select,
  OutlinedInput,
  Chip,
  FormControl,
  InputLabel,
} from "@mui/material";
import { useNavigate, useParams } from "react-router-dom";
import Datetime from "react-datetime";
import moment from "moment";
import api from "../../api/axios";
import "react-datetime/css/react-datetime.css";

function authHeaders() {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const difficultyOptions = [
  { value: 1, label: "Easy" },
  { value: 2, label: "Medium" },
  { value: 3, label: "Hard" },
];
const categoryOptions = [
  { value: 1, label: "Programming" },
  { value: 2, label: "History" },
  { value: 3, label: "Geography" },
  { value: 4, label: "Literature" },
  { value: 5, label: "Art" },
  { value: 6, label: "Music" },
  { value: 7, label: "Sports" },
  { value: 8, label: "Movies" },
];

export default function QuizForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [form, setForm] = useState({
    title: "",
    description: "",
    difficulty: 1,
    categories: [],
    timeLimit: "00:01:00",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (isEdit) load();
  }, [id]);

  function parseCategoriesResponse(q) {
    if (!q) return [];
    const out = [];
    const arr =
      q.Categories ?? q.categories ?? q.Categorys ?? q.categorys ?? null;
    if (Array.isArray(arr)) {
      for (const it of arr) {
        if (it == null) continue;
        if (typeof it === "number") out.push(it);
        else if (typeof it === "string") {
          const n = Number(it);
          if (!Number.isNaN(n)) out.push(n);
          else {
            const found = categoryOptions.find(
              (co) => co.label.toLowerCase() === it.trim().toLowerCase()
            );
            if (found) out.push(found.value);
          }
        } else if (typeof it === "object") {
          const v =
            it.category ??
            it.Category ??
            it.value ??
            it.CategoryId ??
            it.categoryId;
          if (v == null) continue;
          if (typeof v === "number") out.push(v);
          else {
            const n = Number(String(v));
            if (!Number.isNaN(n)) out.push(n);
            else {
              const found = categoryOptions.find(
                (co) =>
                  co.label.toLowerCase() === String(v).trim().toLowerCase()
              );
              if (found) out.push(found.value);
            }
          }
        }
      }
    } else if (q.category != null) {
      const v = q.category;
      if (typeof v === "number") out.push(v);
      else {
        const n = Number(String(v));
        if (!Number.isNaN(n)) out.push(n);
        else {
          const found = categoryOptions.find(
            (co) => co.label.toLowerCase() === String(v).trim().toLowerCase()
          );
          if (found) out.push(found.value);
        }
      }
    }
    // dedupe
    return Array.from(new Set(out));
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/Quiz/GetQuizWithoutQuestions/${id}`, {
        headers: authHeaders(),
      });
      const q = res.data?.data ?? {};
      const timeLimit = q.timeLimit ?? q.TimeLimit ?? form.timeLimit;
      setForm((prev) => ({
        ...prev,
        title: q.title ?? "",
        description: q.description ?? "",
        difficulty: q.difficulty ?? 1,
        categories: parseCategoriesResponse(q),
        timeLimit: typeof timeLimit === "string" ? timeLimit : prev.timeLimit,
      }));
    } catch (err) {
      console.error(err);
      setError("Error loading quiz.");
    } finally {
      setLoading(false);
    }
  }

  function updateField(name, value) {
    setForm((s) => ({ ...s, [name]: value }));
  }

  // Datetime helpers
  function disableDate() {
    return true;
  }
  function onTimeChange(val) {
    if (!val) return;
    if (moment.isMoment(val)) {
      updateField("timeLimit", val.format("HH:mm:ss"));
    } else {
      const str = String(val);
      const m = moment(str, ["HH:mm:ss", "HH:mm"], true);
      if (m.isValid()) updateField("timeLimit", m.format("HH:mm:ss"));
    }
  }
  function renderInput(props, openCalendar, closeCalendar) {
    return (
      <TextField
        {...props}
        label="Time limit"
        fullWidth
        helperText="HH:MM:SS (24h)"
        onFocus={openCalendar}
        required
      />
    );
  }

  async function onSave(e) {
    e.preventDefault();
    setError(null);
    if (!form.title || !form.title.trim()) {
      setError("The quiz title is required.");
      return;
    }
    setLoading(true);
    try {
      const payload = {
        title: form.title,
        description: form.description,
        difficulty: form.difficulty,
        categories: (form.categories ?? []).map((c) => Number(c)),
        timeLimit: form.timeLimit,
      };

      if (isEdit)
        await api.put(`/Quiz/update/${id}`, payload, {
          headers: authHeaders(),
        });
      else await api.post("/Quiz/create", payload, { headers: authHeaders() });
      navigate("/quizzes");
    } catch (err) {
      console.error(err);
      setError("Error saving quiz.");
    } finally {
      setLoading(false);
    }
  }

  const timeVal =
    form.timeLimit && moment(form.timeLimit, "HH:mm:ss", true).isValid()
      ? moment(form.timeLimit, "HH:mm:ss")
      : moment("00:01:00", "HH:mm:ss");

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        pt: { xs: 2, md: 2 },
        px: { xs: 2, md: 4 },
        pb: { xs: 4, md: 4 },
        bgcolor: "background.default",
      }}
    >
      <Paper
        sx={{
          width: "100%",
          maxWidth: 760,
          p: { xs: 2, md: 4 },
          display: "flex",
          flexDirection: "column",
          minHeight: { xs: 560, md: 520 },
        }}
        elevation={6}
      >
        <Typography variant="h6" sx={{ mb: 2 }}>
          {isEdit ? "Edit Quiz" : "New Quiz"}
        </Typography>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <form
          onSubmit={onSave}
          style={{ display: "flex", flexDirection: "column", flex: 1 }}
        >
          <Grid container spacing={6} sx={{ flex: 1 }}>
            <Grid item xs={12} md={8}>
              <Stack spacing={2} sx={{ height: "100%" }}>
                <TextField
                  label="Title"
                  fullWidth
                  value={form.title}
                  onChange={(e) => updateField("title", e.target.value)}
                  required
                />

                <TextField
                  label="Description"
                  fullWidth
                  multiline
                  rows={6}
                  value={form.description}
                  onChange={(e) => updateField("description", e.target.value)}
                  required
                />
              </Stack>
            </Grid>

            <Grid item xs={12} md={4}>
              <Stack spacing={2} sx={{ height: "100%" }}>
                <TextField
                  select
                  label="Difficulty"
                  value={form.difficulty}
                  onChange={(e) =>
                    updateField("difficulty", Number(e.target.value))
                  }
                  fullWidth
                  required
                >
                  {difficultyOptions.map((d) => (
                    <MenuItem key={d.value} value={d.value}>
                      {d.label}
                    </MenuItem>
                  ))}
                </TextField>

                {/* MULTI-SELECT for categories (with label like other fields) */}
                <FormControl fullWidth>
                  <InputLabel id="category-label" required>
                    Category
                  </InputLabel>
                  <Select
                    labelId="category-label"
                    multiple
                    fullWidth
                    required
                    value={form.categories}
                    onChange={(e) => {
                      const val = e.target.value;
                      const arr = Array.isArray(val) ? val : [val];
                      updateField(
                        "categories",
                        arr.map((x) => Number(x))
                      );
                    }}
                    input={<OutlinedInput label="Category" />}
                    renderValue={(selected) => {
                      if (!selected || selected.length === 0)
                        return <em>No categories selected</em>;
                      return (
                        <Box
                          sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}
                        >
                          {selected.map((v) => {
                            const found = categoryOptions.find(
                              (c) => c.value === Number(v)
                            );
                            return (
                              <Chip
                                key={v}
                                size="small"
                                label={found?.label ?? v}
                              />
                            );
                          })}
                        </Box>
                      );
                    }}
                    label="Category"
                  >
                    {categoryOptions.map((c) => (
                      <MenuItem key={c.value} value={c.value}>
                        {c.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>

                <TextField
                  label="Time limit"
                  fullWidth
                  helperText="HH:MM:SS (24h)"
                  required
                  value={form.timeLimit}
                  onChange={(e) => {
                    let val = e.target.value;

                    // Ako korisnik ukuca HH:mm, dodaj sekunde
                    const parts = val.split(":");
                    if (parts.length === 2) val += ":00";

                    // Validacija simple regex za HH:mm:ss
                    const regex = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/;
                    if (regex.test(val)) {
                      updateField("timeLimit", val); // čuvamo u "HH:mm:ss"
                    } else {
                      updateField("timeLimit", val); // i dalje prikazuje šta korisnik kuca
                    }
                  }}
                  placeholder="HH:MM:SS"
                />
              </Stack>
            </Grid>

            <Grid item xs={12} sx={{ flexBasis: "auto" }} />
          </Grid>

          <Box
            sx={{
              mt: 2,
              pt: 1,
              borderTop: 1,
              borderColor: "divider",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Stack direction="row" spacing={2}>
              <Button
                type="submit"
                variant="contained"
                disabled={loading}
                size="large"
                sx={{ minWidth: 160 }}
              >
                {loading ? (
                  <CircularProgress size={18} />
                ) : isEdit ? (
                  "Update"
                ) : (
                  "Save"
                )}
              </Button>

              <Button
                type="button"
                variant="outlined"
                size="large"
                onClick={() => navigate("/quizzes")}
                sx={{ minWidth: 160 }}
              >
                Cancel
              </Button>
            </Stack>
          </Box>
        </form>
      </Paper>
    </Box>
  );
}
