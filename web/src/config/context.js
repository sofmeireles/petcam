import { createContext, useContext } from "react";

export const ConfigContext = createContext(null);

// { cats, camera: { aspect_ratio, app_name, app_link }, media_retention_days }
export function useConfig() {
  return useContext(ConfigContext);
}
