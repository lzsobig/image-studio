import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export type GeneratedImage = {
  id: string;
  prompt: string;
  size: string;
  model: string;
  createdAt: string;
  url: string;
};

const STORE_ROOT = process.env.VERCEL
  ? path.join(process.env.TMPDIR || "/tmp", "image-studio-generated")
  : path.join(process.cwd(), ".generated");
const STORE_DIR = STORE_ROOT;
const IMAGE_DIR = path.join(STORE_DIR, "images");
const HISTORY_PATH = path.join(STORE_DIR, "history.json");
const MAX_HISTORY_ITEMS = 60;
const USE_EPHEMERAL_STORE = Boolean(process.env.VERCEL);

async function ensureStore() {
  await mkdir(IMAGE_DIR, { recursive: true });
}

function toPublicImage(image: Omit<GeneratedImage, "url">): GeneratedImage {
  return { ...image, url: `/api/images/${image.id}` };
}

async function readHistory(): Promise<Omit<GeneratedImage, "url">[]> {
  try {
    const raw = await readFile(HISTORY_PATH, "utf8");
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return [];

    return values.filter(
      (item): item is Omit<GeneratedImage, "url"> =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as GeneratedImage).id === "string" &&
        typeof (item as GeneratedImage).prompt === "string" &&
        typeof (item as GeneratedImage).size === "string" &&
        typeof (item as GeneratedImage).model === "string" &&
        typeof (item as GeneratedImage).createdAt === "string",
    );
  } catch {
    return [];
  }
}

async function writeHistory(history: Omit<GeneratedImage, "url">[]) {
  const temporaryPath = `${HISTORY_PATH}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(history, null, 2), "utf8");
  await rename(temporaryPath, HISTORY_PATH);
}

export async function saveGeneratedImage(input: Omit<GeneratedImage, "id" | "createdAt" | "url">, data: Buffer) {
  const id = `${Date.now()}-${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  const image = { id, ...input, createdAt };
  const dataUrl = `data:image/png;base64,${data.toString("base64")}`;

  // On Vercel the filesystem is ephemeral — return a data URL so the browser can
  // preview/download without a second round-trip to /api/images.
  if (USE_EPHEMERAL_STORE) {
    return { ...image, url: dataUrl };
  }

  await ensureStore();
  await writeFile(path.join(IMAGE_DIR, `${id}.png`), data, { flag: "wx" });

  const history = await readHistory();
  const nextHistory = [image, ...history].slice(0, MAX_HISTORY_ITEMS);
  await writeHistory(nextHistory);

  const stale = history.slice(MAX_HISTORY_ITEMS - 1);
  await Promise.all(
    stale.map(async (entry) => {
      try {
        await unlink(path.join(IMAGE_DIR, `${entry.id}.png`));
      } catch {
        // The metadata is already kept consistent on the next successful write.
      }
    }),
  );

  return toPublicImage(image);
}

export async function listGeneratedImages() {
  await ensureStore();
  const history = await readHistory();
  return history.map(toPublicImage);
}

export async function getGeneratedImage(id: string) {
  if (!/^\d{13}-[0-9a-f-]{36}$/.test(id)) return null;

  const imagePath = path.join(IMAGE_DIR, `${id}.png`);
  try {
    return await readFile(imagePath);
  } catch {
    return null;
  }
}

export async function deleteGeneratedImage(id: string) {
  if (!/^\d{13}-[0-9a-f-]{36}$/.test(id)) return false;

  await ensureStore();
  const history = await readHistory();
  if (!history.some((entry) => entry.id === id)) return false;

  const imagePath = path.join(IMAGE_DIR, `${id}.png`);
  const pendingDeletePath = `${imagePath}.pending-delete-${crypto.randomUUID()}`;
  let imageWasMoved = false;

  try {
    await rename(imagePath, pendingDeletePath);
    imageWasMoved = true;
  } catch (error) {
    const code = error instanceof Error && "code" in error ? (error as { code?: string }).code : "";
    if (code !== "ENOENT") throw error;
  }

  try {
    await writeHistory(history.filter((entry) => entry.id !== id));
  } catch (error) {
    if (imageWasMoved) await rename(pendingDeletePath, imagePath).catch(() => undefined);
    throw error;
  }

  if (imageWasMoved) await unlink(pendingDeletePath).catch(() => undefined);
  return true;
}

export async function hasGeneratedImages() {
  await ensureStore();
  return (await readdir(IMAGE_DIR)).length > 0;
}
