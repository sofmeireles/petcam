import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "@fontsource/archivo-black";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "./index.css";
import App from "./App.jsx";
import { ConfigProvider } from "./config";
import { I18nProvider } from "./i18n";
import Today from "./pages/Today.jsx";
import History from "./pages/History.jsx";
import MealDetail from "./pages/MealDetail.jsx";
import Live from "./pages/Live.jsx";
import Settings from "./pages/Settings.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <I18nProvider>
      <ConfigProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<App />}>
              <Route index element={<Today />} />
              <Route path="history" element={<History />} />
              <Route path="live" element={<Live />} />
              <Route path="meal/:date/:time" element={<MealDetail />} />
              <Route path="settings" element={<Settings />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ConfigProvider>
    </I18nProvider>
  </StrictMode>,
);
