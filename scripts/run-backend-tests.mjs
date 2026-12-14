// Runs the Python test-suite with the project's virtual environment (works on Windows, macOS, Linux).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const venvPython = path.join(root, "backend", ".venv", win ? "Scripts" : "bin", win ? "python.exe" : "python");
const python = process.env.SQX_PYTHON || (fs.existsSync(venvPython) ? venvPython : win ? "python" : "python3");

const run = spawnSync(python, ["-m", "pytest"], { cwd: path.join(root, "backend"), stdio: "inherit" });
if (run.error) {
  console.error(`Could not run "${python}". Run setup.bat first.`);
  process.exit(1);
}
process.exit(run.status ?? 1);
