import { NavLink, Outlet } from "react-router-dom";
import StatusBanner from "./components/StatusBanner";

export default function App() {
  return (
    <div className="app">
      <StatusBanner />
      <main className="app__content">
        <Outlet />
      </main>
      <nav className="tab-bar">
        <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
          Hoje
        </NavLink>
        <NavLink to="/history" className={({ isActive }) => (isActive ? "active" : "")}>
          Histórico
        </NavLink>
      </nav>
    </div>
  );
}
