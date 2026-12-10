import { describe, expect, it } from "vitest";
import { loadIndex, loadRun } from "@getnyx/benchmark-client/node";
import { reproduceCommands } from "../src/lib/reproduce";

describe("reproduction commands", () => {
  it("pin the harness commit, name every scanner and fetch only repository rulesets", () => {
    for (const r of loadIndex().runs) {
      const run = loadRun(r.run_id);
      const cmd = reproduceCommands(run);
      if (run.harness.commit) expect(cmd).toContain(`git checkout ${run.harness.commit}`);
      expect(cmd).toContain(`--dataset ${run.dataset.id} `);
      for (const s of run.scanners) {
        expect(cmd).toContain(s.id);
        // Only rules that live in their own repository (OpenGrep, Semgrep) are
        // fetched and passed; the other scanners carry their rules built in.
        const flag = `--ruleset ${s.id}=.work/rules/${s.id}`;
        if (String(s.ruleset.source ?? "").startsWith("https://")) expect(cmd).toContain(flag);
        else expect(cmd).not.toContain(flag);
      }
      expect(cmd).not.toMatch(/undefined|null/);
    }
  });
});
