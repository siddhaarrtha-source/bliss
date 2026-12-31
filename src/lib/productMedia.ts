import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { type DistributorKycDocType } from '../shared/catalog';
import { db, handleFirestoreError, OperationType } from './firebase';

type AllowedMime = 'image/png' | 'image/jpeg' | 'image/webp';

const MAX_CLOUD_MEDIA_BYTES = 275_000;
const MAX_CLOUD_BASE64_LENGTH = 385_000;
const resolvedMediaCache = new Map<string, string>();
const inFlightMediaFetches = new Map<string, Promise<string | null>>();

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function loadBitmapOrImage(blob: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode selected image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: AllowedMime, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

export async function prepareCompactProductMedia(blob: Blob): Promise<{
  mimeType: AllowedMime;
  dataBase64: string;
  byteSize: number;
}> {
  const rawType = blob.type as AllowedMime;
  const isAllowedRaw =
    rawType === 'image/png' || rawType === 'image/jpeg' || rawType === 'image/webp';

  if (isAllowedRaw && blob.size > 0 && blob.size <= MAX_CLOUD_MEDIA_BYTES) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dataBase64 = uint8ArrayToBase64(bytes);
    if (dataBase64.length <= MAX_CLOUD_BASE64_LENGTH) {
      return {
        mimeType: rawType,
        dataBase64,
        byteSize: bytes.byteLength,
      };
    }
  }

  const source = await loadBitmapOrImage(blob);
  try {
    const dimensionSteps = [1000, 800, 640, 480];
    const qualitySteps = [0.84, 0.74, 0.62, 0.5];
    const mimeCandidates: AllowedMime[] = ['image/webp', 'image/jpeg'];

    for (const maxDim of dimensionSteps) {
      const scale = Math.min(1, maxDim / Math.max(source.width || 1, source.height || 1));
      const targetW = Math.max(1, Math.round((source.width || 1) * scale));
      const targetH = Math.max(1, Math.round((source.height || 1) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser canvas unavailable for image optimization.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      source.draw(ctx, targetW, targetH);

      for (const mime of mimeCandidates) {
        for (const quality of qualitySteps) {
          const outBlob = await canvasToBlob(canvas, mime, quality);
          if (!outBlob || outBlob.size === 0 || outBlob.size > MAX_CLOUD_MEDIA_BYTES) {
            continue;
          }
          const bytes = new Uint8Array(await outBlob.arrayBuffer());
          const dataBase64 = uint8ArrayToBase64(bytes);
          if (dataBase64.length >= 16 && dataBase64.length <= MAX_CLOUD_BASE64_LENGTH) {
            return {
              mimeType: mime,
              dataBase64,
              byteSize: bytes.byteLength,
            };
          }
        }
      }
    }

    throw new Error('Image is still too large after optimization. Please select a smaller image.');
  } finally {
    source.cleanup();
  }
}

export async function uploadProductMediaToCloud(blob: Blob): Promise<string> {
  const prepared = await prepareCompactProductMedia(blob);
  const rand = Math.random().toString(36).slice(2, 10);
  const mediaId = `media_${Date.now().toString(36)}_${rand}`;
  try {
    await setDoc(doc(db, 'productMedia', mediaId), {
      mimeType: prepared.mimeType,
      dataBase64: prepared.dataBase64,
      byteSize: prepared.byteSize,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `productMedia/${mediaId}`);
  }
  const dataUri = `data:${prepared.mimeType};base64,${prepared.dataBase64}`;
  resolvedMediaCache.set(mediaId, dataUri);
  return `/api/media/${mediaId}`;
}

export async function uploadDistributorKycMedia(
  blob: Blob,
  ownerUid: string,
  docType: DistributorKycDocType
): Promise<{
  mediaId: string;
  mimeType: AllowedMime;
  dataBase64: string;
  byteSize: number;
  dataUri: string;
}> {
  const cleanUid = ownerUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const prepared = await prepareCompactProductMedia(blob);
  const rand = Math.random().toString(36).slice(2, 10);
  const mediaId = `kyc_${docType}_${Date.now().toString(36)}_${rand}`;
  try {
    await setDoc(doc(db, 'distributorKycMedia', mediaId), {
      ownerUid: cleanUid,
      docType,
      mimeType: prepared.mimeType,
      dataBase64: prepared.dataBase64,
      byteSize: prepared.byteSize,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `distributorKycMedia/${mediaId}`);
  }
  const dataUri = `data:${prepared.mimeType};base64,${prepared.dataBase64}`;
  return {
    mediaId,
    mimeType: prepared.mimeType,
    dataBase64: prepared.dataBase64,
    byteSize: prepared.byteSize,
    dataUri,
  };
}

export async function fetchDistributorKycMediaDataUrl(mediaId: string): Promise<string | null> {
  const cleanId = (mediaId || '').trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'distributorKycMedia', cleanId));
    if (!snap.exists()) return null;
    const data = snap.data() as { mimeType?: unknown; dataBase64?: unknown };
    if (
      (data.mimeType === 'image/png' ||
        data.mimeType === 'image/jpeg' ||
        data.mimeType === 'image/webp') &&
      typeof data.dataBase64 === 'string' &&
      data.dataBase64.length >= 16
    ) {
      return `data:${data.mimeType};base64,${data.dataBase64}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractMediaIdFromUrl(imageUrl: string): string | null {
  const trimmed = (imageUrl || '').trim();
  if (!trimmed.startsWith('/api/media/')) return null;
  const mediaId = trimmed.slice('/api/media/'.length).split(/[?#]/)[0].trim();
  return /^[a-zA-Z0-9_-]{4,128}$/.test(mediaId) ? mediaId : null;
}

export async function resolveCloudMediaFallback(imageUrl: string): Promise<string | null> {
  const mediaId = extractMediaIdFromUrl(imageUrl);
  if (!mediaId) return null;
  const cached = resolvedMediaCache.get(mediaId);
  if (cached) return cached;

  const existingPromise = inFlightMediaFetches.get(mediaId);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'productMedia', mediaId));
      if (!snap.exists()) return null;
      const data = snap.data() as { mimeType?: unknown; dataBase64?: unknown };
      if (
        (data.mimeType === 'image/png' ||
          data.mimeType === 'image/jpeg' ||
          data.mimeType === 'image/webp') &&
        typeof data.dataBase64 === 'string' &&
        data.dataBase64.length >= 16
      ) {
        const uri = `data:${data.mimeType};base64,${data.dataBase64}`;
        resolvedMediaCache.set(mediaId, uri);
        return uri;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightMediaFetches.delete(mediaId);
    }
  })();

  inFlightMediaFetches.set(mediaId, promise);
  return promise;
}
