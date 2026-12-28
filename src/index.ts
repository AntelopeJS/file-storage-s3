import { S3Client } from "@aws-sdk/client-s3";
import { Logging } from "@antelopejs/interface-core/logging";
import { ImplementInterface } from "@antelopejs/interface-core";
import type { Visibility } from "@antelopejs/interface-file-storage";

import { assertDefaultPrivateBucket } from "./implementations/file-storage/private-bucket";
import { applyStagingLifecycleRule } from "./lifecycle";

export interface StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  attachmentPrivateBucket?: string;
  publicUrl?: string;
  defaultVisibility: Visibility;
  defaultUploadExpiration: number;
  defaultReadExpiration: number;
  /**
   * When set, a bucket lifecycle rule expiring objects under the staging
   * prefix after this many days is applied at bootstrap. Omit to manage the
   * rule as external infrastructure instead.
   */
  stagingExpirationDays?: number;
  /**
   * Replaces the public access block verification of the bucket that holds
   * private files, `attachmentPrivateBucket` or else `bucket`, for providers
   * that do not implement it or that reject authenticated writes when it is
   * enabled. The bucket is still refused when its ACL grants public
   * access or its policy status is reported public, but providers can
   * under-report both, so the operator stays responsible for keeping that
   * bucket private. Defaults to `false`.
   */
  assumePrivateBuckets?: boolean;
}

export interface Config {
  default: StorageConfig;
  storages?: Record<string, StorageConfig>;
}

const DefaultStorageKey = "default";

/** The parsed config: named storages are looked up by name only through a map. */
interface ParsedConfig {
  default: StorageConfig;
  storages: ReadonlyMap<string, StorageConfig>;
}

let moduleConfig: ParsedConfig | null = null;
const s3Clients: Map<string, S3Client> = new Map();

const ConnectionLimit = 10_000;
const InactivityLimit = 120_000;

function createS3Client(config: StorageConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestHandler: {
      connectionTimeout: ConnectionLimit,
      socketTimeout: InactivityLimit,
    },
  });
}

function ensureModuleConfig(): ParsedConfig {
  if (!moduleConfig) {
    throw new Error("Module config is not initialized");
  }
  return moduleConfig;
}

function getNamedStorageConfig(
  config: ParsedConfig,
  storage: string,
): StorageConfig {
  const namedStorage = config.storages.get(storage);
  if (namedStorage === undefined) {
    throw new Error(`Storage '${storage}' not found in configuration`);
  }
  return namedStorage;
}

export function getStorageConfig(storage?: string): StorageConfig {
  const config = ensureModuleConfig();
  if (!storage) {
    return config.default;
  }
  return getNamedStorageConfig(config, storage);
}

export function getS3Client(storage?: string): S3Client {
  const storageKey = storage ?? DefaultStorageKey;
  const existingClient = s3Clients.get(storageKey);
  if (existingClient) {
    return existingClient;
  }
  const config = getStorageConfig(storage);
  const client = createS3Client(config);
  s3Clients.set(storageKey, client);
  return client;
}

function destroyS3Clients(): void {
  for (const client of s3Clients.values()) {
    client.destroy();
  }
  s3Clients.clear();
}

interface StorageEntry {
  storage?: string;
  config: StorageConfig;
}

const StagingLifecycleErrorPrefix =
  "[file-storage-s3] Failed to apply staging lifecycle rule for bucket";

function parseConfig(config: Config): ParsedConfig {
  return {
    default: config.default,
    storages: new Map(Object.entries(config.storages ?? {})),
  };
}

function collectStorageEntries(config: ParsedConfig): StorageEntry[] {
  const entries: StorageEntry[] = [{ config: config.default }];
  for (const [storage, storageConfig] of config.storages) {
    entries.push({ storage, config: storageConfig });
  }
  return entries;
}

async function setupStagingLifecycleForEntry(
  entry: StorageEntry,
): Promise<void> {
  const expirationDays = entry.config.stagingExpirationDays;
  if (expirationDays === undefined || expirationDays <= 0) {
    return;
  }
  const { bucket: mainBucket, attachmentPrivateBucket } = entry.config;
  const buckets = new Set([mainBucket, attachmentPrivateBucket || mainBucket]);
  const client = getS3Client(entry.storage);
  await Promise.all(
    [...buckets].map(async (bucket) => {
      try {
        await applyStagingLifecycleRule(client, bucket, expirationDays);
      } catch (error: unknown) {
        Logging.Warn(StagingLifecycleErrorPrefix, bucket, error);
      }
    }),
  );
}

const AssumedPrivateBucketsWarning =
  "[file-storage-s3] Private bucket enforcement is operator-asserted (assumePrivateBuckets) for bucket";

const RefusedDefaultBucketWarning =
  "[file-storage-s3] Uploads that set no visibility are refused for bucket";

function privateBucketOf(config: StorageConfig): string | undefined {
  if (config.attachmentPrivateBucket) return config.attachmentPrivateBucket;
  return config.defaultVisibility === "private" ? config.bucket : undefined;
}

function collectAssumedPrivateBuckets(config: ParsedConfig): string[] {
  return collectStorageEntries(config).flatMap(({ config: storageConfig }) => {
    const bucket = privateBucketOf(storageConfig);
    return storageConfig.assumePrivateBuckets && bucket ? [bucket] : [];
  });
}

async function reportDefaultPrivateBucket(entry: StorageEntry): Promise<void> {
  const bucket = privateBucketOf(entry.config);
  if (entry.config.defaultVisibility !== "private" || !bucket) return;
  try {
    await assertDefaultPrivateBucket(
      getS3Client(entry.storage),
      bucket,
      entry.config.assumePrivateBuckets === true,
    );
  } catch (error: unknown) {
    Logging.Warn(RefusedDefaultBucketWarning, bucket, error);
  }
}

function warnAssumedPrivateBuckets(config: ParsedConfig): void {
  for (const bucket of collectAssumedPrivateBuckets(config)) {
    Logging.Warn(AssumedPrivateBucketsWarning, bucket);
  }
}

async function setupStagingLifecycles(config: ParsedConfig): Promise<void> {
  const entries = collectStorageEntries(config);
  await Promise.all(entries.map(setupStagingLifecycleForEntry));
}

export async function construct(config: Config): Promise<void> {
  const parsed = parseConfig(config);
  if (parsed.storages.has(DefaultStorageKey))
    throw new Error("Named storage 'default' is reserved");
  moduleConfig = parsed;
  warnAssumedPrivateBuckets(parsed);
  void Promise.all(
    collectStorageEntries(parsed).map(reportDefaultPrivateBucket),
  );
  await setupStagingLifecycles(parsed);
  const [fileStorageInterface, fileStorageImplementation] = await Promise.all([
    import("@antelopejs/interface-file-storage"),
    import("./implementations/file-storage"),
  ]);
  void ImplementInterface(fileStorageInterface, fileStorageImplementation);
}

export function start(): void {}

export function stop(): void {}

export function destroy(): void {
  destroyS3Clients();
  moduleConfig = null;
}
