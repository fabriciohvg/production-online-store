import { randomUUID } from 'node:crypto';
import {
  IMAGE_CONTENT_TYPES,
  MAX_IMAGE_BYTES,
  type PresignedUpload,
  type PresignUpload,
} from '@shop/contracts';
import { ValidationError } from '../../lib/errors.ts';
import type { Storage } from '../../lib/storage.ts';

const EXPIRES_IN_SECONDS = 300;
const EXTENSION = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
const UPLOAD_KEY = /^products\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export async function presignImageUpload(
  storage: Storage,
  input: PresignUpload,
): Promise<PresignedUpload> {
  // The server picks the key, so an upload can never overwrite another object.
  const key = `products/${randomUUID()}.${EXTENSION[input.contentType]}`;
  return {
    key,
    url: await storage.presignPut(key, input.contentType, input.contentLength, EXPIRES_IN_SECONDS),
    publicUrl: storage.publicUrl(key),
    expiresInSeconds: EXPIRES_IN_SECONDS,
  };
}

/** Checks the stored object before a product points at it, because the browser did the upload. */
export async function assertUploadedImage(storage: Storage, key: string): Promise<void> {
  const object = UPLOAD_KEY.test(key) ? await storage.head(key) : null;
  const valid =
    object !== null &&
    object.contentLength <= MAX_IMAGE_BYTES &&
    (IMAGE_CONTENT_TYPES as readonly string[]).includes(object.contentType);
  if (!valid) {
    throw new ValidationError([
      { field: 'imageKey', code: 'upload', message: 'does not point to an uploaded image' },
    ]);
  }
}
