import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Config } from '../config.ts';

type StorageConfig = Pick<
  Config,
  | 'STORAGE_ENDPOINT'
  | 'STORAGE_PUBLIC_ENDPOINT'
  | 'STORAGE_BUCKET'
  | 'STORAGE_ACCESS_KEY'
  | 'STORAGE_SECRET_KEY'
>;

export type Storage = ReturnType<typeof createStorage>;

export function createStorage(config: StorageConfig) {
  const Bucket = config.STORAGE_BUCKET;
  const clientFor = (endpoint: string) =>
    new S3Client({
      endpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: config.STORAGE_ACCESS_KEY,
        secretAccessKey: config.STORAGE_SECRET_KEY,
      },
    });
  const internal = clientFor(config.STORAGE_ENDPOINT);
  // The host is part of the signature, so URLs for the browser are signed for the public host.
  const signer = clientFor(config.STORAGE_PUBLIC_ENDPOINT);

  return {
    publicUrl: (key: string) => `${config.STORAGE_PUBLIC_ENDPOINT}/${Bucket}/${key}`,

    async ensureBucket() {
      try {
        await internal.send(new HeadBucketCommand({ Bucket }));
      } catch {
        try {
          await internal.send(new CreateBucketCommand({ Bucket }));
        } catch (error) {
          // Another process may have created it between the two calls.
          const name = (error as Error).name;
          if (name !== 'BucketAlreadyExists' && name !== 'BucketAlreadyOwnedByYou') throw error;
        }
      }
    },

    async put(key: string, body: Buffer, contentType: string) {
      await internal.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    },

    /** Type and length are signed: storage rejects an upload whose headers differ. */
    presignPut(key: string, contentType: string, contentLength: number, expiresIn: number) {
      return getSignedUrl(
        signer,
        new PutObjectCommand({
          Bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: contentLength,
        }),
        { expiresIn, signableHeaders: new Set(['host', 'content-type', 'content-length']) },
      );
    },

    async head(key: string): Promise<{ contentType: string; contentLength: number } | null> {
      try {
        const head = await internal.send(new HeadObjectCommand({ Bucket, Key: key }));
        return { contentType: head.ContentType ?? '', contentLength: head.ContentLength ?? 0 };
      } catch (error) {
        if (
          (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404
        )
          return null;
        throw error;
      }
    },

    destroy() {
      internal.destroy();
      signer.destroy();
    },
  };
}
