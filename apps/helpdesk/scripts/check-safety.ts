// The emergency keyword net must catch the policy's emergency examples. Usage: node scripts/check-safety.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../lib/maintenance-actions.ts", import.meta.url), "utf8");
const re = new RegExp(src.match(/const EMERGENCY_WORDS = \/(.+)\/i;/)![1], "i");
for (const t of ["Water coming through bathroom ceiling", "Kitchen sink leaking", "I smell gas in the hallway", "No heat and it's freezing", "Sewage backing up in the tub", "Front door lock is broken", "Power is out in my unit"]) assert.ok(re.test(t), t);
for (const t of ["Bathroom fan making noise", "Replace mailbox key", "Dishwasher not draining", "Ants in kitchen"]) assert.ok(!re.test(t), t);
console.log("safety net ok");
