import { createServer } from "node:http";

// The demo worker needs metadata for the test report before it serves its UI.
// Only supply this fixture. The real worker handles all browser requests.
const snapshot = "/api/scans/6f1c2a8e-3b4d-4e5f-9a1b-2c3d4e5f6a7b/snapshot";
createServer((request, response) => {
  if (request.url === "/") return response.end("Ready");
  if (request.method !== "GET" || request.url !== snapshot) return response.writeHead(404).end();
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ nyx_version: "0.9.0", scan_root: "/example", omitted: {} }));
}).listen(8784, "127.0.0.1");
