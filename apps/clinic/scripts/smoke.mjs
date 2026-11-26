// End-to-end check of the MCP server with the official SDK client: reads, a booking, and the rules that must refuse.
// Usage: node scripts/smoke.mjs <your MCP URL from the front desk page>
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const c = new Client({ name: "smoke-test", version: "1" });
await c.connect(new StreamableHTTPClientTransport(new URL(process.argv[2])));
const call = async (name, args, expectError = false) => {
  const r = await c.callTool({ name, arguments: args });
  console.log(`${r.isError ? "refused" : "ok     "} ${name}: ${r.content[0].text.replace(/\s+/g, " ").slice(0, 140)}`);
  assert.equal(!!r.isError, expectError, `${name} ${JSON.stringify(args)}`);
  return r;
};
assert.equal((await c.listTools()).tools.length, 9);
const d = new Date(Date.now() + 5 * 864e5);
while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1);
const date = d.toISOString().slice(0, 10);

const av = await call("get_availability", { date, service_id: "followup", clinician_id: "hruiz" });
const slot = JSON.parse(av.content[0].text)[0].open_times[0];
const b = await call("book_appointment", { patient_id: "P-003", clinician_id: "hruiz", service_id: "followup", starts_at: slot, notes: "smoke test" });
const id = JSON.parse(b.content[0].text).appointment_id;
await call("book_appointment", { patient_id: "P-004", clinician_id: "hruiz", service_id: "followup", starts_at: slot }, true); // slot taken
await call("book_appointment", { patient_id: "P-004", clinician_id: "jpier", service_id: "followup", starts_at: `${date}T15:15` }, true); // wrong clinician
await call("book_appointment", { patient_id: "P-004", clinician_id: "hruiz", service_id: "followup", starts_at: `${date}T12:15` }, true); // lunch
await call("book_appointment", { patient_id: "P-004", clinician_id: "hruiz", service_id: "followup", starts_at: `${date}T09:10` }, true); // off grid
await call("book_appointment", { patient_id: "bad", clinician_id: "hruiz", service_id: "followup", starts_at: "tomorrow 3pm" }, true); // schema
await call("reschedule_appointment", { appointment_id: id, new_starts_at: `${date}T16:15` });
await call("cancel_appointment", { appointment_id: id, reason: "smoke test cleanup" });
await call("cancel_appointment", { appointment_id: id, reason: "again" }, true); // already cancelled
await c.close();
console.log("mcp smoke ok");
