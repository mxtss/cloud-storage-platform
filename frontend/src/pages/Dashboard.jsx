import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  ArrowDownUp,
  FileText,
  FolderPlus,
  HardDrive,
  LogOut,
  List,
  LayoutGrid,
  Move,
  Pencil,
  RefreshCcw,
  Search,
  Share2,
  Star,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useDropzone } from "react-dropzone";
import { api } from "../services/api.js";
import ItemGrid from "../components/ItemGrid.jsx";
import ShareModal from "../components/ShareModal.jsx";

const views = [
  { id: "drive", label: "My Drive", icon: HardDrive },
  { id: "starred", label: "Starred", icon: Star },
  { id: "trash", label: "Trash", icon: Trash2 },
];

export default function Dashboard({ onLogout }) {
  const [view, setView] = useState("drive");
  const [folderId, setFolderId] = useState(null);
  const [search, setSearch] = useState("");
  const [listing, setListing] = useState({
    folders: [],
    files: [],
    breadcrumbs: [],
  });
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [shareTarget, setShareTarget] = useState(null);
  const [preview, setPreview] = useState(null);
  const [storage, setStorage] = useState(null);
  const [sortBy, setSortBy] = useState("name");
  const [layout, setLayout] = useState("grid");
  const [moveTarget, setMoveTarget] = useState(null);
  const [destinationId, setDestinationId] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ view });

    if (view === "drive" && folderId) {
      params.set("folder_id", folderId);
    }

    if (search.trim()) {
      params.set("search", search.trim());
    }

    return params.toString();
  }, [view, folderId, search]);

  const load = useCallback(async () => {
    setLoading(true);

    try {
      const [{ data }, { data: storageData }] = await Promise.all([
        api.get(`/folders?${query}`),
        api.get("/files/storage/usage"),
      ]);
      setStorage(storageData);
      setListing({
        folders: data.folders || [],
        files: data.files || [],
        breadcrumbs: data.breadcrumbs || [],
      });
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not load files and folders."
      );
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  const onDrop = useCallback(
    async (acceptedFiles) => {
      if (!acceptedFiles.length) return;

      setUploading(true);
      setUploadProgress(0);
      setMessage("");

      let uploadedCount = 0;
      const failedFiles = [];

      for (const file of acceptedFiles) {
        const formData = new FormData();
        formData.append("upload", file);

        try {
          const params = folderId
            ? `?folder_id=${folderId}`
            : "";

          await api.post(`/files/upload${params}`, formData, {
            onUploadProgress: (event) => {
              if (!event.total) return;

              setUploadProgress(
                Math.round(
                  ((uploadedCount + event.loaded / event.total) /
                    acceptedFiles.length) *
                    100
                )
              );
            },
          });
          uploadedCount++;
          setUploadProgress(
            Math.round((uploadedCount / acceptedFiles.length) * 100)
          );
        } catch (err) {
          failedFiles.push(file.name);
        }
      }

      if (failedFiles.length) {
        setMessage(
          `${uploadedCount} uploaded. Failed: ${failedFiles.join(", ")}`
        );
      } else {
        setMessage(`${uploadedCount} file(s) uploaded successfully.`);
      }

      setUploading(false);
      setUploadProgress(100);
      await load();
    },
    [folderId, load]
  );

  const dropzone = useDropzone({
    onDrop,
    multiple: true,
    disabled: uploading || view === "trash",
  });

  async function createFolder() {
    if (view !== "drive") {
      setMessage("You can create folders from My Drive.");
      return;
    }

    const name = window.prompt("Enter folder name:");

    if (!name || !name.trim()) return;

    try {
      await api.post("/folders", {
        name: name.trim(),
        parent_id: folderId,
      });

      setMessage("Folder created successfully.");
      await load();
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not create folder."
      );
    }
  }

  async function renameItem(item) {
    const name = window.prompt("New name", item.name);
    if (!name || !name.trim() || name.trim() === item.name) return;
    try {
      await api.patch(`/${item.kind}s/${item.id}`, { name: name.trim() });
      setMessage(`${item.name} renamed.`);
      await load();
    } catch (err) {
      setMessage(err.response?.data?.detail || "Could not rename this item.");
    }
  }

  function startMove(item) {
    setMoveTarget(item);
    setDestinationId(folderId ? String(folderId) : "");
  }

  async function moveItem(event) {
    event.preventDefault();
    const parentId = destinationId === "" ? null : Number(destinationId);
    try {
      const field = moveTarget.kind === "folder" ? "parent_id" : "folder_id";
      await api.patch(`/${moveTarget.kind}s/${moveTarget.id}`, { [field]: parentId });
      setMessage(`${moveTarget.name} moved.`);
      setMoveTarget(null);
      await load();
    } catch (err) {
      setMessage(err.response?.data?.detail || "Could not move this item.");
    }
  }

  const moveDestinations = [
    { id: "", name: "My Drive (root)" },
    ...listing.breadcrumbs.filter((entry) => entry.id !== null).map((entry) => ({ id: String(entry.id), name: entry.name })),
    ...listing.folders.filter((folder) => folder.id !== moveTarget?.id).map((folder) => ({ id: String(folder.id), name: folder.name })),
  ].filter((entry, index, all) => all.findIndex((candidate) => candidate.id === entry.id) === index);
  const storagePercent = storage?.quota_bytes ? Math.min(100, storage.used_bytes / storage.quota_bytes * 100) : 0;

  async function downloadFile(item) {
    setMessage("");

    try {
      const { data } = await api.get(
        `/files/${item.id}/download`,
        { responseType: "blob" }
      );

      const url = URL.createObjectURL(data);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download = item.name || "download";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not download this file."
      );
    }
  }

  async function openFile(item) {
    try {
      const { data } = await api.get(`/files/${item.id}/download`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      setPreview({ item, url });
    } catch (err) {
      setMessage(err.response?.data?.detail || "Could not open this file.");
    }
  }

  function closePreview() {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    setPreview(null);
  }

  async function trash(item) {
    try {
      await api.delete(`/${item.kind}s/${item.id}`);
      setMessage(`${item.name} moved to Trash.`);
      await load();
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not move item to Trash."
      );
    }
  }

  async function restore(item) {
    try {
      await api.post(`/${item.kind}s/${item.id}/restore`);
      setMessage(`${item.name} restored successfully.`);
      await load();
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not restore item."
      );
    }
  }

  async function toggleStar(item) {
    try {
      if (item.starred) {
        await api.delete(
          `/files/star/${item.kind}/${item.id}`
        );
        setMessage(`${item.name} removed from Starred.`);
      } else {
        await api.post("/files/star", {
          target_type: item.kind,
          target_id: item.id,
        });
        setMessage(`${item.name} added to Starred.`);
      }

      await load();
    } catch (err) {
      setMessage(
        err.response?.data?.detail || "Could not update Starred."
      );
    }
  }

  function changeView(nextView) {
    setView(nextView);
    setFolderId(null);
    setSearch("");
    setMessage("");
  }

  function openFolder(folder) {
    setView("drive");
    setFolderId(folder.id);
    setSearch("");
    setMessage("");
  }

  function openBreadcrumb(item) {
    setView("drive");
    setFolderId(item.id);
    setSearch("");
    setMessage("");
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">Cloudspace</div>

        <nav>
          {views.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={view === entry.id ? "nav-active" : ""}
              onClick={() => changeView(entry.id)}
            >
              <entry.icon size={18} />
              {entry.label}
            </button>
          ))}
        </nav>

        {storage && (
          <section className="storage-meter" aria-label="Storage usage">
            <div className="storage-meter-heading"><HardDrive size={16} /><strong>Storage</strong></div>
            <div className="storage-track"><span style={{ width: `${storagePercent}%` }} /></div>
            <p>{formatSize(storage.used_bytes)} of {formatSize(storage.quota_bytes)} used</p>
          </section>
        )}

        <button
          type="button"
          className="ghost-button"
          onClick={onLogout}
        >
          <LogOut size={17} />
          Logout
        </button>
      </aside>

      <section className="content">
        <header className="topbar">
          <div className="search-box">
            <Search size={18} />

            <input
              type="text"
              placeholder="Search files and folders"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="icon-button"
            onClick={load}
            title="Refresh"
          >
            <RefreshCcw size={18} />
          </button>

          <button
            type="button"
            className="icon-button"
            onClick={createFolder}
            title="New folder"
            disabled={view !== "drive"}
          >
            <FolderPlus size={18} />
          </button>
        </header>

        <section
          {...dropzone.getRootProps()}
          className={`dropzone ${
            dropzone.isDragActive ? "dropzone-active" : ""
          }`}
        >
          <input {...dropzone.getInputProps()} />

          <UploadCloud size={24} />

          <span>
            {uploading
              ? `Uploading files... ${uploadProgress}%`
              : view === "trash"
                ? "File uploads are disabled in Trash"
              : "Drop images, documents, PDFs, videos, or any file here — or click to browse"}
          </span>

          {uploading && (
            <progress
              className="upload-progress"
              value={uploadProgress}
              max="100"
              aria-label={`Upload progress: ${uploadProgress}%`}
            />
          )}
        </section>

        {message && (
          <p className="status-line" role="status">
            {message}
          </p>
        )}

        <div className="toolbar-row">
          {view === "drive" && listing.breadcrumbs.length ? (
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              {listing.breadcrumbs.map((item, index) => (
                <span className="breadcrumb-item" key={item.id ?? "root"}>
                  {index > 0 && <span className="breadcrumb-separator">/</span>}
                  <button
                    type="button"
                    className={
                      index === listing.breadcrumbs.length - 1
                        ? "breadcrumb-current"
                        : "breadcrumb-button"
                    }
                    onClick={() => openBreadcrumb(item)}
                    disabled={index === listing.breadcrumbs.length - 1}
                  >
                    {item.name}
                  </button>
                </span>
              ))}
            </nav>
          ) : (
            <h2>{views.find((entry) => entry.id === view)?.label}</h2>
          )}
          <div className="view-controls">
            <label className="sort-control"><ArrowDownUp size={15} /><select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort files"><option value="name">Name</option><option value="updated">Last updated</option><option value="size">File size</option></select></label>
            <button type="button" className={`icon-button ${layout === "grid" ? "view-selected" : ""}`} onClick={() => setLayout("grid")} title="Grid view"><LayoutGrid size={17} /></button>
            <button type="button" className={`icon-button ${layout === "list" ? "view-selected" : ""}`} onClick={() => setLayout("list")} title="List view"><List size={18} /></button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : (
          <ItemGrid
            folders={listing.folders}
            files={listing.files}
            onOpenFolder={openFolder}
            onOpenFile={openFile}
            sortBy={sortBy}
            layout={layout}
            actions={(item) => [
              ...(view !== "trash"
                ? [
                    { icon: <Pencil size={16} />, label: "Rename", onClick: () => renameItem(item) },
                    { icon: <Move size={16} />, label: "Move", onClick: () => startMove(item) },
                    {
                      icon: <Star size={17} />,
                      label: item.starred ? "Unstar" : "Star",
                      onClick: () => toggleStar(item),
                    },
                  ]
                : []),

              ...(item.kind === "file" && view !== "trash"
                ? [
                    {
                      icon: <Download size={17} />,
                      label: "Download",
                      onClick: () => downloadFile(item),
                    },
                  ]
                : []),

              ...(view !== "trash"
                ? [
                    {
                      icon: <Share2 size={17} />,
                      label: "Share",
                      onClick: () => setShareTarget(item),
                    },
                  ]
                : []),

              view === "trash"
                ? {
                    icon: <RefreshCcw size={17} />,
                    label: "Restore",
                    onClick: () => restore(item),
                  }
                : {
                    icon: <Trash2 size={17} />,
                    label: "Trash",
                    onClick: () => trash(item),
                  },
            ]}
          />
        )}
      </section>

      {shareTarget && (
        <ShareModal
          target={shareTarget}
          onClose={() => setShareTarget(null)}
        />
      )}

      {preview && (
        <div className="preview-backdrop" role="dialog" aria-modal="true" aria-label={`Preview ${preview.item.name}`} onClick={closePreview}>
          <section className="preview-panel" onClick={(event) => event.stopPropagation()}>
            <header className="preview-header">
              <div><FileText size={18} /><strong title={preview.item.name}>{preview.item.name}</strong></div>
              <div className="preview-actions">
                <button type="button" className="secondary-button" onClick={() => downloadFile(preview.item)}><Download size={16} /> Download</button>
                <button type="button" className="icon-button" onClick={closePreview} title="Close preview"><X size={19} /></button>
              </div>
            </header>
            {preview.item.content_type?.startsWith("image/") ? <img className="preview-media" src={preview.url} alt={preview.item.name} />
              : preview.item.content_type?.startsWith("video/") ? <video className="preview-media" src={preview.url} controls autoPlay />
                : preview.item.content_type === "application/pdf" || preview.item.content_type?.startsWith("text/") ? <iframe className="preview-frame" title={`Preview ${preview.item.name}`} src={preview.url} />
                  : <div className="preview-unavailable"><FileText size={42} /><h2>Preview isn’t available for this file type</h2><p>Download the file to open it on your device.</p><button type="button" className="primary-button" onClick={() => downloadFile(preview.item)}><Download size={16} /> Download file</button></div>}
          </section>
        </div>
      )}

      {moveTarget && (
        <div className="modal-backdrop" role="presentation" onClick={() => setMoveTarget(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="move-title" onClick={(event) => event.stopPropagation()}>
            <header className="modal-header"><h2 id="move-title">Move “{moveTarget.name}”</h2><button className="icon-button" type="button" onClick={() => setMoveTarget(null)} aria-label="Close"><X size={18} /></button></header>
            <form className="form-stack" onSubmit={moveItem}><label>Destination folder<select value={destinationId} onChange={(event) => setDestinationId(event.target.value)}>{moveDestinations.map((entry) => <option key={entry.id || "root"} value={entry.id}>{entry.name}</option>)}</select></label><button className="primary-button" type="submit">Move item</button></form>
          </section>
        </div>
      )}
    </main>
  );
}

function formatSize(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}
