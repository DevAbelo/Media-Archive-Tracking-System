import { Link, useNavigate } from "react-router-dom";
import { Plus, ArrowRight, Search } from "lucide-react";
import { PageHead, useLoad, LoadState, ProjectCard } from "../components/UI";
import { bytes } from "../services/api";
export default function Dashboard() {
  const navigate = useNavigate();
  const stats = useLoad("/dashboard"),
    recent = useLoad("/projects?limit=3");
  return (
    <>
      <PageHead
        eyebrow="YOUR ARCHIVE, AT A GLANCE"
        title="A place for every project."
        description="Find your footage and keep your physical archive organized."
        action={
          <Link className="button" to="/projects/new">
            <Plus size={17} />
            New project
          </Link>
        }
      />
      <form
        className="hero-search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(
            "/projects?q=" +
              encodeURIComponent(new FormData(e.currentTarget).get("q")),
          );
        }}
      >
        <Search size={23} />
        <input
          aria-label="Search archive"
          name="q"
          placeholder="Search a client, event, drive or folder…"
        />
        <button className="button" type="submit">
          Find project
          <ArrowRight size={17} />
        </button>
      </form>
      <LoadState state={stats} />
      {stats.data && (
        <>
          <div className="stats">
            {[
              ["Total projects", stats.data.total_projects],
              ["Storage devices", stats.data.total_devices],
              ["Added this month", stats.data.projects_this_month],
              [
                "Recorded free space",
                bytes(
                  Number(stats.data.total_capacity) -
                    Number(stats.data.total_used),
                ),
              ],
            ].map(([label, value]) => (
              <div className="stat" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div className="section-heading">
            <h2>Recently added projects</h2>
            <Link to="/projects">View all projects →</Link>
          </div>
          <LoadState state={recent} />
          <div className="project-grid">
            {recent.data?.items.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
          {recent.data?.total === 0 && (
            <div className="empty">
              <h2>Your archive starts here.</h2>
              <p>Register a drive, then add your first project.</p>
              <Link to="/devices" className="button secondary mt-4">
                View storage devices
              </Link>
            </div>
          )}
          <section className="panel mt-8">
            <div className="section-heading">
              <h2>Storage overview</h2>
              <Link to="/devices">Manage drives →</Link>
            </div>
            <p className="muted">
              {stats.data.total_hdds} HDDs · {stats.data.total_ssds} SSDs ·{" "}
              {bytes(stats.data.total_used)} used of{" "}
              {bytes(stats.data.total_capacity)}
            </p>
            <p className="muted text-xs mt-2">
              Capacity and usage are entered manually.
            </p>
            <div className="flex flex-wrap gap-3 mt-5">
              {stats.data.recent_devices.map((d) => (
                <Link
                  className="badge neutral"
                  key={d.id}
                  to={`/devices/${d.id}`}
                >
                  {d.name} · {d.type}
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
