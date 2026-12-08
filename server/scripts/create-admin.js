import { pool } from "../src/config/db.js";
import bcrypt from "bcrypt";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { userSchema } from "../src/utils/validation.js";
let muted = false;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!muted) process.stdout.write(chunk, encoding);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
try {
  const name = await rl.question("Admin name: ");
  const email = await rl.question("Admin email: ");
  process.stdout.write("Password (12+ characters, hidden): ");
  muted = true;
  const password = await rl.question("");
  muted = false;
  process.stdout.write("\n");
  const u = userSchema.parse({ name, email, password, role: "admin" });
  const hash = await bcrypt.hash(u.password, 12);
  await pool.execute(
    "INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,?)",
    [u.name, u.email, hash, "admin"],
  );
  console.log("Administrator created. You can sign in.");
} catch (e) {
  console.error(
    e.code === "ER_DUP_ENTRY" ? "That email already exists." : e.message,
  );
  process.exitCode = 1;
} finally {
  muted = false;
  rl.close();
  await pool.end();
}
