import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, DB_PATH } from './db.ts';

// Co-locate disk uploads with DATABASE_PATH (or UPLOADS_DIR override) so persistent mounts store both
export const DATA_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.cwd(), process.env.UPLOADS_DIR)
  : path.dirname(DB_PATH);
export const RECEIPTS_DIR = path.resolve(DATA_DIR, 'uploads', 'receipts');
export const QR_DIR = path.resolve(DATA_DIR, 'uploads', 'qr');
export const BRANDING_DIR = path.resolve(DATA_DIR, 'uploads', 'branding');

fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
fs.mkdirSync(QR_DIR, { recursive: true });
fs.mkdirSync(BRANDING_DIR, { recursive: true });

export type UploadCategory = 'receipts' | 'qr' | 'branding';

function getCategoryDir(category: UploadCategory): string {
  if (category === 'qr') return QR_DIR;
  if (category === 'branding') return BRANDING_DIR;
  return RECEIPTS_DIR;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

interface ValidatedImage {
  buffer: Buffer;
  ext: 'png' | 'jpg' | 'webp';
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}

function detectImageTypeFromMagicBytes(
  buf: Buffer
): { ext: 'png' | 'jpg' | 'webp'; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // WebP: RIFF .... WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

export function validateDataUrlImage(dataUrl: string): ValidatedImage {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('Only PNG, JPEG, or WebP images are supported.');
  }

  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be 5 MB or smaller.');
  }

  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    throw new Error('Invalid or corrupted image file. Please upload a real PNG, JPEG, or WebP image.');
  }

  return { buffer, ext: detected.ext, mimeType: detected.mimeType };
}

export function saveUploadedImage(category: UploadCategory, dataUrl: string): { filename: string; mimeType: string } {
  const validated = validateDataUrlImage(dataUrl);
  const targetDir = getCategoryDir(category);
  fs.mkdirSync(targetDir, { recursive: true });

  const filename = `${category}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}.${validated.ext}`;
  const resolved = path.resolve(targetDir, filename);
  if (!resolved.startsWith(targetDir + path.sep)) {
    throw new Error('Invalid upload target path.');
  }

  fs.writeFileSync(resolved, validated.buffer);
  return { filename, mimeType: validated.mimeType };
}

export function readConfinedImage(
  category: UploadCategory,
  filename: string
): { buffer: Buffer; mimeType: string } | null {
  const safeName = path.basename(String(filename || '').trim());
  if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
    return null;
  }
  const baseDir = getCategoryDir(category);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const buffer = fs.readFileSync(resolved);
  const detected = detectImageTypeFromMagicBytes(buffer);
  return {
    buffer,
    mimeType: detected?.mimeType || 'application/octet-stream',
  };
}

export interface StoredBrandingAssetRecord {
  slot: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  buffer: Buffer;
  updatedAt: string;
}

/**
 * Validates and persists a branding image durably inside SQLite (`branding_assets`)
 * and mirrors it onto the uploads directory so it survives refreshes, restarts, and redeploys.
 * Throws before mutating anything if the file is invalid so existing logos remain intact.
 */
export function saveBrandingAsset(
  slot: string,
  dataUrl: string,
  actor: { adminId?: number | null; adminName: string }
): { filename: string; mimeType: string; byteSize: number; sha256: string; updatedAt: string } {
  const validated = validateDataUrlImage(dataUrl);
  const sha256 = crypto.createHash('sha256').update(validated.buffer).digest('hex');
  const filename = `branding_${slot}_${Date.now()}_${sha256.slice(0, 8)}.${validated.ext}`;
  const updatedAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO branding_assets (
       slot, filename, mime_type, byte_size, sha256, data, updated_by_admin_id, updated_by, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(slot) DO UPDATE SET
       filename = excluded.filename,
       mime_type = excluded.mime_type,
       byte_size = excluded.byte_size,
       sha256 = excluded.sha256,
       data = excluded.data,
       updated_by_admin_id = excluded.updated_by_admin_id,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  ).run(
    slot,
    filename,
    validated.mimeType,
    validated.buffer.length,
    sha256,
    validated.buffer,
    actor.adminId ?? null,
    actor.adminName,
    updatedAt
  );

  // Best-effort disk mirror alongside DATABASE_PATH
  try {
    fs.mkdirSync(BRANDING_DIR, { recursive: true });
    const resolved = path.resolve(BRANDING_DIR, filename);
    if (resolved.startsWith(BRANDING_DIR + path.sep)) {
      fs.writeFileSync(resolved, validated.buffer);
    }
  } catch {
    // SQLite BLOB remains the authoritative durable store even if disk mirror is unavailable
  }

  return {
    filename,
    mimeType: validated.mimeType,
    byteSize: validated.buffer.length,
    sha256,
    updatedAt,
  };
}

/**
 * Reads a branding asset from durable SQLite storage first, falling back to legacy disk files
 * and auto-backfilling them into SQLite so pre-existing uploads remain durable after restart.
 */
export function readBrandingAsset(
  slot: string,
  fallbackFilename?: string | null
): StoredBrandingAssetRecord | null {
  const row = db
    .prepare(
      `SELECT slot, filename, mime_type, byte_size, sha256, data, updated_at
       FROM branding_assets
       WHERE slot = ?`
    )
    .get(slot) as
    | {
        slot: string;
        filename: string;
        mime_type: string;
        byte_size: number;
        sha256: string;
        data: Buffer;
        updated_at: string;
      }
    | undefined;

  if (row && Buffer.isBuffer(row.data) && row.data.length > 0) {
    return {
      slot: row.slot,
      filename: row.filename,
      mimeType: row.mime_type,
      byteSize: row.byte_size,
      sha256: row.sha256,
      buffer: row.data,
      updatedAt: row.updated_at,
    };
  }

  if (fallbackFilename) {
    const legacy = readConfinedImage('branding', fallbackFilename);
    if (legacy && legacy.buffer.length > 0) {
      const sha256 = crypto.createHash('sha256').update(legacy.buffer).digest('hex');
      const updatedAt = new Date().toISOString();
      try {
        db.prepare(
          `INSERT OR IGNORE INTO branding_assets (
             slot, filename, mime_type, byte_size, sha256, data, updated_by_admin_id, updated_by, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'MIGRATION', ?)`
        ).run(slot, path.basename(fallbackFilename), legacy.mimeType, legacy.buffer.length, sha256, legacy.buffer, updatedAt);
      } catch {
        // ignore backfill error
      }
      return {
        slot,
        filename: path.basename(fallbackFilename),
        mimeType: legacy.mimeType,
        byteSize: legacy.buffer.length,
        sha256,
        buffer: legacy.buffer,
        updatedAt,
      };
    }
  }

  return null;
}

export function deleteBrandingAsset(slot: string) {
  db.prepare(`DELETE FROM branding_assets WHERE slot = ?`).run(slot);
}
