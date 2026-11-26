// Usage: node scripts/check-rates.ts
import assert from "node:assert/strict";
import { price, miles, findCity } from "../lib/rates.ts";

assert.equal(findCity("Dallas TX"), "Dallas, TX");
assert.equal(findCity("denver"), "Denver, CO");
const m = miles("Dallas, TX", "Denver, CO");
assert.ok(m > 700 && m < 900, `Dallas to Denver ${m} mi`);
const q = price("Dallas, TX", "Denver, CO", "LTL", 12, 14000, ["liftgate"]);
assert.equal(q.mode, "FTL", "12 pallets is priced as a full truck");
assert.equal(q.total, Math.round((q.linehaul + q.fuel + 75) * 100) / 100);
const small = price("Memphis, TN", "Nashville, TN", "LTL", 1, 500);
assert.equal(small.linehaul, 285, "LTL minimum applies");
assert.throws(() => price("Dallas, TX", "Tokyo", "FTL", 10, 10000), /don't have a rate/);
assert.throws(() => price("Dallas, TX", "Denver, CO", "FTL", 40, 10000), /1 to 26 pallets/);
console.log("rates ok", q);
