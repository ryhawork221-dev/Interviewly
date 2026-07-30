import { mkdir, readdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { avatarPublicUrl, extensionForMime } from "@/lib/avatar";

/** On-disk folder for user avatar images (served from `/uploads/avatars/...`). */
export const AVATAR_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads", "avatars");

export async function ensureAvatarUploadDir(): Promise<void> {
  await mkdir(AVATAR_UPLOAD_DIR, { recursive: true });
}

/** Remove any existing avatar files for this user (any extension). */
export async function removeUserAvatarFiles(userId: string): Promise<void> {
  await ensureAvatarUploadDir();
  const prefix = `${userId}.`;
  const entries = await readdir(AVATAR_UPLOAD_DIR);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(prefix))
      .map((name) => unlink(path.join(AVATAR_UPLOAD_DIR, name)).catch(() => undefined))
  );
}

export async function saveUserAvatarFile(
  userId: string,
  mime: string,
  buffer: Buffer
): Promise<string> {
  const ext = extensionForMime(mime);
  if (!ext) throw new Error("Unsupported image type");
  await ensureAvatarUploadDir();
  await removeUserAvatarFiles(userId);
  const filename = `${userId}.${ext}`;
  await writeFile(path.join(AVATAR_UPLOAD_DIR, filename), buffer);
  return avatarPublicUrl(userId, ext);
}
