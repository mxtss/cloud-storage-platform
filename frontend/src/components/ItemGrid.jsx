
import { File, FileText, Film, Folder, Image as ImageIcon, Presentation } from "lucide-react";

export default function ItemGrid({
  folders = [],
  files = [],
  onOpenFolder,
  onOpenFile,
  actions,
  sortBy = "name",
  layout = "grid",
}) {
  const items = [
    ...folders.map((item) => ({ ...item, kind: "folder" })),
    ...files.map((item) => ({ ...item, kind: "file" })),
  ].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    if (sortBy === "size") return (b.size_bytes || 0) - (a.size_bytes || 0);
    if (sortBy === "updated") return new Date(b.updated_at) - new Date(a.updated_at);
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  if (!items.length) {
    return (
      <div className="empty-state">
        No items here yet.
      </div>
    );
  }

  return (
    <div className={layout === "list" ? "item-list" : "item-grid"}>
      {items.map((item) => (
        <article
          key={`${item.kind}-${item.id}`}
            className={`item-card ${layout === "list" ? "item-row" : ""}`}
        >
          <button
            type="button"
            className="item-main"
            onClick={() => item.kind === "folder" ? onOpenFolder?.(item) : onOpenFile?.(item)}
          >
            <span className="item-icon">
              {getItemIcon(item)}
            </span>

            <span className="item-name" title={item.name}>
              {item.name}
            </span>

            <span className="item-meta">
              {item.kind === "file"
                ? <>{formatSize(item.size_bytes)}<span className="list-date"> · {formatDate(item.updated_at)}</span></>
                : "Folder"}
            </span>
          </button>

          <div className="item-actions">
            {actions?.(item)?.map((action) => (
              <button
                key={action.label}
                type="button"
                className="icon-button"
                onClick={action.onClick}
                title={action.label}
                aria-label={`${action.label} ${item.name}`}
                disabled={action.disabled || !action.onClick}
              >
                {action.icon}
              </button>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function getItemIcon(item) {
  if (item.kind === "folder") return <Folder size={23} />;
  const type = item.content_type || "";
  const ext = item.name.split(".").pop()?.toLowerCase();
  if (type.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return <ImageIcon size={22} />;
  if (type.startsWith("video/") || ["mp4", "webm", "mov", "m4v"].includes(ext)) return <Film size={22} />;
  if (type === "application/pdf" || ["pdf", "doc", "docx", "txt", "rtf"].includes(ext)) return <FileText size={22} />;
  if (["ppt", "pptx"].includes(ext)) return <Presentation size={22} />;
  return <File size={22} />;
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];

  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(bytes / 1024 ** index).toFixed(
    index === 0 ? 0 : 1
  )} ${units[index]}`;
}
