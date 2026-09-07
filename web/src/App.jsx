import { NavLink, Outlet, useLocation } from "react-router-dom";
import StatusBanner from "./components/StatusBanner";

export default function App() {
  const { pathname } = useLocation();
  const isDetail = pathname.startsWith("/meal/") || pathname === "/settings";

  return (
    <div className="app">
      <StatusBanner />
      <main className="app__content">
        <Outlet />
      </main>
      {!isDetail && (
        <nav className="tab-bar">
          <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
            HOJE
          </NavLink>
          <NavLink to="/history" className={({ isActive }) => (isActive ? "active" : "")}>
            HISTÓRICO
          </NavLink>
        </nav>
      )}
    </div>
  );
}
