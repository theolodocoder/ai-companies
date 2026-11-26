// Local Postgres 18 + pgvector for development, data kept in ./.pgdata, listening on 127.0.0.1:5433.
// Needs: brew install postgresql@18 pgvector
import { existsSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";

const bin = process.env.PG_BIN || "/opt/homebrew/opt/postgresql@18/bin";
const data = new URL("../.pgdata", import.meta.url).pathname;
if (!existsSync(data)) execFileSync(`${bin}/initdb`, ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=en_US.UTF-8"], { stdio: "inherit" });
const pg = spawn(`${bin}/postgres`, ["-D", data, "-p", "5433", "-h", "127.0.0.1", "-k", "/tmp", "-c", "max_connections=60"], {
  stdio: "inherit",
  env: { ...process.env, LC_ALL: "en_US.UTF-8" }, // macOS: postgres refuses to start without a valid locale
});
process.on("SIGINT", () => pg.kill("SIGINT"));
pg.on("exit", (code) => process.exit(code ?? 0));
