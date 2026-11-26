import assert from "node:assert/strict";
import test from "node:test";
import { entitlementActive, entitlementAmount, entitlementChoice, entitlementMeets, readEntitlement } from "./access.ts";

const access = [
  { id: "analytics", type: "boolean", value: null, expiresAt: null },
  { id: "seats", type: "number", value: 8, expiresAt: "2026-12-01T00:00:00.000Z" },
  { id: "tier", type: "enum", value: "growth", expiresAt: null },
  { id: "broken", type: "number", value: "8", expiresAt: null },
];

test("a boolean is active and a missing key is off", () => {
  assert.equal(entitlementActive(access, "analytics"), true);
  assert.deepEqual(readEntitlement(access, "analytics"), {
    id: "analytics",
    type: "boolean",
    value: null,
    expiresAt: null,
  });
  assert.equal(entitlementActive(access, "missing"), false);
  assert.equal(readEntitlement(access, "missing"), null);
  assert.equal(entitlementAmount(access, "analytics"), null);
});

test("a number is the granted amount", () => {
  assert.equal(entitlementAmount(access, "seats"), 8);
  assert.equal(readEntitlement(access, "seats")?.expiresAt, "2026-12-01T00:00:00.000Z");
  assert.equal(entitlementAmount(access, "broken"), null);
  assert.equal(entitlementActive(access, "broken"), false);
});

test("a choice meets the named option when it is that rank or higher", () => {
  const options = ["starter", "growth", "scale"];
  assert.equal(entitlementChoice(access, "tier"), "growth");
  assert.equal(entitlementMeets(access, "tier", options, "starter"), true);
  assert.equal(entitlementMeets(access, "tier", options, "growth"), true);
  assert.equal(entitlementMeets(access, "tier", options, "scale"), false);
  assert.equal(entitlementMeets(access, "tier", options, "enterprise"), false);
  assert.equal(entitlementMeets(access, "analytics", options, "starter"), false);
});
