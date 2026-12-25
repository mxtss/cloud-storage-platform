
import { useEffect, useState } from "react";
import { clearToken, setToken } from "./services/api.js";
import AuthPage from "./pages/AuthPage.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import PublicSharePage from "./pages/PublicSharePage.jsx";

export default function App() {
  const [token, setCurrentToken] = useState(() =>
    localStorage.getItem("access_token")
  );

  useEffect(() => {
    if (token) setToken(token);
  }, [token]);

  function handleLogout() {
    clearToken();
    setCurrentToken(null);
  }

  const publicMatch = window.location.pathname.match(/^\/public\/([^/]+)\/?$/);

  if (publicMatch) {
    return <PublicSharePage token={publicMatch[1]} />;
  }

  if (!token) {
    return <AuthPage onAuth={setCurrentToken} />;
  }

  return <Dashboard onLogout={handleLogout} />;
}
