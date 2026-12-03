import { NavLink, Outlet, useLocation } from "react-router-dom";
import StatusBanner from "./components/StatusBanner";
import { useT } from "./i18n";

export default function App() {
  const { pathname } = useLocation();
  const { t } = useT();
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
            {t("nav.today")}
          </NavLink>
          <NavLink to="/history" className={({ isActive }) => (isActive ? "active" : "")}>
            {t("nav.history")}
          </NavLink>
          <NavLink to="/live" className={({ isActive }) => (isActive ? "active" : "")}>
            {t("nav.live")}
          </NavLink>
        </nav>
      )}
    </div>
  );
}
