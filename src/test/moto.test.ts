import { promisify } from "node:util";
import assert from "node:assert/strict";
import { join } from "node:path";
import { execFile } from "node:child_process";

import { MotoEndpoint, setupMoto } from "./moto";

const IntegrationTimeout = 60_000;
const execute = promisify(execFile);

before(async function () {
  this.timeout(IntegrationTimeout);
  await setupMoto();
});

describe("S3 HTTP fault and conditional-write coverage", () => {
  it("passes the isolated provider-specific HTTP suites", async function () {
    this.timeout(IntegrationTimeout);
    const run = execute(
      process.execPath,
      [
        "--test",
        join(__dirname, "uploads-http.js"),
        join(__dirname, "default-visibility-http.js"),
        join(__dirname, "time-limits-http.js"),
      ],
      {
        env: { ...process.env, S3_UPLOAD_TEST_ENDPOINT: MotoEndpoint },
        timeout: IntegrationTimeout,
      },
    );
    await assert.doesNotReject(run);
    const result = await run;
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
  });
});
