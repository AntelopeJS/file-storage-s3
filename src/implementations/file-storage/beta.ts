import { extname } from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  type HeadObjectCommandOutput,
  PutObjectCommand,
  type S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import {
  type FileMetadata,
  FileNotFoundError,
  FileConflictError,
  isStagedKey,
  type PresignedReadResponse,
  type PresignedUploadResponse,
  type PromoteFileResponse,
  type ReadFileResponse,
  STAGING_PREFIX,
  stripStagingPrefix,
  toStagedKey,
  type UploadConstraints,
  type UploadRequest,
  UploadValidationError,
  type Visibility,
  type WriteFileResponse,
} from "@antelopejs/interface-file-storage";

import { hasStatusCode, isNotFoundError } from "./errors";
import {
  decodeMetadataValues,
  encodeMetadataValues,
  normalizeMetadataKeys,
} from "./metadata";
import {
  assertDefaultPrivateBucket,
  assertPrivateBucket,
} from "./private-bucket";
import { promote, uploadMetadata } from "./promotion";
import { getS3Client, getStorageConfig, type StorageConfig } from "../../index";

const DefaultMimetype = "application/octet-stream";
const KeySeparator = "/";
const PathTrimRegex = /^\/|\/$/g;
const MetadataHeaderPrefix = "x-amz-meta-";
const VisibilityKeyPrefix = "__visibility__/";
const PrivateKeyPrefix = `${VisibilityKeyPrefix}private/`;
const PublicKeyPrefix = `${VisibilityKeyPrefix}public/`;
const MillisecondsPerSecond = 1000;
const CreateOnlyCondition = "*";
const BodyChecksumHeaders = [
  "x-amz-checksum-crc32",
  "x-amz-sdk-checksum-algorithm",
];

/**
 * The visibility a new key names. A file private by default gets a name only
 * when it goes to another bucket than `bucket`, so a stored key without one
 * always belongs to `bucket`.
 */
function visibilityInKey(
  request: UploadRequest,
  config: StorageConfig,
): Visibility | undefined {
  if (request.visibility) return request.visibility;
  const { bucket, attachmentPrivateBucket } = config;
  return config.defaultVisibility === "private" &&
    (attachmentPrivateBucket || bucket) !== bucket
    ? "private"
    : undefined;
}

function generateResourceKey(
  request: UploadRequest,
  config: StorageConfig,
): string {
  const fileExtension = extname(request.filename);
  const resourceId = randomUUID();
  const pathPrefix = normalizePathPrefix(request.path);
  const generatedKey = `${pathPrefix}${resourceId}${fileExtension}`;
  const visibility = visibilityInKey(request, config);
  const baseKey = visibility
    ? `${VisibilityKeyPrefix}${visibility}/${generatedKey}`
    : generatedKey;
  return request.staging ? toStagedKey(baseKey) : baseKey;
}

function keyWithoutStaging(resourceKey: string): string {
  return isStagedKey(resourceKey)
    ? resourceKey.slice(STAGING_PREFIX.length)
    : resourceKey;
}

function visibilityForKey(
  resourceKey: string,
  config: StorageConfig,
): Visibility {
  const key = keyWithoutStaging(resourceKey);
  if (key.startsWith(PrivateKeyPrefix)) return "private";
  if (key.startsWith(PublicKeyPrefix)) return "public";
  return config.defaultVisibility;
}

function locateBucket(resourceKey: string, config: StorageConfig): string {
  if (!keyWithoutStaging(resourceKey).startsWith(PrivateKeyPrefix))
    return config.bucket;
  if (!config.attachmentPrivateBucket)
    throw new Error(
      "attachmentPrivateBucket is required for private overrides",
    );
  return config.attachmentPrivateBucket;
}

async function bucketForKey(
  resourceKey: string,
  config: StorageConfig,
  client: S3Client,
): Promise<string> {
  const bucket = locateBucket(resourceKey, config);
  if (keyWithoutStaging(resourceKey).startsWith(PrivateKeyPrefix)) {
    const verify =
      config.defaultVisibility === "private"
        ? assertDefaultPrivateBucket
        : assertPrivateBucket;
    await verify(client, bucket, config.assumePrivateBuckets === true);
  }
  return bucket;
}

async function bucketForUpload(
  request: UploadRequest,
  resourceKey: string,
  config: StorageConfig,
  client: S3Client,
): Promise<string> {
  const bucket = locateBucket(resourceKey, config);
  if ((request.visibility ?? config.defaultVisibility) === "private") {
    const verify = request.visibility
      ? assertPrivateBucket
      : assertDefaultPrivateBucket;
    await verify(client, bucket, config.assumePrivateBuckets === true);
  }
  return bucket;
}

function normalizePathPrefix(path?: string): string {
  if (!path) {
    return "";
  }
  const normalizedPath = path.replace(PathTrimRegex, "");
  if (!normalizedPath) {
    return "";
  }
  return `${normalizedPath}/`;
}

function validateUploadRequest(
  request: UploadRequest,
  constraints?: UploadConstraints,
): void {
  if (!Number.isSafeInteger(request.size) || request.size < 0) {
    throw new UploadValidationError(
      `File size ${String(request.size)} is not a whole number of bytes`,
      "SIZE_EXCEEDED",
    );
  }

  const maxSize = constraints?.maxSize;
  if (maxSize !== undefined && request.size > maxSize) {
    throw new UploadValidationError(
      `File size ${request.size} exceeds maximum allowed size ${maxSize}`,
      "SIZE_EXCEEDED",
    );
  }

  const allowedMimetypes = constraints?.allowedMimetypes;
  if (!allowedMimetypes || allowedMimetypes.length === 0) {
    return;
  }
  if (allowedMimetypes.includes(request.mimetype)) {
    return;
  }
  throw new UploadValidationError(
    `MIME type '${request.mimetype}' is not allowed. Allowed types: ${allowedMimetypes.join(", ")}`,
    "MIMETYPE_NOT_ALLOWED",
  );
}

function buildMetadata(request: UploadRequest): Record<string, string> {
  return uploadMetadata(
    encodeMetadataValues({
      filename: request.filename,
      ...normalizeMetadataKeys(request.metadata),
    }),
  );
}

function buildMetadataHeaders(
  metadata: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [
      `${MetadataHeaderPrefix}${key}`,
      value,
    ]),
  );
}

function buildUploadHeaders(
  request: UploadRequest,
  metadata: Record<string, string>,
): PresignedUploadResponse["headers"] {
  return {
    "Content-Type": request.mimetype,
    "Content-Length": String(request.size),
    "If-None-Match": CreateOnlyCondition,
    ...buildMetadataHeaders(metadata),
  };
}

function buildUnhoistableHeaders(
  metadata: Record<string, string>,
): Set<string> {
  return new Set([
    ...Object.keys(metadata).map((key) => `${MetadataHeaderPrefix}${key}`),
    ...BodyChecksumHeaders,
  ]);
}

function encodeKey(resourceKey: string): string {
  return resourceKey
    .split(KeySeparator)
    .map(encodeURIComponent)
    .join(KeySeparator);
}

function buildPublicReadUrl(
  resourceKey: string,
  config: StorageConfig,
): string | undefined {
  if (visibilityForKey(resourceKey, config) !== "public") return undefined;
  const publicUrl = config.publicUrl;
  if (!publicUrl) return undefined;
  return `${publicUrl.replace(/\/$/, "")}/${encodeKey(resourceKey)}`;
}

function isErrorLike(error: unknown): error is object {
  if (typeof error !== "object" || !error) {
    return false;
  }
  const hasName = "name" in error && typeof error.name === "string";
  const hasMetadata =
    "$metadata" in error &&
    typeof error.$metadata === "object" &&
    error.$metadata !== null;
  return hasName || hasMetadata;
}

function mapHeadObjectToFileMetadata(
  response: HeadObjectCommandOutput,
  resourceKey: string,
): FileMetadata {
  const metadata = response.Metadata && decodeMetadataValues(response.Metadata);
  const fileMetadata: FileMetadata = {
    filename: metadata?.filename ?? "",
    resourceKey,
    size: response.ContentLength ?? 0,
    mimetype: response.ContentType ?? DefaultMimetype,
    lastModified: response.LastModified?.getTime() ?? Date.now(),
  };
  if (metadata) {
    fileMetadata.metadata = metadata;
  }
  return fileMetadata;
}

function buildCopySource(bucket: string, sourceKey: string): string {
  return `${bucket}/${encodeKey(sourceKey)}`;
}

export namespace internal {
  export const promoteFile = async (
    resourceKey: string,
    storage?: string,
  ): Promise<PromoteFileResponse> => {
    if (!isStagedKey(resourceKey)) return { resourceKey };
    const destinationKey = stripStagingPrefix(resourceKey);
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const bucket = await bucketForKey(resourceKey, config, client);
    if (bucket !== (await bucketForKey(destinationKey, config, client))) {
      throw new FileConflictError(destinationKey);
    }
    await promote({ client, bucket, sourceKey: resourceKey, destinationKey });
    return { resourceKey: destinationKey };
  };

  export const createUploadUrl = async (
    request: UploadRequest,
    constraints?: UploadConstraints,
    storage?: string,
  ): Promise<PresignedUploadResponse> => {
    validateUploadRequest(request, constraints);

    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const resourceKey = generateResourceKey(request, config);
    const metadata = buildMetadata(request);
    const bucket = await bucketForUpload(request, resourceKey, config, client);

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: resourceKey,
      ContentType: request.mimetype,
      ContentLength: request.size,
      Metadata: metadata,
      IfNoneMatch: CreateOnlyCondition,
    });

    const expiresIn = config.defaultUploadExpiration;
    const uploadUrl = await getSignedUrl(client, command, {
      expiresIn,
      signableHeaders: new Set(["content-type"]),
      unhoistableHeaders: buildUnhoistableHeaders(metadata),
      unsignableHeaders: new Set(BodyChecksumHeaders),
    });

    return {
      uploadUrl,
      resourceKey,
      expiresAt: Date.now() + expiresIn * MillisecondsPerSecond,
      headers: buildUploadHeaders(request, metadata),
    };
  };

  export const writeFile = async (
    request: UploadRequest,
    body: Uint8Array,
    constraints?: UploadConstraints,
    storage?: string,
  ): Promise<WriteFileResponse> => {
    validateUploadRequest(request, constraints);
    if (body.byteLength !== request.size)
      throw new UploadValidationError(
        `Body size ${body.byteLength} differs from the declared size ${request.size}`,
        "SIZE_EXCEEDED",
      );
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const resourceKey = generateResourceKey(request, config);
    const bucket = await bucketForUpload(request, resourceKey, config, client);
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: resourceKey,
          Body: body,
          ContentType: request.mimetype,
          ContentLength: request.size,
          Metadata: buildMetadata(request),
          IfNoneMatch: CreateOnlyCondition,
        }),
      );
    } catch (error: unknown) {
      if (!isErrorLike(error) || !hasStatusCode(error, 412)) throw error;
      const isRetryAnswer =
        error instanceof S3ServiceException &&
        (error.$metadata.attempts ?? 1) > 1;
      if (!isRetryAnswer) throw new FileConflictError(resourceKey);
    }
    return { resourceKey };
  };

  export const createReadUrl = async (
    resourceKey: string,
    expiresIn?: number,
    storage?: string,
  ): Promise<PresignedReadResponse> => {
    const config = getStorageConfig(storage);
    const publicReadUrl = buildPublicReadUrl(resourceKey, config);
    if (publicReadUrl !== undefined) {
      return { url: publicReadUrl };
    }

    const client = getS3Client(storage);
    const bucket = await bucketForKey(resourceKey, config, client);
    const effectiveExpiresIn = expiresIn ?? config.defaultReadExpiration;
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: resourceKey,
    });

    const url = await getSignedUrl(client, command, {
      expiresIn: effectiveExpiresIn,
    });

    return {
      url,
      expiresAt: Date.now() + effectiveExpiresIn * MillisecondsPerSecond,
    };
  };

  export const readFile = async (
    resourceKey: string,
    storage?: string,
  ): Promise<ReadFileResponse> => {
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const bucket = await bucketForKey(resourceKey, config, client);
    try {
      const response = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: resourceKey }),
      );
      const body = response.Body;
      if (!(body instanceof Readable))
        throw new Error("ReadFile requires a readable body");
      return {
        body,
        size: response.ContentLength ?? 0,
        mimetype: response.ContentType ?? DefaultMimetype,
      };
    } catch (error: unknown) {
      if (isErrorLike(error) && isNotFoundError(error))
        throw new FileNotFoundError(resourceKey);
      throw error;
    }
  };

  export const deleteFile = async (
    resourceKey: string,
    storage?: string,
  ): Promise<void> => {
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const bucket = await bucketForKey(resourceKey, config, client);

    const command = new DeleteObjectCommand({
      Bucket: bucket,
      Key: resourceKey,
    });

    await client.send(command);
  };

  export const fileExists = async (
    resourceKey: string,
    storage?: string,
  ): Promise<boolean> => {
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const bucket = await bucketForKey(resourceKey, config, client);

    try {
      const command = new HeadObjectCommand({
        Bucket: bucket,
        Key: resourceKey,
      });

      await client.send(command);
      return true;
    } catch (error: unknown) {
      if (isErrorLike(error) && isNotFoundError(error)) {
        return false;
      }
      throw error;
    }
  };

  export const getFileMetadata = async (
    resourceKey: string,
    storage?: string,
  ): Promise<FileMetadata> => {
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const bucket = await bucketForKey(resourceKey, config, client);

    try {
      const command = new HeadObjectCommand({
        Bucket: bucket,
        Key: resourceKey,
      });

      const response = await client.send(command);
      return mapHeadObjectToFileMetadata(response, resourceKey);
    } catch (error: unknown) {
      if (isErrorLike(error) && isNotFoundError(error)) {
        throw new FileNotFoundError(resourceKey);
      }
      throw error;
    }
  };

  export const moveFile = async (
    sourceKey: string,
    destKey: string,
    storage?: string,
  ): Promise<void> => {
    if (sourceKey === destKey) {
      return;
    }
    const client = getS3Client(storage);
    const config = getStorageConfig(storage);
    const sourceBucket = await bucketForKey(sourceKey, config, client);
    const destinationBucket = await bucketForKey(destKey, config, client);
    if (sourceBucket !== destinationBucket) {
      if (!(await fileExists(sourceKey, storage))) return;
      throw new Error("Cannot move a file across visibility boundaries");
    }

    try {
      await client.send(
        new CopyObjectCommand({
          Bucket: destinationBucket,
          Key: destKey,
          CopySource: buildCopySource(sourceBucket, sourceKey),
        }),
      );
    } catch (error: unknown) {
      if (isErrorLike(error) && isNotFoundError(error)) {
        return;
      }
      throw error;
    }

    await client.send(
      new DeleteObjectCommand({ Bucket: sourceBucket, Key: sourceKey }),
    );
  };
}
