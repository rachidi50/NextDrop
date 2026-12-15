import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { env, SERVER_ROOT } from '../config/env.js';
import { DJ, Event } from '../models/index.js';
import { badRequest } from '../utils/errors.js';

export const UPLOAD_DIR = env.isTest ? path.join(os.tmpdir(), 'nextdrop-test-uploads') : path.join(SERVER_ROOT, 'uploads');
const SIZES = { avatar: [512, 512], logo: [512, 512], cover: [1600, 900] } as const;
export type ImageKind = keyof typeof SIZES;

/** Decodes and re-encodes every upload: proves it is an image, strips metadata and any embedded payload. */
export async function saveImage(buf: Buffer, kind: ImageKind): Promise<string> {
  const [w, h] = SIZES[kind];
  let out: Buffer;
  try {
    const img = sharp(buf, { limitInputPixels: 40_000_000 });
    const meta = await img.metadata();
    if (!['jpeg', 'png', 'webp', 'heif'].includes(meta.format ?? '')) throw new Error('format');
    out = await img.rotate().resize(w, h, { fit: kind === 'logo' ? 'inside' : 'cover', withoutEnlargement: kind === 'logo' }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw badRequest('BAD_IMAGE', 'Use a JPEG, PNG or WebP image');
  }
  if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) return toCloudinary(out, kind);
  const name = `${kind}-${crypto.randomUUID()}.webp`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), out);
  return `/uploads/${name}`;
}

/** Deletes images nobody uses any more. A copied event shares its cover with the original, so references are checked first. */
export async function dropImages(...urls: (string | null | undefined)[]) {
  for (const url of new Set(urls)) {
    if (!url) continue;
    try {
      if ((await Event.exists({ coverUrl: url })) || (await DJ.exists({ $or: [{ avatarUrl: url }, { logoUrl: url }] }))) continue;
      if (url.startsWith('/uploads/')) await fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true });
      else {
        const id = /\/(nextdrop\/[^.]+)\.\w+$/.exec(url)?.[1];
        if (id && env.CLOUDINARY_CLOUD_NAME) {
          const r = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/destroy`, { method: 'POST', body: signed({ public_id: id, invalidate: 'true' }), signal: AbortSignal.timeout(20_000) });
          if (!r.ok) throw new Error(`Cloudinary delete failed (${r.status})`);
        }
      }
    } catch (e) { console.error('Image not deleted', url, e); } // the new image is already saved: do not fail the request
  }
}

function signed(extra: Record<string, string>) {
  const params: Record<string, string> = { ...extra, timestamp: String(Math.floor(Date.now() / 1000)) };
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + env.CLOUDINARY_API_SECRET;
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.append(k, v);
  form.append('api_key', env.CLOUDINARY_API_KEY!);
  form.append('signature', crypto.createHash('sha1').update(toSign).digest('hex'));
  return form;
}
async function toCloudinary(buf: Buffer, kind: string) {
  const form = signed({ folder: `nextdrop/${kind}` });
  form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/webp' }), 'image.webp');
  const r = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`Cloudinary upload failed (${r.status})`);
  return ((await r.json()) as { secure_url: string }).secure_url;
}
