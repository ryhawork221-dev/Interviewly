/** Public URL path for the built-in default avatar. */
export const DEFAULT_AVATAR_URL = "/images/default-avatar.svg";

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export const AVATAR_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export function resolveAvatarUrl(avatar: string | null | undefined): string {
  if (typeof avatar === "string" && avatar.trim()) return avatar.trim();
  return DEFAULT_AVATAR_URL;
}

export function avatarPublicUrl(userId: string, ext: string): string {
  return `/uploads/avatars/${userId}.${ext}`;
}

export function extensionForMime(mime: string): string | null {
  return AVATAR_MIME_TO_EXT[mime] ?? null;
}
