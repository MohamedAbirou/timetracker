import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import crypto from "crypto";
import path from "path";
import { env } from "../config/env";

const configuredBucket = env.AWS_S3_BUCKET || env.AWS_BUCKET_NAME;
const configuredEndpoint = env.AWS_ENDPOINT?.trim() || undefined;
const configuredEndpointUrl = configuredEndpoint
  ? new URL(configuredEndpoint)
  : undefined;

function createS3Client(endpoint?: string) {
  return new S3Client({
    region: process.env.AWS_REGION || "us-east-1",
    endpoint,
    forcePathStyle: Boolean(endpoint),
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
  });
}

const defaultS3 = createS3Client(configuredEndpoint);

type StorageLocation = {
  bucket: string;
  key: string;
  endpoint?: string;
};

function normalizeKey(key: string): string {
  return decodeURIComponent(key).replace(/^\/+/, "");
}

function parseAwsUrl(url: URL): StorageLocation | null {
  const host = url.hostname;
  const pathKey = normalizeKey(url.pathname);

  const virtualHostedMatch = host.match(
    /^(.+)\.s3(?:[.-]([a-z0-9-]+))?\.amazonaws\.com$/i,
  );
  if (virtualHostedMatch) {
    return {
      bucket: virtualHostedMatch[1],
      key: pathKey,
    };
  }

  const pathHostedMatch = host.match(
    /^s3(?:[.-]([a-z0-9-]+))?\.amazonaws\.com$/i,
  );
  if (pathHostedMatch) {
    const [bucket, ...segments] = pathKey.split("/");
    if (!bucket || segments.length === 0) {
      return null;
    }

    return {
      bucket,
      key: normalizeKey(segments.join("/")),
    };
  }

  return null;
}

function parseConfiguredEndpointUrl(url: URL): StorageLocation | null {
  if (!configuredEndpointUrl) {
    return null;
  }

  const endpointHost = configuredEndpointUrl.hostname;
  const pathKey = normalizeKey(url.pathname);

  if (url.hostname === endpointHost) {
    const [bucket, ...segments] = pathKey.split("/");
    if (!bucket || segments.length === 0) {
      return null;
    }

    return {
      bucket,
      key: normalizeKey(segments.join("/")),
      endpoint: configuredEndpoint,
    };
  }

  const suffix = `.${endpointHost}`;
  if (url.hostname.endsWith(suffix)) {
    return {
      bucket: url.hostname.slice(0, -suffix.length),
      key: pathKey,
      endpoint: configuredEndpoint,
    };
  }

  return null;
}

function resolveStorageLocation(keyOrUrl: string): StorageLocation {
  try {
    const url = new URL(keyOrUrl);

    const configuredMatch = parseConfiguredEndpointUrl(url);
    if (configuredMatch) {
      return configuredMatch;
    }

    const awsMatch = parseAwsUrl(url);
    if (awsMatch) {
      return awsMatch;
    }

    if (configuredBucket) {
      return {
        bucket: configuredBucket,
        key: normalizeKey(url.pathname),
        endpoint: configuredEndpoint,
      };
    }
  } catch {
    // Treat as raw object key.
  }

  if (!configuredBucket) {
    throw new Error("AWS_S3_BUCKET or AWS_BUCKET_NAME must be configured");
  }

  return {
    bucket: configuredBucket,
    key: normalizeKey(keyOrUrl),
    endpoint: configuredEndpoint,
  };
}

function buildObjectUrl(bucket: string, key: string): string {
  if (configuredEndpointUrl) {
    const origin = configuredEndpointUrl.origin.replace(/\/$/, "");
    return `${origin}/${bucket}/${key}`;
  }

  return `https://${bucket}.s3.${env.AWS_REGION}.amazonaws.com/${key}`;
}

/**
 * Upload a file buffer to S3 and return the object key and public URL.
 */
export async function uploadToS3(
  buffer: Buffer,
  originalName: string,
  folder: string,
  contentType: string,
): Promise<{ key: string; url: string }> {
  const ext = path.extname(originalName) || ".png";
  const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;
  const key = `${folder}/${uniqueName}`;

  if (!configuredBucket) {
    throw new Error("AWS_S3_BUCKET or AWS_BUCKET_NAME must be configured");
  }

  await defaultS3.send(
    new PutObjectCommand({
      Bucket: configuredBucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  const url = buildObjectUrl(configuredBucket, key);
  return { key, url };
}

/**
 * Generate a presigned URL for viewing a private object from a raw key or
 * a stored full object URL.
 */
export async function getPresignedViewUrl(
  keyOrUrl: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const { bucket, key, endpoint } = resolveStorageLocation(keyOrUrl);
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
  });

  return getSignedUrl(createS3Client(endpoint), command, {
    expiresIn: expiresInSeconds,
  });
}

/**
 * Extract S3 key from a full S3 URL.
 */
export function extractS3Key(url: string): string {
  return resolveStorageLocation(url).key;
}
