import { useSearchParams, Link } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { PageHead, useLoad, LoadState, ProjectCard } from "../components/UI";
export default function Projects() {
  const [params, setParams] = useSearchParams();
  const list = useLoad("/projects?" + params.toString()),
    types = useLoad("/event-types"),
    devices = useLoad("/storage-devices"),
    tags = useLoad("/tags");
  function search(e) {
    e.preventDefault();
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) if (v) p.set(k, v);
    setParams(p);
  }
  function page(delta) {
    const p = new URLSearchParams(params);
    p.set("page", String(Number(params.get("page") || 1) + delta));
    setParams(p);
  }
  return (
    <>
      <PageHead
        title="Projects"
        description="Find the right project, then go straight to its drive."
        action={
          <Link className="button" to="/projects/new">
            <Plus size={17} />
            New project
          </Link>
        }
      />
      <form
        key={params.toString()}
        onSubmit={search}
        className="panel search-panel"
      >
        <div className="search-input">
          <Search size={20} />
          <input
            name="q"
            aria-label="Search projects"
            defaultValue={params.get("q") || ""}
            placeholder="Client, project, date, tag, drive or folder"
          />
        </div>
        <div className="filters">
          {[
            ["event_type_id", "All event types", types],
            ["storage_device_id", "All drives", devices],
            ["tag_id", "All tags", tags],
          ].map(([name, label, s]) => (
            <select
              name={name}
              key={name}
              aria-label={label}
              defaultValue={params.get(name) || ""}
            >
              <option value="">{label}</option>
              {s.data?.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          ))}
          <select
            name="type"
            aria-label="Drive type"
            defaultValue={params.get("type") || ""}
          >
            <option value="">HDD / SSD</option>
            <option>HDD</option>
            <option>SSD</option>
          </select>
          <select
            name="status"
            aria-label="Drive status"
            defaultValue={params.get("status") || ""}
          >
            <option value="">All drive statuses</option>
            {["active", "inactive", "maintenance"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="date-filter">
            From
            <input
              name="from"
              type="date"
              defaultValue={params.get("from") || ""}
            />
          </label>
          <label className="date-filter">
            To
            <input
              name="to"
              type="date"
              defaultValue={params.get("to") || ""}
            />
          </label>
          <button className="button">Search</button>
          <button
            type="button"
            className="button secondary"
            onClick={() => setParams({})}
          >
            Clear
          </button>
        </div>
      </form>
      <LoadState state={list} />
      {list.data && (
        <>
          <p className="muted text-sm mb-5">
            {list.data.total} project{list.data.total !== 1 ? "s" : ""} found
          </p>
          <div className="project-grid">
            {list.data.items.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
          {!list.data.items.length && (
            <div className="empty">
              <h2>No projects found</h2>
              <p>Try another search or add a new project.</p>
            </div>
          )}
          <div className="pagination">
            <button
              className="button secondary"
              disabled={list.data.page <= 1}
              onClick={() => page(-1)}
            >
              Previous
            </button>
            <span>
              Page {list.data.page} of{" "}
              {Math.max(1, Math.ceil(list.data.total / list.data.limit))}
            </span>
            <button
              className="button secondary"
              disabled={list.data.page * list.data.limit >= list.data.total}
              onClick={() => page(1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}
