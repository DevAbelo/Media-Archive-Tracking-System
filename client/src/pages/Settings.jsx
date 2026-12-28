import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api, errorMessage } from "../services/api";
import { PageHead, Field, Message, useLoad, LoadState } from "../components/UI";
import { usePreferences } from "../context/PreferencesContext";
import { formatDate, todayIso } from "../lib/calendar";
import PasswordField from "../components/PasswordField";

export function Preferences() {
  const { calendar, setCalendar, saved } = usePreferences();
  const today = todayIso();
  const options = [
    ["gregorian", "Gregorian calendar", formatDate(today, "gregorian")],
    ["ethiopian", "Ethiopian calendar", formatDate(today, "ethiopian")],
  ];
  return (
    <>
      <PageHead
        eyebrow="SETTINGS"
        title="Preferences"
        description="Choose how dates are shown and picked in your workspace."
      />
      <section className="panel preferences-panel">
        <h2>Calendar</h2>
        <p className="muted text-sm mt-2 mb-5">
          Project dates are always stored in the same way. Changing this only
          changes how dates are displayed and selected.
        </p>
        <div className="segmented" role="radiogroup" aria-label="Calendar">
          {options.map(([value, label, example]) => (
            <label
              key={value}
              className={calendar === value ? "is-selected" : undefined}
            >
              <input
                type="radio"
                name="calendar"
                value={value}
                checked={calendar === value}
                onChange={() => setCalendar(value)}
              />
              <span>
                <strong>{label}</strong>
                <small>Today: {example}</small>
              </span>
            </label>
          ))}
        </div>
        <p className="muted text-xs mt-4" role="status">
          {saved
            ? "Saved for your account in this browser. Time zone: Addis Ababa."
            : "This browser blocked saving, so the choice applies only until the page is reloaded."}
        </p>
      </section>
    </>
  );
}
export function Labels() {
  return (
    <>
      <PageHead
        title="Tags & event types"
        description="A shared vocabulary makes projects easier to find."
      />
      <div className="detail-grid">
        <LabelList endpoint="tags" title="Tags" />
        <LabelList endpoint="event-types" title="Event types" />
      </div>
    </>
  );
}
function LabelList({ endpoint, title }) {
  const { user } = useAuth(),
    [version, setVersion] = useState(0),
    [name, setName] = useState(""),
    [editId, setEditId] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const state = useLoad("/" + endpoint, version);
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api[editId ? "put" : "post"](
        "/" + endpoint + (editId ? "/" + editId : ""),
        { name },
      );
      setName("");
      setEditId(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(t) {
    if (!window.confirm(`Delete ${t.name}? Labels in use cannot be deleted.`))
      return;
    try {
      await api.delete("/" + endpoint + "/" + t.id);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <section className="panel">
      <h2 className="mb-5">{title}</h2>
      {error && <Message error>{error}</Message>}
      {user.role === "admin" && (
        <form onSubmit={save} className="flex gap-2 mb-5">
          <input
            aria-label={title + " name"}
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={"New " + title.toLowerCase()}
          />
          <button className="button" disabled={busy}>
            {editId ? "Save" : "Add"}
          </button>
          {editId && (
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                setEditId(null);
                setName("");
              }}
            >
              Cancel
            </button>
          )}
        </form>
      )}
      <LoadState state={state} />
      {state.data?.map((t) => (
        <div className="list-row" key={t.id}>
          <span>{t.name}</span>
          {user.role === "admin" && (
            <div className="flex gap-3">
              <button
                className="text-button"
                onClick={() => {
                  setEditId(t.id);
                  setName(t.name);
                }}
              >
                Edit
              </button>
              <button className="text-button danger" onClick={() => remove(t)}>
                Delete
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
export function Users() {
  const [version, setVersion] = useState(0),
    [form, setForm] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const state = useLoad("/users", version);
  const requests = state.data?.filter((u) => u.reset_requested_at) || [];
  const edit = (u) => setForm({ ...u, is_active: !!u.is_active, password: "" });
  async function dismiss(u) {
    if (!window.confirm(`Dismiss the password request from ${u.name}?`)) return;
    setError("");
    try {
      await api.delete(`/users/${u.id}/reset-request`);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        name: form.name,
        email: form.email,
        role: form.role,
        is_active: form.is_active,
        ...(form.password ? { password: form.password } : {}),
      };

      await api[form.id ? "patch" : "post"](
        "/users" + (form.id ? "/" + form.id : ""),
        payload,
      );
      setForm(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        title="Your team"
        description="Give each employee their own account and appropriate access."
        action={
          <button
            className="button"
            onClick={() =>
              setForm({
                name: "",
                email: "",
                role: "editor",
                is_active: true,
                password: "",
              })
            }
          >
            Add user
          </button>
        }
      />
      {error && <Message error>{error}</Message>}
      {requests.length > 0 && (
        <section className="panel mb-6">
          <h2>Password requests</h2>
          <p className="muted text-sm mb-3">
            Confirm with the person before assigning a password. Anyone who
            knows their email can send a request.
          </p>
          {requests.map((u) => (
            <div className="list-row" key={u.id}>
              <span>
                {u.name} ({u.email})
              </span>
              <div className="flex gap-3">
                <button className="text-button" onClick={() => edit(u)}>
                  Assign password
                </button>
                <button
                  className="text-button danger"
                  onClick={() => dismiss(u)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {form && (
        <form className="panel stack mb-6" onSubmit={save}>
          <h2>{form.id ? "Edit user" : "Create user"}</h2>
          <div className="form-grid">
            {[
              ["name", "Name", "text"],
              ["email", "Email", "email"],
            ].map(([key, label, type]) => (
              <Field label={label} key={key}>
                <input
                  type={type}
                  required
                  autoComplete="off"
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </Field>
            ))}
            <PasswordField
              key={form.id || "new"}
              label={
                form.id
                  ? "New password (leave blank to keep)"
                  : "Password (12+ characters)"
              }
              required={!form.id}
              value={form.password}
              onChange={(password) => setForm((f) => ({ ...f, password }))}
            />
            <Field label="Role">
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                {["editor", "cinematographer", "admin"].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </Field>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) =>
                setForm({ ...form, is_active: e.target.checked })
              }
            />
            Account is active
          </label>
          <p className="muted text-sm">
            Deactivate users to preserve their project history. Password resets
            revoke existing sessions.
          </p>
          <div className="flex gap-3">
            <button className="button" disabled={busy}>
              {busy ? "Saving…" : "Save user"}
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
      <LoadState state={state} />
      <div className="panel table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {state.data?.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role}</td>
                <td>
                  <span className="badge neutral">
                    {u.is_active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td>
                  <button className="text-button" onClick={() => edit(u)}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
