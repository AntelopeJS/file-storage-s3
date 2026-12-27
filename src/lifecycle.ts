import { STAGING_PREFIX } from "@antelopejs/interface-file-storage";
import {
  GetBucketLifecycleConfigurationCommand,
  type GetBucketLifecycleConfigurationCommandOutput,
  type LifecycleRule,
  PutBucketLifecycleConfigurationCommand,
  type S3Client,
} from "@aws-sdk/client-s3";

const StagingLifecycleRuleId = "antelopejs-staging-expiration";
const NoLifecycleConfigErrorName = "NoSuchLifecycleConfiguration";
const EnabledStatus = "Enabled";

type ExistingConfiguration = Pick<
  GetBucketLifecycleConfigurationCommandOutput,
  "Rules" | "TransitionDefaultMinimumObjectSize"
>;

interface NoLifecycleConfigError {
  name: typeof NoLifecycleConfigErrorName;
}

function isNoLifecycleConfigError(
  error: unknown,
): error is NoLifecycleConfigError {
  if (typeof error !== "object" || !error) {
    return false;
  }
  return "name" in error && error.name === NoLifecycleConfigErrorName;
}

async function getExistingConfiguration(
  client: S3Client,
  bucket: string,
): Promise<ExistingConfiguration> {
  try {
    return await client.send(
      new GetBucketLifecycleConfigurationCommand({ Bucket: bucket }),
    );
  } catch (error: unknown) {
    if (isNoLifecycleConfigError(error)) {
      return {};
    }
    throw error;
  }
}

function buildStagingRule(expirationDays: number): LifecycleRule {
  return {
    ID: StagingLifecycleRuleId,
    Status: EnabledStatus,
    Filter: { Prefix: STAGING_PREFIX },
    Expiration: { Days: expirationDays },
  };
}

export async function applyStagingLifecycleRule(
  client: S3Client,
  bucket: string,
  expirationDays: number,
): Promise<void> {
  const { Rules = [], TransitionDefaultMinimumObjectSize } =
    await getExistingConfiguration(client, bucket);
  const otherRules = Rules.filter((rule) => rule.ID !== StagingLifecycleRuleId);
  await client.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket: bucket,
      TransitionDefaultMinimumObjectSize,
      LifecycleConfiguration: {
        Rules: [...otherRules, buildStagingRule(expirationDays)],
      },
    }),
  );
}
