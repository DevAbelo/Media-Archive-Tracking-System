import { useEffect, useRef, useState } from "react";
import {
  FolderSearch,
  HardDrive,
  ScanSearch,
  Square,
  AlertTriangle,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import { PageHead, Message } from "../components/UI";

const MEDIA_EXTENSIONS = {
  video: [
    "mp4",
    "mov",
    "mxf",
    "mkv",
    "avi",
    "mts",
    "m2ts",
    "mpg",
    "mpeg",
    "wmv",
    "webm",
    "m4v",
    "r3d",
    "braw",
    "crm",
    "ari",
    "dng",
  ],
  audio: [
    "wav",
    "mp3",
    "aac",
    "flac",
    "aiff",
    "aif",
    "m4a",
    "ogg",
    "wma",
    "opus",
  ],
  image: [
    "jpg",
    "jpeg",
    "png",
    "tif",
    "tiff",
    "dng",
    "cr2",
    "cr3",
    "arw",
    "nef",
    "heic",
    "webp",
    "gif",
    "bmp",
    "psd",
    "raw",
  ],
};

const EXTENSION_CATEGORY = new Map(
  Object.entries(MEDIA_EXTENSIONS).flatMap(([category, extensions]) =>
    extensions.map((extension) => [extension, category]),
  ),
);

const MAX_DISPLAYED_FILES = 500;
const PROGRESS_INTERVAL = 200;

function getExtension(filename) {
  const index = filename.lastIndexOf(".");
  return index >= 0 ? filename.slice(index + 1).toLowerCase() : "";
}

function formatBytes(value) {
  if (!value) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1,
  );

  return `${(value / 1024 ** index).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

function formatDate(timestamp) {
  return timestamp ? new Date(timestamp).toLocaleString() : "—";
}

function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours) {
    return `${hours}h ${minutes}m ${remainingSeconds}s`;
  }

  if (minutes) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  return `${remainingSeconds}s`;
}

function escapeCsv(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

export default function Scanner() {
  const cancelled = useRef(false);
  const inventoryRef = useRef([]);
  const scanStartedAt = useRef(null);

  const [scanning, setScanning] = useState(false);
  const [driveName, setDriveName] = useState("");
  const [currentFolder, setCurrentFolder] = useState("");
  const [status, setStatus] = useState("Not started");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [files, setFiles] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [stats, setStats] = useState({
    filesVisited: 0,
    mediaFiles: 0,
    directories: 0,
    totalBytes: 0,
    errors: 0,
  });

  const supported = typeof window.showDirectoryPicker === "function";

  useEffect(() => {
    if (!scanning) return undefined;

    const timer = window.setInterval(() => {
      if (scanStartedAt.current) {
        setElapsedSeconds(
          Math.floor((Date.now() - scanStartedAt.current) / 1000),
        );
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [scanning]);

  async function startScan() {
    if (!supported || scanning) return;

    setError("");
    setFiles([]);
    setSearch("");
    setDriveName("");
    setCurrentFolder("");
    setElapsedSeconds(0);

    inventoryRef.current = [];

    setStats({
      filesVisited: 0,
      mediaFiles: 0,
      directories: 0,
      totalBytes: 0,
      errors: 0,
    });

    cancelled.current = false;

    let root;

    try {
      root = await window.showDirectoryPicker({
        mode: "read",
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message || "Could not open the selected directory.");
      }
      return;
    }

    const records = [];

    const totals = {
      filesVisited: 0,
      mediaFiles: 0,
      directories: 0,
      totalBytes: 0,
      errors: 0,
    };

    setDriveName(root.name);
    setScanning(true);
    setStatus("Scanning");
    scanStartedAt.current = Date.now();

    function updateProgress() {
      setStats({ ...totals });
      setFiles(records.slice(0, MAX_DISPLAYED_FILES));
    }

    // Iterative traversal avoids deep recursive calls on large folder trees.
    const directoryStack = [
      {
        handle: root,
        relativePath: "",
      },
    ];

    try {
      while (directoryStack.length > 0 && !cancelled.current) {
        const current = directoryStack.pop();

        totals.directories += 1;

        setCurrentFolder(current.relativePath || root.name);

        try {
          for await (const [name, handle] of current.handle.entries()) {
            if (cancelled.current) break;

            const relativePath = current.relativePath
              ? `${current.relativePath}/${name}`
              : name;

            if (handle.kind === "directory") {
              directoryStack.push({
                handle,
                relativePath,
              });
              continue;
            }

            if (handle.kind !== "file") continue;

            totals.filesVisited += 1;

            const extension = getExtension(name);
            const category = EXTENSION_CATEGORY.get(extension);

            if (category) {
              try {
                const file = await handle.getFile();

                const record = {
                  name: file.name,
                  path: `${root.name}/${relativePath}`,
                  relativePath,
                  extension: extension.toUpperCase(),
                  category,
                  size: file.size,
                  lastModified: file.lastModified,
                };

                records.push(record);
                inventoryRef.current = records;

                totals.mediaFiles += 1;
                totals.totalBytes += file.size;
              } catch {
                totals.errors += 1;
              }
            }

            if (totals.filesVisited % PROGRESS_INTERVAL === 0) {
              updateProgress();

              // Give the browser time to render and respond to Stop.
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          }
        } catch {
          // An inaccessible folder should not prevent scanning other folders.
          totals.errors += 1;
        }

        updateProgress();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      updateProgress();

      if (cancelled.current) {
        setStatus("Stopped");
      } else {
        setStatus("Complete");
        setCurrentFolder("Scan completed");
      }
    } catch (err) {
      setError(err.message || "The scan could not be completed.");
      setStatus("Failed");
    } finally {
      setStats({ ...totals });
      setFiles(records.slice(0, MAX_DISPLAYED_FILES));
      setScanning(false);

      if (scanStartedAt.current) {
        setElapsedSeconds(
          Math.floor((Date.now() - scanStartedAt.current) / 1000),
        );
      }
    }
  }

  function stopScan() {
    cancelled.current = true;
    setStatus("Stopping…");
  }

  function exportCsv() {
    const records = inventoryRef.current;

    if (!records.length) return;

    const headers = [
      "Filename",
      "Relative Path",
      "Category",
      "Extension",
      "Size Bytes",
      "Size Readable",
      "Last Modified",
    ];

    const rows = records.map((file) => [
      file.name,
      file.relativePath,
      file.category,
      file.extension,
      file.size,
      formatBytes(file.size),
      file.lastModified ? new Date(file.lastModified).toISOString() : "",
    ]);

    const csv = [
      headers.map(escapeCsv).join(","),
      ...rows.map((row) => row.map(escapeCsv).join(",")),
    ].join("\r\n");

    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const safeName = (driveName || "scan").replace(/[^a-z0-9_-]/gi, "_");

    link.href = url;
    link.download = `${safeName}_media_inventory.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const visibleFiles = files.filter((file) => {
    const query = search.toLowerCase();

    return (
      file.name.toLowerCase().includes(query) ||
      file.path.toLowerCase().includes(query) ||
      file.category.toLowerCase().includes(query)
    );
  });

  return (
    <>
      <PageHead
        title="Browser scanner"
        description="Scan a connected drive or selected folder and inspect its media inventory."
      />

      {!supported && (
        <Message error>
          Your browser does not support the File System Access API. Please use
          an up-to-date version of Google Chrome or Microsoft Edge.
        </Message>
      )}

      {error && <Message error>{error}</Message>}

      <section className="panel stack mb-6">
        <div className="flex items-center gap-3">
          <HardDrive size={26} />
          <div>
            <h2>Drive selection</h2>
            <p className="muted text-sm">
              Select the root directory of an external drive or any folder.
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            className="button"
            type="button"
            onClick={startScan}
            disabled={!supported || scanning}
          >
            <FolderSearch size={17} />
            {scanning ? "Scanning…" : "Select drive and scan"}
          </button>

          {scanning && (
            <button
              className="button secondary"
              type="button"
              onClick={stopScan}
            >
              <Square size={15} />
              Stop scan
            </button>
          )}
        </div>

        {driveName && (
          <p className="text-sm">
            <strong>Selected directory:</strong> {driveName}
          </p>
        )}

        <p className="muted text-sm">
          Status: <strong>{status}</strong>
        </p>

        {scanning && (
          <div className="stack">
            <p className="text-sm">
              <strong>Current folder:</strong> {currentFolder || "Starting…"}
            </p>
            <p className="text-sm muted">
              The scanner is working. It periodically updates this information
              while traversing the selected directory.
            </p>
          </div>
        )}

        <p className="muted text-sm">
          Elapsed time: <strong>{formatDuration(elapsedSeconds)}</strong>
        </p>

        <p className="muted text-sm">
          Read-only access. No media files are uploaded, moved, renamed or
          deleted.
        </p>
      </section>

      <section className="stats">
        <div className="stat">
          <span>Files inspected</span>
          <strong>{stats.filesVisited.toLocaleString()}</strong>
        </div>

        <div className="stat">
          <span>Media files found</span>
          <strong>{stats.mediaFiles.toLocaleString()}</strong>
        </div>

        <div className="stat">
          <span>Directories visited</span>
          <strong>{stats.directories.toLocaleString()}</strong>
        </div>

        <div className="stat">
          <span>Total media size</span>
          <strong>{formatBytes(stats.totalBytes)}</strong>
        </div>
      </section>

      {stats.errors > 0 && (
        <p className="muted text-sm mt-4">
          <AlertTriangle size={15} /> {stats.errors} folder or file access
          errors occurred.
        </p>
      )}

      <section className="panel stack mt-6">
        <div className="flex justify-between items-center gap-3">
          <div>
            <h2>Discovered media files</h2>
            <p className="muted text-sm">
              {stats.mediaFiles.toLocaleString()} matching media files found.
            </p>
          </div>

          <ScanSearch size={24} />
        </div>

        <div className="flex gap-3 flex-wrap">
          <input
            type="search"
            placeholder="Search filename, path or category…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search discovered media files"
          />

          <button
            className="button secondary"
            type="button"
            onClick={exportCsv}
            disabled={inventoryRef.current.length === 0}
          >
            <Download size={17} />
            Export complete CSV
          </button>
        </div>

        {stats.mediaFiles > MAX_DISPLAYED_FILES && (
          <p className="muted text-sm">
            Showing up to the first {MAX_DISPLAYED_FILES} matching files. The
            CSV export contains the complete discovered inventory.
          </p>
        )}

        {visibleFiles.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>Category</th>
                  <th>Extension</th>
                  <th>Size</th>
                  <th>Modified</th>
                  <th>Relative path</th>
                </tr>
              </thead>

              <tbody>
                {visibleFiles.map((file) => (
                  <tr key={file.relativePath}>
                    <td>{file.name}</td>
                    <td>{file.category}</td>
                    <td>{file.extension}</td>
                    <td>{formatBytes(file.size)}</td>
                    <td>{formatDate(file.lastModified)}</td>
                    <td>{file.relativePath}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            {scanning
              ? "Scanning for media files…"
              : status === "Complete"
                ? "No supported media files were found."
                : "Select a drive to begin scanning."}
          </div>
        )}
      </section>
    </>
  );
}
