import { NavLink, Outlet, Link } from "react-router-dom";
import {
  Archive,
  LayoutDashboard,
  FolderSearch,
  HardDrive,
  Tags,
  Users,
  LogOut,
} from "lucide-react";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../services/api";
export default function Layout() {
  const { user, logout } = useAuth();
  const [error, setError] = useState("");
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link className="brand" to="/">
          <span className="brand-icon">
            <Archive size={23} />
          </span>
          <span>
            archive<span className="brand-sub">MEDIA TRACKING</span>
          </span>
        </Link>
        <p className="nav-caption">YOUR WORKSPACE</p>
        <nav aria-label="Main navigation">
          {[
            ["/", "Overview", LayoutDashboard],
            ["/projects", "Projects", FolderSearch],
            ["/devices", "Storage devices", HardDrive],
            ["/tags", "Tags & event types", Tags],
            ...(user.role === "admin" ? [["/users", "Team", Users]] : []),
          ].map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === "/"}>
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-note">
          <HardDrive size={22} />
          <strong>Every project. In its place.</strong>
          <p>Your guide to the physical archive.</p>
        </div>
        <div className="profile">
          <span className="avatar">{user.name[0]}</span>
          <div>
            <strong>{user.name}</strong>
            <small>{user.role}</small>
          </div>
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={async () => {
              try {
                await logout();
              } catch (e) {
                setError(errorMessage(e));
              }
            }}
          >
            <LogOut size={18} />
          </button>
        </div>
        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}
      </aside>
      <main id="main" className="main">
        <div className="topbar">
          <span>COMPANY ARCHIVE</span>
          <span className="badge neutral">Private workspace</span>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
