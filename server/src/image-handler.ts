import { existsSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { nanoid } from 'nanoid';
import type { UploadedImage } from '@shared';
import { getDataDir, getUploadsDir } from './config.js';

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/bmp',
]);

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

function getMetadataPath(): string {
  return join(getDataDir(), 'images.json');
}

// In-memory + file-backed store
let imageStore = new Map<string, UploadedImage>();

function loadMetadata(): void {
  const metadataPath = getMetadataPath();
  if (existsSync(metadataPath)) {
    try {
      const raw = readFileSync(metadataPath, 'utf-8');
      const list: UploadedImage[] = JSON.parse(raw);
      imageStore = new Map(list.map((img) => [img.id, img]));
    } catch {
      imageStore = new Map();
    }
  }
}

function saveMetadata(): void {
  const list = Array.from(imageStore.values());
  writeFileSync(getMetadataPath(), JSON.stringify(list, null, 2));
}

export function initImageStore(): void {
  loadMetadata();
}

export function isAllowedImage(mimeType: string): boolean {
  return ALLOWED_MIME.has(mimeType);
}

export function saveImage(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
): UploadedImage {
  if (!isAllowedImage(mimeType)) {
    throw new Error(`Unsupported image type: ${mimeType}`);
  }
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error(`Image too large: ${buffer.length} bytes (max ${MAX_FILE_SIZE})`);
  }

  const uploadsDir = getUploadsDir();
  if (!existsSync(uploadsDir)) {
    mkdirSync(uploadsDir, { recursive: true });
  }

  const ext = extname(originalName) || '.png';
  const id = nanoid(16);
  const fileName = `${id}${ext}`;
  const filePath = join(uploadsDir, fileName);

  writeFileSync(filePath, buffer);

  const image: UploadedImage = {
    id,
    originalName,
    filePath,
    mimeType,
    size: buffer.length,
    createdAt: new Date().toISOString(),
  };

  // Persist
  imageStore.set(id, image);
  saveMetadata();

  return image;
}

export function storeImage(image: UploadedImage): void {
  imageStore.set(image.id, image);
  saveMetadata();
}

export function getImage(id: string): UploadedImage | undefined {
  return imageStore.get(id);
}

export function getImages(ids: string[]): UploadedImage[] {
  return ids.map((id) => imageStore.get(id)).filter(Boolean) as UploadedImage[];
}
