/**
 * Small key/value + file store, and the only file that knows where files live.
 * With the R2_* settings it uses Cloudflare R2 (through its S3-compatible API);
 * without them (local development) it writes to .data/. Every object is
 * overwritten whole (the station is the single source of truth), so there are
 * no read-modify-write races to protect.
 *
 * The server reads with the API, which always returns the latest version. Only
 * the recordings are fetched by browsers, from R2_PUBLIC_URL.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { SHARED_SECONDS } from "./config";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = process.env;
const useR2 = !!(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET);
const LOCAL = path.join(process.cwd(), ".data");

let client: S3Client | null = null;
function r2(): S3Client {
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID!, secretAccessKey: R2_SECRET_ACCESS_KEY! },
    // only add checksums where S3 demands them; keeps every call plain for R2
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

function isMissing(e: unknown) {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404;
}

async function put(key: string, body: string | Uint8Array, contentType: string, cacheControl: string) {
  await r2().send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl }));
}

const memo = new Map<string, { at: number; value: unknown }>();
const MEMO_MS = SHARED_SECONDS * 1000;

export async function getJSON<T>(key: string, { fresh = false, maxAgeMs = MEMO_MS } = {}): Promise<T | null> {
  const hit = memo.get(key);
  if (!fresh && hit && Date.now() - hit.at < maxAgeMs) return hit.value as T | null;
  let value: T | null = null;
  if (useR2) {
    try {
      const res = await r2().send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }));
      const text = await res.Body?.transformToString();
      if (text) value = JSON.parse(text) as T;
    } catch (e) {
      if (!isMissing(e)) throw e;
    }
  } else {
    try {
      value = JSON.parse(await fs.readFile(path.join(LOCAL, key), "utf8")) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  memo.set(key, { at: Date.now(), value });
  return value;
}

export async function putJSON(key: string, value: unknown): Promise<void> {
  memo.set(key, { at: Date.now(), value });
  const body = JSON.stringify(value);
  if (useR2) {
    // read by the server through the API, never cached; no-cache in case anyone opens the public link
    await put(key, body, "application/json", "no-cache");
  } else {
    const p = path.join(LOCAL, key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, body);
  }
}

/** Store a binary file; returns a URL the browser can play or load. */
export async function putFile(key: string, data: Uint8Array, contentType: string): Promise<string> {
  if (useR2) {
    if (!R2_PUBLIC_URL) throw new Error("R2_PUBLIC_URL is not set, so the file would have no public link");
    // a recording never changes under its name (a better one gets a new name), so browsers may keep it 30 days
    await put(key, data, contentType, "public, max-age=2592000");
    return `${R2_PUBLIC_URL.replace(/\/+$/, "")}/${key}`;
  }
  const p = path.join(LOCAL, key);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, Buffer.from(data));
  return `/api/file/${key}`;
}

export async function readLocalFile(key: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(path.join(LOCAL, key));
  } catch {
    return null;
  }
}

export async function listKeys(prefix: string): Promise<string[]> {
  return (await listSizes(prefix)).map((f) => f.key);
}

/** Every stored file under prefix with its size in bytes. */
export async function listSizes(prefix: string): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = [];
  if (useR2) {
    let token: string | undefined;
    do {
      const res = await r2().send(new ListObjectsV2Command({ Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: token }));
      out.push(...(res.Contents ?? []).flatMap((o) => (o.Key ? [{ key: o.Key, size: o.Size ?? 0 }] : [])));
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return out;
  }
  async function walk(d: string) {
    let entries: import("node:fs").Dirent[] = [];
    try {
      entries = await fs.readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else out.push({ key: path.relative(LOCAL, full).split(path.sep).join("/"), size: (await fs.stat(full)).size });
    }
  }
  await walk(path.join(LOCAL, prefix));
  return out;
}

export async function deleteKeys(keys: string[]): Promise<void> {
  for (const k of keys) memo.delete(k);
  if (!keys.length) return;
  if (useR2) {
    for (let i = 0; i < keys.length; i += 50) {
      await Promise.all(keys.slice(i, i + 50).map((Key) => r2().send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key }))));
    }
  } else {
    await Promise.all(keys.map((k) => fs.rm(path.join(LOCAL, k), { force: true })));
  }
}

/** Forget everything read before `at`, so the next reads see a change made then (perhaps by another server). */
export function forgetBefore(at: number) {
  for (const [k, v] of memo) if (v.at < at) memo.delete(k);
}

export function clearMemo() {
  memo.clear();
}
