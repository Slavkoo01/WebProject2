import React, { useEffect, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  TextField,
  Grid,
  Button,
  MenuItem,
  Stack,
  IconButton,
  CircularProgress,
  Alert,
  FormControlLabel,
  Checkbox,
} from "@mui/material";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import DeleteIcon from "@mui/icons-material/Delete";
import api from "../../api/axios";

function authHeaders() {
  const t = sessionStorage.getItem("token");
  return t ? { Authorization: `Bearer ${t}` } : {};
}

const typeOptions = [
  { value: 1, label: "MultipleChoice - One Correct" },
  { value: 2, label: "MultipleChoice - Multiple Correct" },
  { value: 3, label: "True / False" },
  { value: 4, label: "Fill In The Blank" },
];

export default function QuestionForm() {
  const { id } = useParams();
  const location = useLocation();
  const query = new URLSearchParams(location.search);
  const isEdit = Boolean(id);

  const [form, setForm] = useState({
    text: "",
    type: 1,
    correctAnswerText: "",
    answerOptions: [],
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (isEdit) loadQuestion();
    // eslint-disable-next-line
  }, [id]);

  async function loadQuestion() {
    setLoading(true);
    try {
      const res = await api.get(`/Questions/${id}`, { headers: authHeaders() });
      const q = res.data?.data ?? {};
      setForm({
        text: q.text ?? q.questionText ?? "",
        type: q.type ?? 1,
        correctAnswerText: q.correctAnswerText ?? "",
        answerOptions: q.answerOptions ?? q.options ?? [],
      });
    } catch (err) {
      console.warn("GET /Questions/{id} maybe different shape:", err);
    } finally {
      setLoading(false);
    }
  }

  function updateField(name, value) {
    setForm((s) => ({ ...s, [name]: value }));
  }

  function addOption() {
    setForm((s) => ({
      ...s,
      answerOptions: [
        ...(s.answerOptions || []),
        { text: "", isCorrect: false },
      ],
    }));
  }

  // ➕ when changing type, clear options (and correctAnswerText)
  function handleTypeChange(nextType) {
    setForm((s) => ({
      ...s,
      type: Number(nextType),
      answerOptions: [],          // start fresh
      correctAnswerText: "",      // start fresh (esp. for Fill in the Blank)
    }));
  }

  // Helper to count correct options
  function countCorrect(options) {
    return (options || []).reduce((acc, o) => acc + (o.isCorrect ? 1 : 0), 0);
  }

  // ⛳ Update option with auto-switch rule: if type=1 and more than one correct -> switch to type=2
  function updateOption(idx, field, value) {
    setForm((s) => {
      const ao = [...(s.answerOptions || [])];
      ao[idx] = { ...ao[idx], [field]: value };

      // If user creates more than one correct on "one correct", auto-switch to "multiple correct"
      let nextType = s.type;
      const correct = countCorrect(ao);
      if (s.type === 1 && correct > 1) {
        nextType = 2;
      }
      return { ...s, type: nextType, answerOptions: ao };
    });
  }

  function removeOption(idx) {
    setForm((s) => {
      const ao = [...(s.answerOptions || [])];
      ao.splice(idx, 1);
      return { ...s, answerOptions: ao };
    });
  }

  const quizId = Number(query.get("quizId")) || 0;

  async function onSave(e) {
    e.preventDefault();
    setError(null);

    if (!form.text || !form.text.trim()) {
      setError("The question text is required.");
      return;
    }

    const isFillBlank = Number(form.type) === 4;
    const isMC = Number(form.type) === 1 || Number(form.type) === 2;

    // ✅ Validations for MC questions
    if (isMC) {
      const correct = countCorrect(form.answerOptions);

      // No correct options at all
      if (correct === 0) {
        setError("You must select at least one correct option.");
        return;
      }

      // If multiple-correct and only one correct → show warning and block
      if (Number(form.type) === 2 && correct === 1) {
        setError(
          "You selected only one correct option, but the type is 'Multiple Correct'. Either add more correct options or change type to 'One Correct'."
        );
        return;
      }
      // (Optional) If one-correct and somehow >1 correct (should be auto-switched already)
      if (Number(form.type) === 1 && correct > 1) {
        setError(
          "You have more than one correct option. The type should be 'Multiple Correct'."
        );
        return;
      }
    }

    const payload = {
      text: form.text,
      type: Number(form.type),
      quizId: quizId,
      correctAnswerText: isFillBlank ? form.correctAnswerText ?? "" : null,
      answerOptions: isFillBlank ? [] : form.answerOptions || [],
    };

    setLoading(true);
    try {
      if (isEdit) {
        await api.put(`/Questions/update/${id}`, payload, {
          headers: authHeaders(),
        });
      } else {
        await api.post("/Questions/create", payload, {
          headers: authHeaders(),
        });
      }
      navigate(-1);
    } catch (err) {
      console.error(err);
      setError("Error saving question.");
    } finally {
      setLoading(false);
    }
  }

  const isFillBlank = Number(form.type) === 4;

  return (
    <Box sx={{ maxWidth: 1100, mx: "auto", p: { xs: 2, md: 4 } }}>
      <Paper
        sx={{
          p: { xs: 2, md: 4 },
          display: "flex",
          flexDirection: "column",
          minHeight: { xs: 520, md: 560 },
        }}
        elevation={3}
      >
        <Typography variant="h5" sx={{ mb: 2 }}>
          {isEdit ? "Edit Question" : "New Question"}
        </Typography>

        {error && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <form onSubmit={onSave} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <Grid container spacing={3} sx={{ flex: 1 }}>
            {/* LEFT */}
            <Grid item xs={12} md={8}>
              <Stack spacing={2} sx={{ height: "100%" }}>
                <TextField
                  label="Question text"
                  fullWidth
                  multiline
                  rows={4}
                  value={form.text}
                  onChange={(e) => updateField("text", e.target.value)}
                  required
                />

                {/* Type (clears options on change) */}
                <TextField
                  select
                  label="Type"
                  value={form.type}
                  onChange={(e) => handleTypeChange(Number(e.target.value))}
                  fullWidth
                  required
                >
                  {typeOptions.map((t) => (
                    <MenuItem key={t.value} value={t.value}>
                      {t.label}
                    </MenuItem>
                  ))}
                </TextField>

                {/* Fill in the Blank: correct answer input */}
                {isFillBlank && (
                  <TextField
                    label="Correct answer text"
                    fullWidth
                    value={form.correctAnswerText || ""}
                    onChange={(e) => updateField("correctAnswerText", e.target.value)}
                  />
                )}
              </Stack>
            </Grid>

            {/* RIGHT: options (hidden for Fill in the Blank) */}
            <Grid item xs={12} md={4}>
              <Stack spacing={2} sx={{ height: "100%" }}>
                {!isFillBlank ? (
                  <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        mb: 1,
                      }}
                    >
                      <Typography variant="subtitle2">Answer options</Typography>
                      <Button size="small" onClick={addOption}>
                        + Add option
                      </Button>
                    </Box>

                    {(form.answerOptions || []).length === 0 && (
                      <Typography variant="body2" color="text.secondary">
                        There are no options — add new ones.
                      </Typography>
                    )}

                    <Stack spacing={1} sx={{ mt: 1 }}>
                      {(form.answerOptions || []).map((opt, idx) => (
                        <Grid container spacing={1} key={idx} alignItems="center">
                          <Grid item xs={12} md={8}>
                            <TextField
                              value={opt.text}
                              onChange={(e) => updateOption(idx, "text", e.target.value)}
                              placeholder={`Option ${idx + 1} text`}
                              fullWidth
                            />
                          </Grid>

                          <Grid item xs={8} md={3}>
                            <FormControlLabel
                              control={
                                <Checkbox
                                  checked={!!opt.isCorrect}
                                  onChange={(e) => updateOption(idx, "isCorrect", e.target.checked)}
                                />
                              }
                              label="Correct"
                            />
                          </Grid>

                          <Grid item xs={4} md={1}>
                            <IconButton
                              aria-label="delete"
                              color="error"
                              onClick={() => removeOption(idx)}
                            >
                              <DeleteIcon />
                            </IconButton>
                          </Grid>
                        </Grid>
                      ))}
                    </Stack>
                  </Box>
                ) : (
                  <Box />
                )}
              </Stack>
            </Grid>
          </Grid>

          {/* Footer */}
          <Box
            sx={{
              mt: 3,
              pt: 2,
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
                size="large"
                disabled={loading}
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
                onClick={() => navigate(-1)}
                size="large"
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
