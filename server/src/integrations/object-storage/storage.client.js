// Cloudflare R2 (S3-compatible) — presigned PUT only. Per CLAUDE.md, photo
// bytes never go through Express: a client asks field-report.service.js
// for a presigned URL, uploads directly to R2 with it, then submits the
// field report referencing the resulting key. This file is the only
// place the R2 SDK is touched.
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

let client = null;
let warned = false;

// Lazily constructed for the same reason fcm.client.js lazily imports
// firebase-admin: keeps the server bootable before R2 credentials exist,
// and every other module testable without them.
function getClient() {
  if (client) return client;
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    if (!warned) {
      logger.warn("R2 credentials not fully set — object storage disabled");
      warned = true;
    }
    return null;
  }

  client = new S3Client({
    region: "auto",
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
  return client;
}

const ALLOWED_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// key is server-generated (never client-supplied) so a caller can't PUT
// over another report's photo or path-traverse the bucket with a crafted
// key — same reasoning as client_report_id being a client-generated UUID
// but the storage key never being.
export function buildPhotoKey(reporterId, contentType) {
  const ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  return `field-reports/${reporterId}/${crypto.randomUUID()}.${ext}`;
}

// Returns null if R2 isn't configured — callers (field-report.service.js)
// turn that into a 503 rather than letting this throw and 500 the request.
export async function createPresignedUploadUrl({ key, contentType }) {
  const s3 = getClient();
  if (!s3) return null;
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    throw new Error(`Unsupported content type: ${contentType}`);
  }

  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: key,
    ContentType: contentType,
  });

  // 5 minutes — long enough for a mobile client on a weak connection to
  // start the PUT after asking for the URL, short enough that a leaked
  // URL isn't useful for long.
  const url = await getSignedUrl(s3, command, { expiresIn: 300 });
  return url;
}

export async function createPresignedDownloadUrl(key) {
  const s3 = getClient();
  if (!s3) return null;
  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: key,
  });
  return getSignedUrl(s3, command, { expiresIn: 300 });
}

export { ALLOWED_CONTENT_TYPES };
