import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./index.css";
import App from "./App.jsx";
import Today from "./pages/Today.jsx";
import History from "./pages/History.jsx";
import Day from "./pages/Day.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<App />}>
          <Route index element={<Today />} />
          <Route path="history" element={<History />} />
          <Route path="day/:date" element={<Day />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
