import React from "react";
import {
  Box,
  Typography,
  TextField,
  Radio,
  RadioGroup,
  FormControlLabel,
  Checkbox,
  FormGroup,
  Paper,
} from "@mui/material";

export default function QuestionCard({
  question = {},
  value = {},
  onChange = () => {},
}) {
  const type = question.type;

  // Helpers to read current selection from value tolerant to different shapes
  const getSelectedArray = () => {
    if (Array.isArray(value?.selected) && value.selected.length >= 0)
      return value.selected;
    if (Array.isArray(value?.selectedOptionIds)) return value.selectedOptionIds;
    if (Array.isArray(value?.answerOptionId)) return value.answerOptionId;
    if (value?.selected != null && typeof value.selected === "number")
      return [value.selected];
    return [];
  };

  const getSingleSelected = () => {
    if (value?.answerOptionId != null && !Array.isArray(value.answerOptionId))
      return value.answerOptionId;
    if (Array.isArray(value?.answerOptionId) && value.answerOptionId.length)
      return value.answerOptionId[0];
    const sel = getSelectedArray();
    if (sel && sel.length) return sel[0];
    return null;
  };

  // Is fill-in?
  const isFill = type === 4 || String(type).toLowerCase().includes("fill");

  if (isFill) {
    return (
      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" gutterBottom>
          {question.text}
        </Typography>
        <TextField
          fullWidth
          multiline
          rows={3}
          value={value?.answerText ?? value?.AnswerText ?? ""}
          onChange={(e) => onChange({ answerText: e.target.value })}
          placeholder="Unesite svoj odgovor..."
        />
      </Paper>
    );
  }

  // If no options, show text area as fallback
  if (
    !Array.isArray(question.answerOptions) ||
    question.answerOptions.length === 0
  ) {
    return (
      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" gutterBottom>
          {question.text}
        </Typography>
        <TextField
          fullWidth
          multiline
          rows={3}
          value={value?.answerText ?? ""}
          onChange={(e) => onChange({ answerText: e.target.value })}
          placeholder="Unesite svoj odgovor..."
        />
      </Paper>
    );
  }

  const isMultiple = Number(type) === 2;

  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="subtitle1" gutterBottom>
        {question.text}
      </Typography>

      {isMultiple ? (
        <FormGroup>
          {(question.answerOptions || []).map((opt) => {
            const checked = getSelectedArray().some(
              (s) => String(s) === String(opt.id)
            );
            return (
              <FormControlLabel
                key={opt.id}
                control={
                  <Checkbox
                    checked={checked}
                    onChange={(e) => {
                      const currently = getSelectedArray();
                      const next = e.target.checked
                        ? Array.from(new Set([...currently, opt.id]))
                        : currently.filter((x) => String(x) !== String(opt.id));
                      onChange({
                        selected: next,
                        selectedOptionIds: next,
                        answerOptionId: next,
                      });
                    }}
                  />
                }
                label={opt.text}
              />
            );
          })}
        </FormGroup>
      ) : (
        <RadioGroup
          value={getSingleSelected() ?? ""}
          onChange={(e) => {
            const v = e.target.value;
            const numeric = Number(v);
            const final = Number.isNaN(numeric) ? v : numeric;
            onChange({
              answerOptionId: final,
              selected: [final],
            });
          }}
        >
          {(question.answerOptions || []).map((opt) => (
            <FormControlLabel
              key={opt.id}
              value={String(opt.id)}
              control={<Radio />}
              label={<span>{opt.text}</span>}
            />
          ))}
        </RadioGroup>
      )}
    </Paper>
  );
}
