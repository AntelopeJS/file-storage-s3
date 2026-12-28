# Changelog

## v0.2.0

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.15...v0.2.0)

### 🩹 Fixes

- **storage:** Repair upload URLs, public read URLs and missing bucket errors ([#115](https://github.com/AntelopeJS/file-storage-s3/pull/115))
- **metadata:** Store filenames outside printable ASCII, and keep bucket settings ([#116](https://github.com/AntelopeJS/file-storage-s3/pull/116))
- **storage:** Keep WriteFile's own retried write, and ignore missing files in MoveFile ([#117](https://github.com/AntelopeJS/file-storage-s3/pull/117))
- **client:** Fail a storage call that gets no answer ([#118](https://github.com/AntelopeJS/file-storage-s3/pull/118))
- **upload:** Sign what an upload declares, and move to interface-file-storage 0.2 ([#120](https://github.com/AntelopeJS/file-storage-s3/pull/120))

### 📖 Documentation

- **changelog:** Add the upgrade notes of 0.1.15 ([#113](https://github.com/AntelopeJS/file-storage-s3/pull/113))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#114](https://github.com/AntelopeJS/file-storage-s3/pull/114))
- **deps:** Update non-major dependencies ([#119](https://github.com/AntelopeJS/file-storage-s3/pull/119))

### ❤️ Contributors

- Antony Rizzitelli

## v0.1.15

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.14...v0.1.15)

### ⚠️ Upgrade notes

These changes concern a storage with `defaultVisibility: "private"`. A storage that is public by default does not change.

- With an `attachmentPrivateBucket` other than `bucket`, an upload that sets no visibility now goes to `attachmentPrivateBucket`. The credentials need read, write, and delete access to it, and browser uploads need its CORS rules. Files already in `bucket` stay there and stay readable.
- The key of such an upload now starts with `__visibility__/private/`, after `__staging__/` if there is one. Update any code that expects the key to start with the `path` of the request.
- `MoveFile` throws when it would take such a file to a key without that prefix, because the two keys belong to different buckets.
- Uploads that set no visibility are refused when the server reports their bucket public, through its ACL or its policy status. AWS S3 also reports a bucket public when its policy opens a single prefix. Set `attachmentPrivateBucket` to a private bucket.
- A warning at startup says that the module could not confirm that the bucket is private. To remove it on AWS S3, enable the four public access block flags on the bucket and grant `s3:GetBucketPublicAccessBlock`. On other servers, check the bucket yourself.

### 🩹 Fixes

- Store files private by default in the private bucket ([#112](https://github.com/AntelopeJS/file-storage-s3/pull/112))

### 🏡 Chore

- **deps:** Update antelopejs tooling configs ([#97](https://github.com/AntelopeJS/file-storage-s3/pull/97))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.10.22 ([#98](https://github.com/AntelopeJS/file-storage-s3/pull/98))
- **deps:** Update antelopejs packages ([#96](https://github.com/AntelopeJS/file-storage-s3/pull/96))
- **deps:** Update dependency @antelopejs/core to v1.25.4 ([#99](https://github.com/AntelopeJS/file-storage-s3/pull/99))
- **deps:** Update dependency @antelopejs/tooling-configs to ~0.11.0 ([#100](https://github.com/AntelopeJS/file-storage-s3/pull/100))
- **deps:** Update dependency @antelopejs/core to v1.25.5 ([#102](https://github.com/AntelopeJS/file-storage-s3/pull/102))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.7 ([#101](https://github.com/AntelopeJS/file-storage-s3/pull/101))
- **deps:** Update dependency @antelopejs/core to ~1.26.0 ([#104](https://github.com/AntelopeJS/file-storage-s3/pull/104))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.8 ([#103](https://github.com/AntelopeJS/file-storage-s3/pull/103))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.9 ([#106](https://github.com/AntelopeJS/file-storage-s3/pull/106))
- **deps:** Update antelopejs packages ([#105](https://github.com/AntelopeJS/file-storage-s3/pull/105))
- **deps:** Update antelopejs packages ([#107](https://github.com/AntelopeJS/file-storage-s3/pull/107))
- **deps:** Update dependency @types/node to ^22.20.8 ([#108](https://github.com/AntelopeJS/file-storage-s3/pull/108))
- **deps:** Update pnpm to v10.34.10 ([#109](https://github.com/AntelopeJS/file-storage-s3/pull/109))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.13 ([#110](https://github.com/AntelopeJS/file-storage-s3/pull/110))
- **deps:** Update antelopejs packages ([#111](https://github.com/AntelopeJS/file-storage-s3/pull/111))

### ❤️ Contributors

- Antony Rizzitelli

## v0.1.14

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.13...v0.1.14)

### 📦 Build

- **ci:** Adopt tooling-configs 0.10.12 and run its sync ([#86](https://github.com/AntelopeJS/file-storage-s3/pull/86))
- **deps:** Move tooling-configs to 0.10.14 and run its sync ([#89](https://github.com/AntelopeJS/file-storage-s3/pull/89))
- **deps:** Move tooling-configs to 0.10.15 and run its sync ([#90](https://github.com/AntelopeJS/file-storage-s3/pull/90))

### 🏡 Chore

- **deps:** Update antelopejs tooling configs ([#78](https://github.com/AntelopeJS/file-storage-s3/pull/78))
- **deps:** Update dependency oxlint-tsgolint to v7.0.2008 ([#79](https://github.com/AntelopeJS/file-storage-s3/pull/79))
- **deps:** Update dependency rimraf to v6.1.4 ([#80](https://github.com/AntelopeJS/file-storage-s3/pull/80))
- Adopt tooling-configs 0.10.7 and pnpm 10.34.9 release age ([#81](https://github.com/AntelopeJS/file-storage-s3/pull/81))
- **deps:** Update antelopejs tooling configs ([#82](https://github.com/AntelopeJS/file-storage-s3/pull/82))
- **deps:** Update aws-sdk-js-v3 monorepo to v3.1176.0 ([#83](https://github.com/AntelopeJS/file-storage-s3/pull/83))
- **deps:** Update dependency @antelopejs/core to ~1.24.0 ([#85](https://github.com/AntelopeJS/file-storage-s3/pull/85))
- **deps:** Update non-major dependencies ([#87](https://github.com/AntelopeJS/file-storage-s3/pull/87))
- **deps:** Update dependency release-it to v21 ([#88](https://github.com/AntelopeJS/file-storage-s3/pull/88))
- **deps:** Update dependency @antelopejs/core to v1.24.12 ([#91](https://github.com/AntelopeJS/file-storage-s3/pull/91))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.10.16 ([#92](https://github.com/AntelopeJS/file-storage-s3/pull/92))
- **deps:** Update dependency @antelopejs/core to ~1.25.0 ([#94](https://github.com/AntelopeJS/file-storage-s3/pull/94))
- **deps:** Update dependency @antelopejs/core to v1.25.2 ([#95](https://github.com/AntelopeJS/file-storage-s3/pull/95))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.10.19 ([#93](https://github.com/AntelopeJS/file-storage-s3/pull/93))

### ❤️ Contributors

- Antony Rizzitelli

## v0.1.13

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.12...v0.1.13)

### 💅 Refactors

- Hold named storages in a ReadonlyMap built once in construct ([#76](https://github.com/AntelopeJS/file-storage-s3/pull/76))

### 📦 Build

- Roll out the trunk CI and tooling-configs 0.8.9 ([#70](https://github.com/AntelopeJS/file-storage-s3/pull/70))

### 🏡 Chore

- Adopt tooling-configs 0.10 ([#75](https://github.com/AntelopeJS/file-storage-s3/pull/75))

### ✅ Tests

- Run only the service-free suites on Windows ([#71](https://github.com/AntelopeJS/file-storage-s3/pull/71))

### 🤖 CI

- Re-sync the AntelopeJS pack for the release app ([#72](https://github.com/AntelopeJS/file-storage-s3/pull/72))
- Stop forwarding the retired RELEASE_GITHUB_TOKEN ([#74](https://github.com/AntelopeJS/file-storage-s3/pull/74))

### ❤️ Contributors

- Antony Rizzitelli

## v0.1.12

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.11...v0.1.12)

### 📖 Documentation

- **readme:** Adopt the AntelopeJS framework README style ([#64](https://github.com/AntelopeJS/file-storage-s3/pull/64))

### 📦 Build

- Move to @antelopejs/tooling-configs 0.8 and the three-tier CI ([#67](https://github.com/AntelopeJS/file-storage-s3/pull/67))

### 🏡 Chore

- **deps:** Move to tooling-configs 0.7 and cap @antelopejs ranges below the next minor ([#66](https://github.com/AntelopeJS/file-storage-s3/pull/66))

### 🤖 CI

- Run CI on Windows beside Linux ([#65](https://github.com/AntelopeJS/file-storage-s3/pull/65))

### ❤️ Contributors

- Antony Rizzitelli

## v0.1.11

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.10...v0.1.11)

### 🔥 Performance

- **ci:** Probe Moto health every second while it starts ([#56](https://github.com/AntelopeJS/file-storage-s3/pull/56))
- **build:** Skip the lib check in build, keep it in typecheck ([#57](https://github.com/AntelopeJS/file-storage-s3/pull/57))

### 🩹 Fixes

- **verify:** Cover the lifecycle call in index.ts and upload metadata in promotion.ts ([#58](https://github.com/AntelopeJS/file-storage-s3/pull/58))
- **storage:** Resolve only own keys of storages in getStorageConfig ([#59](https://github.com/AntelopeJS/file-storage-s3/pull/59))
- **metadata:** Reject a __proto__ metadata key instead of dropping it ([#60](https://github.com/AntelopeJS/file-storage-s3/pull/60))

### 📖 Documentation

- **readme:** Link the package to AntelopeJS and AntelopeJS DMS ([dc90fc5](https://github.com/AntelopeJS/file-storage-s3/commit/dc90fc5))

### 📦 Build

- **deps:** Bump @antelopejs packages to the 2026-11-06 releases ([#55](https://github.com/AntelopeJS/file-storage-s3/pull/55))
- **deps:** Bump @antelopejs/tooling-configs to 0.4.0 ([#61](https://github.com/AntelopeJS/file-storage-s3/pull/61))
- **deps:** Bump @antelopejs/tooling-configs to 0.5.0 ([#62](https://github.com/AntelopeJS/file-storage-s3/pull/62))
- **deps:** Bump @antelopejs/tooling-configs to 0.5.1 ([#63](https://github.com/AntelopeJS/file-storage-s3/pull/63))

### 🏡 Chore

- **verify:** Remove seeded runs from the verification skill ([#52](https://github.com/AntelopeJS/file-storage-s3/pull/52))
- **ci:** Remove the weekly mutation caller ([#53](https://github.com/AntelopeJS/file-storage-s3/pull/53))

### 🤖 CI

- Call ci-node.yml@v1 ([#54](https://github.com/AntelopeJS/file-storage-s3/pull/54))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.1.10

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.9...v0.1.10)

### 💅 Refactors

- Clean the repo with the guardrail pack ([#41](https://github.com/AntelopeJS/file-storage-s3/pull/41))
- Clear the residual ratchet findings ([#42](https://github.com/AntelopeJS/file-storage-s3/pull/42))

### 📖 Documentation

- **changelog:** Upgrade notes of file-storage-s3 0.1.9 ([#35](https://github.com/AntelopeJS/file-storage-s3/pull/35))
- **readme:** Use one Discord invite ([#46](https://github.com/AntelopeJS/file-storage-s3/pull/46))
- **github:** Send questions and ideas to Discord ([#47](https://github.com/AntelopeJS/file-storage-s3/pull/47))

### 🏡 Chore

- Adopt the guardrail pack from tooling-configs 0.2.0 ([#36](https://github.com/AntelopeJS/file-storage-s3/pull/36))
- Configure Renovate with the shared preset ([#37](https://github.com/AntelopeJS/file-storage-s3/pull/37))
- Land the cleanup campaign on main ([#50](https://github.com/AntelopeJS/file-storage-s3/pull/50))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.1.9

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.8...v0.1.9)

### Upgrade notes

- Implements `ReadFile` from `@antelopejs/interface-file-storage` 0.1.6 with one `GetObjectCommand` in the bucket the key's visibility routes to; the SDK body stream is returned as is with `ContentLength` and `ContentType`, and a missing object throws `FileNotFoundError` ([#33](https://github.com/AntelopeJS/file-storage-s3/pull/33)). The server needs network access to the S3 endpoint, not to a presigned URL.
- Implements `@antelopejs/interface-file-storage` `>=0.1.6 <0.2.0`. Upgrade it together with interface-file-storage 0.1.6: a provider without `readFile` (0.1.8 and older) fails to construct against it.

### 🚀 Enhancements

- Implement ReadFile with GetObject ([#33](https://github.com/AntelopeJS/file-storage-s3/pull/33))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.8

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.7...v0.1.8)

## v0.1.7

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.6...v0.1.7)

### 🚀 Enhancements

- Implement WriteFile with a conditional PutObject ([#32](https://github.com/AntelopeJS/file-storage-s3/pull/32))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.6

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.5...v0.1.6)

### 📖 Documentation

- Rewrite the README ([#29](https://github.com/AntelopeJS/file-storage-s3/pull/29))
- **agents:** Simplify repository guidance ([#30](https://github.com/AntelopeJS/file-storage-s3/pull/30))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.5

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.4...v0.1.5)

### 🩹 Fixes

- **presign:** Sign metadata headers regardless of key casing ([#25](https://github.com/AntelopeJS/file-storage-s3/pull/25))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.4

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.3...v0.1.4)

### 🚀 Enhancements

- **config:** Allow operators to assume private buckets ([#24](https://github.com/AntelopeJS/file-storage-s3/pull/24))

### 📖 Documentation

- Add public package readme ([#15](https://github.com/AntelopeJS/file-storage-s3/pull/15))

### 🏡 Chore

- Align community files with the organization defaults ([#17](https://github.com/AntelopeJS/file-storage-s3/pull/17))
- Remove .git-blame-ignore-revs ([#19](https://github.com/AntelopeJS/file-storage-s3/pull/19))

### 🤖 CI

- Harden specialized npm release workflow ([#16](https://github.com/AntelopeJS/file-storage-s3/pull/16))
- **release:** Release next from a dedicated branch and restore requireCommits ([#20](https://github.com/AntelopeJS/file-storage-s3/pull/20))
- **release:** Use the shared release workflow with compose services ([#21](https://github.com/AntelopeJS/file-storage-s3/pull/21))
- Start test services from the shared compose file ([#22](https://github.com/AntelopeJS/file-storage-s3/pull/22))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.3

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.2...v0.1.3)

### 🩹 Fixes

- **storage:** Add create-only uploads and streaming promotion ([#13](https://github.com/AntelopeJS/file-storage-s3/pull/13))

### 🏡 Chore

- Replace Biome with oxlint, oxfmt and Knip ([#11](https://github.com/AntelopeJS/file-storage-s3/pull/11))

### 🤖 CI

- Standardize npm releases ([#10](https://github.com/AntelopeJS/file-storage-s3/pull/10))
- Start moto for release tests ([#14](https://github.com/AntelopeJS/file-storage-s3/pull/14))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Thomas ([@Thomasims](http://github.com/Thomasims))

## v0.1.2

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.1...v0.1.2)

## v0.1.1

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.1.0...v0.1.1)

## v0.1.0

[compare changes](https://github.com/AntelopeJS/file-storage-s3/compare/v0.0.2...v0.1.0)

### 🚀 Enhancements

- Staging upload + file promotion ([#7](https://github.com/AntelopeJS/file-storage-s3/pull/7))

### 🏡 Chore

- Update dependencies ([e10ea02](https://github.com/AntelopeJS/file-storage-s3/commit/e10ea02))

### ❤️ Contributors

- Fabrice Cst <fabrice@altab.be>
- Antony Rizzitelli <upd4ting@gmail.com>

## v0.0.2

### 🩹 Fixes

- Visibility handling ([6542f42](https://github.com/AntelopeJS/file-storage-s3/commit/6542f42))
- The original file name is now properly sent/retreived ([#1](https://github.com/AntelopeJS/file-storage-s3/pull/1))
- Empty filename in return ([#2](https://github.com/AntelopeJS/file-storage-s3/pull/2))
- Typo in install command key ([8baf007](https://github.com/AntelopeJS/file-storage-s3/commit/8baf007))

### 💅 Refactors

- Metadata.filename and filename were coexisting ([#3](https://github.com/AntelopeJS/file-storage-s3/pull/3))

### 🏡 Chore

- Import ([f17bf1c](https://github.com/AntelopeJS/file-storage-s3/commit/f17bf1c))
- Remove dist ([431573c](https://github.com/AntelopeJS/file-storage-s3/commit/431573c))
- Lint ([9b6c6b2](https://github.com/AntelopeJS/file-storage-s3/commit/9b6c6b2))
- Use new ImplementInterface ([0e49c02](https://github.com/AntelopeJS/file-storage-s3/commit/0e49c02))
- Replicate ai agent config files (.agents/.claude) ([#4](https://github.com/AntelopeJS/file-storage-s3/pull/4))
- Remove ci publish adopt guidelines strict ts interface tests ([#5](https://github.com/AntelopeJS/file-storage-s3/pull/5))
- Simplify CI workflow triggers and update AGENTS.md ([bacb92f](https://github.com/AntelopeJS/file-storage-s3/commit/bacb92f))
- Migrate from eslint and prettier to biome ([#6](https://github.com/AntelopeJS/file-storage-s3/pull/6))
- Migrate from local beta interfaces to published @antelopejs packages ([44fd84b](https://github.com/AntelopeJS/file-storage-s3/commit/44fd84b))

### 🤖 CI

- Remove test:coverage step from CI workflow ([6eb2bb2](https://github.com/AntelopeJS/file-storage-s3/commit/6eb2bb2))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>
- Glastis ([@Glastis](http://github.com/Glastis))
