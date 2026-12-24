import { useState } from "react";
import { Field } from "./UI";
import { generatePassword } from "../lib/password";

export default function PasswordField({ label, value, onChange, required }) {
  const [visible, setVisible] = useState(false),
    [status, setStatus] = useState("");
  function generate() {
    onChange(generatePassword());
    setVisible(true);
    setStatus("Copy it now. It can't be viewed again after saving.");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Password copied.");
    } catch {
      // Browsers block the clipboard on plain-HTTP network addresses.
      setVisible(true);
      setStatus("Couldn't copy. Select the password and copy it yourself.");
    }
  }
  return (
    <div>
      <Field label={label}>
        <input
          type={visible ? "text" : "password"}
          required={required}
          minLength={12}
          autoComplete="new-password"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setStatus("");
          }}
        />
      </Field>
      <div className="flex flex-wrap gap-4 mt-3">
        <button type="button" className="text-button" onClick={generate}>
          Generate strong password
        </button>
        {value && (
          <>
            <button
              type="button"
              className="text-button"
              onClick={() => setVisible((v) => !v)}
            >
              {visible ? "Hide" : "Show"}
            </button>
            <button type="button" className="text-button" onClick={copy}>
              Copy
            </button>
          </>
        )}
      </div>
      <p className="muted text-xs mt-2" role="status">
        {status}
      </p>
    </div>
  );
}
