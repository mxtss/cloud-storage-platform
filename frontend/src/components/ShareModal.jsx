import { useState } from "react";
import { X, Copy, Link2 } from "lucide-react";
import { api } from "../services/api.js";
export default function ShareModal({ target, onClose }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("viewer");
  const [password, setPassword] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [link, setLink] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function shareWithUser(event) {
    event.preventDefault();
    setMessage("");
    setLoading(true);
    try {
      await api.post("/shares", {
        target_type: target.kind,
        target_id: target.id,
        email,
        role,
      });
      setMessage("Share saved successfully.");
    } catch (err) {
      setMessage(err.response?.data?.detail || "Could not share item.");
    } finally {
      setLoading(false);
    }
  }
  async function createLink() {
    setMessage("");
    setLink("");
    if (password && password.length < 8) {
      setMessage("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      const payload = {
        target_type: target.kind,
        target_id: target.id,
        role,
        password: password || null,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      };
      const { data } = await api.post("/public-link", payload);
      const publicUrl = new URL(data.url_path, window.location.origin);
      setLink(publicUrl.href);
      setMessage("Public link created successfully.");
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not create public link."
      );
    } finally {
      setLoading(false);
    }
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied!");
    } catch {
      setMessage("Copy failed. Select and copy the link manually.");
    }
  }
  return (
    <div className="modal-backdrop">
      <section className="modal">
        <header className="modal-header">
          <h2>Share {target.name}</h2>
          <button
            className="icon-button"
            onClick={onClose}
            title="Close"
            type="button"
          >
            <X size={18} />
          </button>
        </header>
        <form className="form-stack" onSubmit={shareWithUser}>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@example.com"
              required
            />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
          </label>
          <button className="primary-button" disabled={loading}>
            Share with user
          </button>
        </form>
        <div className="form-stack">
          <h3><Link2 size={17} /> Public link settings</h3>
          <label>
            Link access role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
          </label>
          <label>
            Password (optional)
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          <label>
            Expiry date and time (optional)
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </label>
          <button
            className="secondary-button"
            type="button"
            onClick={createLink}
            disabled={loading}
          >
            {loading ? "Please wait..." : "Create public link"}
          </button>
          {link && (
            <div className="form-stack">
              <label>
                Public link
                <input
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <button
                className="secondary-button"
                type="button"
                onClick={copyLink}
              >
                <Copy size={16} /> Copy link
              </button>
            </div>
          )}
        </div>
        {message && <p className="status-line" role="status">{message}</p>}
      </section>
    </div>
  );
}