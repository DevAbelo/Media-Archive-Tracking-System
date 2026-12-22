import { useParams, Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api, errorMessage } from "../services/api";
import { DateText } from "../components/DateInput";
import {
  PageHead,
  useLoad,
  LoadState,
  Thumbnail,
  Location,
  Message,
} from "../components/UI";
export default function ProjectDetail() {
  const { id } = useParams(),
    navigate = useNavigate(),
    { user } = useAuth();
  const [version, setVersion] = useState(0),
    [error, setError] = useState("");
  const state = useLoad("/projects/" + id, version),
    p = state.data;
  async function remove() {
    if (
      !window.confirm(
        "Delete this project record? Physical media files will remain on the drives.",
      )
    )
      return;
    try {
      await api.delete("/projects/" + id);
      navigate("/projects");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function removeThumbnail() {
    if (!window.confirm("Remove this reference image?")) return;
    try {
      await api.delete(`/projects/${id}/thumbnail`);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <>
      <Link to="/projects" className="back-link">
        ← All projects
      </Link>
      <LoadState state={state} />
      {p && (
        <>
          <PageHead
            eyebrow={p.event_type}
            title={p.event_name}
            description={p.client_name || "No client specified"}
            action={
              (user.role === "admin" || user.id === p.created_by) && (
                <Link className="button" to={`/projects/${id}/edit`}>
                  Edit project
                </Link>
              )
            }
          />
          {error && <Message error>{error}</Message>}
          <div className="detail-grid">
            <div>
              <Thumbnail project={p} large />
              {p.has_thumbnail &&
                (user.role === "admin" || user.id === p.created_by) && (
                  <button
                    className="text-button mt-3"
                    onClick={removeThumbnail}
                  >
                    Remove reference image
                  </button>
                )}
              <section className="panel mt-5">
                <h2>Project details</h2>
                <dl>
                  <dt>Event date</dt>
                  <dd>
                    <DateText value={p.event_date} />
                  </dd>
                  <dt>Created by</dt>
                  <dd>{p.creator_name}</dd>
                  <dt>Registered</dt>
                  <dd>
                    <DateText value={p.created_at} />
                  </dd>
                  <dt>Last updated</dt>
                  <dd>
                    <DateText value={p.updated_at} />
                  </dd>
                </dl>
                <div className="flex gap-2 flex-wrap">
                  {p.tags.map((t) => (
                    <span className="badge neutral" key={t.id}>
                      {t.name}
                    </span>
                  ))}
                </div>
              </section>
            </div>
            <div>
              <section className="panel storage-panel">
                <p className="eyebrow">FIND YOUR MEDIA</p>
                <h2 className="mb-5">Storage locations</h2>
                {p.locations.map((l) => (
                  <Location key={l.id} location={l} />
                ))}
                {p.locations.length < 2 && (
                  <p className="muted mt-4">No backup location recorded.</p>
                )}
                <p className="muted text-sm mt-6">
                  Connect the labeled drive and open the folder above. A
                  recorded backup is not automatically verified.
                </p>
              </section>
              <section className="panel mt-5">
                <h2>Description</h2>
                <p className="whitespace-pre-wrap mt-3">
                  {p.description || "No description added."}
                </p>
                <h2 className="mt-6">Notes</h2>
                <p className="whitespace-pre-wrap mt-3">
                  {p.notes || "No notes added."}
                </p>
              </section>
              {user.role === "admin" && (
                <button className="button danger mt-5" onClick={remove}>
                  Delete project record
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
