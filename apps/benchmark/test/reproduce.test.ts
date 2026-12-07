import { describe, expect, it } from "vitest";
import { loadIndex, loadRun } from "@getnyx/benchmark-client/node";
import { reproduceCommands } from "../src/lib/reproduce";

describe("reproduction commands", () => {
  it("pin the harness commit and name every scanner and ruleset of the run", () => {
    for (const r of loadIndex().runs) {
      const run = loadRun(r.run_id);
      const cmd = reproduceCommands(run);
      if (run.harness.commit) expect(cmd).toContain(`git checkout ${run.harness.commit}`);
      expect(cmd).toContain(`--dataset ${run.dataset.id} `);
      for (const s of run.scanners) {
        expect(cmd).toContain(s.id);
        if (s.id !== "nyx") expect(cmd).toContain(`--ruleset ${s.id}=.work/rules/${s.id}`);
      }
      expect(cmd).not.toMatch(/undefined|null/);
    }
  });
});
