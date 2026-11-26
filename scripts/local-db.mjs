// Local Postgres + pgvector for development without Docker: PGlite over a TCP socket on :5433.
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const db = await PGlite.create(new URL("../.pglite", import.meta.url).pathname, { extensions: { vector } });
const server = new PGLiteSocketServer({ db, port: 5433, host: "127.0.0.1", maxConnections: 10 });
await server.start();
console.log("PGlite listening on postgres://postgres@127.0.0.1:5433/postgres");
process.on("SIGINT", async () => { await server.stop(); await db.close(); process.exit(0); });
