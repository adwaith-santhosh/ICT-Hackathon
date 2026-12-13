import React, { useEffect } from "react";
import FarmerDashboardShell from "./src/FarmerDashboardShell";

export default function App() {
  useEffect(() => {
    if (typeof document !== "undefined") {
      const manifest = document.createElement("link");
      manifest.rel = "manifest";
      manifest.href = "/manifest.webmanifest";
      document.head.appendChild(manifest);

      const themeColor = document.createElement("meta");
      themeColor.name = "theme-color";
      themeColor.content = "#2E7D32";
      document.head.appendChild(themeColor);
    }

    if (process.env.NODE_ENV === "production" && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/service-worker.js")
        .catch((error: unknown) => console.error("Could not register the offline app shell.", error));
    }
  }, []);

  return <FarmerDashboardShell />;
}
