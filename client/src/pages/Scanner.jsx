import { useEffect, useMemo, useRef, useState } from "react";
import {
  FolderSearch,
  HardDrive,
  ScanSearch,
  Square,
  AlertTriangle,
  Download,
  History,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FileVideo,
  FileAudio,
  FileImage,
  File,
  Clock,
} from "lucide-react";
import { PageHead, Message } from "../components/UI";
import { api, errorMessage } from "../services/api";

const DB_NAME = "buze-media-scanner";
const DB_VERSION = 1;
const STORE_NAME = "scans";
const PROGRESS_INTERVAL = 200;
const SAVE_INTERVAL = 500;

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

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, {
          keyPath: "id",
        });

        store.createIndex("updatedAt", "updatedAt");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveScan(scan) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(scan);

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("Database transaction aborted."));
    };
  });
}

async function getScan(id) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(id);

    request.onsuccess = () => {
      database.close();
      resolve(request.result || null);
    };

    request.onerror = () => {
      database.close();
      reject(request.error);
    };
  });
}

async function getAllScans() {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).getAll();

    request.onsuccess = () => {
      database.close();

      resolve(
        request.result.sort(
          (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
        ),
      );
    };

    request.onerror = () => {
      database.close();
      reject(request.error);
    };
  });
}

async function deleteScan(id) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
  });
}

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

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "—";
}

function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours) return `${hours}h ${minutes}m ${remainingSeconds}s`;
  if (minutes) return `${minutes}m ${remainingSeconds}s`;
  return `${remainingSeconds}s`;
}

function escapeCsv(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function buildFileTree(records) {
  const root = {
    name: "Root",
    path: "",
    type: "folder",
    children: new Map(),
  };

  for (const file of records) {
    const parts = file.relativePath.split("/").filter(Boolean);
    let current = root;

    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      const path = parts.slice(0, index + 1).join("/");

      if (!current.children.has(part)) {
        current.children.set(
          part,
          isFile
            ? {
                name: part,
                path,
                type: "file",
                file,
              }
            : {
                name: part,
                path,
                type: "folder",
                children: new Map(),
              },
        );
      }

      const next = current.children.get(part);

      if (!isFile) {
        current = next;
      }
    });
  }

  function prepare(node) {
    if (node.type === "file") {
      node.fileCount = 1;
      node.totalBytes = node.file.size;
      return;
    }

    node.children = [...node.children.values()].sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === "folder" ? -1 : 1;
      }

      return a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });

    node.fileCount = 0;
    node.totalBytes = 0;

    for (const child of node.children) {
      prepare(child);
      node.fileCount += child.fileCount;
      node.totalBytes += child.totalBytes;
    }
  }

  prepare(root);
  return root;
}

function getDescendantPaths(node) {
  if (node.type === "file") {
    return [node.file.relativePath];
  }

  return node.children.flatMap(getDescendantPaths);
}

function getNodeSelection(node, selectedPaths) {
  if (node.type === "file") {
    const checked = selectedPaths.has(node.file.relativePath);

    return {
      checked,
      indeterminate: false,
      selectedCount: checked ? 1 : 0,
    };
  }

  let selectedCount = 0;

  for (const child of node.children) {
    selectedCount += getNodeSelection(child, selectedPaths).selectedCount;
  }

  return {
    checked: node.fileCount > 0 && selectedCount === node.fileCount,
    indeterminate: selectedCount > 0 && selectedCount < node.fileCount,
    selectedCount,
  };
}

function getFileIcon(category) {
  if (category === "video") return FileVideo;
  if (category === "audio") return FileAudio;
  if (category === "image") return FileImage;
  return File;
}

function SelectionCheckbox({ checked, indeterminate, onChange, label }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      ref={(element) => {
        if (element) {
          element.indeterminate = indeterminate;
        }
      }}
      onChange={onChange}
      aria-label={label}
    />
  );
}

function FileTreeNode({
  node,
  selectedPaths,
  onToggleSelection,
  search,
  depth = 0,
  expandedPaths,
  onToggleExpanded,
}) {
  const [showDetails, setShowDetails] = useState(false);
  const selection = getNodeSelection(node, selectedPaths);

  const matchesSearch = (currentNode) => {
    if (!search) return true;

    if (currentNode.name.toLowerCase().includes(search)) return true;

    if (currentNode.type === "file") {
      return (
        currentNode.file.category.toLowerCase().includes(search) ||
        currentNode.file.extension.toLowerCase().includes(search)
      );
    }

    return currentNode.children.some(matchesSearch);
  };

  if (!matchesSearch(node)) return null;

  const expanded = Boolean(search) || expandedPaths.has(node.path);

  if (node.type === "file") {
    const Icon = getFileIcon(node.file.category);

    return (
      <div
        className="flex items-center gap-2 py-2 border-b"
        style={{ paddingLeft: `${depth * 22 + 8}px` }}
      >
        <span className="w-5 shrink-0" />

        <SelectionCheckbox
          checked={selection.checked}
          indeterminate={false}
          onChange={() => onToggleSelection(node)}
          label={`Select ${node.name}`}
        />

        <Icon size={17} className="shrink-0 muted" />

        <div className="min-w-0 flex-1">
          <div className="font-medium break-all">{node.name}</div>
          <div className="muted text-xs">
            {node.file.extension} · {node.file.category} ·{" "}
            {formatBytes(node.file.size)}
          </div>
        </div>

        <button
          type="button"
          className="icon-button"
          onClick={() => setShowDetails((value) => !value)}
          title="Show file details"
          aria-label={`Show details for ${node.name}`}
        >
          <ScanSearch size={15} />
        </button>

        {showDetails && (
          <div className="text-xs muted">
            Modified: {formatDate(node.file.lastModified)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div
        className="flex items-center gap-2 py-2 border-b"
        style={{ paddingLeft: `${depth * 22 + 8}px` }}
      >
        <button
          type="button"
          className="icon-button shrink-0"
          onClick={() => onToggleExpanded(node.path)}
          aria-label={
            expanded ? `Collapse ${node.name}` : `Expand ${node.name}`
          }
        >
          {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
        </button>

        <SelectionCheckbox
          checked={selection.checked}
          indeterminate={selection.indeterminate}
          onChange={() => onToggleSelection(node)}
          label={`Select folder ${node.name}`}
        />

        {expanded ? (
          <FolderOpen size={18} className="shrink-0" />
        ) : (
          <Folder size={18} className="shrink-0" />
        )}

        <button
          type="button"
          className="text-left flex-1 min-w-0"
          onClick={() => onToggleExpanded(node.path)}
        >
          <span className="font-medium break-all">{node.name}</span>
        </button>

        <span className="muted text-xs whitespace-nowrap">
          {node.fileCount.toLocaleString()} files
        </span>

        <span className="muted text-xs whitespace-nowrap">
          {formatBytes(node.totalBytes)}
        </span>
      </div>

      {expanded && (
        <div>
          {node.children.map((child) => (
            <FileTreeNode
              key={child.path}
              node={child}
              selectedPaths={selectedPaths}
              onToggleSelection={onToggleSelection}
              search={search}
              depth={depth + 1}
              expandedPaths={expandedPaths}
              onToggleExpanded={onToggleExpanded}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Scanner() {
  const cancelled = useRef(false);
  const inventoryRef = useRef([]);
  const scanStartedAt = useRef(null);
  const activeScanId = useRef(null);
  const activeScanCreatedAt = useRef(null);
  const activeDriveName = useRef("");
  const selectedPathsRef = useRef(new Set());
  const scanWriteQueue = useRef(Promise.resolve());

  const [scanning, setScanning] = useState(false);
  const [driveName, setDriveName] = useState("");
  const [currentFolder, setCurrentFolder] = useState("");
  const [status, setStatus] = useState("Not started");
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [search, setSearch] = useState("");
  const [files, setFiles] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [selectedScanId, setSelectedScanId] = useState(null);
  const [scanCreatedAt, setScanCreatedAt] = useState(null);
  const [projectLocations, setProjectLocations] = useState([]);
  const [projectLocationsLoading, setProjectLocationsLoading] = useState(false);
  const [projectLocationId, setProjectLocationId] = useState("");
  const [importPreview, setImportPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [includePossibleDuplicates, setIncludePossibleDuplicates] =
    useState(false);
  const [importMessage, setImportMessage] = useState("");
  const previewRequestId = useRef(0);

  const [selectedPaths, setSelectedPaths] = useState(() => new Set());
  const [expandedPaths, setExpandedPaths] = useState(() => new Set([""]));

  const [stats, setStats] = useState({
    filesVisited: 0,
    mediaFiles: 0,
    directories: 0,
    totalBytes: 0,
    errors: 0,
  });

  const supported = typeof window.showDirectoryPicker === "function";

  const fileTree = useMemo(() => buildFileTree(files), [files]);

  const selectedStats = useMemo(() => {
    let count = 0;
    let totalBytes = 0;

    for (const file of files) {
      if (selectedPaths.has(file.relativePath)) {
        count += 1;
        totalBytes += file.size;
      }
    }

    return { count, totalBytes };
  }, [files, selectedPaths]);

  const allSelected = files.length > 0 && selectedStats.count === files.length;

  function enqueueScanWrite(task) {
    const queued = scanWriteQueue.current.catch(() => {}).then(task);
    scanWriteQueue.current = queued;
    return queued;
  }

  async function persistSelection(scanId, paths) {
    if (!scanId) return;

    await enqueueScanWrite(async () => {
      const storedScan = await getScan(scanId);
      if (!storedScan) return;

      await saveScan({
        ...storedScan,
        selectedPaths: [...paths],
        updatedAt: new Date().toISOString(),
      });
    });
  }

  function updateSelection(nextOrUpdater) {
    const current = selectedPathsRef.current;

    const next =
      typeof nextOrUpdater === "function"
        ? nextOrUpdater(current)
        : nextOrUpdater;

    selectedPathsRef.current = next;
    setSelectedPaths(next);
    previewRequestId.current += 1;
    setImportPreview(null);
    setImportMessage("");

    const scanId = activeScanId.current;

    if (scanId) {
      persistSelection(scanId, next).catch((err) => {
        setStorageError(`Could not save file selection: ${err.message}`);
      });
    }
  }

  function resetSelection() {
    const empty = new Set();
    selectedPathsRef.current = empty;
    setSelectedPaths(empty);
  }

  async function refreshHistory() {
    try {
      const scans = await getAllScans();

      const repairedScans = scans.map((scan) => {
        const firstFile = scan.files?.[0];
        const relativePath = firstFile?.relativePath;
        const fullPath = firstFile?.path;

        if (relativePath && fullPath) {
          const suffix = `/${relativePath}`;

          if (fullPath.endsWith(suffix)) {
            const inferredName = fullPath.slice(0, -suffix.length);

            if (inferredName && inferredName !== scan.driveName) {
              return { ...scan, driveName: inferredName };
            }
          }
        }

        return scan;
      });

      await Promise.all(
        repairedScans
          .filter((scan, index) => scan !== scans[index])
          .map((scan) => saveScan(scan)),
      );

      setHistory(repairedScans);
      setStorageError("");
    } catch (err) {
      setStorageError(`Could not read local scan history: ${err.message}`);
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    refreshHistory();
  }, []);

  useEffect(() => {
    let cancelledRequest = false;

    async function loadProjectLocations() {
      setProjectLocationsLoading(true);
      try {
        const { data } = await api.get("/projects", {
          params: { page: 1, limit: 100 },
        });
        if (cancelledRequest) return;
        const locations = (data.items || []).flatMap((project) =>
          (project.locations || []).map((location) => ({
            id: location.id,
            projectId: project.id,
            projectName: `${project.client_name} — ${project.event_name}`,
            deviceName: location.device_name,
            folderPath: location.folder_path,
            copyType: location.copy_type,
          })),
        );
        setProjectLocations(locations);
      } catch (err) {
        if (!cancelledRequest)
          setError(
            `Could not load project storage locations: ${errorMessage(err)}`,
          );
      } finally {
        if (!cancelledRequest) setProjectLocationsLoading(false);
      }
    }

    loadProjectLocations();
    return () => {
      cancelledRequest = true;
    };
  }, []);

  const selectedFilesForImport = useMemo(
    () => files.filter((file) => selectedPaths.has(file.relativePath)),
    [files, selectedPaths],
  );

  async function previewDatabaseImport() {
    if (
      !projectLocationId ||
      !selectedScanId ||
      selectedFilesForImport.length === 0
    )
      return;
    if (selectedFilesForImport.length > 5000) {
      setError("Select no more than 5,000 files for each database import.");
      return;
    }

    const requestId = ++previewRequestId.current;
    setPreviewLoading(true);
    setError("");
    setImportMessage("");
    setImportPreview(null);

    try {
      const { data } = await api.post("/media-imports/preview", {
        project_location_id: Number(projectLocationId),
        source_scan_id: selectedScanId,
        files: selectedFilesForImport.map((file) => ({
          relative_path: file.relativePath,
          name: file.name,
          extension: file.extension || "",
          category: file.category,
          size: file.size,
          last_modified: Number.isFinite(Number(file.lastModified))
            ? Number(file.lastModified)
            : null,
        })),
      });
      if (requestId === previewRequestId.current) setImportPreview(data);
    } catch (err) {
      if (requestId === previewRequestId.current)
        setError(`Database preview failed: ${errorMessage(err)}`);
    } finally {
      if (requestId === previewRequestId.current) setPreviewLoading(false);
    }
  }

  async function confirmDatabaseImport() {
    if (
      !importPreview ||
      !projectLocationId ||
      !selectedScanId ||
      importLoading
    )
      return;
    if (selectedFilesForImport.length > 5000) return;

    const confirmed = window.confirm(
      `Register ${selectedFilesForImport.length.toLocaleString()} selected media files in this project storage location?${includePossibleDuplicates ? " Possible duplicates will also be included." : " Possible duplicates will be skipped."}`,
    );
    if (!confirmed) return;

    setImportLoading(true);
    setError("");
    setImportMessage("");
    try {
      const { data } = await api.post("/media-imports", {
        project_location_id: Number(projectLocationId),
        source_scan_id: selectedScanId,
        include_possible_duplicates: includePossibleDuplicates,
        files: selectedFilesForImport.map((file) => ({
          relative_path: file.relativePath,
          name: file.name,
          extension: file.extension || "",
          category: file.category,
          size: file.size,
          last_modified: Number.isFinite(Number(file.lastModified))
            ? Number(file.lastModified)
            : null,
        })),
      });
      setImportMessage(
        `Import completed: ${data.import.new_files} new files registered; ${data.import.existing_files} already existed; ${data.import.possible_duplicates} possible duplicates identified.`,
      );
      setImportPreview(null);
    } catch (err) {
      setError(`Database import failed: ${errorMessage(err)}`);
    } finally {
      setImportLoading(false);
    }
  }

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

  async function persistInventory(scanStatus, currentStats, records) {
    const scanId = activeScanId.current;
    if (!scanId) return;

    await enqueueScanWrite(async () => {
      await saveScan({
        id: scanId,
        driveName: activeDriveName.current,
        createdAt: activeScanCreatedAt.current,
        updatedAt: new Date().toISOString(),
        status: scanStatus,
        stats: { ...currentStats },
        files: [...records],
        selectedPaths: [...selectedPathsRef.current],
      });
    });
  }

  async function startScan() {
    if (!supported || scanning) return;

    setError("");
    setStorageError("");
    setFiles([]);
    setSearch("");
    setDriveName("");
    setCurrentFolder("");
    setElapsedSeconds(0);
    setSelectedScanId(null);
    setScanCreatedAt(null);
    resetSelection();
    setExpandedPaths(new Set([""]));

    inventoryRef.current = [];
    activeScanId.current = null;
    activeDriveName.current = "";
    activeScanCreatedAt.current = null;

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
      root = await window.showDirectoryPicker({ mode: "read" });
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

    const scanId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const browserDriveName = (root.name || "").trim();

    const driveNameForScan =
      browserDriveName ||
      window
        .prompt(
          "The browser did not provide a drive name. Enter a name to identify this drive:",
          "",
        )
        ?.trim() ||
      `Unnamed drive (${new Date().toLocaleString()})`;

    activeScanId.current = scanId;
    activeScanCreatedAt.current = createdAt;
    activeDriveName.current = driveNameForScan;

    setSelectedScanId(scanId);
    setScanCreatedAt(createdAt);
    setDriveName(driveNameForScan);
    setScanning(true);
    setStatus("Scanning");
    scanStartedAt.current = Date.now();

    let lastSavedCount = 0;

    async function saveCheckpoint() {
      setStats({ ...totals });
      setFiles([...records]);

      try {
        await persistInventory("Scanning", totals, records);
        lastSavedCount = totals.filesVisited;
        setStorageError("");
      } catch (err) {
        setStorageError(
          `Local save failed: ${err.message}. Keep this page open until the scan finishes.`,
        );
      }
    }

    const directoryStack = [{ handle: root, relativePath: "" }];

    try {
      await persistInventory("Scanning", totals, records);

      while (directoryStack.length > 0 && !cancelled.current) {
        const current = directoryStack.pop();

        totals.directories += 1;
        setCurrentFolder(current.relativePath || driveNameForScan);

        try {
          for await (const [name, handle] of current.handle.entries()) {
            if (cancelled.current) break;

            const relativePath = current.relativePath
              ? `${current.relativePath}/${name}`
              : name;

            if (handle.kind === "directory") {
              directoryStack.push({ handle, relativePath });
              continue;
            }

            if (handle.kind !== "file") continue;

            totals.filesVisited += 1;

            const extension = getExtension(name);
            const category = EXTENSION_CATEGORY.get(extension);

            if (category) {
              try {
                const file = await handle.getFile();

                records.push({
                  name: file.name,
                  path: `${driveNameForScan}/${relativePath}`,
                  relativePath,
                  extension: extension.toUpperCase(),
                  category,
                  size: file.size,
                  lastModified: file.lastModified,
                });

                inventoryRef.current = records;

                totals.mediaFiles += 1;
                totals.totalBytes += file.size;
              } catch {
                totals.errors += 1;
              }
            }

            if (totals.filesVisited % PROGRESS_INTERVAL === 0) {
              setStats({ ...totals });
              setFiles([...records]);

              if (totals.filesVisited - lastSavedCount >= SAVE_INTERVAL) {
                await saveCheckpoint();
              }

              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          }
        } catch {
          totals.errors += 1;
        }

        setStats({ ...totals });
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      const finalStatus = cancelled.current ? "Stopped" : "Complete";

      setStatus(finalStatus);
      setCurrentFolder(cancelled.current ? "Scan stopped" : "Scan completed");

      setStats({ ...totals });
      setFiles([...records]);

      await persistInventory(finalStatus, totals, records);
      await refreshHistory();
    } catch (err) {
      setError(err.message || "The scan could not be completed.");
      setStatus("Failed");

      try {
        await persistInventory("Failed", totals, records);
        await refreshHistory();
      } catch (saveErr) {
        setStorageError(`Could not save the failed scan: ${saveErr.message}`);
      }
    } finally {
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

  function openSavedScan(scan) {
    if (scanning) return;

    activeScanId.current = scan.id;
    activeScanCreatedAt.current = scan.createdAt;
    activeDriveName.current = scan.driveName || "";

    const records = scan.files || [];
    const restoredPaths = new Set(
      Array.isArray(scan.selectedPaths) ? scan.selectedPaths : [],
    );

    setSelectedScanId(scan.id);
    setScanCreatedAt(scan.createdAt || null);
    setDriveName(scan.driveName || "");
    setFiles(records);
    inventoryRef.current = records;

    setStats(
      scan.stats || {
        filesVisited: 0,
        mediaFiles: records.length,
        directories: 0,
        totalBytes: records.reduce((total, file) => total + file.size, 0),
        errors: 0,
      },
    );

    setStatus(scan.status || "Complete");
    setSearch("");
    setError("");
    setStorageError("");
    setCurrentFolder("Saved inventory");
    setElapsedSeconds(0);

    selectedPathsRef.current = restoredPaths;
    setSelectedPaths(restoredPaths);
    setExpandedPaths(new Set([""]));
  }

  async function removeSavedScan(scan) {
    if (scanning) return;

    const confirmed = window.confirm(
      `Delete the saved scan of "${scan.driveName}" created on ${formatDate(scan.createdAt)}? This only deletes its local inventory record.`,
    );

    if (!confirmed) return;

    try {
      await deleteScan(scan.id);

      if (selectedScanId === scan.id) {
        activeScanId.current = null;
        activeDriveName.current = "";
        activeScanCreatedAt.current = null;

        setSelectedScanId(null);
        setScanCreatedAt(null);
        setFiles([]);
        inventoryRef.current = [];
        resetSelection();
        setDriveName("");
        setCurrentFolder("");
        setStatus("Not started");

        setStats({
          filesVisited: 0,
          mediaFiles: 0,
          directories: 0,
          totalBytes: 0,
          errors: 0,
        });
      }

      await refreshHistory();
    } catch (err) {
      setStorageError(`Could not delete scan: ${err.message}`);
    }
  }

  function toggleSelection(node) {
    const paths = getDescendantPaths(node);

    updateSelection((previous) => {
      const next = new Set(previous);
      const selection = getNodeSelection(node, previous);

      if (selection.checked) {
        paths.forEach((path) => next.delete(path));
      } else {
        paths.forEach((path) => next.add(path));
      }

      return next;
    });
  }

  function toggleAllSelection() {
    if (allSelected) {
      updateSelection(new Set());
    } else {
      updateSelection(new Set(files.map((file) => file.relativePath)));
    }
  }

  function deselectAll() {
    updateSelection(new Set());
  }

  function toggleExpanded(path) {
    setExpandedPaths((previous) => {
      const next = new Set(previous);

      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }

      return next;
    });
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

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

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

  const normalizedSearch = search.trim().toLowerCase();

  return (
    <>
      <PageHead
        title="Browser scanner"
        description="Scan drives, save inventories locally and review previous scan sessions."
      />

      {!supported && (
        <Message error>
          Please use an up-to-date version of Google Chrome or Microsoft Edge.
        </Message>
      )}

      {error && <Message error>{error}</Message>}
      {storageError && <Message error>{storageError}</Message>}

      <section className="panel stack mb-6">
        <div className="flex items-center gap-3">
          <HardDrive size={26} />
          <div>
            <h2>Drive scanning</h2>
            <p className="muted text-sm">
              Select the root directory of an external drive or folder. Every
              new scan creates its own history entry.
            </p>
          </div>
        </div>

        <div className="flex gap-3 flex-wrap">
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

          <button
            className="button secondary"
            type="button"
            onClick={exportCsv}
            disabled={!inventoryRef.current.length}
          >
            <Download size={17} />
            Export inventory
          </button>
        </div>

        {driveName && (
          <p className="text-sm">
            <strong>Selected drive:</strong> {driveName}
          </p>
        )}

        <p className="text-sm">
          Status: <strong>{status}</strong>
        </p>

        {scanCreatedAt && (
          <div className="text-sm muted flex items-center gap-2">
            <Clock size={15} />
            <span>
              Scan started: <strong>{formatDate(scanCreatedAt)}</strong>
            </span>
          </div>
        )}

        {scanning && (
          <p className="text-sm">
            <strong>Current folder:</strong> {currentFolder || "Starting…"}
          </p>
        )}

        <p className="muted text-sm">
          Elapsed time: <strong>{formatDuration(elapsedSeconds)}</strong>
        </p>

        <p className="muted text-sm">
          Scan metadata is saved locally in this browser. Media files are never
          uploaded.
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
          errors.
        </p>
      )}

      <section className="panel stack mt-6">
        <div className="flex justify-between items-center gap-3">
          <div>
            <h2>
              <History size={19} /> Scan history
            </h2>
            <p className="muted text-sm">
              Each row represents one scan session. Scanning the same drive
              again creates a separate session.
            </p>
          </div>

          <button
            className="button secondary"
            type="button"
            onClick={refreshHistory}
            disabled={loadingHistory}
            title="Refresh scan history"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        {loadingHistory ? (
          <p className="muted">Loading scan history…</p>
        ) : history.length === 0 ? (
          <div className="empty">
            No saved scans yet. Complete your first scan to create history.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Scan session</th>
                  <th>Status</th>
                  <th>Media files</th>
                  <th>Total size</th>
                  <th>Last saved</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {history.map((scan) => {
                  const isActive = activeScanId.current === scan.id;

                  const activeCellStyle = isActive
                    ? {
                        backgroundColor: "var(--brand-tint)",
                      }
                    : undefined;

                  return (
                    <tr key={scan.id} style={activeCellStyle}>
                      <td style={activeCellStyle}>
                        <div className="stack gap-1">
                          <strong>
                            {scan.driveName?.trim() ||
                              `Unnamed drive (${formatDate(scan.createdAt)})`}
                          </strong>

                          <span className="text-xs muted">
                            <Clock size={12} className="inline" /> Created:{" "}
                            {formatDate(scan.createdAt)}
                          </span>
                        </div>
                      </td>

                      <td style={activeCellStyle}>{scan.status}</td>

                      <td style={activeCellStyle}>
                        {(scan.stats?.mediaFiles || 0).toLocaleString()}
                      </td>

                      <td style={activeCellStyle}>
                        {formatBytes(scan.stats?.totalBytes || 0)}
                      </td>

                      <td style={activeCellStyle}>
                        {formatDate(scan.updatedAt)}
                      </td>

                      <td style={activeCellStyle}>
                        <div className="flex gap-2">
                          <button
                            className="button secondary"
                            type="button"
                            onClick={() => openSavedScan(scan)}
                            disabled={scanning || isActive}
                          >
                            Open
                          </button>

                          <button
                            className="icon-button"
                            type="button"
                            onClick={() => removeSavedScan(scan)}
                            disabled={scanning}
                            title="Delete saved scan"
                            aria-label={`Delete scan of ${scan.driveName}`}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel stack mt-6">
        <div className="flex justify-between items-center gap-3 flex-wrap">
          <div>
            <h2>
              <ScanSearch size={19} /> Media inventory
            </h2>
            <p className="muted text-sm">
              {stats.mediaFiles.toLocaleString()} media files in the selected
              inventory.
            </p>
          </div>

          <HardDrive size={24} />
        </div>

        <input
          type="search"
          placeholder="Search filename, folder, path, category or extension…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search discovered media files"
        />

        {files.length > 0 && (
          <>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <label className="flex items-center gap-2">
                <SelectionCheckbox
                  checked={allSelected}
                  indeterminate={selectedStats.count > 0 && !allSelected}
                  onChange={toggleAllSelection}
                  label="Select all media files"
                />
                <strong>Select all media files</strong>
              </label>

              <button
                className="button secondary"
                type="button"
                onClick={deselectAll}
                disabled={selectedStats.count === 0}
              >
                Deselect all
              </button>
            </div>

            <div className="stats">
              <div className="stat">
                <span>Selected files</span>
                <strong>{selectedStats.count.toLocaleString()}</strong>
              </div>

              <div className="stat">
                <span>Selected size</span>
                <strong>{formatBytes(selectedStats.totalBytes)}</strong>
              </div>

              <div className="stat">
                <span>Remaining files</span>
                <strong>
                  {(files.length - selectedStats.count).toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="muted text-sm">
                Expand folders to browse their contents. Folder selection
                includes all nested media files.
              </span>

              <span className="muted text-xs whitespace-nowrap">
                {files.length.toLocaleString()} total
              </span>
            </div>

            <div className="table-wrap">
              <div className="min-w-0">
                <FileTreeNode
                  node={{
                    ...fileTree,
                    name: driveName || "Selected drive",
                  }}
                  selectedPaths={selectedPaths}
                  onToggleSelection={toggleSelection}
                  search={normalizedSearch}
                  expandedPaths={expandedPaths}
                  onToggleExpanded={toggleExpanded}
                />
              </div>
            </div>
          </>
        )}

        {files.length === 0 && (
          <div className="empty">
            {scanning
              ? "Scanning for media files…"
              : "Select a drive or open a saved inventory."}
          </div>
        )}
      </section>

      <section className="panel stack mt-6">
        <div>
          <h2>Register selected media in project</h2>
          <p className="muted text-sm">
            Preview the selected metadata against the project database before
            registering it. Media files themselves are never uploaded.
          </p>
        </div>

        <label className="stack gap-1">
          <span className="text-sm font-medium">Project storage location</span>
          <select
            value={projectLocationId}
            onChange={(event) => {
              setProjectLocationId(event.target.value);
              setImportPreview(null);
              setImportMessage("");
            }}
            disabled={projectLocationsLoading || projectLocations.length === 0}
          >
            <option value="">
              {projectLocationsLoading
                ? "Loading storage locations…"
                : projectLocations.length
                  ? "Choose a project storage location"
                  : "No project storage locations available"}
            </option>
            {projectLocations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.projectName} · {location.deviceName} ·{" "}
                {location.copyType}
                {location.folderPath ? ` · ${location.folderPath}` : ""}
              </option>
            ))}
          </select>
        </label>

        <div className="flex gap-3 items-center flex-wrap">
          <span className="text-sm">
            Selected:{" "}
            <strong>{selectedFilesForImport.length.toLocaleString()}</strong>{" "}
            files
          </span>
          <button
            className="button"
            type="button"
            onClick={previewDatabaseImport}
            disabled={
              !projectLocationId ||
              !selectedScanId ||
              selectedFilesForImport.length === 0 ||
              selectedFilesForImport.length > 5000 ||
              previewLoading ||
              scanning
            }
          >
            {previewLoading ? "Checking database…" : "Preview database matches"}
          </button>
        </div>

        {selectedFilesForImport.length > 5000 && (
          <Message error>Select no more than 5,000 files per import.</Message>
        )}
        {importMessage && <Message>{importMessage}</Message>}

        {importPreview && (
          <div className="stack">
            <div className="stats">
              <div className="stat">
                <span>New files</span>
                <strong>
                  {importPreview.counts.new_files.toLocaleString()}
                </strong>
              </div>
              <div className="stat">
                <span>Already registered</span>
                <strong>
                  {importPreview.counts.existing_files.toLocaleString()}
                </strong>
              </div>
              <div className="stat">
                <span>Possible duplicates</span>
                <strong>
                  {importPreview.counts.possible_duplicates.toLocaleString()}
                </strong>
              </div>
            </div>
            <label className="flex gap-2 items-center text-sm">
              <input
                type="checkbox"
                checked={includePossibleDuplicates}
                onChange={(event) =>
                  setIncludePossibleDuplicates(event.target.checked)
                }
              />
              Include possible duplicates in this import
            </label>
            <p className="muted text-xs">
              Possible duplicates have the same filename and size but a
              different path. Review these before choosing to include them.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Filename</th>
                    <th>Relative path</th>
                    <th>Size</th>
                    <th>Database result</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.files.slice(0, 100).map((file) => (
                    <tr key={file.relative_path}>
                      <td>{file.name}</td>
                      <td>{file.relative_path}</td>
                      <td>{formatBytes(file.size)}</td>
                      <td>
                        {file.status === "new"
                          ? "New"
                          : file.status === "existing"
                            ? "Already registered"
                            : "Possible duplicate"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {importPreview.files.length > 100 && (
              <p className="muted text-xs">
                Showing first 100 of{" "}
                {importPreview.files.length.toLocaleString()} files.
              </p>
            )}
            <button
              className="button"
              type="button"
              onClick={confirmDatabaseImport}
              disabled={importLoading || previewLoading}
            >
              {importLoading
                ? "Registering…"
                : "Confirm and register selected files"}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
