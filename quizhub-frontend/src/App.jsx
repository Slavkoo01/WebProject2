import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import QuizList from "./pages/QuizList";
import QuestionPage from "./pages/QuestionPage";
import QuizPlayer from "./pages/QuizPlayer";
import QuizResult from "./pages/QuizResult";
import History from "./pages/History";
import Leaderboard from "./pages/Leaderboard";
import Login from "./pages/Login";
import Register from "./pages/Register";
import UserProfile from "./pages/UserProfile";
import QuizzesList from "./pages/adminpages/QuizzesList";
import QuizForm from "./pages/adminpages/QuizForm";
import QuizQuestions from "./pages/adminpages/QuizQuestions";
import QuestionForm from "./pages/adminpages/QuestionForm";
import Results from "./pages/adminpages/Results";
import Layout from "./components/Layout";
import Room from "./pages/livequiz/Room";
import CreateRoom from "./pages/livequiz/CreateRoom";
import RoomList from "./pages/livequiz/RoomList";

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-6">Loading...</div>;
  return user ? children : <Navigate to="/login" />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route
              path="/"
              element={
                <PrivateRoute>
                  <QuizList />
                </PrivateRoute>
              }
            />
            <Route
              path="/quiz/:id"
              element={
                <PrivateRoute>
                  <QuizPlayer />
                </PrivateRoute>
              }
            />
            <Route
              path="/QuizAttempt/attempt/:attemptId"
              element={
                <PrivateRoute>
                  <QuizResult />
                </PrivateRoute>
              }
            />
            <Route
              path="/question-page"
              element={
                <PrivateRoute>
                  <QuestionPage />
                </PrivateRoute>
              }
            />
            <Route
              path="/history"
              element={
                <PrivateRoute>
                  <History />
                </PrivateRoute>
              }
            />
            <Route
              path="/Users/me"
              element={
                <PrivateRoute>
                  <UserProfile />
                </PrivateRoute>
              }
            />
            <Route path="/leaderboard/:quizId" element={<Leaderboard />} />
            <Route
              path="/quizzes"
              element={
                <PrivateRoute>
                  <QuizzesList />
                </PrivateRoute>
              }
            />
            <Route
              path="/quiz/new"
              element={
                <PrivateRoute>
                  <QuizForm />
                </PrivateRoute>
              }
            />
            <Route
              path="/quiz/edit/:id"
              element={
                <PrivateRoute>
                  <QuizForm />
                </PrivateRoute>
              }
            />
            <Route
              path="/quiz/:id/questions"
              element={
                <PrivateRoute>
                  <QuizQuestions />
                </PrivateRoute>
              }
            />
            <Route
              path="/question/new"
              element={
                <PrivateRoute>
                  <QuestionForm />
                </PrivateRoute>
              }
            />
            <Route
              path="/question/edit/:id"
              element={
                <PrivateRoute>
                  <QuestionForm />
                </PrivateRoute>
              }
            />
            <Route
              path="/results"
              element={
                <PrivateRoute>
                  <Results />
                </PrivateRoute>
              }
            />
            <Route
              path="/room/:id"
              element={
                <PrivateRoute>
                  <Room />
                </PrivateRoute>
              }
            />
            <Route
              path="/createroom"
              element={
                <PrivateRoute>
                  <CreateRoom />
                </PrivateRoute>
              }
            />
            <Route
              path="/rooms"
              element={
                <PrivateRoute>
                  <RoomList />
                </PrivateRoute>
              }
            />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  );
}
