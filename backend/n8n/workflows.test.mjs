import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const minute = 60000;
const midnight = Date.parse("2027-01-01T00:00:00Z");
const now = midnight + 12 * 60 * minute;
const clock = {
  toMillis: () => now,
  startOf: () => ({
    toMillis: () => midnight,
    plus: () => ({ toMillis: () => midnight + 86400000 }),
    toISODate: () => "2027-01-01",
  }),
};

for (const name of ["study", "exam", "missed", "daily"]) {
  test(name, () => {
    const file = new URL(name + ".json", import.meta.url);
    const flow = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(flow.active, false);
    const [trigger, request, report] = flow.nodes;
    assert.equal(flow.connections[trigger.name].main[0][0].node, request.name);
    assert.equal(flow.connections[request.name].main[0][0].node, report.name);
    assert.equal(new URL(request.parameters.url).hostname, "127.0.0.1");
    const run = new Function("$input", "$now", report.parameters.jsCode);
    const at = offset => new Date(now + offset * minute).toISOString();
    const events = [
      { kind: "study", status: "pending", start: at(8), end: at(28) },
      { kind: "study", status: "superseded", start: at(8), end: at(-1) },
      { kind: "study", status: "completed", start: at(-30), end: at(-1) },
      { kind: "study", status: "missed", start: at(-22), end: at(-2) },
      { kind: "study", status: "missed", start: at(-1500), end: at(-1480) },
      { kind: "exam", status: "pending", start: at(60) },
    ];
    const rows = run({ first: () => ({ json: { events } }) }, clock);
    assert.equal(rows.length, 1);
    if (name === "daily") {
      assert.equal(rows[0].json.message, "1 completed, 1 missed, 1 pending");
    }
  });
}
