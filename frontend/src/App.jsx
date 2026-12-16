import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

import Home from "./pages/Home";
import About from "./pages/About";
import Dashboard from "./pages/Dashboard";
import ExplorePlaces from "./pages/ExplorePlaces";
import Bookings from "./pages/Bookings";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";
import SignIn from "./pages/SignIn";
import SignUp from "./pages/Signup";
import DriverDashboard from "./pages/DriverDashboard";

import ProtectedRoute from "./components/ProtectedRoute";

function AdminRoute({ children }) {
  const token = localStorage.getItem("token");

  const user = JSON.parse(
    localStorage.getItem("user") || "null"
  );

  if (!token) {
    return (
      <Navigate
        to="/admin/signin"
        replace
      />
    );
  }

  const role = (
    user?.role || "customer"
  ).toLowerCase();

  if (role !== "admin") {
    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }

  return children;
}

function DriverRoute({ children }) {
  const token = localStorage.getItem("token");
  const user = JSON.parse(localStorage.getItem("user") || "null");
  if (!token) return <Navigate to="/driver/signin" replace />;
  if ((user?.role || "customer").toLowerCase() !== "driver") return <Navigate to="/dashboard" replace />;
  return children;
}

function ThemeToggle() {
  const location = useLocation();
  const isDriverPage = location.pathname === "/driver";
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("gotrip-theme") === "dark" ? "dark" : "light"; }
    catch { return "light"; }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("gotrip-theme", theme); } catch { /* Theme still applies for this session. */ }
    window.dispatchEvent(new CustomEvent("gotrip:theme-changed", { detail: { theme } }));
  }, [theme]);

  useEffect(() => {
    const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");
    window.addEventListener("gotrip:toggle-theme", toggleTheme);
    return () => window.removeEventListener("gotrip:toggle-theme", toggleTheme);
  }, []);

  const dark = theme === "dark";
  return (
    <button
      type="button"
      className={`theme-mode-toggle${isDriverPage ? " is-driver-page" : ""}`}
      onClick={() => setTheme(current => current === "dark" ? "light" : "dark")}
      aria-label={`Switch to ${dark ? "light" : "dark"} mode`}
      aria-pressed={dark}
      title={`Switch to ${dark ? "light" : "dark"} mode`}
    >
      {dark ? <Sun size={17} /> : <Moon size={17} />}
      <span>{dark ? "Light mode" : "Dark mode"}</span>
    </button>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ThemeToggle />
      <Routes>

        {/* =========================
            HOME
        ========================= */}

        <Route
          path="/"
          element={<Home />}
        />

        <Route
          path="/about"
          element={<About />}
        />

        {/* =========================
            SIGN IN
        ========================= */}

        <Route
          path="/signin"
          element={<SignIn />}
        />

        {/* =========================
            SIGN UP
        ========================= */}

        <Route
          path="/signup"
          element={<SignUp />}
        />

        {/* Staff account pages are direct-link only; they are not shown in customer navigation. */}
        <Route path="/driver/signin" element={<SignIn expectedRole="driver" />} />
        <Route path="/driver/signup" element={<SignUp signupRole="driver" />} />
        <Route path="/admin/signin" element={<SignIn expectedRole="admin" />} />
        <Route path="/admin/signup" element={<SignUp signupRole="admin" />} />

        {/* =========================
            CUSTOMER DASHBOARD
        ========================= */}

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/explore"
          element={
            <ProtectedRoute>
              <ExplorePlaces />
            </ProtectedRoute>
          }
        />

        {/* =========================
            BOOKINGS
        ========================= */}

        <Route
          path="/bookings"
          element={
            <ProtectedRoute>
              <Bookings />
            </ProtectedRoute>
          }
        />

        {/* =========================
            PROFILE
        ========================= */}

        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />

        {/* =========================
            ADMIN DASHBOARD
        ========================= */}

        <Route
          path="/admin"
          element={
            <AdminRoute>
              <Admin />
            </AdminRoute>
          }
        />

        <Route path="/driver" element={<DriverRoute><DriverDashboard /></DriverRoute>} />

        {/* =========================
            UNKNOWN PAGE
        ========================= */}

        <Route
          path="*"
          element={
            <Navigate
              to="/"
              replace
            />
          }
        />

      </Routes>

    </BrowserRouter>
  );
}

export default App;
