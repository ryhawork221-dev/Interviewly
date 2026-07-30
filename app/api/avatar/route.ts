import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/auth";
import {
  AVATAR_MAX_BYTES,
  extensionForMime,
  resolveAvatarUrl,
} from "@/lib/avatar";
import { removeUserAvatarFiles, saveUserAvatarFile } from "@/lib/avatarServer";
import { collections, getDb } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId || !ObjectId.isValid(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const form = await request.formData();
    const file = form.get("avatar");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Avatar file is required" }, { status: 400 });
    }
    if (!extensionForMime(file.type)) {
      return NextResponse.json(
        { error: "Unsupported image type. Use JPEG, PNG, WebP, or GIF." },
        { status: 400 }
      );
    }
    if (file.size > AVATAR_MAX_BYTES) {
      return NextResponse.json({ error: "Image must be 2MB or smaller" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const avatar = await saveUserAvatarFile(userId, file.type, buffer);

    const db = await getDb();
    await db.collection(collections.users).updateOne(
      { _id: new ObjectId(userId) },
      { $set: { avatar, updatedAt: new Date() } }
    );

    return NextResponse.json({ avatar, avatarUrl: resolveAvatarUrl(avatar) });
  } catch (err) {
    console.error("Avatar upload failed:", err);
    return NextResponse.json({ error: "Failed to upload avatar" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId || !ObjectId.isValid(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await removeUserAvatarFiles(userId);

    const db = await getDb();
    await db.collection(collections.users).updateOne(
      { _id: new ObjectId(userId) },
      { $set: { avatar: null, updatedAt: new Date() } }
    );

    return NextResponse.json({
      avatar: null,
      avatarUrl: resolveAvatarUrl(null),
    });
  } catch (err) {
    console.error("Avatar delete failed:", err);
    return NextResponse.json({ error: "Failed to remove avatar" }, { status: 500 });
  }
}
