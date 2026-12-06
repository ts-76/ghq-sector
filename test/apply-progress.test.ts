import { describe, expect, it } from "vitest";
import { failureMayHaveChanges } from "../src/commands/apply-progress.js";

describe("apply failure progress", () => {
  it("reports file changes only after the read-only prepare stage", () => {
    expect(failureMayHaveChanges("prepare")).toBe(false);
    expect(failureMayHaveChanges("config-save")).toBe(true);
    expect(failureMayHaveChanges("repos")).toBe(true);
    expect(failureMayHaveChanges("resources")).toBe(true);
  });
});
