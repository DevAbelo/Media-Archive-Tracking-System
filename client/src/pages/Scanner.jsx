import { useRef, useState } from "react";
import {
  FolderSearch,
  HardDrive,
  ScanSearch,
  Square,
  AlertTriangle,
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

function getExtension(filename) {
  const index = filename.lastIndexOf(".");

  return index >= 0 ? filename.slice(index + 1).toLowerCase() : "";
}

function formatBytes(value) {
  if (value === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1,
  );

  return `${(value / 1024 ** index).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

function formatDate(timestamp) {
  if (!timestamp) return "—";

  return new Date(timestamp).toLocaleString();
}

export default function Scanner() {
  const cancelled = useRef(false);

  const [scanning, setScanning] = useState(false);
  const [driveName, setDriveName] = useState("");
  const [status, setStatus] = useState("Not started");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [files, setFiles] = useState([]);

  const [stats, setStats] = useState({
    filesVisited: 0,
    mediaFiles: 0,
    directories: 0,
    totalBytes: 0,
    errors: 0,
  });

  const supported = typeof window.showDirectoryPicker === "function";

  async function startScan() {
    if (!supported || scanning) return;

    setError("");
    setFiles([]);
    setSearch("");
    setDriveName("");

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
      // The browser requires this picker to be opened by a user action.
      root = await window.showDirectoryPicker({
        mode: "read",
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message || "Could not open the selected directory.");
      }

      return;
    }

    setDriveName(root.name);
    setScanning(true);
    setStatus("Scanning");

    const result = [];

    const totals = {
      filesVisited: 0,
      mediaFiles: 0,
      directories: 0,
      totalBytes: 0,
      errors: 0,
    };

    function updateProgress() {
      setStats({ ...totals });
    }

    async function walkDirectory(directory, relativePath = "") {
      if (cancelled.current) return;

      totals.directories += 1;

      try {
        for await (const [name, handle] of directory.entries()) {
          if (cancelled.current) return;

          const currentPath = relativePath ? `${relativePath}/${name}` : name;

          if (handle.kind === "directory") {
            await walkDirectory(handle, currentPath);
            continue;
          }

          if (handle.kind !== "file") continue;

          totals.filesVisited += 1;

          const extension = getExtension(name);
          const category = EXTENSION_CATEGORY.get(extension);

          if (category) {
            try {
              const file = await handle.getFile();

              totals.mediaFiles += 1;
              totals.totalBytes += file.size;

              if (result.length < MAX_DISPLAYED_FILES) {
                result.push({
                  id: currentPath,
                  name: file.name,
                  path: `${root.name}/${currentPath}`,
                  extension: extension.toUpperCase(),
                  category,
                  size: file.size,
                  lastModified: file.lastModified,
                });
              }
            } catch {
              totals.errors += 1;
            }
          }

          if (totals.filesVisited % 100 === 0) {
            updateProgress();

            // Allow the browser to update the interface during large scans.
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      } catch {
        // Continue scanning other folders if one folder cannot be read.
        totals.errors += 1;
      }
    }

    try {
      await walkDirectory(root);

      updateProgress();
      setFiles(result);

      setStatus(cancelled.current ? "Stopped" : "Complete");
    } catch (err) {
      setError(err.message || "The scan could not be completed.");
      setStatus("Failed");
    } finally {
      setScanning(false);
    }
  }

  function stopScan() {
    cancelled.current = true;
    setStatus("Stopping…");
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

        <p className="muted text-sm">
          The browser only receives read permission. No media files are
          uploaded, moved, renamed or deleted.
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

        <input
          type="search"
          placeholder="Search filename, path or category…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search discovered media files"
        />

        {stats.mediaFiles > MAX_DISPLAYED_FILES && (
          <p className="muted text-sm">
            Showing the first {MAX_DISPLAYED_FILES} files. The statistics
            include all matching files found during the scan.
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
                  <tr key={file.id}>
                    <td>{file.name}</td>
                    <td>{file.category}</td>
                    <td>{file.extension}</td>
                    <td>{formatBytes(file.size)}</td>
                    <td>{formatDate(file.lastModified)}</td>
                    <td>{file.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            {status === "Complete"
              ? "No supported media files were found."
              : "Select a drive to begin scanning."}
          </div>
        )}
      </section>
    </>
  );
}
