/**
 * One-time fix: move base64 course thumbnails out of MongoDB into Cloudinary.
 *
 *   npx tsx scripts/migrate-thumbnails.ts           # dry run, changes nothing
 *   npx tsx scripts/migrate-thumbnails.ts --apply   # backup, upload, update DB, clear Redis cache
 *
 * Before any write, the original thumbnail values are saved to
 * ../../thumbnail-backups/ (outside the repo, so the images are never committed).
 */
import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import { cloudinary } from "../config/cloudinary";
import { redis } from "../config/redis";
import { Course } from "../models/course.model";

const APPLY = process.argv.includes("--apply");

const isBase64 = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:");

const clearCourseCache = async () => {
  const keys: string[] = ["courses:public:all"];
  let cursor = "0";
  do {
    const [next, found] = await redis.scan(cursor, "MATCH", "course:*", "COUNT", 200);
    cursor = next;
    keys.push(...found);
  } while (cursor !== "0");
  if (keys.length > 0) await redis.del(...keys);
  return keys.length;
};

const main = async () => {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Mode: ${APPLY ? "APPLY (will write)" : "DRY RUN (no changes)"}`);
  console.log(`Cloudinary cloud: ${cloudinary.config().cloud_name}`);

  const courses = await Course.find({}, "name thumbnail course_data.video_thumbnail").lean();
  const targets = courses.filter((c: any) => isBase64(c.thumbnail?.url));

  const lessonThumbs = courses.reduce(
    (n: number, c: any) =>
      n + (c.course_data || []).filter((l: any) => JSON.stringify(l.video_thumbnail || "").includes("data:")).length,
    0
  );

  console.log(`Courses total: ${courses.length}, with base64 thumbnail: ${targets.length}`);
  console.log(`Lesson video_thumbnails containing base64 (reported only, not changed): ${lessonThumbs}`);
  for (const c of targets as any[]) {
    console.log(`  - ${c._id}  ${(c.thumbnail.url.length / 1024 / 1024).toFixed(2)} MB  ${c.name}`);
  }

  if (!APPLY || targets.length === 0) {
    await mongoose.disconnect();
    redis.disconnect();
    return;
  }

  // 1. Backup originals before touching anything
  const backupDir = path.resolve(__dirname, "..", "..", "thumbnail-backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `thumbnails-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(
    backupFile,
    JSON.stringify(targets.map((c: any) => ({ _id: String(c._id), name: c.name, thumbnail: c.thumbnail })))
  );
  console.log(`Backup written: ${backupFile}`);

  // 2. Upload each image and store only the Cloudinary link
  let migrated = 0;
  for (const c of targets as any[]) {
    try {
      const uploaded = await cloudinary.uploader.upload(c.thumbnail.url, { folder: "courses" });
      await Course.updateOne(
        { _id: c._id },
        { $set: { thumbnail: { public_id: uploaded.public_id, url: uploaded.secure_url } } }
      );
      migrated++;
      console.log(`  OK  ${c._id} -> ${uploaded.secure_url}`);
    } catch (err: any) {
      console.error(`  FAIL ${c._id}: ${err.message}`);
    }
  }

  // 3. Drop cached course payloads so the API serves the new links
  const cleared = await clearCourseCache();
  console.log(`Migrated ${migrated}/${targets.length}. Cleared ${cleared} Redis keys.`);

  await mongoose.disconnect();
  redis.disconnect();
};

main().catch(async (err) => {
  console.error("Migration failed:", err);
  await mongoose.disconnect().catch(() => {});
  redis.disconnect();
  process.exit(1);
});
