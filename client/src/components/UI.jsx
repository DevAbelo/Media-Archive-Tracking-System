import { useEffect, useState, useId, cloneElement } from "react";
import { Link } from "react-router-dom";
import { Image, ArrowUpRight, HardDrive, Copy, Check } from "lucide-react";
import { api, errorMessage } from "../services/api";
import { DateText } from "./DateInput";
export function useLoad(url, version = 0) {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ data: null, loading: true, error: "" });
    api
      .get(url, { signal: controller.signal })
      .then((r) => setState({ data: r.data, loading: false, error: "" }))
      .catch((e) => {
        if (e.code !== "ERR_CANCELED")
          setState({ data: null, loading: false, error: errorMessage(e) });
      });
    return () => controller.abort();
  }, [url, version]);
  return state;
}
export function Message({ error, children }) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={error ? "message error" : "message"}
    >
      {children}
    </div>
  );
}
export function LoadState({ state }) {
  return state.loading ? (
    <p className="muted loading" role="status">
      Loading archive…
    </p>
  ) : state.error ? (
    <Message error>{state.error}</Message>
  ) : null;
}
export function PageHead({
  eyebrow = "WORKSPACE",
  title,
  description,
  action,
}) {
  return (
    <header className="page-head">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
export function Thumbnail({ project, large = false }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let active = true,
      objectUrl;
    setUrl("");
    if (project.has_thumbnail)
      api
        .get(`/projects/${project.id}/thumbnail`, { responseType: "blob" })
        .then((r) => {
          objectUrl = URL.createObjectURL(r.data);
          if (active) setUrl(objectUrl);
          else URL.revokeObjectURL(objectUrl);
        })
        .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [project.id, project.has_thumbnail, project.updated_at]);
  return (
    <div className={"thumbnail " + (large ? "large" : "")}>
      {url ? (
        <img src={url} alt={`${project.event_name} reference`} loading="lazy" />
      ) : (
        <>
          <Image size={large ? 48 : 28} />
          <span>No reference image</span>
        </>
      )}
    </div>
  );
}
export function Location({ location }) {
  const [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.folder_path);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Select and copy the path below.");
    }
  }
  return (
    <div className="location">
      <div className="flex items-center justify-between gap-2">
        <Link to={`/devices/${location.storage_device_id}`} className="drive">
          <HardDrive size={17} />
          {location.device_name}
        </Link>
        <span
          className={
            "badge " + (location.copy_type === "backup" ? "neutral" : "")
          }
        >
          {location.copy_type}
        </span>
      </div>
      <div className="path-row">
        <code>{location.folder_path}</code>
        <button
          type="button"
          className="icon-button"
          onClick={copy}
          aria-label="Copy folder path"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
      {location.device_status !== "active" && (
        <span className="muted text-xs">Drive: {location.device_status}</span>
      )}
      {error && <span className="text-xs">{error}</span>}
    </div>
  );
}
export function ProjectCard({ project }) {
  return (
    <article className="project-card">
      <Link to={`/projects/${project.id}`}>
        <Thumbnail project={project} />
      </Link>
      <div className="card-body">
        <div className="flex justify-between items-center">
          <span className="badge neutral">{project.event_type}</span>
          <span className="muted text-xs">
            <DateText value={project.event_date} />
          </span>
        </div>
        <Link className="project-title" to={`/projects/${project.id}`}>
          {project.event_name}
          <ArrowUpRight size={18} />
        </Link>
        <p className="muted text-sm mb-4">
          {project.client_name || "No client specified"}
        </p>
        {project.locations.map((l) => (
          <Location key={l.id} location={l} />
        ))}
        {project.locations.length < 2 && (
          <p className="muted text-xs mt-2">No backup location recorded</p>
        )}
      </div>
    </article>
  );
}
export function Field({ label, children, hint }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {cloneElement(children, {
        id,
        "aria-describedby": hint ? id + "-hint" : undefined,
      })}
      {hint && (
        <small id={id + "-hint"} className="muted">
          {hint}
        </small>
      )}
    </div>
  );
}
