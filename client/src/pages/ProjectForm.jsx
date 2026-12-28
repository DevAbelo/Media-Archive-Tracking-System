import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { api, errorMessage } from "../services/api";
import { ImagePlus } from "lucide-react";
import {
  PageHead,
  Field,
  Message,
  useLoad,
  LoadState,
  Thumbnail,
} from "../components/UI";
import { DateInput } from "../components/DateInput";
import { prepareImage, fileSize } from "../lib/image";
const empty = {
  client_name: "",
  event_name: "",
  event_type_id: "",
  event_date: "",
  description: "",
  notes: "",
  tag_ids: [],
  locations: [{ storage_device_id: "", folder_path: "", copy_type: "primary" }],
};
export default function ProjectForm() {
  const { id } = useParams(),
    navigate = useNavigate();
  const types = useLoad("/event-types"),
    devices = useLoad("/storage-devices"),
    tags = useLoad("/tags");
  const [form, setForm] = useState(empty),
    [loading, setLoading] = useState(!!id),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [file, setFile] = useState(null),
    [preview, setPreview] = useState(""),
    [imageNote, setImageNote] = useState(""),
    [imageBusy, setImageBusy] = useState(false),
    [dragging, setDragging] = useState(false),
    [savedId, setSavedId] = useState(null);
  useEffect(() => {
    if (id) {
      let active = true;
      api
        .get("/projects/" + id)
        .then(({ data: p }) => {
          if (active)
            setForm({
              client_name: p.client_name || "",
              event_name: p.event_name || "",
              event_type_id: p.event_type_id,
              event_date: p.event_date || "",
              description: p.description || "",
              notes: p.notes || "",
              tag_ids: (p.tags || []).map((t) => t.id),
              locations: (p.locations || []).map((location) => ({
                storage_device_id: location.storage_device_id,
                folder_path: location.folder_path,
                copy_type: location.copy_type,
              })),
            });
        })
        .catch((e) => setError(errorMessage(e)))
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }
  }, [id]);
  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  function location(index, key, value) {
    setForm((f) => ({
      ...f,
      locations: f.locations.map((l, i) =>
        i === index ? { ...l, [key]: value } : l,
      ),
    }));
  }
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  async function chooseImage(original, input) {
    setFile(null);
    setPreview("");
    setImageNote("");
    if (!original) return;
    setImageBusy(true);
    try {
      const ready = await prepareImage(original);
      setFile(ready);
      setPreview(URL.createObjectURL(ready));
      setImageNote(
        `Ready to upload: ${fileSize(original.size)} photo reduced to ${fileSize(ready.size)}.`,
      );
    } catch (err) {
      if (input) input.value = "";
      setImageNote(err.message);
    } finally {
      setImageBusy(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      let resultId = id || savedId;
      if (resultId) await api.patch("/projects/" + resultId, form);
      else {
        const { data } = await api.post("/projects", form);
        resultId = data.id;
        setSavedId(resultId);
      }
      if (file) {
        const body = new FormData();
        body.append("thumbnail", file);
        try {
          await api.post(`/projects/${resultId}/thumbnail`, body);
        } catch (e) {
          setError(
            "Project saved, but thumbnail upload failed: " +
              errorMessage(e) +
              ". Choose another image and save again, or open the saved project.",
          );
          return;
        }
      }
      navigate("/projects/" + resultId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        title={id ? "Edit project" : "Register a project"}
        description="Record where the media lives. Add a backup location when a copy exists."
      />
      {loading ? (
        <p>Loading project…</p>
      ) : (
        <form className="stack" onSubmit={submit}>
          <section className="panel">
            <h2 className="mb-5">Project information</h2>
            <div className="form-grid">
              {[
                ["event_name", "Project name", true],
                ["client_name", "Client name", false],
              ].map(([key, label, required]) => (
                <Field key={key} label={label}>
                  <input
                    required={required}
                    maxLength={key === "event_name" ? 200 : 150}
                    value={form[key]}
                    onChange={(e) => update(key, e.target.value)}
                  />
                </Field>
              ))}
              <Field label="Event type">
                <select
                  required
                  value={form.event_type_id}
                  onChange={(e) => update("event_type_id", e.target.value)}
                >
                  <option value="">Choose type</option>
                  {types.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Event date (optional)">
                <DateInput
                  value={form.event_date}
                  onChange={(value) => update("event_date", value)}
                />
              </Field>
            </div>
            <LoadState state={types} />
          </section>
          <section className="panel stack">
            <h2>Reference image</h2>
            <p className="muted text-sm">
              Optional. A photo that helps staff recognise the project (for
              example a frame from the video). Any size: it is shrunk before
              upload.
            </p>
            <div className="image-picker">
              {preview ? (
                <div className="current-image">
                  <img
                    className="image-preview"
                    src={preview}
                    alt="New reference image"
                  />
                  <span className="muted text-sm">
                    New image — saved when you press “Save project”
                  </span>
                </div>
              ) : (
                form.has_thumbnail && (
                  <div className="current-image">
                    <Thumbnail project={form} />
                    <span className="muted text-sm">Current image</span>
                  </div>
                )
              )}
              <label
                className={"image-drop" + (dragging ? " dragging" : "")}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const dropped = e.dataTransfer.files[0];
                  if (dropped) chooseImage(dropped);
                }}
              >
                <input
                  className="visually-hidden"
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    e.target.files[0] &&
                    chooseImage(e.target.files[0], e.target)
                  }
                />
                <ImagePlus size={30} aria-hidden="true" />
                <strong>
                  {preview || form.has_thumbnail
                    ? "Choose a different photo"
                    : "Choose a photo"}
                </strong>
                <span className="muted text-sm">
                  or drag it here · JPG, PNG or WebP
                </span>
              </label>
            </div>
            {imageBusy && <p className="muted loading">Preparing image…</p>}
            {imageNote && (
              <p
                className={file ? "muted text-sm" : "text-sm field-error"}
                role="status"
              >
                {imageNote}
              </p>
            )}
          </section>
          <section className="panel">
            <h2>Physical locations</h2>
            <p className="muted text-sm mb-5">
              Paths are relative to the drive: Wedding/2026/Abel_Hana
            </p>
            <LoadState state={devices} />
            {devices.data?.length === 0 && (
              <Message>Ask an administrator to register a drive first.</Message>
            )}
            {form.locations.map((l, i) => (
              <div className="location-form" key={l.copy_type}>
                <span className="badge">{l.copy_type} copy</span>
                <div className="form-grid mt-3">
                  <Field label="Storage device">
                    <select
                      required
                      value={l.storage_device_id}
                      onChange={(e) =>
                        location(i, "storage_device_id", e.target.value)
                      }
                    >
                      <option value="">Choose drive</option>
                      {devices.data?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.type}, {d.status})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Folder path">
                    <input
                      required
                      maxLength={500}
                      value={l.folder_path}
                      placeholder="Wedding/2026/Abel_Hana"
                      onChange={(e) =>
                        location(i, "folder_path", e.target.value)
                      }
                    />
                  </Field>
                </div>
                {i > 0 && (
                  <button
                    type="button"
                    className="text-button danger"
                    onClick={() =>
                      update("locations", form.locations.slice(0, 1))
                    }
                  >
                    Remove backup location
                  </button>
                )}
              </div>
            ))}
            {form.locations.length === 1 && (
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  update("locations", [
                    ...form.locations,
                    {
                      storage_device_id: "",
                      folder_path: "",
                      copy_type: "backup",
                    },
                  ])
                }
              >
                + Add backup location
              </button>
            )}
          </section>
          <section className="panel stack">
            <h2>Details</h2>
            <div>
              <p className="field-label">Tags</p>
              <LoadState state={tags} />
              <div className="flex flex-wrap gap-3">
                {tags.data?.map((t) => (
                  <label className="check" key={t.id}>
                    <input
                      type="checkbox"
                      checked={form.tag_ids.includes(t.id)}
                      onChange={(e) =>
                        update(
                          "tag_ids",
                          e.target.checked
                            ? [...form.tag_ids, t.id]
                            : form.tag_ids.filter((id) => id !== t.id),
                        )
                      }
                    />
                    {t.name}
                  </label>
                ))}
              </div>
            </div>
            <Field label="Description">
              <textarea
                maxLength={2000}
                value={form.description}
                onChange={(e) => update("description", e.target.value)}
              />
            </Field>
            <Field label="Notes">
              <textarea
                maxLength={5000}
                value={form.notes}
                onChange={(e) => update("notes", e.target.value)}
              />
            </Field>
          </section>
          {error && <Message error>{error}</Message>}
          <div className="flex gap-3 flex-wrap">
            <button
              className="button"
              disabled={busy || imageBusy || !devices.data?.length}
            >
              {busy ? "Saving…" : "Save project"}
            </button>
            <Link
              className="button secondary"
              to={id ? "/projects/" + id : "/projects"}
            >
              Cancel
            </Link>
            {savedId && (
              <Link className="button secondary" to={"/projects/" + savedId}>
                Open saved project
              </Link>
            )}
          </div>
        </form>
      )}
    </>
  );
}
