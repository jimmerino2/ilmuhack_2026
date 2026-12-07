// The only place that reads or writes runtime data (AGENTS.md).
// Drivers: STORE_DRIVER=file (data/runtime/<collection>.json, one JSON array per file)
// or redis (Upstash: one hash per collection, field = record key, value = record JSON).
import { promises as fs } from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { Redis } from "@upstash/redis";
import { isDemo } from "./demo";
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
type Rec = Record<string, unknown>;

// Closing checks are keyed by date (one per day). Everything else uses `id`.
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

// getAll order. Redis hashes are unordered, so both drivers sort the same way.
// A missing field sorts first ("" < anything), so legacy records without createdAt come first.
const SORT_FIELDS: Record<CollectionName, string[]> = {
  workers: ["createdAt", "id"],
  lessons: ["createdAt", "id"],
  briefings: ["createdAt", "date", "id"],
  mistakes: ["loggedAt", "id"],
  "closing-checks": ["date"],
  pins: ["createdAt", "id"],
  feedback: ["createdAt", "id"],
  "stall-profile": ["id"],
};

export type NewItem<C extends CollectionName> = C extends "closing-checks"
  ? ClosingCheck
  : Omit<Item<C>, "id"> & { id?: string };

export interface UpdateOptions {
  // Top-level keys to DEEP-merge instead of replace: objects key by key, arrays element by index
  // (e.g. briefing.hygiene, lesson.titleTranslations, lesson.steps[].translations), so concurrent
  // updates of different parts all stick.
  // Guards: an object in the patch may carry "$if": { field: value }. If the current object's
  // field differs, that object's changes are skipped. A top-level "$if" skips the whole update.
  // Lazy translation uses this so a translation is never saved onto a step whose text just changed.
  mergeKeys?: string[];
}

// ---- errors ----
type Env = Record<string, string | undefined>;
const val = (v: string | undefined) => (v ?? "").trim() || undefined;

// Misconfiguration, not a runtime fault: route() shows this message to the caller.
// It names env variables only, never their values.
export class StoreConfigError extends Error {}

// insert() of a key that already exists. route() turns it into 409 CONFLICT.
export class StoreConflictError extends Error {
  constructor(
    public collection: CollectionName,
    public key: string,
  ) {
    super(`${collection}: ${key} already exists`);
  }
}

// ---- normalisation (applied after every read, both drivers) ----
// The redis update script round-trips records through Lua cjson. Lua has one table type, so an
// empty array and an empty object look the same: Redis's cjson writes both as {}, and Upstash's
// writes both as [] (seen live: titleTranslations {} came back as []). JSON null may come back
// as null (Redis) or vanish (Upstash). So after every read: known array fields are forced to
// arrays, known object fields to objects, and null fields are dropped (our types never use null).
const isPlainObject = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

function dropNulls(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(dropNulls);
  if (!isPlainObject(v)) return v;
  const out: Rec = {};
  for (const [k, x] of Object.entries(v)) if (x !== null) out[k] = dropNulls(x);
  return out;
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Rec => (isPlainObject(v) ? v : {});

const NORMALIZERS: Partial<Record<CollectionName, (r: Rec) => Rec>> = {
  lessons: (r) => ({
    ...r,
    titleTranslations: obj(r.titleTranslations),
    questionsForOwner: arr(r.questionsForOwner),
    steps: arr(r.steps).map((s) => ({ ...obj(s), translations: obj(obj(s).translations) })),
  }),
  briefings: (r) => (r.hygiene === undefined ? r : { ...r, hygiene: obj(r.hygiene) }),
  "stall-profile": (r) => {
    const out: Rec = { ...r };
    for (const k of ["mealsServed", "services", "ownerLanguages", "operations", "trainingHotspots", "openQuestions"]) {
      out[k] = arr(r[k]);
    }
    out.hours = { ...obj(r.hours), options: arr(obj(r.hours).options) };
    return out;
  },
};

export function normalizeRecord<C extends CollectionName>(c: C, raw: unknown): Item<C> {
  const r = obj(dropNulls(raw));
  return (NORMALIZERS[c]?.(r) ?? r) as unknown as Item<C>;
}

const sortKey = (c: CollectionName, r: Rec) => SORT_FIELDS[c].map((f) => String(r[f] ?? ""));
function compareRecords(c: CollectionName, a: Rec, b: Rec): number {
  const ka = sortKey(c, a);
  const kb = sortKey(c, b);
  for (let i = 0; i < ka.length; i++) {
    const d = ka[i] < kb[i] ? -1 : ka[i] > kb[i] ? 1 : 0;
    if (d) return d;
  }
  return 0;
}

const GUARD = "$if";
const guardFails = (current: unknown, patch: Rec): boolean => {
  const g = patch[GUARD];
  if (!isPlainObject(g)) return false;
  const cur = obj(current);
  return Object.entries(g).some(([f, v]) => cur[f] !== v);
};

// Deep merge for mergeKeys: objects key by key, arrays by index, everything else replaced.
export function deepMerge(current: unknown, patch: unknown): unknown {
  if (Array.isArray(patch)) {
    const base = Array.isArray(current) ? [...current] : [];
    patch.forEach((p, i) => {
      base[i] = deepMerge(base[i], p);
    });
    return base;
  }
  if (isPlainObject(patch)) {
    if (guardFails(current, patch)) return current;
    const next: Rec = { ...obj(current) };
    for (const [k, v] of Object.entries(patch)) if (k !== GUARD) next[k] = deepMerge(next[k], v);
    return next;
  }
  return patch;
}

// Shared by the file driver and mirrored by the Lua script, so both drivers merge identically.
export function mergeRecord(current: Rec, patch: Rec, keyField: string, key: string, mergeKeys: string[] = []): Rec {
  if (guardFails(current, patch)) return current; // top-level guard: skip the whole update
  const next: Rec = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (k === GUARD) continue;
    next[k] = mergeKeys.includes(k) ? deepMerge(current[k], v) : v;
  }
  next[keyField] = key; // a patch can't change the key
  return next;
}

// ---- driver interface (record level) ----
interface Driver {
  all(c: CollectionName): Promise<unknown[]>;
  get(c: CollectionName, key: string): Promise<unknown | undefined>;
  insertNew(c: CollectionName, key: string, item: Rec): Promise<boolean>; // false if the key exists
  put(c: CollectionName, key: string, item: Rec): Promise<void>; // whole-record upsert
  merge(c: CollectionName, key: string, patch: Rec, mergeKeys: string[]): Promise<unknown | undefined>;
  del(c: CollectionName, key: string): Promise<boolean>;
}

// ---- file driver ----
const RUNTIME_DIR = () => path.join(process.cwd(), "data", "runtime", isDemo() ? "demo" : "");
const filePath = (c: CollectionName) => path.join(RUNTIME_DIR(), `${c}.json`);

async function loadFile(c: CollectionName): Promise<Rec[]> {
  try {
    return JSON.parse(await fs.readFile(filePath(c), "utf8")) as Rec[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    await saveFile(c, []); // missing files are created as []
    return [];
  }
}

async function saveFile(c: CollectionName, items: Rec[]): Promise<void> {
  await fs.mkdir(RUNTIME_DIR(), { recursive: true });
  // Write to a temp file then rename, so a crash never leaves half a file.
  const tmp = `${filePath(c)}.${nanoid(6)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2) + "\n");
  await fs.rename(tmp, filePath(c));
}

// Per-collection promise chain: every read-modify-write runs alone within this process.
// (The file driver is for local dev: one process, so this is enough.)
const queues = new Map<CollectionName, Promise<unknown>>();
function enqueue<T>(c: CollectionName, task: () => Promise<T>): Promise<T> {
  const run = (queues.get(c) ?? Promise.resolve()).then(task);
  queues.set(c, run.catch(() => undefined)); // a failed task must not block the queue
  return run;
}

const keyIn = (c: CollectionName, r: Rec) => String(r[KEY_FIELD[c]]);

const fileDriver: Driver = {
  all: (c) => enqueue(c, () => loadFile(c)),
  get: (c, key) => enqueue(c, async () => (await loadFile(c)).find((r) => keyIn(c, r) === key)),
  insertNew: (c, key, item) =>
    enqueue(c, async () => {
      const items = await loadFile(c);
      if (items.some((r) => keyIn(c, r) === key)) return false;
      await saveFile(c, [...items, item]);
      return true;
    }),
  put: (c, key, item) =>
    enqueue(c, async () => {
      const items = await loadFile(c);
      const idx = items.findIndex((r) => keyIn(c, r) === key);
      if (idx === -1) items.push(item);
      else items[idx] = item;
      await saveFile(c, items);
    }),
  merge: (c, key, patch, mergeKeys) =>
    enqueue(c, async () => {
      const items = await loadFile(c);
      const idx = items.findIndex((r) => keyIn(c, r) === key);
      if (idx === -1) return undefined;
      items[idx] = mergeRecord(items[idx], patch, KEY_FIELD[c], key, mergeKeys);
      await saveFile(c, items);
      return items[idx];
    }),
  del: (c, key) =>
    enqueue(c, async () => {
      const items = await loadFile(c);
      const next = items.filter((r) => keyIn(c, r) !== key);
      if (next.length === items.length) return false;
      await saveFile(c, next);
      return true;
    }),
};

// ---- redis driver ----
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

// STORE_PREFIX separates environments sharing one Upstash database
// (e.g. STORE_PREFIX=dev locally, default "prod" on Vercel).
export function storePrefix(env: Env = process.env): string {
  const prefix = val(env.STORE_PREFIX) ?? "prod";
  if (!/^[A-Za-z0-9_-]+$/.test(prefix)) {
    throw new StoreConfigError("STORE_PREFIX may only contain letters, digits, '-' and '_'.");
  }
  return prefix;
}

export const redisKey = (c: CollectionName, env: Env = process.env) => `${storePrefix(env)}${isDemo() ? "-demo" : ""}:${c}`;

// Raw strings in and out: we parse JSON ourselves instead of trusting auto-deserialisation.
let redis: Redis | undefined;
const getRedis = (): Redis => (redis ??= new Redis({ ...redisConfig(), automaticDeserialization: false }));

// Atomic merge: HGET, decode, merge top-level keys (deep for mergeKeys, with "$if" guards),
// force the key field, HSET, return the new JSON. Returns nil (-> null) if the record is missing.
// Mirrors mergeRecord(). cjson may swap empty [] and {}; normalizeRecord() fixes that on read.
// KEYS[1] hash · ARGV[1] field · ARGV[2] patch JSON · ARGV[3] key field name · ARGV[4] mergeKeys JSON
// Lua tables hold both JSON arrays (keys 1..n) and objects, so one recursive merge covers
// "arrays by index" and "objects by key" exactly like deepMerge().
const UPDATE_LUA = `
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then return nil end
local rec = cjson.decode(raw)
local patch = cjson.decode(ARGV[2])
local function guard_fails(cur, p)
  local g = p['$if']
  if type(g) ~= 'table' then return false end
  if type(cur) ~= 'table' then return true end
  for f, v in pairs(g) do if cur[f] ~= v then return true end end
  return false
end
local function merge(cur, p)
  if type(p) ~= 'table' then return p end
  if guard_fails(cur, p) then return cur end
  if type(cur) ~= 'table' then cur = {} end
  for k, v in pairs(p) do if k ~= '$if' then cur[k] = merge(cur[k], v) end end
  return cur
end
if guard_fails(rec, patch) then return raw end
local deep = {}
for _, k in ipairs(cjson.decode(ARGV[4])) do deep[k] = true end
for k, v in pairs(patch) do
  if k ~= '$if' then
    if deep[k] then rec[k] = merge(rec[k], v) else rec[k] = v end
  end
end
rec[ARGV[3]] = ARGV[1]
local out = cjson.encode(rec)
redis.call('HSET', KEYS[1], ARGV[1], out)
return out
`;

// One-time move from the old layout (a string key holding a JSON array) to a hash.
// Compare-and-swap: only converts if the string is still exactly what we read, so two
// instances migrating at once can't double-write. The record JSON is built in JS, so
// migration never goes through cjson.
// KEYS[1] key · ARGV[1] old string value · ARGV[2..] field, json, field, json...
const MIGRATE_LUA = `
if redis.call('TYPE', KEYS[1])['ok'] ~= 'string' then return 0 end
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('DEL', KEYS[1])
for i = 2, #ARGV, 2 do redis.call('HSET', KEYS[1], ARGV[i], ARGV[i + 1]) end
return (#ARGV - 1) / 2
`;

const migrated = new Set<string>();
async function ensureHash(c: CollectionName): Promise<string> {
  const key = redisKey(c);
  if (migrated.has(key)) return key;
  const r = getRedis();
  if ((await r.type(key)) === "string") {
    const old = (await r.get<string>(key)) ?? "";
    let items: Rec[] = [];
    try {
      const parsed: unknown = JSON.parse(old);
      if (Array.isArray(parsed)) items = parsed as Rec[];
    } catch {
      throw new Error(`[store] ${key} holds a string that is not a JSON array; not migrating`);
    }
    const args = [old, ...items.flatMap((it) => [keyIn(c, it), JSON.stringify(it)])];
    const n = await r.eval<string[], number>(MIGRATE_LUA, [key], args);
    console.warn(`[store] migrated ${key} from a JSON-array string to a hash (${n} records)`);
  }
  migrated.add(key);
  return key;
}

const parse = (s: unknown): unknown => (typeof s === "string" ? JSON.parse(s) : s);

const redisDriver: Driver = {
  async all(c) {
    const flat = (await getRedis().hgetall(await ensureHash(c))) as unknown as string[] | null;
    const out: unknown[] = [];
    for (let i = 1; i < (flat?.length ?? 0); i += 2) out.push(parse(flat![i]));
    return out;
  },
  async get(c, key) {
    const raw = await getRedis().hget<string>(await ensureHash(c), key);
    return raw === null || raw === undefined ? undefined : parse(raw);
  },
  async insertNew(c, key, item) {
    return (await getRedis().hsetnx(await ensureHash(c), key, JSON.stringify(item))) === 1;
  },
  async put(c, key, item) {
    await getRedis().hset(await ensureHash(c), { [key]: JSON.stringify(item) });
  },
  async merge(c, key, patch, mergeKeys) {
    const out = await getRedis().eval<string[], string | null>(UPDATE_LUA, [await ensureHash(c)], [
      key,
      JSON.stringify(patch),
      KEY_FIELD[c],
      JSON.stringify(mergeKeys),
    ]);
    return out === null || out === undefined ? undefined : parse(out);
  },
  async del(c, key) {
    return (await getRedis().hdel(await ensureHash(c), key)) > 0;
  },
};

const driver = (): Driver => (process.env.STORE_DRIVER === "redis" ? redisDriver : fileDriver);

// JSON.stringify drops undefined values, so strip them up front: both drivers then see the same patch.
const definedOnly = (r: Rec): Rec => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined));

// ---- public API ----
export async function getAll<C extends CollectionName>(c: C): Promise<Item<C>[]> {
  const items = (await driver().all(c)).map((r) => normalizeRecord(c, r));
  return items.sort((a, b) => compareRecords(c, a as unknown as Rec, b as unknown as Rec));
}

export async function getById<C extends CollectionName>(c: C, key: string): Promise<Item<C> | undefined> {
  const raw = await driver().get(c, key);
  return raw === undefined ? undefined : normalizeRecord(c, raw);
}

export async function find<C extends CollectionName>(c: C, predicate: (item: Item<C>) => boolean): Promise<Item<C>[]> {
  return (await getAll(c)).filter(predicate);
}

function prepareNew<C extends CollectionName>(c: C, input: NewItem<C>): { key: string; item: Rec } {
  const item = definedOnly({ ...(input as unknown as Rec) });
  if (KEY_FIELD[c] === "id" && !item.id) item.id = nanoid(10);
  // Stable sort order: set createdAt on insert for collections sorted by it.
  if (SORT_FIELDS[c][0] === "createdAt" && !item.createdAt) item.createdAt = new Date().toISOString();
  return { key: keyIn(c, item), item };
}

// Throws StoreConflictError if the key already exists.
export async function insert<C extends CollectionName>(c: C, input: NewItem<C>): Promise<Item<C>> {
  const { key, item } = prepareNew(c, input);
  if (!(await driver().insertNew(c, key, item))) throw new StoreConflictError(c, key);
  return normalizeRecord(c, item);
}

// For natural keys (e.g. briefing `${workerId}:${date}`): if another request created the
// record first, return theirs. Two racing callers always end up with the same record.
export async function insertIfAbsent<C extends CollectionName>(
  c: C,
  input: NewItem<C>,
): Promise<{ item: Item<C>; created: boolean }> {
  const { key, item } = prepareNew(c, input);
  if (await driver().insertNew(c, key, item)) return { item: normalizeRecord(c, item), created: true };
  const existing = await getById(c, key);
  if (!existing) throw new Error(`${c}: ${key} vanished during insert`); // deleted in between
  return { item: existing, created: false };
}

// Atomic in both drivers: concurrent updates of different fields never overwrite each other.
export async function update<C extends CollectionName>(
  c: C,
  key: string,
  patch: Partial<Item<C>>,
  opts: UpdateOptions = {},
): Promise<Item<C> | undefined> {
  const raw = await driver().merge(c, key, definedOnly(patch as Rec), opts.mergeKeys ?? []);
  return raw === undefined ? undefined : normalizeRecord(c, raw);
}

export function remove<C extends CollectionName>(c: C, key: string): Promise<boolean> {
  return driver().del(c, key);
}

// ---- blobs (binary files, e.g. briefing videos) ----
// Redis: base64 in chunks under <prefix>:blob:<name>:<i>, plus a count key. Chunks keep each
// request well under Upstash's request-size limit. File driver: data/runtime/blobs/<name>.
const BLOB_CHUNK = 700_000; // base64 chars per chunk (~512 KB of video)
const blobName = (name: string) => {
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) throw new Error(`bad blob name: ${name}`);
  return name;
};
const blobKey = (name: string) => `${storePrefix()}${isDemo() ? "-demo" : ""}:blob:${blobName(name)}`;
const blobFile = (name: string) => path.join(RUNTIME_DIR(), "blobs", blobName(name));

export async function putBlob(name: string, data: Buffer): Promise<void> {
  if (process.env.STORE_DRIVER !== "redis") {
    await fs.mkdir(path.dirname(blobFile(name)), { recursive: true });
    await fs.writeFile(blobFile(name), data);
    return;
  }
  const r = getRedis();
  const key = blobKey(name);
  const b64 = data.toString("base64");
  const n = Math.ceil(b64.length / BLOB_CHUNK);
  for (let i = 0; i < n; i++) await r.set(`${key}:${i}`, b64.slice(i * BLOB_CHUNK, (i + 1) * BLOB_CHUNK));
  await r.set(key, String(n)); // written last: a half-written blob is never readable
}

export async function getBlob(name: string): Promise<Buffer | undefined> {
  if (process.env.STORE_DRIVER !== "redis") {
    try {
      return await fs.readFile(blobFile(name));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw e;
    }
  }
  const r = getRedis();
  const key = blobKey(name);
  const n = Number(await r.get<string>(key));
  if (!n) return undefined;
  const parts = await r.mget<string[]>(...Array.from({ length: n }, (_, i) => `${key}:${i}`));
  if (parts.some((p) => typeof p !== "string")) return undefined;
  return Buffer.from(parts.join(""), "base64");
}

export async function removeBlob(name: string): Promise<void> {
  if (process.env.STORE_DRIVER !== "redis") {
    await fs.rm(blobFile(name), { force: true });
    return;
  }
  const r = getRedis();
  const key = blobKey(name);
  const n = Number(await r.get<string>(key));
  await r.del(key, ...Array.from({ length: n || 0 }, (_, i) => `${key}:${i}`));
}

// Replace the whole record by key (last write wins). Used for closing checks and the profile.
export async function upsert<C extends CollectionName>(c: C, input: NewItem<C>): Promise<Item<C>> {
  const { key, item } = prepareNew(c, input);
  await driver().put(c, key, item);
  return normalizeRecord(c, item);
}
