import React, { useEffect, useState } from "react";
import {
  Avatar,
  Box,
  Button,
  TextField,
  Typography,
  Grid,
  Paper,
  IconButton,
  CircularProgress,
  Snackbar,
  Alert,
  FormControlLabel,
  Checkbox,
} from "@mui/material";
import PhotoCamera from "@mui/icons-material/PhotoCamera";
import api from "../api/axios";

function authHeaders() {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export default function UserProfile() {
  const [user, setUser] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [form, setForm] = useState({ username: "", email: "", role: "" });

  // password fields
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changePassword, setChangePassword] = useState(false);

  const [snack, setSnack] = useState({
    open: false,
    severity: "info",
    message: "",
  });

  useEffect(() => {
    fetchMe();
    // eslint-disable-next-line
  }, []);

  async function fetchMe() {
    setLoading(true);
    try {
      const res = await api.get("/Users/me", { headers: authHeaders() });
      const data = res.data ?? {};
      setUser(data);
      setForm({
        username: data.username ?? "",
        email: data.email ?? "",
        role: data.role ?? "",
      });

      // profile picture might be base64 string or data URI
      const pic = data.profilePicture ?? data.avatar ?? data.avatarUrl ?? null;
      if (pic) {
        if (typeof pic === "string") {
          if (pic.startsWith("data:")) {
            setAvatarPreview(pic);
          } else {
            // assume plain base64 (no prefix) -> default to png
            setAvatarPreview(`data:image/png;base64,${pic}`);
          }
        } else {
          setAvatarPreview(null);
        }
      } else {
        setAvatarPreview(null);
      }
    } catch (err) {
      console.error(err);
      setSnack({
        open: true,
        severity: "error",
        message: "Failed to load user.",
      });
    } finally {
      setLoading(false);
    }
  }

  function onFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    const url = URL.createObjectURL(file);
    setAvatarPreview(url);
  }

  function onChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function onSave(e) {
    e.preventDefault();
    setSnack({ open: false, message: "" });

    if (!form.username || form.username.trim().length === 0) {
      setSnack({
        open: true,
        severity: "warning",
        message: "Username cannot be empty.",
      });
      return;
    }

    if (changePassword) {
      if (!oldPassword) {
        setSnack({
          open: true,
          severity: "warning",
          message: "Enter your current password.",
        });
        return;
      }
      if (newPassword.length < 6) {
        setSnack({
          open: true,
          severity: "warning",
          message: "The new password must have at least 6 characters.",
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        setSnack({
          open: true,
          severity: "warning",
          message: "The passwords don't match.",
        });
        return;
      }
    }

    setLoading(true);

    try {
      const fd = new FormData();
      fd.append("username", form.username);

      if (avatarFile) fd.append("avatar", avatarFile);

      if (changePassword) {
        fd.append("oldPassword", oldPassword);
        fd.append("newPassword", newPassword);
      }

      const res = await api.post("/Users/update/me", fd, {
        headers: authHeaders(),
      });

      setSnack({
        open: true,
        severity: "success",
        message: "Profile successfully modified.",
      });
      setIsEditing(false);
      await fetchMe();

      // reset password fields
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setChangePassword(false);
      setAvatarFile(null);
    } catch (err) {
      console.error(err);
      const serverMsg =
        err?.response?.data?.message || err?.response?.data || err?.message;
      setSnack({
        open: true,
        severity: "error",
        message: `Error saving: ${serverMsg}`,
      });
    } finally {
      setLoading(false);
    }
  }

  if (loading && !user) {
    return (
      <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 900, mx: "auto", p: 3 }}>
      <Paper sx={{ p: 3 }}>
        <Typography variant="h5" gutterBottom>
          My profile
        </Typography>

        <Box component="form" onSubmit={onSave}>
          <Grid container spacing={3} alignItems="center">
            <Grid item>
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 1,
                }}
              >
                <Avatar
                  sx={{ width: 96, height: 96 }}
                  src={avatarPreview ?? undefined}
                  alt={form.username || "avatar"}
                >
                  {!avatarPreview && (form.username?.[0] ?? "U").toUpperCase()}
                </Avatar>

                <label htmlFor="avatar-file">
                  <input
                    style={{ display: "none" }}
                    id="avatar-file"
                    type="file"
                    accept="image/*"
                    onChange={onFileChange}
                    disabled={!isEditing}
                  />
                  <IconButton
                    color="primary"
                    component="span"
                    disabled={!isEditing}
                  >
                    <PhotoCamera />
                  </IconButton>
                </label>
              </Box>
            </Grid>

            <Grid item xs>
              <TextField
                label="Username"
                name="username"
                value={form.username}
                onChange={onChange}
                fullWidth
                disabled={!isEditing}
                margin="dense"
              />
              <TextField
                label="E-mail (Can't be changed)"
                name="email"
                value={form.email}
                fullWidth
                disabled
                margin="dense"
              />
              <TextField
                label="Role"
                name="role"
                value={form.role}
                fullWidth
                disabled
                margin="dense"
              />
            </Grid>
          </Grid>

          <Box sx={{ my: 2 }}>
            <FormControlLabel
              control={
                <Checkbox
                  checked={changePassword}
                  onChange={(e) => setChangePassword(e.target.checked)}
                  disabled={!isEditing}
                />
              }
              label="Change password"
            />
            {changePassword && (
              <Grid container spacing={2}>
                <Grid item xs={12} md={4}>
                  <TextField
                    label="Current password"
                    type="password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    fullWidth
                    disabled={!isEditing}
                    margin="dense"
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <TextField
                    label="New password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    fullWidth
                    disabled={!isEditing}
                    margin="dense"
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <TextField
                    label="Confirm new"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    fullWidth
                    disabled={!isEditing}
                    margin="dense"
                  />
                </Grid>
              </Grid>
            )}
          </Box>

          <Box sx={{ display: "flex", gap: 2, mt: 2 }}>
            {!isEditing ? (
              <Button variant="contained" onClick={() => setIsEditing(true)}>
                Edit
              </Button>
            ) : (
              <>
                <Button
                  variant="contained"
                  color="success"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? <CircularProgress size={20} /> : "Save"}
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => {
                    setIsEditing(false);
                    setForm({
                      username: user.username || "",
                      email: user.email || "",
                      role: user.role || "",
                    });
                    // restore avatar preview from latest user
                    const pic = user?.profilePicture ?? user?.avatar ?? null;
                    if (pic) {
                      setAvatarPreview(
                        typeof pic === "string" && !pic.startsWith("data:")
                          ? `data:image/png;base64,${pic}`
                          : pic
                      );
                    } else {
                      setAvatarPreview(null);
                    }
                    setAvatarFile(null);
                    setChangePassword(false);
                    setOldPassword("");
                    setNewPassword("");
                    setConfirmPassword("");
                  }}
                >
                  Cancel
                </Button>
              </>
            )}

            <Button sx={{ ml: "auto" }} variant="outlined" onClick={fetchMe}>
              Refresh
            </Button>
          </Box>

          {/* Admin shortcuts */}
          {user && (user.role ?? "").toString().toLowerCase() === "admin" && (
            <Box sx={{ mt: 3, display: "flex", gap: 1 }}>
              <Button component="a" href="/quizzes" variant="outlined">
                Quiz management
              </Button>
              <Button component="a" href="/results" variant="outlined">
                View all results
              </Button>
            </Box>
          )}
        </Box>
      </Paper>

      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack((s) => ({ ...s, open: false }))}
      >
        <Alert
          onClose={() => setSnack((s) => ({ ...s, open: false }))}
          severity={snack.severity}
          sx={{ width: "100%" }}
        >
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
