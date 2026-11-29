import test from "node:test";
import assert from "node:assert/strict";
import { parsePatientRegistryError } from "./patientRegistryErrors.js";

test("demographic match response asks staff to review candidates", () => {
  const matches = [{ id: 12, mrn: "HMS-00000012", full_name: "A Patient" }];
  const result = parsePatientRegistryError({
    response: { data: { detail: { code: "demographic_review_required", message: "Review", matches } } },
  });

  assert.equal(result.type, "demographic-review");
  assert.deepEqual(result.matches, matches);
});

test("exact identifier duplicate is blocked without review candidates", () => {
  const result = parsePatientRegistryError({
    response: { data: { detail: { code: "duplicate_identifier", message: "Already registered" } } },
  });

  assert.equal(result.type, "duplicate-identifier");
  assert.equal(result.message, "Already registered");
  assert.deepEqual(result.matches, []);
});

test("unexpected API errors have a safe fallback message", () => {
  assert.equal(parsePatientRegistryError(new Error("network")).type, "error");
});
