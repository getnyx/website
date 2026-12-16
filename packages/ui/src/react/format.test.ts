import { expect, it } from "vitest";
import { fmtBytes } from "./format";

it("labels binary memory units consistently across the GiB boundary", () => {
  expect(fmtBytes(237_142_016)).toBe("226 MiB");
  expect(fmtBytes(1024 ** 3)).toBe("1.00 GiB");
  expect(fmtBytes(null)).toBe("n/a");
});
