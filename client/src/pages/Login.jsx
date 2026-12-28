import { useState } from "react";
import { ArrowRight, HardDrive, FolderSearch } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, errorMessage } from "../services/api";
import { Field, Message } from "../components/UI";
export default function Login() {
  const { login } = useAuth();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [forgot, setForgot] = useState(false),
    [notice, setNotice] = useState("");
  function switchView() {
    setForgot((v) => !v);
    setError("");
    setNotice("");
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      if (forgot) {
        const { data } = await api.post("/auth/forgot-password", {
          email: form.get("email"),
        });
        setNotice(data.message);
      } else await login(form.get("email"), form.get("password"));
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
          <h1>{forgot ? "Forgot password" : "Sign in to the archive"}</h1>
          <p className="muted mb-8">
            {forgot
              ? "Ask your administrator for a new password."
              : "Use your company account to access the workspace."}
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
            {!forgot && (
              <Field label="Password">
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </Field>
            )}
            {error && <Message error>{error}</Message>}
            {notice && <Message>{notice}</Message>}
            <button className="button" disabled={busy}>
              {forgot
                ? busy
                  ? "Sending…"
                  : "Send request"
                : busy
                  ? "Signing in…"
                  : "Sign in"}
              <ArrowRight size={17} />
            </button>
          </form>
          <button
            type="button"
            className="text-button mt-4"
            onClick={switchView}
          >
            {forgot ? "Back to sign in" : "Forgot password?"}
          </button>
          <p className="muted text-sm mt-6">
            Need an account? Ask your administrator.
          </p>
        </div>
      </section>
    </div>
  );
}
