import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, mock, test } from "node:test";
import {
  CreateReadUrl,
  CreateUploadUrl,
  DeleteFile,
  FileConflictError,
  FileExists,
  MoveFile,
  PromoteFile,
  ReadFile,
  WriteFile,
} from "@antelopejs/interface-file-storage";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  CreateBucketCommand,
  PutBucketAclCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  PutPublicAccessBlockCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import { construct, destroy, getS3Client, type StorageConfig } from "../index";
import { MotoEndpoint, TestCredentials } from "./moto";

const Body = "confidential";
const Request = {
  filename: "report.txt",
  mimetype: "text/plain",
  size: Body.length,
  staging: true,
} as const;
const PrivateRequest = { ...Request, visibility: "private" } as const;
const Forbidden = 403;
const publicBucket = `public-${randomUUID()}`;
const blockedBucket = `blocked-${randomUUID()}`;
const plainBucket = `plain-${randomUUID()}`;
const server = { endpoint: MotoEndpoint, region: "us-east-1" };
const admin = new S3Client({
  ...server,
  credentials: TestCredentials,
  forcePathStyle: true,
});
const warnings: unknown[][] = [];
mock.method(Logging, "Warn", (...parts: unknown[]) => {
  warnings.push(parts);
});

before(async () => {
  assert.ok(
    ["127.0.0.1", "localhost"].includes(new URL(MotoEndpoint).hostname),
  );
  for (const Bucket of [publicBucket, blockedBucket, plainBucket])
    await admin.send(new CreateBucketCommand({ Bucket }));
  await admin.send(
    new PutPublicAccessBlockCommand({
      Bucket: blockedBucket,
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        IgnorePublicAcls: true,
        BlockPublicPolicy: true,
        RestrictPublicBuckets: true,
      },
    }),
  );
  await admin.send(
    new PutBucketAclCommand({ Bucket: publicBucket, ACL: "public-read" }),
  );
  await admin.send(
    new PutBucketPolicyCommand({
      Bucket: publicBucket,
      Policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: "*",
            Action: "s3:GetObject",
            Resource: `arn:aws:s3:::${publicBucket}/*`,
          },
        ],
      }),
    }),
  );
});
after(() => {
  destroy();
  admin.destroy();
});

async function configure(
  storage: Pick<StorageConfig, "bucket"> & Partial<StorageConfig>,
): Promise<void> {
  destroy();
  warnings.length = 0;
  await construct({
    default: {
      ...server,
      ...TestCredentials,
      publicUrl: `${MotoEndpoint}/${storage.bucket}`,
      defaultVisibility: "private",
      defaultUploadExpiration: 60,
      defaultReadExpiration: 60,
      ...storage,
    },
  });
}

function warningsAbout(bucket: string): number {
  return warnings.filter((parts) => parts.includes(bucket)).length;
}

async function anonymousStatus(bucket: string, key: string): Promise<number> {
  const answer = await fetch(`${MotoEndpoint}/${bucket}/${key}`);
  await answer.body?.cancel();
  return answer.status;
}

async function uploadByUrl(): Promise<string> {
  const upload = await CreateUploadUrl(Request);
  const { ok } = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: upload.headers,
    body: Body,
  });
  assert.ok(ok);
  return upload.resourceKey;
}

async function assertSignedRead(key: string): Promise<void> {
  const { url, expiresAt } = await CreateReadUrl(key);
  assert.ok(expiresAt);
  assert.equal(await (await fetch(url)).text(), Body);
}

void test("a file private by default goes to the private bucket, staged and promoted", async () => {
  await configure({
    bucket: publicBucket,
    attachmentPrivateBucket: blockedBucket,
  });
  const written = await WriteFile(Request, Buffer.from(Body));
  for (const staged of [await uploadByUrl(), written.resourceKey]) {
    assert.equal(await anonymousStatus(blockedBucket, staged), Forbidden);
    const { resourceKey } = await PromoteFile(staged);
    assert.equal(await anonymousStatus(blockedBucket, resourceKey), Forbidden);
    await assertSignedRead(resourceKey);
  }
  assert.equal(warningsAbout(blockedBucket), 0);
});

void test("files stored in the main bucket stay usable", async () => {
  for (const attachmentPrivateBucket of [blockedBucket, undefined]) {
    await configure({
      bucket: publicBucket,
      ...(attachmentPrivateBucket && { attachmentPrivateBucket }),
    });
    const Key = `__staging__/reports/${randomUUID()}.txt`;
    await admin.send(new PutObjectCommand({ Bucket: publicBucket, Key, Body }));
    const { resourceKey } = await PromoteFile(Key);
    await assertSignedRead(resourceKey);
    await DeleteFile(resourceKey);
    assert.equal(await FileExists(resourceKey), false);
  }
});

void test("a bucket reported public takes no file private by default", async () => {
  for (const buckets of [
    { bucket: publicBucket },
    { bucket: plainBucket, attachmentPrivateBucket: publicBucket },
  ]) {
    await configure(buckets);
    const refusal = new RegExp(`'${publicBucket}' allows public access`);
    await assert.rejects(CreateUploadUrl(Request), refusal);
    await assert.rejects(WriteFile(Request, Buffer.from(Body)), refusal);
    assert.ok(warningsAbout(publicBucket) > 0);
  }
});

void test("a bucket that blocks nothing takes files private by default with one warning", async () => {
  for (const buckets of [
    { bucket: plainBucket },
    { bucket: publicBucket, attachmentPrivateBucket: plainBucket },
  ]) {
    await configure(buckets);
    for (const key of [await uploadByUrl(), await uploadByUrl()])
      await assertSignedRead(key);
    assert.equal(warningsAbout(plainBucket), 1);
  }
});

void test("one bucket for both settings keeps its keys", async () => {
  await configure({
    bucket: blockedBucket,
    attachmentPrivateBucket: blockedBucket,
  });
  const key = await uploadByUrl();
  assert.doesNotMatch(key, /__visibility__/);
  await assertSignedRead(key);
});

void test("an empty attachmentPrivateBucket counts as unset", async () => {
  await configure({ bucket: blockedBucket, attachmentPrivateBucket: "" });
  await assertSignedRead(await uploadByUrl());
  await assert.rejects(
    CreateUploadUrl(PrivateRequest),
    /attachmentPrivateBucket is required/,
  );
  await configure({ bucket: publicBucket, attachmentPrivateBucket: "" });
  await assert.rejects(CreateUploadUrl(Request), /allows public access/);
});

void test("a requested private file still needs a bucket that blocks all public access", async () => {
  await configure({
    bucket: publicBucket,
    attachmentPrivateBucket: plainBucket,
  });
  await assert.rejects(CreateUploadUrl(PrivateRequest));
  await assert.rejects(WriteFile(PrivateRequest, Buffer.from(Body)));
  await configure({ bucket: blockedBucket });
  await assert.rejects(
    CreateUploadUrl(PrivateRequest),
    /attachmentPrivateBucket is required/,
  );
});

void test("a public file is readable at its URL whatever its key contains", async () => {
  await configure({ bucket: publicBucket, defaultVisibility: "public" });
  const { resourceKey } = await WriteFile(
    { ...Request, filename: "report.v#1?", path: "50%/R&D #2" },
    Buffer.from(Body),
  );
  const { url } = await CreateReadUrl(resourceKey);
  assert.equal(await (await fetch(url)).text(), Body);
});

void test("a missing bucket is an error, not a missing file", async () => {
  await configure({
    bucket: `absent-${randomUUID()}`,
    defaultVisibility: "public",
  });
  const missingBucket = { name: "NoSuchBucket" };
  await assert.rejects(ReadFile("report.txt"), missingBucket);
  await assert.rejects(MoveFile("report.txt", "moved.txt"), missingBucket);
  await assert.rejects(PromoteFile("__staging__/report.txt"), missingBucket);
});

void test("WriteFile succeeds when the answer to its first attempt is lost", async () => {
  await configure({ bucket: publicBucket, defaultVisibility: "public" });
  let attempts = 0;
  getS3Client().middlewareStack.add(
    (next) => async (args) => {
      attempts++;
      const answer = await next(args);
      if (attempts > 1) return answer;
      throw Object.assign(new Error("lost answer"), { name: "TimeoutError" });
    },
    { step: "finalizeRequest", priority: "low" },
  );
  const { resourceKey } = await WriteFile(Request, Buffer.from(Body));
  assert.equal(attempts, 2);
  const { url } = await CreateReadUrl(resourceKey);
  assert.equal(await (await fetch(url)).text(), Body);
});

void test("WriteFile reports a conflict on its first attempt", async () => {
  await configure({ bucket: publicBucket, defaultVisibility: "public" });
  getS3Client().middlewareStack.add(
    (next) => async (args) => {
      await next(args);
      return next(args);
    },
    { step: "finalizeRequest", priority: "low" },
  );
  await assert.rejects(
    WriteFile(Request, Buffer.from(Body)),
    FileConflictError,
  );
});

void test("only an existing file is refused a move to another bucket", async () => {
  await configure({
    bucket: publicBucket,
    attachmentPrivateBucket: blockedBucket,
    defaultVisibility: "public",
  });
  const publicKey = `${randomUUID()}.txt`;
  const privateKey = `__visibility__/private/${randomUUID()}.txt`;
  await MoveFile(publicKey, privateKey);
  await MoveFile(privateKey, publicKey);
  const { resourceKey } = await WriteFile(Request, Buffer.from(Body));
  await assert.rejects(
    MoveFile(resourceKey, privateKey),
    /across visibility boundaries/,
  );
  assert.equal(await FileExists(resourceKey), true);
});

void test("a failed staging rule names the bucket it failed on", async () => {
  const absent = `absent-${randomUUID()}`;
  await configure({
    bucket: publicBucket,
    attachmentPrivateBucket: absent,
    defaultVisibility: "public",
    stagingExpirationDays: 1,
  });
  assert.equal(warningsAbout(absent), 1);
  assert.equal(warningsAbout(publicBucket), 0);
});

void test("a storage public by default checks no bucket", async () => {
  await configure({ bucket: publicBucket, defaultVisibility: "public" });
  const { resourceKey } = await WriteFile(Request, Buffer.from(Body));
  const { url, expiresAt } = await CreateReadUrl(resourceKey);
  assert.equal(expiresAt, undefined);
  assert.equal(url, `${MotoEndpoint}/${publicBucket}/${resourceKey}`);
  assert.equal(warningsAbout(publicBucket), 0);
});
