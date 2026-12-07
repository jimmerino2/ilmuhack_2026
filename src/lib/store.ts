// The only place that reads or writes runtime data (AGENTS.md).
// Drivers: STORE_DRIVER=file (data/runtime/<collection>.json) or redis (Upstash, one key per collection).
import { promises as fs } from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { Redis } from "@upstash/redis";
import type {
  Briefing,
  ClosingCheck,
  CollectionName,
  FeedbackDraft,
  Lesson,
  Mistake,
  Pin,
  StoredProfile,
  Worker,
} from "@/types";

interface Collections {
  workers: Worker;
  lessons: Lesson;
  briefings: Briefing;
  mistakes: Mistake;
  "closing-checks": ClosingCheck;
  pins: Pin;
  feedback: FeedbackDraft;
  "stall-profile": StoredProfile;
}

type Item<C extends CollectionName> = Collections[C];

// Closing checks are upserted by date, so `date` is their key. Everything else uses `id`.
const KEY_FIELD: Record<CollectionName, string> = {
  workers: "id",
  lessons: "id",
  briefings: "id",
  mistakes: "id",
  "closing-checks": "date",
  pins: "id",
  feedback: "id",
  "stall-profile": "id",
};

export type NewItem<C extends CollectionName> = C extends "closing-checks"
  ? ClosingCheck
  : Omit<Item<C>, "id"> & { id?: string };

interface Driver {
  load(c: CollectionName): Promise<unknown[]>;
  save(c: CollectionName, items: unknown[]): Promise<void>;
}

// ---- file driver ----
const RUNTIME_DIR = () => path.join(process.cwd(), "data", "runtime");
const filePath = (c: CollectionName) => path.join(RUNTIME_DIR(), `${c}.json`);

const fileDriver: Driver = {
  async load(c) {
    try {
      return JSON.parse(await fs.readFile(filePath(c), "utf8")) as unknown[];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      await fileDriver.save(c, []); // missing files are created as []
      return [];
    }
  },
  async save(c, items) {
    await fs.mkdir(RUNTIME_DIR(), { recursive: true });
    // Write to a temp file then rename, so a crash never leaves half a file.
    const tmp = `${filePath(c)}.${nanoid(6)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(items, null, 2) + "\n");
    await fs.rename(tmp, filePath(c));
  },
};

// ---- redis driver ----
type Env = Record<string, string | undefined>;

// Misconfiguration, not a runtime fault: route() shows this message to the caller.
// It names env variables only, never their values.
export class StoreConfigError extends Error {}
const val = (v: string | undefined) => (v ?? "").trim() || undefined;

// Upstash's own names first, then the KV_* names that Vercel's Upstash integration creates.
// Each pair is taken whole, so a URL from one pair is never mixed with a token from the other.
export function redisConfig(env: Env = process.env): { url: string; token: string } {
  const pairs: [string, string][] = [
    ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
    ["KV_REST_API_URL", "KV_REST_API_TOKEN"],
  ];
  for (const [u, t] of pairs) {
    const url = val(env[u]);
    const token = val(env[t]);
    if (url && token) return { url, token };
  }
  throw new StoreConfigError(
    "STORE_DRIVER=redis but no Redis credentials are set. Set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN, " +
      "or KV_REST_API_URL + KV_REST_API_TOKEN (created by Vercel's Upstash integration).",
  );
}

let redis: Redis | undefined;
const getRedis = (): Redis => (redis ??= new Redis(redisConfig()));
// STORE_PREFIX separates environments sharing one Upstash database
// (e.g. STORE_PREFIX=dev locally, default "prod" on Vercel).
export function storePrefix(env: Env = process.env): string {
  const prefix = val(env.STORE_PREFIX) ?? "prod";
  if (!/^[A-Za-z0-9_-]+$/.test(prefix)) {
    throw new StoreConfigError("STORE_PREFIX may only contain letters, digits, '-' and '_'.");
  }
  return prefix;
}

export const redisKey = (c: CollectionName, env: Env = process.env) => `${storePrefix(env)}:${c}`;

const redisDriver: Driver = {
  async load(c) {
    return (await getRedis().get<unknown[]>(redisKey(c))) ?? [];
  },
  async save(c, items) {
    await getRedis().set(redisKey(c), items);
  },
};

const driver = (): Driver =>
  process.env.STORE_DRIVER === "redis" ? redisDriver : fileDriver;

// ---- per-collection promise chain ----
// Every read and write of a collection waits for the previous one, so a
// read-modify-write can't interleave with another in this process. With redis
// on several serverless instances this is best-effort only (fine for a demo).
const queues = new Map<CollectionName, Promise<unknown>>();

function enqueue<T>(c: CollectionName, task: () => Promise<T>): Promise<T> {
  const run = (queues.get(c) ?? Promise.resolve()).then(task);
  queues.set(c, run.catch(() => undefined)); // a failed task must not block the queue
  return run;
}

function keyOf<C extends CollectionName>(c: C, item: Item<C>): string {
  return String((item as unknown as Record<string, unknown>)[KEY_FIELD[c]]);
}

// ---- public API ----
export function getAll<C extends CollectionName>(c: C): Promise<Item<C>[]> {
  return enqueue(c, async () => (await driver().load(c)) as Item<C>[]);
}

export async function getById<C extends CollectionName>(
  c: C,
  key: string,
): Promise<Item<C> | undefined> {
  return (await getAll(c)).find((i) => keyOf(c, i) === key);
}

export async function find<C extends CollectionName>(
  c: C,
  predicate: (item: Item<C>) => boolean,
): Promise<Item<C>[]> {
  return (await getAll(c)).filter(predicate);
}

export function insert<C extends CollectionName>(
  c: C,
  input: NewItem<C>,
): Promise<Item<C>> {
  return enqueue(c, async () => {
    const items = (await driver().load(c)) as Item<C>[];
    const item = (
      KEY_FIELD[c] === "id" ? { ...input, id: (input as { id?: string }).id ?? nanoid(10) } : input
    ) as unknown as Item<C>;
    if (items.some((i) => keyOf(c, i) === keyOf(c, item))) {
      throw new Error(`${c}: duplicate key ${keyOf(c, item)}`);
    }
    await driver().save(c, [...items, item]);
    return item;
  });
}

export function update<C extends CollectionName>(
  c: C,
  key: string,
  patch: Partial<Item<C>>,
): Promise<Item<C> | undefined> {
  return enqueue(c, async () => {
    const items = (await driver().load(c)) as Item<C>[];
    const idx = items.findIndex((i) => keyOf(c, i) === key);
    if (idx === -1) return undefined;
    // The key can't be changed by a patch.
    const next = { ...items[idx], ...patch, [KEY_FIELD[c]]: key } as Item<C>;
    items[idx] = next;
    await driver().save(c, items);
    return next;
  });
}

export function remove<C extends CollectionName>(c: C, key: string): Promise<boolean> {
  return enqueue(c, async () => {
    const items = (await driver().load(c)) as Item<C>[];
    const next = items.filter((i) => keyOf(c, i) !== key);
    if (next.length === items.length) return false;
    await driver().save(c, next);
    return true;
  });
}

// Insert or update by key in one queued step (used by closing checks).
export function upsert<C extends CollectionName>(
  c: C,
  input: NewItem<C> & { [k: string]: unknown },
): Promise<Item<C>> {
  return enqueue(c, async () => {
    const items = (await driver().load(c)) as Item<C>[];
    const key = String(input[KEY_FIELD[c]]);
    const idx = items.findIndex((i) => keyOf(c, i) === key);
    const item = input as unknown as Item<C>;
    if (idx === -1) items.push(item);
    else items[idx] = { ...items[idx], ...item };
    await driver().save(c, items);
    return idx === -1 ? item : items[idx];
  });
}
