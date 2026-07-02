import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "@playwright/test";

import { AutonomousDriver } from "../src/agent/drive.js";
import type { ModelClient, ModelRequest, ModelResponse } from "../src/agent/model.js";
import { CodegenCompiler } from "../src/compiler/compiler.js";
import { PlaywrightRunner } from "../src/runner/playwright-runner.js";
import { runTriage, type TriageDeps } from "../src/triage/triage.js";
import type { Graph } from "../src/coverage/graph.js";

/**
 * Regression triage end to end (roadmap: regression-triage): a committed spec
 * recorded against yesterday's UI fails against today's — and triage
 * adjudicates it in a real browser.
 *
 * - The UI renamed its button (requirement still met) → STALE TEST, with a
 *   stable repair candidate compiled from the fresh drive.
 * - The product broke (the status never flips) → PRODUCT REGRESSION.
 *
 * Gated behind PROOFKEEPER_E2E like the other real-browser suites.
 */
const e2e = process.env.PROOFKEEPER_E2E ? describe : describe.skip;

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

/** The product page, parameterized: yesterday's button name, and whether clicking works. */
function productHtml(buttonLabel: string, working: boolean): string {
  return `<!doctype html><html><body>
    <h1 data-testid="heading">Triage Demo</h1>
    <button>${buttonLabel}</button>
    <p data-testid="status">unverified</p>
    <script>
      document.querySelector("button").addEventListener("click", function () {
        ${working ? 'document.querySelector(\'[data-testid="status"]\').textContent = "verified";' : ""}
      });
    </script>
  </body></html>`;
}

/** Decides from observations: click whichever button the page offers, then assert + finish. */
class AdaptiveVerifyModel implements ModelClient {
  complete(request: ModelRequest): Promise<ModelResponse> {
    const last = [...request.transcript].reverse().find((m) => m.role === "user")?.content ?? "";
    if (last.includes("verified") && !last.includes("unverified")) {
      return Promise.resolve({
        toolCalls: [
          { name: "expect_text", arguments: { locator: { strategy: "testId", testId: "status" }, text: "verified" } },
          { name: "finish", arguments: {} },
        ],
      });
    }
    const label = last.includes("Confirm") ? "Confirm" : "Verify";
    return Promise.resolve({
      toolCalls: [{ name: "click", arguments: { locator: { strategy: "role", role: "button", name: label } } }],
    });
  }
}

/** Clicks once; when the status never flips, honestly gives up. */
class GivesUpModel implements ModelClient {
  private clicked = false;
  complete(_request: ModelRequest): Promise<ModelResponse> {
    if (!this.clicked) {
      this.clicked = true;
      return Promise.resolve({
        toolCalls: [{ name: "click", arguments: { locator: { strategy: "role", role: "button", name: "Verify" } } }],
      });
    }
    return Promise.resolve({ done: "The status never changes to verified; the flow appears broken." });
  }
}

e2e("triage — a failing verifying spec is adjudicated in a real browser", () => {
  let server: Server;
  let baseURL: string;
  let browser: Browser;
  let currentHtml = productHtml("Verify", true);
  let oldSpecPath: string;
  let graph: Graph;

  const driveWith =
    (model: ModelClient): TriageDeps["drive"] =>
    async (options) => {
      const page = await browser.newPage();
      try {
        return await new AutonomousDriver(page, model, options).drive();
      } finally {
        await page.close();
      }
    };

  beforeAll(async () => {
    server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(currentHtml);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (typeof addr === "string" || addr === null) throw new Error("no server address");
    baseURL = `http://127.0.0.1:${addr.port}/`;
    browser = await chromium.launch();

    // Record "yesterday's" committed spec against the original UI.
    const drive = await driveWith(new AdaptiveVerifyModel())({
      capabilityId: "REQ-TRIAGE",
      title: "verify flips status to verified",
      startUrl: baseURL,
      goal: "Click the button and confirm the status changes to 'verified'.",
    });
    expect(drive.finished).toBe(true);
    const candidate = await new CodegenCompiler({ outDir: "examples/generated/triage/old" }).compile(drive.session);
    oldSpecPath = candidate.specPath;

    graph = {
      schema_version: "1",
      source: "triage-demo",
      nodes: [{ id: "REQ-TRIAGE", type: "requirement", status: "Accepted", title: "Verify flow" }],
      edges: [{ source: "REQ-TRIAGE", target: oldSpecPath, type: "verified_by", directed: true, resolved: false }],
    };
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  it(
    "STALE TEST — the button was renamed, the requirement still holds",
    async () => {
      currentHtml = productHtml("Confirm", true); // today's UI: renamed, still working

      const deps: TriageDeps = {
        drive: driveWith(new AdaptiveVerifyModel()),
        compiler: new CodegenCompiler({ outDir: "examples/generated/triage/repair" }),
        runner: new PlaywrightRunner({ cwd: projectRoot, outputDir: "test-results/triage" }),
      };
      const result = await runTriage(deps, {
        graph,
        capabilityId: "REQ-TRIAGE",
        startUrl: baseURL,
        target: { name: "local", baseURL },
        n: 2,
      });

      // The committed spec really fails — by timeout here: the renamed button
      // never appears, so the recorded click waits out its action timeout.
      expect(result.oldRun?.status).not.toBe("passed");
      expect(result.verdict.kind).toBe("stale_test");
      if (result.verdict.kind === "stale_test") {
        expect(result.verdict.fidelity.stable).toBe(true);
        expect(result.verdict.candidate.specPath).toContain("triage/repair");
      }
    },
    300_000,
  );

  it(
    "PRODUCT REGRESSION — the status never flips, the requirement is violated",
    async () => {
      currentHtml = productHtml("Verify", false); // today's UI: broken

      const deps: TriageDeps = {
        drive: driveWith(new GivesUpModel()),
        compiler: new CodegenCompiler({ outDir: "examples/generated/triage/broken" }),
        runner: new PlaywrightRunner({ cwd: projectRoot, outputDir: "test-results/triage" }),
      };
      const result = await runTriage(deps, {
        graph,
        capabilityId: "REQ-TRIAGE",
        startUrl: baseURL,
        target: { name: "local", baseURL },
        n: 2,
        maxSteps: 4,
      });

      expect(result.oldRun?.status).not.toBe("passed");
      expect(result.verdict.kind).toBe("product_regression");
      if (result.verdict.kind === "product_regression") {
        expect(result.verdict.reason).toContain("gave up");
      }
    },
    300_000,
  );
});
