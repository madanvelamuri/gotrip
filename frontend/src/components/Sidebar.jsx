import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen, CarFront, ChevronLeft, CircleHelp, Compass, Gauge, LogOut,
  Menu, ShieldCheck, UserRound, X, Landmark
} from "lucide-react";

const defaultLinks = [
  { label: "Overview", path: "/dashboard", icon: Gauge },
  { label: "Explore places", path: "/explore", icon: Landmark },
  { label: "My bookings", path: "/bookings", icon: BookOpen },
  { label: "My profile", path: "/profile", icon: UserRound },
];

export default function Sidebar({ user, actions = [], publicMode = false, publicLinks = [] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const storedUser = user || (() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); }
    catch { return null; }
  })();
  const links = publicMode ? publicLinks : [
    ...defaultLinks,
    ...(storedUser?.role === "admin" ? [{ label: "Admin studio", path: "/admin", icon: ShieldCheck }] : []),
  ];

  function go(path) {
    navigate(path);
    setOpen(false);
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/signin");
    setOpen(false);
  }

  return (
    <>
      <div className="sidebar-mobile-bar">
        <button type="button" className="sidebar-mobile-menu" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
        <button type="button" className="sidebar-brand" onClick={() => go(publicMode ? "/" : "/dashboard")}>
          <span className="sidebar-brand-mark"><CarFront size={19} strokeWidth={2.6} /></span><span>GoTrip</span>
        </button>
        {!publicMode && <span className="sidebar-mobile-user">{storedUser?.name?.split(" ")[0] || "Traveler"}</span>}
      </div>
      {open && <button className="sidebar-scrim" type="button" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside className={`gotrip-sidebar${collapsed ? " is-collapsed" : ""}${open ? " is-open" : ""}${publicMode ? " is-public" : ""}`} aria-label="Main navigation">
        <div className="sidebar-top">
          <button type="button" className="sidebar-brand" onClick={() => go(publicMode ? "/" : "/dashboard")}>
            <span className="sidebar-brand-mark"><CarFront size={19} strokeWidth={2.6} /></span><span className="sidebar-brand-name">GoTrip</span>
          </button>
          <button type="button" className="sidebar-collapse" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(value => !value)}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="sidebar-close" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={19} /></button>
        </div>

        {!publicMode && (
          <div className="sidebar-welcome">
            <div className="sidebar-avatar">{storedUser?.name?.trim()?.charAt(0)?.toUpperCase() || "G"}</div>
            <div className="sidebar-welcome-copy"><span>Welcome back</span><strong>{storedUser?.name || "Traveler"}</strong></div>
          </div>
        )}

        <div className="sidebar-section-label">{publicMode ? "EXPLORE" : "YOUR SPACE"}</div>
        <nav className="sidebar-links">
          {links.map(({ label, path, icon: Icon, onClick }) => {
            const active = path === "/" ? location.pathname === "/" : location.pathname === path;
            return (
              <button type="button" key={label} className={`sidebar-link${active ? " is-active" : ""}`} title={label} onClick={() => onClick ? (onClick(), setOpen(false)) : go(path)}>
                <Icon size={18} strokeWidth={active ? 2.25 : 1.9} /><span>{label}</span>
              </button>
            );
          })}
        </nav>

        {actions.length > 0 && (
          <>
            <div className="sidebar-section-label sidebar-tools-label">{publicMode ? "GET STARTED" : "QUICK ACCESS"}</div>
            <nav className="sidebar-links sidebar-actions">
              {actions.map(({ label, icon: Icon = CircleHelp, badge, onClick }) => (
                <button type="button" key={label} className="sidebar-link" title={label} onClick={() => { onClick?.(); setOpen(false); }}>
                  <Icon size={18} strokeWidth={1.9} /><span>{label}</span>{badge != null && <em>{badge}</em>}
                </button>
              ))}
            </nav>
          </>
        )}

        {!publicMode && <div className="sidebar-bottom">
          <div className="sidebar-help-card"><span className="sidebar-help-icon"><Compass size={17} /></span><strong>Ready for your next ride?</strong><small>Plan your journey in just a few steps.</small><button type="button" onClick={() => go("/dashboard")}>Start planning <span>↗</span></button></div>
          <button type="button" className="sidebar-link sidebar-logout" onClick={logout}><LogOut size={18} /><span>Sign out</span></button>
          <span className="sidebar-version">GOTRIP · TRAVEL MADE EASIER</span>
        </div>}
        {publicMode && <div className="sidebar-bottom sidebar-public-footer"><span>Make the road yours.</span><small>Thoughtful journeys start here.</small></div>}
      </aside>
    </>
  );
}
