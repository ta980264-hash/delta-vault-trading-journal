import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "@/lib/supabase";

export const JOURNAL_IMAGE_BUCKET = "journal-images";
export const MAX_IMAGE_EDGE = 1280;
const JPEG_QUALITY = 0.72;
const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_LOCAL_DATA_URL_LENGTH = 1_500_000;
const SIGNED_URL_TTL_SECONDS = 60 * 60;

const STORAGE_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/(before|after)-\d+\.(jpg|jpeg|png|webp)$/i;
const LOCAL_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export type TradeImageKind = "before" | "after";

export type CompressedImage = {
  blob: Blob;
  bytes: number;
  width: number;
  height: number;
};

export function isStorageImagePath(value: unknown): value is string {
  return typeof value === "string" && STORAGE_PATH_PATTERN.test(value);
}

export function isLocalImageDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_LOCAL_DATA_URL_LENGTH &&
    LOCAL_DATA_URL_PATTERN.test(value)
  );
}

export function isValidJournalImageValue(value: unknown): value is string {
  return isStorageImagePath(value) || isLocalImageDataUrl(value);
}

export function fitImageDimensions(
  width: number,
  height: number,
  maxEdge = MAX_IMAGE_EDGE,
): { width: number; height: number } {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const scale = Math.min(1, maxEdge / Math.max(safeWidth, safeHeight));
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(file);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image-decode-failed"));
    };
    image.src = url;
  });
}

export async function compressJournalImage(file: File): Promise<CompressedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("unsupported-type");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("too-large");
  }
  const bitmap = await loadBitmap(file);
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error("image-decode-failed");
  }
  const target = fitImageDimensions(sourceWidth, sourceHeight);
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("image-encode-failed");
  context.fillStyle = "#0b0b0d";
  context.fillRect(0, 0, target.width, target.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, target.width, target.height);
  if ("close" in bitmap && typeof bitmap.close === "function") bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("image-encode-failed"))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
  return { blob, bytes: blob.size, ...target };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("image-read-failed"));
    reader.readAsDataURL(blob);
  });
}

export async function uploadJournalImage(
  userId: string,
  tradeId: string,
  kind: TradeImageKind,
  blob: Blob,
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error("storage-unavailable");
  const path = `${userId}/${tradeId}/${kind}-${Date.now()}.jpg`;
  const { error } = await client.storage
    .from(JOURNAL_IMAGE_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
  if (error) throw error;
  return path;
}

export async function removeJournalImages(
  paths: Array<string | null | undefined>,
): Promise<boolean> {
  const removable = paths.filter(isStorageImagePath);
  if (!removable.length) return true;
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.storage.from(JOURNAL_IMAGE_BUCKET).remove(removable);
  return !error;
}

export async function createJournalImageUrl(
  path: string | null | undefined,
): Promise<string | null> {
  if (!path) return null;
  if (isLocalImageDataUrl(path)) return path;
  if (!isStorageImagePath(path)) return null;
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.storage
    .from(JOURNAL_IMAGE_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) return null;
  return data?.signedUrl ?? null;
}

export function useJournalImageUrl(path: string | null | undefined): {
  url: string | null;
  loading: boolean;
} {
  const storagePath = isStorageImagePath(path) ? path : null;
  const query = useQuery({
    queryKey: ["journal-image-url", storagePath ?? ""],
    enabled: Boolean(storagePath),
    staleTime: (SIGNED_URL_TTL_SECONDS - 600) * 1000,
    retry: 1,
    queryFn: () => createJournalImageUrl(storagePath),
  });
  const localUrl = isLocalImageDataUrl(path) ? path : null;
  const url = localUrl ?? query.data ?? null;
  return { url, loading: Boolean(path) && !url && query.isPending };
}
