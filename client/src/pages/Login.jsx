import { useState } from "react";
import { ArrowRight, HardDrive, FolderSearch } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../services/api";
import { Field, Message } from "../components/UI";
export default function Login() {
  const { login } = useAuth();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      await login(form.get("email"), form.get("password"));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <section className="login-story">
        <img
          className="login-logo"
          src="/brand/buze-films-logo-dark-bg.png"
          alt="BUZE FILMS"
          width="560"
          height="438"
        />
        <p className="eyebrow">BUZE FILMS · MEDIA ARCHIVE</p>
        <h1>
          Great work.
          <br />
          Always within reach.
        </h1>
        <p>
          Find the project. Locate the drive.
          <br />
          Get back to creating.
        </p>
        <div className="login-visual">
          <FolderSearch size={70} />
          <div className="visual-line" />
          <HardDrive size={70} />
        </div>
        <small>Physical media. Organized digitally.</small>
      </section>
      <section className="login-form">
        <div>
          <p className="eyebrow">WELCOME BACK</p>
          <h1>Sign in to the archive</h1>
          <p className="muted mb-8">
            Use your company account to access the workspace.
          </p>
          <form onSubmit={submit} className="stack">
            <Field label="Email address">
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
                placeholder="you@company.com"
              />
            </Field>
            <Field label="Password">
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
            {error && <Message error>{error}</Message>}
            <button className="button" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="muted text-sm mt-6">
            Need an account? Ask your administrator.
          </p>
        </div>
      </section>
    </div>
  );
}
