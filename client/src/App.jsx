import { Routes, Route, Navigate, Link } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Projects from "./pages/Projects";
import ProjectForm from "./pages/ProjectForm";
import ProjectDetail from "./pages/ProjectDetail";
import Devices, { DeviceDetail } from "./pages/Devices";
import Scanner from "./pages/Scanner";
import { Labels, Users, Preferences } from "./pages/Settings";
import { PreferencesProvider } from "./context/PreferencesContext";

function AdminOnly({ children }) {
  const { user } = useAuth();

  return user?.role === "admin" ? children : <Navigate to="/" replace />;
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="empty">
        <p>Checking your session...</p>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  return (
    <PreferencesProvider userId={user.id}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/new" element={<ProjectForm key="new" />} />
          <Route path="projects/:id" element={<ProjectDetail />} />
          <Route path="projects/:id/edit" element={<ProjectForm />} />

          <Route path="devices" element={<Devices />} />
          <Route path="devices/:id" element={<DeviceDetail />} />

          <Route path="scanner" element={<Scanner />} />

          <Route path="tags" element={<Labels />} />
          <Route path="preferences" element={<Preferences />} />

          <Route
            path="users"
            element={
              <AdminOnly>
                <Users />
              </AdminOnly>
            }
          />

          <Route
            path="*"
            element={
              <div className="empty">
                <h1>Page not found</h1>
                <Link to="/">Back to overview</Link>
              </div>
            }
          />
        </Route>
      </Routes>
    </PreferencesProvider>
  );
}
