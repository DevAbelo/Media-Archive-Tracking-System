import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { HardDrive, Plus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, bytes, errorMessage } from "../services/api";
import {
  PageHead,
  Field,
  Message,
  useLoad,
  LoadState,
  ProjectCard,
} from "../components/UI";
const blank = {
  name: "",
  type: "HDD",
  capacity: 1000,
  used_space: 0,
  status: "active",
  serial_number: "",
  notes: "",
};
export default function Devices() {
  const { user } = useAuth(),
    [version, setVersion] = useState(0),
    [form, setForm] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState("");
  const state = useLoad("/storage-devices", version);
  function edit(d) {
    setError("");
    setForm(
      d
        ? { ...d, capacity: d.capacity / 1e9, used_space: d.used_space / 1e9 }
        : { ...blank },
    );
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = {
        ...form,
        capacity: Math.round(Number(form.capacity) * 1e9),
        used_space: Math.round(Number(form.used_space) * 1e9),
      };
      await api[form.id ? "put" : "post"](
        "/storage-devices" + (form.id ? "/" + form.id : ""),
        data,
      );
      setForm(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(d) {
    if (
      !window.confirm(
        `Delete ${d.name}? Devices with project records cannot be deleted.`,
      )
    )
      return;
    try {
      await api.delete("/storage-devices/" + d.id);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <>
      <PageHead
        title="Storage devices"
        description="A clear inventory of the drives behind your archive."
        action={
          user.role === "admin" && (
            <button className="button" onClick={() => edit()}>
              <Plus size={17} />
              Register drive
            </button>
          )
        }
      />
      {error && <Message error>{error}</Message>}
      {form && (
        <form className="panel stack mb-6" onSubmit={save}>
          <h2>{form.id ? "Edit drive" : "Register drive"}</h2>
          <div className="form-grid">
            {[
              ["name", "Device label", "text"],
              ["capacity", "Capacity (GB, decimal)", "number"],
              ["used_space", "Used space (GB, decimal)", "number"],
              ["serial_number", "Serial number (optional)", "text"],
            ].map(([key, label, type]) => (
              <Field label={label} key={key}>
                <input
                  type={type}
                  min={type === "number" ? 0 : undefined}
                  step={type === "number" ? "0.001" : undefined}
                  required={key !== "serial_number"}
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </Field>
            ))}
            <Field label="Type">
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option>HDD</option>
                <option>SSD</option>
              </select>
            </Field>
            <Field label="Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {["active", "inactive", "maintenance"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Notes">
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </Field>
          <p className="muted text-sm">
            1 TB = 1,000 GB. Usage is entered manually.
          </p>
          <div className="flex gap-3">
            <button className="button" disabled={busy}>
              {busy ? "Saving…" : "Save drive"}
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={() => setForm(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      <input
        aria-label="Search drives"
        className="mb-6"
        placeholder="Search drive labels…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <LoadState state={state} />
      <div className="device-grid">
        {state.data
          ?.filter((d) => d.name.toLowerCase().includes(search.toLowerCase()))
          .map((d) => (
            <article className="panel" key={d.id}>
              <div className="flex justify-between">
                <HardDrive size={28} />
                <span className={"badge status-" + d.status}>{d.status}</span>
              </div>
              <h2 className="mt-4">
                <Link to={"/devices/" + d.id}>{d.name} ↗</Link>
              </h2>
              <p className="muted text-sm">
                {d.type} · {d.project_count} projects
              </p>
              <progress
                className="mt-5"
                value={d.used_space}
                max={d.capacity}
                aria-label={`${d.name} used capacity`}
              />
              <p className="text-sm mt-2">
                {bytes(d.used_space)} used / {bytes(d.capacity)}
              </p>
              <p className="muted text-sm">
                {bytes(d.available_space)} available
              </p>
              {user.role === "admin" && (
                <div className="flex gap-4 mt-5">
                  <button className="text-button" onClick={() => edit(d)}>
                    Edit
                  </button>
                  <button
                    className="text-button danger"
                    onClick={() => remove(d)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </article>
          ))}
      </div>
      {state.data?.length === 0 && (
        <div className="empty">No drives registered yet.</div>
      )}
    </>
  );
}
export function DeviceDetail() {
  const { id } = useParams();
  const state = useLoad("/storage-devices/" + id),
    [page, setPage] = useState(1),
    projects = useLoad(`/projects?storage_device_id=${id}&page=${page}`);
  const d = state.data;
  return (
    <>
      <Link className="back-link" to="/devices">
        ← Storage devices
      </Link>
      <LoadState state={state} />
      {d && (
        <>
          <PageHead title={d.name} description={`${d.type} · ${d.status}`} />
          <div className="stats">
            {[
              ["Capacity", bytes(d.capacity)],
              ["Used", bytes(d.used_space)],
              ["Available", bytes(d.available_space)],
            ].map(([label, value]) => (
              <div className="stat" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className="muted mb-6">
            {d.notes || "No notes."}{" "}
            {d.serial_number && `Serial: ${d.serial_number}`}
          </p>
          <h2 className="mb-5">Projects on this drive</h2>
          <LoadState state={projects} />
          <div className="project-grid">
            {projects.data?.items.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
          {projects.data?.total === 0 && (
            <p>No projects recorded on this drive.</p>
          )}
          {projects.data && (
            <div className="pagination">
              <button
                className="button secondary"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span>Page {page}</span>
              <button
                className="button secondary"
                disabled={page * projects.data.limit >= projects.data.total}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
