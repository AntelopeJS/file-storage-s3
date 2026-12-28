# Create-only uploads and canonical promotion

`CreateUploadUrl` allocates a UUID key and signs `If-None-Match: *` for every PUT, including staged uploads and explicitly selected public storage. Clients must send the returned `headers`, including `If-None-Match`. The signature also covers `Content-Type`, `Content-Length`, and the metadata headers. Removing or changing any of them invalidates the signature. `CreateUploadUrl` and `WriteFile` throw `UploadValidationError` when `size` is not a whole number of bytes, because a missing size would leave the length out of the signature. The request and response interfaces are unchanged; no versioned bucket or seals API is required. The URL carries no checksum, because the module does not know the body when it signs the URL.

The first completed conditional PUT creates the object. A replay with identical or different bytes cannot overwrite an existing object and receives HTTP 412. Concurrent requests can also receive HTTP 409. For browser uploads this adapter only issues URLs: it does not upload, retry 409 responses, or remove conditions. Callers must preserve the condition on any retry. After a lost acknowledgement, a 412 response is not proof that the intended upload succeeded; reconcile through the application's authorized upload record.

## Server-side writes

`WriteFile` (`@antelopejs/interface-file-storage` >=0.1.5) stores bytes held by the server under a fresh UUID key, with the same create-only `If-None-Match: *` condition: one `PutObjectCommand`, no presigned URL. The body must match the declared `size`, and the request passes the same type and size constraints as `CreateUploadUrl`. A 412 answer to the first attempt throws `FileConflictError`. The AWS SDK retries a request that got no answer or a server error. A 412 answer to such a retry means that an earlier attempt stored the bytes, because no other writer knows the new key, so `WriteFile` then returns the key.

## Server-side reads

`ReadFile` (`@antelopejs/interface-file-storage` >=0.1.6) opens the object with one `GetObjectCommand` from the server, in whichever bucket its visibility routes to, and returns the SDK's body stream with `ContentLength` and `ContentType`; nothing is buffered. A missing object throws `FileNotFoundError`, and a missing bucket throws the `NoSuchBucket` error of the SDK. The server needs network access to the S3 endpoint; a presigned read URL is not involved.

## Coordinate storage privacy and expiry

An upload without a visibility override follows `defaultVisibility`. With `"public"`, it goes to `bucket`. With `"private"`, see [Files private by default](#files-private-by-default). Applications that need private temporary uploads must select a genuinely private named storage, or request `visibility: "private"` with `attachmentPrivateBucket` configured. Explicit private overrides use the reserved `__visibility__/private/` namespace and require all four bucket public-access-block flags, unless the storage sets `assumePrivateBuckets` (see [Private bucket verification](#private-bucket-verification)). Staging remains the outermost prefix. This adapter does not change bucket policies, ACLs, or CORS. It changes the lifecycle configuration only when `stagingExpirationDays` is set: at startup, it then adds or replaces the rule `antelopejs-staging-expiration` on `bucket` and `attachmentPrivateBucket`, and keeps the other rules.

Create-only protection lasts while the object exists. Deletion, lifecycle expiry, or promotion cleanup can allow an unexpired upload URL to recreate the source. Old URLs issued before this change can still overwrite their keys or supply reserved metadata until they expire. Drain old upload URLs before relying on the new guarantees. Unconditional writers with separate credentials bypass the condition.

Business logic must reject cancelled uploads independently of object existence and coordinate private orphan cleanup with every issued URL's expiry and in-flight uploads. Do not reuse allocated keys. A promotion already reading the source can finish after cancellation or source deletion; its final object remains private only when the caller selected private storage. Record successful promotion ownership durably before scheduling final-object cleanup. Already-issued signed read URLs remain usable until expiry while the object exists.

## Promote without replacing a destination

`PromoteFile` removes only the outer staging prefix. A non-staged key remains a no-op. The provider streams `GetObject` into a single conditional `PutObject` with `If-None-Match: *`, preserving visibility routing, MIME type, filename metadata, and standard content headers. Generic `MoveFile` retains its existing behavior and is not a no-clobber operation.

The provider reserves `antelope-promotion-*` metadata. Upload requests cannot set these fields: the presigner strips them case-insensitively and signs a fixed non-proof sentinel. Promotion writes an origin digest bound to bucket, source key, and destination key. A complete destination with that exact origin permits replay even when the source is gone. A foreign or incomplete destination raises `FileConflictError` (`FILE_CONFLICT`); absent source and destination raise `FileNotFoundError`. Other failures propagate unless the destination proves completed publication. Source cleanup runs only after destination verification; cleanup retries do not republish.

This proof relies on exclusive generated keys and trusted credential holders, not cryptographic protection from privileged writers. The digest is not secret. Arbitrary credentialed writes, key reuse, legacy signed URLs, and arbitrary moves into this namespace violate the ownership boundary. Moving an already-promoted object to another destination does not produce matching provenance there. Deleting a final object removes replay evidence; there is no cancellation registry or permanent tombstone.

Promotion transfers the object through the application server, increasing bandwidth, latency, and potential egress charges compared with server-side copying. Node streams provide backpressure; the provider does not buffer the entire object. A bounded intermediary stream and abort signal contain source errors without feeding them into the SDK checksum stream. Streams are not rewindable: failed streaming PUTs are not automatically replayed, and there is no unconditional or 409 retry fallback. A caller retry opens a new source stream after checking the final destination. The backend's single-PUT size limits still apply; this provider adds neither multipart promotion nor a new upload-size limit.

S3-compatible endpoints must enforce atomic conditional PUT and complete-object publication, with consistent HEAD/GET reads. CopyObject conditional behavior is not used for promotion. Emulator support is not proof that every compatible endpoint satisfies this contract.

## Files private by default

With `defaultVisibility: "private"`, an upload that sets no visibility goes to one of two buckets:

- With an `attachmentPrivateBucket` other than `bucket`, it goes there, and its key starts with `__visibility__/private/`, after the staging prefix if there is one.
- Otherwise, it goes to `bucket`, under a key without a visibility prefix.

A key without a visibility prefix always belongs to `bucket`. When you add `attachmentPrivateBucket` later, the files already in `bucket` stay there, and the module still reads, promotes, moves, and deletes them. They are only as private as `bucket` is. Block public access on it, or upload these files again and delete the old ones. `MoveFile` throws when the source and the destination belong to different buckets, unless the source does not exist: it then does nothing, as in a single bucket.

The module checks the bucket of these files once per process, at startup, without delaying the startup:

| What the server answers                                                                                                    | What the module does                                      |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `GetPublicAccessBlock` reports the four flags                                                                              | Accepts the files.                                        |
| `GetBucketAcl` returns a grant to `AllUsers` or `AuthenticatedUsers`, or `GetBucketPolicyStatus` reports the bucket public | Logs a warning, and refuses uploads without a visibility. |
| Anything else, such as `501 NotImplemented`, `AccessDenied`, or nothing within 5 seconds                                   | Logs a warning, and accepts the files.                    |

The calls need the permissions `s3:GetBucketPublicAccessBlock`, `s3:GetBucketAcl`, and `s3:GetBucketPolicyStatus`. Without them, uploads still work and the warning stays. AWS S3 reports a bucket public even when its policy opens a single prefix. Keep public and private files in two buckets then.

Cloudflare R2 implements [none of these calls](https://developers.cloudflare.com/r2/api/s3/api/), and MinIO does not report an anonymous read policy. There, the warning is all the module can do: check yourself that the bucket has no public domain, policy, or anonymous access. With `assumePrivateBuckets: true`, the module skips `GetPublicAccessBlock` and logs the warning of that option instead.

## Private bucket verification

Before it first stores a file that requests `visibility: "private"`, the module verifies that `attachmentPrivateBucket` blocks all public access: `GetPublicAccessBlock` must report the four flags `BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, and `RestrictPublicBuckets` as enabled. Otherwise, every explicit private upload fails. Reads of private files fail too, except in a storage with `defaultVisibility: "private"`, where they fail only when the server reports the bucket public.

Some S3-compatible providers cannot satisfy this verification. Cloudflare R2 and MinIO do not implement `GetPublicAccessBlock`. MinIO answers `501 NotImplemented`. Other providers implement it but reject authenticated writes when it is enabled: on Hetzner Object Storage, `BlockPublicAcls` or `BlockPublicPolicy` makes every authenticated `PutObject` (presigned uploads included) fail with `403`, and `RestrictPublicBuckets` turns the `412` of a create-only conditional upload into a `403`. For those providers, set `assumePrivateBuckets: true` on the storage:

```ts
default: {
  // ...
  attachmentPrivateBucket: "app-private-files",
  assumePrivateBuckets: true,
},
```

With this option, the module skips the public access block verification and logs a warning at startup for each assumed bucket. It still verifies the bucket before its first use:

- `GetBucketAcl` must not return any grant to the `AllUsers` or `AuthenticatedUsers` groups, whatever the permission.
- `GetBucketPolicyStatus` must not report the bucket public. A bucket without a policy (`NoSuchBucketPolicy`) passes.

The module continues when the provider does not implement one of these calls (`501 NotImplemented`). Any other error, such as `AccessDenied`, fails the verification.

The operator is then responsible for keeping the private bucket private: do not attach a public bucket policy, public ACLs, anonymous access rules, or a public domain to it. Providers can under-report public access (MinIO reports `IsPublic: false` through `GetBucketPolicyStatus` even with an anonymous read policy), so do not rely on these checks alone. The option defaults to `false`, which keeps the strict verification.

## Time limits

A call from the server to the storage fails with a `TimeoutError` when one of these limits passes:

- The connection is not open after 10 seconds.
- No byte moves in either direction for 120 seconds. A long transfer is not cut while it progresses.

The AWS SDK makes up to 3 attempts, so a call to a storage that never answers fails after about 6 minutes. `PromoteFile` cannot send its stream twice, so it makes one attempt to write.

The second limit also covers the stream of `ReadFile`. A reader that stops reading a large file for 120 seconds stops the traffic, and its stream then fails with the same error. Upload and read URLs are not affected, because their requests do not go through the server.

## Metadata keys

S3 stores user metadata as `x-amz-meta-*` headers, whose names are case-insensitive and lowercase on the wire. The module lowercases metadata keys before signing an upload, so `{ tenantId: "t" }` becomes the signed header `x-amz-meta-tenantid`. `GetFileMetadata` returns the keys S3 stores, in lowercase: read `metadata.tenantid`, not `metadata.tenantId`. Keys that only differ by casing, such as `tenantId` and `tenantid`, collide once lowercased and make `CreateUploadUrl` throw instead of silently dropping one value. A key that lowercases to `__proto__` makes `CreateUploadUrl` and `WriteFile` throw as well: the AWS SDK parses stored `x-amz-meta-*` headers into a plain object, where that key never reads back.

## Metadata values

An HTTP header carries only printable ASCII. The module writes any other filename or metadata value, such as `résumé.pdf`, as an [RFC 2047](https://datatracker.ietf.org/doc/html/rfc2047) encoded word: `=?UTF-8?B?csOpc3Vtw6kucGRm?=`. AWS S3 and Cloudflare R2 document the same form for metadata outside ASCII. `GetFileMetadata` returns the original text. The headers of `CreateUploadUrl` hold the encoded value, so clients send them unchanged. A program that reads the bucket without this module must decode these values itself.

The encoded form is longer than the text, and it counts toward the metadata size limit of the provider.

## Browser CORS requirements

Before rolling out the new header, operators must ensure that the CORS rules of each bucket that clients upload to allow the application origin, the PUT method, and the `if-none-match` header together with `content-type`, metadata headers, and any SDK-required checksum headers. Otherwise the browser can reject the preflight before sending the PUT. JavaScript supplies `If-None-Match` from the response headers; the browser controls `Content-Length`. Expose `ETag` only if the application reads it; it is not a generation or ownership proof. CORS does not replace authorization.

See AWS documentation for [conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) and [CORS evaluation](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html). S3-compatible services must support and enforce conditional PUT; there is no fallback to an unconditional write.

## Verification

The Antelope runner discovers the provider-neutral conformance suite from the implemented interface's `dist/tests` directory. Those tests use the public interface and real HTTP uploads and reads against Moto, including explicit public and private visibility, metadata preservation, promotion replay, conflicts, cleanup, and validation. Provider-local tests retain S3 command, routing, lifecycle, and independent SigV4 HMAC assertions. The runner also executes the HTTP tests in `dist/test/uploads-http.js`, `dist/test/default-visibility-http.js`, and `dist/test/time-limits-http.js` in isolated processes, keeping their module lifecycle and SDK fault injection separate from the shared suite.

Start disposable Moto 5.2.3 before running the tests. CI supplies a pinned Moto service; locally, run the server in another terminal. `S3_UPLOAD_TEST_ENDPOINT` defaults to `http://127.0.0.1:5005` and must be a loopback endpoint. The root test fixture creates a public-read bucket and a separate bucket with all public-access-block flags enabled.

```sh
uv tool install 'moto[server]==5.2.3'
moto_server -H 127.0.0.1 -p 5005
# In another terminal:
pnpm test
```

The [compatibility table](README.md#compatibility) gives the supported range of `@antelopejs/interface-file-storage`, which includes the shared suite.

The provider-specific HTTP suite creates randomly named buckets and exercises first-writer-wins, byte-changing replay, concurrent PUTs, storage routing, deletion/recreation, canonical promotion, lost acknowledgements, competing promotions, cleanup failure, interrupted source streams, foreign or incomplete finals, provenance transplantation, and late private orphans. SDK fault injection supplies failures and delays while object operations use real local HTTP. It can also run independently:

```sh
pnpm build
S3_UPLOAD_TEST_ENDPOINT=http://127.0.0.1:5005 \
  node --test dist/test/uploads-http.js
```

Moto is an emulator, not AWS/R2 conditional-write, IAM, signature-rejection, privacy-policy, or browser CORS conformance evidence. A separate Moto probe ignored a conditional CopyObject and overwrote its destination, so that operation is not used as conformance evidence. No AWS account, public CORS setting, or shared storage was modified. Browser CORS and real backend rejection remain deployment checks. Restart the disposable emulator to discard its test buckets.
