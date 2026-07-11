import { useCallback, useEffect, useState } from "react";
import { checkAuth, getBaseUrl, setBaseUrl } from "../api";
import SidePanelTabs from "./SidePanelTabs";

export default function App() {
  const [baseUrl, setBaseUrlState] = useState("");
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  const loadBaseUrl = useCallback(() => {
    getBaseUrl().then(setBaseUrlState);
  }, []);

  const verifyAuth = useCallback(async () => {
    const ok = await checkAuth();
    setLoggedIn(ok);
  }, []);

  useEffect(() => {
    loadBaseUrl();
  }, [loadBaseUrl]);

  useEffect(() => {
    if (baseUrl) void verifyAuth();
    else setLoggedIn(false);
  }, [baseUrl, verifyAuth]);

  const handleSaveBaseUrl = async () => {
    const url = baseUrl.trim().replace(/\/$/, "") || "http://localhost:3000";
    await setBaseUrl(url);
    setBaseUrlState(url);
    setLoggedIn(null);
    await verifyAuth();
  };

  const handleOpenLogin = () => {
    const url = baseUrl.trim() || "http://localhost:3000";
    chrome.tabs.create({ url: `${url.replace(/\/$/, "")}/auth` });
  };

  if (loggedIn === null && baseUrl) {
    return (
      <div style={{ padding: "8px 0" }}>
        <p>Checking login...</p>
      </div>
    );
  }

  if (!baseUrl || !loggedIn) {
    return (
      <div>
        <h2 style={{ margin: "0 0 12px", fontSize: "16px" }}>Interviewly</h2>
        <label>App URL</label>
        <input
          type="url"
          value={baseUrl}
          onChange={(e) => setBaseUrlState(e.target.value)}
          placeholder="http://localhost:3000"
          style={{ marginBottom: "8px" }}
        />
        <button
          type="button"
          className="btn-primary"
          onClick={handleSaveBaseUrl}
          style={{ marginBottom: "8px" }}
        >
          Save URL
        </button>
        {baseUrl && !loggedIn && (
          <>
            <p style={{ margin: "8px 0", fontSize: "13px", color: "#71717a" }}>
              Log in to the app in a tab, then click below.
            </p>
            <button type="button" className="btn-secondary" onClick={handleOpenLogin}>
              Open login page
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void verifyAuth()}
              style={{ marginLeft: "8px" }}
            >
              I've logged in
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: "13px" }}>Interviewly</h2>
      <SidePanelTabs />
    </div>
  );
}
