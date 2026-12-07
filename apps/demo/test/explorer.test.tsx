// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Explorer from "../src/components/Explorer";

const juice = readFileSync(join(process.cwd(), "../../data/demo/juice-shop.json"), "utf8");
const target = { id: "juice-shop", title: "OWASP Juice Shop", repository: "juice-shop/juice-shop", commit: "bbcf269708853b5b0456566e66f812e9104117cc", license: "MIT", description: "" };

function mockFetch(config: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/data/juice-shop.json") return new Response(juice);
      if (url.endsWith("/api/demo/config")) return config instanceof Error ? Promise.reject(config) : new Response(JSON.stringify(config));
      return new Response("not found", { status: 404 });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

const disabled = { live_scans: "disabled", reason: "Live scans are paused.", turnstile_site_key: null, presets: [], provider: "github-actions" };

describe("Explorer", () => {
  it("labels the preloaded result, lists findings and opens a deep-linked finding", async () => {
    window.history.replaceState(null, "", "/targets/juice-shop?finding=taint-5-2-21-4d11085d40437ffc-u");
    mockFetch(disabled);
    render(<Explorer target={target} dataUrl="/data/juice-shop.json" sarifUrl="/data/juice-shop.sarif" api="https://api.example" docsBase="https://getnyx.io" />);
    await screen.findByText(/Preloaded result\./);
    expect(screen.getByText("159 findings")).toBeTruthy();
    const detail = document.getElementById("finding-detail")!;
    await waitFor(() => expect(detail.textContent).toContain("Flow ("));
    expect(screen.getByText(/Live scans are off\./)).toBeTruthy();
    expect(screen.getByText(/Live scans are paused\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start scan" })).toBeNull();
    expect(screen.getByRole("link", { name: /Download SARIF \(Nyx output\)/ }).getAttribute("href")).toBe("/data/juice-shop.sarif");
  });

  it("keeps triage in sessionStorage and filters by it", async () => {
    mockFetch(disabled);
    render(<Explorer target={target} dataUrl="/data/juice-shop.json" sarifUrl="/data/juice-shop.sarif" api="https://api.example" docsBase="https://getnyx.io" />);
    await screen.findByText("159 findings");
    fireEvent.click(screen.getByLabelText("False positive"));
    const stored = JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find((k) => k.startsWith("nyx-demo-triage:")) ?? "") ?? "{}");
    expect(Object.values(stored)).toEqual([{ status: "false_positive", note: "" }]);
    fireEvent.change(screen.getByLabelText("Triage status"), { target: { value: "false_positive" } });
    expect(screen.getByText("1 of 159 findings match")).toBeTruthy();
  });

  it("says plainly when the live scan service cannot be reached", async () => {
    mockFetch(new TypeError("offline"));
    render(<Explorer target={target} dataUrl="/data/juice-shop.json" sarifUrl="/data/juice-shop.sarif" api="https://api.example" docsBase="https://getnyx.io" />);
    await screen.findByText(/Live scan status is unavailable right now/);
    expect(screen.getByText("159 findings")).toBeTruthy();
  });

  it("offers a scan only with a maintainer token in authorized-only mode", async () => {
    mockFetch({ ...disabled, live_scans: "authorized-only", reason: null, presets: [{ id: "default", title: "Default", description: "d" }] });
    render(<Explorer target={target} dataUrl="/data/juice-shop.json" sarifUrl="/data/juice-shop.sarif" api="https://api.example" docsBase="https://getnyx.io" />);
    const button = (await screen.findByRole("button", { name: "Start scan" })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Maintainer token"), { target: { value: "x" } });
    expect(button.disabled).toBe(false);
  });
});
