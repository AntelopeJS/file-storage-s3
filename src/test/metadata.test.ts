import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  CreateUploadUrl,
  GetFileMetadata,
  PromoteFile,
  WriteFile,
} from "@antelopejs/interface-file-storage";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

import { MotoEndpoint, PublicBucket, setupMoto, TestCredentials } from "./moto";

const Body = "abc";
const SuiteTimeout = 30_000;

async function uploadByUrl(
  request: Parameters<typeof CreateUploadUrl>[0],
): Promise<string> {
  const { uploadUrl, headers, resourceKey } = await CreateUploadUrl(request);
  const { ok } = await fetch(uploadUrl, { method: "PUT", headers, body: Body });
  assert.ok(ok);
  return resourceKey;
}

describe("metadata values", function () {
  this.timeout(SuiteTimeout);
  before(setupMoto);

  for (const filename of [
    "résumé.txt",
    "日本語 🎉.txt",
    "two\nlines.txt",
    " spaced.txt ",
    "=?UTF-8?B?YWJj?=",
    "",
  ]) {
    it(`keeps ${JSON.stringify(filename)} through an upload, a server write and a promotion`, async () => {
      const request = {
        filename,
        mimetype: "text/plain",
        size: Body.length,
        staging: true,
        metadata: { author: `${filename} by Zoë` },
      };
      const written = await WriteFile(request, Buffer.from(Body));
      for (const staged of [await uploadByUrl(request), written.resourceKey]) {
        const { resourceKey } = await PromoteFile(staged);
        const stored = await GetFileMetadata(resourceKey);
        assert.equal(stored.filename, filename);
        assert.equal(stored.metadata?.author, request.metadata.author);
      }
    });
  }

  it("reads values that the server encoded in another form", async () => {
    const Key = randomUUID();
    const client = new S3Client({
      endpoint: MotoEndpoint,
      region: "us-east-1",
      credentials: TestCredentials,
      forcePathStyle: true,
    });
    await client.send(
      new PutObjectCommand({
        Bucket: PublicBucket,
        Key,
        Metadata: {
          filename: "=?utf-8?Q?caf=C3=A9_1.txt?=",
          author: "=?UTF-8?B?Wm/D?= =?UTF-8?B?qw==?=",
          plain: "a_b=20?",
        },
      }),
    );
    client.destroy();
    const { filename, metadata } = await GetFileMetadata(Key);
    assert.equal(filename, "café 1.txt");
    assert.equal(metadata?.author, "Zoë");
    assert.equal(metadata?.plain, "a_b=20?");
  });
});
