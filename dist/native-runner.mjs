// @bun
// helper/src/native-entry.ts
import { mkdirSync as mkdirSync2, writeFileSync as writeFileSync2 } from "fs";
import { join as join3, resolve } from "path";

// extension/src/native-wire.ts
var CHUNK_CHARS = 48000;
var MAX_CHARS = 40000000;
var MAX_PARTS = Math.ceil(MAX_CHARS / CHUNK_CHARS);
function checksum(text) {
  let n = 2166136261;
  for (let i = 0;i < text.length; i++) {
    n ^= text.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return (n >>> 0).toString(16).padStart(8, "0");
}
function wireError(error) {
  return { message: String(error?.message || error).slice(0, 1000), code: typeof error?.code === "string" ? error.code : undefined, retryable: error?.retryable === true };
}

// helper/src/native-protocol.ts
function createNativeProtocol(source, idle, now = Date.now) {
  const tasks = new Map, uploads = new Map;
  let stopped = false;
  const valid = (id) => {
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
      throw Error("Invalid request ID.");
    return id;
  };
  function sweep() {
    for (const [id, row] of tasks)
      if (!row.pending && now() - row.at > 120000)
        tasks.delete(id);
    for (const [id, row] of uploads)
      if (now() - row.at > 120000)
        uploads.delete(id);
  }
  function result(id) {
    const row = tasks.get(valid(id));
    if (!row)
      throw Error("Native request expired. Refresh before retrying.");
    if (row.pending)
      return { pending: true };
    row.at = now();
    const text = row.text;
    return text.length <= CHUNK_CHARS ? JSON.parse(text) : { transfer: { id, total: Math.ceil(text.length / CHUNK_CHARS), characters: text.length, checksum: checksum(text) } };
  }
  return {
    async call(payload) {
      try {
        if (stopped)
          throw Error("Native extractor is stopping.");
        sweep();
        if (!payload || typeof payload !== "object")
          throw Error("Invalid native request.");
        if (payload.type === "idle")
          return { idle: idle() && ![...tasks.values()].some((t) => t.pending) && uploads.size === 0 };
        let data;
        if (payload.type === "upload") {
          valid(payload.id);
          if (uploads.has(payload.id) || tasks.has(payload.id))
            throw Error("Request already exists.");
          if (uploads.size >= 4 || !Number.isInteger(payload.characters) || payload.characters < 1 || payload.characters > MAX_CHARS || payload.total !== Math.ceil(payload.characters / CHUNK_CHARS) || !/^[a-f0-9]{8}$/.test(payload.checksum))
            throw Error("Invalid upload.");
          uploads.set(payload.id, { ...payload, text: "", index: 0, at: now() });
          data = {};
        } else if (payload.type === "upload-part") {
          const row = uploads.get(valid(payload.id));
          if (!row || payload.index !== row.index || typeof payload.text !== "string" || payload.text.length > CHUNK_CHARS || row.text.length + payload.text.length > row.characters)
            throw Error("Invalid upload chunk.");
          row.text += payload.text;
          row.index++;
          row.at = now();
          data = {};
        } else if (payload.type === "begin") {
          const id = valid(payload.id);
          if (tasks.has(id))
            return { data: result(id) };
          if (tasks.size >= 64)
            throw Error("Native extractor has too many pending requests.");
          let request = payload.request;
          if (payload.uploaded) {
            const row = uploads.get(id);
            uploads.delete(id);
            if (!row || row.index !== row.total || row.text.length !== row.characters || checksum(row.text) !== row.checksum)
              throw Error("Incomplete request upload.");
            request = JSON.parse(row.text);
          }
          if (!request || typeof request.path !== "string" || request.path.length > 200 || !request.path.startsWith("/"))
            throw Error("Invalid source request.");
          const row = { pending: true, at: now() };
          tasks.set(id, row);
          const finish = (value) => {
            if (stopped)
              return;
            let text = JSON.stringify(value);
            if (text.length > MAX_CHARS || [...tasks.values()].reduce((n, t) => n + (t.text?.length || 0), 0) + text.length > 120000000)
              text = JSON.stringify({ error: { message: "Native result is too large." } });
            row.text = text;
            row.pending = false;
            row.at = now();
          };
          Promise.resolve().then(() => source(request.path, request.body ?? {})).then((value) => finish({ data: value ?? null }), (error) => finish({ error: wireError(error) }));
          data = { pending: true };
        } else if (payload.type === "poll")
          data = result(payload.id);
        else if (payload.type === "chunk") {
          const row = tasks.get(valid(payload.id));
          if (!row || row.pending || !Number.isInteger(payload.index) || payload.index < 0 || payload.index >= Math.ceil(row.text.length / CHUNK_CHARS))
            throw Error("Invalid result chunk.");
          row.at = now();
          data = { index: payload.index, text: row.text.slice(payload.index * CHUNK_CHARS, (payload.index + 1) * CHUNK_CHARS) };
        } else if (payload.type === "release") {
          const id = valid(payload.id);
          uploads.delete(id);
          if (!tasks.get(id)?.pending)
            tasks.delete(id);
          data = {};
        } else
          throw Error("Unsupported native protocol operation.");
        return { data };
      } catch (error) {
        return { error: wireError(error) };
      }
    },
    stop() {
      stopped = true;
      tasks.clear();
      uploads.clear();
    },
    get pending() {
      return [...tasks.values()].some((t) => t.pending);
    }
  };
}

// helper/src/native-lock.ts
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from "fs";
import { join } from "path";
function acquireNativeLock(root, account, sessionId) {
  const dir = join(root, "locks");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, account + ".json");
  const owns = () => {
    try {
      return JSON.parse(readFileSync(path, "utf8")).sessionId === sessionId;
    } catch {
      return false;
    }
  };
  const claim = () => writeFileSync(path, JSON.stringify({ pid: process.pid, sessionId }), { flag: "wx", mode: 384 });
  try {
    claim();
  } catch (error) {
    if (error.code !== "EEXIST")
      throw error;
    let prior;
    try {
      prior = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      throw Error("Native profile lock is unreadable. Restore or inspect it before starting.");
    }
    if (!Number.isInteger(prior.pid) || prior.pid <= 0)
      throw Error("Invalid native profile lock.");
    let alive = true;
    try {
      process.kill(prior.pid, 0);
    } catch (e) {
      if (e.code === "ESRCH")
        alive = false;
    }
    if (alive)
      throw Object.assign(Error("This account already has a native extractor running. Wait for it to stop."), { code: "NATIVE_PROFILE_BUSY" });
    if (readFileSync(path, "utf8") !== JSON.stringify(prior))
      throw Error("Native profile lock changed. Retry.");
    unlinkSync(path);
    claim();
  }
  return () => {
    if (owns())
      unlinkSync(path);
  };
}

// helper/src/native-storage.ts
import { existsSync, readFileSync as readFileSync2, readdirSync } from "fs";
import { join as join2 } from "path";
import { createHash } from "crypto";
function nativeStorage(root, userId, payload) {
  if (typeof userId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(userId))
    throw Error("Invalid Lumiverse account.");
  const file = join2(root, "bootstrap.json"), legacyData = join2(root, "data");
  const hasBootstrap = existsSync(file);
  if (hasBootstrap) {
    const config = JSON.parse(readFileSync2(file, "utf8"));
    if (config?.schema !== 1 || !config.bindings || typeof config.bindings !== "object" || Array.isArray(config.bindings))
      throw Error("Native runtime setup is incomplete.");
    const binding = Object.hasOwn(config.bindings, userId) ? config.bindings[userId] : undefined;
    if (binding !== undefined) {
      if (!binding || payload.installationMissing || binding.account !== payload.expectedAccount || binding.installation !== payload.legacyInstallation)
        throw Error("Native data migration is not configured for this Lumiverse account. Your existing helper data has not been changed.");
      if (typeof binding.account !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(binding.account))
        throw Error("Invalid migrated account.");
      if (!existsSync(join2(legacyData, "migration-complete.json")))
        throw Error("Native data migration is incomplete.");
      return { account: binding.account, dataRoot: legacyData, mode: "migrated" };
    }
  } else if (existsSync(legacyData) && readdirSync(legacyData).length) {
    throw Error("Existing native data has no migration binding. Restore bootstrap.json before starting; your data has not been changed.");
  }
  const reinstall = !hasBootstrap && payload.installationMissing === true && payload.legacyInstallation === null && typeof payload.expectedAccount === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(payload.expectedAccount);
  if (payload.expectedAccount != null && !reinstall)
    throw Error("Existing helper account needs migration before native Character Browser can start. Your helper data has not been changed.");
  const account = "fresh-" + createHash("sha256").update(userId).digest("hex");
  return { account, dataRoot: join2(root, "fresh-users", account, "data"), mode: "fresh" };
}

// helper/src/native-entry.ts
if (import.meta.main && process.argv[2] === "--card-pulls-benchmark") {
  const directory = resolve(process.argv[3] || "");
  if (!process.argv[3] || process.env.CARD_PULLS_RUNTIME_ROOT !== directory)
    throw Error("Invalid benchmark workspace.");
  globalThis.fetch = async () => {
    throw Error("Source requests are disabled during the local benchmark.");
  };
  const module = await import(new URL("./native-service.js", import.meta.url).href);
  await module.benchmarkWorker(directory);
}
function start(context) {
  let service, protocol, initializing, closing, stopped = false, release;
  const root = resolve(process.cwd(), "..", "native-runtime");
  const diagnostic = (event) => {
    try {
      mkdirSync2(join3(root, "logs"), { recursive: true });
      writeFileSync2(join3(root, "logs", context.sessionId + ".json"), JSON.stringify({ event, sessionId: context.sessionId, at: Date.now() }));
    } catch {}
  };
  async function initialize(payload) {
    if (stopped || context.signal.aborted)
      throw Error("Native extractor is stopping.");
    const { account, dataRoot, mode } = nativeStorage(root, context.userId, payload);
    release = acquireNativeLock(root, account, context.sessionId);
    mkdirSync2(dataRoot, { recursive: true });
    process.env.CARD_PULLS_DATA_DIR = dataRoot;
    process.env.CARD_PULLS_RUNTIME_ROOT = root;
    process.env.LOCALAPPDATA = join3(root, "runtime-cache");
    process.env.XDG_CACHE_HOME = join3(root, "runtime-cache");
    if (process.platform === "darwin") {
      process.env.HOME = join3(root, "runtime-home");
      mkdirSync2(process.env.HOME, { recursive: true });
    }
    process.env.CARD_PULLS_GUARD_PATH = join3(process.cwd(), "dist", "native-assets", "retrieval-guard");
    const serviceEntry = new URL("./native-service.js", import.meta.url).href;
    const module = await import(serviceEntry);
    if (stopped || context.signal.aborted)
      throw Error("Native extractor is stopping.");
    service = module.createSourceService(account, context.sessionId, root);
    protocol = createNativeProtocol(service.source, service.idle);
    return { storageMode: mode, credentialMigration: service.credentials.migration() };
  }
  function stop() {
    return closing ??= (async () => {
      stopped = true;
      protocol?.stop();
      diagnostic("stopping");
      try {
        await initializing?.catch(() => {});
        await service?.stop();
        diagnostic("stopped");
      } finally {
        release?.();
      }
    })();
  }
  context.signal.addEventListener("abort", () => {
    stop().catch(() => diagnostic("stop-failed"));
  }, { once: true });
  return { async call(payload) {
    try {
      context.signal.throwIfAborted();
      if (payload?.type === "initialize") {
        if (protocol)
          throw Error("The native extractor is already initialized.");
        initializing ??= initialize(payload);
        return { data: await initializing };
      }
      if (!protocol)
        throw Error("Initialize the native extractor first.");
      if (payload?.type === "credentials-initialize") {
        service.credentials.activate(payload);
        initializing = undefined;
        diagnostic("ready");
        return { data: { ready: true } };
      }
      if (!service.credentials.ready)
        throw Error("Initialize credential storage first.");
      const result = payload?.type === "credential-ack" ? (service.credentials.acknowledge(payload), { data: {} }) : await protocol.call(payload);
      const writes = service.credentials.writes();
      return writes.length ? { ...result, credentialWrites: writes } : result;
    } catch (error) {
      return { error: wireError(error) };
    }
  }, stop };
}
export {
  start as default
};
