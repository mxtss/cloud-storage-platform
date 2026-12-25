
import { useState } from "react";
import "../styles/main.css";
import { api } from "../services/api.js";

export default function PublicSharePage({ token }) {
  const [password, setPassword] = useState("");
  const [item, setItem] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function fetchSharedItem(folderId = null) {
    setLoading(true);
    setMessage("");

    try {
      const params = {};

      if (password) params.password = password;
      if (folderId !== null) params.folder_id = folderId;

      const { data } = await api.get(`/public/${token}`, { params });
      setItem(data);
    } catch (error) {
      setMessage(
        error.response?.data?.detail ||
          "Could not open this shared link. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function openShare(event) {
    event.preventDefault();
    await fetchSharedItem();
  }

  async function openFolder(folderId) {
    await fetchSharedItem(folderId);
  }

  async function goBack() {
    if (!item?.parent_folder_id) return;
    await fetchSharedItem(item.parent_folder_id);
  }

  async function downloadFile(file) {
    setLoading(true);
    setMessage("");

    try {
      const isFolderShare = item.target_type === "folder";

      const endpoint = isFolderShare
        ? `/public/${token}/download/${file.id}`
        : `/public/${token}/download`;

      const { data } = await api.get(endpoint, {
        params: password ? { password } : {},
        responseType: "blob",
      });

      const url = URL.createObjectURL(data);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download = file.name || "shared-file";

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setMessage(
        error.response?.data?.detail ||
          "Could not download this file. Please check the password and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel public-share-panel">
        <div className="brand-row">
          <div className="brand-mark">☁</div>
          <div>
            <h1>Cloud Storage</h1>
            <p>You've been invited to access a shared item.</p>
          </div>
        </div>

        {!item && (
          <form className="form-stack" onSubmit={openShare}>
            <label>
              Link password (if required)
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
              />
            </label>

            <button className="primary-button" disabled={loading}>
              {loading ? "Opening link..." : "Open shared item"}
            </button>
          </form>
        )}

        {message && (
          <p className="status-line" role="alert">
            {message}
          </p>
        )}

        {item && (
          <section className="public-content">
            <div className="public-heading">
              <div>
                <h2>{item.current_folder_name || item.name}</h2>
                <p>Access: {item.role}</p>
              </div>
              <span className="public-role">{item.role}</span>
            </div>

            {item.target_type === "file" && (
              <div className="public-item">
                <span>📄 {item.name}</span>
                <button
                  className="primary-button"
                  onClick={() => downloadFile(item)}
                  disabled={loading}
                >
                  Download file
                </button>
              </div>
            )}

            {item.target_type === "folder" && (
              <>
                {item.parent_folder_id !== null && (
                  <button
                    className="secondary-button"
                    onClick={goBack}
                    disabled={loading}
                  >
                    ← Back
                  </button>
                )}

                <div className="public-file-list">
                  {item.contents?.length > 0 ? (
                    item.contents.map((entry) => (
                      <div className="public-item" key={`${entry.target_type}-${entry.id}`}>
                        <span className="public-item-name">
                          {entry.target_type === "folder" ? "📁" : "📄"}{" "}
                          {entry.name}
                        </span>

                        {entry.target_type === "folder" ? (
                          <button
                            className="secondary-button"
                            onClick={() => openFolder(entry.id)}
                            disabled={loading}
                          >
                            Open
                          </button>
                        ) : (
                          <button
                            className="primary-button"
                            onClick={() => downloadFile(entry)}
                            disabled={loading}
                          >
                            Download
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <p>This folder is empty.</p>
                  )}
                </div>
              </>
            )}

            {loading && (
              <p className="status-line">Please wait...</p>
            )}
          </section>
        )}
      </section>
    </main>
  );
}
