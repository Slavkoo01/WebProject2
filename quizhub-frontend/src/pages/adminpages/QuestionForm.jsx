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
  Radio,
  RadioGroup,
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

const TF_PRESET = [
  { text: "True",  isCorrect: false },
  { text: "False", isCorrect: false },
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
      const type = Number(q.type ?? 1);
      let answerOptions = q.answerOptions ?? q.options ?? [];

      // Normalize for TF: ensure exactly two, with labels True/False
      if (type === 3) {
        // Map any existing flags onto the TF_PRESET
        const hasTrue  = (answerOptions || []).find(o => (o.text ?? "").toLowerCase() === "true");
        const hasFalse = (answerOptions || []).find(o => (o.text ?? "").toLowerCase() === "false");
        answerOptions = TF_PRESET.map(o => ({
          text: o.text,
          isCorrect: (o.text === "True"  ? !!hasTrue?.isCorrect  : !!hasFalse?.isCorrect)
        }));
      }

      setForm({
        text: q.text ?? q.questionText ?? "",
        type,
        correctAnswerText: q.correctAnswerText ?? "",
        answerOptions: answerOptions || [],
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

  function countCorrect(options) {
    return (options || []).reduce((acc, o) => acc + (o.isCorrect ? 1 : 0), 0);
  }

  function handleTypeChange(nextType) {
    const t = Number(nextType);
    setForm((s) => ({
      ...s,
      type: t,
      // For TF: auto-create the two fixed options. For FillBlank: no options.
      answerOptions: t === 3 ? [...TF_PRESET] : (t === 4 ? [] : []),
      correctAnswerText: t === 4 ? "" : s.correctAnswerText, // reset for fill-blank
    }));
  }

  // For non-TF editing
  function updateOption(idx, field, value) {
    setForm((s) => {
      if (s.type === 3) return s; // ignore; TF handled by radios
      const ao = [...(s.answerOptions || [])];
      ao[idx] = { ...ao[idx], [field]: value };

      // Optional guard: if type=1 and >1 correct, suggest multiple; we keep simple validation in submit.
      return { ...s, answerOptions: ao };
    });
  }

  function removeOption(idx) {
    setForm((s) => {
      if (s.type === 3) return s; // cannot remove TF options
      const ao = [...(s.answerOptions || [])];
      ao.splice(idx, 1);
      return { ...s, answerOptions: ao };
    });
  }

  // True/False "which is correct" handler
  function setTrueFalseCorrect(value) {
    setForm((s) => {
      const choice = String(value).toLowerCase(); // 'true' or 'false'
      const ao = TF_PRESET.map(o => ({
        text: o.text,
        isCorrect: o.text.toLowerCase() === choice
      }));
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

    const type = Number(form.type);
    const isFillBlank = type === 4;
    const isTrueFalse = type === 3;
    const isSingle = type === 1 || type === 3;
    const isMulti = type === 2;

    if (!isFillBlank) {
      const correct = countCorrect(form.answerOptions);

      if (isSingle) {
        if (correct !== 1) {
          setError("Exactly one correct option is required for this question type.");
          return;
        }
        // For TF, enforce exactly two fixed options
        if (isTrueFalse) {
          const labels = (form.answerOptions || []).map(o => (o.text ?? "").toLowerCase()).sort().join(",");
          if (labels !== "false,true") {
            setError("True/False must have exactly two options: True and False.");
            return;
          }
        }
      }

      if (isMulti) {
        if (correct <= 1) {
          setError("For 'Multiple Correct', choose at least two correct options.");
          return;
        }
      }
    }

    const payload = {
      text: form.text,
      type,
      quizId: quizId,
      correctAnswerText: isFillBlank ? (form.correctAnswerText ?? "") : null,
      answerOptions: isFillBlank ? [] : (form.answerOptions || []),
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
  const isTrueFalse = Number(form.type) === 3;

  // Ensure TF preset exists whenever switching to TF and no options present (guards deep-links)
  useEffect(() => {
    if (isTrueFalse && (!form.answerOptions || form.answerOptions.length !== 2)) {
      setForm((s) => ({ ...s, answerOptions: [...TF_PRESET] }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTrueFalse]);

  // Current TF selection for the radios
  const tfSelected =
    isTrueFalse
      ? (form.answerOptions?.find(o => o.isCorrect)?.text?.toLowerCase() ?? "")
      : "";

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

            {/* RIGHT */}
            <Grid item xs={12} md={4}>
              <Stack spacing={2} sx={{ height: "100%" }}>
                {!isFillBlank ? (
                  isTrueFalse ? (
                    // True/False preset UI
                    <Box sx={{ display: "flex", flexDirection: "column" }}>
                      <Typography variant="subtitle2" sx={{ mb: 1 }}>
                        True/False (choose the correct one)
                      </Typography>
                      <RadioGroup
                        value={tfSelected}
                        onChange={(e) => setTrueFalseCorrect(e.target.value)}
                      >
                        <FormControlLabel value="true" control={<Radio />}  label="True" />
                        <FormControlLabel value="false" control={<Radio />} label="False" />
                      </RadioGroup>
                    </Box>
                  ) : (
                    // Regular options editor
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
                  )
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
