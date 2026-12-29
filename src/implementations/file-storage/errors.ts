const NotFoundStatusCode = 404;
const MissingBucketErrorName = "NoSuchBucket";

function isPropertyHolder(value: unknown): value is object {
  return (
    (typeof value === "object" && value !== null) || typeof value === "function"
  );
}

export interface NamedError<Name extends string> {
  name: Name;
}

export interface StatusCodeError<StatusCode extends number> {
  $metadata: { httpStatusCode: StatusCode };
}

export function hasName<Name extends string>(
  error: unknown,
  name: Name,
): error is NamedError<Name> {
  return isPropertyHolder(error) && "name" in error && error.name === name;
}

export function hasStatusCode<StatusCode extends number>(
  error: unknown,
  statusCode: StatusCode,
): error is StatusCodeError<StatusCode> {
  if (!isPropertyHolder(error) || !("$metadata" in error)) return false;
  const metadata = error.$metadata;
  return (
    isPropertyHolder(metadata) &&
    "httpStatusCode" in metadata &&
    metadata.httpStatusCode === statusCode
  );
}

export function isNotFoundError(
  error: unknown,
): error is
  | NamedError<"NotFound">
  | StatusCodeError<typeof NotFoundStatusCode> {
  if (hasName(error, MissingBucketErrorName)) return false;
  return hasName(error, "NotFound") || hasStatusCode(error, NotFoundStatusCode);
}
