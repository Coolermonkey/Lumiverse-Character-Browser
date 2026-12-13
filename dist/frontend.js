// extension/src/reader-layout.ts
function readerHeight(viewport, scale = 1, limit = 900) {
  const zoom = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return Math.max(80, Math.min(limit, (viewport - Math.min(112, viewport * 0.18)) / zoom));
}
function fitReader(body, limit = 900) {
  const doc = body.ownerDocument, win = doc.defaultView;
  if (!win)
    return () => {};
  const update = () => {
    const scale = Number.parseFloat(win.getComputedStyle(body).getPropertyValue("--lumiverse-ui-scale")) || 1;
    const height = readerHeight(win.visualViewport?.height || win.innerHeight, scale, limit) + "px";
    if (body.style.height !== height)
      body.style.height = height;
    body.style.maxHeight = "100%";
  };
  update();
  win.addEventListener("resize", update);
  win.visualViewport?.addEventListener("resize", update);
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
  observer?.observe(doc.documentElement);
  return () => {
    win.removeEventListener("resize", update);
    win.visualViewport?.removeEventListener("resize", update);
    observer?.disconnect();
  };
}
var disclosureCss = `
.jar-native details.cp-disclosure{min-width:0;border:1px solid var(--cp-line,#ffffff25);border-radius:10px;padding:0;margin:12px 0;background:var(--cp-fill,#ffffff06);overflow:hidden}
.jar-native details.cp-disclosure>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;list-style:none;cursor:pointer;min-height:48px;padding:12px 14px;color:var(--cp-text,inherit);font-size:14px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}
.jar-native details.cp-disclosure>summary::-webkit-details-marker{display:none}
.jar-native details.cp-disclosure>summary:after{content:'';flex:none;width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin-right:3px}
.jar-native details.cp-disclosure[open]>summary:after{transform:rotate(225deg)}
.jar-native details.cp-disclosure[open]>summary{border-bottom:1px solid var(--cp-line,#ffffff25)}
.jar-native details.cp-disclosure>summary:hover{background:var(--cp-raised,#ffffff09)}
.jar-native details.cp-disclosure>summary:focus-visible{outline:2px solid var(--cp-accent,#a982dc);outline-offset:-3px;border-radius:8px}
.jar-native details.cp-disclosure>:not(summary){margin:12px 14px}
.jar-native details.cp-disclosure>ul,.jar-native details.cp-disclosure>ol{padding-left:20px}
.jar-native details.review-notices.cp-disclosure{margin:12px 14px}
.jar-native .following-note{font-size:13px;line-height:1.5;margin:0 0 12px}
`;

// extension/shared/browser-benchmark.ts
var benchmarkActive = (state) => state.status === "running" || state.status === "canceling";

// extension/src/developer-settings.ts
var developerSettingsCss = `
.jar-native .developer-settings{min-width:0}
.jar-native .developer-settings .benchmark-actions{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}
.jar-native .developer-settings progress{display:block;width:100%;height:12px;accent-color:var(--cp-accent,#b997eb);margin:12px 0}
.jar-native .benchmark-status{overflow-wrap:anywhere}.jar-native .benchmark-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px;margin:16px 0}
.jar-native .benchmark-mode{min-width:0;padding:14px;background:var(--cp-fill,#ffffff08);border:1px solid var(--cp-line,#ffffff25);border-radius:10px}
.jar-native .benchmark-mode:only-child{max-width:48rem}.jar-native .benchmark-mode:only-child dl>div:first-child{border-top:0}
.jar-native .benchmark-mode h4{margin:0 0 10px;font-size:16px}.jar-native .benchmark-mode dl{margin:0}.jar-native .benchmark-mode dl>div{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:8px 0;border-top:1px solid var(--cp-line,#ffffff20)}
.jar-native .benchmark-mode dt{font-size:13px;min-width:0}.jar-native .benchmark-mode dd{margin:0;text-align:right;flex:none;font-variant-numeric:tabular-nums;font-size:14px}
.jar-native .benchmark-mode dd small{display:block;font-size:11px;color:var(--cp-muted,#aaa5b7)}
.jar-native .benchmark-report{max-height:240px;overflow:auto;font:12px monospace;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
@container pulls (max-width:480px){.jar-native .section-switcher[aria-label="Settings sections"]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
function createDeveloperSettings(parent, request) {
  const doc = parent.ownerDocument, section = doc.createElement("section");
  section.className = "developer-settings";
  parent.append(section);
  const el = (tag, text, into = section) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    into.append(node);
    return node;
  };
  el("h2", "Browser benchmark");
  el("p", "Measure browser speed and resource use on the computer running Lumiverse. This requires browser integration and takes just over a minute.");
  el("p", "Finish other Character Browser tasks first. The test uses a temporary profile and sample cards. Your accounts and downloads stay unchanged.").className = "muted";
  const actions = el("div", "");
  actions.className = "benchmark-actions";
  const start = el("button", "Run benchmark", actions);
  start.type = "button";
  start.className = "primary";
  start.disabled = true;
  const cancel = el("button", "Cancel benchmark", actions);
  cancel.type = "button";
  cancel.hidden = true;
  const retry = el("button", "Check benchmark status", actions);
  retry.type = "button";
  retry.hidden = true;
  const status = el("p", "Checking benchmark status…");
  status.className = "benchmark-status";
  status.setAttribute("role", "status");
  const progress = el("progress", "");
  progress.max = 100;
  progress.value = 0;
  progress.hidden = true;
  progress.setAttribute("aria-label", "Benchmark progress");
  const results = el("section", "");
  results.setAttribute("aria-label", "Benchmark results");
  const note = el("p", "Measurements cover the test worker and its browser processes only. They exclude the rest of Lumiverse, website delays, extractions and AI models. Results do not establish minimum system requirements.");
  note.className = "muted";
  let dead = false, action = false, checking = false, revision = 0, timer, state, rendered, downloadUrl;
  const ms = (n) => n >= 1000 ? (n / 1000).toFixed(2) + " s" : Math.round(n) + " ms";
  const memory = (n) => n === null ? "Unavailable" : (n / (1024 * 1024)).toFixed(0) + " MiB";
  function revoke() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = undefined;
    }
  }
  function renderReport(report) {
    if (report === rendered)
      return;
    if (report && rendered?.startedAt === report.startedAt)
      return;
    rendered = report;
    revoke();
    results.replaceChildren();
    if (!report)
      return;
    const comparison = report.modes.length === 2;
    el("h3", comparison ? "Previous two-mode comparison" : "Last completed benchmark", results);
    el("p", new Date(report.startedAt).toLocaleString() + " · " + report.environment.platform + " " + report.environment.arch + " · " + report.environment.logicalCpus + " logical CPUs · " + (report.environment.totalMemoryBytes / 1024 ** 3).toFixed(1) + " GiB RAM", results).className = "muted";
    if (report.otherActivityDetected)
      el("p", "Other Character Browser work ran during this test. Repeat while idle for more accurate results.", results);
    const grid = el("div", "", results);
    grid.className = "benchmark-results";
    for (const mode of ["efficiency", "performance"]) {
      const result = report.modes.find((row) => row.mode === mode);
      if (!result)
        continue;
      const card = el("article", "", grid);
      card.className = "benchmark-mode";
      if (comparison)
        el("h4", mode === "efficiency" ? "Efficiency" : "Performance", card);
      const list = el("dl", "", card);
      const row = (label, value, detail) => {
        const pair = el("div", "", list);
        el("dt", label, pair);
        const answer = el("dd", value, pair);
        if (detail)
          el("small", detail, answer);
      };
      row("Fresh browser + first load", ms(result.startupMs));
      for (const [label, stats] of [["Repeat load", result.warm], ["Preview during scan", result.duringScan]])
        row(label, ms(stats.medianMs) + " median", ms(stats.p95Ms) + " p95 · " + stats.count + " runs");
      row("Cancel + reopen", ms(result.cancelAndReopenMs));
      row("Peak test tabs", String(result.peakTabs));
      row("Idle browser closed", result.idleClosed ? "Yes · " + ms(result.idleCloseMs) : "Not observed");
      const resources = result.resources;
      if (resources) {
        row(resources.memoryKind === "private-bytes" ? "Peak private memory" : "Peak summed RSS", memory(resources.peakMemoryBytes));
        row("After idle cleanup", memory(resources.idleMemoryBytes));
        row(resources.activeCpuPercent == null ? "Average CPU (whole run)" : "Average CPU while testing", (resources.activeCpuPercent ?? resources.averageCpuPercent).toFixed(1) + "%", "100% = one logical CPU");
        el("p", resources.samples + " resource samples" + (resources.unavailableSamples ? " · " + resources.unavailableSamples + " unavailable" : "") + ". " + (resources.memoryKind === "private-bytes" ? "Private memory is committed memory, not physical RAM usage." : "Summed RSS may count shared memory more than once."), card).className = "muted";
      } else
        el("p", "Memory and CPU measurements are unavailable on this system. Timing results are still valid.", card).className = "muted";
    }
    el("p", "Memory is sampled about once per second, so brief peaks may be missed. With only a few repetitions, p95 is close to the slowest measured run.", results).className = "muted";
    const exportRow = el("div", "", results);
    exportRow.className = "benchmark-actions";
    const download = el("button", "Download results JSON", exportRow);
    download.type = "button";
    const details = el("details", "", results);
    details.className = "cp-disclosure";
    el("summary", "View report", details);
    const json = JSON.stringify(report, null, 2);
    el("pre", json, details).className = "benchmark-report";
    download.onclick = () => {
      try {
        revoke();
        downloadUrl = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const link = el("a", "", exportRow);
        link.href = downloadUrl;
        link.download = "character-browser-benchmark-" + report.startedAt.slice(0, 10) + ".json";
        link.click();
        link.remove();
      } catch {
        details.open = true;
        status.textContent = "Download is unavailable in this browser. You can copy the report below.";
      }
    };
    el("p", "The report contains timings, resource measurements, platform, CPU count, total RAM and build versions. It contains no cards, account details or local paths.", results).className = "muted";
  }
  function paint(value) {
    if (dead)
      return;
    if (!value || !["idle", "running", "canceling", "complete", "canceled", "failed"].includes(value.status))
      throw Error("Benchmark status is unavailable. Update Character Browser and retry.");
    state = value;
    const running = benchmarkActive(value);
    start.disabled = action || running;
    cancel.hidden = !running;
    cancel.disabled = action || value.status === "canceling";
    progress.hidden = !running;
    progress.value = Number.isFinite(value.progress) ? value.progress : 0;
    status.textContent = value.error || value.phase || (running ? "Running benchmark…" : "");
    retry.hidden = true;
    renderReport(value.report);
    clearTimeout(timer);
    if (running)
      timer = setTimeout(() => {
        refresh();
      }, 1000);
  }
  async function refresh() {
    if (dead || checking || action)
      return;
    checking = true;
    const generation = revision;
    try {
      const value = await request("browser-benchmark-status");
      if (generation === revision)
        paint(value);
    } catch (error) {
      if (!dead && generation === revision) {
        status.textContent = error?.message || "Could not check benchmark status.";
        retry.hidden = false;
        start.disabled = true;
        clearTimeout(timer);
        if (state && benchmarkActive(state))
          timer = setTimeout(() => {
            refresh();
          }, 3000);
      }
    } finally {
      checking = false;
    }
  }
  async function perform(command) {
    if (dead || action)
      return;
    action = true;
    revision++;
    clearTimeout(timer);
    start.disabled = true;
    cancel.disabled = true;
    retry.hidden = true;
    try {
      const value = await request(command);
      action = false;
      paint(value);
    } catch (error) {
      action = false;
      if (!dead) {
        status.textContent = error?.message || "Could not update benchmark.";
        retry.hidden = false;
        start.disabled = true;
        cancel.disabled = false;
      }
    }
  }
  start.onclick = () => {
    perform("browser-benchmark-start");
  };
  cancel.onclick = () => {
    perform("browser-benchmark-cancel");
  };
  retry.onclick = () => {
    refresh();
  };
  refresh();
  return { refresh, dispose() {
    dead = true;
    clearTimeout(timer);
    revoke();
    section.remove();
  } };
}

// extension/src/transport.ts
class Reassembler {
  pending = new Map;
  accept(frame) {
    for (const [key, v] of this.pending)
      if (Date.now() - v.time > 60000)
        this.pending.delete(key);
    if (!frame?._jarChunk)
      return frame;
    const fail = () => {
      this.pending.delete(frame.requestId);
      throw new Error("Interrupted card preview. Reload the capture.");
    };
    if (typeof frame.requestId !== "string" || typeof frame.text !== "string" || frame.text.length > 128000 || !Number.isInteger(frame.total) || frame.total < 1 || frame.total > 384 || !Number.isInteger(frame.index))
      return fail();
    if (frame.index === 0) {
      if (this.pending.size >= 4)
        return fail();
      this.pending.set(frame.requestId, { parts: [], total: frame.total, time: Date.now() });
    }
    const state = this.pending.get(frame.requestId);
    if (!state || state.total !== frame.total || state.parts.length !== frame.index)
      return fail();
    state.parts.push(frame.text);
    if (state.parts.length !== state.total)
      return;
    this.pending.delete(frame.requestId);
    const result = JSON.parse(state.parts.join(""));
    if (result.requestId !== frame.requestId || result._jarChunk)
      return fail();
    return result;
  }
  forget(requestId) {
    this.pending.delete(requestId);
  }
  clear() {
    this.pending.clear();
  }
}

// extension/src/helper-transport.ts
function createHelperTransport(ctx) {
  const pending = new Map, chunks = new Reassembler;
  let disposed = false;
  const interrupted = () => Object.assign(Error("Connection interrupted."), { retryable: true, code: "CONNECTION_INTERRUPTED" });
  const off = ctx.onBackendMessage((frame) => {
    if (!pending.has(frame?.requestId))
      return;
    let value;
    try {
      value = chunks.accept(frame);
    } catch {
      const entry = pending.get(frame?.requestId);
      if (entry) {
        pending.delete(frame.requestId);
        clearTimeout(entry.timer);
        entry.off();
        entry.reject(interrupted());
      }
      return;
    }
    if (!value || value.channel !== "card-pulls-v1")
      return;
    const entry = pending.get(value.requestId);
    if (!entry)
      return;
    pending.delete(value.requestId);
    clearTimeout(entry.timer);
    entry.off();
    if (value.error)
      entry.reject(Object.assign(Error(value.error), { retryable: value.retryable === true, code: value.code }));
    else
      entry.resolve(value.data);
  });
  return {
    request(command, args = {}, timeout = ["datacat-client", "janitor-chat-greetings"].includes(command) ? 95000 : 60000, signal) {
      return new Promise((resolve, reject) => {
        if (disposed) {
          reject(Error("Character Browser is closed."));
          return;
        }
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        const id = ctx.uuid.v4();
        const detach = () => {
          signal?.removeEventListener("abort", abort);
          chunks.forget(id);
        };
        const abort = () => {
          pending.delete(id);
          clearTimeout(timer);
          detach();
          reject(signal?.reason);
        };
        const timer = setTimeout(() => {
          pending.delete(id);
          detach();
          reject(interrupted());
        }, timeout);
        const read = ["state", "job", "safety", "list", "accounts", "receipt", "gallery", "tag-options"].includes(command) || command === "start" && args.transient === true;
        pending.set(id, { read, resolve, reject, timer, off: detach });
        signal?.addEventListener("abort", abort, { once: true });
        try {
          ctx.sendToBackend({ channel: "card-pulls-v1", requestId: id, command, args });
        } catch {
          pending.delete(id);
          clearTimeout(timer);
          detach();
          reject(interrupted());
        }
      });
    },
    interruptReads() {
      for (const [id, entry] of pending)
        if (entry.read) {
          pending.delete(id);
          clearTimeout(entry.timer);
          entry.off();
          entry.reject(interrupted());
        }
    },
    dispose() {
      disposed = true;
      off();
      chunks.clear();
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.off();
        entry.reject(Error("Character Browser is closed."));
      }
      pending.clear();
    }
  };
}

// extension/src/cancelable-read.ts
async function cancelableRead(request, uuid, command, args, signal) {
  if (command === "card-favorite" && args.liked !== undefined)
    throw Error("Like changes cannot be sent as preview reads.");
  signal?.throwIfAborted();
  const readKey = uuid();
  let canceled = false;
  const cancel = () => {
    if (canceled)
      return;
    canceled = true;
    request("cancel-read", { readKey }).catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    return await request(command, { ...args, readKey }, undefined, signal);
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}
async function setJanitorFavorite(request, uuid, id, liked, signal) {
  signal.throwIfAborted();
  const waitKey = uuid();
  const cancel = () => {
    request("cancel-read", { readKey: waitKey }).catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    return await request("card-favorite", { source: "janitor", id, liked, waitKey });
  } catch (error) {
    if (!signal.aborted)
      cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

// extension/src/automatic-greetings.ts
async function loadJanitorGreetings(request, uuid, url, requestId, signal) {
  signal.throwIfAborted();
  const readKey = uuid(), deadline = Date.now() + 60000;
  let canceled = false;
  const cancel = () => {
    if (canceled)
      return;
    canceled = true;
    request("cancel-read", { readKey }).catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;; ) {
      signal.throwIfAborted();
      try {
        return await request("janitor-chat-greetings", { url, requestId, readKey }, undefined, signal);
      } catch (error) {
        if (error?.code !== "GREETINGS_BUSY" || Date.now() >= deadline)
          throw error;
        await new Promise((resolve, reject) => {
          const abort = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            reject(signal.reason);
          };
          const timer = setTimeout(() => {
            signal.removeEventListener("abort", abort);
            resolve();
          }, 300);
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted)
            abort();
        });
      }
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

// extension/shared/extraction-profile.ts
var JANITOR_EXTRACTION_PROFILE = Object.freeze({
  channel: "master",
  extractor: "basic",
  allowHiddenDefinition: true,
  advancedRecovery: false
});
// extension/package.json
var displayVersion = "Beta V1";

// extension/src/native-panel.ts
function createNativePanel(root, request, connected, onStatus) {
  const add = (tag, text = "") => {
    const node = document.createElement(tag);
    node.textContent = text;
    root.append(node);
    return node;
  };
  add("h2", displayVersion + " · Basic extractor");
  add("p", "Downloads character definitions, greetings, scripts, and directly available lorebooks.");
  add("p", JANITOR_EXTRACTION_PROFILE.allowHiddenDefinition ? "This build also supports hidden character definitions." : "This build supports publicly available character definitions.");
  add("p", "Lore recovery, recovery tests, and model assistance are not included.").className = "muted";
  add("p", "Character Browser runs in Lumiverse without a separate helper or pairing code.");
  const state = add("p", "Checking extractor…");
  state.setAttribute("role", "status");
  const detail = add("p");
  const check = add("button", "Check extractor");
  check.type = "button";
  let timer;
  function update(result) {
    if (!result)
      return;
    state.textContent = result.connected ? "Ready · " + result.version : "Extractor needs attention";
    detail.textContent = result.connected ? "Use the account menu in Browse to sign in to each site." : result.error || "Check the Native execution permission in Lumiverse Extensions.";
  }
  async function refresh() {
    clearTimeout(timer);
    check.disabled = true;
    try {
      const result = await request("helper-status"), installing = result.browserSetup?.status === "installing";
      update(result);
      onStatus?.(result);
      if (installing)
        timer = setTimeout(() => {
          if (root.isConnected)
            refresh();
        }, 1500);
      return result.connected && result.browserReady;
    } catch (error) {
      state.textContent = "Unable to check extractor";
      detail.textContent = error.message;
      return false;
    } finally {
      check.disabled = false;
    }
  }
  check.onclick = async () => {
    if (await refresh())
      connected();
  };
  refresh();
  return { refresh, update };
}

// extension/src/browse-setup.ts
function createBrowseSetup(root, request, actions) {
  const add = (tag, text = "") => {
    const node = root.ownerDocument.createElement(tag);
    node.textContent = text;
    root.append(node);
    return node;
  };
  root.className = "browse-setup";
  root.setAttribute("aria-label", "JanitorAI setup");
  const heading = add("h3"), message = add("p");
  message.id = "janitor-browser-guidance";
  message.setAttribute("role", "status");
  const install = add("button", "Open Settings"), login = add("button", "Sign in to JanitorAI"), retry = add("button", "Check setup");
  install.className = login.className = "primary";
  const note = add("small", "The browser installs on the computer running Lumiverse.");
  note.className = "muted";
  for (const button of [install, login, retry])
    button.type = "button";
  let health, account = "unknown", source = "janitor", busy = false, dead = false, requestError = "", refreshId = 0, timer;
  function browserMissing() {
    return !health?.connected || !health?.browserReady;
  }
  function blocked() {
    return !health?.connected || !health?.browserReady || account !== "signed_in";
  }
  function render() {
    root.hidden = source !== "janitor" || !blocked();
    const installing = busy || health?.browserSetup?.status === "installing";
    const failed = !!requestError || health?.browserSetup?.status === "failed";
    heading.textContent = !health ? "Checking browser setup…" : !health.connected ? "Enable the extractor" : !health.browserReady ? installing ? "Installing browser…" : failed ? "Browser installation needs attention" : "Set up JanitorAI browsing" : "Sign in to browse JanitorAI";
    message.textContent = !health ? "Checking the browser on your Lumiverse computer." : !health.connected ? health.error || "Enable Native execution for Character Browser in Extensions." : !health.browserReady ? requestError || health.browserSetup?.error || (installing ? "Browser setup is running on your Lumiverse computer." : "JanitorAI requires the browser. Install it in Settings or choose another site.") : "Character Browser checks for an existing session when you sign in. Previewing a card with missing greetings can create a chat in your JanitorAI history. No message is sent.";
    install.hidden = !health || !browserMissing();
    install.disabled = installing;
    login.hidden = browserMissing();
    retry.hidden = !health || installing || health.connected && !failed && browserMissing();
    note.hidden = !health?.connected || health.browserReady || installing;
  }
  function publish() {
    render();
    actions.status?.(requestError ? { ...health, browserSetup: { status: "failed", error: requestError } } : busy ? { ...health, browserSetup: { status: "installing" } } : health);
    actions.changed();
  }
  function update(value) {
    if (dead)
      return;
    health = value;
    if (health?.browserReady || health?.browserSetup?.status === "installing")
      requestError = "";
    publish();
    clearTimeout(timer);
    if (health?.browserSetup?.status === "installing")
      timer = setTimeout(() => void refresh(), 1500);
  }
  async function refresh() {
    const id = ++refreshId;
    try {
      const value = await request("helper-status");
      if (!dead && id === refreshId)
        update(value);
    } catch (e) {
      if (!dead && id === refreshId)
        update({ connected: false, error: e.message });
    }
  }
  install.onclick = () => actions.setup?.();
  login.onclick = async () => {
    login.disabled = true;
    try {
      await actions.login();
    } catch (e) {
      message.textContent = e.message;
    } finally {
      login.disabled = false;
    }
  };
  retry.onclick = () => void refresh();
  render();
  return { refresh, update, blocked, browserMissing, activate() {
    if (dead)
      return;
    refresh();
  }, account(value) {
    account = value;
    render();
    actions.changed();
  }, select(value) {
    source = value;
    render();
  }, dispose() {
    dead = true;
    refreshId++;
    clearTimeout(timer);
  } };
}
var browseSetupCss = `
.jar-native .browse-setup{text-align:center;padding:32px 12px;max-width:460px;margin:0 auto;overflow-wrap:anywhere}
.jar-native .browse-setup h3{font-size:20px;margin:0 0 10px}.jar-native .browse-setup p{margin:0 0 20px;line-height:1.55;color:var(--text-secondary,#b8afc3)}
.jar-native .browse-setup button{min-height:44px;margin:0 4px 8px}.jar-native .browse-setup small{display:block;margin-top:6px}
.jar-native .source-panel.setup-blocked>:not(.browse-controls):not(.browse-setup):not(.browse-startup-error):not(.browse-startup-retry){display:none!important}
.jar-native .source-panel.startup-failed>.browse-setup{display:none}
.jar-native .setup-blocked .search-row,.jar-native .setup-blocked .browse-toolbar{opacity:.45}
`;

// extension/src/browser-onboarding.ts
function createBrowserOnboarding(workspace, settings, request, changed, showDatacat = false) {
  const doc = workspace.ownerDocument;
  const make = (parent, tag, text = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
  };
  const section = make(settings, "section");
  section.className = "browser-integration";
  settings.prepend(section);
  make(section, "h2", "Browser integration");
  const state = make(section, "p", "Checking…");
  state.setAttribute("role", "status");
  const description = make(section, "p", "Required for JanitorAI and built-in sign-in on Chub.ai and Saucepan.");
  const setup = make(section, "button", "Set up browser");
  setup.type = "button";
  setup.className = "primary";
  setup.onclick = () => open();
  const note = make(section, "small", "Nothing downloads until you choose Install browser.");
  const overlay = doc.createElement("div");
  overlay.className = "jar-native browser-onboarding";
  overlay.hidden = true;
  doc.body.append(overlay);
  const dialog = make(overlay, "section");
  dialog.className = "browser-setup-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", "Browser integration setup");
  dialog.tabIndex = -1;
  const header = make(dialog, "p", "Character Browser · Getting started");
  header.className = "setup-eyebrow";
  const heading = make(dialog, "h2"), intro = make(dialog, "p");
  const welcome = make(dialog, "section");
  make(welcome, "h3", "Add browser integration");
  const optional = make(welcome, "span", "Optional");
  optional.className = "setup-optional";
  make(welcome, "p", "JanitorAI requires the browser. You can skip setup and browse other sites with limited features.");
  const details = make(welcome, "details");
  details.className = "cp-disclosure";
  make(details, "summary", "Which features need it?");
  const list = make(details, "ul");
  for (const [site, text] of [
    ["JanitorAI", "Required for browsing and downloads. Opening a preview with missing greetings can create a chat in your JanitorAI history. No message is sent."],
    ["Chub.ai", "Enables built-in sign-in, extra gallery images and linked lorebooks."],
    ["Saucepan", "Enables sign-in. Your account determines which cards you can access."],
    ...showDatacat ? [["Datacat", "Experimental. Account linking requires an approved client ID."]] : []
  ]) {
    const item = make(list, "li");
    make(item, "strong", site + ": ");
    item.append(text);
  }
  make(welcome, "p", "The browser installs on the computer running Lumiverse, even when you use a phone.").className = "muted";
  const progress = make(dialog, "section");
  progress.className = "browser-install-progress";
  const phase = make(progress, "p"), bar = make(progress, "progress");
  bar.max = 100;
  bar.setAttribute("aria-label", "Browser download progress");
  const bytes = make(progress, "p");
  bytes.className = "muted";
  const wait = make(progress, "p", "Character Browser will be available once setup finishes. You can cancel at any time.");
  const error = make(dialog, "p");
  error.className = "status error";
  error.setAttribute("role", "alert");
  error.hidden = true;
  const actions = make(dialog, "div");
  actions.className = "setup-actions";
  const install = make(actions, "button", "Install browser"), later = make(actions, "button", "Maybe later"), cancel = make(actions, "button", "Cancel download"), continueButton = make(actions, "button", "Continue to Character Browser");
  for (const b of [install, later, cancel, continueButton])
    b.type = "button";
  install.className = continueButton.className = "primary";
  const foot = make(dialog, "small", "You can install it later in Settings.");
  let health, activated = false, checked = false, checking, dismissed = false, dead = false, visible = false, busy = false, canceling = false, finishing = false, attempted = false, message = "", previousFocus = null;
  let timer, attentionTimer;
  function highlight() {
    if (dead)
      return;
    clearTimeout(attentionTimer);
    section.classList.remove("browser-integration-attention");
    section.scrollIntoView?.({ block: "start", behavior: "instant" });
    section.offsetWidth;
    section.classList.add("browser-integration-attention");
    if (!setup.hidden)
      setup.focus({ preventScroll: true });
    attentionTimer = setTimeout(() => section.classList.remove("browser-integration-attention"), 3000);
  }
  const installing = () => busy || canceling || ["installing", "canceling"].includes(health?.browserSetup?.status);
  function render() {
    const running = installing(), ready = health?.browserReady === true && !running;
    state.textContent = ready ? "Installed" : running ? "Installation in progress" : health ? "Not installed" : "Checking…";
    state.className = ready ? "browser-installed" : "";
    for (const node of [description, setup, note])
      node.hidden = ready;
    setup.textContent = running ? "View installation" : "Set up browser";
    welcome.hidden = running || ready;
    progress.hidden = !running && !ready;
    const stage = health?.browserSetup?.phase;
    heading.textContent = ready ? "Browser ready" : canceling || health?.browserSetup?.status === "canceling" ? "Canceling installation…" : running ? stage === "downloading" ? "Downloading browser" : stage === "installing" ? "Installing browser" : "Preparing download…" : "Welcome to Character Browser";
    intro.textContent = ready ? "Browser integration is installed and ready to use." : running ? "Setting up browser integration on your Lumiverse computer." : "Find characters, explore their lorebooks and galleries, and bring your favorites into Lumiverse.";
    const downloaded = Number(health?.browserSetup?.downloaded) || 0, total = Number(health?.browserSetup?.total) || 0;
    const percent = total > 0 ? Math.min(100, Math.max(0, Math.floor(downloaded / total * 100))) : null;
    phase.textContent = ready ? "Setup complete" : canceling ? "Stopping the installer and cleaning up…" : stage === "installing" ? "Unpacking and checking files…" : stage === "downloading" ? percent === null ? "Downloading…" : `Downloading · ${percent}%` : "Finding the browser package…";
    if (ready)
      bar.value = 100;
    else if (stage === "downloading" && percent !== null)
      bar.value = percent;
    else
      bar.removeAttribute("value");
    bytes.textContent = stage === "downloading" ? `${(downloaded / 1048576).toFixed(1)} MB${total > 0 ? " of " + (total / 1048576).toFixed(1) + " MB" : ""}` : "";
    wait.hidden = ready;
    error.hidden = !message;
    error.textContent = message;
    install.hidden = later.hidden = running || ready;
    cancel.hidden = !running;
    continueButton.hidden = !ready;
    install.disabled = later.disabled = continueButton.disabled = finishing;
    cancel.disabled = busy || canceling || health?.browserSetup?.status === "canceling";
    cancel.textContent = canceling || health?.browserSetup?.status === "canceling" ? "Canceling…" : stage === "installing" ? "Cancel installation" : "Cancel download";
    foot.hidden = running || ready;
  }
  function open() {
    if (dead)
      return;
    visible = true;
    overlay.hidden = false;
    previousFocus = doc.activeElement;
    workspace.inert = true;
    render();
    dialog.focus({ preventScroll: true });
    changed();
  }
  function close() {
    visible = false;
    overlay.hidden = true;
    workspace.inert = false;
    previousFocus?.focus?.({ preventScroll: true });
    changed(true);
  }
  function schedule() {
    clearTimeout(timer);
    if (!dead && installing())
      timer = setTimeout(() => void refresh(), 1000);
  }
  function update(value) {
    if (dead || !value)
      return;
    if (!value.connected && installing()) {
      message = value.error || "Connection interrupted. Checking installation…";
      render();
      schedule();
      return;
    }
    health = value;
    if (value.browserSetup?.error)
      message = value.browserSetup.error;
    else if (installing() || value.browserReady)
      message = "";
    if (activated && ["installing", "canceling"].includes(value.browserSetup?.status) && !visible)
      open();
    render();
    schedule();
  }
  async function refresh() {
    try {
      update(await request("helper-status"));
    } catch (e) {
      message = e.message;
      render();
      schedule();
    }
  }
  async function activate() {
    if (dead)
      return;
    activated = true;
    if (checking)
      return checking;
    checking = (async () => {
      try {
        if (!checked) {
          const value = await request("browser-welcome");
          if (dead)
            return;
          dismissed = value.dismissed === true;
          checked = true;
        }
        await refresh();
        if (dead)
          return;
        if (!dismissed && !health?.browserReady && !visible)
          open();
      } catch (e) {
        message = e.message;
        if (!dead && !visible)
          open();
      } finally {
        checking = undefined;
        if (!dead)
          changed();
      }
    })();
    return checking;
  }
  async function finish() {
    if (finishing || installing())
      return;
    finishing = true;
    render();
    try {
      await request("browser-welcome-dismiss");
      if (dead)
        return;
      dismissed = checked = true;
      close();
    } catch (e) {
      message = "Could not save your choice. " + e.message;
    } finally {
      finishing = false;
      if (!dead)
        render();
    }
  }
  install.onclick = async () => {
    if (installing() || dead)
      return;
    busy = true;
    attempted = true;
    message = "";
    render();
    try {
      const status = await request("helper-status");
      if (!status.connected)
        throw Error(status.error || "Enable Native execution for Character Browser in Lumiverse Extensions, then try again.");
      const result = status.browserReady ? status : await request("helper-setup-browser");
      health = { ...result, connected: true };
    } catch (e) {
      message = e.message;
    } finally {
      busy = false;
      if (!dead) {
        render();
        schedule();
      }
    }
  };
  cancel.onclick = async () => {
    if (canceling || dead)
      return;
    canceling = true;
    message = "";
    render();
    try {
      const result = await request("helper-cancel-browser", {}, 60000);
      health = { ...result, connected: true };
      attempted = false;
    } catch (e) {
      message = e.message;
    } finally {
      canceling = false;
      if (!dead) {
        render();
        schedule();
      }
    }
  };
  later.onclick = continueButton.onclick = finish;
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      e.preventDefault();
      e.stopPropagation();
      dialog.focus();
    }
  });
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key !== "Tab")
      return;
    const focusable = [...dialog.querySelectorAll("button:not(:disabled),summary")].filter((n) => !n.hidden && !n.closest("[hidden]"));
    const first = focusable[0], last = focusable.at(-1);
    if (!first) {
      e.preventDefault();
      dialog.focus();
      return;
    }
    if (e.shiftKey && (doc.activeElement === first || doc.activeElement === dialog)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (doc.activeElement === last || doc.activeElement === dialog)) {
      e.preventDefault();
      first.focus();
    }
  });
  render();
  return { activate, open, update, highlight, blocked: () => visible || activated && !checked, ready: () => health?.browserReady === true, dispose() {
    dead = true;
    clearTimeout(timer);
    clearTimeout(attentionTimer);
    workspace.inert = false;
    overlay.remove();
    section.remove();
  } };
}
var browserOnboardingCss = `
.jar-native.browser-onboarding{position:fixed;inset:0;width:var(--app-scaled-viewport-width,100%);height:var(--app-scaled-viewport-height,100%);z-index:10050;background:#08060de0;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto;overscroll-behavior:contain}
.jar-native.browser-onboarding[hidden]{display:none!important}.browser-onboarding .browser-setup-dialog{width:100%;min-width:0;max-width:600px;max-height:100%;overflow:auto;overscroll-behavior:contain;background:var(--bg-primary,#1c1825);border:1px solid #b69ae04d;border-radius:20px;padding:26px;box-shadow:0 24px 80px #0009;outline:none}
.browser-onboarding .setup-eyebrow{color:var(--cp-action);font-size:12px;letter-spacing:.08em;text-transform:uppercase}.browser-onboarding h2{font-size:28px;line-height:1.2;margin:16px 0}.browser-onboarding h3{display:inline-block;margin-right:12px}.browser-onboarding .setup-optional{font-size:12px;border:1px solid var(--cp-line);border-radius:16px;padding:3px 9px}
.browser-onboarding details{margin:18px 0}.browser-onboarding summary{min-height:44px}.browser-onboarding ul{padding-left:22px}.browser-onboarding li{margin:12px 0}.browser-onboarding .setup-actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0 14px}.browser-onboarding .setup-actions button{flex:1;min-height:48px}.browser-onboarding progress{display:block;width:100%;height:14px;accent-color:var(--cp-accent);margin:20px 0}.browser-onboarding .browser-install-progress{margin:30px 0}
.jar-native .browser-integration{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;padding:14px;margin:0 0 14px;border:1px solid var(--cp-line);border-radius:10px;background:var(--cp-fill)}
.jar-native #pulls-panel-filters .browser-integration h2{font-size:16px;flex:auto}
.jar-native #pulls-panel-filters .browser-integration p{margin:0;flex-basis:100%;font-size:13px;color:var(--cp-muted)}
.jar-native #pulls-panel-filters .browser-integration [role=status]{flex:0 1 auto;border:1px solid var(--cp-line);padding:3px 9px;border-radius:16px;font-size:12px;font-weight:600;background:var(--cp-panel);color:var(--cp-text)}
.jar-native #pulls-panel-filters .browser-integration .browser-installed{color:var(--cp-success)}
.jar-native .browser-integration small{flex:1 1 210px;color:var(--cp-muted);line-height:1.5;font-size:12px}
@container pulls (max-width:480px){.jar-native .browser-integration button{width:100%}}

@media(max-width:540px){.jar-native.browser-onboarding{padding:12px}.browser-onboarding .browser-setup-dialog{padding:20px}.browser-onboarding h2{font-size:24px}}
.jar-native .browser-integration{scroll-margin-block:12px}.jar-native .browser-integration-attention{animation:jar-browser-attention .95s ease-in-out 3}
@keyframes jar-browser-attention{0%,100%{border-color:#ffffff25;box-shadow:0 0 0 0 transparent;background:transparent}45%{border-color:#f4a35b;box-shadow:0 0 0 2px #f4a35b;background:#f4a35b18}}
@media(prefers-reduced-motion:reduce){.jar-native .browser-integration-attention{animation:none;border-color:#f4a35b;box-shadow:0 0 0 2px #f4a35b;background:#f4a35b18}}
`;

// extension/src/sources.ts
var sourceIds = ["janitor", "chub", "saucepan", "datacat"];
var sourceHosts = { janitor: "janitorai.com", chub: "chub.ai", saucepan: "saucepan.ai", datacat: "datacat.run" };
var sourceNames = { janitor: "JanitorAI", chub: "Chub.ai", saucepan: "Saucepan", datacat: "Datacat" };
var sourceName = (source) => sourceNames[source] || "JanitorAI";
var browseOperation = (source) => source === "janitor" ? "browse" : source + "-browse";
var inspectOperation = (source) => source === "janitor" ? "inspect" : source + "-inspect";
function operationSource(operation) {
  return sourceIds.find((id) => operation.startsWith(id + "-")) || "janitor";
}

// extension/shared/media-types.ts
function mediaLabel(media) {
  const types = [];
  if (media & 1 /* Gallery */)
    types.push("Gallery images");
  if (media & 2 /* Chat */)
    types.push("Chat images");
  if (media & 4 /* Page */)
    types.push("Page artwork");
  return media === 3 /* Both */ ? "Gallery and chat images" : types.join(" · ");
}
function imageKey(value, base) {
  if (typeof value !== "string" || !value.trim() || /^#/.test(value.trim()))
    return "";
  try {
    const url = new URL(value, base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
      return "";
    url.hash = "";
    if (["https://datacat.run", "https://media.datacat.run"].includes(url.origin) && /^\/api\/media\/[\w-]+\/[\da-f-]{36}\/view$/i.test(url.pathname))
      url.searchParams.delete("token");
    for (const size of ["width", "height", "quality"])
      url.searchParams.delete(size);
    if (url.hostname === "saucepan.ai")
      url.pathname = url.pathname.replace(/^(\/cdn\/[^/]+)\/(?:card|highres)$/, "$1");
    return url.href;
  } catch {
    return "";
  }
}
function extraGallery(images, cover, requireKnownCoverForSingle = false) {
  if (!Array.isArray(images) || !images.length)
    return false;
  const covers = new Set((Array.isArray(cover) ? cover : [cover]).map((value) => imageKey(value)).filter(Boolean));
  if (requireKnownCoverForSingle && !covers.size) {
    const keys = new Set(images.filter((item) => !item?.isCover).map((item) => imageKey(item?.url)).filter(Boolean));
    return keys.size > 1;
  }
  return images.some((item) => {
    const url = imageKey(item?.url);
    return !item?.isCover && !!url && !covers.has(url);
  });
}

// extension/shared/creator-profile.ts
var uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var origins = { janitor: "https://janitorai.com", chub: "https://chub.ai", saucepan: "https://saucepan.ai", datacat: "https://datacat.run" };
var text = (v) => typeof v === "string" ? v.trim() : "";
function handle(value) {
  const name = text(value).replace(/^@/, "");
  return /^[\p{L}\p{M}\p{N}_.~-]{1,150}$/u.test(name) && name !== "." && name !== ".." ? name : "";
}
function isAnonymousChubCreator(meta) {
  if (!meta)
    return false;
  const owner = text(meta.path || meta.fullPath).replace(/^characters\//, "").split("/")[0];
  return [text(meta.creator), owner].some((name) => name.replace(/^@+/, "").toLowerCase() === "anonymous");
}
function creatorProfile(source, meta) {
  const origin = origins[source];
  if (!origin || !meta)
    return null;
  if (source === "chub" && isAnonymousChubCreator(meta))
    return null;
  const supplied = text(meta.creatorProfileUrl || meta.creator_profile_url);
  if (supplied)
    try {
      const u = new URL(supplied, origin);
      const parts = u.pathname.replace(/\/$/, "").slice(1).split("/");
      if (u.origin === origin && !u.username && !u.password) {
        const [section, key, id] = parts;
        if (parts.length === 2 && ((source === "janitor" && section === "profiles" || source === "datacat" && section === "user") && uuid.test(key) || (source === "chub" && section === "users" || source === "saucepan" && section === "u") && handle(decodeURIComponent(key))) || parts.length === 3 && source === "datacat" && section === "creators" && ["janitor", "sauce"].includes(key) && uuid.test(id)) {
          return origin + u.pathname;
        }
      }
    } catch {}
  if (source === "janitor") {
    const id = text(meta.creator_id || meta.creator?.id || meta.creatorId || meta.user_id);
    return uuid.test(id) ? origin + "/profiles/" + id : null;
  }
  if (source === "datacat") {
    const raw = text(meta.creatorId || meta.creator_id || meta.sourceCreatorId || meta.source_creator_id);
    const [prefix, id] = raw.includes(":") ? raw.split(":", 2) : ["", raw];
    if (!uuid.test(id) || raw.split(":").length > 2)
      return null;
    const kind = (prefix || text(meta.sourceKind || meta.source_kind || meta.primary_content_source_kind) || "janitor").toLowerCase();
    if (["datacat", "original", "direct", "direct_upload"].includes(kind))
      return origin + "/user/" + id;
    if (["saucepan", "sauce"].includes(kind))
      return origin + "/creators/sauce/" + id;
    return ["janitor", "janitorai"].includes(kind) ? origin + "/creators/janitor/" + id : null;
  }
  const name = handle(source === "chub" ? text(meta.path).split("/")[0] || meta.creator : meta.author_handle || meta.creator);
  return name ? origin + (source === "chub" ? "/users/" : "/u/") + encodeURIComponent(name) : null;
}

// extension/src/source-images.ts
function isPlaceholderImageUrl(value) {
  try {
    return /^\[(?:[A-Z][A-Z0-9_]*_)?URL\]$/.test(decodeURIComponent(new URL(value, "https://placeholder.invalid/").pathname.split("/").pop() || ""));
  } catch {
    return false;
  }
}
function sourceImageUrl(value, _source) {
  try {
    const u = new URL(value);
    if (u.protocol === "https:" && !u.username && !u.password)
      return "/api/v1/images/remote?url=" + encodeURIComponent(u.href);
  } catch {}
  return "";
}
var sourceThumbnailUrl = sourceImageUrl;

// extension/src/horizontal-swipe.ts
function onHorizontalSwipe(surface, onSwipe) {
  const selectedText = () => !!surface.ownerDocument.getSelection()?.toString();
  let swipe = null;
  surface.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1 || selectedText() || (surface.ownerDocument.defaultView?.visualViewport?.scale ?? 1) > 1) {
      swipe = null;
      return;
    }
    const target = event.target;
    if (target.closest("a,button,input,textarea,select,summary,pre,table,.cp-swipe-gallery,[contenteditable]")) {
      swipe = null;
      return;
    }
    for (let node = target;node && node !== surface; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(node).overflowX)) {
        swipe = null;
        return;
      }
    }
    const touch = event.touches[0];
    swipe = { id: touch.identifier, x: touch.clientX, y: touch.clientY, at: performance.now() };
  }, { passive: true });
  surface.addEventListener("touchmove", (event) => {
    if (!swipe)
      return;
    if (event.touches.length !== 1 || selectedText() || performance.now() - swipe.at > 900) {
      swipe = null;
      return;
    }
    const touch = event.touches[0];
    if (touch.identifier !== swipe.id) {
      swipe = null;
      return;
    }
    const dx = Math.abs(touch.clientX - swipe.x), dy = Math.abs(touch.clientY - swipe.y);
    if (dy > 12 && dy > dx) {
      swipe = null;
      return;
    }
    if (dx > 12 && dx > dy * 1.5) {
      if (event.cancelable)
        event.preventDefault();
      else
        swipe = null;
    }
  }, { passive: false });
  surface.addEventListener("touchcancel", () => {
    swipe = null;
  }, { passive: true });
  surface.addEventListener("touchend", (event) => {
    const gesture = swipe;
    swipe = null;
    if (!gesture || event.touches.length || performance.now() - gesture.at > 900 || selectedText())
      return;
    const touch = [...event.changedTouches].find((t) => t.identifier === gesture.id);
    if (!touch)
      return;
    const dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5)
      onSwipe(dx < 0 ? 1 : -1);
  }, { passive: true });
}

// extension/src/loading-indicator.ts
function spinnerSlot(slot, components, size = 20) {
  slot.classList.add("cp-spinner");
  slot.hidden = true;
  let handle;
  return (visible) => {
    if (slot.hidden === !visible)
      return;
    slot.hidden = !visible;
    if (visible)
      handle = components?.mountSpinner?.(slot, { size });
    else {
      handle?.destroy();
      handle = undefined;
    }
  };
}
var loadingCss = `
.jar-native .cp-spinner{display:inline-flex;align-items:center;justify-content:center;color:var(--lumiverse-accent,var(--cp-muted))}
.jar-native .catalog-skeletons[hidden],.jar-native .load-more[hidden],.jar-native .gallery-detail img[hidden]{display:none}
.jar-native .cp-spinner:empty::before{content:"";width:16px;height:16px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:cp-wait-spin 1s linear infinite}
@keyframes cp-wait-spin{to{transform:rotate(1turn)}}
.jar-native .catalog-more-spinner{display:flex;min-height:44px;margin:18px auto;width:min(100%,320px)}
.jar-native .catalog-skeletons>div{position:relative;padding:8px;border:1px solid var(--cp-line);border-radius:10px;background:var(--cp-fill)}
.jar-native .catalog-skeletons>div::before{content:"";display:block;aspect-ratio:4/5;margin-bottom:5.5rem}
.jar-native .catalog-art[aria-busy=true]{position:relative;min-height:160px}
.jar-native .catalog-art[aria-busy=true]>img{visibility:hidden}
.jar-native .catalog-tile-spinner{position:absolute;inset:0;pointer-events:none}
.jar-native .review-loading,.jar-native .gallery-loading{display:flex;align-items:center;justify-content:center;gap:10px;min-height:90px}
.jar-native .review-loading{min-height:min(30dvh,200px)}
.jar-native .gallery-loading:has(.cp-spinner:not([hidden])){min-height:clamp(10rem,40dvh,20rem)}
.jar-native .gallery-loading:has(>button:not([hidden])){flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:12px;min-height:0}
.jar-native .gallery-loading>span:not(.cp-spinner){min-width:0;overflow-wrap:anywhere;line-height:1.5}
.jar-native .gallery-loading>button{flex:none;align-self:flex-start;min-height:44px;max-width:100%;white-space:nowrap;overflow-wrap:normal}
.jar-native .gallery-image-stage{position:relative;min-height:44px}
.jar-native .gallery-image-stage>.cp-spinner{position:absolute;inset:0;pointer-events:none}
.jar-native .gallery-thumb-wait{display:block;width:100%;aspect-ratio:4/5;background:var(--cp-fill);border-radius:5px}
.jar-native .gallery-thumb-wait img{opacity:0}
.jar-native .card-gallery button>span:first-child{display:block;width:100%}
.jar-native .gallery-detail .gallery-image-placeholder{width:auto;max-width:min(100%,200px)}
.jar-native .gallery-loading[hidden],.jar-native .gallery-detail button[hidden]{display:none}
.jar-native .login-stage>.cp-spinner{position:absolute;inset:0;pointer-events:none}
.jar-native .history-loading{display:flex;width:100%;min-height:clamp(10rem,40dvh,20rem)}
.jar-native .cp-spinner[hidden],.jar-native .catalog[aria-busy=true]:empty{display:none!important}
`;

// extension/src/card-gallery.ts
function createCardGallery(panel, keyboardRoot, source, initial, load, components, openViewer) {
  const add = (tag, parent, text = "") => {
    const element = panel.ownerDocument.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const selection = add("div", panel);
  const feedback = add("div", selection);
  feedback.className = "gallery-loading";
  feedback.hidden = true;
  const grid = add("div", selection);
  grid.className = "card-gallery";
  const detail = add("div", panel);
  detail.className = "gallery-detail";
  detail.hidden = true;
  const back = add("button", detail, "Back to gallery");
  back.type = "button";
  const position = add("span", detail);
  position.className = "gallery-position";
  position.setAttribute("role", "status");
  const stage = add("div", detail);
  stage.className = "gallery-image-stage";
  const large = add("img", stage);
  large.decoding = "async";
  large.referrerPolicy = "no-referrer";
  const thumb = add("img", stage);
  thumb.alt = "";
  thumb.hidden = true;
  thumb.className = "gallery-image-placeholder";
  thumb.referrerPolicy = "no-referrer";
  const imageSlot = add("span", stage);
  imageSlot.setAttribute("role", "status");
  imageSlot.setAttribute("aria-label", "Loading image");
  const imageSpin = spinnerSlot(imageSlot, components);
  const retryImage = add("button", detail, "Retry image");
  retryImage.type = "button";
  retryImage.hidden = true;
  const listSlot = add("span", feedback);
  listSlot.setAttribute("aria-hidden", "true");
  const listSpin = spinnerSlot(listSlot, components);
  const message = add("span", feedback);
  message.setAttribute("role", "status");
  const retry = add("button", feedback, "Retry gallery");
  retry.type = "button";
  retry.hidden = true;
  const images = [], tiles = [];
  const seen = new Set;
  let current = 0, request = 0, loading = false, ready = false, dead = false;
  let pending;
  function updatePosition() {
    position.hidden = images.length < 2;
    position.textContent = "Image " + (current + 1) + " of " + images.length;
  }
  function showImage(index) {
    const version = ++request;
    current = index;
    const item = images[index], preview = tiles[index].querySelector("img");
    updatePosition();
    retryImage.hidden = true;
    large.hidden = true;
    large.alt = item.label || "Image " + (index + 1);
    thumb.hidden = !preview.complete || !preview.naturalWidth;
    if (!thumb.hidden)
      thumb.src = preview.currentSrc || preview.src;
    function settled(ok) {
      if (dead || version !== request)
        return;
      imageSpin(false);
      large.hidden = !ok;
      retryImage.hidden = ok;
      if (ok) {
        thumb.hidden = true;
        thumb.removeAttribute("src");
      }
    }
    imageSpin(true);
    large.onerror = () => settled(false);
    large.onload = () => {
      if (typeof large.decode === "function")
        large.decode().then(() => settled(true), () => settled(false));
      else
        settled(true);
    };
    large.src = sourceImageUrl(item.url, source);
  }
  const step = (offset) => {
    if (!detail.hidden && images.length > 1)
      showImage((current + offset + images.length) % images.length);
  };
  onHorizontalSwipe(stage, step);
  function keydown(event) {
    if (detail.hidden || images.length < 2 || panel.closest("[hidden]") || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
      return;
    if (event.target?.closest('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])'))
      return;
    event.preventDefault();
    event.stopPropagation();
    step(event.key === "ArrowRight" ? 1 : -1);
  }
  keyboardRoot.addEventListener("keydown", keydown);
  retryImage.onclick = () => showImage(current);
  back.onclick = () => {
    request++;
    imageSpin(false);
    large.onload = large.onerror = null;
    detail.hidden = true;
    selection.hidden = false;
    large.removeAttribute("src");
    thumb.removeAttribute("src");
    tiles[current].focus();
  };
  function addImages(items, eagerCount) {
    for (const item of items) {
      if (!item?.url || seen.has(item.url))
        continue;
      seen.add(item.url);
      const index = images.length, label = item.label || "Image " + (index + 1);
      images.push(item);
      const tile = add("button", grid);
      tile.type = "button";
      tile.setAttribute("aria-label", "View " + label);
      const frame = add("span", tile);
      frame.className = "gallery-thumb-wait";
      const image = add("img", frame);
      image.alt = label;
      image.loading = index < eagerCount ? "eager" : "lazy";
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      image.onload = image.onerror = () => frame.classList.remove("gallery-thumb-wait");
      image.src = sourceImageUrl(item.url, source);
      if (item.label)
        add("span", tile, item.label);
      tiles.push(tile);
      tile.onclick = () => {
        if (dead)
          return;
        if (openViewer) {
          openViewer([...images], index, tile);
          return;
        }
        selection.hidden = true;
        detail.hidden = false;
        showImage(index);
        back.focus();
      };
    }
    if (!detail.hidden)
      updatePosition();
  }
  async function open() {
    if (dead || ready || loading)
      return;
    const controller = new AbortController;
    pending = controller;
    loading = true;
    retry.hidden = true;
    feedback.hidden = false;
    message.textContent = "Loading gallery…";
    listSpin(true);
    grid.setAttribute("aria-busy", "true");
    const columns = Math.max(1, Math.floor((panel.clientWidth + 12) / 157));
    const eagerCount = columns * 2;
    try {
      addImages(initial, eagerCount);
      grid.hidden = !images.length;
      if (load) {
        const extra = await load(controller.signal);
        if (dead || controller.signal.aborted)
          return;
        addImages(extra, eagerCount);
      }
      if (dead || controller.signal.aborted)
        return;
      ready = true;
      feedback.hidden = images.length > 0;
      message.textContent = images.length ? "" : "No gallery images are available.";
    } catch (error) {
      if (dead || controller.signal.aborted)
        return;
      feedback.hidden = false;
      message.textContent = error instanceof Error ? error.message : "Gallery unavailable.";
      retry.hidden = false;
    } finally {
      if (pending !== controller)
        return;
      pending = undefined;
      loading = false;
      listSpin(false);
      grid.removeAttribute("aria-busy");
      if (!dead)
        grid.hidden = !images.length;
    }
  }
  function deactivate() {
    pending?.abort();
    pending = undefined;
    loading = false;
    listSpin(false);
    grid.removeAttribute("aria-busy");
  }
  retry.onclick = open;
  return { open, deactivate, dispose() {
    deactivate();
    dead = true;
    request++;
    listSpin(false);
    imageSpin(false);
    large.onload = large.onerror = null;
    keyboardRoot.removeEventListener("keydown", keydown);
  } };
}

// extension/src/card-layout.ts
var spacing = /^(padding|margin)-(inline|block)(-start|-end)?$/;
var length = /^(\d*\.?\d+)(px|em|rem|%)?$/i;
var gridTracks = 64;
function gridPlacement(start, end) {
  const line = (v) => /^[1-9]\d?$/.test(v) && Number(v) <= gridTracks + 1;
  if (!line(start) || Number(start) > gridTracks)
    return null;
  if (!end || end === "auto")
    return start;
  const span = /^span ([1-9]\d?)$/.exec(end);
  if (span)
    return Number(start) + Number(span[1]) <= gridTracks + 1 ? start + " / " + end : null;
  return line(end) && Number(end) > Number(start) ? start + " / " + end : null;
}
function containerLength(property, value) {
  if (!value.includes("cqw"))
    return;
  const font = property === "font-size";
  const wide = /^(width|max-width|inline-size|flex-basis)$/.test(property);
  const high = /^(height|block-size)$/.test(property);
  const spacing = /^(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-start|-end)?)?$/.test(property) || /^(?:gap|row-gap|column-gap)$/.test(property);
  if (!font && !wide && !high && !spacing)
    return null;
  const parts = value.trim().split(/\s+/);
  if (parts.length > (spacing ? 4 : 1))
    return null;
  const out = [];
  for (const part of parts) {
    const match = /^(\d*\.?\d+)cqw$/.exec(part);
    if (!match) {
      if (spacing && (boundedLength(part, 64) || part === "auto" && property.startsWith("margin"))) {
        out.push(part);
        continue;
      }
      return null;
    }
    const n = Number(match[1]);
    if (n > (wide ? 100 : high ? 25 : 16))
      return null;
    out.push(font ? `clamp(9px, ${part}, 64px)` : `min(${high ? 96 : wide ? 1200 : 64}px, ${part})`);
  }
  return out.join(" ");
}
function boundedLength(value, px, percent = 100, em = 4) {
  const match = length.exec(value);
  if (!match)
    return false;
  const n = Number(match[1]);
  return match[2] ? n <= (match[2] === "%" ? percent : match[2] === "px" ? px : em) : n === 0;
}
function gridColumns(value) {
  const repeat = /^repeat\(\s*([1-9]\d?|auto-fit|auto-fill)\s*,\s*(.+)\)$/i.exec(value);
  const automatic = repeat && repeat[1].startsWith("auto");
  const trackList = (repeat ? repeat[2] : value).trim();
  const capped = automatic && /^minmax\(\s*min\(\s*100%\s*,\s*(\d*\.?\d+(?:px|rem))\s*\)\s*,\s*(\d*\.?\d+fr)\s*\)$/.exec(trackList);
  const tracks = capped ? ["minmax(" + capped[1] + "," + capped[2] + ")"] : trackList.match(/minmax\([^()]+\)|[^\s]+/g) || [];
  if (!tracks.length || tracks.length * (repeat && /^\d+$/.test(repeat[1]) ? +repeat[1] : 1) > gridTracks)
    return null;
  if (automatic && tracks.length !== 1)
    return null;
  const result = [];
  for (const track of tracks) {
    const range = /^minmax\(\s*([^,\s]+)\s*,\s*([^()\s]+)\s*\)$/.exec(track);
    if (range) {
      const [, min, max] = range;
      if (!boundedLength(min, 320, 100, 20) || !(fraction(max) || max === "auto" || boundedLength(max, 640, 100, 40)))
        return null;
      if (automatic && !(min.endsWith("px") && parseFloat(min) >= 64 || min.endsWith("rem") && parseFloat(min) >= 4))
        return null;
      result.push(`minmax(${parseFloat(min) ? "min(100%, " + min + ")" : "0"}, ${max})`);
    } else if (!automatic && (fraction(track) || track === "auto" || boundedLength(track, 640, 100, 40) || /^\d*\.?\d+ch$/.test(track) && parseFloat(track) <= 40)) {
      result.push(`minmax(0, ${track})`);
    } else
      return null;
  }
  return repeat ? `repeat(${repeat[1]}, ${result.join(" ")})` : result.join(" ");
}
function fraction(value) {
  return /^(?:\d+(?:\.\d+)?|\.\d+)fr$/.test(value) && parseFloat(value) > 0 && parseFloat(value) <= 6;
}
function cardPolygon(value) {
  if (value.length > 600 || !value.startsWith("polygon(") || !value.endsWith(")"))
    return null;
  const points = value.slice(8, -1).split(",");
  if (points.length < 3 || points.length > 32)
    return null;
  const coordinate = /calc\(100% - (\d*\.?\d+)px\)|(\d*\.?\d+)(px|%)?/y;
  for (const point of points) {
    const pair = point.trim();
    coordinate.lastIndex = 0;
    for (let i = 0;i < 2; i++) {
      const match = coordinate.exec(pair);
      if (!match)
        return null;
      if (match[1] !== undefined ? Number(match[1]) > 64 : !boundedLength(match[2] + (match[3] || ""), 64))
        return null;
      if (i === 0) {
        const gap = /^\s+/.exec(pair.slice(coordinate.lastIndex));
        if (!gap)
          return null;
        coordinate.lastIndex += gap[0].length;
      }
    }
    if (coordinate.lastIndex !== pair.length)
      return null;
  }
  return value;
}
function layoutValue(property, value) {
  if (value.startsWith("clamp(")) {
    const match = /^clamp\(\s*(\d*\.?\d+)(px|rem)\s*,\s*(\d*\.?\d+)(vw|cqw)\s*,\s*(\d*\.?\d+)\2\s*\)$/.exec(value);
    if (!match)
      return null;
    const lower = Number(match[1]), unit = match[2], fluid = Number(match[3]), upper = Number(match[5]);
    const isSize = /^(width|height|inline-size|block-size)$/.test(property);
    const isFont = property === "font-size";
    if (!isSize && !isFont && !/^(padding|margin)-(top|right|bottom|left)$/.test(property))
      return null;
    const limit = unit === "px" ? isSize ? 96 : 64 : isSize ? 6 : 4;
    if (lower <= 0 || upper < lower || upper > limit || fluid <= 0 || fluid > 20)
      return null;
    const floor = isFont ? unit === "px" ? 9 : 0.5625 : 0;
    return "clamp(" + Math.max(floor, lower) + unit + ", " + fluid + match[4] + ", " + Math.max(floor, upper) + unit + ")";
  }
  const fluid = containerLength(property, value);
  if (fluid !== undefined)
    return fluid;
  if (property === "justify-items" || property === "justify-self" || property === "align-self")
    return /^(start|end|center|stretch)$/.test(value) ? value : null;
  if (property === "table-layout")
    return /^(auto|fixed)$/.test(value) ? value : null;
  if (property === "border-collapse")
    return /^(collapse|separate)$/.test(value) ? value : null;
  if (property === "vertical-align")
    return /^(baseline|top|middle|bottom)$/.test(value) ? value : null;
  if (spacing.test(property)) {
    const parts = value.split(/\s+/);
    return parts.length <= 2 && parts.every((x) => boundedLength(x, 64) || property.startsWith("margin") && x === "auto") ? value : null;
  }
  if (property === "grid-template-columns")
    return gridColumns(value);
  if (property === "grid-template-rows") {
    const tracks = value.trim().split(/\s+(?![^()]*\))/);
    if (tracks.length > 12)
      return null;
    for (const track of tracks) {
      const range = /^minmax\(0(?:px)?,\s*([.\d]+fr)\)$/.exec(track);
      if (fraction(range?.[1] ?? track))
        continue;
      if (!/^\d*\.?\d+%$/.test(track) || parseFloat(track) > 100)
        return null;
    }
    return value;
  }
  if (property === "display" && /^(grid|inline-grid)$/.test(value))
    return value;
  if (property === "height" || property === "block-size")
    return boundedLength(value, 96, 100, 6) ? value : null;
  if (property === "inline-size")
    return boundedLength(value, 1200, 100, 75) || value === "auto" ? value : null;
  if (property === "aspect-ratio") {
    const ratio = /^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?$/.exec(value);
    const n = ratio ? +ratio[1] / Number(ratio[2] || 1) : 0;
    return n >= 0.25 && n <= 4 ? value : null;
  }
  if (property === "background-size" || property === "background-repeat" || property === "background-position" || /^background-position-[xy]$/.test(property)) {
    const layers = value.split(/,\s*/);
    if (layers.length > 5)
      return null;
    for (const layer of layers) {
      const parts = layer.trim().split(/\s+/);
      if (!parts.length || parts.length > 2)
        return null;
      for (const part of parts) {
        if (property === "background-repeat" && !/^(repeat|no-repeat|repeat-x|repeat-y|space|round)$/.test(part))
          return null;
        if (property === "background-size" && !/^(auto|cover|contain)$/.test(part) && !boundedLength(part, 512, 100, 32))
          return null;
        if (property.startsWith("background-position") && !/^(left|right|top|bottom|center)$/.test(part) && !boundedLength(part, 512, 100, 32))
          return null;
      }
    }
    return value;
  }
  if (property === "flex-grow" || property === "flex-shrink")
    return /^[0-6]$/.test(value) ? value : null;
  if (property === "flex-basis")
    return value === "auto" || boundedLength(value, 640, 100, 40) ? value : null;
  return;
}

// extension/src/pixel-shadows.ts
function pixelShadowCount(value) {
  if (!value || value.length > 16384)
    return 0;
  const layers = value.replace(/(?:rgb|hsl)a?\([\d.,% /+-]+\)/gi, "#000").split(",");
  if (layers.length > 256)
    return 0;
  const color = /^(?:#[\da-f]{3,8}|(?!inset$|inherit$|unset$|revert$|initial$)[a-z]{1,24})$/i;
  for (const layer of layers) {
    const tokens = layer.trim().split(/\s+/);
    if (color.test(tokens[0]))
      tokens.shift();
    else if (color.test(tokens[tokens.length - 1]))
      tokens.pop();
    else
      return 0;
    if (tokens.length < 2 || tokens.length > 4)
      return 0;
    for (let i = 0;i < tokens.length; i++) {
      const offset = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|em|rem)?$/i.exec(tokens[i]);
      if (!offset)
        return 0;
      const n = Math.abs(Number(offset[1]));
      if (n && (i >= 2 || !offset[2] || n > (offset[2].toLowerCase() === "px" ? 192 : 8)))
        return 0;
    }
  }
  return layers.length;
}

// extension/src/card-ticker.ts
function horizontalOffset(transform) {
  if (transform === "none")
    return 0;
  const match = /^translate(?:X\(\s*(-?[\d.]+)(?:%|px)?\s*\)|(?:3d)?\(\s*(-?[\d.]+)(?:%|px)?\s*,\s*0(?:px|%)?(?:\s*,\s*0(?:px)?)?\s*\))$/i.exec(transform);
  return match ? Number(match[1] || match[2]) : null;
}
function scrollDirection(rule) {
  let from = null, to = null;
  for (const frame of Array.from(rule.cssRules)) {
    const offset = horizontalOffset(frame.style.transform);
    if (offset === null || !Number.isFinite(offset))
      return null;
    if (/^(from|0%)$/.test(frame.keyText))
      from = offset;
    if (/^(to|100%)$/.test(frame.keyText))
      to = offset;
  }
  return from === null || to === null || from === to ? null : to < from ? "left" : "right";
}
function timedMotion(direction, values) {
  const time = /^(\d*\.?\d+)(ms|s)$/.exec(values.get("animation-duration") || "");
  const seconds = time ? Number(time[1]) / (time[2] === "ms" ? 1000 : 1) : 32;
  const reverse = values.get("animation-direction") === "reverse";
  return { direction: reverse ? direction === "left" ? "right" : "left" : direction, seconds: Math.min(180, Math.max(12, seconds)) };
}
function textTicker(source, values, motions) {
  if (source.localName === "marquee") {
    const direction = (source.getAttribute("direction") || "left").toLowerCase();
    if (direction === "left" || direction === "right")
      return { direction, seconds: 32 };
  }
  const direction = motions.get(values.get("animation-name") || "");
  if (!direction || values.get("animation-iteration-count") !== "infinite")
    return null;
  return timedMotion(direction, values);
}
function repeatedBulletin(text) {
  const separator = text.match(/\/{3,}|\|{2,}|[•◆]/)?.[0];
  if (!separator)
    return null;
  const fields = text.split(separator).map((field) => field.trim());
  const trailing = fields.at(-1) === "";
  if (trailing)
    fields.pop();
  if (fields.length < 6 || fields.length > 192 || fields.some((field) => !field))
    return null;
  for (let period = 3;period * 2 <= fields.length; period++) {
    if (fields.length % period || fields[period] !== fields[0])
      continue;
    if (!fields.every((field, i) => field === fields[i % period]))
      continue;
    const cycle = fields.slice(0, period);
    if (new Set(cycle).size < 3)
      continue;
    const message = cycle.join(" " + separator + " ");
    return message.length >= 32 ? message + (trailing ? " " + separator : "") : null;
  }
  return null;
}
function offsetLoopMotion(source, styles) {
  const strip = source.parentElement, text = styles(source);
  if (!strip || text?.get("margin-left") !== "-100%" || text.get("display") !== "inline-block")
    return null;
  const motion = styles(strip);
  if (motion?.get("white-space") !== "nowrap" || motion.get("animation-iteration-count") !== "infinite" || motion.get("animation-timing-function") !== "linear" || !motion.get("animation-name") || motion.get("animation-name") === "none")
    return null;
  return timedMotion("right", motion);
}
function populateTicker(source, target, ticker, styles) {
  const first = source.firstChild;
  if (!first)
    return false;
  if (!ticker && !first.nextSibling && (first.nodeType !== 3 || first.length < 64))
    return false;
  let visited = 0, length = 0;
  const parts = [];
  const doc = target.ownerDocument;
  const walker = doc.createTreeWalker(source, 5);
  let node;
  while (node = walker.nextNode()) {
    if (node.nodeType === 3) {
      const part = node.data;
      if ((length += part.length) > 8192)
        return false;
      parts.push(part);
    } else {
      const tag = node.localName;
      if (++visited > 96 || !/^(span|b|strong|em|i|small|div|p|br)$/.test(tag))
        return false;
      if (tag === "div" || tag === "p" || tag === "br")
        parts.push(" ");
    }
  }
  const full = parts.join("").replace(/\s+/g, " ").trim();
  if (!full)
    return false;
  let message = repeatedBulletin(full);
  if (!ticker && message && source.closest("a,pre,code,summary,kbd"))
    return false;
  if (!ticker && message && styles)
    ticker = offsetLoopMotion(source, styles);
  if (!message) {
    if (!ticker)
      return false;
    const chunks = Array.from(source.children, (el) => (el.textContent || "").replace(/\s+/g, " ").trim());
    if (chunks.length >= 2 && chunks[0] && chunks.every((chunk) => chunk === chunks[0]) && !Array.from(source.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())) {
      message = chunks[0];
    } else {
      const half = Math.floor(full.length / 2);
      message = half && full.slice(0, half).trim() === full.slice(half).trim() ? full.slice(0, half).trim() : full;
    }
  }
  target.classList.add("cp-ticker");
  target.style.setProperty("--cp-scroll-duration", (ticker?.seconds ?? 32) + "s");
  target.dataset.direction = ticker?.direction ?? "left";
  const pause = doc.createElement("input");
  pause.type = "checkbox";
  pause.className = "cp-ticker-pause";
  pause.setAttribute("aria-label", "Pause scrolling text");
  pause.title = "Pause or resume scrolling";
  const viewport = doc.createElement("span");
  viewport.className = "cp-ticker-window";
  viewport.tabIndex = 0;
  const track = doc.createElement("span");
  track.className = "cp-ticker-track";
  for (const duplicate of [false, true]) {
    const copy = doc.createElement("span");
    copy.className = "cp-ticker-copy";
    copy.textContent = message;
    if (duplicate)
      copy.setAttribute("aria-hidden", "true");
    track.append(copy);
  }
  viewport.append(track);
  target.replaceChildren(pause, viewport);
  return true;
}
var tickerCss = `
.jar-native .page-content .cp-ticker{display:flex!important;align-items:center;width:100%!important;overflow:hidden;gap:0}
.cp-ticker>.cp-ticker-window{display:block;flex:1;order:0;overflow:hidden;white-space:nowrap;line-height:1.4}
.jar-native .page-content .cp-ticker-track{display:inline-flex;width:max-content;max-width:none!important;animation:cp-reader-ticker var(--cp-scroll-duration,32s) linear infinite}
.cp-ticker[data-direction=right] .cp-ticker-track{animation-direction:reverse}
.jar-native .page-content .cp-ticker-copy{flex:none;max-width:none!important;padding-inline-end:2em;white-space:nowrap;overflow-wrap:normal}
@keyframes cp-reader-ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.jar-native .page-content .cp-ticker-pause{appearance:none;display:grid;place-items:center;order:1;flex:none;width:25px;height:24px;padding:0;margin:0;border:0;cursor:pointer;font:10px system-ui;color:inherit;background:transparent}
.cp-ticker-pause::after{content:'Ⅱ'}.cp-ticker-pause:checked::after{content:'▶'}
.cp-ticker-pause:focus-visible,.cp-ticker-window:focus-visible{outline:1px solid currentColor;outline-offset:-1px}
.cp-ticker-pause:checked~.cp-ticker-window .cp-ticker-track,.cp-ticker-window:focus-visible .cp-ticker-track{animation-play-state:paused}
`;

// extension/src/card-ring.ts
function turns(value) {
  if (value === "none")
    return 0;
  const angle = /^(-?\d*\.?\d+)(deg|turn)$/.exec(value);
  return angle ? Number(angle[1]) / (angle[2] === "deg" ? 360 : 1) : NaN;
}
function fullTurn(rule) {
  if (rule.cssRules.length > 2)
    return null;
  let start = 0, end = 0;
  for (const frame of Array.from(rule.cssRules)) {
    const style = frame.style;
    const rotate = /^rotate(?:Z)?\(([^)]+)\)$/i.exec(style.transform || "");
    const angle = turns(rotate?.[1] || style.getPropertyValue("rotate") || style.transform || "");
    if (!Number.isFinite(angle))
      return null;
    if (/^(0%|from)$/.test(frame.keyText))
      start = angle;
    else if (/^(100%|to)$/.test(frame.keyText))
      end = angle;
    else
      return null;
  }
  return Number.isInteger(start) && Math.abs(end - start) === 1 ? end - start : null;
}
function seconds(value) {
  const match = /^(-?\d*\.?\d+)(ms|s)$/.exec(value);
  return match ? Number(match[1]) / (match[2] === "ms" ? 1000 : 1) : NaN;
}
function applyRingMotion(box, values, rotations) {
  const name = values.get("animation-name") || "";
  const turn = rotations.has(name) ? rotations.get(name) : /^(loading|spin|spinner|rotate)$/i.test(name) ? 1 : null;
  const duration = seconds(values.get("animation-duration") || "");
  const direction = values.get("animation-direction") || "normal";
  if (!turn || !Number.isFinite(duration) || duration <= 0 || values.get("animation-iteration-count") !== "infinite" || values.get("animation-timing-function") !== "linear" || !["normal", "reverse"].includes(direction) || values.get("animation-play-state") === "paused")
    return false;
  const shape = box.firstElementChild || box;
  if (!["span", "div", "i", "b", "em"].includes(box.localName) || !["span", "div", "i", "b", "em"].includes(shape.localName) || box.childElementCount > 1 || shape.childElementCount || box.textContent?.trim())
    return false;
  const css = shape.style;
  if (!["top-left", "top-right", "bottom-left", "bottom-right"].every((corner) => css.getPropertyValue("border-" + corner + "-radius") === "50%"))
    return false;
  const sides = ["top", "right", "bottom", "left"];
  const edges = sides.map((side) => css.getPropertyValue("border-" + side));
  if (!edges.some(Boolean) || new Set(edges).size < 2)
    return false;
  box.classList.add("cp-rotating-ring");
  box.style.setProperty("--cp-ring-period", duration + "s");
  box.style.setProperty("--cp-ring-direction", turn < 0 !== (direction === "reverse") ? "reverse" : "normal");
  const delay = seconds(values.get("animation-delay") || "");
  if (Number.isFinite(delay) && delay !== 0)
    box.style.setProperty("--cp-ring-delay", delay + "s");
  return true;
}

// extension/src/card-source-layout.ts
function classFamily(el, family) {
  return Array.from(el.classList).some((name) => name === family || name.startsWith("_" + family + "_"));
}
function janitorGallery(original, target, authorScroller) {
  if (!authorScroller && !classFamily(original, "groupTabs"))
    return;
  if (!["p", "div", "section", "figure"].includes(original.localName))
    return;
  if (Array.from(target.childNodes).some((node) => node.nodeType === 3 && node.textContent?.trim()))
    return;
  const slides = Array.from(target.children);
  if (slides.length < 2 || !slides.every((el) => {
    if (el.localName === "img")
      return true;
    if (!["a", "picture", "figure"].includes(el.localName) || el.querySelectorAll("img").length !== 1)
      return false;
    return Array.from(el.querySelectorAll("*")).every((child) => ["picture", "source", "img", "a", "figcaption", "span", "strong", "em"].includes(child.localName));
  }))
    return;
  target.classList.add("cp-swipe-gallery");
  target.tabIndex = 0;
  target.setAttribute("role", "region");
  target.setAttribute("aria-label", "Swipeable image gallery");
}
function cssImage(value) {
  if (!value || value.length > 3072)
    return null;
  const match = /^url\((?:"([^"\\\r\n]+)"|'([^'\\\r\n]+)'|([^\s"'()\\]+))\)$/i.exec(value.trim());
  if (!match)
    return null;
  return match[1] || match[2] || match[3];
}
function backgroundLayers(value) {
  const layers = [];
  let start = 0, depth = 0, quote = "";
  for (let i = 0;i < value.length; i++) {
    const c = value[i];
    if (quote) {
      if (c === "\\")
        i++;
      else if (c === quote)
        quote = "";
      continue;
    }
    if (c === '"' || c === "'")
      quote = c;
    else if (c === "(")
      depth++;
    else if (c === ")")
      depth--;
    else if (c === "," && depth === 0) {
      layers.push(value.slice(start, i).trim());
      start = i + 1;
    }
    if (layers.length > 5 || depth < 0)
      return [];
  }
  return quote || depth ? [] : [...layers, value.slice(start).trim()];
}
function attachBackdrop(field, backdrop) {
  field.classList.add("cp-has-backdrop");
  const layer = field.ownerDocument.createElement("span");
  layer.className = "cp-card-backdrop";
  layer.setAttribute("aria-hidden", "true");
  layer.style.backgroundImage = 'url("' + backdrop.url + '")';
  layer.style.backgroundSize = backdrop.size;
  layer.style.backgroundPosition = backdrop.position;
  layer.style.backgroundRepeat = backdrop.repeat;
  layer.style.opacity = String(backdrop.opacity);
  field.prepend(layer);
}
var sourceLayoutCss = `
.jar-native .page-content .cp-spoiler>label{position:relative;display:inline-flex;vertical-align:baseline;margin:0;cursor:pointer;align-items:center}
.cp-spoiler>label>input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.cp-spoiler-label{pointer-events:none;font:600 .83em/1.5 system-ui,sans-serif;padding:.08em .56em;border:1px solid #a68974;border-radius:.45em;color:#ffd6b4;background:#392b25}
.cp-spoiler>label>input:focus-visible+.cp-spoiler-label{outline:2px solid currentColor;outline-offset:2px}
.cp-spoiler-body{display:none!important}
.cp-spoiler:has(>label>input:checked)>.cp-spoiler-body{display:inline!important;margin-inline-start:.3em}
.cp-spoiler>label>input:checked+.cp-spoiler-label{opacity:.8}
.cp-spoiler-hide,.cp-spoiler>label>input:checked+.cp-spoiler-label{display:none}
.cp-spoiler>label>input:checked~.cp-spoiler-hide{display:inline}
.cp-spoiler>label>input:focus-visible~.cp-spoiler-hide{outline:2px solid currentColor;outline-offset:2px}
div.cp-spoiler:has(>label>input:checked)>.cp-spoiler-body{display:block!important;margin-inline-start:0}
.jar-native .page-content .cp-swipe-gallery{display:flex!important;flex-flow:row nowrap!important;gap:10px;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x proximity;overscroll-behavior-x:contain;scrollbar-width:thin;padding:3px 2px 8px}
.cp-swipe-gallery:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
.jar-native .page-content .cp-swipe-gallery>*{display:block;flex:0 0 min(78%,280px);margin:0;scroll-snap-align:start}
.jar-native .page-content .cp-swipe-gallery img{display:block;width:100%;height:auto;margin:0;object-fit:contain}
.jar-native .page-content.cp-has-backdrop{position:relative;isolation:isolate;contain:layout paint}
.jar-native .page-content>.cp-card-backdrop{display:block;position:absolute;inset:0;z-index:-1;pointer-events:none;user-select:none;border-radius:inherit}
`;

// extension/src/card-css-tokens.ts
function cardCssTokens(values, html, body) {
  const scopes = (scope) => {
    if (scope === "html")
      return ["html"];
    if (scope === "body")
      return ["body", "html"];
    const result = [];
    let current = scope;
    for (let i = 0;current && i < 60; i++, current = current.parentElement)
      result.push(current);
    return [...result, "body", "html"];
  };
  const declarations = (scope) => scope === "html" ? html : scope === "body" ? body : values(scope);
  return (raw, scope) => {
    if (!raw.includes("var("))
      return raw;
    let work = 0;
    const pending = [];
    function token(key, at, depth) {
      const owner = scopes(at).find((candidate) => declarations(candidate).has(key));
      if (owner === undefined)
        return null;
      const cycle = pending.findIndex((item) => item.scope === owner && item.key === key);
      if (cycle >= 0) {
        for (const item of pending.slice(cycle))
          item.cyclic = true;
        return null;
      }
      const entry = { scope: owner, key, cyclic: false };
      pending.push(entry);
      const result = expand(declarations(owner).get(key), owner, depth + 1);
      pending.pop();
      return entry.cyclic ? null : result;
    }
    function expand(value, at, depth) {
      if (depth > 20 || value.length > 4096 || ++work > 200)
        return null;
      let result = "", quote = "";
      for (let i = 0;i < value.length; ) {
        const char = value[i];
        if (quote) {
          result += char;
          i++;
          if (char === "\\" && i < value.length)
            result += value[i++];
          else if (char === quote)
            quote = "";
          continue;
        }
        if (char === '"' || char === "'") {
          quote = char;
          result += char;
          i++;
          continue;
        }
        if (!value.startsWith("var(", i) || i > 0 && /[\w-]/.test(value[i - 1])) {
          result += char;
          i++;
          continue;
        }
        let end = i + 4, level = 1, comma = -1, innerQuote = "";
        for (;end < value.length; end++) {
          const c = value[end];
          if (innerQuote) {
            if (c === "\\")
              end++;
            else if (c === innerQuote)
              innerQuote = "";
            continue;
          }
          if (c === '"' || c === "'") {
            innerQuote = c;
            continue;
          }
          if (c === "(")
            level++;
          else if (c === ")" && !--level)
            break;
          else if (c === "," && level === 1 && comma < 0)
            comma = end;
        }
        if (level)
          return null;
        const key = value.slice(i + 4, comma < 0 ? end : comma).trim();
        if (!/^--[\w-]{1,60}$/.test(key))
          return null;
        const replacement = token(key, at, depth) ?? (comma < 0 ? null : expand(value.slice(comma + 1, end).trim(), at, depth + 1));
        if (replacement === null)
          return null;
        result += replacement;
        if (result.length > 4096)
          return null;
        i = end + 1;
      }
      return result;
    }
    return expand(raw, scope, 0) ?? "var()";
  };
}

// extension/src/card-css-selector.ts
function cardSelector(selector) {
  if (!selector || selector.length > 240 || /[\\{};@]/.test(selector))
    return null;
  let rest = selector, classes = 0, ids = 0, types = 0;
  rest = rest.replace(/\[\s*[\w-]+\s*(?:[~|^$*]?=\s*(?:"[^"\r\n]{0,80}"|'[^'\r\n]{0,80}'|[\w-]+)\s*(?:[is]\s*)?)?\]/gi, () => {
    classes++;
    return "";
  });
  rest = rest.replace(/:(?:first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|empty)\b/g, () => {
    classes++;
    return "";
  });
  rest = rest.replace(/:nth-(?:child|of-type)\(\s*(?:odd|even|[+-]?\d{1,3}|[+-]?(?:\d{1,2})?n(?:\s*[+-]\s*\d{1,3})?)\s*\)/g, () => {
    classes++;
    return "";
  });
  if (!/^[\w\s.#>+~*-]*$/.test(rest))
    return null;
  ids = (rest.match(/#[\w-]+/g) || []).length;
  classes += (rest.match(/\.[\w-]+/g) || []).length;
  types = (rest.match(/(?:^|[\s>+~])[a-z_][\w-]*/gi) || []).length;
  return { selector, rank: ids * 65536 + classes * 256 + types };
}
function cardSelectorList(value) {
  const result = [];
  let start = 0, quote = "", depth = 0;
  for (let i = 0;i < value.length; i++) {
    const c = value[i];
    if (quote) {
      if (c === "\\")
        i++;
      else if (c === quote)
        quote = "";
      continue;
    }
    if (c === '"' || c === "'")
      quote = c;
    else if (c === "[" || c === "(")
      depth++;
    else if (c === "]" || c === ")")
      depth--;
    else if (c === "," && !depth) {
      result.push(value.slice(start, i));
      start = i + 1;
    }
  }
  result.push(value.slice(start));
  return result;
}

// extension/src/page-presentation.ts
var properties = new Set(`color background background-color background-image font-family font-size font-weight font-style text-align text-transform text-decoration text-decoration-color text-decoration-style line-height letter-spacing white-space border border-top border-right border-bottom border-left border-color border-style border-width border-radius border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius padding padding-top padding-right padding-bottom padding-left margin margin-top margin-right margin-bottom margin-left width max-width display flex-direction flex-wrap justify-content align-items gap row-gap column-gap object-fit`.split(" "));
for (const side of ["top", "right", "bottom", "left"])
  for (const part of ["width", "style", "color"])
    properties.add(`border-${side}-${part}`);
properties.add("text-decoration-line");
properties.add("accent-color");
var functions = new Set(["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "linear-gradient", "radial-gradient", "conic-gradient", "repeating-linear-gradient", "repeating-radial-gradient", "repeating-conic-gradient"]);
function presentationValue(property, value) {
  if (!value || value.length > 600 || /[\\@{};<>]|\/\*|\*\//.test(value))
    return null;
  if (/^border-(?:(?:top|bottom)-(?:left|right)-)?radius$/.test(property)) {
    const groups = value.trim().split(/\s*\/\s*/);
    const shorthand = property === "border-radius";
    if (groups.length > (shorthand ? 2 : 1))
      return null;
    return groups.every((group) => {
      const axes = group.split(/\s+/);
      return axes.length <= (shorthand ? 4 : 2) && axes.every((axis) => /^(?:0|\d*\.?\d+(?:px|%|em|rem))$/i.test(axis));
    }) ? value : null;
  }
  const layout = layoutValue(property, value);
  if (layout !== undefined)
    return layout;
  if (!properties.has(property) && property !== "box-shadow" && property !== "text-shadow")
    return null;
  if (/(?:url|image|image-set|cross-fade|element|paint|var|attr|env|expression)\s*\(/i.test(value))
    return null;
  for (const match of value.matchAll(/([\w-]+)\s*\(/g))
    if (!functions.has(match[1].toLowerCase()))
      return null;
  if (/\b(?:inherit|revert|revert-layer|initial|unset)\b/i.test(value))
    return null;
  if (property === "display" && !/^(?:block|inline|inline-block|flex|inline-flex)$/.test(value))
    return null;
  if (property === "flex-wrap" && value !== "wrap")
    return null;
  if (property === "white-space" && !/^(?:normal|pre-wrap|break-spaces)$/.test(value))
    return null;
  if (property === "object-fit" && !/^(?:contain|cover|scale-down)$/.test(value))
    return null;
  if (property === "font-size" && !/^(?:[\d.]+(?:px|em|rem|%)|small|medium|large|x-large|xx-large)$/.test(value))
    return null;
  if (property === "line-height") {
    if (value === "normal")
      return value;
    if (!/^\d*\.?\d+(?:px|em|rem|%)?$/.test(value))
      return null;
    if (/^[\d.]+$/.test(value) && (+value < 1 || +value > 3))
      return null;
  }
  const wide = property === "width" || property === "max-width";
  const gradient = property === "background-image" && /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(value);
  if (wide && !/^(?:auto|\d*\.?\d+(?:px|%|em|rem))$/.test(value))
    return null;
  for (const match of value.matchAll(/(-?\d*\.?\d+)\s*(px|em|rem|%|vh|vw|vmin|vmax|cm|mm|in|pt|pc|ch|ex)(?![\w-])/gi)) {
    const n = +match[1], unit = match[2].toLowerCase();
    if (gradient && unit === "%" && Math.abs(n) <= 400)
      continue;
    if (!["px", "em", "rem", "%"].includes(unit) || n < 0 || n > (unit === "px" ? wide ? 1200 : 64 : unit === "%" ? property === "font-size" || property === "line-height" ? 300 : 100 : wide ? 75 : 4))
      return null;
    if (property === "font-size" && n < (unit === "px" ? 9 : unit === "%" ? 65 : 0.65))
      return n > 0 ? "max(9px, " + value + ")" : null;
  }
  return value;
}
function isLayoutMedia(query) {
  const viewportTerm = /^(?:(?:only\s+)?screen|all|\(\s*(?:(?:min-|max-)?(?:width|height)\s*:\s*\d*\.?\d+(?:px|em|rem)|orientation\s*:\s*(?:portrait|landscape))\s*\))$/i;
  return query.length <= 300 && query.split(",").every((clause) => clause.trim().split(/\s+and\s+/i).every((term) => viewportTerm.test(term.trim())));
}
function specificity(selector) {
  const ids = (selector.match(/#/g) || []).length, classes = (selector.match(/\./g) || []).length;
  const types = (selector.match(/(?:^|[\s>+~])[a-z_][\w-]*/gi) || []).length;
  return ids * 65536 + classes * 256 + types;
}
var inlineRank = 256 ** 3;
var importantRank = 2 * inlineRank;
var priorities = new WeakMap;
var declarationOrder = new WeakMap;
var declarationSequence = 0;
function orderedValues(values) {
  const ranks = priorities.get(values), order = declarationOrder.get(values);
  return [...values].sort(([a], [b]) => (ranks?.get(a) ?? 0) - (ranks?.get(b) ?? 0) || (order?.get(a) ?? 0) - (order?.get(b) ?? 0));
}
var motionKeys = new Set(["animation-name", "animation-iteration-count", "animation-direction", "animation-duration"]);
var tokenName = /^--[\w-]{1,60}$/;
function declarations(map, css, rank = inlineRank) {
  let priority = priorities.get(map);
  if (!priority) {
    priority = new Map;
    priorities.set(map, priority);
  }
  let order = declarationOrder.get(map);
  if (!order) {
    order = new Map;
    declarationOrder.set(map, order);
  }
  function put(key, value) {
    if (priority) {
      const score = rank + (css.getPropertyPriority(key) === "important" ? importantRank : 0);
      if (score < (priority.get(key) ?? 0))
        return;
      priority.set(key, score);
    }
    map.set(key, value);
    order.set(key, ++declarationSequence);
  }
  const whiteSpace = css.getPropertyValue("white-space");
  if (whiteSpace && whiteSpace.length <= 40)
    put("white-space", whiteSpace);
  for (let i = 0;i < Math.min(css.length, 100); i++) {
    const prop = css.item(i);
    const value = css.getPropertyValue(prop).trim();
    const limit = prop === "box-shadow" ? 16384 : prop === "background-image" ? 3072 : 600;
    if (value.length <= limit && (map.size < 180 || map.has(prop)))
      put(prop, value);
  }
  for (const prop of ["border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-style", "border-width", "border-radius", "padding", "margin", "background", "gap", "padding-inline", "padding-block", "margin-inline", "margin-block"]) {
    const value = css.getPropertyValue(prop).trim();
    if (value.includes("var(") && value.length <= 600 && (map.size < 180 || map.has(prop)))
      put(prop, value);
  }
  const margin = css.getPropertyValue("margin");
  if (margin && !css.getPropertyValue("margin-top")) {
    const top = /^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%)|0)(?=\s|$)/i.exec(margin.trim());
    put("margin-top", top?.[1] || "");
  }
}
function applyValues(values, target, resolve, decoration, boundedParent = false) {
  for (const [property, raw] of orderedValues(values)) {
    if (tokenName.test(property) || motionKeys.has(property) || raw.length > 600)
      continue;
    const value = presentationValue(property, resolve(raw));
    if (value === null)
      continue;
    if ((property === "height" || property === "block-size") && (!decoration || value.endsWith("%") && !boundedParent))
      continue;
    if (property === "max-width" && value !== "auto")
      target.style.setProperty(property, `min(100%, ${value})`, "important");
    else
      target.style.setProperty(property, value);
  }
}
function onlyShapes(source) {
  const walker = source.ownerDocument.createTreeWalker(source, 5);
  let node, visited = 0;
  while (node = walker.nextNode()) {
    if (++visited > 32)
      return false;
    if (node.nodeType === 3) {
      if (node.data.trim())
        return false;
    } else if (!/^(div|span|i|b|em|strong)$/.test(node.localName))
      return false;
  }
  return true;
}
function applyArtScale(values, target, resolve) {
  const transform = resolve(values.get("transform") || "");
  const match = /^scale\((\d*\.?\d+)\)$/.exec(transform);
  const scale = resolve(values.get("scale") || "");
  if (match && Number(match[1]) > 0 && Number(match[1]) <= 1)
    target.style.transform = transform;
  if (/^\d*\.?\d+$/.test(scale) && Number(scale) > 0 && Number(scale) <= 1)
    target.style.scale = scale;
  if (!target.style.transform && !target.style.scale)
    return;
  const origin = resolve(values.get("transform-origin") || "");
  const parts = origin.trim().split(/\s+/);
  if (parts.length <= 2 && parts.every((part) => /^(left|right|top|bottom|center|0(?:px)?)$/.test(part) || /^\d*\.?\d+%$/.test(part) && parseFloat(part) <= 100))
    target.style.transformOrigin = origin;
}
function placeShape(box, shape, values, resolve) {
  if (box.style.position !== "absolute")
    box.style.position = "relative";
  box.style.overflow = "hidden";
  shape.style.position = "absolute";
  for (const side of ["top", "right", "bottom", "left"]) {
    const raw = values.get(side);
    if (raw) {
      const v = resolve(raw);
      if (v === "auto" || layoutValue("height", v))
        shape.style.setProperty(side, v);
    }
  }
}
function pagePresentation(fragment, artwork, bodyBackdrop) {
  const styles = new WeakMap;
  const inlineRead = new WeakSet;
  const htmlValues = new Map, bodyValues = new Map;
  function valuesFor(source) {
    const values = styles.get(source) || new Map;
    if (!inlineRead.has(source)) {
      if ("style" in source)
        declarations(values, source.style);
      inlineRead.add(source);
      styles.set(source, values);
    }
    return values;
  }
  const resolveTokens = cardCssTokens(valuesFor, htmlValues, bodyValues);
  const before = new WeakMap;
  const after = new WeakMap;
  const motions = new Map;
  const rotations = new Map;
  let ringCount = 0;
  const pageStyles = new Map;
  const boundedGraphics = new WeakSet;
  let pixelsLeft = 1024;
  let shadowTextLeft = 131072;
  const Sheet = document.defaultView?.CSSStyleSheet;
  const media = new Map;
  let rules = 0, matches = 0;
  function readRules(list, depth = 0) {
    for (const rule of list) {
      if (++rules > 150 || matches >= 12000)
        break;
      if (rule.type === 4 && depth < 4) {
        const group = rule, query = group.conditionText;
        if (!isLayoutMedia(query))
          continue;
        let condition = media.get(query);
        if (!condition && media.size < 32 && document.defaultView?.matchMedia) {
          condition = document.defaultView.matchMedia(query);
          media.set(query, condition);
        }
        if (condition?.matches)
          readRules(group.cssRules, depth + 1);
        continue;
      }
      if (rule.type === 7) {
        const frames = rule;
        rotations.set(frames.name, fullTurn(frames));
        if (frames.cssRules.length <= 8) {
          const direction = scrollDirection(frames);
          if (direction)
            motions.set(frames.name, direction);
        }
        continue;
      }
      if (rule.type !== 1)
        continue;
      const style = rule;
      const selector = style.selectorText;
      if (!selector || selector.length > 240)
        continue;
      for (const part of cardSelectorList(selector)) {
        const rank = specificity(part.trim());
        if (/^(?::root|html|body|html\s+body)$/.test(part.trim())) {
          const rootValues = /body$/.test(part.trim()) ? bodyValues : htmlValues;
          declarations(rootValues, style.style, part.trim() === ":root" ? 256 : rank);
        }
        const pageSelector = /^(?:html\s+)?body(?::{1,2}(before|after))?$/i.exec(part.trim());
        if (artwork && bodyBackdrop && pageSelector) {
          const key = pageSelector[1] || "body";
          const values = pageStyles.get(key) || new Map;
          declarations(values, style.style, rank);
          pageStyles.set(key, values);
          continue;
        }
        const pseudo = /::?(before|after)\s*$/.exec(part);
        const base = (pseudo ? part.slice(0, pseudo.index) : part).trim();
        const parsed = cardSelector(base);
        if (!parsed)
          continue;
        const store = !pseudo ? styles : pseudo[1] === "before" ? before : after;
        try {
          for (const el of fragment.querySelectorAll(base)) {
            if (++matches > 12000)
              break;
            const values = store.get(el) || new Map;
            declarations(values, style.style, parsed.rank + (pseudo ? 1 : 0));
            store.set(el, values);
          }
        } catch {}
      }
    }
  }
  if (Sheet)
    for (const tag of Array.from(fragment.querySelectorAll("style")).slice(0, 10)) {
      if (rules >= 150 || matches >= 12000 || (tag.textContent || "").length > 50000)
        continue;
      try {
        const sheet = new Sheet;
        sheet.replaceSync(tag.textContent || "");
        readRules(sheet.cssRules);
      } catch {}
    }
  function apply(source, target, parent) {
    const values = valuesFor(source);
    const resolve = (raw) => resolveTokens(raw, source);
    const boundedParent = !!parent && boundedGraphics.has(parent);
    const hasScale = values.has("transform") || values.has("scale");
    const needsGeometry = values.has("height") || values.has("block-size") || hasScale || boundedParent && values.get("position") === "absolute";
    const decoration = !source.firstChild || needsGeometry && (/^(meter|progress)$/.test(source.localName) || onlyShapes(source));
    applyValues(values, target, resolve, decoration, boundedParent);
    if (/^(div|section|article|figure)$/.test(source.localName) && target.style.borderRadius && !target.style.height && !target.style.blockSize && (values.get("overflow") === "hidden" || values.get("overflow-x") === "hidden" && values.get("overflow-y") === "hidden")) {
      target.style.overflow = "hidden";
    }
    const clip = values.get("clip-path");
    if (clip && (decoration || values.get("overflow") === "hidden" || values.get("overflow-x") === "hidden" && values.get("overflow-y") === "hidden")) {
      const polygon = cardPolygon(resolve(clip));
      if (polygon)
        target.style.clipPath = polygon;
    }
    if ((values.get("background-clip") || values.get("-webkit-background-clip")) === "text" && (values.get("-webkit-text-fill-color") === "transparent" || values.get("color") === "transparent") && /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(target.style.backgroundImage))
      target.classList.add("cp-gradient-text");
    if (parent?.nodeType === 1 && /^(?:inline-)?grid$/.test(parent.style.display)) {
      for (const axis of ["row", "column"]) {
        const placement = gridPlacement(resolve(values.get("grid-" + axis + "-start") || ""), resolve(values.get("grid-" + axis + "-end") || ""));
        if (placement)
          target.style.setProperty("grid-" + axis, placement);
      }
    }
    if (decoration && target.style.clipPath) {
      const opacity = resolve(values.get("opacity") || "");
      if (/^(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)$/.test(opacity))
        target.style.opacity = opacity;
    }
    if (values.get("container-type") === "inline-size" && /^(div|section|article|main)$/.test(source.localName))
      target.style.containerType = "inline-size";
    if (decoration && /^(div|span|i|b|em|strong)$/.test(source.localName)) {
      const unit = resolve(values.get("font-size") || "");
      if (/^\d*\.?\d+px$/.test(unit) && parseFloat(unit) > 0 && parseFloat(unit) < 9)
        target.style.fontSize = unit;
      if (values.get("line-height") === "0" || values.get("line-height") === "0px")
        target.style.lineHeight = "0";
      const height = resolve(values.get("height") || "");
      if (unit.endsWith("px") && /^\d*\.?\d+em$/.test(height) && parseFloat(height) * parseFloat(unit) <= 96)
        target.style.height = height;
    }
    if (hasScale && decoration && /^(div|span|i|b|em|strong)$/.test(source.localName))
      applyArtScale(values, target, resolve);
    if (/^(td|th)$/.test(source.localName) && values.get("white-space") === "nowrap")
      target.style.whiteSpace = "nowrap";
    function applyPixels(styles, box) {
      const shadow = styles.get("box-shadow");
      if (!shadow || !pixelsLeft || shadow.length > shadowTextLeft || !shadow.includes(","))
        return;
      const side = box.style.width || box.style.inlineSize;
      if (side !== (box.style.height || box.style.blockSize) || !/^(\d*\.?\d+)(px|em|rem)$/.test(side))
        return;
      if (parseFloat(side) <= 0 || parseFloat(side) > (side.endsWith("px") ? 24 : 1))
        return;
      shadowTextLeft -= shadow.length;
      const value = resolve(shadow), pixels = pixelShadowCount(value);
      if (pixels && pixels <= pixelsLeft) {
        pixelsLeft -= pixels;
        box.style.boxShadow = value;
        for (const side of ["top", "right", "bottom", "left"]) {
          const margin = resolve(styles.get("margin-" + side) || "");
          if (/^-(?:\d*\.)?\d+(?:px|em|rem)$/.test(margin) && Math.abs(parseFloat(margin)) <= (margin.endsWith("px") ? 96 : 8))
            box.style.setProperty("margin-" + side, margin);
        }
      }
    }
    if (decoration && !source.childElementCount && /^(div|span|i|b|em|strong)$/.test(source.localName))
      applyPixels(values, target);
    const height = target.style.blockSize || target.style.height;
    if (decoration && /^(div|span|i|b|em|strong)$/.test(source.localName) && (parseFloat(height) > 0 || height.startsWith("clamp(")))
      boundedGraphics.add(target);
    if (decoration && boundedParent && values.get("position") === "absolute")
      placeShape(parent, target, values, resolve);
    const background = values.get("background-image") || "";
    if (artwork && background.includes("url(")) {
      const layers = backgroundLayers(background).map((layer) => {
        const raw = cssImage(layer);
        if (!raw)
          return presentationValue("background-image", layer) || "none";
        const image = artwork(raw);
        return image ? 'url("' + image + '")' : "none";
      });
      if (layers.some((layer) => layer !== "none"))
        target.style.backgroundImage = layers.join(", ");
    }
    if (source.localName === "select" && values.get("appearance") === "none" && target.style.backgroundImage.includes("url("))
      target.style.appearance = "none";
    const align = source.getAttribute("align");
    if (align && /^(left|right|center|justify)$/.test(align) && !target.style.textAlign)
      target.style.textAlign = align;
    if (source.localName === "center")
      target.style.textAlign = "center";
    if (source.localName === "font") {
      const color = source.getAttribute("color");
      if (color && presentationValue("color", color))
        target.style.color = color;
    }
    if (source.localName === "img") {
      const filter = resolve(values.get("filter") || "");
      if (filter.length <= 160 && /^(?:(?:brightness|contrast|saturate|grayscale|sepia|invert)\(\s*\d*\.?\d+%?\s*\)\s*){1,8}$/.test(filter) && Array.from(filter.matchAll(/([\d.]+)(%?)\s*\)/g)).every(([, n, unit]) => Number(n) <= (unit ? 400 : 4)))
        target.style.filter = filter;
      const w = source.getAttribute("width");
      if (w && /^\d{1,4}$/.test(w) && +w > 0 && +w <= 1200 && !target.style.width)
        target.style.width = w + "px";
    }
    function ornament(store) {
      const v = store.get(source);
      if (!v || !/^(?:""|'')$/.test(v.get("content") || ""))
        return null;
      const positioned = v.has("position") && v.get("position") !== "static";
      const smallDot = v.get("position") === "absolute" && v.get("border-top-left-radius") === "50%" && v.get("width") === v.get("height") && /^(?:[1-9]|1[0-8])px$/.test(v.get("width") || "");
      const localFill = v.get("position") === "absolute" && boundedGraphics.has(target);
      if (positioned && !smallDot && !localFill)
        return null;
      const element = target.ownerDocument.createElement("span");
      element.setAttribute("aria-hidden", "true");
      applyValues(v, element, resolve, true, boundedGraphics.has(target));
      if (v.has("transform") || v.has("scale"))
        applyArtScale(v, element, resolve);
      applyPixels(v, element);
      if (localFill)
        placeShape(target, element, v, resolve);
      else if (smallDot) {
        element.style.display = "inline-block";
        element.style.marginInline = store === before ? "0 .4em" : ".4em 0";
      }
      return element;
    }
    const overflow = values.get("overflow-x") || values.get("overflow");
    const authorScroller = (overflow === "auto" || overflow === "scroll") && (values.get("white-space") === "nowrap" || ["flex", "inline-flex"].includes(values.get("display") || "") && !values.get("flex-direction")?.startsWith("column"));
    return { ticker: textTicker(source, values, motions), before: ornament(before), after: ornament(after), authorScroller };
  }
  function backdrop() {
    if (!artwork)
      return null;
    for (const key of ["after", "before", "body"]) {
      const values = pageStyles.get(key);
      if (!values || key !== "body" && !/^(?:""|'')$/.test(values.get("content") || ""))
        continue;
      const image = cssImage(values.get("background-image"));
      if (!image)
        continue;
      const opacity = values.get("opacity");
      let alpha = opacity === undefined ? 0.22 : parseFloat(opacity) / (opacity.endsWith("%") ? 100 : 1);
      if (!Number.isFinite(alpha))
        alpha = 0.22;
      if (alpha <= 0)
        continue;
      const url = artwork(image);
      if (!url)
        continue;
      return {
        url,
        opacity: Math.min(0.38, alpha),
        size: presentationValue("background-size", values.get("background-size") || "") || "cover",
        position: presentationValue("background-position", values.get("background-position") || "") || "center",
        repeat: presentationValue("background-repeat", values.get("background-repeat") || "") || "no-repeat"
      };
    }
    return null;
  }
  function finishRing(source, target) {
    const values = styles.get(source);
    if (ringCount < 8 && values?.has("animation-name") && applyRingMotion(target, values, rotations))
      ringCount++;
  }
  function applyDocument(target) {
    const inherited = /^(?:color|font-family|font-size|font-weight|font-style|line-height|letter-spacing|text-align|text-transform|white-space)$/;
    for (const [values, scope] of [[htmlValues, "html"], [bodyValues, "body"]]) {
      const safe = new Map(orderedValues(values).filter(([key]) => inherited.test(key) || scope === "body" && /^(background-color|background-image)$/.test(key)));
      applyValues(safe, target, (raw) => resolveTokens(raw, scope), false);
    }
    return !!target.style.length;
  }
  return { apply, applyDocument, backdrop, finishRing, media, valuesFor };
}

// extension/src/responsive-content.ts
function readingState(field) {
  const details = Array.from(field.querySelectorAll("details"), (el) => el.open);
  const inputs = Array.from(field.querySelectorAll("input"), (el) => ({ type: el.type, checked: el.checked, value: el.value }));
  const menus = Array.from(field.querySelectorAll("select"), (el) => Array.from(el.options, (o) => o.selected));
  const tabs = Array.from(field.querySelectorAll("[role=tablist]"), (list) => Array.from(list.children).findIndex((el) => el.getAttribute("aria-selected") === "true"));
  const focusable = "a[href],button,input,select,summary,[tabindex]";
  const focus = Array.from(field.querySelectorAll(focusable)).findIndex((el) => el === field.ownerDocument.activeElement);
  return () => {
    field.querySelectorAll("[role=tablist]").forEach((list, i) => {
      const tab = list.children[tabs[i]];
      if (tab && tab.getAttribute("aria-selected") !== "true")
        tab.click();
    });
    field.querySelectorAll("details").forEach((el, i) => {
      if (details[i] !== undefined)
        el.open = details[i];
    });
    field.querySelectorAll("input").forEach((el, i) => {
      const saved = inputs[i];
      if (!saved || saved.type !== el.type)
        return;
      if (el.type === "checkbox")
        el.checked = saved.checked;
      else
        el.value = saved.value;
    });
    field.querySelectorAll("select").forEach((el, i) => {
      if (menus[i])
        Array.from(el.options).forEach((o, j) => o.selected = !!menus[i][j]);
    });
    if (focus >= 0)
      field.querySelectorAll(focusable)[focus]?.focus({ preventScroll: true });
  };
}
function responsiveContent() {
  const cleanups = new Map;
  function render(field, draw) {
    cleanups.get(field)?.();
    cleanups.delete(field);
    const media = draw();
    if (!media.size)
      return;
    const conditions = Array.from(media.values());
    const matches = conditions.map((condition) => condition.matches);
    const first = field.firstChild;
    function stop() {
      for (const condition of conditions)
        condition.removeEventListener("change", change);
      cleanups.delete(field);
    }
    function change() {
      if (conditions.every((condition, i) => condition.matches === matches[i]))
        return;
      stop();
      if (!field.isConnected || field.firstChild !== first)
        return;
      const restore = readingState(field);
      field.replaceChildren();
      field.classList.remove("cp-has-backdrop");
      render(field, draw);
      restore();
    }
    for (const condition of conditions)
      condition.addEventListener("change", change);
    cleanups.set(field, stop);
  }
  return { render, track(field, cleanup) {
    cleanups.set(field, cleanup);
  }, clear() {
    for (const stop of cleanups.values())
      stop();
    cleanups.clear();
  } };
}

// extension/src/preview-media.ts
function previewRoots(root) {
  const roots = [root];
  for (let i = 0;i < roots.length && i < 32; i++) {
    for (const host of roots[i].querySelectorAll(".cp-original-card")) {
      if (host.shadowRoot && roots.length < 32)
        roots.push(host.shadowRoot);
    }
  }
  return roots;
}
function previewArtwork(root) {
  return previewRoots(root).flatMap((tree) => Array.from(tree.querySelectorAll('img,[style*="url"]')));
}

// extension/src/preview-loading.ts
function previewLoading(ctx, stage, reader) {
  const doc = reader.ownerDocument;
  const panel = doc.createElement("div");
  panel.className = "info-loading";
  const slot = doc.createElement("span");
  slot.setAttribute("aria-hidden", "true");
  const status = doc.createElement("span");
  status.setAttribute("role", "status");
  const open = doc.createElement("button");
  open.type = "button";
  open.textContent = "Show preview";
  open.hidden = true;
  panel.append(slot, status, open);
  stage.append(panel);
  const spin = spinnerSlot(slot, ctx.components, 24);
  let slow;
  let generation = 0;
  let onReady;
  function finish() {
    generation++;
    clearTimeout(slow);
    spin(false);
    panel.hidden = true;
    open.hidden = true;
    reader.style.removeProperty("visibility");
    reader.style.removeProperty("opacity");
    reader.inert = false;
    reader.setAttribute("aria-busy", "false");
    const shown = onReady;
    onReady = undefined;
    shown?.();
  }
  open.onclick = () => {
    finish();
    reader.focus({ preventScroll: true });
  };
  function begin() {
    onReady = undefined;
    generation++;
    clearTimeout(slow);
    reader.style.visibility = "hidden";
    reader.style.opacity = "0";
    reader.inert = true;
    reader.setAttribute("aria-busy", "true");
    panel.hidden = false;
    open.hidden = true;
    status.textContent = "Loading card preview…";
    spin(true);
  }
  function decode(image) {
    if (typeof image.decode !== "function")
      return;
    image.loading = "eager";
    return image.decode().catch(() => {});
  }
  async function ready(cover, shown) {
    onReady = shown;
    const version = ++generation;
    clearTimeout(slow);
    slow = setTimeout(() => {
      status.textContent = "Loading card artwork…";
      open.hidden = false;
    }, 6000);
    if (cover.hasAttribute("src") && !cover.closest("[data-without-cover]"))
      await decode(cover);
    if (version !== generation)
      return;
    const bounds = reader.getBoundingClientRect();
    const pending = [];
    const backgrounds = new Set;
    if (bounds.width && bounds.height) {
      for (const element of previewArtwork(reader)) {
        if (element === cover)
          continue;
        if (element.closest("[data-cp-popup-bound][inert]"))
          continue;
        const box = element.getClientRects()[0];
        if (!box || box.top >= bounds.bottom || box.bottom < bounds.top || box.left >= bounds.right || box.right < bounds.left)
          continue;
        if (element.localName === "img") {
          const task = decode(element);
          if (task)
            pending.push(task);
        }
        const paint = [element.style.backgroundImage, element.style.getPropertyValue("mask-image"), element.style.getPropertyValue("-webkit-mask-image")].join(",");
        for (const match of paint.matchAll(/url\("([^"]+)"\)/g)) {
          const url = match[1];
          if (url.startsWith("data:") || backgrounds.has(url))
            continue;
          backgrounds.add(url);
          const art = doc.createElement("img");
          art.src = url;
          const task = decode(art);
          if (task)
            pending.push(task);
        }
      }
    }
    if (pending.length)
      await Promise.all(pending);
    if (version === generation)
      finish();
  }
  begin();
  return { begin, ready, finish };
}

// extension/src/card-ornament.ts
var svgNS = "http://www.w3.org/2000/svg";
var shapes = new Set(["g", "path", "circle", "ellipse", "rect", "line", "polygon", "polyline", "title"]);
var geometry = new Set("x y x1 x2 y1 y2 cx cy rx ry r width height".split(" "));
var number = /^-?(?:\d+\.?\d*|\.\d+)$/;
var paint = /^(?:none|currentcolor|transparent|#[\da-f]{3,8}|[a-z]{1,20}|rgba?\([\d\s,.%/]+\)|hsla?\([\d\s,.%/]+\))$/i;
function copyAttribute(target, name, value) {
  if (value.length > 1800)
    return;
  let keep = false;
  if (geometry.has(name))
    keep = number.test(value) && Math.abs(+value) <= 2048;
  else if (name === "fill" || name === "stroke" || name === "color")
    keep = paint.test(value);
  else if (name === "stroke-width")
    keep = number.test(value) && +value >= 0 && +value <= 32;
  else if (/^(opacity|fill-opacity|stroke-opacity)$/.test(name))
    keep = number.test(value) && +value >= 0 && +value <= 1;
  else if (name === "stroke-dasharray")
    keep = value.split(/[ ,]+/).length <= 12 && value.split(/[ ,]+/).every((x) => number.test(x) && +x >= 0 && +x <= 100);
  else if (name === "stroke-linejoin")
    keep = /^(round|bevel|miter)$/.test(value);
  else if (name === "stroke-linecap")
    keep = /^(round|butt|square)$/.test(value);
  else if (name === "fill-rule")
    keep = /^(nonzero|evenodd)$/.test(value);
  else if (name === "transform") {
    const match = /^(rotate|translate|scale)\(([^()]*)\)$/.exec(value);
    const args = match ? match[2].trim().split(/[ ,]+/) : [];
    const limit = match?.[1] === "scale" ? 8 : 2048;
    keep = !!match && args.every((n) => number.test(n) && Math.abs(+n) <= limit) && (match[1] === "rotate" ? args.length === 1 || args.length === 3 : args.length === 1 || args.length === 2);
  } else if (name === "points" || name === "d") {
    const tokens = value.match(/-?(?:\d+\.?\d*|\.\d+)|[A-Za-z]|[,\s]+/g) || [];
    keep = tokens.length <= 300 && tokens.join("") === value && tokens.every((t) => number.test(t) ? Math.abs(+t) <= 2048 : /^[,\s]+$/.test(t) || name === "d" && /^[MmLlHhVvCcSsQqTtAaZz]$/.test(t));
  }
  if (keep)
    target.setAttribute(name, value);
}
function staticOrnament(source, document2, tile = false) {
  const view = (source.getAttribute("viewBox") || "").trim().split(/[ ,]+/);
  const size = (name) => {
    const v = (source.getAttribute(name) || "").replace(/px$/, "");
    return number.test(v) && +v > 0 && +v <= 160 ? +v : 0;
  };
  const width = size("width"), height = size("height");
  const validView = view.length === 4 && view.every((v) => number.test(v) && Math.abs(+v) <= 2048) && +view[2] > 0 && +view[3] > 0;
  if (!validView && !(width && height))
    return null;
  const root = document2.createElementNS(svgNS, "svg");
  root.setAttribute("viewBox", validView ? view.join(" ") : `0 0 ${width} ${height}`);
  root.setAttribute("width", String(width || (validView ? Math.min(+view[2], 64) : 32)));
  root.setAttribute("height", String(height || (validView ? Math.min(+view[3], 64) : 32)));
  function inlinePaint(from, to) {
    const style = from.style;
    if (!style)
      return;
    for (const prop of ["fill", "stroke", "color", "stroke-width", "opacity", "stroke-linecap", "stroke-linejoin"]) {
      const value = style.getPropertyValue(prop);
      if (value)
        copyAttribute(to, prop, value);
    }
  }
  for (const attr of ["fill", "stroke", "color", "stroke-width"]) {
    const value = source.getAttribute(attr);
    if (value)
      copyAttribute(root, attr, value);
  }
  inlinePaint(source, root);
  let noiseId = "";
  const noise = tile ? source.querySelector("filter[id] > feTurbulence:only-child") : null;
  if (noise && width && height && width <= 160 && height <= 160) {
    const id = noise.parentElement.id, freq = noise.getAttribute("baseFrequency") || "0", oct = noise.getAttribute("numOctaves") || "1";
    if (/^[\w-]{1,60}$/.test(id) && /^\d*\.?\d+$/.test(freq) && +freq > 0 && +freq <= 1 && /^[1-3]$/.test(oct)) {
      const filter = document2.createElementNS(svgNS, "filter"), grain = document2.createElementNS(svgNS, "feTurbulence");
      filter.id = "tile-grain";
      noiseId = id;
      grain.setAttribute("baseFrequency", freq);
      grain.setAttribute("numOctaves", oct);
      if (noise.getAttribute("type") === "fractalNoise")
        grain.setAttribute("type", "fractalNoise");
      if (noise.getAttribute("stitchTiles") === "stitch")
        grain.setAttribute("stitchTiles", "stitch");
      filter.append(grain);
      root.append(filter);
    }
  }
  let visited = 0, shapesCopied = 0;
  function copy(parent, into, depth) {
    for (const child of parent.children) {
      if (++visited > 64 || depth > 8)
        return;
      if (child.namespaceURI !== svgNS || !shapes.has(child.localName))
        continue;
      const shape = document2.createElementNS(svgNS, child.localName);
      if (child.localName === "title")
        shape.textContent = (child.textContent || "").slice(0, 120);
      else {
        for (const attr of Array.from(child.attributes).slice(0, 24))
          copyAttribute(shape, attr.name, attr.value);
        if (noiseId && child.getAttribute("filter") === "url(#" + noiseId + ")")
          shape.setAttribute("filter", "url(#tile-grain)");
        inlinePaint(child, shape);
        if (child.localName === "g")
          copy(child, shape, depth + 1);
        else
          shapesCopied++;
      }
      into.append(shape);
    }
  }
  copy(source, root, 0);
  if (!shapesCopied || visited > 64)
    return null;
  if (root.querySelector("title"))
    root.setAttribute("role", "img");
  else
    root.setAttribute("aria-hidden", "true");
  return root;
}
function staticSvgTile(value, doc) {
  const prefix = "data:image/svg+xml,";
  const header = /^data:image\/svg\+xml(?:;utf8|;charset=utf-8)?,/i.exec(value);
  if (value.length > 3072 || !header)
    return null;
  let markup;
  try {
    markup = decodeURIComponent(value.slice(header[0].length)).trim();
  } catch {
    return null;
  }
  if (!/^<svg(?:\s|>)/.test(markup) || /<[!?]/.test(markup))
    return null;
  const template = doc.createElement("template");
  template.innerHTML = markup;
  const source = template.content.firstElementChild;
  if (template.content.childElementCount !== 1 || source?.namespaceURI !== svgNS || source.localName !== "svg")
    return null;
  const clean = staticOrnament(source, doc, true);
  if (!clean)
    return null;
  clean.setAttribute("xmlns", svgNS);
  return prefix + encodeURIComponent(clean.outerHTML);
}

// extension/src/card-section-tabs.ts
var sequence = 0;
function sharedSlot(values) {
  if (!values)
    return "";
  const area = (values.get("grid-area") || "").split("/").map((s) => s.trim());
  const row = values.get("grid-row-start") || area[0];
  const column = values.get("grid-column-start") || area[1];
  return row && column && row !== "auto" && column !== "auto" ? row + "/" + column : "";
}
function arrangeSectionTabs(original, copy, styles) {
  if (!["grid", "inline-grid"].includes(copy.style.display) || copy.childElementCount < 2 || copy.childElementCount > 32)
    return;
  const sections = Array.from(copy.children);
  if (!sections.every((el) => el.localName === "details"))
    return;
  if (Array.from(copy.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()))
    return;
  const sources = Array.from(original.children).filter((el) => el.localName === "details");
  if (sources.length !== sections.length)
    return;
  const name = sources[0].getAttribute("name"), slot = sharedSlot(styles(sources[0]));
  if (!name || !slot || !sources.every((el) => el.getAttribute("name") === name && sharedSlot(styles(el)) === slot))
    return;
  if (!sections.every((el) => el.firstElementChild?.localName === "summary" && el.firstElementChild.textContent?.trim() && !el.firstElementChild.querySelector("a,input,button,details")))
    return;
  const doc = copy.ownerDocument, prefix = "cp-sections-" + ++sequence + "-";
  const list = doc.createElement("div");
  list.className = "cp-section-tablist";
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", original.getAttribute("aria-label")?.slice(0, 120) || "Card sections");
  const buttons = [], panels = [];
  const initial = Math.max(0, sources.findIndex((el) => el.hasAttribute("open")));
  function select(index, focus = false) {
    for (let j = 0;j < buttons.length; j++) {
      buttons[j].tabIndex = j === index ? 0 : -1;
      buttons[j].setAttribute("aria-selected", String(j === index));
      panels[j].hidden = j !== index;
    }
    if (focus) {
      const button = buttons[index];
      button.focus({ preventScroll: true });
      const bounds = list.getBoundingClientRect(), active = button.getBoundingClientRect();
      if (active.left < bounds.left)
        list.scrollLeft += active.left - bounds.left;
      if (active.right > bounds.right)
        list.scrollLeft += active.right - bounds.right;
    }
  }
  for (const [i, section] of sections.entries()) {
    const summary = section.firstElementChild, button = doc.createElement("button"), panel = doc.createElement("div");
    button.type = "button";
    button.id = summary.id || prefix + "tab-" + i;
    panel.id = section.id || prefix + "panel-" + i;
    button.style.cssText = summary.style.cssText;
    panel.style.cssText = section.style.cssText;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    while (summary.firstChild)
      button.append(summary.firstChild);
    summary.remove();
    const ornament = sources[i].querySelector(":scope > summary")?.nextElementSibling;
    const visual = section.firstElementChild;
    const css = ornament && styles(ornament);
    if (visual && ornament && css?.get("pointer-events") === "none" && css.get("margin-top")?.startsWith("-") && !visual.textContent?.trim() && !visual.querySelector("img,svg,input,a,button,details,label,select,progress,meter")) {
      visual.classList.add("cp-section-highlight");
      visual.setAttribute("aria-hidden", "true");
      button.append(visual);
    }
    while (section.firstChild)
      panel.append(section.firstChild);
    buttons.push(button);
    panels.push(panel);
    list.append(button);
    button.onclick = () => select(i);
    button.onkeydown = (event) => {
      const next = event.key === "ArrowRight" ? (i + 1) % sections.length : event.key === "ArrowLeft" ? (i + sections.length - 1) % sections.length : event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : -1;
      if (next >= 0) {
        event.preventDefault();
        event.stopPropagation();
        select(next, true);
      }
    };
  }
  copy.classList.add("cp-section-tabs");
  copy.replaceChildren(list, ...panels);
  select(initial);
}

// extension/src/saucepan-spoilers.ts
var inlineTags = new Set("A B DEL EM FONT I INS KBD MARK S SMALL SPAN STRONG SUB SUP U".split(" "));
var opaqueTags = new Set("BR CODE IMG PICTURE SVG".split(" "));
function spoilerControl(doc, block = false) {
  const wrap = doc.createElement(block ? "div" : "span");
  wrap.className = "cp-spoiler";
  const label = doc.createElement("label");
  const check = doc.createElement("input");
  check.type = "checkbox";
  check.setAttribute("aria-label", "Reveal spoiler");
  const caption = doc.createElement("span");
  caption.className = "cp-spoiler-label";
  caption.textContent = "Spoiler";
  const hide = doc.createElement("span");
  hide.className = "cp-spoiler-label cp-spoiler-hide";
  hide.textContent = "Hide spoiler";
  label.append(check, caption, hide);
  const body = doc.createElement(block ? "div" : "span");
  body.className = "cp-spoiler-body";
  wrap.append(label, body);
  return { wrap, body };
}
function saucepanSpoilers(root) {
  const doc = root.ownerDocument;
  let remaining = 128;
  function bridgeParagraphs() {
    const paragraphs = Array.from(root.querySelectorAll("p"));
    let pending, first;
    const across = [];
    for (const p of paragraphs) {
      const walker = doc.createTreeWalker(p, 4);
      let atStart = true;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement?.closest("pre,code,summary")) {
          atStart = false;
          continue;
        }
        const str = node.data;
        for (const m of str.matchAll(/>!|!<|!/g)) {
          const offset = m.index;
          const implicit = atStart && /^\s*$/.test(str.slice(0, offset)) && m[0] === "!" && !!p.closest("blockquote");
          if (!pending && (m[0] === ">!" || implicit)) {
            pending = { node, offset, length: m[0].length };
            first = p;
          } else if (m[0] === "!<" && pending) {
            if (first && first !== p)
              across.push({ open: pending, close: { node, offset, length: 2 }, first, last: p });
            pending = undefined;
            first = undefined;
          }
          atStart = false;
        }
        if (str.trim())
          atStart = false;
      }
    }
    if (across.length > remaining) {
      const all = spoilerControl(doc, true);
      all.body.append(...Array.from(root.childNodes));
      root.append(all.wrap);
      return;
    }
    for (const pair of across.reverse()) {
      const { open, close } = pair;
      const range = doc.createRange();
      range.setStart(open.node, open.offset);
      range.setEnd(close.node, close.offset + close.length);
      const common = range.commonAncestorContainer;
      let left = open.node, right = close.node;
      while (left.parentNode !== common)
        left = left.parentNode;
      while (right.parentNode !== common)
        right = right.parentNode;
      if (!["P", "BLOCKQUOTE"].includes(left.nodeName) || !["P", "BLOCKQUOTE"].includes(right.nodeName))
        continue;
      const after = doc.createRange();
      after.setStart(close.node, close.offset + close.length);
      after.setEndAfter(right);
      const tail = after.extractContents();
      const tailFirst = tail.firstChild;
      close.node.deleteData(close.offset, close.length);
      range.setStart(open.node, open.offset + open.length);
      range.setEndAfter(right);
      const box = spoilerControl(doc, true);
      box.body.append(range.extractContents());
      open.node.deleteData(open.offset, open.length);
      left.parentNode.insertBefore(tail, left.nextSibling);
      left.parentNode.insertBefore(box.wrap, left.nextSibling);
      for (const edge of [left, tailFirst])
        if (edge?.nodeType === 1 && !edge.textContent?.trim() && !edge.querySelector("img,svg,hr"))
          edge.parentNode?.removeChild(edge);
      remaining--;
    }
  }
  function processRun(nodes, quoted) {
    if (!nodes.length)
      return;
    const pairs = [];
    let open;
    let lineStart = true;
    function scan(node) {
      if (node.nodeType === 3) {
        const str = node.data;
        const tokens = quoted ? /[\n]|>!|!<|!/g : /[\n]|>!|!</g;
        let last = 0;
        for (const match of str.matchAll(tokens)) {
          const offset = match.index;
          if (/\S/.test(str.slice(last, offset)))
            lineStart = false;
          const token = match[0];
          const marker = { node, offset, length: token.length };
          if (token === "!<" && open) {
            pairs.push({ open, close: marker });
            open = undefined;
          } else if (!open && (token === ">!" || quoted && token === "!" && lineStart))
            open = marker;
          lineStart = token === `
`;
          last = offset + token.length;
          if (pairs.length > remaining)
            return;
        }
        if (/\S/.test(str.slice(last)))
          lineStart = false;
      } else if (inlineTags.has(node.tagName)) {
        for (const child of node.childNodes) {
          scan(child);
          if (pairs.length > remaining)
            break;
        }
      } else
        lineStart = node.tagName === "BR";
    }
    for (const node of nodes) {
      scan(node);
      if (pairs.length > remaining)
        break;
    }
    if (!pairs.length)
      return;
    if (pairs.length > remaining) {
      const collapsed = spoilerControl(doc);
      nodes[0].parentNode.insertBefore(collapsed.wrap, nodes[0]);
      collapsed.body.append(...nodes);
      remaining = 0;
      return;
    }
    remaining -= pairs.length;
    const boundaries = new Map;
    for (const pair of pairs)
      for (const [marker, opening] of [[pair.open, true], [pair.close, false]]) {
        const list = boundaries.get(marker.node) || [];
        list.push({ ...marker, opening });
        boundaries.set(marker.node, list);
      }
    const out = doc.createDocumentFragment();
    const anchor = doc.createComment("spoiler");
    nodes[0].parentNode.insertBefore(anchor, nodes[0]);
    let dest = out;
    const ancestors = [];
    let copies = [];
    function target() {
      while (copies.length < ancestors.length) {
        const clone = ancestors[copies.length].cloneNode(false);
        (copies.at(-1) || dest).appendChild(clone);
        copies.push(clone);
      }
      return copies.at(-1) || dest;
    }
    function write(node) {
      if (node.nodeType === 3) {
        const markers = boundaries.get(node);
        if (!markers) {
          target().appendChild(node);
          return;
        }
        const str = node.data;
        let last = 0;
        for (const marker of markers) {
          if (marker.offset > last)
            target().appendChild(doc.createTextNode(str.slice(last, marker.offset)));
          if (marker.opening) {
            const spoiler = spoilerControl(doc);
            out.append(spoiler.wrap);
            dest = spoiler.body;
          } else
            dest = out;
          copies = [];
          last = marker.offset + marker.length;
        }
        if (last < str.length)
          target().appendChild(doc.createTextNode(str.slice(last)));
      } else if (inlineTags.has(node.tagName) && node.hasChildNodes()) {
        ancestors.push(node);
        for (const child of Array.from(node.childNodes))
          write(child);
        ancestors.pop();
        copies.length = Math.min(copies.length, ancestors.length);
      } else
        target().appendChild(node);
    }
    for (const node of nodes)
      write(node);
    for (const node of nodes)
      if (node.parentNode === anchor.parentNode)
        node.parentNode.removeChild(node);
    anchor.replaceWith(out);
  }
  function visit(parent) {
    const quoted = !!parent.closest("blockquote");
    let run = [];
    for (const child of Array.from(parent.childNodes)) {
      const tag = child.tagName;
      if (child.nodeType === 3 || inlineTags.has(tag) || opaqueTags.has(tag)) {
        run.push(child);
        continue;
      }
      processRun(run, quoted);
      run = [];
      if (child.nodeType === 1 && !child.classList.contains("cp-spoiler") && !["PRE", "SUMMARY", "INPUT", "BUTTON"].includes(tag))
        visit(child);
    }
    processRun(run, quoted);
  }
  bridgeParagraphs();
  visit(root);
}

// extension/src/suggested-tags.ts
var suggestedTagGroups = [
  ["Character", ["Male", "Female", "Nonbinary", "Multiple", "Furry", "Non-human", "Demi-Human"]],
  ["Perspective", ["AnyPOV", "MalePOV", "FemPOV", "MPOV", "FPOV", "MLM", "WLW"]],
  ["Genre", ["Fantasy", "Romance", "Action", "Comedy", "Horror", "Mystery", "Drama", "Sci-Fi", "Slice of Life", "Historical"]],
  ["Tone and relationships", ["Fluff", "Angst", "Dark", "Enemies to Lovers", "Dominant", "Submissive", "Switch"]],
  ["Origin", ["OC", "Fictional", "Anime", "Game"]],
  ["Content", ["SFW", "NSFW", "Smut", "Dead Dove"]]
];

// extension/src/source-tags.ts
var janitor = [{ value: "1", label: "Male" }, { value: "28", label: "Dominant" }, { value: "2", label: "Female" }, { value: "6", label: "Fictional" }, { value: "5", label: "OC" }, { value: "46", label: "Smut" }, { value: "29", label: "Submissive" }, { value: "8", label: "Game" }, { value: "9", label: "Anime" }, { value: "16", label: "Non-human" }, { value: "42", label: "AnyPOV" }, { value: "49", label: "Dead Dove" }, { value: "56", label: "Switch" }, { value: "50", label: "Fluff" }, { value: "26", label: "Multiple" }, { value: "15", label: "Magical" }, { value: "14", label: "Villain" }, { value: "47", label: "MLM" }, { value: "30", label: "Scenario" }, { value: "55", label: "MalePov" }, { value: "54", label: "FemPov" }, { value: "13", label: "Hero" }, { value: "43", label: "Angst" }, { value: "11", label: "Royalty" }, { value: "17", label: "Monster" }, { value: "10", label: "Historical" }, { value: "45", label: "Enemies to Lovers" }, { value: "34", label: "Non-English" }, { value: "53", label: "Furry" }, { value: "23", label: "Giant" }, { value: "3", label: "Non-binary" }, { value: "48", label: "WLW" }, { value: "44", label: "Demi-Human" }, { value: "38", label: "RPG" }, { value: "51", label: "Horror" }, { value: "18", label: "Monster Girl" }, { value: "20", label: "Robot" }, { value: "52", label: "Comedy" }, { value: "22", label: "Vampire" }, { value: "41", label: "Books" }, { value: "31", label: "Pokemon" }, { value: "19", label: "Alien" }, { value: "57", label: "Trans" }, { value: "12", label: "Detective" }, { value: "25", label: "Elf" }, { value: "21", label: "Politics" }, { value: "24", label: "OpenAI" }, { value: "39", label: "Religion" }, { value: "59", label: "The Beginning" }, { value: "61", label: "Music Mania" }, { value: "32", label: "Assistant" }, { value: "36", label: "Philosophy" }, { value: "60", label: "Sci-Fi" }];
var saucepan = [{ value: "male", label: "Male" }, { value: "female", label: "Female" }, { value: "non_binary", label: "Non Binary" }, { value: "trans", label: "Trans" }, { value: "futa", label: "Futa" }, { value: "disabled", label: "Disabled" }, { value: "neurodivergent", label: "Neurodivergent" }, { value: "intersex", label: "Intersex" }, { value: "altersex", label: "Altersex" }, { value: "masc", label: "Masc" }, { value: "fem", label: "Fem" }, { value: "andro", label: "Andro" }, { value: "genderfluid", label: "Genderfluid" }, { value: "gender_norms", label: "Gender Norms" }, { value: "multiple_genders", label: "Multiple Genders" }, { value: "ftm", label: "Ftm" }, { value: "mtf", label: "Mtf" }, { value: "agender", label: "Agender" }, { value: "mlm", label: "Mlm" }, { value: "wlw", label: "Wlw" }, { value: "bi", label: "Bi" }, { value: "m4a", label: "M4A" }, { value: "w4a", label: "W4A" }, { value: "m4w", label: "M4W" }, { value: "w4m", label: "W4M" }, { value: "m4t", label: "M4T" }, { value: "w4t", label: "W4T" }, { value: "m4nb", label: "M4Nb" }, { value: "w4nb", label: "W4Nb" }, { value: "nb4m", label: "Nb4M" }, { value: "nb4w", label: "Nb4W" }, { value: "nb4a", label: "Nb4A" }, { value: "nb4nb", label: "Nb4Nb" }, { value: "t4m", label: "T4M" }, { value: "t4w", label: "T4W" }, { value: "t4t", label: "T4T" }, { value: "t4a", label: "T4A" }, { value: "t4nb", label: "T4Nb" }, { value: "demisexual", label: "Demisexual" }, { value: "pansexual", label: "Pansexual" }, { value: "asexual", label: "Asexual" }, { value: "aromantic", label: "Aromantic" }, { value: "queer", label: "Queer" }, { value: "closeted", label: "Closeted" }, { value: "usersexual", label: "Usersexual" }, { value: "qpr", label: "Qpr" }, { value: "sugar_parent", label: "Sugar Parent" }, { value: "dom", label: "Dom" }, { value: "sub", label: "Sub" }, { value: "switch", label: "Switch" }, { value: "enemies_to_lovers", label: "Enemies To Lovers" }, { value: "friends_to_lovers", label: "Friends To Lovers" }, { value: "love_triangle", label: "Love Triangle" }, { value: "forced_proximity", label: "Forced Proximity" }, { value: "multiple", label: "Multiple" }, { value: "vanilla", label: "Vanilla" }, { value: "bdsm", label: "Bdsm" }, { value: "ntr", label: "Ntr" }, { value: "unestablished_relationship", label: "Unestablished Relationship" }, { value: "platonic", label: "Platonic" }, { value: "step_sibling", label: "Step Sibling" }, { value: "neighbor", label: "Neighbor" }, { value: "roommate", label: "Roommate" }, { value: "spouse", label: "Spouse" }, { value: "step_parent", label: "Step Parent" }, { value: "lover", label: "Lover" }, { value: "childhood_friend", label: "Childhood Friend" }, { value: "butler", label: "Butler" }, { value: "senpai", label: "Senpai" }, { value: "kouhai", label: "Kouhai" }, { value: "power_dynamics", label: "Power Dynamics" }, { value: "age_gap", label: "Age Gap" }, { value: "ex", label: "Ex" }, { value: "cheating", label: "Cheating" }, { value: "arranged_marriage", label: "Arranged Marriage" }, { value: "unrequited_love", label: "Unrequited Love" }, { value: "forbidden_love", label: "Forbidden Love" }, { value: "fake_relationship", label: "Fake Relationship" }, { value: "soulmate", label: "Soulmate" }, { value: "boss", label: "Boss" }, { value: "harem", label: "Harem" }, { value: "concubine", label: "Concubine" }, { value: "contractual_relationship", label: "Contractual Relationship" }, { value: "captive", label: "Captive" }, { value: "dark_romance", label: "Dark Romance" }, { value: "best_friend", label: "Best Friend" }, { value: "taken", label: "Taken" }, { value: "colleague", label: "Colleague" }, { value: "crush", label: "Crush" }, { value: "fwb", label: "Fwb" }, { value: "hookup", label: "Hookup" }, { value: "rejection", label: "Rejection" }, { value: "lovers_to_enemies", label: "Lovers To Enemies" }, { value: "savior", label: "Savior" }, { value: "partner", label: "Partner" }, { value: "teammate", label: "Teammate" }, { value: "party_member", label: "Party Member" }, { value: "objectification", label: "Objectification" }, { value: "stranger", label: "Stranger" }, { value: "pbf", label: "Pbf" }, { value: "parent_in_law", label: "Parent In Law" }, { value: "top", label: "Top" }, { value: "bottom", label: "Bottom" }, { value: "soft_dom", label: "Soft Dom" }, { value: "selfcest", label: "Selfcest" }, { value: "infidelity", label: "Infidelity" }, { value: "affair", label: "Affair" }, { value: "netorare", label: "Netorare" }, { value: "netori", label: "Netori" }, { value: "netorase", label: "Netorase" }, { value: "mutual_pining", label: "Mutual Pining" }, { value: "duress_bond", label: "Duress Bond" }, { value: "trauma_bonded", label: "Trauma Bonded" }, { value: "betrothed", label: "Betrothed" }, { value: "situationship", label: "Situationship" }, { value: "devotee", label: "Devotee" }, { value: "guardian", label: "Guardian" }, { value: "protege", label: "Protege" }, { value: "rebound", label: "Rebound" }, { value: "secret_relationship", label: "Secret Relationship" }, { value: "step_family", label: "Step Family" }, { value: "step_child", label: "Step Child" }, { value: "smut", label: "Smut" }, { value: "fluff", label: "Fluff" }, { value: "angst", label: "Angst" }, { value: "drama", label: "Drama" }, { value: "tragedy", label: "Tragedy" }, { value: "gothic", label: "Gothic" }, { value: "comfort", label: "Comfort" }, { value: "hurt_comfort", label: "Hurt Comfort" }, { value: "hurt_no_comfort", label: "Hurt No Comfort" }, { value: "comedy", label: "Comedy" }, { value: "crackfic", label: "Crackfic" }, { value: "horror", label: "Horror" }, { value: "slasher", label: "Slasher" }, { value: "fantasy", label: "Fantasy" }, { value: "grimdark", label: "Grimdark" }, { value: "adventure", label: "Adventure" }, { value: "action", label: "Action" }, { value: "romance", label: "Romance" }, { value: "love_at_first_sight", label: "Love At First Sight" }, { value: "second_chance_romance", label: "Second Chance Romance" }, { value: "contemporary", label: "Contemporary" }, { value: "slice_of_life", label: "Slice Of Life" }, { value: "politics", label: "Politics" }, { value: "religion", label: "Religion" }, { value: "philosophy", label: "Philosophy" }, { value: "coming_of_age", label: "Coming Of Age" }, { value: "redemption", label: "Redemption" }, { value: "revenge", label: "Revenge" }, { value: "justice", label: "Justice" }, { value: "betrayal", label: "Betrayal" }, { value: "sacrifice", label: "Sacrifice" }, { value: "survival", label: "Survival" }, { value: "identity", label: "Identity" }, { value: "freedom", label: "Freedom" }, { value: "war", label: "War" }, { value: "peace", label: "Peace" }, { value: "dystopian", label: "Dystopian" }, { value: "utopian", label: "Utopian" }, { value: "otome", label: "Otome" }, { value: "supernatural", label: "Supernatural" }, { value: "psychological", label: "Psychological" }, { value: "thriller", label: "Thriller" }, { value: "wuxia", label: "Wuxia" }, { value: "urban_fiction", label: "Urban Fiction" }, { value: "non_canonical_au", label: "Non Canonical Au" }, { value: "canon_compliant", label: "Canon Compliant" }, { value: "sfw", label: "Sfw" }, { value: "noir", label: "Noir" }, { value: "renaissance", label: "Renaissance" }, { value: "victorian", label: "Victorian" }, { value: "vintage", label: "Vintage" }, { value: "y2k", label: "Y2K" }, { value: "mpreg", label: "Mpreg" }, { value: "omegaverse", label: "Omegaverse" }, { value: "alpha", label: "Alpha" }, { value: "omega", label: "Omega" }, { value: "beta", label: "Beta" }, { value: "bdsm_verse", label: "Bdsm Verse" }, { value: "guide_sentinel", label: "Guide Sentinel" }, { value: "college", label: "College" }, { value: "workplace", label: "Workplace" }, { value: "prison", label: "Prison" }, { value: "historical", label: "Historical" }, { value: "cyberpunk", label: "Cyberpunk" }, { value: "steampunk", label: "Steampunk" }, { value: "solarpunk", label: "Solarpunk" }, { value: "post_apocalyptic", label: "Post Apocalyptic" }, { value: "derelict", label: "Derelict" }, { value: "liminal_spaces", label: "Liminal Spaces" }, { value: "medieval", label: "Medieval" }, { value: "space", label: "Space" }, { value: "underwater", label: "Underwater" }, { value: "urban_fantasy", label: "Urban Fantasy" }, { value: "military", label: "Military" }, { value: "wild_west", label: "Wild West" }, { value: "mythological", label: "Mythological" }, { value: "parallel_universe", label: "Parallel Universe" }, { value: "hospital", label: "Hospital" }, { value: "library", label: "Library" }, { value: "tavern_inn", label: "Tavern Inn" }, { value: "hotel", label: "Hotel" }, { value: "mansion", label: "Mansion" }, { value: "island", label: "Island" }, { value: "bar", label: "Bar" }, { value: "club", label: "Club" }, { value: "circus", label: "Circus" }, { value: "home", label: "Home" }, { value: "holidays", label: "Holidays" }, { value: "small_town", label: "Small Town" }, { value: "gym", label: "Gym" }, { value: "online", label: "Online" }, { value: "wilderness", label: "Wilderness" }, { value: "desert", label: "Desert" }, { value: "laboratory", label: "Laboratory" }, { value: "eatery", label: "Eatery" }, { value: "temple_church", label: "Temple Church" }, { value: "party_festival", label: "Party Festival" }, { value: "beach", label: "Beach" }, { value: "remote_cabin", label: "Remote Cabin" }, { value: "farm_setting", label: "Farm Setting" }, { value: "regency_era", label: "Regency Era" }, { value: "historical_china", label: "Historical China" }, { value: "urban", label: "Urban" }, { value: "institutional", label: "Institutional" }, { value: "domestic", label: "Domestic" }, { value: "outdoors", label: "Outdoors" }, { value: "grand_estates", label: "Grand Estates" }, { value: "events_gatherings", label: "Events Gatherings" }, { value: "digital", label: "Digital" }, { value: "afterlife", label: "Afterlife" }, { value: "ancient", label: "Ancient" }, { value: "heaven", label: "Heaven" }, { value: "hell", label: "Hell" }, { value: "limbo", label: "Limbo" }, { value: "purgatory", label: "Purgatory" }, { value: "casino", label: "Casino" }, { value: "soulmate_au", label: "Soulmate Au" }, { value: "soulmate_marks", label: "Soulmate Marks" }, { value: "countdown_timer", label: "Countdown Timer" }, { value: "red_string", label: "Red String" }, { value: "zoo", label: "Zoo" }, { value: "hybridverse", label: "Hybridverse" }, { value: "slaveryverse", label: "Slaveryverse" }, { value: "superhero_au", label: "Superhero Au" }, { value: "mundane_au", label: "Mundane Au" }, { value: "any_pov", label: "Any Pov" }, { value: "male_pov", label: "Male Pov" }, { value: "fem_pov", label: "Fem Pov" }, { value: "nb_pov", label: "Nb Pov" }, { value: "poc_user", label: "Poc User" }, { value: "plus_size_user", label: "Plus Size User" }, { value: "disabled_user", label: "Disabled User" }, { value: "trans_pov", label: "Trans Pov" }, { value: "intersex_pov", label: "Intersex Pov" }, { value: "demi_pov", label: "Demi Pov" }, { value: "monster_pov", label: "Monster Pov" }, { value: "villain_pov", label: "Villain Pov" }, { value: "good_person_pov", label: "Good Person Pov" }, { value: "non_human_pov", label: "Non Human Pov" }, { value: "older_user", label: "Older User" }, { value: "injured_user", label: "Injured User" }, { value: "tall_user", label: "Tall User" }, { value: "short_user", label: "Short User" }, { value: "victim_pov", label: "Victim Pov" }, { value: "second_person_pov", label: "Second Person Pov" }, { value: "third_person_pov", label: "Third Person Pov" }, { value: "first_person_pov", label: "First Person Pov" }, { value: "hero", label: "Hero" }, { value: "villain", label: "Villain" }, { value: "villainess", label: "Villainess" }, { value: "anti_hero", label: "Anti Hero" }, { value: "royalty", label: "Royalty" }, { value: "nobility", label: "Nobility" }, { value: "duke_duchess", label: "Duke Duchess" }, { value: "pirate", label: "Pirate" }, { value: "emo", label: "Emo" }, { value: "murderer", label: "Murderer" }, { value: "jock", label: "Jock" }, { value: "nerd", label: "Nerd" }, { value: "bimbo_himbo", label: "Bimbo Himbo" }, { value: "pregnant", label: "Pregnant" }, { value: "bully", label: "Bully" }, { value: "rival", label: "Rival" }, { value: "virgin", label: "Virgin" }, { value: "dilf", label: "Dilf" }, { value: "milf", label: "Milf" }, { value: "promiscuous", label: "Promiscuous" }, { value: "filthy", label: "Filthy" }, { value: "wealthy", label: "Wealthy" }, { value: "tsundere", label: "Tsundere" }, { value: "yandere", label: "Yandere" }, { value: "kuudere", label: "Kuudere" }, { value: "dandere", label: "Dandere" }, { value: "deredere", label: "Deredere" }, { value: "himedere", label: "Himedere" }, { value: "kamidere", label: "Kamidere" }, { value: "bakadere", label: "Bakadere" }, { value: "kakkodere", label: "Kakkodere" }, { value: "introverted", label: "Introverted" }, { value: "extroverted", label: "Extroverted" }, { value: "anxious", label: "Anxious" }, { value: "ambitious", label: "Ambitious" }, { value: "incel", label: "Incel" }, { value: "stalker", label: "Stalker" }, { value: "healer", label: "Healer" }, { value: "warrior", label: "Warrior" }, { value: "rogue", label: "Rogue" }, { value: "thief", label: "Thief" }, { value: "gamer", label: "Gamer" }, { value: "mage", label: "Mage" }, { value: "witch", label: "Witch" }, { value: "magical_girl", label: "Magical Girl" }, { value: "needy_clingy", label: "Needy Clingy" }, { value: "biker", label: "Biker" }, { value: "esl", label: "Esl" }, { value: "ninja_samurai", label: "Ninja Samurai" }, { value: "grumpy", label: "Grumpy" }, { value: "brat", label: "Brat" }, { value: "masochist", label: "Masochist" }, { value: "sadist", label: "Sadist" }, { value: "person_next_door", label: "Person Next Door" }, { value: "gentle_giant", label: "Gentle Giant" }, { value: "reluctant_hero", label: "Reluctant Hero" }, { value: "mastermind", label: "Mastermind" }, { value: "well_intentioned_extremist", label: "Well Intentioned Extremist" }, { value: "daredevil", label: "Daredevil" }, { value: "mean_catty", label: "Mean Catty" }, { value: "perverted", label: "Perverted" }, { value: "sensitive", label: "Sensitive" }, { value: "loyal", label: "Loyal" }, { value: "manipulator", label: "Manipulator" }, { value: "corrupt", label: "Corrupt" }, { value: "mentally_ill", label: "Mentally Ill" }, { value: "daddy_issues", label: "Daddy Issues" }, { value: "mommy_issues", label: "Mommy Issues" }, { value: "cosplayer", label: "Cosplayer" }, { value: "two_faced", label: "Two Faced" }, { value: "stoner", label: "Stoner" }, { value: "widowed", label: "Widowed" }, { value: "divorced", label: "Divorced" }, { value: "clown", label: "Clown" }, { value: "sassy", label: "Sassy" }, { value: "drag_crossdress", label: "Drag Crossdress" }, { value: "tomboy", label: "Tomboy" }, { value: "femboy", label: "Femboy" }, { value: "gyaru", label: "Gyaru" }, { value: "popular", label: "Popular" }, { value: "genki", label: "Genki" }, { value: "emotionally_unavailable", label: "Emotionally Unavailable" }, { value: "hedonistic", label: "Hedonistic" }, { value: "charismatic", label: "Charismatic" }, { value: "telepath", label: "Telepath" }, { value: "empath", label: "Empath" }, { value: "unreliable", label: "Unreliable" }, { value: "selfish", label: "Selfish" }, { value: "empathetic", label: "Empathetic" }, { value: "playful", label: "Playful" }, { value: "independent", label: "Independent" }, { value: "knight", label: "Knight" }, { value: "morally_grey", label: "Morally Grey" }, { value: "gifted", label: "Gifted" }, { value: "delinquent", label: "Delinquent" }, { value: "brooding", label: "Brooding" }, { value: "cold_aloof", label: "Cold Aloof" }, { value: "protective", label: "Protective" }, { value: "perfectionist", label: "Perfectionist" }, { value: "oujidere", label: "Oujidere" }, { value: "gambler", label: "Gambler" }, { value: "sunshine", label: "Sunshine" }, { value: "flirty", label: "Flirty" }, { value: "business_owner", label: "Business Owner" }, { value: "celebrity", label: "Celebrity" }, { value: "detective", label: "Detective" }, { value: "spy", label: "Spy" }, { value: "assistant", label: "Assistant" }, { value: "executive", label: "Executive" }, { value: "o_l", label: "O L" }, { value: "content_creator", label: "Content Creator" }, { value: "vtuber", label: "Vtuber" }, { value: "idol", label: "Idol" }, { value: "performer", label: "Performer" }, { value: "mafia", label: "Mafia" }, { value: "gangster", label: "Gangster" }, { value: "musician", label: "Musician" }, { value: "teacher_professor", label: "Teacher Professor" }, { value: "student", label: "Student" }, { value: "nurse", label: "Nurse" }, { value: "doctor", label: "Doctor" }, { value: "police_officer", label: "Police Officer" }, { value: "firefighter", label: "Firefighter" }, { value: "pilot", label: "Pilot" }, { value: "soldier", label: "Soldier" }, { value: "chef", label: "Chef" }, { value: "athlete", label: "Athlete" }, { value: "lawyer", label: "Lawyer" }, { value: "politician", label: "Politician" }, { value: "scientist", label: "Scientist" }, { value: "engineer", label: "Engineer" }, { value: "artist", label: "Artist" }, { value: "writer", label: "Writer" }, { value: "journalist", label: "Journalist" }, { value: "model", label: "Model" }, { value: "actor", label: "Actor" }, { value: "intern", label: "Intern" }, { value: "librarian", label: "Librarian" }, { value: "plumber", label: "Plumber" }, { value: "blue_collar", label: "Blue Collar" }, { value: "white_collar", label: "White Collar" }, { value: "pink_collar", label: "Pink Collar" }, { value: "cowboy_cowgirl", label: "Cowboy Cowgirl" }, { value: "maid_butler", label: "Maid Butler" }, { value: "bartender", label: "Bartender" }, { value: "waiter_waitress", label: "Waiter Waitress" }, { value: "stripper", label: "Stripper" }, { value: "porn_star", label: "Porn Star" }, { value: "hikikomori", label: "Hikikomori" }, { value: "unemployed", label: "Unemployed" }, { value: "homeless", label: "Homeless" }, { value: "bodyguard", label: "Bodyguard" }, { value: "viking", label: "Viking" }, { value: "adventurer", label: "Adventurer" }, { value: "hunter", label: "Hunter" }, { value: "pro_dom", label: "Pro Dom" }, { value: "retail", label: "Retail" }, { value: "cashier", label: "Cashier" }, { value: "part_timer", label: "Part Timer" }, { value: "pimp", label: "Pimp" }, { value: "priest", label: "Priest" }, { value: "surfer", label: "Surfer" }, { value: "servant", label: "Servant" }, { value: "special_agents", label: "Special Agents" }, { value: "florist", label: "Florist" }, { value: "assassin", label: "Assassin" }, { value: "mail_carrier", label: "Mail Carrier" }, { value: "masseuse", label: "Masseuse" }, { value: "therapist", label: "Therapist" }, { value: "barista", label: "Barista" }, { value: "housespouse", label: "Housespouse" }, { value: "coach", label: "Coach" }, { value: "fan", label: "Fan" }, { value: "lessor", label: "Lessor" }, { value: "sex_worker", label: "Sex Worker" }, { value: "frat_sorority", label: "Frat Sorority" }, { value: "farmer", label: "Farmer" }, { value: "mechanic", label: "Mechanic" }, { value: "owner", label: "Owner" }, { value: "pet", label: "Pet" }, { value: "sugar_baby", label: "Sugar Baby" }, { value: "racer", label: "Racer" }, { value: "tech", label: "Tech" }, { value: "indentured", label: "Indentured" }, { value: "astronaut", label: "Astronaut" }, { value: "martial_artist", label: "Martial Artist" }, { value: "hacker", label: "Hacker" }, { value: "tattooist", label: "Tattooist" }, { value: "healthcare", label: "Healthcare" }, { value: "caregiver", label: "Caregiver" }, { value: "law_enforcement", label: "Law Enforcement" }, { value: "prison_guard", label: "Prison Guard" }, { value: "intelligence", label: "Intelligence" }, { value: "food_hospitality", label: "Food Hospitality" }, { value: "butcher", label: "Butcher" }, { value: "freelance", label: "Freelance" }, { value: "mercenary", label: "Mercenary" }, { value: "bounty_hunter", label: "Bounty Hunter" }, { value: "professional_gambler", label: "Professional Gambler" }, { value: "retired", label: "Retired" }, { value: "occultist", label: "Occultist" }, { value: "zookeeper", label: "Zookeeper" }, { value: "janitor", label: "Janitor" }, { value: "milkman", label: "Milkman" }, { value: "blacksmith", label: "Blacksmith" }, { value: "handyman", label: "Handyman" }, { value: "trucker", label: "Trucker" }, { value: "non_human", label: "Non Human" }, { value: "monster", label: "Monster" }, { value: "monster_girl", label: "Monster Girl" }, { value: "monster_boy", label: "Monster Boy" }, { value: "slime", label: "Slime" }, { value: "demi_human", label: "Demi Human" }, { value: "dragon", label: "Dragon" }, { value: "furry", label: "Furry" }, { value: "giant", label: "Giant" }, { value: "robot", label: "Robot" }, { value: "vampire", label: "Vampire" }, { value: "alien", label: "Alien" }, { value: "elf", label: "Elf" }, { value: "deity", label: "Deity" }, { value: "zombie", label: "Zombie" }, { value: "orc", label: "Orc" }, { value: "centaur", label: "Centaur" }, { value: "goblin", label: "Goblin" }, { value: "werewolf", label: "Werewolf" }, { value: "werekin", label: "Werekin" }, { value: "beastkin", label: "Beastkin" }, { value: "kemono", label: "Kemono" }, { value: "eldritch", label: "Eldritch" }, { value: "fairy", label: "Fairy" }, { value: "mermaid", label: "Mermaid" }, { value: "fae", label: "Fae" }, { value: "demon", label: "Demon" }, { value: "cryptid", label: "Cryptid" }, { value: "ghost", label: "Ghost" }, { value: "kobold", label: "Kobold" }, { value: "dwarf", label: "Dwarf" }, { value: "undead", label: "Undead" }, { value: "angel", label: "Angel" }, { value: "human", label: "Human" }, { value: "insectoid", label: "Insectoid" }, { value: "tiefling", label: "Tiefling" }, { value: "demigod", label: "Demigod" }, { value: "mutant", label: "Mutant" }, { value: "enhanced", label: "Enhanced" }, { value: "shapechanger", label: "Shapechanger" }, { value: "cyborg", label: "Cyborg" }, { value: "naga", label: "Naga" }, { value: "plus_sized_bot", label: "Plus Sized Bot" }, { value: "fit", label: "Fit" }, { value: "ripped", label: "Ripped" }, { value: "thicc", label: "Thicc" }, { value: "stocky", label: "Stocky" }, { value: "lanky", label: "Lanky" }, { value: "shortstack", label: "Shortstack" }, { value: "game", label: "Game" }, { value: "rpg", label: "Rpg" }, { value: "interactive_rpg", label: "Interactive Rpg" }, { value: "cyoa", label: "Cyoa" }, { value: "anime", label: "Anime" }, { value: "books", label: "Books" }, { value: "movie", label: "Movie" }, { value: "tv_show", label: "Tv Show" }, { value: "comic", label: "Comic" }, { value: "theatre", label: "Theatre" }, { value: "oc", label: "Oc" }, { value: "scenario", label: "Scenario" }, { value: "magical", label: "Magical" }, { value: "gender_bend", label: "Gender Bend" }, { value: "sci_fi", label: "Sci Fi" }, { value: "lit_rpg", label: "Lit Rpg" }, { value: "mystery", label: "Mystery" }, { value: "conspiracy", label: "Conspiracy" }, { value: "heist", label: "Heist" }, { value: "amnesia", label: "Amnesia" }, { value: "time_travel", label: "Time Travel" }, { value: "portal", label: "Portal" }, { value: "escape", label: "Escape" }, { value: "rescue", label: "Rescue" }, { value: "space_opera", label: "Space Opera" }, { value: "chosen_one", label: "Chosen One" }, { value: "prophecy", label: "Prophecy" }, { value: "quest", label: "Quest" }, { value: "tournament", label: "Tournament" }, { value: "found_family", label: "Found Family" }, { value: "slow_burn", label: "Slow Burn" }, { value: "ensemble_cast", label: "Ensemble Cast" }, { value: "unreliable_narrator", label: "Unreliable Narrator" }, { value: "colleagues_to_lovers", label: "Colleagues To Lovers" }, { value: "curse", label: "Curse" }, { value: "mistaken_identity", label: "Mistaken Identity" }, { value: "chance_meeting", label: "Chance Meeting" }, { value: "kidnapping", label: "Kidnapping" }, { value: "hostage", label: "Hostage" }, { value: "lore_heavy", label: "Lore Heavy" }, { value: "passional_crime", label: "Passional Crime" }, { value: "sexual_awakening", label: "Sexual Awakening" }, { value: "open_world", label: "Open World" }, { value: "sandbox", label: "Sandbox" }, { value: "dare_bet", label: "Dare Bet" }, { value: "confession", label: "Confession" }, { value: "reincarnation", label: "Reincarnation" }, { value: "resurrection", label: "Resurrection" }, { value: "scripted", label: "Scripted" }, { value: "secret_identity", label: "Secret Identity" }, { value: "accidental_bond", label: "Accidental Bond" }, { value: "body_swap", label: "Body Swap" }, { value: "gambling_wagering", label: "Gambling Wagering" }, { value: "breeding", label: "Breeding" }, { value: "somnophilia", label: "Somnophilia" }, { value: "body_worship", label: "Body Worship" }, { value: "tail_fetish", label: "Tail Fetish" }, { value: "ass_worship", label: "Ass Worship" }, { value: "pet_play", label: "Pet Play" }, { value: "praise_kink", label: "Praise Kink" }, { value: "bondage", label: "Bondage" }, { value: "voyeurism", label: "Voyeurism" }, { value: "exhibitionism", label: "Exhibitionism" }, { value: "size_difference", label: "Size Difference" }, { value: "hyper", label: "Hyper" }, { value: "orgasm_denial", label: "Orgasm Denial" }, { value: "humiliation", label: "Humiliation" }, { value: "impact_play", label: "Impact Play" }, { value: "temperature_play", label: "Temperature Play" }, { value: "blood_play", label: "Blood Play" }, { value: "breath_play", label: "Breath Play" }, { value: "cnc", label: "Cnc" }, { value: "brat_taming", label: "Brat Taming" }, { value: "weapon_play", label: "Weapon Play" }, { value: "sensory_play", label: "Sensory Play" }, { value: "shockplay", label: "Shockplay" }, { value: "age_play", label: "Age Play" }, { value: "mind_control", label: "Mind Control" }, { value: "watersports", label: "Watersports" }, { value: "dollification", label: "Dollification" }, { value: "hair_kink", label: "Hair Kink" }, { value: "transformation", label: "Transformation" }, { value: "food_play", label: "Food Play" }, { value: "wax_play", label: "Wax Play" }, { value: "freeuse", label: "Freeuse" }, { value: "oral", label: "Oral" }, { value: "safe_sex", label: "Safe Sex" }, { value: "face_sitting", label: "Face Sitting" }, { value: "feet", label: "Feet" }, { value: "primal_play", label: "Primal Play" }, { value: "manhandling", label: "Manhandling" }, { value: "drunk_sex", label: "Drunk Sex" }, { value: "findom", label: "Findom" }, { value: "tendrils", label: "Tendrils" }, { value: "e_sex", label: "E Sex" }, { value: "omorashi", label: "Omorashi" }, { value: "chastity", label: "Chastity" }, { value: "non_human_genitalia", label: "Non Human Genitalia" }, { value: "olfactophilia", label: "Olfactophilia" }, { value: "lactation", label: "Lactation" }, { value: "sexual_roleplay", label: "Sexual Roleplay" }, { value: "ovipositor", label: "Ovipositor" }, { value: "plushophilia", label: "Plushophilia" }, { value: "small_anatomy", label: "Small Anatomy" }, { value: "large_anatomy", label: "Large Anatomy" }, { value: "masturbation", label: "Masturbation" }, { value: "breastplay", label: "Breastplay" }, { value: "sex_toys", label: "Sex Toys" }, { value: "risque", label: "Risque" }, { value: "inflation", label: "Inflation" }, { value: "expansion", label: "Expansion" }, { value: "breast_expansion", label: "Breast Expansion" }, { value: "butt_expansion", label: "Butt Expansion" }, { value: "penis_expansion", label: "Penis Expansion" }, { value: "heat_rut", label: "Heat Rut" }, { value: "glory_hole", label: "Glory Hole" }, { value: "dacryphilia", label: "Dacryphilia" }, { value: "ugly_bastard", label: "Ugly Bastard" }, { value: "thigh_fetish", label: "Thigh Fetish" }, { value: "voice_kink", label: "Voice Kink" }, { value: "mask_kink", label: "Mask Kink" }, { value: "lingerie_fetish", label: "Lingerie Fetish" }, { value: "fart_fetish", label: "Fart Fetish" }, { value: "musk", label: "Musk" }, { value: "corruption", label: "Corruption" }, { value: "hypnosis", label: "Hypnosis" }, { value: "edging", label: "Edging" }, { value: "puppy_play", label: "Puppy Play" }, { value: "pony_play", label: "Pony Play" }, { value: "kitten_play", label: "Kitten Play" }, { value: "marking_claiming", label: "Marking Claiming" }, { value: "scenting", label: "Scenting" }, { value: "group_sex", label: "Group Sex" }, { value: "double_penetration", label: "Double Penetration" }, { value: "spitroast", label: "Spitroast" }, { value: "fluid_play", label: "Fluid Play" }, { value: "semen_play", label: "Semen Play" }, { value: "anal_play", label: "Anal Play" }, { value: "crush_fetish", label: "Crush Fetish" }, { value: "dirty_talk", label: "Dirty Talk" }, { value: "feederism", label: "Feederism" }, { value: "macro_micro", label: "Macro Micro" }, { value: "pegging", label: "Pegging" }, { value: "role_reversal", label: "Role Reversal" }, { value: "dead_dove", label: "Dead Dove" }, { value: "noncon_dubcon", label: "Noncon Dubcon" }, { value: "abuse", label: "Abuse" }, { value: "violence", label: "Violence" }, { value: "gore", label: "Gore" }, { value: "drugs_addiction", label: "Drugs Addiction" }, { value: "incest_stepcest", label: "Incest Stepcest" }, { value: "blackmail", label: "Blackmail" }, { value: "slur_usage", label: "Slur Usage" }, { value: "self_harm_suicide", label: "Self Harm Suicide" }, { value: "vore", label: "Vore" }, { value: "cannibalism", label: "Cannibalism" }, { value: "feral", label: "Feral" }, { value: "trauma", label: "Trauma" }, { value: "terminal_illness", label: "Terminal Illness" }, { value: "user_harm", label: "User Harm" }, { value: "death", label: "Death" }, { value: "body_horror", label: "Body Horror" }, { value: "eating_disorder", label: "Eating Disorder" }, { value: "amputation", label: "Amputation" }, { value: "miscarriage", label: "Miscarriage" }, { value: "discrimination", label: "Discrimination" }, { value: "homophobia", label: "Homophobia" }, { value: "transphobia", label: "Transphobia" }, { value: "fatphobia", label: "Fatphobia" }, { value: "ableism", label: "Ableism" }, { value: "sexism", label: "Sexism" }, { value: "religious_discrimination", label: "Religious Discrimination" }, { value: "raceplay", label: "Raceplay" }, { value: "sentient_fictional_creature", label: "Sentient Fictional Creature" }, { value: "medical_trauma", label: "Medical Trauma" }, { value: "scat", label: "Scat" }, { value: "utility", label: "Utility" }, { value: "unknown", label: "Unknown" }];
var sourceTagOptions = (source) => source === "janitor" ? janitor : source === "saucepan" ? saucepan : source === "chub" ? suggestedTagGroups.flatMap(([, tags]) => tags.map((label) => ({ value: label, label }))) : [];

// extension/src/greeting-pager.ts
function createGreetingPager(parent, greetings, render, scroll, revealTarget, keyboardRoot, initialIndex = 0) {
  const el = (tag, text = "", into = parent) => {
    const node = document.createElement(tag);
    node.textContent = text;
    into.append(node);
    return node;
  };
  if (!greetings.length) {
    el("p", "No greeting text was included in this preview.").className = "muted";
    return;
  }
  let current = 0;
  const controls = el("div");
  controls.className = "greeting-controls";
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "Greeting navigation");
  const previous = el("button", "←", controls);
  previous.type = "button";
  previous.setAttribute("aria-label", "Previous greeting");
  previous.title = "Previous greeting";
  const label = el("label", "Greeting ", controls);
  label.className = "greeting-jump";
  const input = el("input", "", label);
  input.type = "number";
  input.min = "1";
  input.max = String(greetings.length);
  input.step = "1";
  input.inputMode = "numeric";
  input.setAttribute("aria-label", "Greeting number");
  input.title = "Enter a greeting number and press Enter";
  input.readOnly = greetings.length === 1;
  el("span", " / " + greetings.length, label);
  const next = el("button", "→", controls);
  next.type = "button";
  next.setAttribute("aria-label", "Next greeting");
  next.title = "Next greeting";
  const announcement = el("span", "", controls);
  announcement.className = "greeting-announcement";
  announcement.setAttribute("role", "status");
  announcement.setAttribute("aria-live", "polite");
  announcement.setAttribute("aria-atomic", "true");
  const frame = el("div");
  frame.className = "info-greeting greeting-slide";
  frame.tabIndex = 0;
  frame.setAttribute("role", "group");
  frame.setAttribute("aria-roledescription", "slide");
  const title = el("h3", "", frame);
  title.className = "greeting-title";
  const field = el("div", "", frame);
  field.className = "page-content";
  const selectedText = () => !!document.getSelection()?.toString();
  function show(index, reveal = false) {
    const readingOffset = scroll.scrollTop;
    current = Math.max(0, Math.min(greetings.length - 1, index));
    const greeting = greetings[current];
    const name = typeof greeting.title === "string" && greeting.title.trim() ? greeting.title.slice(0, 200) : current === 0 ? "First greeting" : `Alternate greeting ${current}`;
    input.value = String(current + 1);
    previous.disabled = next.disabled = greetings.length === 1;
    title.textContent = name + (greeting.locked ? " · Locked" : "");
    frame.setAttribute("aria-label", `Greeting ${current + 1} of ${greetings.length}: ${title.textContent}`);
    field.replaceChildren();
    if (greeting.locked)
      el("p", "This entry is locked on the source site. Its text was not retrieved.", field).className = "muted";
    else if (typeof greeting.html === "string" && greeting.html.trim())
      render(field, greeting.html);
    else
      el("p", "This entry has no text in the source response.", field).className = "muted";
    announcement.textContent = `Greeting ${current + 1} of ${greetings.length}: ${title.textContent}`;
    if (reveal) {
      scroll.scrollTop = Math.max(0, scroll.scrollTop + (revealTarget || controls).getBoundingClientRect().top - scroll.getBoundingClientRect().top - 8);
    } else {
      scroll.scrollTop = readingOffset;
    }
  }
  function go(index, reveal = true) {
    const bounded = Math.max(0, Math.min(greetings.length - 1, index));
    if (bounded !== current)
      show(bounded, reveal);
    else
      input.value = String(current + 1);
  }
  const adjacent = (step) => (current + step + greetings.length) % greetings.length;
  previous.onclick = () => go(adjacent(-1));
  next.onclick = () => go(adjacent(1));
  const jump = () => {
    const value = input.value.trim(), number = Number(value);
    if (value && Number.isSafeInteger(number))
      go(number - 1);
    else
      input.value = String(current + 1);
  };
  input.onchange = jump;
  input.onblur = jump;
  input.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      jump();
      input.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      input.value = String(current + 1);
      input.blur();
    }
  };
  (keyboardRoot || frame).onkeydown = (event) => {
    if (parent.closest("[hidden]") || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const target = event.target;
    if (!target || target.closest('input, textarea, select, .cp-swipe-gallery, [role="textbox"], [contenteditable]:not([contenteditable="false"])') || selectedText())
      return;
    let index;
    if (event.key === "ArrowLeft")
      index = adjacent(-1);
    else if (event.key === "ArrowRight")
      index = adjacent(1);
    else if (target === frame && event.key === "Home")
      index = 0;
    else if (target === frame && event.key === "End")
      index = greetings.length - 1;
    else
      return;
    event.preventDefault();
    event.stopPropagation();
    go(index, false);
    if (!target.isConnected) {
      frame.focus({ preventScroll: true });
    }
  };
  onHorizontalSwipe(frame, (step) => go(adjacent(step), false));
  show(initialIndex);
}

// extension/src/card-favorite.ts
function createCardFavorite(parent, notice, source, actions, onState) {
  const button = parent.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "info-favorite";
  const icon = parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = parent.ownerDocument.createElementNS(icon.namespaceURI, "path");
  path.setAttribute("d", "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z");
  icon.append(path);
  button.append(icon);
  parent.append(button);
  let disposed = false, busy = false, state = { available: false, liked: null, count: null };
  const unavailable = source + " likes aren’t available in Character Browser yet.";
  const announce = (message, error = false) => {
    notice.hidden = !message;
    notice.textContent = message;
    notice.classList.toggle("error", error);
  };
  function render() {
    button.disabled = busy;
    button.setAttribute("aria-busy", String(busy));
    button.dataset.liked = state.liked === null ? "unknown" : String(state.liked);
    if (typeof state.liked === "boolean")
      button.setAttribute("aria-pressed", String(state.liked));
    else
      button.removeAttribute("aria-pressed");
    const label = busy ? "Checking like status on " + source : !actions ? unavailable : state.liked === null ? "Check like status on " + source : (state.liked ? "Unlike" : "Like") + " this card on " + source;
    button.setAttribute("aria-label", label);
    button.title = label + (state.count !== null ? " · " + state.count.toLocaleString() + " favorites" : "");
  }
  function accept(next) {
    if (!next || typeof next.available !== "boolean" || next.liked !== null && typeof next.liked !== "boolean" || next.available && typeof next.liked !== "boolean")
      throw Error("The site did not confirm your like status.");
    state = next;
    onState?.(state);
  }
  async function run(write, announceResult) {
    if (disposed || busy)
      return;
    if (!actions) {
      announce(unavailable);
      return;
    }
    busy = true;
    announce("");
    render();
    try {
      const next = write ? await actions.set(!state.liked) : await actions.read();
      if (disposed)
        return;
      accept(next);
      if (announceResult)
        announce(state.message || (write ? (state.liked ? "Liked on " : "Like removed on ") + source + "." : "Like status checked on " + source + "."));
    } catch (error) {
      if (disposed)
        return;
      state = { available: false, liked: null, count: null };
      announce(error.message || "Could not check the like status.", true);
    } finally {
      busy = false;
      if (!disposed)
        render();
    }
  }
  button.onclick = () => void run(state.available && typeof state.liked === "boolean", true);
  render();
  if (actions)
    run(false, false);
  return { button, dispose() {
    disposed = true;
    button.onclick = null;
  } };
}

// node_modules/dompurify/dist/purify.es.mjs
/*! @license DOMPurify 3.5.1 | (c) Cure53 and other contributors | Released under the Apache license 2.0 and Mozilla Public License 2.0 | github.com/cure53/DOMPurify/blob/3.5.1/LICENSE */
function _OverloadYield(e, d) {
  this.v = e, this.k = d;
}
function _arrayLikeToArray(r, a) {
  (a == null || a > r.length) && (a = r.length);
  for (var e = 0, n = Array(a);e < a; e++)
    n[e] = r[e];
  return n;
}
function _iterableToArrayLimit(r, t) {
  var e = r == null ? null : typeof Symbol != "undefined" && r[Symbol.iterator] || r["@@iterator"];
  if (Array.isArray(r) && (e == null || e === (typeof Symbol != "undefined" && [][Symbol.iterator]) || e === []["@@iterator"]))
    return r;
  if (e != null) {
    var l, n, i, a, u = [], o = true, f = false;
    try {
      if (i = (e = e.call(r)).next, t === 0) {
        if (Object(e) !== e)
          return;
        o = false;
      } else
        for (;!(o = (l = i.call(e)).done) && (u.push(l.value), u.length !== t); o = true)
          ;
    } catch (r) {
      f = true, n = r;
    } finally {
      try {
        if (!o && e.return != null && (a = e.return(), Object(a) !== a))
          return;
      } finally {
        if (f)
          throw n;
      }
    }
    return u;
  }
}
function _nonIterableRest() {
  throw new TypeError(`Invalid attempt to destructure non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`);
}
/*! regenerator-runtime -- Copyright (c) 2014-present, Facebook, Inc. -- license (MIT): https://github.com/babel/babel/blob/main/packages/babel-helpers/LICENSE */
function _slicedToArray(r, e) {
  return _iterableToArrayLimit(r, e) || _unsupportedIterableToArray(r, e) || _nonIterableRest();
}
function _unsupportedIterableToArray(r, a) {
  if (r) {
    if (typeof r == "string")
      return _arrayLikeToArray(r, a);
    var t = {}.toString.call(r).slice(8, -1);
    return t === "Object" && r.constructor && (t = r.constructor.name), t === "Map" || t === "Set" ? Array.from(r) : t === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t) ? _arrayLikeToArray(r, a) : undefined;
  }
}
function AsyncGenerator(e) {
  var t, n;
  function resume(t, n) {
    try {
      var r = e[t](n), o = r.value, u = o instanceof _OverloadYield;
      Promise.resolve(u ? o.v : o).then(function(n) {
        if (u) {
          var i = t === "return" && o.k ? t : "next";
          if (!o.k || n.done)
            return resume(i, n);
          n = e[i](n).value;
        }
        settle(!!r.done, n);
      }, function(e) {
        resume("throw", e);
      });
    } catch (e) {
      settle(2, e);
    }
  }
  function settle(e, r) {
    e === 2 ? t.reject(r) : t.resolve({
      value: r,
      done: e
    }), (t = t.next) ? resume(t.key, t.arg) : n = null;
  }
  this._invoke = function(e, r) {
    return new Promise(function(o, u) {
      var i = {
        key: e,
        arg: r,
        resolve: o,
        reject: u,
        next: null
      };
      n ? n = n.next = i : (t = n = i, resume(e, r));
    });
  }, typeof e.return != "function" && (this.return = undefined);
}
AsyncGenerator.prototype[typeof Symbol == "function" && Symbol.asyncIterator || "@@asyncIterator"] = function() {
  return this;
}, AsyncGenerator.prototype.next = function(e) {
  return this._invoke("next", e);
}, AsyncGenerator.prototype.throw = function(e) {
  return this._invoke("throw", e);
}, AsyncGenerator.prototype.return = function(e) {
  return this._invoke("return", e);
};
var entries = Object.entries;
var objectKeys = Object.keys;
var setPrototypeOf = Object.setPrototypeOf;
var isFrozen = Object.isFrozen;
var getPrototypeOf = Object.getPrototypeOf;
var getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
var freeze = Object.freeze;
var seal = Object.seal;
var create = Object.create;
var _ref = typeof Reflect !== "undefined" && Reflect;
var apply = _ref.apply;
var construct = _ref.construct;
if (!freeze)
  freeze = function freeze(x) {
    return x;
  };
if (!seal)
  seal = function seal(x) {
    return x;
  };
if (!apply)
  apply = function apply(func, thisArg) {
    for (var _len = arguments.length, args = new Array(_len > 2 ? _len - 2 : 0), _key = 2;_key < _len; _key++)
      args[_key - 2] = arguments[_key];
    return func.apply(thisArg, args);
  };
if (!construct)
  construct = function construct(Func) {
    for (var _len2 = arguments.length, args = new Array(_len2 > 1 ? _len2 - 1 : 0), _key2 = 1;_key2 < _len2; _key2++)
      args[_key2 - 1] = arguments[_key2];
    return new Func(...args);
  };
var arrayForEach = unapply(Array.prototype.forEach);
var arrayLastIndexOf = unapply(Array.prototype.lastIndexOf);
var arrayPop = unapply(Array.prototype.pop);
var arrayPush = unapply(Array.prototype.push);
var arraySlice = unapply(Array.prototype.slice);
var arraySplice = unapply(Array.prototype.splice);
var arrayIsArray = Array.isArray;
var setCreate = unconstruct(Set);
var setAdd = unapply(Set.prototype.add);
var setHas = unapply(Set.prototype.has);
var setDelete = unapply(Set.prototype.delete);
var mapCreate = unconstruct(Map);
var mapGet = unapply(Map.prototype.get);
var mapSet = unapply(Map.prototype.set);
var stringToLowerCase = unapply(String.prototype.toLowerCase);
var stringToString = unapply(String.prototype.toString);
var stringMatch = unapply(String.prototype.match);
var stringReplace = unapply(String.prototype.replace);
var stringIndexOf = unapply(String.prototype.indexOf);
var stringTrim = unapply(String.prototype.trim);
var numberToString = unapply(Number.prototype.toString);
var booleanToString = unapply(Boolean.prototype.toString);
var bigintToString = typeof BigInt === "undefined" ? null : unapply(BigInt.prototype.toString);
var symbolToString = typeof Symbol === "undefined" ? null : unapply(Symbol.prototype.toString);
var objectHasOwnProperty = unapply(Object.prototype.hasOwnProperty);
var objectToString = unapply(Object.prototype.toString);
var regExpTestRaw = RegExp.prototype.test;
var regExpTest = function regExpTest(regExp, value) {
  if (regExp instanceof RegExp)
    regExp.lastIndex = 0;
  return apply(regExpTestRaw, regExp, [value]);
};
var typeErrorCreate = unconstruct(TypeError);
function unapply(func) {
  return function(thisArg) {
    for (var _len3 = arguments.length, args = new Array(_len3 > 1 ? _len3 - 1 : 0), _key3 = 1;_key3 < _len3; _key3++)
      args[_key3 - 1] = arguments[_key3];
    return apply(func, thisArg, args);
  };
}
function unconstruct(Func) {
  return function() {
    for (var _len4 = arguments.length, args = new Array(_len4), _key4 = 0;_key4 < _len4; _key4++)
      args[_key4] = arguments[_key4];
    return construct(Func, args);
  };
}
function addToSet(set, array) {
  let transformCaseFunc = arguments.length > 2 && arguments[2] !== undefined ? arguments[2] : stringToLowerCase;
  if (setPrototypeOf)
    setPrototypeOf(set, null);
  if (!arrayIsArray(array))
    return set;
  let l = array.length;
  while (l--) {
    let element = array[l];
    if (typeof element === "string") {
      const lcElement = transformCaseFunc(element);
      if (lcElement !== element) {
        if (!isFrozen(array))
          array[l] = lcElement;
        element = lcElement;
      }
    }
    set[element] = true;
  }
  return set;
}
function cleanArray(array) {
  for (let index = 0;index < array.length; index++)
    if (!objectHasOwnProperty(array, index))
      array[index] = null;
  return array;
}
function clone(object) {
  const newObject = create(null);
  for (const _ref2 of entries(object)) {
    var _ref3 = _slicedToArray(_ref2, 2);
    const property = _ref3[0];
    const value = _ref3[1];
    if (objectHasOwnProperty(object, property)) {
      if (arrayIsArray(value))
        newObject[property] = cleanArray(value);
      else if (value && typeof value === "object" && value.constructor === Object)
        newObject[property] = clone(value);
      else
        newObject[property] = value;
    }
  }
  return newObject;
}
function cloneSet(set) {
  const newSet = create(null);
  const keys = objectKeys(set);
  let l = keys.length;
  while (l--)
    newSet[keys[l]] = set[keys[l]];
  return newSet;
}
function stringifyValue(value) {
  switch (typeof value) {
    case "string":
      return value;
    case "number":
      return numberToString(value);
    case "boolean":
      return booleanToString(value);
    case "bigint":
      return bigintToString ? bigintToString(value) : "0";
    case "symbol":
      return symbolToString ? symbolToString(value) : "Symbol()";
    case "undefined":
      return objectToString(value);
    case "function":
    case "object": {
      if (value === null)
        return objectToString(value);
      const valueAsRecord = value;
      const valueToString = lookupGetter(valueAsRecord, "toString");
      if (typeof valueToString === "function") {
        const stringified = valueToString(valueAsRecord);
        return typeof stringified === "string" ? stringified : objectToString(stringified);
      }
      return objectToString(value);
    }
    default:
      return objectToString(value);
  }
}
function lookupGetter(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc) {
      if (desc.get)
        return unapply(desc.get);
      if (typeof desc.value === "function")
        return unapply(desc.value);
    }
    object = getPrototypeOf(object);
  }
  function fallbackValue() {
    return null;
  }
  return fallbackValue;
}
function lookupAccessor(object, prop) {
  while (object !== null) {
    const desc = getOwnPropertyDescriptor(object, prop);
    if (desc)
      return desc.get ? unapply(desc.get) : null;
    object = getPrototypeOf(object);
  }
  return null;
}
function isRegex(value) {
  if (!value)
    return false;
  try {
    regExpTest(value, "");
    return true;
  } catch (_unused) {
    return false;
  }
}
var html$1 = freeze([
  "a",
  "abbr",
  "acronym",
  "address",
  "area",
  "article",
  "aside",
  "audio",
  "b",
  "bdi",
  "bdo",
  "big",
  "blink",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "center",
  "cite",
  "code",
  "col",
  "colgroup",
  "content",
  "data",
  "datalist",
  "dd",
  "decorator",
  "del",
  "details",
  "dfn",
  "dialog",
  "dir",
  "div",
  "dl",
  "dt",
  "element",
  "em",
  "fieldset",
  "figcaption",
  "figure",
  "font",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hgroup",
  "hr",
  "html",
  "i",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "main",
  "map",
  "mark",
  "marquee",
  "menu",
  "menuitem",
  "meter",
  "nav",
  "nobr",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "picture",
  "pre",
  "progress",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "search",
  "section",
  "select",
  "shadow",
  "slot",
  "small",
  "source",
  "spacer",
  "span",
  "strike",
  "strong",
  "style",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "tr",
  "track",
  "tt",
  "u",
  "ul",
  "var",
  "video",
  "wbr"
]);
var svg$1 = freeze([
  "svg",
  "a",
  "altglyph",
  "altglyphdef",
  "altglyphitem",
  "animatecolor",
  "animatemotion",
  "animatetransform",
  "circle",
  "clippath",
  "defs",
  "desc",
  "ellipse",
  "filter",
  "font",
  "g",
  "glyph",
  "glyphref",
  "hkern",
  "image",
  "line",
  "lineargradient",
  "marker",
  "mask",
  "metadata",
  "mpath",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialgradient",
  "rect",
  "stop",
  "style",
  "switch",
  "symbol",
  "text",
  "textpath",
  "title",
  "tref",
  "tspan",
  "view",
  "vkern"
]);
var svgFilters = freeze([
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence"
]);
var svgDisallowed = freeze([
  "animate",
  "color-profile",
  "cursor",
  "discard",
  "font-face",
  "font-face-format",
  "font-face-name",
  "font-face-src",
  "font-face-uri",
  "foreignobject",
  "hatch",
  "hatchpath",
  "mesh",
  "meshgradient",
  "meshpatch",
  "meshrow",
  "missing-glyph",
  "script",
  "set",
  "solidcolor",
  "unknown",
  "use"
]);
var mathMl$1 = freeze([
  "math",
  "menclose",
  "merror",
  "mfenced",
  "mfrac",
  "mglyph",
  "mi",
  "mlabeledtr",
  "mmultiscripts",
  "mn",
  "mo",
  "mover",
  "mpadded",
  "mphantom",
  "mroot",
  "mrow",
  "ms",
  "mspace",
  "msqrt",
  "mstyle",
  "msub",
  "msup",
  "msubsup",
  "mtable",
  "mtd",
  "mtext",
  "mtr",
  "munder",
  "munderover",
  "mprescripts"
]);
var mathMlDisallowed = freeze([
  "maction",
  "maligngroup",
  "malignmark",
  "mlongdiv",
  "mscarries",
  "mscarry",
  "msgroup",
  "mstack",
  "msline",
  "msrow",
  "semantics",
  "annotation",
  "annotation-xml",
  "mprescripts",
  "none"
]);
var text2 = freeze(["#text"]);
var html = freeze([
  "accept",
  "action",
  "align",
  "alt",
  "autocapitalize",
  "autocomplete",
  "autopictureinpicture",
  "autoplay",
  "background",
  "bgcolor",
  "border",
  "capture",
  "cellpadding",
  "cellspacing",
  "checked",
  "cite",
  "class",
  "clear",
  "color",
  "cols",
  "colspan",
  "command",
  "commandfor",
  "controls",
  "controlslist",
  "coords",
  "crossorigin",
  "datetime",
  "decoding",
  "default",
  "dir",
  "disabled",
  "disablepictureinpicture",
  "disableremoteplayback",
  "download",
  "draggable",
  "enctype",
  "enterkeyhint",
  "exportparts",
  "face",
  "for",
  "headers",
  "height",
  "hidden",
  "high",
  "href",
  "hreflang",
  "id",
  "inert",
  "inputmode",
  "integrity",
  "ismap",
  "kind",
  "label",
  "lang",
  "list",
  "loading",
  "loop",
  "low",
  "max",
  "maxlength",
  "media",
  "method",
  "min",
  "minlength",
  "multiple",
  "muted",
  "name",
  "nonce",
  "noshade",
  "novalidate",
  "nowrap",
  "open",
  "optimum",
  "part",
  "pattern",
  "placeholder",
  "playsinline",
  "popover",
  "popovertarget",
  "popovertargetaction",
  "poster",
  "preload",
  "pubdate",
  "radiogroup",
  "readonly",
  "rel",
  "required",
  "rev",
  "reversed",
  "role",
  "rows",
  "rowspan",
  "spellcheck",
  "scope",
  "selected",
  "shape",
  "size",
  "sizes",
  "slot",
  "span",
  "srclang",
  "start",
  "src",
  "srcset",
  "step",
  "style",
  "summary",
  "tabindex",
  "title",
  "translate",
  "type",
  "usemap",
  "valign",
  "value",
  "width",
  "wrap",
  "xmlns"
]);
var svg = freeze([
  "accent-height",
  "accumulate",
  "additive",
  "alignment-baseline",
  "amplitude",
  "ascent",
  "attributename",
  "attributetype",
  "azimuth",
  "basefrequency",
  "baseline-shift",
  "begin",
  "bias",
  "by",
  "class",
  "clip",
  "clippathunits",
  "clip-path",
  "clip-rule",
  "color",
  "color-interpolation",
  "color-interpolation-filters",
  "color-profile",
  "color-rendering",
  "cx",
  "cy",
  "d",
  "dx",
  "dy",
  "diffuseconstant",
  "direction",
  "display",
  "divisor",
  "dominant-baseline",
  "dur",
  "edgemode",
  "elevation",
  "end",
  "exponent",
  "fill",
  "fill-opacity",
  "fill-rule",
  "filter",
  "filterunits",
  "flood-color",
  "flood-opacity",
  "font-family",
  "font-size",
  "font-size-adjust",
  "font-stretch",
  "font-style",
  "font-variant",
  "font-weight",
  "fx",
  "fy",
  "g1",
  "g2",
  "glyph-name",
  "glyphref",
  "gradientunits",
  "gradienttransform",
  "height",
  "href",
  "id",
  "image-rendering",
  "in",
  "in2",
  "intercept",
  "k",
  "k1",
  "k2",
  "k3",
  "k4",
  "kerning",
  "keypoints",
  "keysplines",
  "keytimes",
  "lang",
  "lengthadjust",
  "letter-spacing",
  "kernelmatrix",
  "kernelunitlength",
  "lighting-color",
  "local",
  "marker-end",
  "marker-mid",
  "marker-start",
  "markerheight",
  "markerunits",
  "markerwidth",
  "maskcontentunits",
  "maskunits",
  "max",
  "mask",
  "mask-type",
  "media",
  "method",
  "mode",
  "min",
  "name",
  "numoctaves",
  "offset",
  "operator",
  "opacity",
  "order",
  "orient",
  "orientation",
  "origin",
  "overflow",
  "paint-order",
  "path",
  "pathlength",
  "patterncontentunits",
  "patterntransform",
  "patternunits",
  "pointer-events",
  "points",
  "preservealpha",
  "preserveaspectratio",
  "primitiveunits",
  "r",
  "rx",
  "ry",
  "radius",
  "refx",
  "refy",
  "repeatcount",
  "repeatdur",
  "restart",
  "result",
  "rotate",
  "scale",
  "seed",
  "shape-rendering",
  "slope",
  "specularconstant",
  "specularexponent",
  "spreadmethod",
  "startoffset",
  "stddeviation",
  "stitchtiles",
  "stop-color",
  "stop-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-opacity",
  "stroke",
  "stroke-width",
  "style",
  "surfacescale",
  "systemlanguage",
  "tabindex",
  "tablevalues",
  "targetx",
  "targety",
  "transform",
  "transform-origin",
  "text-anchor",
  "text-decoration",
  "text-orientation",
  "text-rendering",
  "textlength",
  "type",
  "u1",
  "u2",
  "unicode",
  "values",
  "vector-effect",
  "viewbox",
  "visibility",
  "version",
  "vert-adv-y",
  "vert-origin-x",
  "vert-origin-y",
  "width",
  "word-spacing",
  "wrap",
  "writing-mode",
  "xchannelselector",
  "ychannelselector",
  "x",
  "x1",
  "x2",
  "xmlns",
  "y",
  "y1",
  "y2",
  "z",
  "zoomandpan"
]);
var mathMl = freeze([
  "accent",
  "accentunder",
  "align",
  "bevelled",
  "close",
  "columnalign",
  "columnlines",
  "columnspacing",
  "columnspan",
  "denomalign",
  "depth",
  "dir",
  "display",
  "displaystyle",
  "encoding",
  "fence",
  "frame",
  "height",
  "href",
  "id",
  "largeop",
  "length",
  "linethickness",
  "lquote",
  "lspace",
  "mathbackground",
  "mathcolor",
  "mathsize",
  "mathvariant",
  "maxsize",
  "minsize",
  "movablelimits",
  "notation",
  "numalign",
  "open",
  "rowalign",
  "rowlines",
  "rowspacing",
  "rowspan",
  "rspace",
  "rquote",
  "scriptlevel",
  "scriptminsize",
  "scriptsizemultiplier",
  "selection",
  "separator",
  "separators",
  "stretchy",
  "subscriptshift",
  "supscriptshift",
  "symmetric",
  "voffset",
  "width",
  "xmlns"
]);
var xml = freeze([
  "xlink:href",
  "xml:id",
  "xlink:title",
  "xml:space",
  "xmlns:xlink"
]);
var MUSTACHE_EXPR = seal(/{{[\w\W]*|^[\w\W]*}}/g);
var ERB_EXPR = seal(/<%[\w\W]*|^[\w\W]*%>/g);
var TMPLIT_EXPR = seal(/\${[\w\W]*/g);
var TMPL_MARKER = seal(/{{|}}|\${|<%|%>/);
var NON_WHITESPACE = seal(/[^\t\n\f\r ]/);
var NUL = seal(/\u0000/g);
var DATA_ATTR = seal(/^data-[\-\w.\u00B7-\uFFFF]+$/);
var ARIA_ATTR = seal(/^aria-[\-\w]+$/);
var IS_ALLOWED_URI = seal(/^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i);
var IS_SCRIPT_OR_DATA = seal(/^(?:\w+script|data):/i);
var ATTR_WHITESPACE = seal(/[\u0000-\u0020\u00A0\u1680\u180E\u2000-\u2029\u205F\u3000]/g);
var DOCTYPE_NAME = seal(/^html$/i);
var CUSTOM_ELEMENT = seal(/^[a-z][.\w]*(-[.\w]+)+$/i);
var ELEMENT_MARKUP_PROBE = seal(/<[/\w!]/g);
var COMMENT_MARKUP_PROBE = seal(/<[/\w]/g);
var COMMENT_UNSAFE = seal(/<[/\w]|^-?>|--!?>|<!-$/g);
var FALLBACK_TAG_CLOSE = seal(/<\/no(script|embed|frames)/i);
var SELF_CLOSING_TAG = seal(/\/>/i);
var ATTR_VALUE_BREAKOUT = seal(/((--!?|])>)|<\/(style|script|title|xmp|textarea|noscript|iframe|noembed|noframes)/i);
var LEADING_WHITESPACE = seal(/^[\r\n\t ]+/);
var NODE_TYPE = {
  element: 1,
  text: 3,
  processingInstruction: 7,
  comment: 8,
  document: 9,
  documentFragment: 11
};
var LITERAL_TEXT_ELEMENTS = freeze(addToSet({}, [
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "noscript"
]));
var ESCAPABLE_TEXT_ELEMENTS = freeze(addToSet({}, ["textarea", "title"]));
var VOID_ELEMENTS = freeze(addToSet({}, [
  "area",
  "base",
  "basefont",
  "bgsound",
  "br",
  "col",
  "embed",
  "frame",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]));
var getGlobal = function getGlobal() {
  return typeof window === "undefined" ? null : window;
};
var _createTrustedTypesPolicy = function _createTrustedTypesPolicy(trustedTypes, purifyHostElement) {
  if (typeof trustedTypes !== "object" || typeof trustedTypes.createPolicy !== "function")
    return null;
  let suffix = null;
  const ATTR_NAME = "data-tt-policy-suffix";
  if (purifyHostElement && purifyHostElement.hasAttribute(ATTR_NAME))
    suffix = purifyHostElement.getAttribute(ATTR_NAME);
  const policyName = "dompurify" + (suffix ? "#" + suffix : "");
  try {
    return trustedTypes.createPolicy(policyName, {
      createHTML(html) {
        return html;
      },
      createScriptURL(scriptUrl) {
        return scriptUrl;
      }
    });
  } catch (_) {
    console.warn("TrustedTypes policy " + policyName + " could not be created.");
    return null;
  }
};
var _createHooksMap = function _createHooksMap() {
  return {
    afterSanitizeAttributes: [],
    afterSanitizeElements: [],
    afterSanitizeShadowDOM: [],
    beforeSanitizeAttributes: [],
    beforeSanitizeElements: [],
    beforeSanitizeShadowDOM: [],
    uponSanitizeAttribute: [],
    uponSanitizeElement: [],
    uponSanitizeShadowNode: []
  };
};
var _resolveSetOption = function _resolveSetOption(cfg, key, fallback, options) {
  return objectHasOwnProperty(cfg, key) && arrayIsArray(cfg[key]) ? addToSet(options.base ? cloneSet(options.base) : {}, cfg[key], options.transform) : fallback;
};
var _resolveObjectOption = function _resolveObjectOption(cfg, key, fallback) {
  const value = objectHasOwnProperty(cfg, key) ? cfg[key] : undefined;
  return value && typeof value === "object" ? clone(value) : fallback;
};
function createDOMPurify() {
  let window2 = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : getGlobal();
  const DOMPurify = (root) => createDOMPurify(root);
  DOMPurify.version = "3.5.1";
  DOMPurify.removed = [];
  if (!window2 || !window2.document || window2.document.nodeType !== NODE_TYPE.document || !window2.Element) {
    DOMPurify.isSupported = false;
    return DOMPurify;
  }
  let document2 = window2.document;
  const originalDocument = document2;
  const currentScript = originalDocument.currentScript;
  const { HTMLTemplateElement, Node, Element, NodeFilter, DOMParser, MutationObserver, trustedTypes } = window2;
  const ElementPrototype = Element.prototype;
  const remove = lookupGetter(ElementPrototype, "remove");
  const removeChild = lookupGetter(ElementPrototype, "removeChild");
  const removeAttributeNode = lookupGetter(ElementPrototype, "removeAttributeNode");
  const getNextSibling = lookupGetter(ElementPrototype, "nextSibling");
  const getChildNodes = lookupGetter(ElementPrototype, "childNodes");
  const getParentNode = lookupGetter(ElementPrototype, "parentNode");
  const getShadowRoot = lookupGetter(ElementPrototype, "shadowRoot");
  const getAttributes = lookupGetter(ElementPrototype, "attributes");
  const getNodeType = Node && Node.prototype ? lookupGetter(Node.prototype, "nodeType") : null;
  const getNodeName = Node && Node.prototype ? lookupGetter(Node.prototype, "nodeName") : null;
  const getOwnerDocument = Node && Node.prototype ? lookupGetter(Node.prototype, "ownerDocument") : null;
  const _readNodeType = function _readNodeType(node) {
    return getNodeType ? getNodeType(node) : node.nodeType;
  };
  const _readNodeName = function _readNodeName(node) {
    return getNodeName ? getNodeName(node) : node.nodeName;
  };
  const getNamespaceURI = lookupAccessor(ElementPrototype, "namespaceURI");
  const _readNamespaceURI = function _readNamespaceURI(element) {
    return getNamespaceURI ? getNamespaceURI(element) : element.namespaceURI;
  };
  const _readAttributes = function _readAttributes(node) {
    return _readNodeType(node) === NODE_TYPE.element ? getAttributes(node) : null;
  };
  if (typeof HTMLTemplateElement === "function") {
    const template = document2.createElement("template");
    if (template.content && template.content.ownerDocument)
      document2 = template.content.ownerDocument;
  }
  let trustedTypesPolicy;
  let emptyHTML = "";
  let defaultTrustedTypesPolicy;
  let defaultTrustedTypesPolicyResolved = false;
  let IN_TRUSTED_TYPES_POLICY = 0;
  const _assertNotInTrustedTypesPolicy = function _assertNotInTrustedTypesPolicy() {
    if (IN_TRUSTED_TYPES_POLICY > 0)
      throw typeErrorCreate('A configured TRUSTED_TYPES_POLICY callback (createHTML or createScriptURL) must not call DOMPurify.sanitize, as that causes infinite recursion. Do not pass a policy whose callbacks wrap DOMPurify as TRUSTED_TYPES_POLICY; see the "DOMPurify and Trusted Types" section of the README.');
  };
  const _createTrustedHTML = function _createTrustedHTML(html) {
    _assertNotInTrustedTypesPolicy();
    IN_TRUSTED_TYPES_POLICY++;
    try {
      return trustedTypesPolicy.createHTML(html);
    } finally {
      IN_TRUSTED_TYPES_POLICY--;
    }
  };
  const _signOutput = function _signOutput(html) {
    return trustedTypesPolicy && RETURN_TRUSTED_TYPE ? _createTrustedHTML(html) : html;
  };
  const _createTrustedScriptURL = function _createTrustedScriptURL(scriptUrl) {
    _assertNotInTrustedTypesPolicy();
    IN_TRUSTED_TYPES_POLICY++;
    try {
      return trustedTypesPolicy.createScriptURL(scriptUrl);
    } finally {
      IN_TRUSTED_TYPES_POLICY--;
    }
  };
  const _getDefaultTrustedTypesPolicy = function _getDefaultTrustedTypesPolicy() {
    if (!defaultTrustedTypesPolicyResolved) {
      defaultTrustedTypesPolicy = _createTrustedTypesPolicy(trustedTypes, currentScript);
      defaultTrustedTypesPolicyResolved = true;
    }
    return defaultTrustedTypesPolicy;
  };
  const _document = document2, { implementation, createNodeIterator, createDocumentFragment, getElementsByTagName } = _document;
  const importNode = originalDocument.importNode;
  let hooks = _createHooksMap();
  DOMPurify.isSupported = typeof entries === "function" && typeof getParentNode === "function" && implementation && implementation.createHTMLDocument !== undefined;
  const MUSTACHE_EXPR$1 = MUSTACHE_EXPR, ERB_EXPR$1 = ERB_EXPR, TMPLIT_EXPR$1 = TMPLIT_EXPR, DATA_ATTR$1 = DATA_ATTR, ARIA_ATTR$1 = ARIA_ATTR, IS_SCRIPT_OR_DATA$1 = IS_SCRIPT_OR_DATA, ATTR_WHITESPACE$1 = ATTR_WHITESPACE, CUSTOM_ELEMENT$1 = CUSTOM_ELEMENT;
  let IS_ALLOWED_URI$1 = IS_ALLOWED_URI;
  let ALLOWED_TAGS = null;
  const DEFAULT_ALLOWED_TAGS = addToSet({}, [
    ...html$1,
    ...svg$1,
    ...svgFilters,
    ...mathMl$1,
    ...text2
  ]);
  let ALLOWED_ATTR = null;
  const DEFAULT_ALLOWED_ATTR = addToSet({}, [
    ...html,
    ...svg,
    ...mathMl,
    ...xml
  ]);
  let CUSTOM_ELEMENT_HANDLING = null;
  let FORBID_TAGS = null;
  let FORBID_ATTR = null;
  const EXTRA_ELEMENT_HANDLING = Object.seal(create(null, {
    tagCheck: {
      writable: true,
      configurable: false,
      enumerable: true,
      value: null
    },
    attributeCheck: {
      writable: true,
      configurable: false,
      enumerable: true,
      value: null
    }
  }));
  let ALLOW_ARIA_ATTR = true;
  let ALLOW_DATA_ATTR = true;
  let ALLOW_UNKNOWN_PROTOCOLS = false;
  let ALLOW_SELF_CLOSE_IN_ATTR = true;
  let SAFE_FOR_TEMPLATES = false;
  let SAFE_FOR_XML = true;
  let WHOLE_DOCUMENT = false;
  let SET_CONFIG = false;
  let SET_CONFIG_ALLOWED_TAGS = null;
  let SET_CONFIG_ALLOWED_ATTR = null;
  let FORCE_BODY = false;
  let RETURN_DOM = false;
  let RETURN_DOM_FRAGMENT = false;
  let RETURN_TRUSTED_TYPE = false;
  let SANITIZE_DOM = true;
  let SANITIZE_NAMED_PROPS = false;
  const SANITIZE_NAMED_PROPS_PREFIX = "user-content-";
  let KEEP_CONTENT = true;
  let IN_PLACE = false;
  let IN_PLACE_VISITED = null;
  let IN_PLACE_RETURNS = null;
  let USE_PROFILES = false;
  let FORBID_CONTENTS = null;
  const DEFAULT_FORBID_CONTENTS = addToSet({}, [
    "annotation-xml",
    "audio",
    "colgroup",
    "desc",
    "foreignobject",
    "head",
    "iframe",
    "math",
    "mi",
    "mn",
    "mo",
    "ms",
    "mtext",
    "noembed",
    "noframes",
    "noscript",
    "plaintext",
    "script",
    "selectedcontent",
    "style",
    "svg",
    "template",
    "thead",
    "title",
    "video",
    "xmp"
  ]);
  let DATA_URI_TAGS = null;
  const DEFAULT_DATA_URI_TAGS = addToSet({}, [
    "audio",
    "video",
    "img",
    "source",
    "image",
    "track"
  ]);
  let URI_SAFE_ATTRIBUTES = null;
  const DEFAULT_URI_SAFE_ATTRIBUTES = addToSet({}, [
    "alt",
    "class",
    "for",
    "id",
    "label",
    "name",
    "pattern",
    "placeholder",
    "role",
    "summary",
    "title",
    "value",
    "style",
    "xmlns"
  ]);
  const MATHML_NAMESPACE = "http://www.w3.org/1998/Math/MathML";
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
  let NAMESPACE = HTML_NAMESPACE;
  let IS_EMPTY_INPUT = false;
  let ALLOWED_NAMESPACES = null;
  const DEFAULT_ALLOWED_NAMESPACES = addToSet({}, [
    MATHML_NAMESPACE,
    SVG_NAMESPACE,
    HTML_NAMESPACE
  ], stringToString);
  const DEFAULT_MATHML_TEXT_INTEGRATION_POINTS = freeze(addToSet({}, [
    "mi",
    "mo",
    "mn",
    "ms",
    "mtext"
  ]));
  let MATHML_TEXT_INTEGRATION_POINTS = null;
  const DEFAULT_HTML_INTEGRATION_POINTS = freeze(addToSet({}, ["annotation-xml"]));
  let HTML_INTEGRATION_POINTS = null;
  const DEFAULT_CUSTOM_ELEMENT_HANDLING = freeze(create(null));
  const COMMON_SVG_AND_HTML_ELEMENTS = addToSet({}, [
    "title",
    "style",
    "font",
    "a",
    "script"
  ]);
  let PARSER_MEDIA_TYPE = null;
  const SUPPORTED_PARSER_MEDIA_TYPES = ["application/xhtml+xml", "text/html"];
  const DEFAULT_PARSER_MEDIA_TYPE = "text/html";
  let transformCaseFunc = null;
  let CONFIG = null;
  let ACTIVE_CONFIG = null;
  const formElement = document2.createElement("form");
  const isRegexOrFunction = function isRegexOrFunction(testValue) {
    return testValue instanceof RegExp || testValue instanceof Function;
  };
  const _parseConfig = function _parseConfig() {
    let cfg = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : {};
    if (!cfg || typeof cfg !== "object")
      cfg = {};
    cfg = clone(cfg);
    PARSER_MEDIA_TYPE = SUPPORTED_PARSER_MEDIA_TYPES.indexOf(cfg.PARSER_MEDIA_TYPE) === -1 ? DEFAULT_PARSER_MEDIA_TYPE : cfg.PARSER_MEDIA_TYPE;
    transformCaseFunc = PARSER_MEDIA_TYPE === "application/xhtml+xml" ? stringToString : stringToLowerCase;
    ALLOWED_TAGS = _resolveSetOption(cfg, "ALLOWED_TAGS", DEFAULT_ALLOWED_TAGS, { transform: transformCaseFunc });
    ALLOWED_ATTR = _resolveSetOption(cfg, "ALLOWED_ATTR", DEFAULT_ALLOWED_ATTR, { transform: transformCaseFunc });
    ALLOWED_NAMESPACES = _resolveSetOption(cfg, "ALLOWED_NAMESPACES", DEFAULT_ALLOWED_NAMESPACES, { transform: stringToString });
    URI_SAFE_ATTRIBUTES = _resolveSetOption(cfg, "ADD_URI_SAFE_ATTR", DEFAULT_URI_SAFE_ATTRIBUTES, {
      transform: transformCaseFunc,
      base: DEFAULT_URI_SAFE_ATTRIBUTES
    });
    DATA_URI_TAGS = _resolveSetOption(cfg, "ADD_DATA_URI_TAGS", DEFAULT_DATA_URI_TAGS, {
      transform: transformCaseFunc,
      base: DEFAULT_DATA_URI_TAGS
    });
    FORBID_CONTENTS = _resolveSetOption(cfg, "FORBID_CONTENTS", DEFAULT_FORBID_CONTENTS, { transform: transformCaseFunc });
    FORBID_TAGS = _resolveSetOption(cfg, "FORBID_TAGS", create(null), { transform: transformCaseFunc });
    FORBID_ATTR = _resolveSetOption(cfg, "FORBID_ATTR", create(null), { transform: transformCaseFunc });
    USE_PROFILES = objectHasOwnProperty(cfg, "USE_PROFILES") ? cfg.USE_PROFILES && typeof cfg.USE_PROFILES === "object" ? clone(cfg.USE_PROFILES) : cfg.USE_PROFILES : false;
    ALLOW_ARIA_ATTR = cfg.ALLOW_ARIA_ATTR !== false;
    ALLOW_DATA_ATTR = cfg.ALLOW_DATA_ATTR !== false;
    ALLOW_UNKNOWN_PROTOCOLS = cfg.ALLOW_UNKNOWN_PROTOCOLS || false;
    ALLOW_SELF_CLOSE_IN_ATTR = cfg.ALLOW_SELF_CLOSE_IN_ATTR !== false;
    SAFE_FOR_TEMPLATES = cfg.SAFE_FOR_TEMPLATES || false;
    SAFE_FOR_XML = cfg.SAFE_FOR_XML !== false;
    WHOLE_DOCUMENT = cfg.WHOLE_DOCUMENT || false;
    RETURN_DOM = cfg.RETURN_DOM || false;
    RETURN_DOM_FRAGMENT = cfg.RETURN_DOM_FRAGMENT || false;
    RETURN_TRUSTED_TYPE = cfg.RETURN_TRUSTED_TYPE || false;
    FORCE_BODY = cfg.FORCE_BODY || false;
    SANITIZE_DOM = cfg.SANITIZE_DOM !== false;
    SANITIZE_NAMED_PROPS = cfg.SANITIZE_NAMED_PROPS || false;
    KEEP_CONTENT = cfg.KEEP_CONTENT !== false;
    IN_PLACE = cfg.IN_PLACE || false;
    IS_ALLOWED_URI$1 = isRegex(cfg.ALLOWED_URI_REGEXP) ? cfg.ALLOWED_URI_REGEXP : IS_ALLOWED_URI;
    NAMESPACE = typeof cfg.NAMESPACE === "string" ? cfg.NAMESPACE : HTML_NAMESPACE;
    MATHML_TEXT_INTEGRATION_POINTS = _resolveObjectOption(cfg, "MATHML_TEXT_INTEGRATION_POINTS", DEFAULT_MATHML_TEXT_INTEGRATION_POINTS);
    HTML_INTEGRATION_POINTS = _resolveObjectOption(cfg, "HTML_INTEGRATION_POINTS", DEFAULT_HTML_INTEGRATION_POINTS);
    const customElementHandling = _resolveObjectOption(cfg, "CUSTOM_ELEMENT_HANDLING", DEFAULT_CUSTOM_ELEMENT_HANDLING);
    CUSTOM_ELEMENT_HANDLING = create(null);
    if (objectHasOwnProperty(customElementHandling, "tagNameCheck") && isRegexOrFunction(customElementHandling.tagNameCheck))
      CUSTOM_ELEMENT_HANDLING.tagNameCheck = customElementHandling.tagNameCheck;
    if (objectHasOwnProperty(customElementHandling, "attributeNameCheck") && isRegexOrFunction(customElementHandling.attributeNameCheck))
      CUSTOM_ELEMENT_HANDLING.attributeNameCheck = customElementHandling.attributeNameCheck;
    if (objectHasOwnProperty(customElementHandling, "allowCustomizedBuiltInElements") && typeof customElementHandling.allowCustomizedBuiltInElements === "boolean")
      CUSTOM_ELEMENT_HANDLING.allowCustomizedBuiltInElements = customElementHandling.allowCustomizedBuiltInElements;
    seal(CUSTOM_ELEMENT_HANDLING);
    if (SAFE_FOR_TEMPLATES)
      ALLOW_DATA_ATTR = false;
    if (RETURN_DOM_FRAGMENT)
      RETURN_DOM = true;
    if (USE_PROFILES) {
      if ((objectHasOwnProperty(cfg, "ALLOWED_TAGS") || objectHasOwnProperty(cfg, "ALLOWED_ATTR")) && typeof console !== "undefined" && typeof console.warn === "function")
        console.warn("DOMPurify: USE_PROFILES overrides ALLOWED_TAGS and ALLOWED_ATTR. Do not use these options together.");
      ALLOWED_TAGS = addToSet({}, text2);
      ALLOWED_ATTR = create(null);
      if (USE_PROFILES.html === true) {
        addToSet(ALLOWED_TAGS, html$1);
        addToSet(ALLOWED_ATTR, html);
      }
      if (USE_PROFILES.svg === true) {
        addToSet(ALLOWED_TAGS, svg$1);
        addToSet(ALLOWED_ATTR, svg);
        addToSet(ALLOWED_ATTR, xml);
      }
      if (USE_PROFILES.svgFilters === true) {
        addToSet(ALLOWED_TAGS, svgFilters);
        addToSet(ALLOWED_ATTR, svg);
        addToSet(ALLOWED_ATTR, xml);
      }
      if (USE_PROFILES.mathMl === true) {
        addToSet(ALLOWED_TAGS, mathMl$1);
        addToSet(ALLOWED_ATTR, mathMl);
        addToSet(ALLOWED_ATTR, xml);
      }
    }
    EXTRA_ELEMENT_HANDLING.tagCheck = null;
    EXTRA_ELEMENT_HANDLING.attributeCheck = null;
    if (objectHasOwnProperty(cfg, "ADD_TAGS")) {
      if (typeof cfg.ADD_TAGS === "function")
        EXTRA_ELEMENT_HANDLING.tagCheck = cfg.ADD_TAGS;
      else if (arrayIsArray(cfg.ADD_TAGS)) {
        if (ALLOWED_TAGS === DEFAULT_ALLOWED_TAGS)
          ALLOWED_TAGS = cloneSet(ALLOWED_TAGS);
        addToSet(ALLOWED_TAGS, cfg.ADD_TAGS, transformCaseFunc);
      }
    }
    if (objectHasOwnProperty(cfg, "ADD_ATTR")) {
      if (typeof cfg.ADD_ATTR === "function")
        EXTRA_ELEMENT_HANDLING.attributeCheck = cfg.ADD_ATTR;
      else if (arrayIsArray(cfg.ADD_ATTR)) {
        if (ALLOWED_ATTR === DEFAULT_ALLOWED_ATTR)
          ALLOWED_ATTR = cloneSet(ALLOWED_ATTR);
        addToSet(ALLOWED_ATTR, cfg.ADD_ATTR, transformCaseFunc);
      }
    }
    if (objectHasOwnProperty(cfg, "ADD_FORBID_CONTENTS") && arrayIsArray(cfg.ADD_FORBID_CONTENTS)) {
      if (FORBID_CONTENTS === DEFAULT_FORBID_CONTENTS)
        FORBID_CONTENTS = cloneSet(FORBID_CONTENTS);
      addToSet(FORBID_CONTENTS, cfg.ADD_FORBID_CONTENTS, transformCaseFunc);
    }
    if (KEEP_CONTENT)
      ALLOWED_TAGS["#text"] = true;
    if (WHOLE_DOCUMENT)
      addToSet(ALLOWED_TAGS, [
        "html",
        "head",
        "body"
      ]);
    if (ALLOWED_TAGS.table) {
      ALLOWED_TAGS.tbody = true;
      delete FORBID_TAGS.tbody;
    }
    if (cfg.TRUSTED_TYPES_POLICY) {
      if (typeof cfg.TRUSTED_TYPES_POLICY.createHTML !== "function")
        throw typeErrorCreate('TRUSTED_TYPES_POLICY configuration option must provide a "createHTML" hook.');
      if (typeof cfg.TRUSTED_TYPES_POLICY.createScriptURL !== "function")
        throw typeErrorCreate('TRUSTED_TYPES_POLICY configuration option must provide a "createScriptURL" hook.');
      const previousTrustedTypesPolicy = trustedTypesPolicy;
      trustedTypesPolicy = cfg.TRUSTED_TYPES_POLICY;
      try {
        emptyHTML = _createTrustedHTML("");
      } catch (error) {
        trustedTypesPolicy = previousTrustedTypesPolicy;
        throw error;
      }
    } else if (cfg.TRUSTED_TYPES_POLICY === null) {
      trustedTypesPolicy = undefined;
      emptyHTML = "";
    } else {
      if (trustedTypesPolicy === undefined)
        trustedTypesPolicy = _getDefaultTrustedTypesPolicy();
      if (trustedTypesPolicy && typeof emptyHTML === "string")
        emptyHTML = _createTrustedHTML("");
    }
    CONFIG = freeze(cfg);
  };
  const ALL_SVG_TAGS = addToSet({}, [
    ...svg$1,
    ...svgFilters,
    ...svgDisallowed
  ]);
  const ALL_MATHML_TAGS = addToSet({}, [...mathMl$1, ...mathMlDisallowed]);
  const _checkSvgNamespace = function _checkSvgNamespace(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === HTML_NAMESPACE)
      return tagName === "svg";
    if (parentNamespace === MATHML_NAMESPACE)
      return tagName === "svg" && (parentTagName === "annotation-xml" || MATHML_TEXT_INTEGRATION_POINTS[parentTagName]);
    return Boolean(ALL_SVG_TAGS[tagName]);
  };
  const _checkMathMlNamespace = function _checkMathMlNamespace(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === HTML_NAMESPACE)
      return tagName === "math";
    if (parentNamespace === SVG_NAMESPACE)
      return tagName === "math" && HTML_INTEGRATION_POINTS[parentTagName];
    return Boolean(ALL_MATHML_TAGS[tagName]);
  };
  const _checkHtmlNamespace = function _checkHtmlNamespace(tagName, parentNamespace, parentTagName) {
    if (parentNamespace === SVG_NAMESPACE && !HTML_INTEGRATION_POINTS[parentTagName])
      return false;
    if (parentNamespace === MATHML_NAMESPACE && !MATHML_TEXT_INTEGRATION_POINTS[parentTagName])
      return false;
    return !ALL_MATHML_TAGS[tagName] && (COMMON_SVG_AND_HTML_ELEMENTS[tagName] || !ALL_SVG_TAGS[tagName]);
  };
  const _checkValidNamespace = function _checkValidNamespace(element) {
    const elementNamespace = _readNamespaceURI(element);
    const tagName = stringToLowerCase(_readNodeName(element));
    const parentNode = getParentNode(element);
    let parentNamespace = NAMESPACE;
    let parentTagName = "template";
    if (parentNode && _readNodeType(parentNode) === NODE_TYPE.element) {
      parentNamespace = _readNamespaceURI(parentNode);
      parentTagName = stringToLowerCase(_readNodeName(parentNode));
    }
    if (!ALLOWED_NAMESPACES[elementNamespace])
      return false;
    if (elementNamespace === SVG_NAMESPACE)
      return _checkSvgNamespace(tagName, parentNamespace, parentTagName);
    if (elementNamespace === MATHML_NAMESPACE)
      return _checkMathMlNamespace(tagName, parentNamespace, parentTagName);
    if (elementNamespace === HTML_NAMESPACE)
      return _checkHtmlNamespace(tagName, parentNamespace, parentTagName);
    return PARSER_MEDIA_TYPE === "application/xhtml+xml";
  };
  const _forceRemove = function _forceRemove(node) {
    arrayPush(DOMPurify.removed, { element: node });
    _unmarkVisited(node);
    try {
      getParentNode(node).removeChild(node);
    } catch (_) {
      remove(node);
      if (!getParentNode(node))
        throw typeErrorCreate("a node selected for removal could not be detached from its tree and cannot be safely returned; refusing to sanitize in place");
    }
  };
  const _stripAttributeNode = function _stripAttributeNode(element, attribute, name) {
    try {
      removeAttributeNode(element, attribute);
    } catch (_) {
      try {
        element.removeAttribute(name);
      } catch (_) {}
    }
  };
  const _neutralizeRoot = function _neutralizeRoot(root) {
    _neutralizeSubtree(root);
    const childNodes = getChildNodes(root);
    if (childNodes)
      arrayForEach(arraySlice(childNodes), (child) => {
        try {
          removeChild(root, child);
        } catch (_) {}
      });
    if (_readNodeType(root) === NODE_TYPE.element)
      _stripAttributes(root, false);
  };
  const _removeAttribute = function _removeAttribute(name, element, attr) {
    if (!attr)
      try {
        attr = element.getAttributeNode(name);
      } catch (_) {
        attr = null;
      }
    arrayPush(DOMPurify.removed, {
      attribute: attr || null,
      from: element
    });
    if (attr)
      _stripAttributeNode(element, attr, name);
    else
      try {
        element.removeAttribute(name);
      } catch (_) {}
    if (name === "is") {
      if (RETURN_DOM || RETURN_DOM_FRAGMENT)
        try {
          _forceRemove(element);
        } catch (_) {}
      else
        try {
          element.setAttribute(name, "");
        } catch (_) {}
    }
  };
  const _stripAttributes = function _stripAttributes(element, keepAllowed) {
    const attributes = getAttributes(element);
    if (!attributes)
      return;
    for (let i = attributes.length - 1;i >= 0; --i) {
      const attribute = attributes[i];
      const name = attribute && attribute.name;
      if (typeof name === "string" && !(keepAllowed && ALLOWED_ATTR[transformCaseFunc(name)]))
        _stripAttributeNode(element, attribute, name);
    }
  };
  const _walkTree = function _walkTree(root, visit) {
    let intoShadow = arguments.length > 2 && arguments[2] !== undefined ? arguments[2] : false;
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (visit(node) === false)
        continue;
      if (intoShadow && _readNodeType(node) === NODE_TYPE.element) {
        const shadowRoot = getShadowRoot(node);
        if (_isDocumentFragment(shadowRoot))
          stack.push(shadowRoot);
      }
      const childNodes = getChildNodes(node);
      if (childNodes)
        for (let i = childNodes.length - 1;i >= 0; --i)
          stack.push(childNodes[i]);
    }
  };
  const _neutralizeSubtree = function _neutralizeSubtree(root) {
    _walkTree(root, (node) => {
      if (_readNodeType(node) === NODE_TYPE.element)
        _stripAttributes(node, true);
    });
  };
  const _collectLiveNodes = function _collectLiveNodes(root) {
    const nodes = [];
    _walkTree(root, (node) => {
      nodes.push(node);
    }, true);
    return nodes;
  };
  const _observeMirrorTargets = function _observeMirrorTargets(before) {
    let observer = null;
    if (!MutationObserver)
      return observer;
    arrayForEach(before, (node) => {
      if (_readNodeType(node) === NODE_TYPE.element && transformCaseFunc(_readNodeName(node)) === "selectedcontent") {
        observer = observer || new MutationObserver(() => {
          return;
        });
        observer.observe(node, { childList: true });
      }
    });
    return observer;
  };
  const _neutralizeMirrorCopies = function _neutralizeMirrorCopies(observer) {
    arrayForEach(observer.takeRecords(), (record) => {
      arrayForEach(record.addedNodes, _neutralizeSubtree);
      arrayForEach(record.removedNodes, _neutralizeSubtree);
    });
    observer.disconnect();
  };
  const _neutralizeEscapedElements = function _neutralizeEscapedElements(root, before) {
    const reachable = setCreate();
    arrayForEach(_collectLiveNodes(root), (node) => {
      if (_readNodeType(node) === NODE_TYPE.element)
        setAdd(reachable, node);
    });
    arrayForEach(before, (node) => {
      if (_readNodeType(node) === NODE_TYPE.element && !setHas(reachable, node))
        _stripAttributes(node, true);
    });
  };
  const _neutralizeDiscarded = function _neutralizeDiscarded(root, before) {
    let rootRemoved = false;
    arrayForEach(DOMPurify.removed, (entry) => {
      if (entry.element) {
        rootRemoved = rootRemoved || entry.element === root;
        _neutralizeSubtree(entry.element);
      }
    });
    _neutralizeEscapedElements(root, before);
    return rootRemoved;
  };
  const _failClosed = function _failClosed(root, before) {
    _neutralizeRoot(root);
    _neutralizeDiscarded(root, before);
  };
  const MAX_UNVISITED_ROUNDS = 8;
  const _sanitizeUnvisitedNodes = function _sanitizeUnvisitedNodes(root, before) {
    const visited = IN_PLACE_VISITED;
    let original = null;
    const getOriginal = () => {
      if (!original) {
        original = setCreate();
        arrayForEach(before, (beforeNode) => {
          setAdd(original, beforeNode);
        });
      }
      return original;
    };
    for (let round = 0;; round++) {
      const live = _collectLiveNodes(root);
      const containers = [root];
      let pending = false;
      arrayForEach(live, (node) => {
        if (_readNodeType(node) === NODE_TYPE.documentFragment)
          arrayPush(containers, node);
        else if (!pending && !setHas(visited, node))
          pending = setHas(getOriginal(), node);
      });
      if (!pending)
        return;
      if (round >= MAX_UNVISITED_ROUNDS)
        throw typeErrorCreate("the tree kept changing during in-place sanitization; refusing to return it");
      arrayForEach(containers, (container, index) => {
        _sanitizeUnvisitedIn(container, index > 0, root, getOriginal());
      });
    }
  };
  const _sanitizeUnvisitedIn = function _sanitizeUnvisitedIn(container, inShadow, root, original) {
    const iterator = _createNodeIterator(container);
    let node;
    while (node = iterator.nextNode()) {
      if (!setHas(original, node) || setHas(IN_PLACE_VISITED, node))
        continue;
      if (inShadow)
        _executeHooks(hooks.uponSanitizeShadowNode, node, null);
      _sanitizeNode(node, root);
    }
  };
  const _markVisited = function _markVisited(node) {
    if (!IN_PLACE_VISITED)
      return;
    setAdd(IN_PLACE_VISITED, node);
    const returns = mapGet(IN_PLACE_RETURNS, node);
    if (returns === undefined)
      return;
    if (returns >= MAX_UNVISITED_ROUNDS)
      throw typeErrorCreate("the tree kept changing during in-place sanitization; refusing to return it");
    mapSet(IN_PLACE_RETURNS, node, returns + 1);
  };
  const _unmarkVisited = function _unmarkVisited(node) {
    if (!IN_PLACE_VISITED)
      return;
    setDelete(IN_PLACE_VISITED, node);
    if (mapGet(IN_PLACE_RETURNS, node) === undefined)
      mapSet(IN_PLACE_RETURNS, node, 0);
  };
  const _isPatchLinkageAttribute = function _isPatchLinkageAttribute(lcName, lcTag) {
    if (!SAFE_FOR_XML)
      return false;
    if (lcName === "patchsrc")
      return true;
    return lcName === "for" && lcTag !== "label" && lcTag !== "output";
  };
  const _neutralizePatchLinkage = function _neutralizePatchLinkage(root) {
    if (!SAFE_FOR_XML)
      return;
    _walkTree(root, (node) => {
      const nodeType = _readNodeType(node);
      if (nodeType === NODE_TYPE.processingInstruction || nodeType === NODE_TYPE.comment && regExpTest(COMMENT_MARKUP_PROBE, node.data)) {
        try {
          remove(node);
        } catch (_) {}
        return false;
      }
      if (nodeType === NODE_TYPE.element) {
        const element = node;
        const lcTag = transformCaseFunc(_readNodeName(node));
        try {
          if (element.hasAttribute && element.hasAttribute("patchsrc"))
            element.removeAttribute("patchsrc");
          if (element.hasAttribute && element.hasAttribute("for") && _isPatchLinkageAttribute("for", lcTag))
            element.removeAttribute("for");
        } catch (_) {}
      }
      return true;
    });
  };
  const _initDocument = function _initDocument(dirty) {
    let doc = null;
    let leadingWhitespace = null;
    if (FORCE_BODY)
      dirty = "<remove></remove>" + dirty;
    else {
      const matches = stringMatch(dirty, LEADING_WHITESPACE);
      leadingWhitespace = matches && matches[0];
    }
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml" && NAMESPACE === HTML_NAMESPACE)
      dirty = '<html xmlns="http://www.w3.org/1999/xhtml"><head></head><body>' + dirty + "</body></html>";
    const dirtyPayload = trustedTypesPolicy ? _createTrustedHTML(dirty) : dirty;
    if (NAMESPACE === HTML_NAMESPACE)
      try {
        doc = new DOMParser().parseFromString(dirtyPayload, PARSER_MEDIA_TYPE);
      } catch (_) {}
    if (!doc || !doc.documentElement) {
      doc = implementation.createDocument(NAMESPACE, "template", null);
      try {
        doc.documentElement.innerHTML = IS_EMPTY_INPUT ? emptyHTML : dirtyPayload;
      } catch (_) {}
    }
    const body = doc.body || doc.documentElement;
    if (dirty && leadingWhitespace)
      body.insertBefore(document2.createTextNode(leadingWhitespace), body.childNodes[0] || null);
    if (NAMESPACE === HTML_NAMESPACE)
      return getElementsByTagName.call(doc, WHOLE_DOCUMENT ? "html" : "body")[0];
    return WHOLE_DOCUMENT ? doc.documentElement : body;
  };
  const _createNodeIterator = function _createNodeIterator(root) {
    let characterDataOnly = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : false;
    const doc = getOwnerDocument ? getOwnerDocument(root) : root.ownerDocument;
    return createNodeIterator.call(doc || root, root, (characterDataOnly ? 0 : NodeFilter.SHOW_ELEMENT) | NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_PROCESSING_INSTRUCTION | NodeFilter.SHOW_CDATA_SECTION, null);
  };
  const _stripTemplateExpressions = function _stripTemplateExpressions(value) {
    value = stringReplace(value, MUSTACHE_EXPR$1, " ");
    value = stringReplace(value, ERB_EXPR$1, " ");
    value = stringReplace(value, TMPLIT_EXPR$1, " ");
    return value;
  };
  const _scrubTemplateExpressions2 = function _scrubTemplateExpressions(node) {
    var _node$querySelectorAl;
    _scrubOwnCharacterData(node);
    const templates = (_node$querySelectorAl = node.querySelectorAll) === null || _node$querySelectorAl === undefined ? undefined : _node$querySelectorAl.call(node, "template");
    if (templates)
      arrayForEach(templates, (tmpl) => {
        if (_isDocumentFragment(tmpl.content))
          _scrubTemplateExpressions2(tmpl.content);
      });
  };
  const TABLE_STRUCTURE = "table,tbody,thead,tfoot,tr,colgroup";
  const TABLE_CONTENT = addToSet({}, [
    "caption",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th",
    "style",
    "script",
    "template"
  ]);
  const _fosterTableContent = function _fosterTableContent(root) {
    var _root$querySelectorAl;
    if (PARSER_MEDIA_TYPE === "application/xhtml+xml")
      return;
    const structures = (_root$querySelectorAl = root.querySelectorAll) === null || _root$querySelectorAl === undefined ? undefined : _root$querySelectorAl.call(root, TABLE_STRUCTURE);
    if (!structures || structures.length === 0)
      return;
    arrayForEach(structures, (structure) => {
      arrayForEach(arraySlice(getChildNodes(structure)), (child) => {
        const nodeType = _readNodeType(child);
        if (!(nodeType === NODE_TYPE.text ? regExpTest(NON_WHITESPACE, child.data) : nodeType === NODE_TYPE.element && !TABLE_CONTENT[stringToLowerCase(_readNodeName(child))]))
          return;
        let table = structure;
        while (table && stringToLowerCase(_readNodeName(table)) !== "table")
          table = table === root ? null : getParentNode(table);
        const tableParent = table && table !== root ? getParentNode(table) : null;
        if (tableParent)
          try {
            tableParent.insertBefore(child, table);
          } catch (_) {}
      });
    });
  };
  const _scrubOwnCharacterData = function _scrubOwnCharacterData(node) {
    _fosterTableContent(node);
    node.normalize();
    const walker = _createNodeIterator(node, true);
    let previousText = null;
    let currentNode = walker.nextNode();
    while (currentNode) {
      let data = currentNode.data;
      if (regExpTest(NUL, data)) {
        data = stringReplace(data, NUL, "");
        currentNode.data = data;
      }
      if (regExpTest(TMPL_MARKER, data)) {
        data = _stripTemplateExpressions(data);
        currentNode.data = data;
      }
      if (data && _readNodeType(currentNode) === NODE_TYPE.text) {
        if (previousText) {
          const tail = previousText.data;
          const boundary = tail[tail.length - 1] + data[0];
          if (regExpTest(TMPL_MARKER, boundary))
            previousText.data = _stripTemplateExpressions(tail + data[0]);
        }
        previousText = currentNode;
      }
      currentNode = walker.nextNode();
    }
  };
  const _isClobbered = function _isClobbered(element) {
    const realTagName = getNodeName ? getNodeName(element) : null;
    if (typeof realTagName !== "string")
      return false;
    if (transformCaseFunc(realTagName) !== "form")
      return false;
    return typeof element.nodeName !== "string" || typeof element.textContent !== "string" || typeof element.removeChild !== "function" || element.attributes !== getAttributes(element) || typeof element.removeAttribute !== "function" || typeof element.removeAttributeNode !== "function" || typeof element.getAttributeNode !== "function" || typeof element.setAttribute !== "function" || typeof element.namespaceURI !== "string" || typeof element.insertBefore !== "function" || typeof element.hasChildNodes !== "function" || element.nodeType !== getNodeType(element) || element.childNodes !== getChildNodes(element);
  };
  const _nodeTypeOf = function _nodeTypeOf(value) {
    if (!getNodeType || typeof value !== "object" || value === null)
      return null;
    try {
      const nodeType = getNodeType(value);
      return typeof nodeType === "number" ? nodeType : null;
    } catch (_) {
      return null;
    }
  };
  const _isDocumentFragment = function _isDocumentFragment(value) {
    return _nodeTypeOf(value) === NODE_TYPE.documentFragment;
  };
  const _isNode = function _isNode(value) {
    return _nodeTypeOf(value) !== null;
  };
  function _executeHooks(hooks, currentNode, data) {
    if (hooks.length === 0)
      return;
    arrayForEach(hooks, (hook) => {
      hook.call(DOMPurify, currentNode, data, CONFIG);
    });
  }
  const _isMalformedElement = function _isMalformedElement(currentNode, tagName) {
    const isVoid = Boolean(VOID_ELEMENTS[tagName]);
    const literal = Boolean(LITERAL_TEXT_ELEMENTS[tagName]);
    if (!isVoid && !literal && !ESCAPABLE_TEXT_ELEMENTS[tagName])
      return false;
    if (_readNamespaceURI(currentNode) !== HTML_NAMESPACE)
      return false;
    if (isVoid)
      return currentNode.hasChildNodes();
    if (_isNode(currentNode.firstElementChild))
      return true;
    return literal && typeof currentNode.textContent === "string" && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.textContent);
  };
  const _isUnsafeNode = function _isUnsafeNode(currentNode, tagName, nodeType, root) {
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.element && !(tagName === "body" && getParentNode(currentNode) === root) && currentNode.hasChildNodes() && !_isNode(currentNode.firstElementChild) && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.textContent) && regExpTest(ELEMENT_MARKUP_PROBE, currentNode.innerHTML))
      return true;
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.element && _isMalformedElement(currentNode, tagName))
      return true;
    if (nodeType === NODE_TYPE.processingInstruction)
      return true;
    if (SAFE_FOR_XML && nodeType === NODE_TYPE.comment && regExpTest(COMMENT_UNSAFE, currentNode.data))
      return true;
    return false;
  };
  const _matchesNameCheck = function _matchesNameCheck(check, name) {
    if (check instanceof RegExp)
      return regExpTest(check, name);
    if (check instanceof Function) {
      for (var _len = arguments.length, args = new Array(_len > 2 ? _len - 2 : 0), _key = 2;_key < _len; _key++)
        args[_key - 2] = arguments[_key];
      return Boolean(check(name, ...args));
    }
    return false;
  };
  const _sanitizeDisallowedNode = function _sanitizeDisallowedNode(currentNode, tagName, root) {
    if (!FORBID_TAGS[tagName] && _isBasicCustomElement(tagName) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, tagName))
      return false;
    if (KEEP_CONTENT && !FORBID_CONTENTS[tagName] && !FORBID_CONTENTS[stringToLowerCase(tagName)]) {
      const parentNode = getParentNode(currentNode);
      const childNodes = getChildNodes(currentNode);
      if (childNodes && parentNode && currentNode !== root) {
        const childCount = childNodes.length;
        for (let i = childCount - 1;i >= 0; --i)
          parentNode.insertBefore(childNodes[i], getNextSibling(currentNode));
      }
    }
    _forceRemove(currentNode);
    return true;
  };
  const _forkSharedAllowlist = function _forkSharedAllowlist(hookList, set, defaultSet, setConfigSet) {
    if (hookList.length === 0)
      return set;
    return set === defaultSet || set === setConfigSet ? cloneSet(set) : set;
  };
  const _handleHookDetachedNode = function _handleHookDetachedNode(currentNode, root) {
    if (currentNode === root || getParentNode(currentNode) !== null)
      return false;
    if (IN_PLACE)
      _neutralizeSubtree(currentNode);
    _unmarkVisited(currentNode);
    return true;
  };
  const _sanitizeElements = function _sanitizeElements(currentNode, root) {
    _markVisited(currentNode);
    _executeHooks(hooks.beforeSanitizeElements, currentNode, null);
    if (_handleHookDetachedNode(currentNode, root))
      return true;
    if (_isClobbered(currentNode)) {
      _forceRemove(currentNode);
      return true;
    }
    const tagName = transformCaseFunc(_readNodeName(currentNode));
    const nodeType = _readNodeType(currentNode);
    ALLOWED_TAGS = _forkSharedAllowlist(hooks.uponSanitizeElement, ALLOWED_TAGS, DEFAULT_ALLOWED_TAGS, SET_CONFIG_ALLOWED_TAGS);
    _executeHooks(hooks.uponSanitizeElement, currentNode, {
      tagName,
      allowedTags: ALLOWED_TAGS
    });
    if (_handleHookDetachedNode(currentNode, root))
      return true;
    if (_isUnsafeNode(currentNode, tagName, nodeType, root)) {
      _forceRemove(currentNode);
      return true;
    }
    if ((FORBID_TAGS[tagName] || !(EXTRA_ELEMENT_HANDLING.tagCheck instanceof Function && EXTRA_ELEMENT_HANDLING.tagCheck(tagName)) && !ALLOWED_TAGS[tagName]) && _sanitizeDisallowedNode(currentNode, tagName, root))
      return true;
    if (nodeType === NODE_TYPE.element && !_checkValidNamespace(currentNode)) {
      _forceRemove(currentNode);
      return true;
    }
    if ((tagName === "noscript" || tagName === "noembed" || tagName === "noframes") && regExpTest(FALLBACK_TAG_CLOSE, currentNode.innerHTML)) {
      _forceRemove(currentNode);
      return true;
    }
    if (SAFE_FOR_TEMPLATES && nodeType === NODE_TYPE.text) {
      const text = currentNode.textContent;
      const content = _stripTemplateExpressions(text);
      if (text !== content) {
        arrayPush(DOMPurify.removed, { element: currentNode.cloneNode() });
        currentNode.textContent = content;
      }
    }
    _executeHooks(hooks.afterSanitizeElements, currentNode, null);
    return _handleHookDetachedNode(currentNode, root);
  };
  const _isValidAttribute = function _isValidAttribute(lcTag, lcName, value) {
    if (FORBID_ATTR[lcName])
      return false;
    if (_isPatchLinkageAttribute(lcName, lcTag))
      return false;
    if (SANITIZE_DOM && (lcName === "id" || lcName === "name") && ((value in document2) || (value in formElement)))
      return false;
    const nameIsPermitted = ALLOWED_ATTR[lcName] || EXTRA_ELEMENT_HANDLING.attributeCheck instanceof Function && EXTRA_ELEMENT_HANDLING.attributeCheck(lcName, lcTag);
    if (ALLOW_DATA_ATTR && regExpTest(DATA_ATTR$1, lcName))
      return true;
    if (ALLOW_ARIA_ATTR && regExpTest(ARIA_ATTR$1, lcName))
      return true;
    if (!nameIsPermitted)
      return _isBasicCustomElement(lcTag) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, lcTag) && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.attributeNameCheck, lcName, lcTag) || lcName === "is" && CUSTOM_ELEMENT_HANDLING.allowCustomizedBuiltInElements && _matchesNameCheck(CUSTOM_ELEMENT_HANDLING.tagNameCheck, value);
    if (URI_SAFE_ATTRIBUTES[lcName])
      return true;
    const compactValue = stringReplace(value, ATTR_WHITESPACE$1, "");
    if (regExpTest(IS_ALLOWED_URI$1, compactValue))
      return true;
    if ((lcName === "src" || lcName === "xlink:href" || lcName === "href") && lcTag !== "script" && stringIndexOf(value, "data:") === 0 && DATA_URI_TAGS[lcTag])
      return true;
    if (ALLOW_UNKNOWN_PROTOCOLS && !regExpTest(IS_SCRIPT_OR_DATA$1, compactValue))
      return true;
    return !value;
  };
  const RESERVED_CUSTOM_ELEMENT_NAMES = addToSet({}, [
    "annotation-xml",
    "color-profile",
    "font-face",
    "font-face-format",
    "font-face-name",
    "font-face-src",
    "font-face-uri",
    "missing-glyph"
  ]);
  const _isBasicCustomElement = function _isBasicCustomElement(tagName) {
    return !RESERVED_CUSTOM_ELEMENT_NAMES[stringToLowerCase(tagName)] && regExpTest(CUSTOM_ELEMENT$1, tagName);
  };
  const _applyTrustedTypesToAttribute = function _applyTrustedTypesToAttribute(lcTag, lcName, namespaceURI, value) {
    if (trustedTypesPolicy && typeof trustedTypes === "object" && typeof trustedTypes.getAttributeType === "function" && !namespaceURI)
      switch (trustedTypes.getAttributeType(lcTag, lcName)) {
        case "TrustedHTML":
          return _createTrustedHTML(value);
        case "TrustedScriptURL":
          return _createTrustedScriptURL(value);
      }
    return value;
  };
  const _setAttributeValue = function _setAttributeValue(currentNode, name, namespaceURI, value) {
    try {
      if (namespaceURI)
        currentNode.setAttributeNS(namespaceURI, name, value);
      else
        currentNode.setAttribute(name, value);
      if (_isClobbered(currentNode)) {
        _forceRemove(currentNode);
        return false;
      }
      return true;
    } catch (_) {
      _removeAttribute(name, currentNode);
      return false;
    }
  };
  const _isUnsafeAttributeValue = function _isUnsafeAttributeValue(name, value) {
    if (SAFE_FOR_XML && regExpTest(ATTR_VALUE_BREAKOUT, value))
      return true;
    return stringToLowerCase(name) === "attributename" && stringIndexOf(value, "href") !== -1;
  };
  const _sanitizeAttributes = function _sanitizeAttributes(currentNode, root) {
    _executeHooks(hooks.beforeSanitizeAttributes, currentNode, null);
    if (_handleHookDetachedNode(currentNode, root))
      return;
    const attributes = _readAttributes(currentNode);
    if (!attributes || _isClobbered(currentNode))
      return;
    ALLOWED_ATTR = _forkSharedAllowlist(hooks.uponSanitizeAttribute, ALLOWED_ATTR, DEFAULT_ALLOWED_ATTR, SET_CONFIG_ALLOWED_ATTR);
    const hookEvent = {
      attrName: "",
      attrValue: "",
      keepAttr: true,
      allowedAttributes: ALLOWED_ATTR,
      forceKeepAttr: undefined
    };
    let l = attributes.length;
    const lcTag = transformCaseFunc(_readNodeName(currentNode));
    while (l--) {
      const attr = attributes[l];
      if (!attr)
        continue;
      const { name, namespaceURI, value: attrValue } = attr;
      const lcName = transformCaseFunc(name);
      const initValue = attrValue;
      let value = name === "value" ? initValue : stringTrim(initValue);
      let recreatedNamedProp = false;
      hookEvent.attrName = lcName;
      hookEvent.attrValue = value;
      hookEvent.keepAttr = true;
      hookEvent.forceKeepAttr = undefined;
      _executeHooks(hooks.uponSanitizeAttribute, currentNode, hookEvent);
      value = hookEvent.attrValue;
      if (SANITIZE_NAMED_PROPS && (lcName === "id" || lcName === "name") && stringIndexOf(value, SANITIZE_NAMED_PROPS_PREFIX) !== 0) {
        _removeAttribute(name, currentNode, attr);
        value = SANITIZE_NAMED_PROPS_PREFIX + value;
        recreatedNamedProp = true;
      }
      if (_isUnsafeAttributeValue(name, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (hookEvent.forceKeepAttr)
        continue;
      if (!hookEvent.keepAttr) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (!ALLOW_SELF_CLOSE_IN_ATTR && regExpTest(SELF_CLOSING_TAG, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      if (SAFE_FOR_TEMPLATES)
        value = _stripTemplateExpressions(value);
      if (!_isValidAttribute(lcTag, lcName, value)) {
        _removeAttribute(name, currentNode, attr);
        continue;
      }
      value = _applyTrustedTypesToAttribute(lcTag, lcName, namespaceURI, value);
      if (value !== initValue) {
        if (_setAttributeValue(currentNode, name, namespaceURI, value) && recreatedNamedProp)
          arrayPop(DOMPurify.removed);
      }
    }
    _executeHooks(hooks.afterSanitizeAttributes, currentNode, null);
    _handleHookDetachedNode(currentNode, root);
  };
  const _sanitizeNode = function _sanitizeNode(node, root) {
    _sanitizeElements(node, root);
    _sanitizeAttributes(node, root);
    if (_isDocumentFragment(node.content))
      _sanitizeShadowDOM2(node.content);
  };
  const _sanitizeShadowDOM2 = function _sanitizeShadowDOM(fragment) {
    let shadowNode = null;
    const shadowIterator = _createNodeIterator(fragment);
    _executeHooks(hooks.beforeSanitizeShadowDOM, fragment, null);
    while (shadowNode = shadowIterator.nextNode()) {
      _executeHooks(hooks.uponSanitizeShadowNode, shadowNode, null);
      _sanitizeNode(shadowNode, fragment);
      if (_readNodeType(shadowNode) === NODE_TYPE.element) {
        const innerSr = getShadowRoot(shadowNode);
        if (_isDocumentFragment(innerSr)) {
          _sanitizeAttachedShadowRoots(innerSr);
          _sanitizeShadowDOM2(innerSr);
        }
      }
    }
    if (SAFE_FOR_TEMPLATES)
      _scrubOwnCharacterData(fragment);
    _executeHooks(hooks.afterSanitizeShadowDOM, fragment, null);
  };
  const _sanitizeAttachedShadowRoots = function _sanitizeAttachedShadowRoots(root) {
    const stack = [{
      node: root,
      shadow: null
    }];
    while (stack.length > 0) {
      const item = stack.pop();
      if (item.shadow) {
        _sanitizeShadowDOM2(item.shadow);
        continue;
      }
      const node = item.node;
      const isElement = _readNodeType(node) === NODE_TYPE.element;
      const childNodes = getChildNodes(node);
      if (childNodes)
        for (let i = childNodes.length - 1;i >= 0; --i)
          stack.push({
            node: childNodes[i],
            shadow: null
          });
      if (isElement) {
        const rootName = getNodeName ? getNodeName(node) : null;
        if (typeof rootName === "string" && transformCaseFunc(rootName) === "template") {
          const content = node.content;
          if (_isDocumentFragment(content))
            stack.push({
              node: content,
              shadow: null
            });
        }
      }
      if (isElement) {
        const sr = getShadowRoot(node);
        if (_isDocumentFragment(sr))
          stack.push({
            node: null,
            shadow: sr
          }, {
            node: sr,
            shadow: null
          });
      }
    }
  };
  const _sanitize = function _sanitize(dirty) {
    let cfg = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : {};
    let body = null;
    let importedNode = null;
    let currentNode = null;
    let returnNode = null;
    IS_EMPTY_INPUT = !dirty;
    if (IS_EMPTY_INPUT)
      dirty = "<!-->";
    if (typeof dirty !== "string" && !_isNode(dirty)) {
      dirty = stringifyValue(dirty);
      if (typeof dirty !== "string")
        throw typeErrorCreate("dirty is not a string, aborting");
    }
    if (!DOMPurify.isSupported)
      return dirty;
    if (SET_CONFIG) {
      ALLOWED_TAGS = SET_CONFIG_ALLOWED_TAGS;
      ALLOWED_ATTR = SET_CONFIG_ALLOWED_ATTR;
    } else
      _parseConfig(cfg);
    ACTIVE_CONFIG = CONFIG;
    DOMPurify.removed = [];
    const inPlace = IN_PLACE && typeof dirty !== "string" && _isNode(dirty);
    let inPlaceNodes = [];
    const outerVisited = IN_PLACE_VISITED;
    const outerReturns = IN_PLACE_RETURNS;
    if (inPlace) {
      _neutralizePatchLinkage(dirty);
      inPlaceNodes = _collectLiveNodes(dirty);
      const nn = _readNodeName(dirty);
      if (typeof nn === "string") {
        const tagName = transformCaseFunc(nn);
        if (!ALLOWED_TAGS[tagName] || FORBID_TAGS[tagName]) {
          _failClosed(dirty, inPlaceNodes);
          throw typeErrorCreate("root node is forbidden and cannot be sanitized in-place");
        }
      }
      if (_isClobbered(dirty)) {
        _failClosed(dirty, inPlaceNodes);
        throw typeErrorCreate("root node is clobbered and cannot be sanitized in-place");
      }
      IN_PLACE_VISITED = setCreate();
      IN_PLACE_RETURNS = mapCreate();
    } else if (_isNode(dirty)) {
      body = _initDocument("<!---->");
      const scratchDocument = body.ownerDocument;
      importedNode = scratchDocument.importNode(dirty, true);
      const isHtmlElement = importedNode.nodeType === NODE_TYPE.element && _readNamespaceURI(importedNode) === HTML_NAMESPACE;
      if (isHtmlElement && scratchDocument.body && importedNode.nodeName === "BODY") {
        scratchDocument.documentElement.replaceChild(importedNode, scratchDocument.body);
        body = importedNode;
      } else if (isHtmlElement && importedNode.nodeName === "HTML") {
        scratchDocument.replaceChild(importedNode, scratchDocument.documentElement);
        body = importedNode;
      } else
        body.appendChild(importedNode);
      _sanitizeAttachedShadowRoots(body);
    } else {
      if (!RETURN_DOM && !SAFE_FOR_TEMPLATES && !WHOLE_DOCUMENT && dirty.indexOf("<") === -1)
        return _signOutput(dirty);
      body = _initDocument(dirty);
      if (!body)
        return RETURN_DOM ? null : RETURN_TRUSTED_TYPE ? emptyHTML : "";
    }
    if (body && FORCE_BODY)
      _forceRemove(body.firstChild);
    const walkRoot = inPlace ? dirty : body;
    let mirrorObserver = null;
    try {
      if (inPlace) {
        mirrorObserver = _observeMirrorTargets(inPlaceNodes);
        _sanitizeAttachedShadowRoots(dirty);
      }
      const nodeIterator = _createNodeIterator(walkRoot);
      while (currentNode = nodeIterator.nextNode())
        _sanitizeNode(currentNode, walkRoot);
      if (inPlace)
        _sanitizeUnvisitedNodes(dirty, inPlaceNodes);
    } catch (error) {
      if (inPlace)
        _failClosed(dirty, inPlaceNodes);
      throw error;
    } finally {
      if (mirrorObserver)
        _neutralizeMirrorCopies(mirrorObserver);
      IN_PLACE_VISITED = outerVisited;
      IN_PLACE_RETURNS = outerReturns;
    }
    if (inPlace) {
      if (_neutralizeDiscarded(dirty, inPlaceNodes))
        throw typeErrorCreate("a node selected for removal could not be safely returned; refusing to sanitize in place");
      if (SAFE_FOR_TEMPLATES)
        _scrubTemplateExpressions2(dirty);
      return dirty;
    }
    if (RETURN_DOM) {
      if (SAFE_FOR_TEMPLATES)
        _scrubTemplateExpressions2(body);
      if (RETURN_DOM_FRAGMENT) {
        returnNode = createDocumentFragment.call(body.ownerDocument);
        while (body.firstChild)
          returnNode.appendChild(body.firstChild);
      } else
        returnNode = body;
      if (ALLOWED_ATTR.shadowroot || ALLOWED_ATTR.shadowrootmode)
        returnNode = importNode.call(originalDocument, returnNode, true);
      return returnNode;
    }
    if (SAFE_FOR_TEMPLATES)
      _scrubOwnCharacterData(body);
    let serializedHTML = WHOLE_DOCUMENT ? body.outerHTML : body.innerHTML;
    if (WHOLE_DOCUMENT && ALLOWED_TAGS["!doctype"] && body.ownerDocument && body.ownerDocument.doctype && body.ownerDocument.doctype.name && regExpTest(DOCTYPE_NAME, body.ownerDocument.doctype.name))
      serializedHTML = "<!DOCTYPE " + body.ownerDocument.doctype.name + `>
` + serializedHTML;
    return _signOutput(serializedHTML);
  };
  DOMPurify.sanitize = function(dirty) {
    let cfg = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : {};
    const outerConfig = ACTIVE_CONFIG;
    const outerTags = ALLOWED_TAGS;
    const outerAttr = ALLOWED_ATTR;
    const outerRemoved = DOMPurify.removed;
    ACTIVE_CONFIG = null;
    try {
      return _sanitize(dirty, cfg);
    } finally {
      ACTIVE_CONFIG = outerConfig;
      if (outerConfig) {
        if (!SET_CONFIG)
          _parseConfig(outerConfig);
        ALLOWED_TAGS = outerTags;
        ALLOWED_ATTR = outerAttr;
        DOMPurify.removed = outerRemoved;
      }
    }
  };
  DOMPurify.setConfig = function() {
    let cfg = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : {};
    _parseConfig(cfg);
    SET_CONFIG = true;
    SET_CONFIG_ALLOWED_TAGS = ALLOWED_TAGS;
    SET_CONFIG_ALLOWED_ATTR = ALLOWED_ATTR;
  };
  DOMPurify.clearConfig = function() {
    CONFIG = null;
    SET_CONFIG = false;
    SET_CONFIG_ALLOWED_TAGS = null;
    SET_CONFIG_ALLOWED_ATTR = null;
    trustedTypesPolicy = defaultTrustedTypesPolicy;
    emptyHTML = "";
  };
  DOMPurify.isValidAttribute = function(tag, attr, value) {
    if (!CONFIG)
      _parseConfig({});
    const lcTag = transformCaseFunc(tag);
    const lcName = transformCaseFunc(attr);
    if (typeof value === "string" && (_isUnsafeAttributeValue(attr, value) || !ALLOW_SELF_CLOSE_IN_ATTR && regExpTest(SELF_CLOSING_TAG, value)))
      return false;
    return _isValidAttribute(lcTag, lcName, value);
  };
  DOMPurify.addHook = function(entryPoint, hookFunction) {
    if (typeof hookFunction !== "function")
      return;
    if (!objectHasOwnProperty(hooks, entryPoint))
      return;
    arrayPush(hooks[entryPoint], hookFunction);
  };
  DOMPurify.removeHook = function(entryPoint, hookFunction) {
    if (!objectHasOwnProperty(hooks, entryPoint))
      return;
    if (hookFunction !== undefined) {
      const index = arrayLastIndexOf(hooks[entryPoint], hookFunction);
      return index === -1 ? undefined : arraySplice(hooks[entryPoint], index, 1)[0];
    }
    return arrayPop(hooks[entryPoint]);
  };
  DOMPurify.removeHooks = function(entryPoint) {
    if (!objectHasOwnProperty(hooks, entryPoint))
      return;
    hooks[entryPoint] = [];
  };
  DOMPurify.removeAllHooks = function() {
    hooks = _createHooksMap();
  };
  return DOMPurify;
}
var purify_default = createDOMPurify();

// extension/src/original-popups.ts
function bindGlossary(root, refit, onCleanup) {
  let count = 0, active;
  for (const popup of root.querySelectorAll("span._root_l8p4e_1 > button + span._popup_l8p4e_7")) {
    let hide = function(restore = false) {
      clearTimeout(timer);
      pinned = false;
      if (active === hide)
        active = undefined;
      popup.hidden = true;
      popup.inert = true;
      css.setProperty("display", "none", "important");
      button.setAttribute("aria-expanded", "false");
      events.removeEventListener("pointerdown", outside, true);
      events.removeEventListener("keydown", escape, true);
      if (restore) {
        restoring = true;
        button.focus({ preventScroll: true });
        restoring = false;
      }
    }, show = function() {
      clearTimeout(timer);
      if (active === hide)
        return;
      active?.();
      active = hide;
      popup.hidden = false;
      popup.inert = false;
      if (display && display !== "none")
        css.setProperty("display", display, priority);
      else
        css.removeProperty("display");
      button.setAttribute("aria-expanded", "true");
      events.addEventListener("pointerdown", outside, true);
      events.addEventListener("keydown", escape, true);
      fit();
    };
    if (popup.hasAttribute("data-cp-popup-bound"))
      continue;
    const { parentElement: wrapper, previousElementSibling: button } = popup;
    const doc = popup.ownerDocument, host = root.host;
    const reader = host?.closest(".info-scroll");
    const events = onCleanup ? doc : root;
    count++;
    popup.dataset.cpPopupBound = "";
    if (!popup.id)
      popup.id = "cp-term-" + count;
    button.setAttribute("aria-controls", popup.id);
    wrapper.style.position = "relative";
    const preferBelow = !!popup.style.top && popup.style.top !== "auto";
    const css = popup.style;
    css.position = "absolute";
    css.zIndex = "2000";
    css.pointerEvents = "auto";
    if (!css.left && !css.right)
      css.left = "50%";
    if (!css.transform && css.left === "50%")
      css.transform = "translateX(-50%)";
    if (!css.backgroundColor)
      css.backgroundColor = "var(--bg-dark,#17131e)";
    if (!css.border)
      css.border = "1px solid var(--border-color,#ad8ce8)";
    if (!css.borderRadius)
      css.borderRadius = "6px";
    if (!css.padding)
      css.padding = "10px";
    css.paddingRight = "38px";
    css.overflow = "auto";
    css.boxSizing = "border-box";
    const maxWidth = css.maxWidth || "none", display = css.display, priority = css.getPropertyPriority("display");
    const close = doc.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close card popup");
    close.style.cssText = "position:absolute;top:0;right:0;width:36px;height:36px;padding:0;border:0;background:transparent;color:inherit;font:22px/1 system-ui;cursor:pointer";
    popup.append(close);
    const fit = () => {
      if (popup.hidden || !host)
        return;
      const card = host.getBoundingClientRect(), view = reader?.getBoundingClientRect() ?? card, anchor = button.getBoundingClientRect();
      const left = Math.max(card.left, view.left) + 8, right = Math.min(card.right, view.right) - 8;
      const top = Math.max(card.top, view.top) + 8, bottom = Math.min(card.bottom, view.bottom) - 8;
      if (right - left < 48 || bottom - top < 48)
        return;
      const scale = host.offsetWidth ? card.width / host.offsetWidth : 1;
      const width = Math.floor((right - left) / scale) + "px";
      css.maxWidth = maxWidth === "none" ? width : "min(" + maxWidth + ", " + width + ")";
      const above = anchor.top - top, below = bottom - anchor.bottom;
      css.maxHeight = Math.max(48, Math.floor(Math.max(above, below) / scale) - 8) + "px";
      css.translate = "none";
      const box = popup.getBoundingClientRect();
      const down = preferBelow ? below >= box.height + 8 * scale || below >= above : above < box.height + 8 * scale && below > above;
      css.top = down ? "calc(100% + 8px)" : "auto";
      css.bottom = down ? "auto" : "calc(100% + 8px)";
      const placed = popup.getBoundingClientRect();
      const x = Math.max(left, Math.min(placed.left, right - placed.width)) - placed.left;
      const y = Math.max(top, Math.min(placed.top, bottom - placed.height)) - placed.top;
      css.translate = x / scale + "px " + y / scale + "px";
    };
    let pinned = false, restoring = false, timer;
    const outside = (event) => {
      if (!event.composedPath().includes(wrapper))
        hide();
    };
    const escape = (event) => {
      if (event.key !== "Escape" || popup.hidden)
        return;
      event.preventDefault();
      event.stopPropagation();
      hide(wrapper.matches(":focus-within"));
    };
    wrapper.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse")
        show();
    });
    wrapper.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse" && !pinned)
        timer = setTimeout(() => hide(), 180);
    });
    wrapper.addEventListener("focusout", (e) => {
      if (!e.relatedTarget || !("nodeType" in e.relatedTarget) || !wrapper.contains(e.relatedTarget))
        hide();
    });
    button.addEventListener("focus", () => {
      if (!restoring && button.matches(":focus-visible"))
        show();
    });
    button.addEventListener("click", (e) => {
      e.preventDefault();
      if (pinned)
        hide();
      else {
        show();
        pinned = true;
      }
    });
    close.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hide(true);
    });
    refit.push(fit);
    hide();
  }
  if (count)
    onCleanup?.(() => active?.());
  return count;
}
function bindOriginalPopups(root, onCleanup) {
  const refit = [];
  let count = bindGlossary(root, refit, onCleanup);
  for (const wrapper of root.querySelectorAll("._root_l8p4e_1")) {
    const popup = Array.from(wrapper.querySelectorAll("._popup_l8p4e_7")).find((node) => node.closest("._root_l8p4e_1") === wrapper);
    const container = popup?.parentElement;
    const control = container?.previousElementSibling;
    if (!popup || !control || control.localName !== "details" || !wrapper.contains(control) || control.parentElement !== container?.parentElement)
      continue;
    const details = control;
    const summary = Array.from(details.children).find((node) => node.localName === "summary");
    if (!summary || popup.hasAttribute("data-cp-popup-bound"))
      continue;
    count++;
    popup.dataset.cpPopupBound = "";
    if (!summary.textContent?.trim() && !summary.hasAttribute("aria-label"))
      summary.setAttribute("aria-label", "Open card popup " + count);
    const before = { z: wrapper.style.getPropertyValue("z-index"), zPriority: wrapper.style.getPropertyPriority("z-index") };
    const close = popup.ownerDocument.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close card popup");
    close.style.cssText = "grid-area:1/1;align-self:start;justify-self:end;position:relative;z-index:2;width:44px;height:44px;min-width:44px;margin:0;padding:0;border:0;border-radius:8px;background:#17131ee6;color:#fff;font:24px/1 system-ui;cursor:pointer;pointer-events:auto;";
    popup.append(close);
    const fit = () => {
      const host = popup.getRootNode();
      const reader = host.host?.closest(".info-scroll");
      if (!reader)
        return;
      const viewport = reader.getBoundingClientRect(), card = host.host.getBoundingClientRect();
      const bounds = { left: Math.max(viewport.left, card.left), right: Math.min(viewport.right, card.right), top: Math.max(viewport.top, card.top), bottom: Math.min(viewport.bottom, card.bottom) };
      const width = bounds.right - bounds.left, height = bounds.bottom - bounds.top;
      if (width < 32 || height < 32)
        return;
      popup.style.setProperty("max-width", Math.floor(width - 24) + "px", "important");
      popup.style.setProperty("max-height", Math.floor(height - 24) + "px", "important");
      popup.style.translate = "none";
      const box = popup.getBoundingClientRect();
      const x = Math.max(bounds.left + 12, Math.min(box.left, bounds.right - 12 - box.width)) - box.left;
      const y = Math.max(bounds.top + 12, Math.min(box.top, bounds.bottom - 12 - box.height)) - box.top;
      popup.style.translate = x + "px " + y + "px";
    };
    const sync = () => {
      popup.inert = !details.open;
      popup.style.setProperty("visibility", details.open ? "visible" : "hidden", "important");
      if (details.open) {
        wrapper.style.setProperty("z-index", "1");
        fit();
      } else if (before.z)
        wrapper.style.setProperty("z-index", before.z, before.zPriority);
      else
        wrapper.style.removeProperty("z-index");
    };
    const shut = () => {
      details.open = false;
      sync();
      summary.focus({ preventScroll: true });
    };
    close.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      shut();
    });
    wrapper.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && details.open) {
        event.preventDefault();
        event.stopPropagation();
        shut();
      }
    });
    details.addEventListener("toggle", sync);
    refit.push(() => {
      if (details.open)
        fit();
    });
    sync();
  }
  const host = root.host;
  const Resize = host?.ownerDocument.defaultView?.ResizeObserver;
  if (count && host && Resize && onCleanup) {
    const observer = new Resize(() => refit.forEach((fit) => fit()));
    observer.observe(host);
    const reader = host.closest(".info-scroll");
    if (reader)
      observer.observe(reader);
    onCleanup(() => observer.disconnect());
  }
  return count;
}

// extension/src/original-svg.ts
var ns = "http://www.w3.org/2000/svg";
var shapes2 = new Set(["g", "path", "rect", "circle", "ellipse", "line", "polygon", "polyline"]);
var numeric = /^-?(?:\d+\.?\d*|\.\d+)$/;
var bounded = (value, min, max) => numeric.test(value) && +value >= min && +value <= max;
var fraction2 = (value) => value.endsWith("%") ? bounded(value.slice(0, -1), 0, 100) : bounded(value, 0, 1);
var clock = (value, min) => /^(?:\d+\.?\d*|\.\d+)(?:ms|s)$/.test(value) && parseFloat(value) / (value.endsWith("ms") ? 1000 : 1) >= min && parseFloat(value) / (value.endsWith("ms") ? 1000 : 1) <= 600;
function originalSvgImage(value, doc, motion = true) {
  const header = /^data:image\/svg\+xml(?:;utf8|;charset=utf-8)?,/i.exec(value);
  if (!header || value.length > 65536)
    return null;
  let markup;
  try {
    markup = decodeURIComponent(value.slice(header[0].length)).trim();
  } catch {
    return null;
  }
  if (markup.length > 24000 || !/^<svg(?:\s|>)/.test(markup) || /<[!?]/.test(markup))
    return null;
  const template = doc.createElement("template");
  template.innerHTML = markup;
  const source = template.content.firstElementChild;
  if (template.content.childElementCount !== 1 || source?.namespaceURI !== ns || source.localName !== "svg")
    return null;
  if (source.querySelector("filter,feTurbulence"))
    return null;
  const view = (source.getAttribute("viewBox") || "").trim().split(/[ ,]+/);
  if (view.length !== 4 || !view.every((v) => bounded(v, -4096, 4096)) || +view[2] <= 0 || +view[3] <= 0)
    return null;
  const root = doc.createElementNS(ns, "svg");
  root.setAttribute("xmlns", ns);
  root.setAttribute("viewBox", view.join(" "));
  const aspect = source.getAttribute("preserveAspectRatio") || "";
  if (/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(aspect))
    root.setAttribute("preserveAspectRatio", aspect);
  const gradients = new Map;
  for (const gradient of source.querySelectorAll("defs > linearGradient[id],defs > radialGradient[id]")) {
    if (gradients.size >= 16)
      break;
    const id = gradient.id;
    if (/^[\w-]{1,64}$/.test(id) && !gradients.has(id))
      gradients.set(id, "paint-" + gradients.size);
  }
  function attributes(from, to) {
    for (const attr of Array.from(from.attributes).slice(0, 32)) {
      const { name, value } = attr;
      if ((name === "fill" || name === "stroke") && /^url\(#[\w-]+\)$/.test(value)) {
        const id = gradients.get(value.slice(5, -1));
        if (id)
          to.setAttribute(name, "url(#" + id + ")");
      } else if (name === "stroke-dasharray" && value.split(/[ ,]+/).length <= 16 && value.split(/[ ,]+/).every((v) => bounded(v, 0, 8192)))
        to.setAttribute(name, value);
      else if (name === "stroke-dashoffset" && bounded(value, -8192, 8192))
        to.setAttribute(name, value);
      else if (name === "vector-effect" && value === "non-scaling-stroke")
        to.setAttribute(name, value);
      else
        copyAttribute(to, name, value);
    }
  }
  attributes(source, root);
  const defs = doc.createElementNS(ns, "defs");
  for (const [id, local] of gradients) {
    const sourceGradient = Array.from(source.querySelectorAll("defs > linearGradient[id],defs > radialGradient[id]")).find((g) => g.id === id);
    const gradient = doc.createElementNS(ns, sourceGradient.localName);
    gradient.id = local;
    for (const name of ["x1", "x2", "y1", "y2", "cx", "cy", "r", "fx", "fy"]) {
      const value = sourceGradient.getAttribute(name) || "";
      if (fraction2(value))
        gradient.setAttribute(name, value);
    }
    for (const stop of Array.from(sourceGradient.children).filter((s) => s.localName === "stop").slice(0, 24)) {
      const offset = stop.getAttribute("offset") || "";
      if (!fraction2(offset))
        continue;
      const copy = doc.createElementNS(ns, "stop");
      copy.setAttribute("offset", offset);
      const color = doc.createElementNS(ns, "rect");
      copyAttribute(color, "fill", stop.getAttribute("stop-color") || "");
      if (color.hasAttribute("fill"))
        copy.setAttribute("stop-color", color.getAttribute("fill"));
      const opacity = stop.getAttribute("stop-opacity") || "";
      if (bounded(opacity, 0, 1))
        copy.setAttribute("stop-opacity", opacity);
      gradient.append(copy);
    }
    if (gradient.children.length)
      defs.append(gradient);
  }
  if (defs.children.length)
    root.append(defs);
  let visited = 0, copied = 0, animations = 0;
  function animate(from, into) {
    if (!motion || ++animations > 64 || !shapes2.has(into.localName))
      return;
    const transform = from.localName === "animateTransform", attribute = from.getAttribute("attributeName"), type = from.getAttribute("type") || "";
    if (transform ? attribute !== "transform" || !["translate", "scale", "rotate"].includes(type) : !["opacity", "fill-opacity", "stroke-opacity", "stroke-dashoffset"].includes(attribute || ""))
      return;
    const valid = (value) => {
      if (!transform)
        return bounded(value, attribute === "stroke-dashoffset" ? -8192 : 0, attribute === "stroke-dashoffset" ? 8192 : 1);
      const values = value.trim().split(/[ ,]+/), limit = type === "scale" ? 16 : 2048;
      return (type === "rotate" ? [1, 3] : [1, 2]).includes(values.length) && values.every((v) => bounded(v, -limit, limit));
    };
    const values = from.getAttribute("values"), start = from.getAttribute("from"), end = from.getAttribute("to");
    if (values ? values.length > 2000 || values.split(";").length > 32 || !values.split(";").every(valid) : start === null || end === null || !valid(start) || !valid(end))
      return;
    const duration = from.getAttribute("dur") || "", begin = from.getAttribute("begin") || "0s", repeat = from.getAttribute("repeatCount") || "1";
    if (!clock(duration, 0.1) || !clock(begin, 0) || !(repeat === "indefinite" || bounded(repeat, 1, 100)))
      return;
    const node = doc.createElementNS(ns, from.localName);
    node.setAttribute("attributeName", attribute);
    if (transform)
      node.setAttribute("type", type);
    if (values)
      node.setAttribute("values", values);
    else {
      node.setAttribute("from", start);
      node.setAttribute("to", end);
    }
    node.setAttribute("dur", duration);
    node.setAttribute("begin", begin);
    node.setAttribute("repeatCount", repeat);
    into.append(node);
  }
  function copy(from, into, depth) {
    for (const child of from.children) {
      if (++visited > 256 || depth > 16)
        return;
      if (child.namespaceURI !== ns)
        continue;
      if (child.localName === "animate" || child.localName === "animateTransform") {
        animate(child, into);
        continue;
      }
      if (!shapes2.has(child.localName))
        continue;
      const node = doc.createElementNS(ns, child.localName);
      attributes(child, node);
      copy(child, node, depth + 1);
      into.append(node);
      copied++;
    }
  }
  copy(source, root, 0);
  if (!copied || visited > 256)
    return null;
  return "data:image/svg+xml," + encodeURIComponent(root.outerHTML);
}

// extension/src/janitor-animations.ts
var janitorAnimations = `
@keyframes jump{0%{transform:translateY(0)}50%{transform:translateY(-10px)}to{transform:translateY(0)}}
@keyframes dot{0%{transform:scale(.8)}50%{transform:scale(1.1)}to{transform:scale(.8)}}
@keyframes shine{0%{transform:translate(-100%)}to{transform:translate(100%)}}
@keyframes custom-flicker{0%{opacity:1}80%{opacity:.8}to{opacity:1}}
@keyframes custom-light-off{0%{opacity:1}80%{opacity:0}}
`;

// extension/src/original-card.ts
function hasOriginalCard(html) {
  return html.length <= 1e6 && !/<(?:style|html|head|body)\b/i.test(html) && (html.match(/\bstyle\s*=/gi)?.length ?? 0) >= 3;
}
function externalUrl(raw, base) {
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const host = url.hostname.toLowerCase();
    if (!host.includes(".") || /^\d+(?:\.\d+){3}$/.test(host) || host.startsWith("[") || /(?:^|\.)(?:localhost|local|internal|lan)$/.test(host))
      return null;
    return url.href;
  } catch {
    return null;
  }
}
function originalCssValue(value, resource) {
  if (value.length > 65536 || /[\\]|\/\*|\*\//.test(value) || /\b(?:image-set|image|cross-fade|paint|element|expression)\s*\(/i.test(value))
    return null;
  let invalid = false;
  const pattern = /url\(\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s"'()]*))\s*\)/gi;
  if (/\burl\s*\(/i.test(value.replace(pattern, "")))
    return null;
  const clean = value.replace(pattern, (_all, a, b, c) => {
    const url = resource(a ?? b ?? c);
    if (!url) {
      invalid = true;
      return "none";
    }
    return 'url("' + url.replaceAll('"', "%22") + '")';
  });
  return invalid ? null : clean;
}
function originalCssText(value, resource) {
  const clean = originalCssValue(value, resource);
  if (clean !== null)
    return clean;
  if (value.length > 65536)
    return "";
  const declarations = [];
  let start = 0, quote = "", escaped = false, comment = false;
  const stack = [];
  for (let i = 0;i < value.length; i++) {
    const char = value[i];
    if (comment) {
      if (char === "*" && value[i + 1] === "/") {
        comment = false;
        i++;
      }
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote)
        quote = "";
      continue;
    }
    if (char === "/" && value[i + 1] === "*") {
      comment = true;
      i++;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if ("([{".includes(char)) {
      stack.push(char);
      continue;
    }
    const closingIndex = ")]}".indexOf(char);
    if (closingIndex >= 0) {
      if (stack.pop() !== "([{".charAt(closingIndex))
        return "";
      continue;
    }
    if (char === ";" && !stack.length) {
      declarations.push(value.slice(start, i));
      start = i + 1;
    }
  }
  if (quote || stack.length || escaped || comment)
    return "";
  declarations.push(value.slice(start));
  return declarations.map((part) => originalCssValue(part, resource)).filter((part) => part !== null && !!part.trim()).join(";");
}
function mountOriginalCard(parent, html, base, source, onCleanup) {
  if (!hasOriginalCard(html) || !parent.attachShadow)
    return false;
  const doc = parent.ownerDocument, win = doc.defaultView;
  if (!win)
    return false;
  const purifier = purify_default(win);
  const fragment = purifier.sanitize(html, {
    USE_PROFILES: { html: true },
    RETURN_DOM_FRAGMENT: true,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["style", "script", "iframe", "frame", "object", "embed", "meta", "base", "link", "form", "audio", "video", "source", "track", "template"],
    FORBID_ATTR: ["srcdoc", "srcset", "sizes", "action", "formaction", "form", "is", "slot", "autofocus", "autoplay", "contenteditable", "popover", "popovertarget", "popovertargetaction", "ping", "download"]
  });
  if (!fragment)
    return false;
  const motion = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  const motionUpdates = [];
  const resource = (raw) => {
    if (isPlaceholderImageUrl(raw))
      return null;
    if (/^#[\w-]+$/.test(raw))
      return raw;
    if (/^data:image\/svg\+xml[;,]/i.test(raw))
      return originalSvgImage(raw, doc, !motion?.matches) ?? staticSvgTile(raw, doc);
    if (/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z\d+/=\s]+$/i.test(raw) && raw.length <= 262144)
      return raw.replace(/\s/g, "");
    const url = externalUrl(raw, base);
    return url ? sourceImageUrl(url, source) : null;
  };
  for (const element of fragment.querySelectorAll("*")) {
    for (const attr of Array.from(element.attributes))
      if (attr.name.startsWith("on") || attr.name.startsWith("data-"))
        element.removeAttribute(attr.name);
    for (const attr of ["background", "poster", "cite"])
      element.removeAttribute(attr);
    if (element.localName === "img") {
      const raw = (element.getAttribute("src") || "").trim();
      const src = raw && !raw.startsWith("#") ? resource(raw) : null;
      if (!src) {
        element.remove();
        continue;
      }
      element.setAttribute("src", src);
      element.setAttribute("referrerpolicy", "no-referrer");
      element.setAttribute("loading", "lazy");
      if (/^data:image\/svg\+xml[;,]/i.test(raw))
        motionUpdates.push(() => {
          const src = resource(raw);
          if (src)
            element.setAttribute("src", src);
        });
    } else
      element.removeAttribute("src");
    if (element.localName === "input" && !["checkbox", "radio", "range"].includes(element.type)) {
      element.remove();
      continue;
    }
    if (element.localName === "button")
      element.setAttribute("type", "button");
    if (element.hasAttribute("href")) {
      const raw = element.getAttribute("href") || "";
      const href = /^#[\w-]+$/.test(raw) ? raw : externalUrl(raw, base);
      if (!href)
        element.removeAttribute("href");
      else if (href.startsWith("#"))
        element.setAttribute("href", href);
      else {
        element.setAttribute("href", href);
        element.setAttribute("target", "_blank");
        element.setAttribute("rel", "noopener noreferrer");
      }
    }
    const css = element.style;
    css.removeProperty("behavior");
    css.removeProperty("-moz-binding");
    const original = css.cssText;
    const clean = originalCssText(original, resource);
    if (/data:image\/svg\+xml[;,]/i.test(original))
      motionUpdates.push(() => {
        css.cssText = originalCssText(original, resource);
      });
    if (!clean)
      element.removeAttribute("style");
    else if (clean !== css.cssText)
      css.cssText = clean;
  }
  const host = doc.createElement("div");
  host.className = "cp-original-card";
  host.style.cssText = "display:flow-root;position:relative;isolation:isolate;contain:layout paint style;min-width:0;max-width:100%;overflow:auto;";
  const shadow = host.attachShadow({ mode: "open" });
  const style = doc.createElement("style");
  style.textContent = `:host{font:14px/1.65 var(--lumiverse-font-family,system-ui);color:var(--lumiverse-text,#eee);overflow-wrap:break-word}*,*::before,*::after{box-sizing:border-box}p{margin:0 0 .5em}p:last-child{margin-bottom:0}img{max-width:100%;height:auto}summary,button,input[type=checkbox],input[type=radio]{cursor:pointer}a{color:inherit} :focus-visible{outline:2px solid var(--lumiverse-primary,#ad8ce8);outline-offset:2px}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}`;
  if (source === "datacat")
    style.textContent += "img{display:block;margin:1em auto;border-radius:8px}";
  if (source === "janitor")
    style.textContent += `
   :where(.div[class*="_characterInfoMarkdownContent_"]){display:block;white-space:normal;word-break:break-word;overflow-wrap:break-word;background:#0000007b;border:1px solid #8b5cf61a;border-radius:8px;max-width:100%;margin:0;padding:1rem;overflow:hidden;box-shadow:inset 0 1px 3px #0000004d}
   :where(p[class^="_otherInput_"],p[class*=" _otherInput_"]){background:linear-gradient(180deg,#0000004d 0%,#0003 100%);border:1px solid #ffffff1a;width:100%;color:#fffffff2;box-sizing:border-box;border-radius:8px;outline:none;margin-top:10px;padding:10px 12px;font-size:13px}
   :where(p[class^="_moderationBlock_"],p[class*=" _moderationBlock_"]){background:linear-gradient(135deg,#ef44444d 0%,#dc262614 100%);border:1px solid #ef44444d;flex-direction:column;gap:0;padding:0;display:flex}
  `;
  if (source === "janitor")
    style.textContent += janitorAnimations;
  shadow.append(style, fragment);
  shadow.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof win.Element))
      return;
    const link = target.closest('a[href^="#"]');
    if (link) {
      event.preventDefault();
      shadow.getElementById(link.getAttribute("href").slice(1))?.scrollIntoView({ block: "nearest" });
    }
    event.stopPropagation();
  });
  parent.append(host);
  const cleanups = [];
  if (motion && motionUpdates.length && onCleanup) {
    const update = () => motionUpdates.forEach((apply) => apply());
    motion.addEventListener("change", update);
    cleanups.push(() => motion.removeEventListener("change", update));
  }
  if (source === "janitor")
    bindOriginalPopups(shadow, onCleanup ? (fn) => cleanups.push(fn) : undefined);
  if (cleanups.length)
    onCleanup?.(() => cleanups.forEach((cleanup) => cleanup()));
  return true;
}

// extension/src/photo-zoom.ts
function photoZoom(viewport, image, toolbar, showControls = true) {
  const doc = viewport.ownerDocument, win = doc.defaultView;
  const desktop = win.matchMedia("(min-width: 701px) and (any-hover: hover) and (any-pointer: fine)");
  const controls = doc.createElement("div");
  controls.className = "info-photo-tools";
  const button = (label, text, run) => {
    const b = doc.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.onclick = run;
    controls.append(b);
    return b;
  };
  const minus = button("Zoom out", "−", () => zoom(scale / 1.25));
  const fit = button("Fit image", "Fit", () => reset());
  const plus = button("Zoom in", "+", () => zoom(scale * 1.25));
  const percent = doc.createElement("span");
  percent.className = "info-photo-percent";
  controls.append(percent);
  if (showControls)
    toolbar.append(controls);
  const hint = doc.createElement("p");
  hint.className = "info-photo-hint";
  hint.textContent = "Scroll to zoom · drag to pan";
  toolbar.after(hint);
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "group");
  viewport.setAttribute("aria-label", "Photo viewer");
  image.draggable = false;
  let ready = false, scale = 1, x = 0, y = 0, width = 0, height = 0, drag;
  const clamp = (v, max) => Math.max(-max, Math.min(max, v));
  function end() {
    const previous = drag;
    drag = undefined;
    if (previous && viewport.hasPointerCapture?.(previous.id))
      viewport.releasePointerCapture(previous.id);
  }
  function paint() {
    x = clamp(x, Math.max(0, (width * scale - viewport.clientWidth) / 2));
    y = clamp(y, Math.max(0, (height * scale - viewport.clientHeight) / 2));
    image.style.width = width + "px";
    image.style.height = height + "px";
    image.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px) scale(${scale})`;
    viewport.style.cursor = desktop.matches && ready && (width * scale > viewport.clientWidth || height * scale > viewport.clientHeight) ? drag ? "grabbing" : "grab" : "default";
    percent.textContent = Math.round(scale * 100) + "%";
    minus.disabled = !ready || scale <= 0.25;
    plus.disabled = !ready || scale >= 4;
    fit.disabled = !ready;
  }
  function measure() {
    controls.hidden = !showControls || !desktop.matches;
    hint.hidden = !desktop.matches;
    if (!desktop.matches) {
      scale = 1;
      x = y = 0;
      end();
    }
    if (!ready || !image.naturalWidth || !image.naturalHeight)
      return;
    const ratio = Math.min(1, viewport.clientWidth / image.naturalWidth, viewport.clientHeight / image.naturalHeight);
    width = image.naturalWidth * ratio;
    height = image.naturalHeight * ratio;
    paint();
  }
  function reset() {
    end();
    scale = 1;
    x = y = 0;
    measure();
  }
  function zoom(next, clientX, clientY) {
    if (!ready || !desktop.matches || !width || !height)
      return;
    const bounded = Math.max(0.25, Math.min(4, next)), ratio = bounded / scale, box = viewport.getBoundingClientRect();
    const px = clientX === undefined ? 0 : (clientX - box.left - box.width / 2) * (box.width ? viewport.clientWidth / box.width : 1);
    const py = clientY === undefined ? 0 : (clientY - box.top - box.height / 2) * (box.height ? viewport.clientHeight / box.height : 1);
    x = px - (px - x) * ratio;
    y = py - (py - y) * ratio;
    scale = bounded;
    paint();
  }
  const wheel = (event) => {
    if (!desktop.matches || !ready || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !event.deltaY)
      return;
    event.preventDefault();
    event.stopPropagation();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    zoom(scale * Math.exp(-Math.max(-160, Math.min(160, event.deltaY * unit)) * 0.0025), event.clientX, event.clientY);
  };
  const down = (event) => {
    if (!desktop.matches || !ready || event.pointerType !== "mouse" || event.button !== 0 || viewport.style.cursor !== "grab")
      return;
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    viewport.setPointerCapture?.(event.pointerId);
    paint();
  };
  const move = (event) => {
    if (!drag || event.pointerId !== drag.id)
      return;
    const box = viewport.getBoundingClientRect();
    x += (event.clientX - drag.x) * (box.width ? viewport.clientWidth / box.width : 1);
    y += (event.clientY - drag.y) * (box.height ? viewport.clientHeight / box.height : 1);
    drag.x = event.clientX;
    drag.y = event.clientY;
    paint();
  };
  const up = () => {
    end();
    paint();
  };
  const key = (event) => {
    if (!desktop.matches || !ready || event.ctrlKey || event.metaKey || event.altKey)
      return;
    if (event.key === "+" || event.key === "=")
      zoom(scale * 1.25);
    else if (event.key === "-")
      zoom(scale / 1.25);
    else if (event.key === "0")
      reset();
    else
      return;
    event.preventDefault();
    event.stopPropagation();
  };
  viewport.addEventListener("wheel", wheel, { passive: false });
  viewport.addEventListener("pointerdown", down);
  viewport.addEventListener("pointermove", move);
  viewport.addEventListener("pointerup", up);
  viewport.addEventListener("pointercancel", up);
  viewport.addEventListener("lostpointercapture", up);
  viewport.addEventListener("keydown", key);
  desktop.addEventListener("change", reset);
  const observer = win.ResizeObserver ? new win.ResizeObserver(measure) : undefined;
  observer?.observe(viewport);
  measure();
  return { ready(value) {
    ready = value;
    reset();
    controls.querySelectorAll("button").forEach((b) => {
      if (!value)
        b.disabled = true;
    });
  }, dispose() {
    end();
    observer?.disconnect();
    desktop.removeEventListener("change", reset);
    viewport.removeEventListener("wheel", wheel);
    viewport.removeEventListener("pointerdown", down);
    viewport.removeEventListener("pointermove", move);
    viewport.removeEventListener("pointerup", up);
    viewport.removeEventListener("pointercancel", up);
    viewport.removeEventListener("lostpointercapture", up);
    viewport.removeEventListener("keydown", key);
  } };
}

// extension/src/photo-gallery.ts
function createPhotoGallery(doc, mount = doc.body) {
  const dialog = doc.createElement("dialog");
  dialog.className = "jar-native cp-photo-gallery";
  dialog.setAttribute("aria-label", "Photo gallery");
  const header = doc.createElement("header");
  header.className = "gallery-popup-header";
  const icon = (pathData) => {
    const ns = "http://www.w3.org/2000/svg", svg = doc.createElementNS(ns, "svg"), path = doc.createElementNS(ns, "path");
    for (const [name, value] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" }))
      svg.setAttribute(name, value);
    path.setAttribute("d", pathData);
    svg.append(path);
    return svg;
  };
  const heading = doc.createElement("h2");
  heading.textContent = "Photo gallery";
  heading.prepend(icon("M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M3 16l5-5 4 4 4-6 5 7 M7 7h.01"));
  const close = doc.createElement("button");
  close.type = "button";
  close.append(icon("M6 6l12 12 M18 6L6 18"));
  close.setAttribute("aria-label", "Close photo gallery");
  close.setAttribute("aria-keyshortcuts", "Escape");
  header.append(heading, close);
  const viewport = doc.createElement("div");
  viewport.className = "info-image-viewport";
  const image = doc.createElement("img");
  image.referrerPolicy = "no-referrer";
  image.decoding = "async";
  viewport.append(image);
  const message = doc.createElement("p");
  message.className = "gallery-popup-message";
  message.setAttribute("role", "status");
  const caption = doc.createElement("p");
  caption.className = "gallery-popup-caption";
  const footer = doc.createElement("footer");
  footer.className = "gallery-popup-footer";
  const previous = doc.createElement("button");
  previous.type = "button";
  previous.append(icon("M15 6l-6 6 6 6"), "Previous");
  previous.setAttribute("aria-label", "Previous photo");
  previous.setAttribute("aria-keyshortcuts", "ArrowLeft");
  const position = doc.createElement("span");
  position.setAttribute("role", "status");
  position.setAttribute("aria-live", "polite");
  const next = doc.createElement("button");
  next.type = "button";
  next.append("Next", icon("M9 6l6 6-6 6"));
  next.setAttribute("aria-label", "Next photo");
  next.setAttribute("aria-keyshortcuts", "ArrowRight");
  footer.append(previous, position, next);
  const tools = doc.createElement("div");
  tools.className = "gallery-popup-tools";
  tools.hidden = true;
  const retry = doc.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry photo";
  retry.hidden = true;
  dialog.append(header, viewport, message, retry, caption, footer, tools);
  mount.append(dialog);
  const zoom = photoZoom(viewport, image, tools, false);
  let photos = [], current = 0, generation = 0, origin, oldOverflow = "", dead = false;
  function show(index) {
    current = (index + photos.length) % photos.length;
    const item = photos[current], version = ++generation;
    zoom.ready(false);
    image.hidden = true;
    viewport.setAttribute("aria-busy", "true");
    message.hidden = false;
    message.textContent = "Loading photo…";
    retry.hidden = true;
    caption.textContent = item.label;
    position.textContent = `Photo ${current + 1} of ${photos.length}`;
    previous.disabled = next.disabled = photos.length < 2;
    image.alt = item.label;
    const settle = (ok) => {
      if (dead || !dialog.open || version !== generation)
        return;
      image.hidden = !ok;
      message.hidden = ok;
      retry.hidden = ok;
      viewport.setAttribute("aria-busy", "false");
      zoom.ready(ok);
      if (!ok)
        message.textContent = "Couldn’t load this photo.";
    };
    image.onerror = () => settle(false);
    image.onload = () => {
      if (image.decode)
        image.decode().then(() => settle(true), () => settle(false));
      else
        settle(true);
    };
    image.src = item.src;
  }
  function end(restoreFocus = true) {
    if (!dialog.open)
      return;
    generation++;
    zoom.ready(false);
    viewport.setAttribute("aria-busy", "false");
    image.onload = image.onerror = null;
    image.removeAttribute("src");
    dialog.close();
    doc.body.style.overflow = oldOverflow;
    if (restoreFocus && origin?.isConnected)
      origin.focus({ preventScroll: true });
    photos = [];
  }
  previous.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  retry.onclick = () => show(current);
  close.onclick = () => end();
  onHorizontalSwipe(viewport, (step) => {
    if (!dead && dialog.open && photos.length > 1)
      show(current + step);
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    end();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      end();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing)
      return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      if (photos.length > 1)
        show(current + (event.key === "ArrowLeft" ? -1 : 1));
    }
  });
  dialog.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { passive: false });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog)
      return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
      end();
  });
  return { open(items, index, trigger) {
    if (dead || dialog.open || !items.length)
      return;
    photos = items;
    origin = trigger;
    oldOverflow = doc.body.style.overflow;
    dialog.showModal();
    doc.body.style.overflow = "hidden";
    show(index);
    close.focus({ preventScroll: true });
  }, close: end, dispose() {
    end(false);
    dead = true;
    zoom.dispose();
    dialog.remove();
  } };
}

// extension/src/preview-image-viewer.ts
function createPreviewImageViewer(stage, reader) {
  const gallery = createPhotoGallery(stage.ownerDocument, stage);
  const bound = new WeakSet;
  let dead = false;
  function hidden(image) {
    let node = image;
    while (node) {
      if (node.closest("[hidden],[inert],details:not([open])"))
        return true;
      node = node.getRootNode().host || null;
    }
    return false;
  }
  function open(image) {
    if (dead)
      return;
    const photos = [], seen = new Map;
    let selected = 0;
    for (const root of previewRoots(reader))
      for (const candidate of root.querySelectorAll("img")) {
        if (candidate !== image && (!bound.has(candidate) || hidden(candidate)))
          continue;
        const src = candidate.currentSrc || candidate.getAttribute("src");
        if (!src)
          continue;
        let index = seen.get(src);
        if (index === undefined) {
          index = photos.length;
          seen.set(src, index);
          photos.push({ src, label: candidate.alt || "Card photo" });
        }
        if (candidate === image)
          selected = index;
      }
    const src = image.currentSrc || image.getAttribute("src");
    if (src && !seen.has(src)) {
      selected = photos.length;
      photos.push({ src, label: image.alt || "Card photo" });
    }
    gallery.open(photos, selected, image);
  }
  return {
    open,
    close: gallery.close,
    openGallery(items, index, trigger) {
      if (!dead)
        gallery.open(items, index, trigger);
    },
    bind(field) {
      for (const root of previewRoots(field))
        for (const image of root.querySelectorAll("img")) {
          if (bound.has(image) || image.closest("button,summary,label") || !(image.hasAttribute("src") || image.hasAttribute("srcset") || image.closest("picture")?.querySelector("source[srcset]")))
            continue;
          if (image.hasAttribute("width") && image.hasAttribute("height") && image.width <= 32 && image.height <= 32)
            continue;
          bound.add(image);
          image.tabIndex = 0;
          image.setAttribute("role", "button");
          image.setAttribute("aria-label", image.alt ? "Open " + image.alt + " in gallery" : "Open photo gallery");
          image.style.cursor = "zoom-in";
          image.addEventListener("click", (event) => {
            if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
              return;
            event.preventDefault();
            event.stopPropagation();
            open(image);
          });
          image.addEventListener("keydown", (event) => {
            if (!["Enter", " "].includes(event.key) || event.repeat || event.ctrlKey || event.metaKey || event.altKey)
              return;
            event.preventDefault();
            event.stopPropagation();
            open(image);
          });
        }
    },
    dispose() {
      dead = true;
      gallery.dispose();
    }
  };
}

// extension/src/workspace-design.ts
var instance = 0;
function enableTabKeys(group) {
  group.onkeydown = (event) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const tabs = Array.from(group.querySelectorAll("[role=tab]"));
    let index = tabs.indexOf(event.target);
    if (index < 0)
      return;
    const vertical = group.getAttribute("aria-orientation") === "vertical";
    switch (event.key) {
      case "Home":
        index = 0;
        break;
      case "End":
        index = tabs.length - 1;
        break;
      case "ArrowLeft":
        index = (index + tabs.length - 1) % tabs.length;
        break;
      case "ArrowRight":
        index = (index + 1) % tabs.length;
        break;
      case "ArrowUp":
        if (!vertical)
          return;
        index = (index + tabs.length - 1) % tabs.length;
        break;
      case "ArrowDown":
        if (!vertical)
          return;
        index = (index + 1) % tabs.length;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs[index].click();
    tabs[index].focus({ preventScroll: true });
  };
}
function sectionSwitcher(parent, label, sections) {
  const doc = parent.ownerDocument, group = doc.createElement("div"), id = "pulls-view-" + ++instance;
  group.className = "section-switcher";
  group.setAttribute("role", "tablist");
  group.setAttribute("aria-label", label);
  parent.append(group);
  const buttons = sections.map(([name, panel], i) => {
    const tab = doc.createElement("button");
    tab.type = "button";
    tab.textContent = name;
    tab.id = id + "-tab-" + i;
    panel.id = id + "-panel-" + i;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    group.append(tab);
    parent.append(panel);
    tab.onclick = () => select(i);
    return tab;
  });
  function select(index) {
    sections.forEach(([, panel], i) => {
      panel.hidden = i !== index;
      buttons[i].tabIndex = i === index ? 0 : -1;
      buttons[i].setAttribute("aria-selected", String(i === index));
    });
  }
  enableTabKeys(group);
  select(0);
  return select;
}
function compactSectionPicker(nav, label, buttons, select) {
  const doc = nav.ownerDocument, field = doc.createElement("label"), picker = doc.createElement("select");
  field.className = "section-picker";
  field.append(label, picker);
  nav.before(field);
  buttons.forEach((tab) => {
    const opt = doc.createElement("option");
    opt.textContent = tab.getAttribute("aria-label") || tab.textContent;
    picker.append(opt);
  });
  enableTabKeys(nav);
  picker.onchange = () => select(picker.selectedIndex);
  return picker;
}
var workspaceCss = `
.jar-native {
  --cp-text:var(--lumiverse-text,#f0eef5); --cp-muted:var(--lumiverse-text-muted,#aaa5b7);
  --cp-line:var(--lumiverse-border,#373341); --cp-panel:var(--lumiverse-bg-deep,#15131b);
  --cp-raised:var(--lumiverse-bg-elevated,#23202c); --cp-fill:var(--lumiverse-fill-subtle,#ffffff08);
  --cp-accent:var(--lumiverse-primary,#b997eb); --cp-tint:var(--lumiverse-primary-light,#b997eb19);
  --cp-action:color-mix(in srgb,var(--cp-text) 62%,var(--cp-accent));
  --cp-warning:color-mix(in srgb,var(--cp-text) 65%,var(--lumiverse-warning,#f2ac52));
  --cp-error:color-mix(in srgb,var(--cp-text) 65%,var(--lumiverse-danger,#ed776f));
  --cp-success:color-mix(in srgb,var(--cp-text) 60%,var(--lumiverse-success,#43c991));
  --bg-primary:var(--cp-panel); --bg-secondary:var(--cp-raised); --text-secondary:var(--cp-muted);
  color:var(--cp-text);accent-color:var(--cp-accent);
}
.jar-native .muted,.jar-native .review-creator,.jar-native .review-eyebrow{color:var(--cp-muted);opacity:1}
.jar-native button,.jar-native select,.jar-native input:not([type=checkbox]),.jar-native summary{border-color:var(--cp-line);border-radius:8px}
.jar-native button:hover:not(:disabled),.jar-native summary:hover{background:var(--cp-tint)}
.jar-native button.primary,.jar-native .info-footer .primary,.jar-native .review-actions .primary,.jar-native .datacat-open,.jar-native .manager-tools .manager-review{
  border:1px solid color-mix(in srgb,var(--cp-accent) 62%,var(--cp-line));background:color-mix(in srgb,var(--cp-accent) 17%,var(--cp-panel));color:var(--cp-action);font-weight:650
}
.jar-native button.primary:hover:not(:disabled),.jar-native .manager-tools .manager-review:hover:not(:disabled){background:color-mix(in srgb,var(--cp-accent) 28%,var(--cp-panel));color:var(--cp-text)}
.jar-native .error,.jar-native.login-view .login-status[data-error=true]{color:var(--cp-error)}
.jar-native input::placeholder{color:var(--cp-muted);opacity:1}
.jar-native :focus-visible{outline:2px solid var(--cp-accent);outline-offset:1px}
.jar-native.pulls-workspace {container:pulls / inline-size}
.jar-native .pulls-top{padding:6px 10px;background:var(--cp-panel);border-color:var(--cp-line)}
.jar-native .workspace-tabs,.jar-native .section-switcher{display:flex;align-items:center;gap:4px;min-width:0}
.jar-native .workspace-tabs button,.jar-native .section-switcher button{
  min-width:0;min-height:44px;line-height:1.2;padding:8px 14px;border:1px solid transparent;background:transparent;color:var(--cp-muted);font-size:14px;font-weight:600
}
.jar-native .workspace-tabs button[aria-selected=true],.jar-native .section-switcher button[aria-selected=true]{
  color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 28%,var(--cp-panel));border-color:var(--cp-accent);box-shadow:inset 0 -3px var(--cp-accent);font-weight:700
}
.jar-native .workspace-tabs .filter-tab{margin-inline-start:auto;position:relative}
.jar-native .workspace-tabs button.filter-tab{flex:0 0 48px;padding:0;display:grid;place-items:center;font:normal 22px/1 system-ui}
.jar-native .browse-controls{display:block;position:relative;z-index:3;--browse-control-height:46px;--browse-control-radius:10px;--browse-action-width:8.5rem}
.jar-native .status{border-inline-start:2px solid var(--cp-accent);border-radius:5px;padding:8px 10px;font-size:13px}
.jar-native .status.error{border-color:#e49082}
.jar-native .queue-jump{display:block;width:100%;min-height:44px;padding:6px 8px;text-align:start;color:var(--cp-accent);background:transparent;font-size:13px;overflow-wrap:anywhere}
.jar-native #pulls-browser{display:flex;flex:1;flex-direction:column;min-height:0}
.jar-native .browse-pages{position:relative;display:flex;flex:1;flex-direction:column;min-height:0}
.jar-native .account-dropdown{
  position:absolute;z-index:5;inset-block-start:0;inset-inline:0;box-sizing:border-box;
  max-height:calc(100% - 4px);overflow:auto;overscroll-behavior:contain;
  padding:12px;border:1px solid var(--cp-line);border-radius:10px;background:linear-gradient(var(--cp-raised),var(--cp-raised)),#23202c;box-shadow:0 8px 24px #0005
}
.jar-native .dropdown-account-heading{display:grid;gap:3px;overflow-wrap:anywhere}
.jar-native .account-dropdown .account-card{margin:8px 0 0;padding:8px 0 0;gap:6px}
.jar-native .account-dropdown .account-card>button{align-self:stretch;min-height:44px;margin:0}
.jar-native .source-account-status,.jar-native .account-dropdown :is(button,summary,a){touch-action:manipulation}
.jar-native .account-dropdown summary{min-height:44px;display:flex;align-items:center;cursor:pointer;padding:8px 0;box-sizing:border-box}
.jar-native .account-dropdown .account-token-link{display:flex;align-items:center;min-height:44px;padding:8px 12px;border:1px solid var(--cp-line);border-radius:8px;box-sizing:border-box;margin:8px 0}
.jar-native .account-login:disabled{background:var(--cp-fill);color:var(--cp-muted);opacity:.78;cursor:default}
.jar-native .account-dropdown .account-card>p{margin:0}
.jar-native .account-dropdown .account-card>p:empty{display:none}
.jar-native .site-switcher{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--cp-line)}
.jar-native .source-tabs{flex:1;gap:4px}
.jar-native .source-tabs button{flex:0 1 auto;min-width:0;padding:6px 12px;border:0;border-radius:7px;font-size:13px;color:var(--cp-muted)}
.jar-native .source-tabs button[aria-selected=true]{background:color-mix(in srgb,var(--cp-accent) 28%,var(--cp-panel));color:var(--cp-text);box-shadow:inset 0 -3px var(--cp-accent);font-weight:700}
.jar-native .site-select{display:none}
.jar-native .source-account-status{
  --account-color:var(--cp-muted);margin-inline-start:auto;min-height:32px;padding:5px 10px;
  border:1px solid var(--account-color);border-radius:7px;color:var(--cp-text);
  background:color-mix(in srgb,var(--account-color) 13%,var(--cp-panel));font-size:13px;font-weight:600;line-height:1.25
}
.jar-native button.source-account-status:hover:not(:disabled){background:color-mix(in srgb,var(--account-color) 23%,var(--cp-panel))}
.jar-native .source-account-status::after{content:'';display:inline-block;width:.42em;height:.42em;margin-inline-start:.55em;vertical-align:.2em;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.jar-native .source-account-status[aria-expanded=true]::after{transform:rotate(225deg);vertical-align:0}
.jar-native .source-account-status[data-tone=success]{--account-color:var(--lumiverse-success,#32af72)}
.jar-native .source-account-status[data-tone=warning]{--account-color:var(--lumiverse-warning,#e9ac40)}
.jar-native .source-account-status[data-tone=danger]{--account-color:var(--lumiverse-danger,#e76e74)}
@media (pointer:coarse){.jar-native .source-account-status{min-height:44px}}
.jar-native .source-account-status[data-tone=warning]{animation:card-pulls-account-pulse 3.2s ease-in-out infinite}
@keyframes card-pulls-account-pulse{0%,100%{box-shadow:0 0 0 0 transparent}50%{box-shadow:0 0 0 3px color-mix(in srgb,var(--account-color) 22%,transparent)}}
.jar-native .source-panel{padding:12px 14px;scrollbar-gutter:auto}
.jar-native .search-row{display:flex;flex-wrap:nowrap;gap:6px;margin:0 0 8px}
.jar-native .search-row .search-field{min-width:0}
.jar-native .search-row input[type=search]{min-height:44px}
.jar-native .search-error{margin:4px 0 10px;color:var(--lumiverse-danger,#e76e74);font-size:13px;overflow-wrap:anywhere}
.jar-native .browse-toolbar{position:relative;gap:4px 6px;align-items:center}
.jar-native .browse-toolbar .sort-select{min-width:0;max-width:100%;font-size:13px}
.jar-native .browse-toolbar .feed-options{gap:3px}
.jar-native .datacat-token-filter{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px}
.jar-native .datacat-token-filter input[type=checkbox]{width:18px;height:18px}
.jar-native .datacat-token-filter input[type=number]{width:7em;min-height:44px}
.jar-native.compact-browse .browse-toolbar .datacat-token-filter{grid-column:1/-1;justify-content:space-between}
.jar-native.compact-browse .datacat-token-filter label{min-height:44px}
.jar-native.compact-browse .datacat-token-filter input[type=number]{font-size:16px}
.jar-native .feed-options button{padding:6px 9px;font-size:13px}
.jar-native .included-tags:empty{display:none}
.jar-native .results-header{margin-top:10px}.jar-native .results-header h3{font-size:15px}
.jar-native .results-header+.muted{margin:3px 0 8px;font-size:12px}
.jar-native .catalog{gap:12px;margin:8px 0 12px}
.jar-native .catalog-card{border-color:var(--cp-line);background:var(--cp-fill);padding:8px;border-radius:10px}
.jar-native .catalog-art{cursor:pointer}
.jar-native .catalog-card img{border-radius:6px}
.jar-native .catalog-card h3{margin:5px 0 0}
.jar-native .catalog-card .open-card{min-height:44px;border:0;background:transparent;padding:4px 0;text-align:start;font:inherit;font-weight:650;line-height:1.25}
.jar-native .catalog-card p{margin:6px 0;-webkit-line-clamp:2}
.jar-native .card-actions{display:block;padding-top:8px}
.jar-native .catalog-card .card-actions button{width:100%}
.jar-native .section-switcher{margin:0 0 16px;border-bottom:1px solid var(--cp-line)}
.jar-native #pulls-panel-filters{--settings-width:760px}
.jar-native #pulls-panel-filters>:is(section,.section-switcher){max-width:var(--settings-width);margin-inline:auto}
.jar-native #pulls-panel-filters .section-switcher{padding-block-end:6px}
.jar-native #pulls-panel-filters .section-switcher button{flex:1}
.jar-native #pulls-panel-filters h2,.jar-native #pulls-panel-recent>.results-header h2{font-size:20px;line-height:1.3;margin:0}
.jar-native #pulls-panel-filters :is(h2,h3)+p{margin:6px 0 14px;font-size:14px;color:var(--cp-muted)}
.jar-native #pulls-panel-filters p:empty{display:none}
.jar-native #pulls-panel-filters p[role=status]{font-size:13px;overflow-wrap:anywhere}
.jar-native #pulls-panel-filters .filter-controls{width:100%;max-width:none;min-width:0;margin:0}
.jar-native #pulls-panel-filters .check{min-height:44px;cursor:pointer}
.jar-native #pulls-panel-filters .check input{width:22px;height:22px;flex:none}
.jar-native #pulls-panel-filters .check span{font-weight:600}
.jar-native #pulls-panel-filters .filter-controls h3{border-top:1px solid var(--cp-line);padding-top:14px}
.jar-native #pulls-panel-recent .history-head h2{font-size:16px}
.jar-native #pulls-panel-recent .history-item p{color:var(--cp-muted);line-height:1.5;margin:4px 0}
.jar-native #pulls-panel-recent .history-item h3{margin:0}
.jar-native #pulls-panel-recent .history-item [data-action=discard]{color:var(--cp-error)}
.jar-native .account-dropdown .results-header{margin:0}
.jar-native .account-dropdown .results-header button{flex:none}
.jar-native .account-state{font-size:12px;color:var(--cp-muted);overflow-wrap:anywhere}
.jar-native .account-card{display:flex;flex-direction:column;align-items:stretch;margin:0 12px;padding:8px 0 12px;border:0;border-top:1px solid var(--cp-line);border-radius:0;background:transparent}
.jar-native .datacat-connect{padding-top:6px}.jar-native .datacat-handoff{border-color:var(--cp-accent);background:var(--cp-tint)}
.jar-native .filter-controls{max-width:720px;padding:12px;border:1px solid var(--cp-line);background:var(--cp-fill);border-radius:10px}
.jar-native .filter-controls legend{padding-inline:5px}.jar-native .check.content-setting{margin-block:0}
.jar-native #pulls-panel-recent>.results-header{margin:0 0 6px}
.jar-native #pulls-panel-recent>section{margin-block:18px 20px}
.jar-native .history-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.jar-native .history-head h2{flex:1;margin:0;font-size:18px}
.jar-native .history-filter-summary{flex-basis:100%;margin:0;font-size:12px}
.jar-native .history-head button{font-size:13px}
.jar-native #pulls-panel-recent .history-filters{border:1px solid var(--cp-line);background:var(--cp-fill);border-radius:8px;padding:6px 10px}
.jar-native #pulls-panel-recent .history-item{padding:9px 0;gap:5px;align-items:center;border-color:var(--cp-line)}
.jar-native #pulls-panel-recent .history-item>div{flex:1 1 90px;min-width:0}
.jar-native .history-item h3{font-size:14px}.jar-native .history-item p{font-size:12px}
.jar-native .history-item button{font-size:13px;padding:6px 10px}
.jar-native .detail-options>summary{list-style:none;display:grid;place-items:center;min-height:44px;min-width:44px;border:1px solid var(--cp-line);padding:6px 10px}
.jar-native .detail-options>summary::-webkit-details-marker{display:none}
.jar-native .history-item .remove-history{display:grid;place-items:center;min-width:44px;min-height:44px;padding:0;border-color:transparent;background:transparent;color:var(--cp-error);font-size:24px;line-height:1}
.jar-native .remove-history:hover:not(:disabled){background:var(--lumiverse-danger-015,#e65a641c)}
.jar-native.info-popup,.jar-native.review-popup{container:cardreader / inline-size;--info-accent:var(--cp-accent);--info-tint:var(--cp-tint)}
.jar-native .review-header,.jar-native .review-tabs,.jar-native .info-section-tabs,.jar-native .info-footer,.jar-native.review-popup>.review-footer{border-color:var(--cp-line)}
.jar-native .review-eyebrow,.jar-native .review-selection{color:var(--cp-accent)}
.jar-native .review-tabs button[aria-selected=true],.jar-native .info-section-tabs button[aria-selected=true]{color:var(--cp-accent);border-color:var(--cp-accent);background:var(--cp-tint)}
.jar-native .review-book,.jar-native .review-counts span,.jar-native .review-portrait{border-color:var(--cp-line);background:var(--cp-fill)}
.jar-native .review-portrait{border-radius:9px}
.jar-native .review-actions,.jar-native .info-footer{align-items:center;padding-bottom:max(2px,env(safe-area-inset-bottom,0px))}
.jar-native .info-footer{position:relative;gap:6px;justify-content:flex-end}
.jar-native .detail-options{margin-right:auto;border:0}
.jar-native .detail-options>div{position:absolute;z-index:3;inset:auto auto 100% 0;display:grid;gap:4px;max-width:100%;padding:6px;border:1px solid var(--cp-line);border-radius:9px;background:var(--cp-raised)}
.jar-native .detail-options .info-source-link{margin:0;padding:8px}
.jar-native .section-picker{display:none}
.jar-native .info-greeting-anchor{position:relative;top:-54px;height:0}
.jar-native .review-status.status{border:0}
.jar-native.verification-panel{display:grid;gap:8px}
.jar-native.verification-panel>p{margin:0}.jar-native.verification-panel>button{justify-self:end}
@container pulls (width > 560px) {
  .jar-native .browse-pages>.account-dropdown{inset-inline:auto 12px;width:min(25rem,calc(100% - 24px));max-width:calc(100% - 24px)}
}
@container pulls (max-width:560px) {
  .jar-native .workspace-tabs button{flex:1;padding:8px 4px;font-size:13px}
  .jar-native .site-switcher{padding:4px 8px}
  .jar-native .site-switcher .source-tabs{display:none}
  .jar-native .site-select{display:flex;gap:8px;align-items:center;min-width:0;margin:0;color:var(--cp-muted);font-size:13px}
  .jar-native .site-select select{min-width:0;width:auto;max-width:100%;padding:6px 8px;min-height:44px;color:var(--cp-text)}
  .jar-native .source-panel{padding:10px}
  .jar-native .catalog{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .jar-native .catalog-card{padding:7px}.jar-native .catalog-card .muted{font-size:12px}
}
@container cardreader (max-width:600px) {
  .jar-native .info-section-tabs,.jar-native .review-tabs{display:none}
  .jar-native .section-picker{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:12px;min-width:0;margin:8px 0;padding:4px 0;background:var(--cp-panel);color:var(--cp-muted);font-size:13px}
  .jar-native .section-picker select{width:auto;flex:1;min-width:0;min-height:44px;padding:6px;color:var(--cp-text)}
}
.jar-native.compact-browse .pulls-top{padding:0 8px}
.jar-native.compact-browse .browse-pages>.source-panel{padding:0 10px 12px;overflow-anchor:none}
.jar-native.compact-browse .browse-controls{display:block;position:sticky;top:0;z-index:3;margin-inline:-10px;padding:0 10px 7px;background:var(--cp-panel);border-bottom:1px solid var(--cp-line);transition:transform .16s ease-out}
.jar-native.compact-browse .browse-controls.tucked{transform:translateY(calc(-100% - 1px));pointer-events:none}
.jar-native.compact-browse .browse-controls.tucked:focus-within:has(:focus-visible){transform:none;pointer-events:auto}
.jar-native.compact-browse .site-switcher{position:relative;padding:4px 0 8px;border:0;gap:8px}
.jar-native.compact-browse .site-select{flex:1;display:flex;font-size:0;gap:0}
.jar-native.compact-browse .site-select select{width:100%;font-size:14px}
.jar-native.compact-browse .source-account-status{min-height:44px}
.jar-native.compact-browse .site-switcher .account-dropdown{top:100%;max-height:min(53dvh,440px)}
.jar-native.compact-browse .feed-title{display:none}
.jar-native .browse-controls .search-row,.jar-native.compact-browse .site-switcher{display:grid;grid-template-columns:minmax(0,1fr) var(--browse-action-width);gap:8px;align-items:stretch;margin:0}
.jar-native .browse-controls .search-row>.primary{display:none}
.jar-native .browse-controls .search-field{width:100%;min-width:0;display:block;position:relative}
.jar-native .browse-controls .search-row input[type=search],.jar-native .browse-controls :is(.compact-options,.desktop-tags),.jar-native.compact-browse .site-select select,.jar-native .source-account-status{
  box-sizing:border-box;width:100%;height:var(--browse-control-height,46px);min-height:var(--browse-control-height,46px);border-width:1px;border-style:solid;border-radius:var(--browse-control-radius,10px);padding:0 12px;margin:0;font-size:14px;line-height:1.25
}
.jar-native .source-account-status{width:auto;white-space:nowrap}
.jar-native.compact-browse .source-account-status{width:100%;font-size:13px;white-space:normal;overflow-wrap:anywhere}
.jar-native .browse-controls .search-row input[type=search]{font-size:16px;padding-right:36px}
.jar-native .browse-controls :is(.compact-options,.desktop-tags){display:flex;justify-content:center;align-items:center;gap:8px;max-width:none;color:var(--cp-accent);background:var(--cp-tint)}
.jar-native :is(.compact-options,.desktop-tags)::after{content:'';flex:none;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-1px) rotate(45deg)}
.jar-native :is(.compact-options,.desktop-tags)[aria-expanded=true]::after{transform:translateY(2px) rotate(225deg)}
.jar-native .browse-controls .browse-toolbar{
  display:none;position:absolute;z-index:4;inset-inline:auto 0;top:calc(100% + 8px);width:min(460px,100%);max-height:min(var(--filter-available-height,72dvh),640px);padding:0;overflow:hidden;gap:0;
  background:linear-gradient(var(--cp-raised),var(--cp-raised)),#23202c;border:1px solid var(--cp-line);border-radius:12px;box-shadow:0 8px 24px #0005
}
.jar-native .browse-controls.options-open .browse-toolbar{display:flex;flex-direction:column;align-items:stretch;flex-wrap:nowrap}
.jar-native.compact-browse .browse-controls .browse-toolbar{inset-inline:10px;width:auto;top:0;height:var(--filter-available-height,72dvh);max-height:var(--filter-available-height,72dvh)}
.jar-native.compact-browse .filter-body{flex:1}
.jar-native .filter-heading,.jar-native .filter-footer{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px}
.jar-native .filter-heading{border-bottom:1px solid var(--cp-line)}
.jar-native .filter-heading strong{font-size:15px}
.jar-native .filter-heading .filter-close{border:0;background:transparent;padding:0;min-height:44px;min-width:44px;font-size:24px;color:var(--cp-muted)}
.jar-native .filter-footer{border-top:1px solid var(--cp-line)}
.jar-native .filter-draft-status{font-size:12px;color:var(--cp-muted)}
.jar-native .compact-options-done{display:block;min-height:46px;padding:10px 16px;font-size:14px;white-space:nowrap}
.jar-native .filter-body{min-height:0;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;padding:12px 14px;scroll-padding:8px}
.jar-native .filter-sort-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:8px}
.jar-native .filter-sort-row.single-sort{grid-template-columns:1fr}
.jar-native .browse-toolbar .sort-field{display:flex;flex-direction:column;align-items:stretch;gap:6px;font-size:12px;color:var(--cp-muted)}
.jar-native .browse-toolbar .sort-select{width:100%;max-width:none;min-width:0;height:46px;padding:0 10px;font-size:14px;border-radius:10px;color:var(--cp-text)}
.jar-native .browse-toolbar .feed-options{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0}
.jar-native .compact-period-label{display:block;grid-column:1/-1;font-size:12px;color:var(--cp-muted)}
.jar-native .feed-options button{min-height:46px;min-width:0;padding:6px;font-size:14px;border-radius:10px}
.jar-native .browse-toolbar .lorebook-filter{min-height:44px;gap:10px;font-size:13px}
.jar-native .browse-toolbar .include-tag-picker{position:static;min-width:0;pointer-events:auto;margin-top:8px;padding-top:6px;border:0;border-top:1px solid var(--cp-line)}
.jar-native .tag-menu-actions{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:44px}
.jar-native .tag-menu-actions strong{font-size:14px}
.jar-native .tag-selection-count{font-size:12px;font-weight:400;color:var(--cp-muted)}
.jar-native .tag-menu-actions button{min-height:44px;padding:6px;border:0;background:transparent;color:var(--cp-accent);font-size:13px}
.jar-native .include-tag-picker .included-tags{gap:6px;margin:4px 0}
.jar-native .include-tag-picker .tag-chip{min-height:44px;padding:6px 10px;border:1px solid var(--cp-line);border-radius:8px;color:var(--cp-accent);background:var(--cp-tint);font-size:13px;overflow-wrap:anywhere;max-width:100%}
.jar-native .include-tag-picker .tag-match-hint,.jar-native .include-tag-picker .tag-search-status{font-size:12px;margin:6px 0 8px}
.jar-native .browse-toolbar .tag-search-field{display:block;width:100%;margin:0}
.jar-native .tag-search-field input[type=search]{box-sizing:border-box;width:100%;height:46px;min-height:46px;border-radius:10px;padding:0 10px;font-size:16px}
.jar-native .include-tag-picker .include-tag-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;min-height:0;max-height:184px;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;touch-action:pan-y}
.jar-native .include-tag-picker .include-tag-options .check{min-width:0;min-height:44px;display:flex;align-items:center;gap:8px;margin:0;padding:6px 4px;font-size:13px;cursor:pointer}
.jar-native .include-tag-options .check span{overflow-wrap:anywhere}
.jar-native .include-tag-options input[type=checkbox]{width:20px;height:20px;flex:none;margin:0}
.jar-native .add-custom-tag{min-height:44px;max-width:100%;overflow-wrap:anywhere}
/* Wide desktop drawers share the same picker, sort field and draft as mobile. */
.jar-native .split-browse{--desktop-action:clamp(94px,11cqi,114px)}
.jar-native .split-browse .search-row{grid-template-columns:minmax(0,1fr) auto repeat(2,var(--desktop-action))}
.jar-native .split-browse .filter-sort-row{display:flex;align-items:center;gap:8px;margin:0}
.jar-native .split-browse .sort-field{display:flex;width:232px;align-items:center;gap:8px;white-space:nowrap;min-width:0;margin:0;padding-inline-start:12px;height:var(--browse-control-height);box-sizing:border-box;border:1px solid var(--cp-line);border-radius:var(--browse-control-radius);background:var(--cp-raised);color:var(--cp-muted);font-size:13px}
.jar-native .split-browse .sort-field:focus-within{outline:2px solid var(--cp-accent);outline-offset:1px}
.jar-native .split-browse .sort-select{flex:1;min-width:0;margin:0 8px 0 0;padding:0;height:100%;min-height:0;border:0;outline:0;color:var(--cp-text);background:transparent;font-size:14px;cursor:pointer}
.jar-native .split-browse .sort-select option{color:var(--cp-text);background:var(--cp-raised)}
.jar-native .split-browse .search-row button[aria-expanded=true]{border-color:var(--cp-accent);color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 23%,var(--cp-panel))}
.jar-native .browse-controls.split-browse .browse-toolbar{width:340px}
.jar-native .split-browse:not(.tags-open) .include-tag-picker,.jar-native .split-browse.tags-open .filter-body>:not(.include-tag-picker){display:none}
.jar-native .browse-controls.split-browse.tags-open .browse-toolbar{inset-inline-end:calc(var(--desktop-action) + 8px);width:min(420px,calc(100% - var(--desktop-action) - 8px))}
.jar-native .split-browse .filter-heading .tag-menu-actions{flex:1;min-width:0}
.jar-native .split-browse .browse-toolbar .include-tag-picker{border:0;margin:0;padding:0}
.jar-native .split-browse .tag-match-hint{margin-top:0}
@container pulls (max-width:360px){
  .jar-native .browse-controls{--browse-action-width:6rem}
  .jar-native.compact-browse .source-account-status{padding-inline:5px;display:flex;align-items:center;justify-content:center}
  .jar-native.compact-browse .source-account-status::after{flex:none;margin-inline-start:5px}
  .jar-native .browse-controls .search-row input[type=search]:placeholder-shown{padding-right:8px}
  .jar-native .filter-body{padding:10px}.jar-native .filter-sort-row{gap:8px}.jar-native .filter-heading,.jar-native .filter-footer{padding:8px 10px}
}
.jar-native.compact-browse .feed-title+.muted{margin:6px 0}
@media(prefers-reduced-motion:reduce){
  .jar-native.compact-browse .browse-controls{transition:none}
  /* Keep the active download ring moving. Only suppress decorative pulses and flashes. */
  .jar-native .source-account-status[data-tone=warning],.jar-native .download-manager .manager-toggle[data-signal]{animation:none}
}
`;

// extension/src/lorebook-entries.ts
var record = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function readRows(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return;
  }
  let rows = Array.isArray(data) ? data : record(data) ? data.entries : undefined;
  if (record(rows))
    rows = Object.values(rows);
  if (Array.isArray(rows) && rows.every((row) => record(row) && typeof (row.content ?? row.text) === "string"))
    return rows;
}
var keys = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []).filter((s) => typeof s === "string" && !!s.trim()).map((s) => s.trim());
var named = (...values) => values.find((s) => typeof s === "string" && !!s.trim())?.trim();
function mountLorebookEntries(panel, raw) {
  const doc = panel.ownerDocument;
  function add(parent, tag, text = "", cls = "") {
    const el = doc.createElement(tag);
    if (text)
      el.textContent = text;
    if (cls)
      el.className = cls;
    parent.append(el);
    return el;
  }
  function source(parent) {
    const pre = add(parent, "pre", "", "lorebook-raw");
    pre.tabIndex = 0;
    pre.setAttribute("aria-label", "Raw lorebook JSON");
    if (raw.length > 16000) {
      pre.textContent = raw;
      return;
    }
    let end = 0;
    for (const m of raw.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)) {
      pre.append(doc.createTextNode(raw.slice(end, m.index)));
      add(pre, "span", m[0], m[1] ? "lb-json-key" : "lb-json-string");
      end = m.index + m[0].length;
    }
    pre.append(doc.createTextNode(raw.slice(end)));
  }
  const rows = readRows(raw);
  if (!rows) {
    add(panel, "p", "This format can be viewed as raw JSON.", "muted");
    source(panel);
    return;
  }
  const tools = add(panel, "div", "", "lb-entry-tools");
  add(tools, "strong", rows.length + " " + (rows.length === 1 ? "entry" : "entries"));
  const group = add(tools, "div", "", "lb-entry-switch");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Lorebook data view");
  const entryBtn = add(group, "button", "Entries"), rawBtn = add(group, "button", "Raw JSON");
  entryBtn.type = rawBtn.type = "button";
  const list = add(panel, "div", "", "lb-entry-list"), rawPanel = add(panel, "div");
  function mode(json) {
    list.hidden = json;
    rawPanel.hidden = !json;
    entryBtn.setAttribute("aria-pressed", String(!json));
    rawBtn.setAttribute("aria-pressed", String(json));
    if (json && !rawPanel.firstChild)
      source(rawPanel);
  }
  entryBtn.onclick = () => mode(false);
  rawBtn.onclick = () => mode(true);
  const renderEntry = (r, index) => {
    const primary = keys(r.key ?? r.keys ?? r.keywords ?? r.keysRaw);
    const title = named(r.name, r.title, r.comment) ?? primary[0] ?? "Entry " + (index + 1);
    const d = add(list, "details", "", "lb-entry"), s = add(d, "summary");
    add(s, "span", String(index + 1).padStart(2, "0"), "lb-entry-num").setAttribute("aria-hidden", "true");
    const heading = add(s, "span", "", "lb-entry-heading");
    add(heading, "strong", title);
    if (named(r.group))
      add(heading, "small", named(r.group));
    const tail = add(s, "span", "", "lb-entry-tail");
    if (r.disable === true || r.disabled === true || r.enabled === false)
      add(tail, "span", "Disabled", "lb-entry-state");
    add(tail, "span", "", "lb-entry-caret").setAttribute("aria-hidden", "true");
    let ready = false;
    function body() {
      if (ready || !d.open)
        return;
      ready = true;
      const el = add(d, "div", "", "lb-entry-body");
      add(el, "p", r.content ?? r.text, "lb-entry-prose");
      function field(label, tokens) {
        if (!tokens.length)
          return;
        const meta = add(el, "div", "", "lb-entry-meta");
        add(meta, "span", label);
        if (tokens.length > 48)
          add(meta, "span", tokens.join(", "), "lb-entry-key");
        else
          for (const token of tokens)
            add(meta, "span", token, "lb-entry-key");
      }
      field("Trigger words", primary);
      field("Secondary triggers", keys(r.keysecondary ?? r.secondary_keys ?? r.keySecondary));
      if (r.constant === true)
        add(el, "small", "Always active", "lb-entry-rule");
      if (typeof r.probability === "number" && r.probability >= 0 && r.probability <= 100 && r.useProbability !== false) {
        const percent = typeof r.useProbability !== "boolean" && r.probability <= 1 ? r.probability * 100 : r.probability;
        add(el, "small", "Chance " + Number(percent.toFixed(4)) + "%", "lb-entry-rule");
      }
    }
    d.addEventListener("toggle", body);
    if (index === 0) {
      d.open = true;
      body();
    }
  };
  if (!rows.length)
    add(list, "p", "This lorebook has no entries.", "muted");
  let shown = 0;
  function appendBatch() {
    const start = shown;
    shown = Math.min(start + 40, rows.length);
    for (let i = start;i < shown; i++)
      renderEntry(rows[i], i);
    if (shown < rows.length) {
      const more = add(list, "button", "Show more entries (" + (rows.length - shown) + " remaining)");
      more.type = "button";
      const next = shown;
      more.onclick = () => {
        more.remove();
        appendBatch();
        list.querySelectorAll("summary")[next]?.focus();
      };
    }
  }
  appendBatch();
  mode(false);
}

// extension/src/lorebook-preview.ts
var sequence2 = 0;
function attachmentPageLabel(value) {
  return value.visibility === "public" ? "Page public" : value.visibility === "private" ? "Page private" : "Page visibility unknown";
}
function attachmentVisibilityLabel(value) {
  const page = attachmentPageLabel(value);
  const code = value.codePublic === true ? "Code public" : value.codePublic === false ? "Code private" : "Code visibility unknown";
  return page + " · " + code;
}
function originalMarkup(doc, html) {
  const template = doc.createElement("template");
  template.innerHTML = html.slice(0, 1e6);
  const forbidden = new Set("script style iframe frame object embed meta base link form audio video source track template".split(" "));
  const attributes = new Set("srcdoc srcset sizes action formaction form is slot autofocus autoplay contenteditable popover popovertarget popovertargetaction ping download".split(" "));
  for (const node of template.content.querySelectorAll("*")) {
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml" || forbidden.has(node.localName)) {
      node.remove();
      continue;
    }
    for (const attribute of Array.from(node.attributes))
      if (attribute.name.startsWith("on") || attributes.has(attribute.name))
        node.removeAttribute(attribute.name);
  }
  return template.innerHTML;
}
function createLorebookPreview(root, actions) {
  const doc = root.ownerDocument, instance = ++sequence2;
  const el = (tag, text = "", parent = root) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  root.className = "info-lorebook-view";
  root.hidden = true;
  const toolbar = el("header");
  toolbar.className = "lorebook-toolbar";
  const back = el("button", "← Back to card preview", toolbar);
  back.type = "button";
  back.setAttribute("aria-label", "Back to card preview");
  const close = el("button", "Close", toolbar);
  close.type = "button";
  close.setAttribute("aria-label", "Close card preview");
  const stage = el("div");
  stage.className = "lorebook-stage";
  const reader = el("div", "", stage);
  reader.className = "info-scroll lorebook-reader";
  reader.tabIndex = 0;
  reader.setAttribute("aria-label", "Lorebook page content");
  const responsive = responsiveContent(), viewer = createPreviewImageViewer(stage, reader);
  let dead = false, active = false, generation = 0, current;
  function reset() {
    pending?.controller.abort();
    pending = undefined;
    generation++;
    active = false;
    root.hidden = true;
    viewer.close(false);
    responsive.clear();
    reader.replaceChildren();
    reader.removeAttribute("aria-busy");
  }
  function heading(title) {
    const label = current?.kind === "script" ? "Script" : "Lorebook";
    reader.setAttribute("aria-label", label + " page content");
    const header = el("header", "", reader);
    header.className = "lorebook-heading";
    el("p", (actions.source === "datacat" ? "Datacat" : actions.source === "chub" ? "Chub.ai" : actions.source === "saucepan" ? "Saucepan" : "JanitorAI") + " · " + label, header).className = "info-source-badge";
    const name = el("h2", title || label, header);
    name.tabIndex = -1;
    return { header, name };
  }
  function render(detail, book, focusHeading) {
    const script = book.kind === "script", label = script ? "Script" : "Lorebook";
    responsive.clear();
    reader.replaceChildren();
    reader.setAttribute("aria-busy", "false");
    const { header, name } = heading(typeof detail.title === "string" && detail.title.trim() ? detail.title : book.title);
    const metadata = el("p", "", header);
    metadata.className = "muted lorebook-metadata";
    const codePublic = detail.codePublic === false || book.codePublic === false ? false : detail.codePublic ?? book.codePublic;
    const visibility = attachmentVisibilityLabel({ visibility: detail.visibility, codePublic });
    const count = !script && Number.isSafeInteger(detail.entryCount) && detail.entryCount >= 0 ? `${detail.entryCount} entr${detail.entryCount === 1 ? "y" : "ies"}` : "";
    if (actions.source === "chub" || actions.source === "saucepan" || actions.source === "datacat") {
      metadata.textContent = [actions.source === "saucepan" ? "Attached lorebook" : book.attachmentType === "embedded" ? "Embedded lorebook" : "Linked lorebook", count].filter(Boolean).join(" · ");
      if (typeof detail.notice === "string" && detail.notice.trim())
        el("p", detail.notice, reader).className = "status";
      const data = el("section", "", reader);
      data.className = "info-section lorebook-section";
      data.setAttribute("aria-label", "Lorebook data");
      el("h3", "Lorebook data", data);
      if (typeof detail.rawJson === "string" && detail.rawJson.trim())
        mountLorebookEntries(data, detail.rawJson);
      else
        el("p", "Lorebook data is unavailable from " + (actions.source === "datacat" ? "Datacat." : actions.source === "saucepan" ? "Saucepan." : "Chub."), data).className = "muted";
      reader.scrollTop = 0;
      if (focusHeading && !root.closest("[inert]"))
        name.focus({ preventScroll: true });
      return;
    }
    metadata.textContent = [visibility, count].filter(Boolean).join(" · ");
    if (typeof detail.notice === "string" && detail.notice.trim()) {
      const notice = el("p", detail.notice, reader);
      notice.className = "status";
      notice.setAttribute("role", "status");
    }
    const nav = el("div", "", reader);
    nav.className = "info-section-tabs";
    nav.setAttribute("role", "tablist");
    nav.setAttribute("aria-label", label + " sections");
    const sections = [];
    let selected = 0, picker;
    let mountData;
    function select(index) {
      if (!sections[index])
        return;
      if (index !== selected) {
        sections[selected].scroll = reader.scrollTop;
        selected = index;
      }
      sections.forEach((item, i) => {
        item.panel.hidden = i !== index;
        item.button.tabIndex = i === index ? 0 : -1;
        item.button.setAttribute("aria-selected", String(i === index));
      });
      if (picker)
        picker.selectedIndex = index;
      if (index === 1 && mountData) {
        mountData();
        mountData = undefined;
      }
      reader.scrollTop = sections[index].scroll;
    }
    function section(label) {
      const index = sections.length, button = el("button", label, nav);
      button.type = "button";
      button.id = `lorebook-${instance}-tab-${index}`;
      button.setAttribute("role", "tab");
      const panel = el("section", "", reader);
      panel.className = "info-section lorebook-section";
      panel.id = `lorebook-${instance}-section-${index}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", button.id);
      panel.tabIndex = 0;
      button.setAttribute("aria-controls", panel.id);
      button.onclick = () => select(index);
      sections.push({ button, panel, scroll: 0 });
      return panel;
    }
    const about = section("About"), raw = section(script ? "Script source" : "Lorebook data");
    const rawText = script ? book.visibility !== "private" && book.codePublic !== false && detail.visibility === "public" && detail.codePublic === true ? detail.rawSource : undefined : detail.rawJson;
    const html = typeof detail.descriptionHtml === "string" ? detail.descriptionHtml : "";
    const available = detail.pageAvailable === true && !!html.trim(), hasRaw = typeof rawText === "string" && !!rawText.trim();
    if (available) {
      const originalHtml = hasOriginalCard(html) ? originalMarkup(doc, html) : "";
      const original = hasOriginalCard(originalHtml);
      const field = el("div", "", about);
      field.className = "page-content";
      const base = actions.baseUrl(detail.url, book.url);
      responsive.render(field, () => {
        const media = original && mountOriginalCard(field, originalHtml, base, "janitor", (cleanup) => responsive.track(field, cleanup)) ? new Map : actions.render(field, html, base);
        viewer.bind(field);
        return media;
      });
    } else
      el("p", "About content is unavailable for this " + book.kind + ".", about).className = "muted";
    if (hasRaw && !script) {
      mountData = () => mountLorebookEntries(raw, rawText);
    } else if (hasRaw) {
      el("p", "JavaScript", raw).className = "muted";
      const code = el("pre", rawText, raw);
      code.className = "lorebook-raw";
      code.tabIndex = 0;
      code.setAttribute("aria-label", "Script source code");
    } else
      el("p", codePublic === false ? "The creator has kept this " + book.kind + "’s code private." : script ? "Public source code is unavailable for this script." : "Raw lorebook data was not available from the source.", raw).className = "muted";
    picker = compactSectionPicker(nav, label + " section", sections.map((item) => item.button), select);
    select(!available && hasRaw ? 1 : 0);
    reader.scrollTop = 0;
    if (focusHeading && !root.closest("[inert]"))
      name.focus({ preventScroll: true });
  }
  let pending;
  async function readAttachment(book, version) {
    pending?.controller.abort();
    const controller = new AbortController;
    const request = { book, controller, result: Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return actions.load(book.id, book.kind, controller.signal);
    }) };
    pending = request;
    try {
      return await request.result;
    } finally {
      if (pending === request)
        pending = undefined;
    }
  }
  function showListing(book) {
    if (typeof book.description !== "string" || !book.description.trim())
      return false;
    const section = el("section", "", reader);
    section.className = "info-section lorebook-section";
    section.setAttribute("aria-label", "About");
    el("p", book.description.slice(0, 1200), section).className = "lorebook-summary";
    return true;
  }
  async function load(book) {
    const version = ++generation;
    viewer.close(false);
    responsive.clear();
    reader.replaceChildren();
    reader.scrollTop = 0;
    reader.setAttribute("aria-busy", "true");
    const { name } = heading(book.title), listed = showListing(book);
    const status = el("p", listed ? "Loading details…" : "Loading " + book.kind + "…", reader);
    status.className = listed ? "muted" : "status";
    status.setAttribute("role", "status");
    if (!root.closest("[inert]"))
      name.focus({ preventScroll: true });
    try {
      const detail = await readAttachment(book, version);
      if (dead || !active || version !== generation)
        return;
      if (!detail || detail.source !== (actions.source ?? "janitor") || detail.id !== book.id || (detail.kind ?? "lorebook") !== book.kind)
        throw Error("The source returned a different " + book.kind + ". Please retry.");
      const focusHeading = doc.activeElement === name || doc.activeElement === reader || doc.activeElement === doc.body;
      render(detail, book, focusHeading);
      actions.resolved?.({ visibility: detail.visibility, codePublic: detail.codePublic === false || book.codePublic === false ? false : detail.codePublic ?? book.codePublic });
    } catch (error) {
      if (dead || !active || version !== generation)
        return;
      const focusHeading = doc.activeElement === name || doc.activeElement === reader || doc.activeElement === doc.body;
      viewer.close(false);
      responsive.clear();
      reader.replaceChildren();
      reader.setAttribute("aria-busy", "false");
      const failedHeading = heading(book.title).name;
      showListing(book);
      const failure = el("p", error?.message || "The " + book.kind + " could not be loaded.", reader);
      failure.className = "status error";
      failure.setAttribute("role", "status");
      const retry = el("button", "Retry " + book.kind, reader);
      retry.type = "button";
      retry.onclick = () => {
        if (active && current === book)
          load(book);
      };
      if (focusHeading && !root.closest("[inert]"))
        failedHeading.focus({ preventScroll: true });
    }
  }
  back.onclick = () => {
    if (!active)
      return;
    reset();
    actions.back();
  };
  close.onclick = () => {
    if (!active)
      return;
    reset();
    actions.close();
  };
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && active) {
      event.preventDefault();
      event.stopPropagation();
      reset();
      actions.close();
    }
  });
  return {
    open(book) {
      if (dead)
        return;
      current = book;
      active = true;
      root.hidden = false;
      load(book);
    },
    reset,
    closeImages: () => viewer.close(false),
    focus() {
      if (active)
        reader.focus({ preventScroll: true });
    },
    get active() {
      return active;
    },
    dispose() {
      if (dead)
        return;
      reset();
      dead = true;
      viewer.dispose();
    }
  };
}

// extension/src/page-info.ts
function pageUrl(value, base) {
  if (typeof value !== "string" || !value.trim())
    return null;
  try {
    const u = new URL(value, base);
    const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && !u.username && !u.password && !u.port && h.includes(".") && !/^\d+(?:\.\d+){3}$/.test(h) && !h.startsWith("[") && !/(?:^|\.)(?:localhost|local|internal|lan)$/.test(h) ? u.href : null;
  } catch {
    return null;
  }
}
function proxiedImageSet(value, base, source) {
  if (!value || value.length > 16384)
    return "";
  const urls = /[^\t\n\f\r ,][^\t\n\f\r ]*/g;
  const candidates = [];
  let token;
  while (candidates.length < 24 && (token = urls.exec(value))) {
    const raw = token[0];
    let descriptor = "";
    if (!raw.endsWith(",")) {
      const comma = value.indexOf(",", urls.lastIndex);
      const end = comma < 0 ? value.length : comma;
      descriptor = value.slice(urls.lastIndex, end).trim();
      urls.lastIndex = end + 1;
      if (descriptor && !/^(?:[1-9]\d*w|(?:\d+(?:\.\d+)?|\.\d+)x)$/.test(descriptor))
        continue;
    }
    const url = pageUrl(raw.replace(/,+$/, ""), base);
    if (url && !isPlaceholderImageUrl(url))
      candidates.push(sourceImageUrl(url, source) + (descriptor ? " " + descriptor : ""));
  }
  return candidates.join(", ");
}
function sourcePageUrl(value, source, base) {
  const host = sourceHosts[source];
  if (!host)
    return null;
  const url = pageUrl(value, base ?? undefined);
  if (!url)
    return null;
  const hostname = new URL(url).hostname;
  return hostname === host || hostname === "www." + host ? url : null;
}
function wireSourceLink(link, source, cardUrl, fallback = "Couldn’t open your browser. Copy the card address to open it manually.", desktopPopup = false) {
  const doc = link.ownerDocument;
  const host = doc.defaultView;
  const bridge = host?.__TAURI_INTERNALS__;
  const listingUrl = sourcePageUrl(cardUrl, source);
  let failure;
  let attempt = 0;
  if (typeof bridge?.invoke === "function" && !host?.__LUMIVERSE_MOBILE__ && !doc.documentElement.hasAttribute("data-tauri-mobile")) {
    link.addEventListener("click", async (event) => {
      if (event.defaultPrevented || event.button !== 0 || !link.hasAttribute("href"))
        return;
      event.preventDefault();
      const url = sourcePageUrl(link.href, source);
      if (!url)
        return;
      const current = ++attempt;
      failure?.remove();
      try {
        await bridge.invoke("open_external_url", { url });
      } catch {
        if (current !== attempt || !link.isConnected)
          return;
        failure = doc.createElement("label");
        failure.className = "status error";
        failure.setAttribute("role", "status");
        failure.textContent = fallback;
        const address = doc.createElement("input");
        address.readOnly = true;
        address.value = url;
        address.addEventListener("focus", () => address.select());
        failure.append(address);
        link.parentElement?.after(failure);
      }
    });
  } else if (desktopPopup && host) {
    link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      if (host.__LUMIVERSE_MOBILE__ || doc.documentElement.hasAttribute("data-tauri-mobile") || host.matchMedia?.("(pointer: coarse)").matches || /Mobile|Android|iPad/i.test(host.navigator.userAgent))
        return;
      const url = sourcePageUrl(link.getAttribute("href"), source);
      if (!url)
        return;
      let popup = null;
      try {
        popup = host.open("about:blank", "_blank", "popup,width=1040,height=800");
        if (!popup)
          return;
        popup.opener = null;
        const policy = popup.document.createElement("meta");
        policy.name = "referrer";
        policy.content = "no-referrer";
        popup.document.head.append(policy);
        popup.location.replace(url);
        event.preventDefault();
      } catch {
        popup?.close();
      }
    });
  }
  const update = (detailUrl) => {
    const url = sourcePageUrl(detailUrl, source, listingUrl) || listingUrl;
    if (url !== link.getAttribute("href")) {
      ++attempt;
      failure?.remove();
      if (url)
        link.href = url;
      else
        link.removeAttribute("href");
    }
    link.hidden = !url;
  };
  update();
  return update;
}
var previewControlSequence = 0;
function showAnchor(target, field) {
  if (target.getAttribute("role") === "tab" && target.getAttribute("aria-selected") !== "true")
    target.click();
  for (let el = target;el && el !== field; el = el.parentElement) {
    if (el.localName === "details")
      el.open = true;
    if (el.hidden && el.getAttribute("role") === "tabpanel") {
      field.ownerDocument.getElementById(el.getAttribute("aria-labelledby") || "")?.click();
    }
  }
  if (!target.hasAttribute("tabindex") && target.tabIndex < 0)
    target.tabIndex = -1;
  target.focus({ preventScroll: true });
  const reader = field.closest(".info-scroll,.review-scroll");
  if (reader) {
    const inset = reader.querySelector(".section-picker")?.getBoundingClientRect().height || 0;
    reader.scrollTop += target.getBoundingClientRect().top - reader.getBoundingClientRect().top - inset;
  } else
    target.scrollIntoView?.({ block: "nearest" });
}
function copyPreviewControl(source, target) {
  const input = target.localName === "input" ? target : null;
  if (input) {
    input.type = source.getAttribute("type").toLowerCase();
    input.disabled = source.hasAttribute("disabled") || source.matches(":disabled");
    if (input.type === "checkbox")
      input.defaultChecked = source.hasAttribute("checked");
  }
  const attrs = input?.type === "checkbox" ? [] : input ? ["min", "max", "value", "step"] : target.localName === "meter" ? ["min", "max", "value", "low", "high", "optimum"] : ["max", "value"];
  for (const attr of attrs) {
    const value = source.getAttribute(attr)?.trim();
    if (!value || value.length > 48)
      continue;
    const numeric = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value));
    if (numeric || attr === "step" && value === "any")
      target.setAttribute(attr, value);
  }
  for (const attr of ["aria-label", "title"]) {
    const value = source.getAttribute(attr)?.trim().slice(0, 200);
    if (value)
      target.setAttribute(attr, value);
  }
}
var allowed = new Set("p div section article header footer aside main span center font marquee br hr h1 h2 h3 h4 h5 h6 strong em b i u s small mark sub sup del ins kbd blockquote ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td pre code details summary figure figcaption picture source img a meter progress label input select optgroup option".split(" "));
var discard = new Set("script style iframe frame object embed form button textarea template svg math link meta base video audio".split(" "));
var pageTag = new RegExp("<(?:" + [...allowed, ...discard].join("|") + ")(?=[\\s/>])", "i");
function hasPageMarkup(value) {
  return pageTag.test(value);
}
function appendPageContent(parent, html, base, source = "", kind = "description") {
  const markup = typeof html === "string" ? html.slice(0, 1e6) : "";
  const template = document.createElement("template");
  template.innerHTML = markup;
  const art = new Map;
  const artwork = kind === "description" && ["janitor", "chub", "saucepan", "datacat"].includes(source) ? (raw) => {
    if (art.has(raw))
      return art.get(raw);
    if (art.size >= 6)
      return null;
    const safe = pageUrl(raw, base);
    if (!safe && !/^data:image\/svg\+xml[;,]/i.test(raw))
      return null;
    const url = safe ? sourceImageUrl(safe, source) : staticSvgTile(raw, document);
    art.set(raw, url);
    return url;
  } : undefined;
  const presentation = pagePresentation(template.content, artwork, source === "chub");
  const targets = new Map;
  const jumps = new Map;
  const copiedJumps = new Map;
  const documentUrl = pageUrl((base || "").split("#")[0], base);
  for (const link of template.content.querySelectorAll('a[href*="#"]')) {
    const href = link.getAttribute("href").trim(), hash = href.indexOf("#");
    if (!href.slice(hash + 1) || hash > 0 && (!documentUrl || pageUrl(href.slice(0, hash), base) !== documentUrl))
      continue;
    let id;
    try {
      id = decodeURIComponent(href.slice(hash + 1));
    } catch {
      continue;
    }
    const original = template.content.getElementById(id);
    if (!original)
      continue;
    const local = targets.get(original) || "cp-preview-anchor-" + ++previewControlSequence;
    targets.set(original, local);
    jumps.set(link, local);
  }
  const controls = new Map;
  const labels = new Map;
  const disclosureNames = new Map;
  const inferBulletins = source === "janitor" && kind === "description" && /(?:\/{3}|\|\||[•◆]|&bull;)/.test(markup);
  let count = 0, images = 0, icons = 0, tickers = 0;
  function copy(node, into, depth = 0) {
    if (++count > 12000 || depth > 60)
      return;
    if (node.nodeType === 3) {
      into.appendChild(document.createTextNode(node.textContent || ""));
      return;
    }
    if (node.nodeType !== 1)
      return;
    const original = node, tag = original.tagName.toLowerCase();
    if (tag === "svg" && original.namespaceURI === "http://www.w3.org/2000/svg") {
      if (++icons <= 24) {
        const icon = staticOrnament(original, document);
        if (icon)
          into.appendChild(icon);
      }
      return;
    }
    if (original.namespaceURI !== "http://www.w3.org/1999/xhtml" || discard.has(tag))
      return;
    if (tag === "input" && !/^(range|checkbox)$/i.test(original.getAttribute("type") || ""))
      return;
    if (!allowed.has(tag)) {
      for (const child of original.childNodes)
        copy(child, into, depth + 1);
      return;
    }
    const element = document.createElement(tag === "center" || tag === "marquee" ? "div" : tag === "font" ? "span" : tag);
    const anchorId = targets.get(original);
    if (anchorId)
      element.id = anchorId;
    if (tag === "select" || tag === "optgroup" || tag === "option") {
      if (tag === "optgroup" && into.nodeName !== "SELECT" || tag === "option" && !["SELECT", "OPTGROUP"].includes(into.nodeName))
        return;
      for (const attr of ["label", "title", "aria-label"]) {
        if (original.hasAttribute(attr))
          element.setAttribute(attr, original.getAttribute(attr).slice(0, 200));
      }
      if (original.hasAttribute("disabled"))
        element.setAttribute("disabled", "");
      if (tag === "select") {
        controls.set(original, element);
        if (original.hasAttribute("multiple"))
          element.setAttribute("multiple", "");
        const size = Number(original.getAttribute("size"));
        if (Number.isInteger(size) && size > 0)
          element.setAttribute("size", String(Math.min(size, 12)));
      }
      if (tag === "option") {
        if (original.hasAttribute("selected"))
          element.setAttribute("selected", "");
        if (original.hasAttribute("value"))
          element.setAttribute("value", original.getAttribute("value").slice(0, 500));
      }
    }
    if (tag === "input" || tag === "meter" || tag === "progress") {
      copyPreviewControl(original, element);
      controls.set(original, element);
    }
    if (tag === "label" && original.hasAttribute("for"))
      labels.set(original, element);
    const decoration = presentation.apply(original, element, into);
    const imageLabel = original.getAttribute("aria-label")?.trim();
    if (imageLabel && original.getAttribute("role") === "img" && ["div", "span", "figure"].includes(tag)) {
      element.setAttribute("role", "img");
      element.setAttribute("aria-label", imageLabel.slice(0, 500));
    }
    if (tag === "option") {
      element.textContent = original.textContent;
      into.appendChild(element);
      return;
    }
    const tickerContainer = /^(div|span|marquee|p|section)$/.test(tag);
    if (decoration.ticker && tickers < 8 && tickerContainer && populateTicker(original, element, decoration.ticker)) {
      tickers++;
      into.appendChild(element);
      return;
    }
    if (tag === "source" || tag === "img") {
      const picture = into.nodeName === "PICTURE";
      if (tag === "source" && !picture)
        return;
      const srcset = proxiedImageSet(original.getAttribute("data-srcset"), base, source) || proxiedImageSet(original.getAttribute("srcset"), base, source);
      if (tag === "source") {
        if (!srcset)
          return;
        for (const attr of ["media", "type"]) {
          const value = original.getAttribute(attr);
          if (value && value.length > 1024)
            return;
          if (value)
            element.setAttribute(attr, value);
        }
      } else {
        const src = ["data-src", "data-lazy-src", "data-original", "src"].map((key) => pageUrl(original.getAttribute(key), base)).find((url) => url && !isPlaceholderImageUrl(url));
        if (!src && !srcset && !(picture && into.querySelector("source[srcset]")))
          return;
        if (++images > 60)
          return;
        const img = element;
        img.alt = original.getAttribute("alt") || "";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.onerror = () => img.replaceWith(document.createTextNode(img.alt));
        if (src)
          img.src = sourceImageUrl(src, source);
      }
      if (srcset) {
        const sizes = original.getAttribute("sizes");
        if (sizes && sizes.length <= 1024)
          element.setAttribute("sizes", sizes);
        element.setAttribute("srcset", srcset);
      }
    }
    if (tag === "a") {
      const href = pageUrl(original.getAttribute("href"), base);
      if (href) {
        const link = element;
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
    }
    if (tag === "a" && jumps.has(original))
      copiedJumps.set(element, jumps.get(original));
    if (tag === "details") {
      const name = original.getAttribute("name");
      if (name) {
        if (!disclosureNames.has(name))
          disclosureNames.set(name, "cp-disclosure-" + ++previewControlSequence);
        element.setAttribute("name", disclosureNames.get(name));
      }
      if (original.hasAttribute("open"))
        element.setAttribute("open", "");
    }
    if (tag === "th" || tag === "td")
      for (const key of ["colspan", "rowspan"]) {
        const n = Number(original.getAttribute(key));
        if (n > 0 && n <= 20)
          element.setAttribute(key, String(n));
      }
    if (tag === "col" || tag === "colgroup") {
      const span = Number(original.getAttribute("span"));
      if (Number.isInteger(span) && span > 0 && span <= 20)
        element.setAttribute("span", String(span));
    }
    if (/^(table|td|th|col|colgroup)$/.test(tag) && !element.style.width) {
      const width = original.getAttribute("width")?.trim() || "";
      if (/^\d{1,4}$/.test(width) && +width <= 1200)
        element.style.width = width + "px";
      else if (/^\d{1,3}(?:\.\d+)?%$/.test(width) && parseFloat(width) <= 100)
        element.style.width = width;
    }
    const nestedTickers = tickers;
    if (decoration.before)
      element.append(decoration.before);
    for (const child of original.childNodes)
      copy(child, element, depth + 1);
    if (decoration.after)
      element.append(decoration.after);
    presentation.finishRing(original, element);
    if (inferBulletins && tickerContainer && tickers === nestedTickers && tickers < 8 && !decoration.ticker && populateTicker(original, element, null, presentation.valuesFor))
      tickers++;
    if (source === "janitor")
      janitorGallery(original, element, decoration.authorScroller);
    arrangeSectionTabs(original, element, presentation.valuesFor);
    if (tag === "table") {
      const scroll = document.createElement("div");
      scroll.className = "cp-table-scroll";
      scroll.append(element);
      into.appendChild(scroll);
    } else
      into.appendChild(element);
  }
  const backdrop = presentation.backdrop();
  if (backdrop)
    attachBackdrop(parent, backdrop);
  const documentStyle = document.createElement("div");
  const destination = presentation.applyDocument(documentStyle) ? documentStyle : parent;
  if (destination !== parent)
    parent.appendChild(destination);
  if (source === "saucepan" && (kind === "description" || kind === "greeting") && typeof html === "string" && html.includes("!")) {
    const staging = document.createElement("div");
    for (const child of template.content.childNodes)
      copy(child, staging);
    saucepanSpoilers(staging);
    while (staging.firstChild)
      destination.appendChild(staging.firstChild);
  } else
    for (const child of template.content.childNodes)
      copy(child, destination);
  for (const [link, id] of copiedJumps) {
    const target = parent.ownerDocument.getElementById(id) || parent.querySelector("#" + id);
    if (!target || !parent.contains(target))
      continue;
    link.setAttribute("href", "#" + id);
    link.removeAttribute("target");
    link.removeAttribute("rel");
    link.onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
        return;
      event.preventDefault();
      showAnchor(target, parent);
    };
  }
  for (const [original, label] of labels) {
    const id = original.getAttribute("for");
    const sourceControl = id ? template.content.getElementById(id) : null;
    const control = sourceControl && controls.get(sourceControl);
    if (control) {
      if (!control.id)
        control.id = "cp-preview-gauge-" + ++previewControlSequence;
      label.htmlFor = control.id;
    }
  }
  return presentation.media;
}
var pageSequence = 0;
function createPageInfo(ctx, card, source, actions) {
  const listingCreator = typeof card.creator === "string" ? card.creator.trim() : "";
  const supportsOriginalLayout = source === "janitor" || source === "datacat";
  const modal = ctx.ui.showModal({ title: "Card preview", width: 1080, maxHeight: 1000, persistent: true });
  const instance = ++pageSequence;
  const responsive = responsiveContent();
  function drawContent(field, html, url, kind) {
    responsive.render(field, () => {
      const media = supportsOriginalLayout && kind === "description" && mountOriginalCard(field, html, url, source, (cleanup) => responsive.track(field, cleanup)) ? new Map : appendPageContent(field, html, url, source, kind);
      if (kind === "description" || kind === "listing")
        imageViewer.bind(field);
      return media;
    });
  }
  const el = (tag, text = "", parent = modal.root) => {
    const n = document.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
  };
  const body = el("div");
  body.className = "jar-native info-popup";
  body.dataset.source = source;
  const releaseReader = fitReader(body);
  const cardSurface = el("div", "", body);
  cardSurface.className = "info-card-surface";
  const toolbar = el("header", "", cardSurface);
  toolbar.className = "info-preview-bar";
  const shellHeader = modal.root.parentElement?.previousElementSibling;
  if (modal.root.hasAttribute("data-spindle-modal") && shellHeader?.querySelector("h3")?.textContent === "Card preview") {
    shellHeader.style.display = "none";
    modal.root.parentElement.style.padding = "0";
    modal.root.parentElement.style.maxHeight = "inherit";
    modal.root.style.maxHeight = "inherit";
    body.classList.add("info-shell");
  }
  el("h3", "Card preview", toolbar);
  const headerActions = el("div", "", toolbar);
  headerActions.className = "info-preview-actions";
  const favoriteSlot = el("span", "", headerActions);
  favoriteSlot.className = "info-favorite-slot";
  const credit = el("a", "", headerActions);
  credit.className = "info-credit";
  credit.target = "_blank";
  credit.rel = "noopener noreferrer";
  const plainCredit = el("span", "", headerActions);
  plainCredit.className = "info-credit";
  const favoriteNotice = el("p", "", cardSurface);
  favoriteNotice.className = "info-favorite-status";
  favoriteNotice.hidden = true;
  favoriteNotice.setAttribute("role", "status");
  const updateProfile = wireSourceLink(credit, source, null, "Couldn’t open your browser. Copy the creator’s profile address to open it manually.", true);
  function showCreator(info) {
    const name = typeof info?.creator === "string" && info.creator.trim() || listingCreator;
    const sameCreator = name.replace(/^@/, "").toLowerCase() === listingCreator.replace(/^@/, "").toLowerCase();
    const anonymous = source === "chub" && (isAnonymousChubCreator(info) || sameCreator && isAnonymousChubCreator(card));
    const profile = anonymous ? null : creatorProfile(source, info) || (sameCreator ? creatorProfile(source, card) : null);
    const label = anonymous ? "Anonymous" : name ? "@" + name.replace(/^@+/, "") : "";
    credit.textContent = plainCredit.textContent = label;
    credit.setAttribute("aria-label", "View " + label + " on " + sourceName(source));
    updateProfile(label ? profile : null);
    plainCredit.hidden = !label || !!profile;
  }
  showCreator();
  const stage = el("div", "", cardSurface);
  stage.className = "info-stage";
  const content = el("div", "", stage);
  content.className = "info-scroll";
  content.tabIndex = 0;
  content.setAttribute("aria-label", "Character page content");
  const loading = previewLoading(ctx, stage, content);
  const imageViewer = createPreviewImageViewer(stage, content);
  const page = el("article", "", content);
  page.className = "info-page";
  const heading = el("header", "", page);
  heading.className = "info-heading";
  el("p", sourceName(source), heading).className = "info-source-badge";
  const title = el("h2", card.name || "Character", heading);
  const cover = el("div", "", page);
  cover.className = "info-cover";
  const image = el("img", "", cover);
  image.className = "info-avatar";
  image.decoding = "async";
  image.referrerPolicy = "no-referrer";
  const zoom = el("button", "Enlarge", cover);
  zoom.type = "button";
  zoom.className = "info-portrait-zoom";
  function portraitSize(expanded) {
    page.toggleAttribute("data-expanded-portrait", expanded);
    zoom.textContent = expanded ? "Reduce" : "Enlarge";
    zoom.setAttribute("aria-label", expanded ? "Reduce portrait" : "Enlarge portrait");
  }
  zoom.onclick = () => imageViewer.open(image);
  image.onload = () => page.toggleAttribute("data-tall-portrait", image.naturalHeight > 2 * image.naturalWidth);
  function showPortrait(url) {
    image.alt = title.textContent + " portrait";
    if (!url) {
      page.dataset.withoutCover = "";
      return;
    }
    const src = sourceImageUrl(url, source);
    if (image.getAttribute("src") === src)
      return;
    delete page.dataset.withoutCover;
    page.removeAttribute("data-tall-portrait");
    portraitSize(false);
    image.onerror = () => {
      page.dataset.withoutCover = "";
    };
    image.src = src;
    imageViewer.bind(cover);
  }
  const portrait = pageUrl(card.avatar, card.url);
  showPortrait(portrait);
  const metadata = el("div", "", page);
  metadata.className = "info-metadata";
  const details = el("div", "", page);
  details.className = "info-main";
  const chubListing = source === "chub";
  const status = el("p", "", content);
  status.className = "status";
  status.setAttribute("role", "status");
  status.hidden = true;
  const teaser = typeof card.description === "string" ? card.description.replace(/&nbsp;|&#160;|&#xa0;/gi, " ") : "";
  const listingHtml = chubListing && typeof card.descriptionHtml === "string" ? card.descriptionHtml : "";
  const listingTagline = chubListing && typeof card.tagline === "string" ? card.tagline : "";
  function showTags(parent, infoTags) {
    const labels = source === "saucepan" ? new Map(sourceTagOptions("saucepan").map((t) => [t.value, t.label])) : null;
    const tags = [...new Set([...Array.isArray(infoTags) ? infoTags : [], ...Array.isArray(card.tags) ? card.tags : []].filter((t) => typeof t === "string").map((t) => labels?.get(t) || t))].slice(0, 60);
    if (!tags.length)
      return;
    const group = el("div", "", parent);
    group.className = "info-tags";
    for (const tag of tags)
      el("span", tag, group);
  }
  function showDescription(panel, html, url, shortened, listingOnly = false) {
    const field = el("div", "", panel);
    field.className = "page-content";
    drawContent(field, html, url, listingOnly ? "listing" : "description");
    if (shortened)
      el("p", "Showing an excerpt of the listing description.", panel).className = "muted";
  }
  function showListingFallback() {
    if (details.firstChild || metadata.firstChild)
      return;
    const intro = listingTagline || (!listingHtml ? teaser : "");
    if (intro && !/(?:<|&lt;)\/?[a-z][\w:-]*(?:\s|\/?>|&gt;)/i.test(intro))
      el("p", intro, listingTagline ? metadata : details).className = "info-teaser";
    if (chubListing)
      showTags(metadata);
    if (listingHtml) {
      const section = el("section", "", details);
      section.className = "info-section";
      showDescription(section, listingHtml, card.url, card.listingTruncated === true, true);
    }
  }
  const footer = el("div", "", cardSurface);
  footer.className = "row info-footer";
  const extract = el("button", source === "janitor" ? "Extract" : "Download", footer);
  extract.type = "button";
  extract.className = "primary";
  extract.disabled = true;
  const retry = el("button", "Retry", footer);
  retry.type = "button";
  retry.hidden = true;
  const access = actions.access ? el("button", actions.access.label, footer) : null;
  if (access) {
    access.type = "button";
    access.disabled = true;
    access.onclick = async () => {
      access.disabled = true;
      try {
        await actions.access.run();
        modal.dismiss();
      } catch (e) {
        error(e.message);
      } finally {
        if (!closed)
          access.disabled = false;
      }
    };
  }
  const sourceLink = el("a", "Open on " + sourceName(source) + " ↗", footer);
  sourceLink.className = "info-source-link";
  sourceLink.target = "_blank";
  sourceLink.rel = "noopener noreferrer";
  const updateSourceLink = wireSourceLink(sourceLink, source, card.url);
  const originalUrl = pageUrl(card.url, card.url);
  const close = el("button", "Close", footer);
  close.type = "button";
  close.onclick = () => modal.dismiss();
  footer.prepend(sourceLink);
  footer.append(extract);
  extract.hidden = chubListing;
  let closed = false, assembling = false, canExtract = !chubListing;
  let favoriteCount = null;
  const mountFavorite = () => ["saucepan", "chub", "janitor"].includes(source) ? createCardFavorite(favoriteSlot, favoriteNotice, sourceName(source), actions.favorite, (state) => {
    favoriteCount = state.count;
    if (state.count !== null)
      metadata.querySelectorAll("[data-favorite-count]").forEach((el) => {
        el.textContent = state.count.toLocaleString();
      });
  }) : undefined;
  let favorite = source === "janitor" ? undefined : mountFavorite();
  favoriteSlot.hidden = !favorite;
  let chatGreetings, loadingGreetings = false, greetingError = "";
  let automaticGreetingsAttempted = false, showVersion = 0, greetingTimer;
  const greetingLifetime = new AbortController;
  let gallery;
  let updateGreetings;
  let previousFocus = null;
  const lorebookRoot = el("div", "", body);
  let lorebookOrigin, cardScroll = 0;
  const restoreCard = (focus = true) => {
    cardSurface.hidden = false;
    cardSurface.inert = false;
    content.scrollTop = cardScroll;
    if (focus && !body.inert)
      ((lorebookOrigin?.isConnected) ? lorebookOrigin : content).focus({ preventScroll: true });
    lorebookOrigin = undefined;
  };
  const lorebookPreview = createLorebookPreview(lorebookRoot, {
    source: source === "datacat" ? "datacat" : source === "saucepan" ? "saucepan" : source === "chub" ? "chub" : "janitor",
    load: (id, kind, signal) => actions.loadLorebook ? actions.loadLorebook(id, kind, signal) : Promise.reject(Error("Attachment pages are unavailable in this preview.")),
    back: () => restoreCard(),
    close: () => modal.dismiss(),
    resolved: (status) => {
      const label = lorebookOrigin?.querySelector(".info-lorebook-visibility");
      if (label && source === "janitor")
        label.textContent = attachmentPageLabel(status);
    },
    baseUrl: (detail, listing) => sourcePageUrl(detail, "janitor") || sourcePageUrl(listing, "janitor") || "https://janitorai.com/",
    render: (field, html, base) => appendPageContent(field, html, base, "janitor", "description")
  });
  function openLorebook(book, trigger) {
    if (closed || lorebookPreview.active || !actions.loadLorebook)
      return;
    imageViewer.close(false);
    gallery?.deactivate();
    cardScroll = content.scrollTop;
    lorebookOrigin = trigger;
    cardSurface.hidden = true;
    cardSurface.inert = true;
    lorebookPreview.open(book);
  }
  modal.onDismiss(() => {
    releaseReader();
    closed = true;
    clearTimeout(greetingTimer);
    greetingLifetime.abort();
    lorebookPreview.dispose();
    imageViewer.dispose();
    favorite?.dispose();
    gallery?.dispose();
    loading.finish();
    responsive.clear();
    actions.closed();
  });
  const error = (message) => {
    if (closed)
      return;
    showVersion++;
    clearTimeout(greetingTimer);
    imageViewer.close(false);
    if (assembling) {
      assembling = false;
      gallery?.dispose();
      gallery = undefined;
      responsive.clear();
      metadata.replaceChildren();
      details.replaceChildren();
    }
    loading.finish();
    showListingFallback();
    content.prepend(status);
    status.hidden = false;
    status.textContent = message;
    status.className = "status error";
    extract.disabled = !canExtract;
    if (access)
      access.disabled = false;
    retry.hidden = false;
  };
  extract.onclick = async () => {
    if (!canExtract || lorebookPreview.active)
      return;
    extract.disabled = true;
    try {
      await actions.extract();
      if (!closed)
        modal.dismiss();
    } catch (e) {
      error(e.message);
    } finally {
      if (!closed)
        extract.disabled = !canExtract;
    }
  };
  retry.onclick = async () => {
    if (closed)
      return;
    imageViewer.close(false);
    loading.begin();
    status.hidden = true;
    retry.hidden = true;
    extract.disabled = true;
    if (chubListing) {
      canExtract = false;
      extract.hidden = true;
    }
    try {
      await actions.retry();
    } catch (e) {
      error(e.message);
    }
  };
  return {
    dismiss: () => modal.dismiss(),
    setCovered(covered) {
      if (covered) {
        imageViewer.close(false);
        lorebookPreview.closeImages();
      }
      if (closed)
        return;
      if (covered)
        previousFocus = body.contains(document.activeElement) ? document.activeElement : null;
      body.inert = covered;
      if (!covered) {
        if (lorebookPreview.active)
          lorebookPreview.focus();
        else
          (previousFocus?.isConnected && !previousFocus.closest("[inert]") ? previousFocus : content.inert ? close : content).focus({ preventScroll: true });
      }
    },
    error,
    show(info) {
      if (closed)
        return;
      if (lorebookPreview.active) {
        lorebookPreview.reset();
        restoreCard(false);
      }
      imageViewer.close(false);
      cardSurface.onkeydown = null;
      loading.begin();
      assembling = true;
      const version = ++showVersion;
      clearTimeout(greetingTimer);
      let automaticGreetings;
      gallery?.dispose();
      gallery = undefined;
      responsive.clear();
      const url = pageUrl(info.url, card.url) || originalUrl || "";
      updateSourceLink(info.url);
      showCreator(info);
      if (source === "janitor" && !favorite) {
        favorite = mountFavorite();
        favoriteSlot.hidden = !favorite;
      }
      title.textContent = info.name || card.name || "Character";
      const avatar = pageUrl(info.avatar, url) || portrait;
      showPortrait(avatar);
      metadata.replaceChildren();
      details.replaceChildren();
      const tagline = typeof info.tagline === "string" && info.tagline.trim() || listingTagline;
      if (tagline)
        el("p", tagline.slice(0, 1000), metadata).className = "info-tagline";
      showTags(metadata, info.tags);
      const stats = (Array.isArray(info.stats) ? info.stats : []).slice(0, 6).filter((s) => s && typeof s.label === "string" && typeof s.value === "number" && Number.isSafeInteger(s.value) && s.value >= 0);
      if (stats.length) {
        const facts = el("dl", "", metadata);
        facts.className = "info-facts";
        for (const stat of stats) {
          const fact = el("div", "", facts);
          el("dt", stat.label.slice(0, 40), fact);
          const value = el("dd", stat.value.toLocaleString(), fact);
          if (["saucepan", "chub"].includes(source) && stat.label === "Favorites") {
            value.dataset.favoriteCount = "";
            if (favoriteCount !== null)
              value.textContent = favoriteCount.toLocaleString();
          }
        }
      }
      if (info.notice)
        el("p", info.notice, details).className = "status";
      else if (chubListing && info.definitionPublic === false)
        el("p", "Chub did not supply a downloadable definition for this card.", details).className = "status";
      const nav = el("div", "", details);
      nav.className = "info-section-tabs";
      nav.setAttribute("role", "tablist");
      nav.setAttribute("aria-label", "Character page sections");
      const sections = [];
      let galleryPanel;
      let sectionSelect;
      const select = (index) => {
        if (sectionSelect)
          sectionSelect.selectedIndex = index;
        sections.forEach((item, i) => {
          item.panel.hidden = i !== index;
          item.button.tabIndex = i === index ? 0 : -1;
          item.button.setAttribute("aria-selected", String(i === index));
        });
        if (galleryPanel === sections[index].panel)
          gallery?.open();
        else
          gallery?.deactivate();
      };
      function section(label) {
        const index = sections.length, b = el("button", label, nav);
        b.type = "button";
        b.id = `card-info-${instance}-tab-${index}`;
        b.setAttribute("role", "tab");
        const panel = el("section", "", details);
        panel.className = "info-section";
        panel.id = `card-info-${instance}-section-${index}`;
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-labelledby", b.id);
        b.setAttribute("aria-controls", panel.id);
        b.onclick = () => select(index);
        sections.push({ button: b, panel });
        return panel;
      }
      const description = section("Description");
      if (info.descriptionHtml || listingHtml)
        showDescription(description, info.descriptionHtml || listingHtml, url, !info.descriptionHtml && card.listingTruncated === true, !info.descriptionHtml || info.descriptionIsListingExcerpt === true);
      else
        el("p", "No public description was supplied.", description).className = "muted";
      const greetings = Array.isArray(info.greetingItems) ? info.greetingItems.slice(0, 30).filter((g) => g && typeof g === "object") : (Array.isArray(info.greetings) ? info.greetings.slice(0, 30) : []).map((html, i) => ({ html, title: i === 0 ? "First greeting" : `Alternate greeting ${i}` }));
      const greetingCount = Number.isSafeInteger(info.greetingCount) && info.greetingCount >= greetings.length && info.greetingCount <= 1e4 ? info.greetingCount : greetings.length;
      const canLoadGreetings = source === "janitor" && !!actions.loadGreetings;
      if (greetings.length || greetingCount || canLoadGreetings) {
        const label = source === "saucepan" ? "Starting scenarios" : "Greetings";
        const index = sections.length, panel = section(label);
        const load = canLoadGreetings ? el("button", "Retry loading greetings", panel) : null;
        const message = load ? el("p", "", panel) : null;
        const pager = el("div", "", panel);
        const renderPager = () => {
          const selected = Number(pager.querySelector('[aria-label="Greeting number"]')?.value || 1) - 1;
          pager.replaceChildren();
          const items = chatGreetings?.greetingItems ?? greetings, total = chatGreetings?.greetingCount ?? greetingCount;
          sections[index].button.textContent = total ? label + " · " + total : label;
          if (sectionSelect)
            sectionSelect.options[index].textContent = sections[index].button.textContent;
          if (total > items.length)
            el("p", `Showing ${items.length} of ${total}. Remaining entries are not included in this preview.`, pager).className = "muted";
          const anchor = el("div", "", pager);
          anchor.className = "info-greeting-anchor";
          anchor.setAttribute("aria-hidden", "true");
          createGreetingPager(pager, items, (field, html) => drawContent(field, html, url, "greeting"), content, anchor, cardSurface, selected);
        };
        let rendered = chatGreetings;
        const needsMore = () => !!chatGreetings && chatGreetings.greetingItems.length < Math.min(chatGreetings.greetingCount, 30);
        const needsInitial = () => !chatGreetings && (greetings.length < Math.min(greetingCount, 30) || !greetings.length || !greetings[0].locked && !String(greetings[0].html ?? "").trim());
        renderPager();
        updateGreetings = () => {
          if (!load || !message || closed)
            return;
          load.hidden = loadingGreetings || !greetingError && !needsMore();
          load.disabled = loadingGreetings;
          message.textContent = greetingError || (loadingGreetings ? "Loading greetings… This can create a chat in your JanitorAI history." : needsMore() ? "Some greetings could not be read. Retrying opens the same chat." : chatGreetings ? "Greetings loaded from your JanitorAI chat." : needsInitial() ? "Greetings load automatically after the description. This can create a chat in your JanitorAI history." : "");
          message.hidden = !message.textContent;
          message.className = greetingError ? "status error" : "muted";
          if (rendered !== chatGreetings) {
            rendered = chatGreetings;
            renderPager();
          }
        };
        if (load && message) {
          load.type = "button";
          load.className = "primary";
          message.setAttribute("role", "status");
          const loadMissing = async () => {
            if (closed || loadingGreetings || chatGreetings && !needsMore())
              return;
            automaticGreetingsAttempted = true;
            loadingGreetings = true;
            greetingError = "";
            updateGreetings?.();
            try {
              const result = await actions.loadGreetings(greetingLifetime.signal);
              if (closed)
                return;
              if (!result?.greetingItems?.length)
                throw Error("JanitorAI did not return any opening greetings.");
              chatGreetings = result;
            } catch (e) {
              greetingError = e.message;
            } finally {
              loadingGreetings = false;
              if (!closed)
                updateGreetings?.();
            }
          };
          load.onclick = loadMissing;
          if (needsInitial() && !automaticGreetingsAttempted)
            automaticGreetings = loadMissing;
          updateGreetings();
        }
      }
      const images = Array.isArray(info.gallery) ? info.gallery.filter((image) => image?.url && (actions.includeNsfw || !image.nsfw)) : [];
      const covers = source === "chub" ? [...new Set([...info.galleryCovers ?? [], ...card.galleryCovers ?? [], avatar].filter(Boolean))] : avatar || undefined;
      const remote = info.galleryId != null && actions.loadGallery ? (signal) => actions.loadGallery(info.galleryId, covers, signal) : undefined;
      if (remote || extraGallery(images, avatar, source === "saucepan")) {
        galleryPanel = section("Gallery");
        gallery = createCardGallery(galleryPanel, details, source, images, remote, ctx.components, (items, index, trigger) => imageViewer.openGallery(items.map((item) => ({ src: sourceImageUrl(item.url, source), label: item.label })), index, trigger));
      }
      if (["janitor", "chub", "saucepan", "datacat"].includes(source) && (Array.isArray(info.lorebooks) || Array.isArray(info.scripts) || actions.loadLorebook)) {
        let listAttachments = function(kind, items) {
          const panel = el("section", "", attachments), heading = kind === "script" ? "Scripts" : "Lorebooks", known = Array.isArray(items);
          panel.setAttribute("aria-label", heading);
          el("h3", heading, panel);
          const seen = new Set;
          const entries = known ? items.filter((entry) => {
            if (entry?.kind !== kind || typeof entry.id !== "string" || !entry.id.trim() || entry.id.length > 200 || seen.has(entry.id))
              return false;
            seen.add(entry.id);
            return true;
          }).slice(0, 256) : [];
          if (!entries.length)
            el("p", source === "datacat" ? "No embedded lorebook is confirmed in the preview metadata." : known ? "No " + heading.toLowerCase() + " are attached to this card." : (kind === "script" ? "Script" : "Lorebook") + " attachment information is unavailable.", panel).className = "muted";
          else {
            const list = el("div", "", panel);
            list.className = "info-lorebooks";
            for (const entry of entries) {
              const title = typeof entry.title === "string" && entry.title.trim() ? entry.title : "Untitled " + kind;
              const canOpen = entry.canOpen === true || entry.canOpen === undefined && entry.visibility === "public";
              const button = canOpen && actions.loadLorebook ? el("button", "", list) : null;
              const box = button ?? el("article", "", list);
              box.dataset.kind = kind;
              box.className = "info-lorebook-card";
              if (button) {
                button.type = "button";
                button.setAttribute("aria-label", "Open " + kind + ": " + title);
              } else
                box.setAttribute("aria-label", title);
              el("strong", title, box);
              if (typeof entry.description === "string" && entry.description.trim()) {
                const template = document.createElement("template");
                template.innerHTML = entry.description.slice(0, 20000);
                template.content.querySelectorAll("script,style,iframe,object,embed").forEach((node) => node.remove());
                const description = (template.content.textContent || "").replace(/\s+/g, " ").trim();
                if (description)
                  el("span", button && description.length > 280 ? description.slice(0, 280) + "…" : description, box).className = "info-lorebook-description";
              }
              el("span", source === "saucepan" ? "Attached lorebook" : source === "chub" || source === "datacat" ? entry.attachmentType === "embedded" ? "Embedded lorebook" : "Linked lorebook" : attachmentPageLabel(entry), box).className = "info-lorebook-visibility";
              const attachment = { ...entry, title };
              if (button)
                button.onclick = () => openLorebook(attachment, button);
            }
            if (!actions.loadLorebook)
              el("p", heading + " pages are unavailable in this preview.", panel).className = "muted";
            if (seen.size > entries.length)
              el("p", `Showing ${entries.length} of ${seen.size} attached ${heading.toLowerCase()}.`, panel).className = "muted";
          }
        };
        const attachments = section(source === "janitor" ? "Lorebooks & scripts" : "Lorebooks");
        if (typeof info.lorebookNotice === "string" && info.lorebookNotice.trim())
          el("p", info.lorebookNotice, attachments).className = "status";
        listAttachments("lorebook", info.lorebooks);
        if (source === "datacat" && info.lorebookExportCheck === true && actions.loadLorebook) {
          const check = el("button", "Check card export for lorebook", attachments);
          check.type = "button";
          check.onclick = () => openLorebook({ id: "embedded", title: "Card lorebook", kind: "lorebook", attachmentType: "embedded", visibility: "unknown", canOpen: true }, check);
        }
        if (source === "janitor")
          listAttachments("script", info.scripts);
      }
      if (info.definitionHtml) {
        const field = el("div", "", section("Character definition"));
        field.className = "page-content";
        drawContent(field, info.definitionHtml, url, "other");
      }
      if (info.scenarioHtml) {
        const field = el("div", "", section("Scenario"));
        field.className = "page-content";
        drawContent(field, info.scenarioHtml, url, "other");
      }
      sectionSelect = compactSectionPicker(nav, "Card section", sections.map((s) => s.button), select);
      select(0);
      status.hidden = true;
      content.append(status);
      canExtract = !(["chub", "saucepan", "datacat"].includes(source) && info.definitionPublic === false);
      extract.disabled = !canExtract;
      extract.hidden = chubListing && !canExtract;
      if (access)
        access.disabled = false;
      retry.hidden = true;
      assembling = false;
      loading.ready(image, () => {
        if (automaticGreetings && !closed && version === showVersion)
          greetingTimer = setTimeout(() => {
            if (!closed && version === showVersion)
              automaticGreetings();
          }, 0);
      });
    }
  };
}

// extension/src/login-view.ts
var loginViewCss = `
.jar-native.login-view{position:relative;padding:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;height:min(790px,calc(var(--login-viewport,100dvh) - 110px));min-height:160px;overflow:auto;width:100%;min-width:0}
.login-view *{box-sizing:border-box}.login-view [hidden]{display:none!important}
.login-view .login-toolbar{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}
.login-view .login-toolbar::after{content:'';position:absolute;inset:auto 0 -1px;height:2px;background:var(--cp-accent,#bc9ee7);opacity:0;pointer-events:none}
.login-view .login-toolbar[data-sending=true]::after{opacity:1;transition:opacity .12s ease .32s}
@media(prefers-reduced-motion:reduce){.login-view .login-toolbar[data-sending=true]::after{transition-duration:0s}}
.jar-native.login-view[data-fit=true]{height:100%;min-height:0;padding:0;gap:0;overflow:hidden}
.login-view[data-fit=true] .login-toolbar{padding:4px 9px;border-bottom:1px solid var(--lumiverse-border,#ffffff25)}
.login-view .login-identity{display:flex;flex:1;min-width:0;flex-direction:column;align-items:flex-start}
.login-view .login-title{font-size:15px;font-weight:600}
.login-view .login-identity select{flex:none;width:100%}
.login-view[data-fit=true] .login-status:not(:empty),.login-view[data-fit=true] .google-help{padding:6px 10px}
.login-view[data-fit=true] .google-help{overflow:auto}
.login-view[data-fit=true] .login-stage{min-height:0;border:0;border-radius:0}
.login-view .login-host{font-size:13px;color:var(--cp-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;min-width:0}
.jar-native.login-view .login-touch-surface{display:block;margin:0;padding:0}.login-view .login-toolbar button{flex:none}.login-view select{min-width:0;max-width:100%;font-size:16px;flex:1}
.login-view .login-stage{position:relative;overflow:auto;min-height:60px;flex:1;background:var(--cp-panel,#15131b);border:1px solid #ffffff25;border-radius:10px;overscroll-behavior:contain}
.login-view .login-wait{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:16px;padding:24px;text-align:center;color:var(--cp-muted,#c7becf);font-size:15px}
.login-view .login-wait .cp-spinner{color:var(--cp-accent,#bc9ee7)}
.jar-native.login-view .login-wait .cp-spinner:empty::before{width:26px;height:26px;border-width:3px}
.login-view .login-page{container-type:inline-size}
@media(prefers-reduced-motion:no-preference){
 .login-view .login-page:not([hidden]){animation:cb-signin-ready .14s ease-out}
 @keyframes cb-signin-ready{from{opacity:0}to{opacity:1}}
}
@media(prefers-reduced-motion:reduce){.jar-native.login-view .login-wait .cp-spinner:empty::before{animation:none}}
.jar-native.login-view .login-screen{display:block;float:none;width:100%;height:auto;max-width:none;max-height:none;object-fit:contain;margin:0 auto;border:0;border-radius:0;touch-action:pan-y;user-select:none;cursor:pointer}
.jar-native.login-view .login-screen[aria-busy=true]{cursor:progress}
.login-view button{min-width:44px;min-height:44px;padding:8px 10px;font-size:14px;touch-action:manipulation}.login-view button:disabled{opacity:.5;cursor:wait}
.login-view .login-status{flex:none;font-size:13px;line-height:1.35;margin:0;min-height:1.35em;color:var(--text-secondary,#c7becf)}.login-view .login-status[data-error=true]{color:#ffbc9b}

.login-view .login-entry{position:absolute;width:1px;height:1px;clip-path:inset(50%);pointer-events:none}
.login-view .login-status[data-overlay=true][data-error=true]{position:absolute;z-index:5;bottom:8px;left:8px;right:8px;padding:6px 10px;border-radius:6px;background:var(--cp-panel,#15131b);pointer-events:none}
.login-view .login-status:empty{display:none}
.login-view .login-status[data-sending=true],.login-view[data-waiting=true] .login-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none}
.login-view .google-help{display:grid;gap:12px;line-height:1.45}
.login-view .google-help p{margin:0}
.jar-native.login-view .google-help button,.jar-native.login-view a.login-settings-link{display:flex;align-items:center;justify-content:center;text-align:center;width:100%;min-height:48px;padding:10px 14px;border-radius:9px;font:inherit;cursor:pointer}
.jar-native.login-view a.login-settings-link{border:1px solid #ffffff30;background:var(--bg-secondary,#292334);color:inherit;text-decoration:none}
.login-view .login-settings-link:focus-visible{outline:3px solid currentColor;outline-offset:2px}
.login-view .login-page{position:relative;width:100%;margin:0 auto}
.login-view .live-keyboard{position:absolute;display:block;margin:0;z-index:1}
.login-view .login-draft{position:absolute;display:flex;align-items:center;overflow:hidden;pointer-events:none;white-space:pre;user-select:none}
.jar-native.login-view .login-draft,.jar-native.login-view .live-keyboard input:not([type=checkbox]){
 padding:0 var(--field-padding,10px);font:var(--field-size,16px) system-ui;
 background:var(--field-bg,var(--cp-raised,#211d29));color:var(--field-fg,var(--cp-text,#fff));
 border:1px solid transparent;border-radius:var(--field-radius,8px)
}
.jar-native.login-view .live-keyboard input:not([type=checkbox]){width:100%;height:100%;min-height:0;margin:0;outline:none;caret-color:currentColor;border-color:var(--cp-accent,#bc9ee7)}
.jar-native.login-view .live-keyboard input::placeholder{color:inherit;opacity:.7}
.jar-native.login-view .live-keyboard input::-ms-reveal{display:none}
.jar-native.login-view .live-keyboard input::-ms-clear{display:none}
@media(pointer:coarse){.jar-native.login-view .live-keyboard input:not([type=checkbox]),.jar-native.login-view .login-draft{font-size:max(16px,var(--field-size,16px))}}
.login-view .login-stage{overflow-anchor:none;touch-action:pan-y;-webkit-overflow-scrolling:touch}

@media(max-height:550px){.jar-native.login-view{gap:4px;padding:6px}}
`;
function createLoginView(ctx, source, access, actions) {
  const modal = ctx.ui.showModal({ title: "Sign in to " + sourceName(source), width: 480, maxHeight: access?.desktop ? 360 : 940, persistent: true });
  if (access?.desktop) {
    const panel = document.createElement("div");
    panel.className = "jar-native google-help";
    const info = document.createElement("p");
    info.setAttribute("role", "status");
    info.textContent = "Finish signing in to " + sourceName(source) + " in the separate browser window on the computer running Lumiverse. This dialog closes when your account is confirmed.";
    const hint = document.createElement("p");
    hint.className = "muted";
    hint.textContent = "If no window appears, cancel and choose Sign in to use the panel here.";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel sign-in";
    panel.append(info, hint, cancel);
    modal.root.append(panel);
    let finished = false, closed = false;
    const dismiss = () => {
      if (!closed)
        modal.dismiss();
    };
    cancel.onclick = dismiss;
    modal.onDismiss(() => {
      if (closed)
        return;
      closed = true;
      if (!finished)
        actions.cancel().catch(() => {});
    });
    return { finish() {
      finished = true;
      dismiss();
    }, dismiss, connect() {} };
  }
  const body = document.createElement("div");
  body.className = "jar-native login-view";
  modal.root.append(body);
  const add = (tag, value, parent = body) => {
    const n = document.createElement(tag);
    n.textContent = value;
    parent.append(n);
    return n;
  };
  const toolbar = add("div", "");
  toolbar.className = "login-toolbar";
  const identity = add("div", "", toolbar);
  identity.className = "login-identity";
  const wrap = modal.root.parentElement, header = wrap?.previousElementSibling;
  if (modal.root.hasAttribute("data-spindle-modal") && wrap?.parentElement && header?.querySelector("h3")?.textContent === "Sign in to " + sourceName(source)) {
    header.style.display = "none";
    Object.assign(wrap.parentElement.style, { height: "100%" });
    Object.assign(wrap.style, { padding: "0", minHeight: "0", overflow: "hidden", display: "flex", flexDirection: "column" });
    Object.assign(modal.root.style, { flex: "1", minHeight: "0" });
    body.dataset.fit = "true";
    add("strong", "Sign in to " + sourceName(source), identity).className = "login-title";
  }
  const domain = { janitor: "janitorai.com", saucepan: "saucepan.ai", chub: "chub.ai", datacat: "datacat.run" }[source];
  const host = add("span", domain, identity);
  host.className = "login-host";
  const tabs = add("select", "", identity);
  tabs.setAttribute("aria-label", "Sign-in page");
  tabs.hidden = true;
  const cancel = add("button", "Cancel", toolbar);
  cancel.type = "button";
  cancel.setAttribute("aria-label", "Cancel sign-in");
  const status = add("p", "Opening sign-in…");
  status.className = "login-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const retryFrame = add("button", "Retry sign-in page");
  retryFrame.type = "button";
  retryFrame.hidden = true;
  retryFrame.onclick = () => {
    if (!polling && !busy && !closed && !closing) {
      retryFrame.hidden = true;
      showWait("Reconnecting…");
      refresh();
    }
  };
  const googleHelp = add("div", "");
  googleHelp.className = "google-help";
  googleHelp.hidden = true;
  const instructions = {
    chub: "Sign in to Chub.ai in your browser. Close this panel and open the Chub.ai account menu in Browse. Choose “Sign in another way?” to connect with an access token.",
    datacat: "Close this panel, choose Datacat on Browse, and tap its account status. Choose Link Datacat account to open Datacat in your browser.",
    saucepan: "Close this panel and use a sign-in method offered directly by Saucepan."
  };
  if (source === "janitor") {
    add("p", "Enter the email linked to your JanitorAI account in the Email field, then enter your JanitorAI password.", googleHelp);
    const email = add("button", "Use email and password", googleHelp);
    email.type = "button";
    email.className = "primary";
    email.onclick = () => {
      if (busy || closing || closed)
        return;
      const siteTab = Array.from(tabs.options).find((tab) => ["janitorai.com", "www.janitorai.com"].includes(tab.text));
      if (siteTab)
        act({ kind: "select", pageId: siteTab.value }, "Opening email sign-in…");
      else
        closeSignIn(true);
    };
    const setup = add("p", "", googleHelp);
    add("strong", "Haven’t set a JanitorAI password yet? ", setup);
    setup.append("Open account settings, sign in with Google if prompted, then create a password under Security. Return here and choose Use email and password.");
  } else
    add("p", instructions[source], googleHelp);
  if (source === "janitor" || source === "chub") {
    const link = add("a", source === "chub" ? "Open Chub.ai’s Tokens page" : "Open JanitorAI account settings", googleHelp);
    link.className = "login-settings-link";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    wireSourceLink(link, source, source === "chub" ? "https://chub.ai/my_stages?active=tokens" : "https://janitorai.com/profile-settings", "Open this address in your browser.");
  }
  const stage = add("div", "");
  stage.className = "login-stage";
  const wait = add("div", "", stage);
  wait.className = "login-wait";
  wait.setAttribute("aria-hidden", "true");
  const icon = add("span", "", wait);
  const waitLabel = add("span", "", wait);
  const spin = spinnerSlot(icon, ctx.components, 24);
  spin(true);
  let firstFrame = true;
  const pageSurface = add("div", "", stage);
  pageSurface.className = "login-page";
  const entry = add("span", "", pageSurface);
  entry.className = "login-entry";
  entry.tabIndex = -1;
  entry.setAttribute("aria-label", "Enter sign-in fields");
  const touchSurface = add("label", "", pageSurface);
  touchSurface.className = "login-touch-surface";
  const screen = add("img", "", touchSurface);
  screen.className = "login-screen";
  screen.alt = sourceName(source) + " interactive sign-in page";
  screen.draggable = false;
  screen.hidden = true;
  screen.setAttribute("aria-label", "Sign-in page. Tap a field to type or swipe to scroll.");
  const keyboardLabel = add("span", "", pageSurface);
  keyboardLabel.className = "live-keyboard";
  keyboardLabel.hidden = true;
  const keyboard = add("input", "", keyboardLabel);
  keyboard.autocomplete = "off";
  keyboard.spellcheck = false;
  keyboard.maxLength = 4096;
  keyboard.setAttribute("autocapitalize", "none");
  keyboard.setAttribute("aria-label", "Remote keyboard");
  let closed = false, closing = false, finished = false, busy = false, polling = false, expired = false, frame = null, timer;
  let refreshPending = false, queuedPress = false, revision = 0, inFlight = false, activeUntil = 0;
  let endTimer;
  const opening = "Opening " + sourceName(source) + "…";
  function showWait(label) {
    body.dataset.waiting = "true";
    wait.hidden = false;
    pageSurface.hidden = true;
    spin(true);
    if (waitLabel.textContent !== label)
      waitLabel.textContent = label;
    message(label);
  }
  function hideWait() {
    body.dataset.waiting = "false";
    wait.hidden = true;
    spin(false);
  }
  const win = document.defaultView, viewport = win?.visualViewport;
  let layoutFrame;
  function fitFocusedField() {
    layoutFrame = undefined;
    if (closed || !win)
      return;
    const height = viewport?.height ?? win.innerHeight, top = viewport?.offsetTop ?? 0;
    if (height <= 0)
      return;
    body.style.setProperty("--login-viewport", height + "px");
    const inline = !keyboardLabel.hidden && keyboard.matches(":focus");
    if (!inline) {
      body.style.removeProperty("max-height");
      return;
    }
    const panel = body.getBoundingClientRect(), scale = panel.width / body.offsetWidth || 1;
    const bottom = top + height;
    body.style.maxHeight = Math.max(0, Math.floor((bottom - panel.top) / scale)) + "px";
    const clip = stage.getBoundingClientRect();
    const visibleTop = Math.max(clip.top, top), visibleBottom = Math.min(clip.bottom, bottom);
    if (visibleBottom <= visibleTop)
      return;
    const { top: fieldTop, bottom: fieldBottom } = keyboard.getBoundingClientRect();
    const margin = Math.min(20 * scale, Math.max(0, (visibleBottom - visibleTop - (fieldBottom - fieldTop)) / 2));
    const delta = fieldTop < visibleTop ? fieldTop - visibleTop - margin : fieldBottom > visibleBottom ? fieldBottom - visibleBottom + margin : 0;
    if (Math.abs(delta) >= 1)
      stage.scrollTop += delta / scale;
  }
  function scheduleLayout() {
    if (!closed && win && layoutFrame === undefined)
      layoutFrame = win.requestAnimationFrame(fitFocusedField);
  }
  viewport?.addEventListener("resize", scheduleLayout);
  viewport?.addEventListener("scroll", scheduleLayout);
  win?.addEventListener("resize", scheduleLayout);
  const layoutObserver = win?.ResizeObserver ? new win.ResizeObserver(scheduleLayout) : undefined;
  layoutObserver?.observe(stage);
  layoutObserver?.observe(pageSurface);
  scheduleLayout();
  function message(value, error = false, sending = false) {
    status.dataset.sending = toolbar.dataset.sending = String(sending);
    status.dataset.error = String(error);
    status.dataset.overlay = String(error && !!frame && !screen.hidden);
    if (status.textContent !== value)
      status.textContent = value;
  }
  function enable() {
    tabs.disabled = busy;
    retryFrame.disabled = busy || polling;
    screen.setAttribute("aria-busy", String(busy));
  }
  async function dispatch(value) {
    revision++;
    inFlight = true;
    try {
      await actions.request("login-input", { ...access, input: { frameId: frame?.id, ...value } });
    } finally {
      inFlight = false;
      activeUntil = Date.now() + 1800;
      if (!closed && !closing && !busy) {
        if (polling)
          refreshPending = true;
        else {
          clearTimeout(timer);
          timer = setTimeout(() => void refresh(), 0);
        }
      }
    }
  }
  async function act(value, success = "Page updated.") {
    if (closed || busy || !frame && value.kind !== "select")
      return false;
    busy = true;
    enable();
    message("Sending to the sign-in page…", false, true);
    try {
      await dispatch(value);
      if (!closed)
        message(success);
      return true;
    } catch (error) {
      if (!closed) {
        const text = error.message;
        if (actions.onEnded && /sign-in window is unavailable|has expired/i.test(text))
          actions.onEnded();
        else
          message(/previous input|slow down/i.test(text) ? "Please wait a moment and try again." : "The page changed. Try that action again.", true);
      }
      return false;
    } finally {
      busy = false;
      if (!closed) {
        enable();
        if (polling)
          refreshPending = true;
        else
          refresh();
      }
    }
  }
  const drafts = new Map;
  let lastSubmit;
  const pendingFields = new Map;
  function clearPending() {
    for (const node of pendingFields.values())
      node.remove();
    pendingFields.clear();
  }
  function holdField() {
    const field = target?.field;
    if (!field?.id || !drafts.has(field.id))
      return;
    const node = add("span", field.password ? "•".repeat(Math.min(32, keyboard.value.length)) : keyboard.value, pageSurface);
    node.className = "login-draft";
    node.setAttribute("aria-hidden", "true");
    positionKeyboard(field, node);
    pendingFields.get(field.id)?.remove();
    pendingFields.set(field.id, node);
  }
  let draftForm;
  let target, sequence = 0, editTimer;
  let ordered = Promise.resolve(), version = 0, composing = false;
  function resetKeyboard() {
    entry.tabIndex = frame?.fields?.length ? 0 : -1;
    clearTimeout(editTimer);
    target = undefined;
    keyboard.value = "";
    keyboard.blur();
    keyboardLabel.hidden = true;
    composing = false;
    scheduleLayout();
  }
  function stopTyping() {
    version++;
    queuedPress = false;
    clearPending();
    resetKeyboard();
  }
  function schedule(action) {
    const generation = version;
    ordered = ordered.then(async () => {
      if (closed || generation !== version)
        return;
      try {
        await action();
      } catch {
        if (!closed && generation === version) {
          stopTyping();
          drafts.clear();
          message("The sign-in page changed or the input could not be confirmed. Tap the field again to continue.", true);
        }
      }
    });
  }
  function flush() {
    clearTimeout(editTimer);
    const current = target;
    if (!current?.dirty)
      return;
    current.dirty = false;
    if (current.pendingEdit) {
      current.pendingEdit.value = keyboard.value;
      return;
    }
    const edit = { value: keyboard.value };
    current.pendingEdit = edit;
    schedule(async () => {
      current.pendingEdit = undefined;
      if (frame?.pageId !== current.page)
        throw Error("Page changed");
      await dispatch({ kind: "touch-edit", editorId: current.id, text: edit.value });
    });
  }
  function positionKeyboard(field, node = keyboardLabel) {
    node.style.left = field.x * 100 + "%";
    node.style.top = field.y * 100 + "%";
    node.style.width = (field.right - field.x) * 100 + "%";
    node.style.height = (field.bottom - field.y) * 100 + "%";
    const m = field.metrics;
    const channel = (rgb) => Array.isArray(rgb) && rgb.length === 3 && rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) ? "rgb(" + rgb.join(",") + ")" : "";
    const bg = channel(m?.bg), fg = channel(m?.fg);
    node.style.setProperty("--field-bg", bg && fg ? bg : "");
    node.style.setProperty("--field-fg", bg && fg ? fg : "");
    const scaled = (value, min, max) => typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) * 100 / (frame?.width || 440) + "cqw" : "";
    node.style.setProperty("--field-size", scaled(m?.size, 13, 22));
    node.style.setProperty("--field-padding", scaled(m?.padding, 2, 48));
    node.style.setProperty("--field-radius", scaled(m?.radius, 0, 30));
  }
  function nextInputIndex(index, direction = 1) {
    const fields = frame?.fields || [];
    const field = fields[index];
    if (!field || field.group === undefined && direction > 0 && field.password)
      return -1;
    for (let i = index + direction;i >= 0 && i < fields.length; i += direction) {
      if (fields[i].group === field.group)
        return i;
    }
    return -1;
  }
  function focusField(field, index, x, y) {
    revision++;
    remaining = 0;
    flush();
    holdField();
    keyboard.value = "";
    composing = false;
    queuedPress = false;
    if (field.id) {
      pendingFields.get(field.id)?.remove();
      pendingFields.delete(field.id);
    }
    const current = { id: "field-" + ++sequence, page: frame.pageId, field, index, dirty: false };
    entry.tabIndex = -1;
    target = current;
    positionKeyboard(field);
    keyboard.type = field.password ? "password" : "text";
    keyboard.inputMode = field.email ? "email" : "text";
    keyboard.setAttribute("aria-label", field.password ? "Password" : field.email ? "Email" : "Sign-in field");
    keyboard.setAttribute("enterkeyhint", nextInputIndex(index) >= 0 ? "next" : "go");
    const draft = field.id ? drafts.get(field.id) : undefined;
    keyboard.value = draft ?? "";
    keyboard.placeholder = field.filled && draft === undefined ? "Type to replace" : "";
    keyboardLabel.hidden = false;
    if (!keyboard.matches(":focus"))
      keyboard.focus({ preventScroll: true });
    scheduleLayout();
    const frameId = frame.id;
    schedule(async () => {
      await dispatch({ kind: "touch-focus", editorId: current.id, fieldId: field.id, expectedText: draft, x, y, frameId });
      if (target === current)
        message("");
    });
  }
  entry.onfocus = () => {
    if (target || busy || queuedPress || closed || closing || screen.hidden || !frame)
      return;
    const fields = frame.fields || [];
    const primary = fields.find((f) => f.password) ?? fields.find((f) => f.email) ?? fields[0];
    if (!primary)
      return;
    const index = fields.findIndex((f) => f.group === primary.group);
    const first = fields[index];
    focusField(first, index, (first.x + first.right) / 2, (first.y + first.bottom) / 2);
  };
  keyboard.oninput = () => {
    if (target) {
      lastSubmit = undefined;
      target.dirty = true;
      if (target.field.id)
        drafts.set(target.field.id, keyboard.value);
      if (!composing) {
        clearTimeout(editTimer);
        editTimer = setTimeout(flush, 160);
      }
    }
  };
  keyboard.addEventListener("compositionstart", () => {
    composing = true;
    clearTimeout(editTimer);
  });
  keyboard.addEventListener("compositionend", () => {
    composing = false;
    if (target) {
      lastSubmit = undefined;
      target.dirty = true;
      clearTimeout(editTimer);
      editTimer = setTimeout(flush, 160);
    }
  });
  keyboard.onkeydown = (event) => {
    if (!target || event.isComposing || composing || event.altKey || event.metaKey || event.ctrlKey)
      return;
    const tab = event.key === "Tab";
    if (!tab && event.key !== "Enter")
      return;
    const current = target, nextIndex = nextInputIndex(current.index, tab && event.shiftKey ? -1 : 1), nextField = frame?.fields?.[nextIndex];
    if (tab && !nextField)
      return;
    event.preventDefault();
    if (nextField)
      focusField(nextField, nextIndex, (nextField.x + nextField.right) / 2, (nextField.y + nextField.bottom) / 2);
    else
      touchAction({ kind: "touch-enter", editorId: current.id }, { group: current.field.group });
  };
  keyboard.onfocus = scheduleLayout;
  keyboard.onblur = () => {
    if (!composing)
      flush();
    scheduleLayout();
  };
  function touchAction(value, submit) {
    if (queuedPress || busy)
      return;
    if (submit && lastSubmit && lastSubmit.until > Date.now() && lastSubmit.page === frame.pageId && lastSubmit.form === frame.formId && lastSubmit.group === submit.group && (submit.id === undefined || lastSubmit.id === undefined || lastSubmit.id === submit.id))
      return;
    const form = frame?.formId, page = frame?.pageId;
    revision++;
    remaining = 0;
    queuedPress = true;
    flush();
    holdField();
    resetKeyboard();
    schedule(async () => {
      queuedPress = false;
      if (!await act(value, "")) {
        stopTyping();
        return;
      }
      if (submit)
        lastSubmit = { ...submit, page, form, until: Date.now() + 750 };
    });
  }
  tabs.onchange = () => touchAction({ kind: "select", pageId: tabs.value });
  screen.onmousedown = (event) => {
    if (event.button === 0)
      event.preventDefault();
  };
  screen.onclick = (event) => {
    if (!frame || closed || closing) {
      event.preventDefault();
      return;
    }
    const box = screen.getBoundingClientRect();
    if (!box.width || !box.height)
      return;
    const x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    const index = frame.fields?.findIndex((f) => x >= f.x && x <= f.right && y >= f.y && y <= f.bottom) ?? -1;
    if (index >= 0 && !busy) {
      focusField(frame.fields[index], index, x, y);
      return;
    }
    event.preventDefault();
    const submit = frame.submits?.find((b) => x >= b.x && x <= b.right && y >= b.y && y <= b.bottom);
    if (!busy)
      touchAction({ frameId: frame.id, kind: "tap", x, y }, submit ? { id: submit.id, group: submit.group } : undefined);
    else
      message("The sign-in page is still processing your previous action. Please wait.", false, true);
  };
  let remaining = 0, scrollSending = false, edgePage = "", lastTouchY;
  function edgeDelta(delta) {
    const room = delta > 0 ? stage.scrollHeight - stage.clientHeight - stage.scrollTop : stage.scrollTop;
    return Math.sign(delta) * Math.max(0, Math.abs(delta) - Math.max(0, room));
  }
  async function drainEdge() {
    if (scrollSending || closed || busy || !frame || !remaining)
      return;
    scrollSending = true;
    try {
      while (!closed && !closing && !target && !busy && !queuedPress && frame && frame.pageId === edgePage && remaining) {
        const delta = Math.max(-1200, Math.min(1200, remaining));
        remaining -= delta;
        const page = edgePage;
        const wheel = ordered.then(async () => {
          if (!closed && !closing && !target && !busy && !queuedPress && frame?.pageId === page)
            await dispatch({ kind: "scroll", delta });
        });
        ordered = wheel.catch(() => {});
        await wheel;
        if (target || busy || queuedPress)
          return;
        await new Promise((resolve) => setTimeout(resolve, 90));
      }
    } catch {
      remaining = 0;
    } finally {
      scrollSending = false;
    }
  }
  function pushEdge(delta) {
    if (!frame || busy || queuedPress || target || Math.abs(delta) < 1)
      return;
    if (edgePage !== frame.pageId)
      remaining = 0;
    edgePage = frame.pageId;
    remaining = Math.max(-2400, Math.min(2400, remaining + delta * frame.height / Math.max(1, screen.getBoundingClientRect().height)));
    drainEdge();
  }
  stage.addEventListener("touchstart", (event) => {
    lastTouchY = event.touches.length === 1 ? event.touches[0].clientY : undefined;
  }, { passive: true });
  stage.addEventListener("touchmove", (event) => {
    if (lastTouchY === undefined || event.touches.length !== 1)
      return;
    const y = event.touches[0].clientY, delta = lastTouchY - y;
    lastTouchY = y;
    pushEdge(edgeDelta(delta));
  }, { passive: true });
  stage.addEventListener("touchend", () => {
    lastTouchY = undefined;
  }, { passive: true });
  stage.addEventListener("touchcancel", () => {
    lastTouchY = undefined;
  }, { passive: true });
  stage.addEventListener("wheel", (event) => {
    if (!event.ctrlKey)
      pushEdge(edgeDelta(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1)));
  }, { passive: true });
  let interrupted;
  async function refresh() {
    clearTimeout(timer);
    if (!access || closed || closing || expired || polling || busy || inFlight || queuedPress || document.visibilityState === "hidden")
      return;
    const captureRevision = revision;
    const stale = () => closed || closing || busy || inFlight || refreshPending || revision !== captureRevision;
    polling = true;
    enable();
    try {
      const next = await actions.request("login-frame", frame?.imageKey ? { ...access, knownImage: frame.imageKey } : access, 15000);
      if (stale())
        return;
      if (!next.ready && !next.blocked && !next.tabs?.some((t) => t.id === next.pageId && t.host === "accounts.google.com")) {
        retryFrame.hidden = true;
        googleHelp.hidden = true;
        stage.hidden = false;
        if (frame) {
          stopTyping();
          drafts.clear();
          frame = null;
          screen.hidden = true;
          screen.removeAttribute("src");
        }
        showWait(next.confirming ? "Completing sign-in…" : firstFrame ? opening : "Loading…");
        return;
      }
      if (next.imageUnchanged && (!frame?.imageKey || frame.imageKey !== next.imageKey)) {
        if (frame)
          frame = { ...frame, imageKey: undefined };
        refreshPending = true;
        return;
      }
      if (next.ready && !next.imageUnchanged && next.image && typeof screen.decode === "function") {
        const buffer = document.createElement("img");
        buffer.src = next.image;
        await buffer.decode();
        if (stale())
          return;
      }
      retryFrame.hidden = true;
      if (next.tabs) {
        const selected = next.pageId, signature = JSON.stringify(next.tabs);
        if (tabs.dataset.pages !== signature) {
          tabs.replaceChildren(...next.tabs.map((tab) => {
            const o = document.createElement("option");
            o.value = tab.id;
            o.textContent = tab.host;
            return o;
          }));
          tabs.dataset.pages = signature;
        }
        tabs.value = selected;
        tabs.hidden = next.tabs.length < 2;
        host.hidden = !tabs.hidden;
        host.textContent = next.tabs.find((t) => t.id === selected)?.host || sourceName(source);
      }
      const google = next.tabs?.some((tab) => tab.id === next.pageId && tab.host === "accounts.google.com") === true;
      googleHelp.hidden = !google;
      stage.hidden = google;
      if (google) {
        interrupted = undefined;
        firstFrame = false;
        hideWait();
        stopTyping();
        drafts.clear();
        frame = null;
        screen.hidden = true;
        screen.removeAttribute("src");
        message(source === "janitor" ? "Use your Google-linked JanitorAI account" : "Continue with Google in your browser.");
      } else if (next.ready) {
        const changed = frame?.pageId !== next.pageId;
        const fields = next.fields || [];
        if (changed || draftForm !== next.formId) {
          if (target)
            stopTyping();
          drafts.clear();
          draftForm = next.formId;
        }
        for (const field of fields) {
          if (field.id && field.filled === false && field.id !== target?.field.id)
            drafts.delete(field.id);
        }
        if (target) {
          const previous = target.field;
          let index = target.index;
          if (previous.id)
            index = fields.findIndex((f) => f.id === previous.id);
          else if (fields.length !== frame?.fields?.length) {
            index = fields.findIndex((f) => f.password === previous.password && f.email === previous.email && Math.abs(f.x - previous.x) < 0.003 && Math.abs(f.y - previous.y) < 0.003 && Math.abs(f.right - previous.right) < 0.003 && Math.abs(f.bottom - previous.bottom) < 0.003);
          }
          const field = fields[index];
          if (changed || !field || field.password !== previous.password || field.email !== previous.email)
            stopTyping();
          else {
            target.index = index;
            target.field = field;
            positionKeyboard(field);
            if (field.y !== previous.y || field.bottom !== previous.bottom)
              scheduleLayout();
          }
        }
        body.dataset.touch = String(Boolean(next.fields?.length));
        if (!next.imageUnchanged)
          screen.src = next.image;
        clearPending();
        if (firstFrame || screen.hidden) {
          firstFrame = false;
          hideWait();
        }
        pageSurface.hidden = false;
        frame = next;
        entry.tabIndex = fields.length && !target ? 0 : -1;
        screen.hidden = false;
        screen.width = next.width;
        screen.height = next.height;
        if (changed)
          stage.scrollTop = interrupted && interrupted.page === next.pageId && interrupted.form === next.formId ? interrupted.top : 0;
        interrupted = undefined;
        if (next.externalProvider)
          message("For email and password, return to the " + sourceName(source) + " sign-in page. You can also close this panel and reopen sign-in.");
        else if (changed || status.dataset.error !== "true")
          message("");
      } else {
        interrupted = undefined;
        hideWait();
        stopTyping();
        drafts.clear();
        frame = null;
        screen.hidden = true;
        screen.removeAttribute("src");
        message(tabs.hidden ? "This sign-in method is unavailable here. Cancel and try another method." : "Choose another sign-in page above to continue.", true);
      }
    } catch (error) {
      if (!stale()) {
        if (frame?.formId)
          interrupted = { page: frame.pageId, form: frame.formId, top: stage.scrollTop };
        stopTyping();
        drafts.clear();
        frame = null;
        screen.hidden = true;
        screen.removeAttribute("src");
        expired = /sign-in window is unavailable|has expired/i.test(error.message);
        retryFrame.hidden = expired;
        const ended = () => {
          hideWait();
          message("This sign-in session ended. Close this panel and start sign-in again.", true);
        };
        if (expired && actions.onEnded) {
          showWait("Completing sign-in…");
          endTimer = setTimeout(ended, 2500);
          actions.onEnded();
        } else if (expired)
          ended();
        else {
          hideWait();
          message("Reconnecting… Retry now or wait a moment.", true);
        }
      }
    } finally {
      polling = false;
      if (!closed && !closing) {
        enable();
        if (refreshPending) {
          refreshPending = false;
          refresh();
        } else if (!expired)
          timer = setTimeout(() => void refresh(), !retryFrame.hidden ? 3000 : !wait.hidden || Date.now() < activeUntil ? 300 : 1250);
      }
    }
  }
  const visibility = () => {
    if (document.visibilityState !== "hidden")
      refresh();
  };
  document.addEventListener("visibilitychange", visibility);
  function closeSignIn(reopenEmail) {
    if (closed || closing)
      return;
    closing = true;
    modal.dismiss();
    actions.cancel(reopenEmail).catch(() => {});
  }
  cancel.onclick = () => void closeSignIn(false);
  modal.onDismiss(() => {
    if (closed)
      return;
    closed = true;
    spin(false);
    stopTyping();
    clearTimeout(timer);
    clearTimeout(endTimer);
    remaining = 0;
    drafts.clear();
    screen.removeAttribute("src");
    frame = null;
    layoutObserver?.disconnect();
    if (layoutFrame !== undefined)
      win?.cancelAnimationFrame(layoutFrame);
    viewport?.removeEventListener("resize", scheduleLayout);
    viewport?.removeEventListener("scroll", scheduleLayout);
    win?.removeEventListener("resize", scheduleLayout);
    document.removeEventListener("visibilitychange", visibility);
    if (!finished && !closing)
      actions.cancel().catch(() => {});
  });
  function connect(session) {
    if (closed || closing)
      return;
    access = session;
    keyboard.id = "pulls-keyboard-" + session.id;
    touchSurface.htmlFor = keyboard.id;
    refresh();
  }
  showWait(opening);
  enable();
  if (access)
    connect(access);
  return { connect, finish() {
    if (!closed) {
      finished = true;
      modal.dismiss();
    }
  }, dismiss() {
    if (!closed)
      modal.dismiss();
  } };
}

// extension/src/chub-warning.ts
var acknowledgmentKey = "card-pulls.chub-content-warning-accepted";
function createChubWarning(ctx, proceed) {
  let accepted = false, dead = false, modal = null;
  const remembered = () => {
    try {
      return document.defaultView?.localStorage.getItem(acknowledgmentKey) === "true";
    } catch {
      return false;
    }
  };
  accepted = remembered();
  function request(onProceed = proceed) {
    if (dead)
      return false;
    if (accepted || remembered()) {
      accepted = true;
      return true;
    }
    if (modal)
      return false;
    const current = ctx.ui.showModal({ title: "Chub.ai content warning", width: 560, maxHeight: 600, persistent: true });
    modal = current;
    const body = document.createElement("div");
    body.className = "jar-native chub-content-warning";
    current.root.append(body);
    const warning = document.createElement("section");
    warning.className = "download-safety-warning";
    body.append(warning);
    const heading = document.createElement("h3");
    heading.textContent = "NSFW content may still appear";
    warning.append(heading);
    const explanation = document.createElement("p");
    explanation.textContent = "Chub.ai may show NSFW cards, images or text even when Show NSFW cards is off.";
    warning.append(explanation);
    const note = document.createElement("p");
    note.textContent = "Choose Proceed to open Chub.ai and skip this warning next time in this browser.";
    warning.append(note);
    const error = document.createElement("p");
    error.setAttribute("role", "alert");
    error.hidden = true;
    warning.append(error);
    const controls = document.createElement("div");
    controls.style.cssText = "display:flex;justify-content:flex-end;gap:10px;margin-top:16px";
    body.append(controls);
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "Go back";
    back.onclick = () => current.dismiss();
    controls.append(back);
    const enter = document.createElement("button");
    enter.type = "button";
    enter.className = "primary chub-warning-proceed";
    enter.textContent = "Proceed";
    enter.onclick = () => {
      if (dead || accepted)
        return;
      try {
        const storage = document.defaultView?.localStorage;
        if (!storage)
          throw Error("Storage unavailable");
        storage.setItem(acknowledgmentKey, "true");
      } catch {
        error.textContent = "Could not remember your choice. Allow browser storage, then try Proceed again.";
        error.hidden = false;
        return;
      }
      accepted = true;
      current.dismiss();
      onProceed();
    };
    controls.append(enter);
    current.onDismiss(() => {
      if (modal === current)
        modal = null;
    });
    back.focus({ preventScroll: true });
    return false;
  }
  return { request, accepted: () => accepted, dispose() {
    dead = true;
    modal?.dismiss();
    modal = null;
  } };
}

// extension/src/download-manager.ts
var downloadManagerCss = `
.jar-native .manager-bar{display:flex;align-items:center}.jar-native .manager-bar .manager-toggle{flex:1;min-width:0}.jar-native .manager-bar.interrupted,.jar-native .manager-bar.interrupted .manager-toggle{background:#402b34;color:#ffe0d7}.jar-native .manager-connection{color:#ffc7b6}.jar-native .manager-bar .manager-reconnect{margin-inline-end:6px;min-height:44px;flex:none;padding:4px 8px;font-size:13px}.jar-native .manager-bar [hidden]{display:none}
.jar-native.pulls-workspace{position:relative}
.jar-native .download-manager{--manager-bottom:max(12px,env(safe-area-inset-bottom));position:absolute;z-index:8;inset:0;pointer-events:none}
.jar-native .manager-bar{position:absolute;inset-inline-end:12px;bottom:var(--manager-bottom);pointer-events:auto;justify-content:flex-end;gap:6px;border-radius:12px}
.jar-native .manager-bar.interrupted{padding-inline-start:5px;background:var(--cp-raised)}
.jar-native .download-manager .manager-toggle{position:relative;display:grid;place-items:center;flex:0 0 48px;width:48px;height:48px;padding:0;border-radius:50%;border:1px solid #997dbc;background:#392b4b;color:#f1e5ff;box-shadow:0 3px 12px #0006}
.jar-native .manager-toggle .manager-heading{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.jar-native .manager-toggle .manager-symbol{font:normal 25px/1 system-ui;color:inherit}
.jar-native .manager-toggle[data-spinning]::before{content:'';position:absolute;inset:-5px;pointer-events:none;border:3px solid #554663;border-top-color:#e5d3ff;border-right-color:#bb95e8;border-radius:50%;animation:pulls-download-orbit 1.2s linear infinite}
@keyframes pulls-download-orbit{to{transform:rotate(1turn)}}
.jar-native .manager-toggle[data-signal=attention]{border-color:#e9b665;background:#4a341c;color:#ffe4aa;animation:pulls-review-pulse 1.9s ease-in-out infinite}
.jar-native .manager-toggle[data-signal=attention]::after{content:'!';position:absolute;top:-2px;right:-2px;display:grid;place-items:center;width:17px;height:17px;background:#ffd48f;color:#32210c;border-radius:50%;font:bold 12px/1 system-ui}
@keyframes pulls-review-pulse{50%{box-shadow:0 3px 12px #0007,0 0 0 5px #eab56344}}
.jar-native .manager-toggle[data-signal=done]{border-color:#76da9b;background:#204a33;color:#c7ffda;animation:pulls-done-flash .65s ease-out}
@keyframes pulls-done-flash{from{background:#45835a;box-shadow:0 0 0 4px #73d79c55}}
.jar-native .manager-drawer{position:absolute;inset-inline-end:12px;bottom:calc(var(--manager-bottom) + 58px);width:min(390px,calc(100% - 24px));max-height:calc(100% - var(--manager-bottom) - 66px);display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;background:var(--cp-raised);border:1px solid var(--cp-line);border-radius:12px;box-shadow:0 8px 24px #0006}
.jar-native .manager-bar .manager-reconnect{order:-1}
.jar-native .manager-offline-label{font-size:13px;color:var(--cp-muted)}
.jar-native .download-manager:not([hidden]) ~ .source-panel,.jar-native.pulls-workspace:has(.download-manager:not([hidden])) .browse-pages>.source-panel{padding-bottom:76px}
.jar-native .manager-heading{flex:1;min-width:0;font-size:13px;line-height:1.35;overflow-wrap:anywhere}.jar-native .manager-title{font-size:15px;font-weight:600}.jar-native .manager-subtitle{color:var(--text-secondary,#b6a9c8);font-variant-numeric:tabular-nums}.jar-native .manager-symbol{color:#bc99e5;font-size:18px}.jar-native .manager-chevron{width:7px;height:7px;margin-inline:3px;flex:none;border:solid var(--text-secondary,#b6a9c8);border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}.jar-native .manager-toggle[aria-expanded=true] .manager-chevron{transform:translateY(2px) rotate(225deg)}
.jar-native .manager-progress{height:3px;background:#a685ca25}.jar-native .manager-progress>div{height:100%;background:var(--cp-accent)}
.jar-native .manager-body{max-height:min(60dvh,600px);overflow:auto;overscroll-behavior:contain}.jar-native .manager-toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;padding:12px 15px;border-bottom:1px solid var(--cp-line)}.jar-native .manager-tools{display:flex;gap:8px;flex-wrap:wrap}.jar-native .manager-toolbar small{display:block;color:var(--text-secondary,#b6a9c8);font-size:12px}.jar-native .manager-tools button{min-height:38px;padding:6px 10px;font-size:13px}.jar-native .manager-review{background:#9470c526;border-color:#b28bdc70}
.jar-native .manager-list{margin:0;padding:0 15px;list-style:none}.jar-native .manager-item{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid var(--cp-line)}.jar-native .manager-item:last-child{border-bottom:0}.jar-native .manager-rank{font-size:12px;opacity:.7;align-self:start}.jar-native .manager-name{font-size:14px;font-weight:500;overflow-wrap:anywhere}.jar-native .manager-meta{font-size:12px;color:var(--text-secondary,#b6a9c8);margin-top:3px;overflow-wrap:anywhere}.jar-native .manager-item[data-state=active] .manager-meta{color:var(--cp-action)}.jar-native .manager-item[data-state=failed] .manager-meta{color:var(--cp-warning)}.jar-native .manager-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.jar-native .manager-actions button{min-height:36px;padding:5px 8px;font-size:12px}.jar-native .manager-actions .manager-cancel{min-width:36px;font-size:18px}
.jar-native .manager-empty{padding:24px 15px;text-align:center;font-size:13px;color:var(--text-secondary,#b6a9c8)}.jar-native .manager-notice{font-size:12px;padding:0 15px;overflow-wrap:anywhere}.jar-native .download-manager>.status{margin:0;border-radius:0;font-size:13px;padding:8px 15px;border-top:1px solid var(--cp-line)}.jar-native .history-item time{font-variant-numeric:tabular-nums}.jar-native .history-item .history-notice{color:var(--cp-warning)}
@media(max-width:540px){.jar-native .manager-item{grid-template-columns:18px minmax(0,1fr);gap:3px 8px}.jar-native .manager-actions{grid-column:2;margin-top:6px}.jar-native .manager-actions button,.jar-native .manager-tools button{min-height:44px}.jar-native .manager-actions .manager-cancel{min-width:44px}.jar-native .manager-body{max-height:55dvh}.jar-native .manager-toolbar{padding:10px 12px}.jar-native .manager-list{padding:0 12px}}
@media(max-width:350px){.jar-native .download-manager .manager-toggle{gap:4px;padding-inline:6px}}
`;
function createDownloadManager(parent, actions) {
  const el = (tag, text = "", into = parent) => {
    const node = document.createElement(tag);
    node.textContent = text;
    into.append(node);
    return node;
  };
  const root = el("section");
  root.className = "download-manager";
  root.setAttribute("aria-label", "Download manager");
  root.hidden = true;
  const bar = el("div", "", root);
  bar.className = "manager-bar";
  const toggle = el("button", "", bar);
  toggle.type = "button";
  toggle.className = "manager-toggle";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "card-pulls-download-queue");
  const icon = el("span", "↓", toggle);
  icon.className = "manager-symbol";
  icon.setAttribute("aria-hidden", "true");
  const heading = el("span", "", toggle);
  heading.className = "manager-heading";
  el("span", "Download manager", heading).className = "manager-title";
  heading.append(" – ");
  const subtitle = el("span", "Loading…", heading);
  subtitle.className = "manager-subtitle";
  const connection = el("span", "", heading);
  connection.className = "manager-connection";
  connection.setAttribute("aria-live", "polite");
  connection.hidden = true;
  const offlineLabel = el("span", "", bar);
  offlineLabel.className = "manager-offline-label";
  offlineLabel.hidden = true;
  bar.prepend(offlineLabel);
  offlineLabel.setAttribute("aria-hidden", "true");
  const reconnect = el("button", "Reconnect", bar);
  reconnect.type = "button";
  reconnect.hidden = true;
  reconnect.className = "manager-reconnect";
  reconnect.onclick = () => actions.reconnect?.();
  function setConnection(state) {
    const online = state === "connected";
    bar.classList.toggle("interrupted", !online);
    subtitle.hidden = !online;
    connection.hidden = online;
    reconnect.hidden = state !== "failed";
    connection.textContent = online ? "" : state === "failed" ? "Offline" : "Reconnecting…";
    offlineLabel.textContent = connection.textContent;
    offlineLabel.hidden = online;
    connectionState = state;
    updateIndicator();
  }
  const drawer = el("div", "", root);
  drawer.className = "manager-drawer";
  drawer.hidden = true;
  const progress = el("div", "", drawer);
  progress.className = "manager-progress";
  progress.hidden = true;
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", "Processed downloads");
  const fill = el("div", "", progress);
  const body = el("div", "", drawer);
  body.id = "card-pulls-download-queue";
  body.className = "manager-body";
  body.hidden = true;
  const toolbar = el("div", "", body);
  toolbar.className = "manager-toolbar";
  const label = el("div", "Download queue", toolbar);
  const queueSummary = el("small", "All sites · Queue order", label);
  queueSummary.className = "manager-queue-summary";
  const controls = el("div", "", toolbar);
  controls.className = "manager-tools";
  const review = el("button", "Review", controls);
  review.type = "button";
  review.className = "manager-review";
  review.disabled = true;
  const pause = el("button", "Pause all", controls);
  pause.type = "button";
  pause.disabled = true;
  const clear = el("button", "Clear", controls);
  clear.type = "button";
  clear.className = "manager-clear";
  clear.disabled = true;
  clear.title = "Clear finished and canceled downloads from this queue. History is kept.";
  const list = el("ol", "", body);
  list.className = "manager-list";
  list.setAttribute("aria-label", "Downloads in queue order");
  const empty = el("div", "No downloads queued. Choose Download or Extract on a card to add it here.", body);
  empty.className = "manager-empty";
  const notice = el("p", "", body);
  notice.className = "manager-notice";
  notice.setAttribute("role", "status");
  let open = false, working = false, dead = false, last;
  let connectionState = "connected", observedWork = false, showSuccess = false;
  let successTimer;
  const acknowledgedFailures = new Set;
  function updateIndicator() {
    const state = last, offline = connectionState !== "connected" || !!state?.offline;
    const running = !!state?.active, queued = !!state?.waiting, reviews = state?.reviews || 0;
    const failures = state?.rows.filter((row) => row.state === "failed") || [];
    for (const key of acknowledgedFailures)
      if (!failures.some((row) => row.key === key))
        acknowledgedFailures.delete(key);
    const attention = !!reviews || failures.some((row) => !acknowledgedFailures.has(row.key)) || !!state?.rows.some((row) => row.retry);
    const work = running || queued || !!reviews;
    if (work || attention || offline) {
      clearTimeout(successTimer);
      showSuccess = false;
      if (work)
        observedWork = true;
    } else if (state?.loaded && observedWork) {
      const saved = state.savedReview || state.rows.some((row) => row.state === "done");
      if (saved || state.rows.some((row) => row.state === "canceled" || row.state === "failed") || !state.rows.length) {
        observedWork = false;
        if (saved && !state.rows.some((row) => row.state === "canceled" || row.state === "failed")) {
          showSuccess = true;
          successTimer = setTimeout(() => {
            showSuccess = false;
            updateIndicator();
          }, 3000);
        }
      }
    }
    const signal = offline ? "offline" : attention ? "attention" : showSuccess ? "done" : "normal";
    toggle.dataset.signal = signal;
    toggle.toggleAttribute("data-spinning", running && !offline);
    const glyph = offline ? "!" : showSuccess ? "✓" : "↓";
    if (icon.textContent !== glyph)
      icon.textContent = glyph;
    const description = offline ? connection.textContent || "Reconnecting…" : [reviews ? reviews + " to review" : "", running ? state.active + " active" : "", queued ? state.waiting + " queued" : "", attention && !reviews ? "Needs attention" : "", state?.paused ? "Paused" : "", showSuccess ? "All downloads complete" : ""].filter(Boolean).join(", ");
    const name = "Download manager" + (description ? " · " + description : "");
    if (toggle.getAttribute("aria-label") !== name) {
      toggle.setAttribute("aria-label", name);
      toggle.title = name;
    }
    root.hidden = !(open || offline || work || attention || showSuccess);
  }
  const rendered = new Map;
  const cleared = new Set;
  const finishedRow = (row) => row.state === "done" || row.state === "canceled";
  function clearFinished() {
    if (dead || working || !last?.loaded || last.offline)
      return;
    for (const row of last.rows)
      if (finishedRow(row))
        cleared.add(row.key);
    show(last);
  }
  clear.onclick = clearFinished;
  function expand(value) {
    const closing = open && !value;
    open = value;
    drawer.hidden = !value;
    body.hidden = !value;
    toggle.setAttribute("aria-expanded", String(value));
    if (closing && last) {
      for (const row of last.rows)
        if (row.state === "failed" && !row.review && !row.retry)
          acknowledgedFailures.add(row.key);
    }
    if (closing) {
      list.replaceChildren();
      rendered.clear();
      if (last && !last.active && !last.waiting)
        clearFinished();
    }
    if (open && last)
      show(last);
    updateIndicator();
  }
  const doc = parent.ownerDocument;
  function outside(event) {
    if (open && !event.composedPath().includes(root))
      expand(false);
  }
  function escape(event) {
    if (open && event.key === "Escape") {
      event.preventDefault();
      expand(false);
      if (!root.hidden)
        toggle.focus({ preventScroll: true });
    }
  }
  doc.addEventListener("pointerdown", outside, true);
  root.addEventListener("keydown", escape);
  toggle.onclick = () => expand(!open);
  async function run(action) {
    if (working || dead)
      return;
    working = true;
    if (last)
      show(last);
    try {
      await action();
    } catch (error) {
      actions.error(error.message);
    } finally {
      working = false;
      if (!dead && last)
        show(last);
    }
  }
  pause.onclick = () => void run(actions.pause);
  review.onclick = () => void run(actions.review);
  function show(state) {
    if (dead)
      return;
    last = state;
    const present = new Map(state.rows.map((row) => [row.key, row]));
    for (const key of cleared)
      if (!present.has(key) || !finishedRow(present.get(key)))
        cleared.delete(key);
    const rows = state.rows.filter((row) => !cleared.has(row.key)), finished = state.finished && rows.length > 0;
    const busy = state.active + state.waiting > 0;
    let status = "Idle";
    if (state.offline)
      status = "Reconnecting…";
    else if (!state.loaded)
      status = "Loading…";
    else if (state.paused)
      status = "Paused";
    else if (state.active)
      status = `Downloading ${state.completed}/${state.total}`;
    else if (state.waiting)
      status = `${state.waiting} queued`;
    else if (state.reviews)
      status = `${state.reviews} to review`;
    else if (finished)
      status = "Finished";
    if (subtitle.textContent !== status)
      subtitle.textContent = status;
    updateIndicator();
    const summary = busy ? `All sites · ${state.active} active · ${state.waiting} queued` : "All sites · Queue order";
    if (queueSummary.textContent !== summary)
      queueSummary.textContent = summary;
    progress.hidden = !busy;
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(state.total || 1));
    progress.setAttribute("aria-valuenow", String(state.completed));
    fill.style.width = (state.total ? Math.min(100, state.completed / state.total * 100) : 0) + "%";
    review.textContent = state.reviews ? `Review (${state.reviews})` : "Review";
    review.disabled = working || !!state.offline || !state.reviews;
    pause.textContent = state.paused ? "Resume queue" : "Pause all";
    pause.disabled = working || !!state.offline || !state.loaded || !busy && !state.paused;
    clear.disabled = working || !!state.offline || !state.loaded || !rows.some(finishedRow);
    notice.textContent = state.offline ? "Your queue is saved. Downloads will reconnect when Lumiverse returns." : state.paused ? "New starts paused. Active downloads finish safely." : "";
    if (!open)
      return;
    const { scrollTop, scrollLeft } = body;
    const focused = document.activeElement, focusKey = list.contains(focused) ? focused?.closest("[data-key]")?.dataset.key : undefined, focusAction = focused?.dataset.action;
    empty.hidden = !!rows.length;
    for (const [key, entry] of rendered)
      if (!present.has(key) || cleared.has(key)) {
        entry.item.remove();
        rendered.delete(key);
      }
    rows.forEach((row, index) => {
      const signature = JSON.stringify([row.name, row.source, row.status, row.state, !!row.prioritize, !!row.retry, !!row.review, !!row.cancel, working || !!state.offline]);
      let entry = rendered.get(row.key);
      if (entry?.signature !== signature) {
        const item = document.createElement("li");
        item.className = "manager-item";
        item.dataset.key = row.key;
        item.dataset.state = row.state;
        el("span", String(index + 1), item).className = "manager-rank";
        const copy = el("div", "", item);
        el("div", row.name, copy).className = "manager-name";
        el("div", sourceName(row.source) + " · " + row.status, copy).className = "manager-meta";
        const buttons = el("div", "", item);
        buttons.className = "manager-actions";
        const add = (text, key) => {
          if (!row[key])
            return;
          const b = el("button", text, buttons);
          b.type = "button";
          b.dataset.action = key === "prioritize" ? "priority" : key;
          b.disabled = working || !!state.offline;
          b.setAttribute("aria-label", (key === "cancel" ? "Cancel" : text) + " " + row.name);
          b.onclick = () => {
            const action = rendered.get(row.key)?.row[key];
            if (action)
              run(action);
          };
          if (key === "cancel")
            b.className = "manager-cancel";
        };
        add("Prioritize", "prioritize");
        add("Retry", "retry");
        add("Review", "review");
        add("×", "cancel");
        entry?.item.replaceWith(item);
        entry = { item, signature, row };
        rendered.set(row.key, entry);
      } else
        entry.row = row;
      const rank = entry.item.firstElementChild;
      if (rank.textContent !== String(index + 1))
        rank.textContent = String(index + 1);
      if (list.children[index] !== entry.item)
        list.insertBefore(entry.item, list.children[index] ?? null);
    });
    if (focusKey && focusAction) {
      const target = Array.from(list.querySelectorAll("[data-key]")).find((e) => e.dataset.key === focusKey)?.querySelector(`[data-action="${focusAction}"]`);
      if (target && !target.disabled)
        target.focus({ preventScroll: true });
    }
    body.scrollTop = scrollTop;
    body.scrollLeft = scrollLeft;
  }
  return { root, show, expand, setConnection, dispose() {
    dead = true;
    clearTimeout(successTimer);
    doc.removeEventListener("pointerdown", outside, true);
    root.removeEventListener("keydown", escape);
  } };
}

// extension/src/connection-recovery.ts
function connectionInterrupted(error) {
  return error?.code === "CONNECTION_INTERRUPTED" || error?.code === "HELPER_UNAVAILABLE" || /^(?:Connection interrupted|(?:Character Browser|Card\s+Pulls) helper is unavailable|NetworkError|Failed to fetch|Network request failed|Load failed\b)/i.test(error?.message || "");
}
function createConnectionRecovery(probe, changed, restored) {
  let state = "connected", attempt = 0, checking = false, disposed = false, silent = false;
  let timer;
  const delays = [1000, 3000];
  function set(next) {
    state = next;
    changed(next);
  }
  async function check() {
    if (disposed || checking || state === "connected")
      return;
    clearTimeout(timer);
    checking = true;
    let value;
    try {
      value = await probe();
    } catch {
      if (disposed)
        return;
      if (silent) {
        silent = false;
        changed("reconnecting");
      }
      if (attempt < delays.length)
        timer = setTimeout(check, delays[attempt++]);
      else
        set("failed");
      return;
    } finally {
      checking = false;
    }
    if (!disposed) {
      silent = false;
      set("connected");
      restored(value);
    }
  }
  function retry(quiet = false) {
    if (disposed || checking)
      return;
    silent = quiet && state === "connected";
    attempt = 0;
    if (silent)
      state = "reconnecting";
    else
      set("reconnecting");
    check();
  }
  return {
    get active() {
      return state !== "connected";
    },
    interrupt() {
      if (state === "connected")
        retry();
    },
    retry,
    dispose() {
      disposed = true;
      clearTimeout(timer);
    }
  };
}

// extension/src/download-safety-panel.ts
function safetyWaitText(state, source, now = Date.now()) {
  if (!state)
    return "Checking download safety…";
  if (state.paused)
    return "Downloads paused";
  if (state.sites[source].paused)
    return "Site downloads paused";
  const site = state.sites[source], seconds = Math.max(0, Math.ceil((site.nextAt - now) / 1000)), time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const reasons = { "rate-limit": "Site requested a cooldown", verification: "Sign in or verify access, then Continue", access: "Access restricted — check the site before continuing", failures: "Repeated failures — check the site before continuing" };
  if (site.reason)
    return (reasons[site.reason] || "Downloads paused") + (seconds ? " · " + time + " remaining" : "");
  return seconds ? "Next download in " + time : "Ready";
}
var downloadSafetyCss = `
.jar-native .download-safety-warning{padding:16px;margin-bottom:16px;border:1px solid #e6a04b;border-inline-start:5px solid #f5a443;border-radius:10px;background:#e995241c;max-width:760px}
.jar-native .download-safety-warning h3{color:var(--cp-warning);margin-top:0}.jar-native .download-safety-warning .check{align-items:center;font-weight:650}
.jar-native .download-safety-warning input[type=checkbox]{accent-color:#eea34c}.jar-native .safety-off{color:var(--cp-warning);font-weight:650}
.jar-native .safety-site{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;max-width:760px;padding:12px 0;border-bottom:1px solid var(--cp-line)}
.jar-native .safety-site>div{flex:1;min-width:160px}.jar-native .safety-site p{margin:3px 0;font-size:13px}.jar-native .safety-pause{border-color:#e6a04b;color:var(--cp-warning)}
.jar-native .queue-pause{margin:6px 0;padding:6px 12px;min-height:44px;border-color:#e6a04b;color:var(--cp-warning)}.jar-native .safety-log{font-size:12px;overflow-wrap:anywhere;max-height:240px;overflow:auto}
`;
function createDownloadSafetyPanel(root, actions, sources = sourceIds) {
  const el = (tag, text = "", parent = root) => {
    const n = document.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
  };
  let state = null, received = 0, working = false, dead = false;
  el("h2", "Download safety");
  el("p", "Control when downloads start. You can still search and preview cards while downloads are paused.").className = "muted";
  const warning = el("section");
  warning.className = "download-safety-warning";
  el("h3", "Reduce the risk of access restrictions", warning);
  const label = el("label", "", warning);
  label.className = "check";
  const toggle = el("input", "", label);
  toggle.type = "checkbox";
  toggle.setAttribute("role", "switch");
  toggle.checked = true;
  toggle.disabled = true;
  el("span", "Download pacing (recommended)", label);
  el("p", "Wait at least one minute between download starts on each site. Sites can still limit requests or restrict access.", warning);
  const off = el("p", "Pacing is off. Faster downloads may increase the risk of rate limits or account/IP restrictions. You accept this risk by disabling pacing.", warning);
  off.className = "safety-off";
  off.hidden = true;
  el("p", "Site cooldowns, access checks, verification pauses, retry limits and queue limits still apply when pacing is off.", warning).className = "muted";
  const message = el("p", "Loading safety settings…");
  message.setAttribute("role", "status");
  const retry = el("button", "Retry safety settings");
  retry.type = "button";
  retry.hidden = true;
  retry.onclick = () => void actions.refresh();
  const pause = el("button", "Pause all downloads");
  pause.type = "button";
  pause.className = "safety-pause";
  pause.disabled = true;
  el("p", "Pausing lets active downloads finish. One download per site can run at a time, up to four in total. Up to 20 cards can wait in the queue.").className = "muted";
  const sites = new Map;
  for (const source of sources) {
    const row = el("div");
    row.className = "safety-site";
    const text = el("div", "", row);
    el("strong", sourceName(source), text);
    const status = el("p", "Checking…", text);
    const resume = el("button", "Continue " + sourceName(source), row);
    resume.type = "button";
    resume.hidden = true;
    resume.onclick = () => void run("resume-downloads", { source });
    const pause = el("button", "Pause " + sourceName(source), row);
    pause.type = "button";
    pause.disabled = true;
    pause.onclick = () => void run("pause-downloads", { source, paused: !state?.sites[source].paused });
    sites.set(source, { status, resume, pause });
  }
  const details = el("details");
  details.className = "cp-disclosure";
  el("summary", "Recent safety events", details);
  el("p", "Only source, time, response code, retry count, and event type are recorded. No card contents, URLs, or credentials.", details).className = "muted";
  const log = el("ol", "", details);
  log.className = "safety-log";
  async function run(command, args) {
    if (dead || working)
      return;
    working = true;
    render();
    try {
      await actions.change(command, args);
      if (!dead)
        message.textContent = "Saved";
    } catch (error) {
      if (!dead)
        message.textContent = error.message;
    } finally {
      working = false;
      if (!dead)
        render();
    }
  }
  toggle.onchange = () => void run("save-safety", { pacing: toggle.checked });
  pause.onclick = () => void run("pause-downloads", { paused: !state?.paused });
  function render() {
    if (dead)
      return;
    toggle.disabled = pause.disabled = working || !state;
    if (!state)
      return;
    if (!working)
      toggle.checked = state.pacing;
    off.hidden = state.pacing;
    pause.textContent = state.paused ? "Resume downloads" : "Pause all downloads";
    const now = state.now + (Date.now() - received);
    for (const source of sources) {
      const row = sites.get(source), site = state.sites[source];
      row.status.textContent = safetyWaitText(state, source, now);
      row.resume.hidden = !site.reason;
      row.resume.disabled = working || site.cooldownUntil > now;
      row.pause.disabled = working;
      row.pause.textContent = (site.paused ? "Resume " : "Pause ") + sourceName(source);
    }
  }
  const timer = setInterval(render, 1000);
  return { show(value) {
    if (dead)
      return;
    state = value;
    received = Date.now();
    if (!working)
      message.textContent = "";
    retry.hidden = true;
    render();
    log.replaceChildren();
    for (const event of [...value.events].reverse().slice(0, 20))
      el("li", new Date(event.at).toLocaleString() + " · " + sourceName(event.source) + " · " + event.event + (event.status ? " · HTTP " + event.status : "") + (event.attempt ? " · retry " + event.attempt : ""), log);
  }, error(messageText) {
    if (!dead) {
      message.textContent = messageText;
      retry.hidden = false;
    }
  }, dispose() {
    dead = true;
    clearInterval(timer);
  } };
}

// extension/shared/download-safety.ts
function janitorDownloadUrl(value) {
  const url = new URL(String(value));
  const id = url.pathname.match(/^\/characters\/([a-f0-9-]{36})(?:[_/].*)?$/i)?.[1];
  if (url.origin !== "https://janitorai.com" || url.username || url.password || !id)
    throw Error("Choose a JanitorAI character URL.");
  return "https://janitorai.com/characters/" + id.toLowerCase();
}

// extension/shared/character-link.ts
var uuid2 = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
var invalid = "Paste a character page link from JanitorAI, Chub.ai, or Saucepan.";
function characterSearch(value, source) {
  const search = typeof value === "string" ? value.trim() : "";
  const looksLikeLink = /^[a-z][a-z\d+.-]*:/i.test(search) || /^(?:\/\/|www\.)/i.test(search) || /^[^\s/]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(search) || /^[\w.-]+[\\/]/.test(search);
  if (!looksLikeLink) {
    if (search.length > 150)
      throw Error("Use a search of 150 characters or fewer.");
    return { search };
  }
  if (search.length > 2048 || /[\s\\]/.test(search))
    throw Error(invalid);
  const raw = /^https:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(search);
  if (!raw || !raw[1] || !/^([a-z\d-]+\.)+[a-z]+$/i.test(raw[1]))
    throw Error(invalid);
  const host = raw[1].toLowerCase(), path = raw[2] || "/";
  let link, match;
  if (["janitorai.com", "www.janitorai.com"].includes(host) && (match = new RegExp("^/characters/(" + uuid2 + ")(?:_[a-z0-9_-]+)?/?$", "i").exec(path))) {
    const id = match[1].toLowerCase();
    link = { source: "janitor", id, url: "https://janitorai.com/characters/" + id };
  } else if (host === "chub.ai" && (match = /^\/characters\/([\w.-]{1,150})\/([\w.-]{1,250})\/?$/.exec(path)) && !match.slice(1).some((v) => v === "." || v === "..")) {
    const id = match[1] + "/" + match[2];
    link = { source: "chub", id, url: "https://chub.ai/characters/" + id };
  } else if (host === "saucepan.ai" && (match = new RegExp("^/companion/(" + uuid2 + ")/?$", "i").exec(path))) {
    const id = match[1].toLowerCase();
    link = { source: "saucepan", id, url: "https://saucepan.ai/companion/" + id };
  } else if (host === "datacat.run" && (match = new RegExp("^/characters/recent/(" + uuid2 + ")/?$", "i").exec(path))) {
    const id = match[1].toLowerCase();
    link = { source: "datacat", id, url: "https://datacat.run/characters/recent/" + id };
  }
  if (!link)
    throw Error(invalid);
  if (link.source === "datacat")
    throw Error("Datacat is currently unavailable.");
  if (source && source !== link.source)
    throw Error("This character link belongs to a different site.");
  return { search: link.url, link };
}

// extension/src/media-badge-icon.ts
function mediaBadgeIcon(doc, media) {
  const ns = "http://www.w3.org/2000/svg", svg = doc.createElementNS(ns, "svg");
  for (const [key, value] of Object.entries({ viewBox: "0 0 28 28", width: "26", height: "26", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" }))
    svg.setAttribute(key, value);
  svg.style.verticalAlign = "middle";
  svg.style.flexShrink = "0";
  const path = (d) => {
    const p = doc.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.append(p);
  };
  if (media & 2 /* Chat */) {
    svg.dataset.mediaIcon = "chat";
    path("M10 5H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h2v4l5-4h6a3 3 0 0 0 3-3v-2");
    path("M13 2h12v12H13z M14 11l3-3 3 3 2-2 3 3 M21 5h.01");
  } else {
    svg.dataset.mediaIcon = media & 1 /* Gallery */ ? "gallery" : "page";
    path("M4 4h20v20H4z M5 20l6-7 5 5 3-4 5 6 M18 9h.01");
  }
  return svg;
}

// extension/shared/downloaded-cards.ts
var uuid3 = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function identity(source, value) {
  if (typeof value !== "string" || !value)
    return null;
  let id = value;
  if (/^https?:/i.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const host = url.hostname.replace(/^www\./, "");
    const match = source === "janitor" && host === "janitorai.com" ? url.pathname.match(/^\/characters\/([^/]+)\/?$/) : source === "chub" && ["chub.ai", "characterhub.org"].includes(host) ? url.pathname.match(/^\/characters\/(.+?)\/?$/) : source === "saucepan" && host === "saucepan.ai" ? url.pathname.match(/^\/companion\/([^/]+)\/?$/) : source === "datacat" && host === "datacat.run" ? url.pathname.match(/^\/characters\/(?:recent\/)?([^/]+)\/?$/) : null;
    if (!match)
      return null;
    id = match[1];
    if (source === "janitor")
      id = id.split("_")[0];
  }
  if (source === "chub") {
    id = id.replace(/^characters\//, "");
    if (!/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(id) || id.split("/").some((part) => part === "." || part === ".."))
      return null;
    return source + ":" + id.toLowerCase();
  }
  return ["janitor", "saucepan", "datacat"].includes(source) && uuid3.test(id) ? source + ":" + id.toLowerCase() : null;
}
function downloadedCardKey(source, card) {
  if (!card || typeof card !== "object")
    return null;
  for (const value of [card.sourceId, card.chubPath, card.path, card.sourceUrl, card.url, card.id]) {
    const key = identity(source, value);
    if (key)
      return key;
  }
  return null;
}

// extension/src/datacat-portraits.ts
function createDatacatPortraits(root, source = "datacat") {
  const window2 = root.ownerDocument.defaultView;
  const waiting = new Map;
  const observer = window2?.IntersectionObserver ? new window2.IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting)
        continue;
      const start = waiting.get(entry.target);
      waiting.delete(entry.target);
      observer?.unobserve(entry.target);
      start?.();
    }
  }, { rootMargin: "128px 0px" }) : null;
  return {
    add(tile, img, thumb, card, onSettled, onStart) {
      img.width = 192;
      img.height = 240;
      img.style.height = "auto";
      const full = sourceImageUrl(card, source);
      const small = sourceThumbnailUrl(thumb || card, source) || full;
      if (!small) {
        img.remove();
        queueMicrotask(onSettled);
        return;
      }
      const start = () => {
        let fallback = full !== small && !!full;
        const finish = () => {
          img.onload = img.onerror = null;
          onSettled();
        };
        onStart?.();
        img.onload = finish;
        img.onerror = () => {
          if (fallback && tile.isConnected) {
            fallback = false;
            img.src = full;
            return;
          }
          img.remove();
          finish();
        };
        img.loading = observer ? "eager" : "lazy";
        img.src = small;
      };
      if (observer) {
        waiting.set(tile, start);
        observer.observe(tile);
      } else
        start();
    },
    forget(tile) {
      observer?.unobserve(tile);
      waiting.delete(tile);
    },
    clear() {
      observer?.disconnect();
      waiting.clear();
    }
  };
}

// extension/shared/datacat-tokens.ts
var defaultDatacatTokens = { enabled: true, minimum: 889 };
function validTokenCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function validDatacatTokens(value) {
  if (!value || typeof value !== "object")
    return false;
  return "enabled" in value && typeof value.enabled === "boolean" && "minimum" in value && validTokenCount(value.minimum) && value.minimum > 0;
}

// extension/src/datacat-token-filter.ts
function createDatacatTokenFilter(toolbar, editing, refresh, save) {
  const doc = toolbar.ownerDocument;
  const group = doc.createElement("div");
  group.className = "datacat-token-filter";
  const toggle = doc.createElement("label");
  const enabled = doc.createElement("input");
  enabled.type = "checkbox";
  toggle.append(enabled, "Hide low-token cards");
  const label = doc.createElement("label");
  const minimum = doc.createElement("input");
  minimum.type = "number";
  minimum.min = "1";
  minimum.max = String(Number.MAX_SAFE_INTEGER);
  minimum.step = "1";
  minimum.required = true;
  minimum.inputMode = "numeric";
  label.append("Min. tokens", minimum);
  group.append(toggle, label);
  toolbar.append(group);
  let current = defaultDatacatTokens;
  const floor = () => current.enabled ? current.minimum : 0;
  function reset() {
    enabled.checked = current.enabled;
    minimum.value = String(current.minimum);
    minimum.disabled = !current.enabled;
  }
  function apply() {
    const typed = minimum.valueAsNumber;
    const next = { enabled: enabled.checked, minimum: !enabled.checked && !(validTokenCount(typed) && typed > 0) ? current.minimum : typed };
    if (!validDatacatTokens(next) || next.enabled === current.enabled && next.minimum === current.minimum)
      return false;
    const previous = floor();
    current = next;
    reset();
    save(next);
    return previous !== floor();
  }
  function changed() {
    minimum.disabled = !enabled.checked;
    if (!editing() && minimum.reportValidity() && apply())
      refresh();
  }
  enabled.onchange = minimum.onchange = changed;
  reset();
  return { floor, reset, apply, valid: () => minimum.disabled || minimum.reportValidity(), load(value) {
    const previous = floor();
    current = validDatacatTokens(value) ? value : defaultDatacatTokens;
    if (!editing())
      reset();
    return previous !== floor();
  } };
}

// extension/shared/tags.ts
var label = (value) => value.normalize("NFKC").trim().replace(/^[^\p{L}\p{N}]+/u, "").trim();
var tagKey = (value) => label(value).toLowerCase().replace(/[\s_-]+/g, "");
function catalogTags(...groups) {
  const result = new Map;
  const add = (value) => {
    if (typeof value !== "string")
      return;
    const name = label(value).slice(0, 100), key = tagKey(name);
    if (key && !result.has(key) && result.size < 512)
      result.set(key, name);
  };
  for (let group of groups) {
    if (typeof group === "string" && group.startsWith("[")) {
      try {
        group = JSON.parse(group);
      } catch {
        continue;
      }
    }
    if (!Array.isArray(group))
      continue;
    for (const value of group)
      if (typeof value === "string")
        add(value);
      else if (value && typeof value === "object") {
        add(value.name || value.label || value.tag_name);
        add(value.slug || value.tagSlug);
      }
  }
  return [...result.values()];
}
function validateExcludedTags(value) {
  if (!Array.isArray(value) || value.length > 200 || value.some((v) => typeof v !== "string" || v.length > 100 || !tagKey(v)))
    throw Error("Choose up to 200 tags, each between 1 and 100 characters.");
  return catalogTags(value);
}
function validateTagFilters(value, source) {
  if (value === undefined)
    return [];
  if (!Array.isArray(value) || value.length > 20)
    throw Error("Choose up to 20 tags.");
  const tags = new Map;
  for (const item of value) {
    if (!item || typeof item.value !== "string" || !item.value.trim() || item.value.length > 100 || /[,\r\n]/.test(item.value) || typeof item.label !== "string" || !tagKey(item.label) || item.label.length > 100)
      throw Error("Invalid selected tag.");
    const id = item.value.trim();
    if (source === "datacat" && !/^[1-9][0-9]{0,9}$/.test(id) || source === "janitor" && !/^(?:[1-9][0-9]{0,9}|custom:.+)$/.test(id) || source === "saucepan" && !/^[a-z0-9_]+$/.test(id))
      throw Error("Invalid source tag.");
    tags.set(id, { value: id, label: catalogTags([item.label])[0] });
  }
  return [...tags.values()];
}

// extension/src/tag-picker.ts
function rankTagOptions(tags, search, selected = new Set) {
  const query = tagKey(search);
  if (!query)
    return [...tags].sort((a, b) => Number(selected.has(b.value)) - Number(selected.has(a.value)) || a.label.localeCompare(b.label));
  return tags.map((tag) => {
    const key = tagKey(tag.label), at = key.indexOf(query);
    const wordPrefix = tag.label.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(query));
    const rank = key === query ? 0 : key.startsWith(query) ? 1 : wordPrefix ? 2 : 3;
    return { tag, key, at, rank };
  }).filter((row) => row.at >= 0).sort((a, b) => a.rank - b.rank || a.at - b.at || a.key.length - b.key.length || a.tag.label.localeCompare(b.tag.label)).map((row) => row.tag);
}
function createTagPicker(parent, chips, source, actions) {
  const doc = parent.ownerDocument;
  const el = (tag, text = "", into = parent) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    into.append(node);
    return node;
  };
  const picker = el("section");
  picker.className = "include-tag-picker";
  picker.setAttribute("aria-label", sourceName(source) + " tags");
  const button = (text, run, into = picker) => {
    const b = el("button", text, into);
    b.type = "button";
    b.onclick = run;
    return b;
  };
  const toolbar = el("div", "", picker);
  toolbar.className = "tag-menu-actions";
  const title = el("strong", "Tags", toolbar), count = el("span", "", title);
  count.className = "tag-selection-count";
  title.tabIndex = -1;
  const clear = button("Clear tags", () => {
    if (commit([])) {
      render();
      title.focus({ preventScroll: true });
    }
  }, toolbar);
  picker.append(chips);
  const hint = el("p", "Match all selected tags", picker);
  hint.className = "muted tag-match-hint";
  const label = el("label", "", picker);
  label.className = "tag-search-field";
  const input = el("input", "", label);
  input.type = "search";
  input.maxLength = 90;
  input.placeholder = "Type to find tags…";
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Find " + sourceName(source) + " tags");
  const status = el("p", "", picker);
  status.className = "muted tag-search-status";
  status.setAttribute("role", "status");
  const list = el("div", "", picker);
  list.className = "include-tag-options";
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", "Matching tags");
  list.hidden = true;
  const add = button("Use this tag", () => {
    const label = input.value.trim();
    if (!tagKey(label))
      return;
    choose({ value: source === "janitor" ? "custom:" + label : label, label });
  });
  add.className = "add-custom-tag";
  add.hidden = true;
  const retry = button("Retry tags", () => void loadOptions());
  retry.hidden = true;
  const known = new Map(sourceTagOptions(source).map((t) => [t.value, t]));
  const cache = new Map;
  let selected = [], remote = [], active = false, dead = false, generation = 0, timer;
  let pending;
  function invalidate() {
    generation++;
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
    retry.hidden = true;
  }
  function commit(tags) {
    try {
      const next = validateTagFilters(tags, source);
      if (JSON.stringify(next) !== JSON.stringify(selected)) {
        actions.changed([...next]);
        selected = next;
      }
      paintChips();
      return true;
    } catch (e) {
      status.textContent = e.message;
      return false;
    }
  }
  function paintChips() {
    count.textContent = " · " + selected.length + " selected";
    chips.replaceChildren();
    chips.hidden = !selected.length;
    clear.disabled = !selected.length;
    for (const tag of selected) {
      const chip = button(tag.label + " ×", () => {
        if (commit(selected.filter((t) => t.value !== tag.value))) {
          render();
          (chips.querySelector("button") || title).focus({ preventScroll: true });
        }
      }, chips);
      chip.className = "tag-chip";
      chip.dataset.value = tag.value;
      chip.setAttribute("aria-label", "Remove required tag " + tag.label);
    }
  }
  function choose(tag) {
    if (!active || dead)
      return;
    if (!commit([...selected, tag])) {
      renderChecks();
      return;
    }
    invalidate();
    input.value = "";
    remote = [];
    render();
    [...chips.querySelectorAll("button")].find((b) => b.dataset.value === tag.value)?.focus({ preventScroll: true });
  }
  function renderChecks() {
    for (const input of list.querySelectorAll("input"))
      input.checked = selected.some((t) => t.value === input.dataset.value);
  }
  function render() {
    const query = tagKey(input.value);
    if (!query || !active) {
      list.replaceChildren();
      list.hidden = true;
      add.hidden = true;
      status.textContent = "Type to see matching tags.";
      return;
    }
    const all = new Map([...known, ...remote.map((t) => [t.value, t]), ...selected.map((t) => [t.value, t])]);
    const values = new Set(selected.map((t) => t.value));
    const matches = rankTagOptions([...all.values()], input.value).filter((t) => !values.has(t.value)), visible = matches.slice(0, 100);
    const rows = new Map([...list.querySelectorAll("label.check")].map((row) => [row.querySelector("input").dataset.value, row]));
    for (const [index, tag] of visible.entries()) {
      let row = rows.get(tag.value);
      if (!row) {
        row = doc.createElement("label");
        row.className = "check";
        const check = el("input", "", row);
        check.type = "checkbox";
        check.dataset.value = tag.value;
        el("span", tag.label, row);
      }
      const check = row.querySelector("input");
      check.checked = false;
      check.onchange = () => choose(tag);
      row.querySelector("span").textContent = tag.label;
      if (list.children[index] !== row)
        list.insertBefore(row, list.children[index] || null);
      rows.delete(tag.value);
    }
    for (const row of rows.values())
      row.remove();
    list.hidden = !visible.length;
    add.hidden = !["janitor", "chub"].includes(source) || [...all.values()].some((t) => tagKey(t.label) === query) || input.value.includes(",");
    add.textContent = "Use “" + input.value.trim() + "”";
    status.textContent = matches.length > 100 ? "Showing 100 matches. Keep typing to narrow them." : matches.length ? matches.length + " matching " + (matches.length === 1 ? "tag" : "tags") : "No new matching tags.";
  }
  async function loadOptions() {
    const query = input.value.trim();
    if (!actions.fetch || dead || !active || !tagKey(query))
      return;
    pending?.abort();
    pending = undefined;
    const id = ++generation;
    retry.hidden = true;
    if (cache.has(query)) {
      remote = cache.get(query);
      render();
      return;
    }
    const controller = new AbortController;
    pending = controller;
    status.textContent = "Finding tags…";
    try {
      const result = await actions.fetch(query, controller.signal);
      if (dead || !active || id !== generation || controller.signal.aborted)
        return;
      if (!Array.isArray(result.tags))
        throw Error("Invalid tag list");
      remote = result.tags.filter((t) => t && typeof t.label === "string" && typeof t.value === "string").map((t) => ({ value: t.value, label: catalogTags([t.label])[0] })).filter((t) => t.label);
      cache.set(query, remote);
      while (cache.size > 30)
        cache.delete(cache.keys().next().value);
      render();
    } catch {
      if (!dead && active && id === generation && !controller.signal.aborted) {
        status.textContent = "More tags could not be loaded.";
        retry.hidden = false;
      }
    } finally {
      if (pending === controller)
        pending = undefined;
    }
  }
  input.oninput = () => {
    invalidate();
    remote = [];
    list.scrollTop = 0;
    render();
    if (actions.fetch && tagKey(input.value))
      timer = setTimeout(() => void loadOptions(), 300);
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
    }
    if (e.key === "Escape" && input.value) {
      e.preventDefault();
      e.stopPropagation();
      invalidate();
      input.value = "";
      remote = [];
      render();
    }
  };
  paintChips();
  render();
  return {
    heading: toolbar,
    activate() {
      active = true;
      invalidate();
      input.value = "";
      remote = [];
      render();
    },
    deactivate() {
      active = false;
      invalidate();
      input.value = "";
      remote = [];
      render();
    },
    restore(tags) {
      selected = [...tags];
      paintChips();
      render();
    },
    observe(tags) {
      if (source !== "chub" && source !== "janitor")
        return;
      for (const label of catalogTags(tags)) {
        if ([...known.values()].some((t) => tagKey(t.label) === tagKey(label)))
          continue;
        if (known.size >= 2000)
          break;
        const value = source === "janitor" ? "custom:" + label : label;
        known.set(value, { value, label });
      }
    },
    dispose() {
      dead = true;
      active = false;
      invalidate();
    }
  };
}

// extension/src/compact-browse.ts
function compactBrowseControls(panel, header, options, trigger, edit) {
  const desktop = edit.desktop, tagContainer = desktop?.tagHeading.parentElement, filterBody = desktop?.sortRow.parentElement;
  let split = false, active = null;
  const doc = panel.ownerDocument;
  const win = doc.defaultView, viewport = win?.visualViewport;
  let compact = false, lastY = 0, down = 0, peak = 0, dismissedPointer = null;
  function reveal() {
    header.classList.remove("tucked");
    down = 0;
    peak = 0;
  }
  function fitOptions() {
    if (!header.classList.contains("options-open") || !win)
      return;
    const bottom = (viewport?.offsetTop || 0) + (viewport?.height || win.innerHeight), panelBottom = panel.getBoundingClientRect().bottom;
    const bounds = options.getBoundingClientRect();
    const scale = options.offsetWidth && bounds.width > 0 ? bounds.width / options.offsetWidth : 1;
    const available = Math.max(0, Math.min(bottom, panelBottom > 0 ? panelBottom : bottom) - bounds.top - 8);
    options.style.setProperty("--filter-available-height", available / scale + "px");
  }
  function setOpen(next, apply = false) {
    if (next === active)
      return;
    const tags = !!next && next === desktop?.tags;
    if (tags && active && edit.canApply?.() === false)
      return;
    active?.setAttribute("aria-expanded", "false");
    active = next;
    active?.setAttribute("aria-expanded", "true");
    header.classList.toggle("options-open", !!active);
    header.classList.toggle("tags-open", tags);
    title.textContent = split ? "Filters" : "Sort & filter";
    title.hidden = tags;
    if (desktop && tagContainer) {
      if (tags)
        close.before(desktop.tagHeading);
      else if (desktop.tagHeading.parentElement !== tagContainer)
        tagContainer.prepend(desktop.tagHeading);
    }
    if (active) {
      edit.begin();
      reveal();
      fitOptions();
    } else
      edit.end(apply);
  }
  function dismiss(apply = false) {
    const previous = active;
    setOpen(null, apply);
    previous?.focus({ preventScroll: true });
  }
  trigger.onclick = () => setOpen(active === trigger ? null : trigger);
  if (desktop)
    desktop.tags.onclick = () => {
      if (split)
        setOpen(active === desktop.tags ? null : desktop.tags);
    };
  function outside(event) {
    dismissedPointer = null;
    if (!active)
      return;
    const path = event.composedPath();
    if (split && desktop && (path.includes(desktop.tags) || path.includes(desktop.sortRow)))
      return;
    if (!path.includes(options) && !path.includes(trigger)) {
      if (path.includes(panel)) {
        dismissedPointer = event.pointerId;
        event.preventDefault();
        event.stopPropagation();
      }
      setOpen(null);
    }
  }
  function dismissedClick(event) {
    if (dismissedPointer === null)
      return;
    const pointerId = event.pointerId, matching = pointerId === undefined || pointerId === dismissedPointer;
    dismissedPointer = null;
    if (event.detail !== 0 && matching) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function canceledPointer() {
    dismissedPointer = null;
  }
  function escape(event) {
    if (event.key !== "Escape" || event.defaultPrevented || !header.classList.contains("options-open"))
      return;
    event.preventDefault();
    dismiss();
  }
  function scrolled() {
    fitOptions();
    if (!compact || panel.hidden)
      return;
    const y = Math.min(Math.max(0, panel.scrollHeight - panel.clientHeight), Math.max(0, panel.scrollTop));
    const delta = y - lastY;
    lastY = y;
    if (y <= 4) {
      reveal();
      return;
    }
    if (!delta || header.classList.contains("options-open") || header.querySelector("[aria-expanded=true]") || header.contains(doc.activeElement) && doc.activeElement?.matches(":focus-visible"))
      return;
    if (header.classList.contains("tucked")) {
      peak = Math.max(y, peak);
      if (peak - y >= 56)
        reveal();
    } else {
      down = delta > 0 ? down + delta : 0;
      if (y > header.offsetHeight && down > 10) {
        header.classList.add("tucked");
        peak = y;
      }
    }
  }
  const heading = doc.createElement("div");
  heading.className = "filter-heading";
  const title = doc.createElement("strong");
  title.textContent = "Sort & filter";
  heading.append(title);
  const close = doc.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.className = "filter-close";
  close.setAttribute("aria-label", "Close without applying");
  close.onclick = () => dismiss();
  heading.append(close);
  options.prepend(heading);
  const footer = doc.createElement("div");
  footer.className = "filter-footer";
  const status = doc.createElement("span");
  status.className = "filter-draft-status";
  status.setAttribute("role", "status");
  footer.append(status);
  const done = doc.createElement("button");
  done.type = "button";
  done.className = "compact-options-done primary";
  done.textContent = "Apply filters";
  done.onclick = () => {
    if (edit.canApply?.() === false)
      return;
    dismiss(true);
  };
  footer.append(done);
  options.append(footer);
  doc.addEventListener("pointerdown", outside, true);
  doc.addEventListener("click", dismissedClick, true);
  doc.addEventListener("pointercancel", canceledPointer, true);
  header.addEventListener("keydown", escape);
  header.addEventListener("focusin", reveal);
  panel.addEventListener("scroll", scrolled, { passive: true });
  win?.addEventListener("resize", fitOptions);
  viewport?.addEventListener("resize", fitOptions);
  viewport?.addEventListener("scroll", fitOptions);
  return {
    header,
    close: () => setOpen(null),
    setDesktop(value) {
      if (!desktop || value === split)
        return false;
      setOpen(null);
      split = value;
      header.classList.toggle("split-browse", value);
      desktop.tags.hidden = !value;
      if (value)
        desktop.tags.before(desktop.sortRow);
      else
        filterBody?.prepend(desktop.sortRow);
      return true;
    },
    setCompact(value) {
      if (compact === value)
        return;
      compact = value;
      setOpen(null);
      reveal();
      lastY = Math.max(0, panel.scrollTop);
    },
    dispose() {
      doc.removeEventListener("pointerdown", outside, true);
      doc.removeEventListener("click", dismissedClick, true);
      doc.removeEventListener("pointercancel", canceledPointer, true);
      panel.removeEventListener("scroll", scrolled);
      header.removeEventListener("keydown", escape);
      header.removeEventListener("focusin", reveal);
      win?.removeEventListener("resize", fitOptions);
      viewport?.removeEventListener("resize", fitOptions);
      viewport?.removeEventListener("scroll", fitOptions);
    }
  };
}

// extension/src/visible-gallery-badges.ts
function createVisibleGalleryBadges(root, concurrency = 2) {
  const tiles = new Map;
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  let active = true, disposed = false, running = 0, browserRevision = 0;
  let timer;
  const observer = view?.IntersectionObserver ? new view.IntersectionObserver((entries) => {
    for (const entry of entries) {
      const tile = tiles.get(entry.target);
      if (tile)
        tile.visible = entry.isIntersecting;
    }
    schedule();
  }) : null;
  function measure() {
    if (!observer && view) {
      const bounds = root.getBoundingClientRect();
      const top = Math.max(0, bounds.top), bottom = Math.min(view.innerHeight, bounds.bottom);
      for (const [element, tile] of tiles) {
        const box = element.getBoundingClientRect();
        tile.visible = box.height > 0 && box.top < bottom && box.bottom > top;
      }
    }
  }
  function schedule() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (!active || disposed || doc.hidden || running >= concurrency || !tiles.size)
      return;
    if (!observer)
      measure();
    let earliest = Infinity;
    for (const tile of tiles.values())
      if (tile.visible && !tile.checking)
        earliest = Math.min(earliest, tile.retryAt);
    if (!Number.isFinite(earliest))
      return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!active || disposed || doc.hidden)
        return;
      measure();
      for (const [element, tile] of tiles) {
        if (running >= concurrency)
          break;
        if (tile.visible && !tile.checking && tile.retryAt <= Date.now())
          inspect(element, tile);
      }
    }, Math.max(60, earliest - Date.now()));
  }
  function forget(element) {
    observer?.unobserve(element);
    tiles.delete(element);
  }
  async function inspect(element, tile) {
    running++;
    tile.checking = true;
    const revision = browserRevision;
    let found = null;
    try {
      found = await tile.check();
    } catch {}
    running--;
    tile.checking = false;
    if (tiles.get(element) === tile) {
      tile.deferred = found === undefined;
      if (found === "idle")
        tile.retryAt = revision === browserRevision ? Infinity : 0;
      else if (found === undefined) {
        tile.retryAt = Date.now() + tile.delay;
        tile.delay = Math.min(tile.delay * 2, 6000);
      } else if (found === null && ++tile.attempts < 3) {
        tile.retryAt = Date.now() + 20000 * tile.attempts;
      } else {
        forget(element);
        if (found)
          tile.found(found);
      }
    }
    schedule();
  }
  if (!observer) {
    root.addEventListener("scroll", schedule, { passive: true });
    view?.addEventListener("resize", schedule);
  }
  doc.addEventListener("visibilitychange", schedule);
  return {
    watch(element, check, found) {
      tiles.set(element, { check, found, visible: false, checking: false, attempts: 0, retryAt: 0, deferred: false, delay: 1500 });
      observer?.observe(element);
      if (!observer)
        queueMicrotask(schedule);
    },
    forget,
    clear() {
      observer?.disconnect();
      tiles.clear();
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
    setActive(value) {
      active = value;
      if (value)
        schedule();
    },
    browserReady() {
      browserRevision++;
      for (const tile of tiles.values())
        if (tile.retryAt === Infinity) {
          tile.retryAt = 0;
          tile.delay = 1500;
        }
      schedule();
    },
    wake() {
      for (const tile of tiles.values())
        if (tile.deferred && !tile.checking) {
          tile.retryAt = 0;
          tile.delay = 1500;
        }
      schedule();
    },
    dispose() {
      disposed = true;
      this.clear();
      root.removeEventListener("scroll", schedule);
      view?.removeEventListener("resize", schedule);
      doc.removeEventListener("visibilitychange", schedule);
    }
  };
}

// extension/src/browse-panel.ts
var browseKey = (o) => JSON.stringify([o.source || "janitor", o.feed, o.feed === "popular" ? "24h" : o.period || "24h", o.search || "", !!o.nsfw, (o.tags || []).map((t) => t.value).sort(), ...o.source === "datacat" ? [o.minTotalTokens ?? 0] : []]);
function cardCount(count) {
  return count + " " + (count === 1 ? "card" : "cards");
}
function createBrowserPanel(parent, source, actions, components) {
  const el = (tag, text = "", into = parent) => {
    const n = document.createElement(tag);
    n.textContent = text;
    into.append(n);
    return n;
  };
  const name = sourceName(source), feedOptions = source === "janitor" ? [["trending", "Trending"], ["popular", "Popular"]] : source === "datacat" ? [["newest", "Newest first"], ["trending", "Highly rated"], ["popular", "Chat count"]] : [["trending", "Trending"], ["popular", "Popular"], ["newest", "Newest first"]];
  if (source !== "datacat")
    feedOptions.push(["following", "Following"]);
  let feed = source === "datacat" ? "newest" : "trending", period = "24h", submitted = "", loaded = false, page = 0, cursor = "", loading = false, loadedKey = "", includeNsfw = false;
  let included = [];
  let lorebooksOnly = false, lorebookWorker;
  let lorebookPause = null, lorebookUnknownStreak = 0, lorebookRepeatedPages = 0;
  let draft = null;
  let requiredKeys = new Set;
  const rows = new Map;
  let excluded = new Set, tagWorkers = 0, dead = false, errorMessage = "";
  let backgroundPaused = false, lorebookRetry;
  let lorebookDeferDelay = 1500;
  const workActive = () => activeView && !backgroundPaused;
  let activeView = true, setupBlocked = false, startupFailure = false;
  const disabledBeforeSetup = new Map;
  let downloadedKeys = new Set;
  const galleryChecks = actions.checkGallery || actions.checkDatacatMedia || actions.checkJanitorMedia ? createVisibleGalleryBadges(parent, source === "chub" ? 2 : 1) : null;
  const portraits = createDatacatPortraits(parent, source);
  const pendingPortraits = new Map;
  function releaseTile(tile) {
    pendingPortraits.get(tile)?.(false);
    pendingPortraits.delete(tile);
  }
  function cancelLorebookBatch() {
    clearTimeout(lorebookRetry);
    lorebookRetry = undefined;
    lorebookDeferDelay = 1500;
    const worker = lorebookWorker;
    lorebookWorker = undefined;
    if (!worker)
      return;
    worker.abort();
    for (const row of rows.values())
      row.lorebookReading = false;
  }
  function clearTiles() {
    cancelLorebookBatch();
    for (const tile of pendingPortraits.keys())
      releaseTile(tile);
    galleryChecks?.clear();
    portraits.clear();
    catalog.replaceChildren();
    rows.clear();
  }
  let hasMore = false, visibleAtStart = 0, goal = 20, autoPages = 0, tagGeneration = 0;
  const blocked = (row) => {
    const fromSfwFeed = source === "chub" && row.card.sfwListing === true;
    if (!includeNsfw && (row.card.nsfw === true || row.card.nsfw === null && !fromSfwFeed))
      return true;
    if (lorebooksOnly && row.card.hasLorebook === false)
      return true;
    for (const key of row.tagKeys)
      if (excluded.has(key) && !requiredKeys.has(key))
        return true;
    if (row.known) {
      for (const key of requiredKeys)
        if (!row.tagKeys.has(key))
          return true;
    }
    return false;
  };
  const needsTags = (row) => !row.known && (excluded.size > 0 || included.length > 0);
  const needsLorebooks = (row) => lorebooksOnly && typeof row.card.hasLorebook !== "boolean";
  function mergeTags(row, tags, known) {
    for (const tag of tags) {
      const key = tagKey(tag);
      if (!row.tagKeys.has(key)) {
        row.card.tags.push(tag);
        row.tagKeys.add(key);
      }
    }
    if (known) {
      row.known = true;
      row.card.tagsKnown = true;
      row.failed = false;
    }
  }
  const visibleCount = () => [...rows.values()].filter((r) => !blocked(r) && !needsTags(r) && !needsLorebooks(r)).length;
  const hasLorebookWork = () => [...rows.values()].some((row) => !blocked(row) && (needsTags(row) ? !!actions.fetchTags && !row.failed : needsLorebooks(row) && !row.lorebookFailed));
  const lorebookSearching = () => lorebooksOnly && !lorebookPause && workActive() && !dead && !errorMessage && (loading || loaded && (hasLorebookWork() || hasMore && visibleCount() < goal));
  const controls = el("div");
  controls.className = "browse-controls";
  const toolbar = el("div", "", controls);
  toolbar.className = "browse-toolbar";
  toolbar.id = "pulls-options-" + source;
  const filterBody = el("div", "", toolbar);
  filterBody.className = "filter-body";
  const sortRow = el("div", "", filterBody);
  sortRow.className = "filter-sort-row";
  const sortLabel = el("label", "Sort by", sortRow);
  sortLabel.className = "sort-field";
  const sort = el("select", "", sortLabel);
  sort.className = "sort-select";
  sort.setAttribute("aria-label", name + " sort");
  for (const [value, label] of feedOptions)
    el("option", label, sort).value = value;
  const trending = sort.querySelector('option[value="trending"]');
  const chubTrending = source === "chub" ? trending : null;
  const weeklyValue = "trending-week";
  const weeklyOption = document.createElement("option");
  weeklyOption.value = weeklyValue;
  weeklyOption.textContent = "Trending this week";
  function setDesktop(enabled) {
    if (!compact.setDesktop(enabled))
      return;
    if (source === "janitor" && trending) {
      trending.textContent = enabled ? "Trending today" : "Trending";
      if (enabled)
        trending.after(weeklyOption);
      else
        weeklyOption.remove();
    }
    filters();
  }
  sort.onchange = () => {
    const weekly = source === "janitor" && !tagsButton.hidden && sort.value === weeklyValue;
    const nextFeed = weekly ? "trending" : sort.value;
    if (!feedOptions.some(([value]) => value === nextFeed))
      return;
    const nextPeriod = source === "janitor" && !tagsButton.hidden && nextFeed === "trending" ? weekly ? "week" : "24h" : draft?.period ?? period;
    if (draft) {
      draft.feed = nextFeed;
      draft.period = nextPeriod;
      filters();
      return;
    }
    if (feed === nextFeed && period === nextPeriod)
      return;
    feed = nextFeed;
    period = nextPeriod;
    filters();
    queue();
  };
  const btn = (parent, label, fn) => {
    const b = el("button", label, parent);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  const periods = el("div", "", sortRow);
  periods.className = "feed-options";
  periods.setAttribute("role", "group");
  periods.setAttribute("aria-label", "Trending period");
  el("span", "Time range", periods).className = "compact-period-label";
  function selectPeriod(value) {
    if (draft) {
      draft.period = value;
      filters();
    } else {
      period = value;
      filters();
      queue();
    }
  }
  const day = btn(periods, "24h", () => selectPeriod("24h")), week = btn(periods, "Weekly", () => selectPeriod("week"));
  day.setAttribute("aria-label", "24 hours");
  const form = el("form", "", controls);
  form.className = "search-row";
  form.setAttribute("role", "search");
  form.setAttribute("aria-label", name + " character search");
  toolbar.before(form);
  const searchField = el("div", "", form);
  searchField.className = "search-field";
  const search = el("input", "", searchField);
  search.type = "search";
  search.maxLength = 2048;
  search.placeholder = "Search or paste link";
  search.setAttribute("aria-label", "Search " + name + " characters");
  const searchError = el("p", "", controls);
  searchError.className = "search-error";
  searchError.setAttribute("role", "alert");
  searchError.hidden = true;
  search.oninput = () => {
    searchError.hidden = true;
    search.removeAttribute("aria-invalid");
  };
  const selectedTags = el("div");
  selectedTags.className = "included-tags";
  selectedTags.setAttribute("aria-label", name + " required tags");
  const tagPicker = createTagPicker(filterBody, selectedTags, source, { fetch: actions.fetchTagOptions, changed: (tags) => {
    if (draft) {
      draft.tags = tags;
      filters();
      return;
    }
    included = tags;
    requiredKeys = new Set(tags.map((tag) => tagKey(tag.label)));
    filters();
    queue();
  } });
  const submit = el("button", "Search", form);
  submit.type = "submit";
  submit.className = "primary";
  const tokenFilter = source === "datacat" ? createDatacatTokenFilter(filterBody, () => !!draft, () => {
    filters();
    queue();
  }, (value) => {
    actions.saveDatacatTokens?.(value).catch(() => actions.fail("Datacat’s token filter applies to this visit, but the preference could not be saved."));
  }) : null;
  const lorebookLabel = actions.fetchLorebooks ? el("label", "", filterBody) : null;
  if (lorebookLabel)
    lorebookLabel.className = "lorebook-filter";
  if (lorebookLabel)
    sortRow.after(lorebookLabel);
  const lorebookFilter = lorebookLabel ? el("input", "", lorebookLabel) : null;
  if (lorebookFilter) {
    lorebookFilter.type = "checkbox";
    el("span", "Only cards with lorebooks", lorebookLabel);
    lorebookFilter.onchange = () => {
      if (draft) {
        draft.lorebooksOnly = lorebookFilter.checked;
        filters();
        return;
      }
      lorebooksOnly = lorebookFilter.checked;
      applyLorebookFilter();
    };
  }
  search.enterKeyHint = "search";
  const tagsButton = el("button", "Tags", form);
  tagsButton.type = "button";
  tagsButton.className = "desktop-tags";
  tagsButton.hidden = true;
  tagsButton.setAttribute("aria-controls", toolbar.id);
  tagsButton.setAttribute("aria-expanded", "false");
  const optionsButton = el("button", "Filters", form);
  optionsButton.type = "button";
  optionsButton.className = "compact-options";
  optionsButton.setAttribute("aria-controls", toolbar.id);
  optionsButton.setAttribute("aria-expanded", "false");
  function submitSearch() {
    let parsed;
    try {
      parsed = characterSearch(search.value);
    } catch (error) {
      searchError.textContent = error.message;
      searchError.hidden = false;
      search.setAttribute("aria-invalid", "true");
      return;
    }
    compact.close();
    searchError.hidden = true;
    search.removeAttribute("aria-invalid");
    if (parsed.link && parsed.link.source !== source) {
      if (actions.openCharacterLink)
        actions.openCharacterLink(parsed.link);
      else {
        searchError.textContent = "Switch to the character’s site to search this link.";
        searchError.hidden = false;
      }
      return;
    }
    submitted = parsed.search;
    search.value = submitted;
    if (chubTrending)
      chubTrending.textContent = submitted && !parsed.link ? "Most favorited" : "Trending";
    filters();
    queue();
  }
  const clear = btn(searchField, "×", () => {
    search.value = "";
    submitSearch();
  });
  clear.className = "clear-search";
  clear.setAttribute("aria-label", "Clear search");
  clear.hidden = true;
  form.onsubmit = (event) => {
    event.preventDefault();
    submitSearch();
  };
  const header = el("div");
  header.className = "results-header";
  const heading = el("h3", "", header);
  const compact = compactBrowseControls(parent, controls, toolbar, optionsButton, {
    canApply: () => tokenFilter?.valid() ?? true,
    desktop: { tags: tagsButton, sortRow, tagHeading: tagPicker.heading },
    begin() {
      draft ??= { feed, period, tags: included, lorebooksOnly };
      if (tagsButton.hidden || tagsButton.getAttribute("aria-expanded") === "true")
        tagPicker.activate();
      else
        tagPicker.deactivate();
      filterBody.scrollTop = 0;
      filters();
    },
    end(apply) {
      if (!draft)
        return;
      tagPicker.deactivate();
      const next = draft;
      draft = null;
      const tokensChanged = apply && tokenFilter?.apply();
      if (!apply)
        tokenFilter?.reset();
      const changed = next.feed !== feed || next.period !== period || next.tags !== included;
      const lorebooksChanged = next.lorebooksOnly !== lorebooksOnly;
      if (apply) {
        feed = next.feed;
        period = next.period;
        included = next.tags;
        lorebooksOnly = next.lorebooksOnly;
        requiredKeys = new Set(included.map((tag) => tagKey(tag.label)));
      } else if (next.tags !== included)
        tagPicker.restore(included);
      filters();
      if (apply && (changed || tokensChanged))
        queue();
      else if (apply && lorebooksChanged)
        applyLorebookFilter();
    }
  });
  header.classList.add("feed-title");
  const followingNote = el("p", "Following: cards from creators you follow. Keywords and tags filter the feed pages you load.", header.parentElement);
  followingNote.className = "muted following-note";
  followingNote.hidden = true;
  const summary = el("p", "", parent);
  summary.className = "muted";
  summary.setAttribute("aria-live", "polite");
  const lorebookSearchActions = el("div");
  lorebookSearchActions.className = "lorebook-search-actions";
  lorebookSearchActions.hidden = true;
  const stopLorebookSearch = btn(lorebookSearchActions, "Stop searching", () => pauseLorebookSearch("user"));
  const resumeLorebookSearch = btn(lorebookSearchActions, "Resume search", () => {
    resetLorebookSearch();
    paint();
    loadTags();
    loadLorebooks();
    fillPage();
  });
  const catalog = el("div");
  catalog.className = "catalog";
  catalog.setAttribute("aria-label", name + " cards");
  const placeholders = el("div");
  placeholders.className = "catalog catalog-skeletons";
  placeholders.setAttribute("aria-hidden", "true");
  placeholders.hidden = true;
  const initialSpinners = Array.from({ length: 4 }, () => {
    const slot = el("span", "", el("div", "", placeholders));
    slot.className = "catalog-tile-spinner";
    return spinnerSlot(slot, components);
  });
  const more = btn(parent, "Load more cards", () => {
    if (!loading && !waiting && hasMore && !(lorebooksOnly && (lorebookPause || lorebookSearching())))
      queue(page + 1);
  });
  more.className = "load-more";
  more.hidden = true;
  const slot = el("span");
  slot.className = "catalog-more-spinner";
  slot.setAttribute("role", "status");
  slot.setAttribute("aria-label", "Loading more cards");
  const spin = spinnerSlot(slot, components);
  let waiting = null;
  const existingTiles = new Set;
  function syncLoading() {
    placeholders.hidden = waiting !== "initial";
    for (const show of initialSpinners)
      show(!placeholders.hidden && activeView);
    const searching = lorebookSearching(), canResume = lorebooksOnly && !!lorebookPause && (loading || hasMore || hasLorebookWork());
    stopLorebookSearch.hidden = !searching;
    resumeLorebookSearch.hidden = !canResume;
    lorebookSearchActions.hidden = !searching && !canResume;
    more.hidden = !hasMore || waiting !== null || lorebooksOnly && (searching || canResume);
    more.disabled = loading || waiting !== null;
    spin(waiting === "more" && activeView);
    catalog.setAttribute("aria-busy", String(loading || waiting !== null));
    if (!waiting)
      existingTiles.clear();
  }
  const retryTags = btn(parent, "Retry missing tags", () => {
    for (const row of rows.values())
      row.failed = false;
    loadTags();
  });
  retryTags.hidden = true;
  const retryLorebooks = btn(parent, "Retry lorebook checks", () => {
    for (const row of rows.values())
      row.lorebookFailed = false;
    resetLorebookSearch();
    paint();
    loadLorebooks();
    fillPage();
  });
  retryLorebooks.hidden = true;
  const retryPage = btn(parent, "Retry " + name, () => {
    if (startupFailure && actions.retryStartup) {
      actions.retryStartup();
      return;
    }
    queue(loaded ? page + 1 : 1);
  });
  retryPage.hidden = true;
  function filters() {
    followingNote.hidden = feed !== "following" || !!characterSearch(submitted).link;
    const split = !tagsButton.hidden, shownFeed = draft?.feed ?? feed, shownPeriod = draft?.period ?? period;
    const janitorTrending = source === "janitor" && shownFeed === "trending";
    sort.value = split && janitorTrending && shownPeriod === "week" ? weeklyValue : shownFeed;
    periods.hidden = split || !janitorTrending;
    day.setAttribute("aria-pressed", String(shownPeriod === "24h"));
    week.setAttribute("aria-pressed", String(shownPeriod === "week"));
    sortRow.classList.toggle("single-sort", periods.hidden);
    if (lorebookFilter)
      lorebookFilter.checked = draft?.lorebooksOnly ?? lorebooksOnly;
    const changed = !!draft && (draft.feed !== feed || draft.period !== period || JSON.stringify(draft.tags) !== JSON.stringify(included) || draft.lorebooksOnly !== lorebooksOnly);
    const draftStatus = toolbar.querySelector(".filter-draft-status");
    if (draftStatus)
      draftStatus.textContent = changed ? "Changes not applied" : "No changes";
    const tagCount = split && draft ? draft.tags.length : included.length;
    const count = tagCount ? " · " + tagCount : "";
    tagsButton.textContent = "Tags" + count;
    tagsButton.setAttribute("aria-label", name + " tags, " + tagCount + " selected");
    tagsButton.title = (draft?.tags ?? included).map((tag) => tag.label).join(", ") || "Filter by tags";
    optionsButton.textContent = "Filters" + (split ? "" : count);
    if (draft)
      return;
    const label = sort.options[sort.selectedIndex]?.textContent || feed;
    const selection = [label, ...periods.hidden ? [] : [period === "week" ? "Weekly" : "24h"], ...included.length ? [included.length + (included.length === 1 ? " tag" : " tags")] : [], ...tokenFilter?.floor() ? [tokenFilter.floor() + "+ tokens"] : [], ...lorebooksOnly ? ["With lorebooks"] : []].join(" · ");
    optionsButton.title = selection;
    optionsButton.setAttribute("aria-label", (split ? "Filter " : "Sort & filter ") + name + " cards, " + selection);
  }
  function title() {
    const label = feedOptions.find(([value]) => value === feed)[1];
    return submitted ? "Search results" : source === "janitor" && feed === "trending" ? label + " · " + (period === "week" ? "Weekly" : "24 hours") : label;
  }
  function resetLorebookSearch() {
    lorebookPause = null;
    lorebookUnknownStreak = 0;
    lorebookRepeatedPages = 0;
    autoPages = 0;
  }
  function pauseLorebookSearch(reason) {
    if (!lorebooksOnly || dead)
      return;
    lorebookPause = reason;
    waiting = null;
    paint();
    syncLoading();
  }
  function applyLorebookFilter() {
    resetLorebookSearch();
    visibleAtStart = 0;
    goal = Math.max(20, visibleCount());
    filters();
    paint();
    loadTags();
    loadLorebooks();
    fillPage();
  }
  function options(next = 1) {
    return { source, feed, period: feed === "popular" ? "24h" : period, search: submitted, page: next, nsfw: includeNsfw, tags: included, cursor: next > 1 ? cursor : undefined, ...tokenFilter && { minTotalTokens: tokenFilter.floor() } };
  }
  function queue(next = 1, refresh = false, automatic = false) {
    if (setupBlocked) {
      setupNeeded();
      return;
    }
    loading = true;
    errorMessage = "";
    retryPage.hidden = true;
    catalog.setAttribute("aria-busy", "true");
    more.disabled = true;
    clear.hidden = !submitted;
    heading.textContent = title();
    if (!automatic) {
      resetLorebookSearch();
      visibleAtStart = next === 1 ? 0 : visibleCount();
      goal = visibleAtStart + 20;
      waiting = next === 1 ? "initial" : "more";
      existingTiles.clear();
      if (waiting === "more")
        for (const tile of catalog.children)
          existingTiles.add(tile);
    }
    if (next === 1) {
      loaded = false;
      page = 0;
      cursor = "";
      hasMore = false;
      tagGeneration++;
      tagWorkers = 0;
      clearTiles();
      more.hidden = true;
      retryTags.hidden = true;
      retryLorebooks.hidden = true;
    }
    syncLoading();
    summary.textContent = automatic ? `${cardCount(visibleCount())} shown · Finding more matching cards…` : next > 1 ? "Loading more cards…" : "Loading " + title().toLowerCase() + "…";
    if (lorebooksOnly && loaded)
      paint();
    actions.queue({ ...options(next), ...refresh ? { refresh: true } : {} });
  }
  function autoFill() {
    if (!loaded || loading || !hasMore || dead || !workActive() || errorMessage)
      return;
    if (lorebooksOnly && lorebookPause)
      return;
    const shown = visibleCount();
    const emptyFilteredPage = shown <= visibleAtStart && (excluded.size > 0 || included.length > 0 || !includeNsfw);
    if (!lorebooksOnly && source !== "saucepan" && !included.length && !emptyFilteredPage)
      return;
    if (shown >= goal || [...rows.values()].some((r) => !blocked(r) && (needsTags(r) && (!lorebooksOnly || !r.failed) || needsLorebooks(r) && !needsTags(r) && !r.lorebookFailed)))
      return;
    const limit = lorebooksOnly ? 29 : source === "janitor" || emptyFilteredPage ? 3 : 10;
    if (autoPages < limit) {
      autoPages++;
      queue(page + 1, false, true);
    } else if (lorebooksOnly)
      pauseLorebookSearch("budget");
    else if (!summary.textContent?.includes("Load more to continue."))
      summary.textContent += " · Few matches. Load more to continue.";
  }
  function fillPage() {
    if (lorebooksOnly && lorebookPause) {
      waiting = null;
      syncLoading();
      return;
    }
    autoFill();
    if (waiting && loaded && !loading && workActive() && ![...rows.values()].some((row) => !blocked(row) && (actions.fetchTags && needsTags(row) && !row.failed || !needsTags(row) && needsLorebooks(row) && !row.lorebookFailed))) {
      waiting = null;
      syncLoading();
    }
    syncLoading();
  }
  function updateBadge(art, media) {
    let badge = art.querySelector(".media-badge");
    if (!media) {
      badge?.remove();
      return;
    }
    if (!badge) {
      badge = btn(art, "", () => {
        badge.setAttribute("aria-expanded", String(badge.getAttribute("aria-expanded") !== "true"));
      });
      badge.className = "media-badge";
      badge.setAttribute("aria-expanded", "false");
      badge.onblur = () => badge.setAttribute("aria-expanded", "false");
      el("span", "", badge);
    }
    const label = mediaLabel(media);
    badge.querySelector("svg")?.remove();
    badge.prepend(mediaBadgeIcon(parent.ownerDocument, media));
    badge.title = label;
    badge.setAttribute("aria-label", label);
    badge.lastElementChild.textContent = label;
  }
  function updateDownloaded(tile, card) {
    const key = downloadedCardKey(source, card), present = !!key && downloadedKeys.has(key);
    const old = tile.querySelector(".downloaded-badge");
    if (!present) {
      old?.remove();
      return;
    }
    if (old)
      return;
    const badge = el("span", "✓", tile.querySelector(".catalog-art"));
    badge.className = "downloaded-badge";
    badge.title = "Downloaded";
    badge.setAttribute("role", "img");
    badge.setAttribute("aria-label", "Downloaded");
  }
  function tileFor(card) {
    const tile = document.createElement("article");
    tile.className = "catalog-card";
    const art = el("div", "", tile);
    art.className = "catalog-art";
    const applyMedia = (media) => {
      card.mediaBadge = (card.mediaBadge || 0) | (card.hasGallery ? 1 /* Gallery */ : 0) | media;
      updateBadge(art, card.mediaBadge);
    };
    const watchDatacat = () => {
      if (source !== "datacat" || card.mediaBadge === (3 /* Both */ | 4 /* Page */) || dead || !galleryChecks || !actions.checkDatacatMedia || !tile.isConnected || rows.get(card.id)?.tile !== tile)
        return;
      const check = actions.checkDatacatMedia;
      galleryChecks.watch(tile, () => check(card.id), applyMedia);
    };
    if (card.avatar || card.thumbnail) {
      const img = el("img", "", art);
      img.alt = card.name;
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      const slot = el("span", "", art);
      slot.className = "catalog-tile-spinner";
      slot.setAttribute("aria-hidden", "true");
      const show = spinnerSlot(slot, components);
      art.setAttribute("aria-busy", "true");
      pendingPortraits.set(tile, show);
      portraits.add(tile, img, card.thumbnail, card.avatar || card.thumbnail, () => {
        if (!pendingPortraits.has(tile))
          return;
        releaseTile(tile);
        slot.remove();
        art.removeAttribute("aria-busy");
        if (waiting === "more" && tile.parentElement === catalog && !existingTiles.has(tile)) {
          waiting = null;
          syncLoading();
        }
        watchDatacat();
      }, () => show(true));
    } else if (source === "datacat")
      queueMicrotask(watchDatacat);
    const galleryId = source === "saucepan" ? card.galleryLookupId : card.galleryProjectId;
    const canCheck = source === "saucepan" ? typeof galleryId === "string" : Number.isSafeInteger(galleryId) && galleryId > 0;
    if (canCheck && galleryChecks && actions.checkGallery && !card.hasGallery && !(card.mediaBadge & 1 /* Gallery */)) {
      const check = actions.checkGallery;
      galleryChecks.watch(tile, async () => {
        const found = await check(galleryId, card.galleryCovers ?? card.avatar ?? null);
        return found == null ? found : found ? 1 /* Gallery */ : 0 /* None */;
      }, applyMedia);
    }
    if (source === "janitor" && actions.checkJanitorMedia && galleryChecks && !(card.mediaBadge & 2 /* Chat */)) {
      galleryChecks.watch(tile, () => actions.checkJanitorMedia(card.id), applyMedia);
    }
    updateBadge(art, card.mediaBadge || (card.hasGallery ? 1 /* Gallery */ : 0));
    updateDownloaded(tile, card);
    const title = el("h3", "", tile);
    const info = btn(title, card.name, () => {
      actions.info(card).catch((e) => actions.fail(e.message));
    });
    info.className = "open-card";
    info.setAttribute("aria-label", "Info for " + card.name);
    art.onclick = (event) => {
      if (event.target.closest(".media-badge"))
        return;
      info.click();
    };
    if (card.creator)
      el("div", "By " + card.creator, tile).className = "muted";
    el("p", card.description || "", tile);
    const controls = el("div", "", tile);
    controls.className = "card-actions";
    const extract = btn(controls, source === "janitor" ? "Extract" : "Download", () => {
      extract.disabled = true;
      actions.inspect(card).catch((e) => actions.fail(e.message)).finally(() => {
        extract.disabled = false;
      });
    });
    extract.className = "primary";
    return tile;
  }
  function paint() {
    if (dead)
      return;
    let shown = 0, hidden = 0, checking = 0, failed = 0, lorebookChecking = 0, lorebookFailed = 0;
    const visible = [];
    for (const row of rows.values()) {
      const isBlocked = blocked(row), waiting = needsTags(row);
      if (row.failed)
        failed++;
      if (isBlocked || waiting) {
        row.tile = null;
        if (isBlocked)
          hidden++;
        else
          checking++;
        continue;
      }
      if (needsLorebooks(row)) {
        row.tile = null;
        if (row.lorebookFailed)
          lorebookFailed++;
        else
          lorebookChecking++;
        continue;
      }
      shown++;
      row.tile ??= tileFor(row.card);
      visible.push(row.tile);
    }
    const keep = new Set(visible);
    for (const child of [...catalog.children]) {
      const tile = child;
      if (keep.has(tile))
        continue;
      galleryChecks?.forget(tile);
      portraits.forget(tile);
      releaseTile(tile);
      tile.remove();
    }
    let next = catalog.firstElementChild;
    for (const tile of visible) {
      if (tile === next)
        next = next.nextElementSibling;
      else
        catalog.insertBefore(tile, next);
    }
    if (waiting && visible.some((tile) => !existingTiles.has(tile))) {
      waiting = null;
      syncLoading();
    }
    retryTags.hidden = !failed;
    retryLorebooks.hidden = !lorebookFailed;
    if (errorMessage)
      summary.textContent = errorMessage;
    else if (loaded) {
      const checkingLabel = lorebookPause || !activeView ? "not yet checked for lorebooks" : "checking lorebooks";
      const parts = [`${cardCount(shown)} shown`, ...lorebooksOnly ? [`${cardCount(rows.size)} scanned`] : [], ...hidden ? [`${hidden} hidden by filters`] : [], ...checking ? [`${checking} ${failed ? "waiting for tags (retry available)" : "checking tags"}`] : [], ...lorebookChecking ? [`${lorebookChecking} ${checkingLabel}`] : [], ...lorebookFailed ? [`${lorebookFailed} lorebook ${lorebookFailed === 1 ? "check" : "checks"} unavailable (retry available)`] : [], sourceName(source)];
      const linked = !!characterSearch(submitted).link;
      summary.textContent = rows.size || lorebooksOnly ? parts.join(" · ") + (linked ? " · Character link" : submitted ? " · matching “" + submitted + "”" : "") + (source === "chub" && feed === "trending" && submitted && !linked ? " · sorted by favorites" : "") : feed === "following" ? "No matching cards on this feed page. " + (hasMore ? "Load more to continue." : "Follow creators on " + name + " or adjust your filters.") : "No cards found. Try different keywords or filters.";
      if ((source === "chub" || lorebooksOnly) && !shown && hidden && !checking && !lorebookChecking && !lorebookFailed && !hasMore)
        summary.textContent += " · No matches for these filters.";
      if (lorebooksOnly) {
        if (lorebookPause && (loading || hasMore || hasLorebookWork())) {
          const reason = lorebookPause === "budget" ? "30 source pages searched" : lorebookPause === "unavailable" ? "8 consecutive lorebook checks unavailable" : lorebookPause === "repeated" ? "3 pages returned no new cards" : "stopped";
          summary.textContent += ` · Search paused (${reason}). Resume search to continue.`;
        } else if (lorebookSearching())
          summary.textContent += ` · Searching for ${goal} matches…`;
        else if (!hasMore && !loading && !hasLorebookWork())
          summary.textContent += " · End of results.";
      }
    }
    syncLoading();
  }
  const pendingTags = (row) => workActive() && !(lorebooksOnly && lorebookPause) && needsTags(row) && !blocked(row) && !row.failed && !row.reading;
  function loadTags() {
    const fetchTags = actions.fetchTags;
    if (!fetchTags || dead)
      return;
    const generation = tagGeneration;
    const worker = async () => {
      while (!dead && generation === tagGeneration) {
        const batch = [...rows.values()].filter(pendingTags).slice(0, 4);
        if (!batch.length)
          break;
        for (const row of batch)
          row.reading = true;
        let result;
        try {
          result = await fetchTags(batch.map((r) => r.card.id));
        } catch {
          result = { cards: [] };
        }
        if (dead || generation !== tagGeneration)
          break;
        const discovered = [];
        for (const row of batch) {
          if (rows.get(row.card.id) !== row)
            continue;
          const found = Array.isArray(result?.cards) ? result.cards.find((c) => c.id === row.card.id) : undefined;
          row.reading = false;
          if (found?.tagsKnown && Array.isArray(found.tags)) {
            const tags = catalogTags(found.tags);
            mergeTags(row, tags, true);
            discovered.push(...tags);
          } else
            row.failed = !row.known;
        }
        tagPicker.observe(discovered);
        paint();
        loadLorebooks();
        fillPage();
      }
    };
    while (tagWorkers < 2 && [...rows.values()].some(pendingTags)) {
      tagWorkers++;
      worker().finally(() => {
        if (generation === tagGeneration) {
          tagWorkers--;
          loadTags();
        }
      });
    }
  }
  const pendingLorebooks = (row) => workActive() && !lorebookPause && needsLorebooks(row) && !blocked(row) && !needsTags(row) && !row.lorebookFailed && !row.lorebookReading;
  function loadLorebooks() {
    const fetchLorebooks = actions.fetchLorebooks;
    if (!fetchLorebooks || dead || !workActive() || !lorebooksOnly || lorebookPause || lorebookWorker || lorebookRetry || ![...rows.values()].some(pendingLorebooks))
      return;
    const generation = tagGeneration, worker = new AbortController;
    lorebookWorker = worker;
    (async () => {
      while (!dead && generation === tagGeneration && workActive() && lorebooksOnly && !lorebookPause) {
        const batch = [...rows.values()].filter(pendingLorebooks).slice(0, 2);
        if (!batch.length)
          break;
        for (const row of batch)
          row.lorebookReading = true;
        let result;
        try {
          result = await fetchLorebooks(batch.map((row) => row.card.id), worker.signal);
        } catch {}
        if (worker.signal.aborted || dead || generation !== tagGeneration)
          break;
        if (result?.deferred) {
          for (const row of batch)
            row.lorebookReading = false;
          if (workActive())
            lorebookRetry = setTimeout(() => {
              lorebookRetry = undefined;
              loadLorebooks();
            }, lorebookDeferDelay);
          lorebookDeferDelay = Math.min(lorebookDeferDelay * 2, 6000);
          break;
        }
        lorebookDeferDelay = 1500;
        for (const row of batch) {
          if (rows.get(row.card.id) !== row)
            continue;
          row.lorebookReading = false;
          const found = Array.isArray(result?.cards) ? result.cards.find((card) => card.id === row.card.id) : undefined;
          if (typeof row.card.hasLorebook !== "boolean" && typeof found?.hasLorebook === "boolean")
            row.card.hasLorebook = found.hasLorebook;
          row.lorebookFailed = typeof row.card.hasLorebook !== "boolean";
          lorebookUnknownStreak = row.lorebookFailed ? lorebookUnknownStreak + 1 : 0;
          if (lorebooksOnly && !lorebookPause && lorebookUnknownStreak >= 8) {
            lorebookPause = "unavailable";
            waiting = null;
          }
        }
        paint();
        fillPage();
      }
    })().finally(() => {
      if (lorebookWorker !== worker)
        return;
      lorebookWorker = undefined;
      loadLorebooks();
    });
  }
  function setupNeeded() {
    loading = false;
    waiting = null;
    syncLoading();
    catalog.setAttribute("aria-busy", "false");
    if (startupFailure)
      return;
    errorMessage = "";
    retryPage.hidden = true;
    summary.textContent = "";
  }
  filters();
  heading.textContent = title();
  return {
    compact,
    setDesktop,
    searchLink(url) {
      search.value = url;
      submitSearch();
    },
    setSetupBlocked(value) {
      if (setupBlocked === value)
        return;
      setupBlocked = value;
      parent.classList.toggle("setup-blocked", value);
      compact.close();
      controls.classList.remove("tucked");
      for (const group of [form, toolbar, selectedTags])
        group.inert = value;
      for (const input of [...form.querySelectorAll("input,button,select"), ...toolbar.querySelectorAll("input,button,select")]) {
        if (value) {
          disabledBeforeSetup.set(input, input.disabled);
          input.disabled = true;
        } else if (disabledBeforeSetup.has(input))
          input.disabled = disabledBeforeSetup.get(input);
      }
      if (value) {
        search.setAttribute("aria-describedby", "janitor-browser-guidance");
        setupNeeded();
      } else {
        disabledBeforeSetup.clear();
        search.removeAttribute("aria-describedby");
      }
    },
    setDownloaded(keys) {
      downloadedKeys = new Set(keys);
      for (const row of rows.values())
        if (row.tile)
          updateDownloaded(row.tile, row.card);
    },
    loadDatacatTokens(value) {
      if (tokenFilter?.load(value)) {
        filters();
        if (loaded || loading)
          queue();
      }
    },
    noteMedia(id, media, confirmedGallery) {
      if (!media && confirmedGallery === undefined)
        return;
      const row = rows.get(id);
      if (!row)
        return;
      if (confirmedGallery !== undefined) {
        row.card.hasGallery = confirmedGallery;
        row.card.galleryLookupId = undefined;
        row.card.mediaBadge = (row.card.mediaBadge || 0) & ~1 /* Gallery */;
        if (row.tile)
          galleryChecks?.forget(row.tile);
      }
      row.card.mediaBadge = (row.card.mediaBadge || 0) | (row.card.hasGallery ? 1 /* Gallery */ : 0) | media;
      const art = row.tile?.querySelector(".catalog-art");
      if (art)
        updateBadge(art, row.card.mediaBadge);
    },
    load() {
      if (!dead && !loaded && !loading)
        queue();
    },
    refresh() {
      if (!dead)
        queue(1, true);
    },
    error(message, startup = false) {
      startupFailure = startup;
      parent.classList.toggle("startup-failed", startup);
      summary.classList.toggle("browse-startup-error", startup);
      retryPage.classList.toggle("browse-startup-retry", startup);
      loading = false;
      waiting = null;
      errorMessage = message;
      syncLoading();
      retryPage.hidden = false;
      summary.textContent = message;
    },
    clearStartupError() {
      if (!startupFailure)
        return;
      startupFailure = false;
      parent.classList.remove("startup-failed");
      summary.classList.remove("browse-startup-error");
      retryPage.classList.remove("browse-startup-retry");
      setupNeeded();
    },
    setupNeeded,
    setExcludedTags(tags) {
      const next = new Set(tags.map(tagKey));
      const changed = next.size !== excluded.size || [...next].some((k) => !excluded.has(k));
      excluded = next;
      if (changed) {
        resetLorebookSearch();
        visibleAtStart = 0;
        goal = Math.max(20, visibleCount());
      }
      paint();
      loadTags();
      loadLorebooks();
      if (changed)
        fillPage();
    },
    setIncludeNsfw(value) {
      const next = value === true;
      if (next === includeNsfw)
        return;
      includeNsfw = next;
      if (loaded || loading)
        queue();
    },
    setActive(value) {
      activeView = value;
      if (!value)
        compact.close();
      paint();
      syncLoading();
      galleryChecks?.setActive(value && !backgroundPaused);
      if (value) {
        loadTags();
        loadLorebooks();
        fillPage();
      }
    },
    setBackgroundPaused(value) {
      if (backgroundPaused === value)
        return;
      backgroundPaused = value;
      clearTimeout(lorebookRetry);
      lorebookRetry = undefined;
      galleryChecks?.setActive(activeView && !value);
      if (!value && activeView) {
        loadTags();
        loadLorebooks();
        fillPage();
      }
    },
    wakeMedia() {
      galleryChecks?.browserReady();
    },
    wakeBackground() {
      if (dead || !workActive())
        return;
      galleryChecks?.wake();
      if (lorebookRetry) {
        clearTimeout(lorebookRetry);
        lorebookRetry = undefined;
        lorebookDeferDelay = 1500;
        loadLorebooks();
      }
    },
    dispose() {
      dead = true;
      clearTimeout(lorebookRetry);
      compact.dispose();
      spin(false);
      for (const show of initialSpinners)
        show(false);
      existingTiles.clear();
      clearTiles();
      galleryChecks?.dispose();
      tagPicker.dispose();
    },
    show(result) {
      if (browseKey(result) !== browseKey(options()))
        return;
      if (result.page === 1 || loadedKey !== browseKey(result)) {
        tagGeneration++;
        tagWorkers = 0;
        clearTiles();
      }
      loaded = true;
      loading = false;
      errorMessage = "";
      page = result.page;
      cursor = result.cursor || "";
      loadedKey = browseKey(result);
      catalog.setAttribute("aria-busy", "false");
      const before = rows.size;
      let confirmedListing = false;
      const discovered = [];
      for (const card of result.cards) {
        const tags = catalogTags(card.tags), known = card.tagsKnown !== false && (Array.isArray(card.tags) || source !== "datacat");
        const previous = rows.get(card.id);
        if (typeof card.hasLorebook === "boolean" && (!previous || typeof previous.card.hasLorebook !== "boolean"))
          confirmedListing = true;
        if (previous) {
          if (card.nsfw === true || previous.card.nsfw !== true && card.nsfw === false)
            previous.card.nsfw = card.nsfw;
          if (card.sfwListing === true)
            previous.card.sfwListing = true;
          if (card.hasLorebook === true || typeof previous.card.hasLorebook !== "boolean" && card.hasLorebook === false) {
            previous.card.hasLorebook = card.hasLorebook;
            previous.lorebookFailed = false;
          }
          mergeTags(previous, tags, known);
        } else {
          rows.set(card.id, { card: { ...card, tags }, tagKeys: new Set(tags.map(tagKey)), known, failed: false, reading: false, lorebookFailed: false, lorebookReading: false, tile: null });
        }
        discovered.push(...tags);
      }
      hasMore = !!result.hasMore;
      if (lorebooksOnly) {
        if (confirmedListing)
          lorebookUnknownStreak = 0;
        lorebookRepeatedPages = rows.size === before ? lorebookRepeatedPages + 1 : 0;
        if (hasMore && !lorebookPause && lorebookRepeatedPages >= 3) {
          lorebookPause = "repeated";
          waiting = null;
        }
      }
      tagPicker.observe(discovered);
      paint();
      syncLoading();
      loadTags();
      loadLorebooks();
      fillPage();
    }
  };
}

// extension/src/history-card.ts
var uuid4 = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function historyCard(row) {
  if (typeof row.sourceUrl !== "string")
    return null;
  try {
    const url = new URL(row.sourceUrl);
    if (url.protocol !== "https:" || url.port || url.username || url.password)
      return null;
    const source = sourceIds.find((site) => sourceHosts[site] === url.hostname.replace(/^www\./, ""));
    if (!source || row.source && row.source !== source && !(source === "janitor" && row.source === "janitor-native"))
      return null;
    const origin = "https://" + sourceHosts[source];
    if (source === "janitor") {
      const target = janitorDownloadUrl(origin + url.pathname);
      const id = target.slice(target.lastIndexOf("/") + 1);
      return uuid4.test(id) ? { source, id, url: target, name: row.name } : null;
    }
    const prefix = source === "chub" ? "/characters/" : source === "saucepan" ? "/companion/" : "/characters/recent/";
    if (!url.pathname.startsWith(prefix))
      return null;
    const path = url.pathname.slice(prefix.length).replace(/\/$/, "");
    if (source === "chub" ? !/^[\w.-]{1,150}\/[\w.-]{1,250}$/.test(path) : !uuid4.test(path))
      return null;
    return { source, path, id: path, name: row.name, url: origin + prefix + path };
  } catch {
    return null;
  }
}

// extension/src/frontend-policies.ts
var historyStates = {
  done: { label: "Saved", category: "completed" },
  canceled: { label: "Canceled", category: "canceled" },
  "download-failed": { label: "Download failed", category: "failed" },
  ready: { label: "Ready to review", category: "review" },
  running: { label: "Saving", category: "review" },
  partial: { label: "Needs review", category: "review" },
  interrupted: { label: "Save interrupted", category: "review" },
  failed: { label: "Save failed", category: "review" },
  review: { label: "Save record unreadable", category: "review" }
};
function historyState(status, corrupt = false) {
  if (corrupt)
    return { label: "Unreadable", category: "review" };
  return historyStates[typeof status === "string" ? status : ""] ?? historyStates.ready;
}
function frontendPollDelay(state) {
  if (state.again)
    return 0;
  if (state.urgentRead && !state.failed)
    return 300;
  return !state.visible && !state.workPending ? 7500 : 1500;
}

// extension/src/panel-visibility.ts
function observePanelVisibility(root, onVisible) {
  const doc = root.ownerDocument, view = doc.defaultView;
  let intersecting;
  const observer = view?.IntersectionObserver ? new view.IntersectionObserver((entries) => {
    for (const entry of entries)
      if (entry.target === root) {
        intersecting = entry.isIntersecting;
        if (intersecting && entry.intersectionRatio > 0)
          onVisible?.();
      }
  }) : undefined;
  observer?.observe(root);
  return {
    visible() {
      if (!root.isConnected || doc.visibilityState === "hidden")
        return false;
      for (let node = root;node; node = node.parentElement) {
        if (node.hidden)
          return false;
        const style = view?.getComputedStyle(node);
        if (style?.display === "none" || style?.visibility === "hidden" || style?.visibility === "collapse")
          return false;
      }
      return intersecting !== false;
    },
    activated() {
      intersecting = undefined;
    },
    dispose() {
      observer?.disconnect();
    }
  };
}

// extension/src/datacat-preview-style.ts
var datacatPreviewCss = `
.jar-native.info-popup[data-source=datacat] .info-page{gap:14px 24px;border-color:var(--cp-line);background:var(--lumiverse-bg-opaque,var(--cp-panel));color:var(--cp-text)}
.jar-native.info-popup[data-source=datacat] .info-heading h2{font-size:clamp(22px,3cqi,30px);line-height:1.2;letter-spacing:-.015em;color:var(--cp-text)}
.jar-native.info-popup[data-source=datacat] .info-cover{background:var(--lumiverse-card-image-bg,var(--cp-fill))}
.jar-native.info-popup[data-source=datacat] .info-cover .info-avatar{max-height:min(38dvh,320px);object-fit:contain}
.jar-native.info-popup[data-source=datacat] .info-tags{margin:10px 0;gap:6px}
.jar-native.info-popup[data-source=datacat] .info-tags span{line-height:1.4;background:var(--cp-fill);border-color:var(--cp-line);color:var(--cp-muted)}
.jar-native.info-popup[data-source=datacat] .info-facts{margin:12px 0 0;gap:8px 22px;padding-top:12px;border-top:1px solid var(--cp-line)}
.jar-native.info-popup[data-source=datacat] .info-facts dt{color:var(--cp-muted);opacity:1}
.jar-native.info-popup[data-source=datacat] .info-section{background:var(--lumiverse-bg-elevated,var(--cp-panel))}
.jar-native.info-popup[data-source=datacat] .info-section>.page-content:not(:has(>.cp-original-card)){max-width:76ch;margin-inline:auto;line-height:1.75;font-size:calc(15px * var(--lumiverse-font-scale,1))}
.jar-native.info-popup[data-source=datacat] .info-section:has(>.page-content>.cp-original-card){padding:0;border:0;background:transparent}
.jar-native.info-popup[data-source=datacat] .page-content img{margin:1em auto;border-radius:8px}
@container cardreader (width > 600px){
 .jar-native.info-popup[data-source=datacat] .info-page:not([data-without-cover]){grid-template-columns:minmax(0,28%) minmax(0,1fr)}
}
@container cardreader (max-width:600px){
 .jar-native.info-popup[data-source=datacat] .info-page{padding:10px;gap:12px}
 .jar-native.info-popup[data-source=datacat] .info-cover{width:fit-content;max-width:100%;justify-self:center}
 .jar-native.info-popup[data-source=datacat] .info-cover .info-avatar{width:auto;max-width:100%;max-height:min(36dvh,240px)}
 .jar-native.info-popup[data-source=datacat] .info-heading h2{font-size:22px}
 .jar-native.info-popup[data-source=datacat] .info-section{padding:12px 0;border:0;background:transparent}
}
`;

// extension/src/saucepan-preview-style.ts
var saucepanPreviewCss = `
.jar-native.info-popup[data-source=saucepan] .info-page{
  gap:14px 24px;padding:20px;border-color:var(--cp-line);
  background:var(--lumiverse-bg-opaque,var(--cp-panel));color:var(--cp-text);
}
.jar-native.info-popup[data-source=saucepan] .info-heading h2{
  font-size:clamp(22px,3cqi,30px);line-height:1.2;letter-spacing:-.015em;color:var(--cp-text)
}
.jar-native.info-popup[data-source=saucepan] .info-tagline{margin:0 0 12px;font-size:14px;line-height:1.65;color:var(--cp-muted);opacity:1}
.jar-native.info-popup[data-source=saucepan] .info-tags{margin:10px 0;gap:6px}
.jar-native.info-popup[data-source=saucepan] .info-tags span{padding:3px 8px;line-height:1.4;background:var(--cp-fill);border-color:var(--cp-line);color:var(--cp-muted)}
.jar-native.info-popup[data-source=saucepan] .info-facts{gap:8px 22px;margin:12px 0 0;padding-top:12px;border-top:1px solid var(--cp-line)}
.jar-native.info-popup[data-source=saucepan] .info-facts dt{color:var(--cp-muted);opacity:1}
.jar-native.info-popup[data-source=saucepan] .info-cover{border-color:var(--cp-line);background:var(--lumiverse-card-image-bg,var(--cp-fill))}
.jar-native.info-popup[data-source=saucepan] .info-cover .info-avatar{max-height:min(38dvh,320px);object-fit:contain}
.jar-native.info-popup[data-source=saucepan] .info-section{padding:18px 20px;border-color:var(--cp-line);background:var(--lumiverse-bg-elevated,var(--cp-panel))}
.jar-native.info-popup[data-source=saucepan] .info-section>.page-content{max-width:76ch;margin-inline:auto;font-size:calc(15px * var(--lumiverse-font-scale,1));line-height:1.75}
@container cardreader (width > 600px){
  .jar-native.info-popup[data-source=saucepan] .info-page:not([data-without-cover]){grid-template-columns:minmax(0,28%) minmax(0,1fr)}
}
@container cardreader (max-width:600px){
  .jar-native.info-popup[data-source=saucepan] .info-page{padding:10px;gap:12px}
  .jar-native.info-popup[data-source=saucepan] .info-cover{max-width:100%;width:fit-content;justify-self:center}
  .jar-native.info-popup[data-source=saucepan] .info-cover .info-avatar{width:auto;max-width:100%;max-height:min(36dvh,240px)}
  .jar-native.info-popup[data-source=saucepan] .info-heading h2{font-size:22px}
  .jar-native.info-popup[data-source=saucepan] .info-section{padding:12px 0;border:0;background:transparent}
}
`;

// extension/src/photo-gallery-style.ts
var photoGalleryCss = `
dialog.jar-native.cp-photo-gallery{
  box-sizing:border-box;position:fixed;inset:0;margin:auto;
  width:min(1120px,calc((100vw - 48px) / var(--lumiverse-ui-scale,1)));
  height:min(980px,calc((100dvh - 48px) / var(--lumiverse-ui-scale,1)));
  max-width:none;max-height:none;padding:0;overflow:hidden;
  border:1px solid var(--lumiverse-border,#9370db30);border-radius:var(--lumiverse-radius-xl,16px);
  background:var(--lumiverse-gradient-modal,var(--lumiverse-bg-opaque,#1c1826));
  color:var(--lumiverse-text,#eee9f3);font-family:var(--lumiverse-font-family,system-ui,sans-serif);
  font-size:calc(14px * var(--lumiverse-font-scale,1));line-height:1.4;
  box-shadow:var(--lumiverse-shadow-xl,0 20px 60px #0008)
}
dialog.cp-photo-gallery:not([open]){display:none}dialog.cp-photo-gallery[open]{display:flex;flex-direction:column;gap:0}
.cp-photo-gallery::backdrop{background:var(--lumiverse-modal-backdrop,#0009);backdrop-filter:blur(var(--lcs-glass-soft-blur,6px))}
dialog.cp-photo-gallery .gallery-popup-header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;padding:12px 16px;border-bottom:1px solid var(--lumiverse-border,#9370db30)}
dialog.cp-photo-gallery h2{display:flex;align-items:center;gap:10px;font:inherit;font-weight:600;min-width:0;margin:0}
dialog.cp-photo-gallery svg{width:18px;height:18px;flex:none}
dialog.cp-photo-gallery h2 svg{color:var(--lumiverse-primary-text,#ba87ff);box-sizing:content-box;padding:8px;border-radius:var(--lumiverse-radius-md,10px);background:var(--lumiverse-primary-soft,#9370db26)}
dialog.cp-photo-gallery button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding:8px 14px;font:inherit;font-weight:500;border:1px solid var(--lumiverse-border,#9370db30);border-radius:var(--lumiverse-radius-md,10px);background:var(--lumiverse-surface-raised,var(--lumiverse-bg-elevated,#231e30));color:var(--lumiverse-text,#eee9f3);cursor:pointer;transition:background var(--lumiverse-transition-fast,150ms ease),border-color var(--lumiverse-transition-fast,150ms ease)}
dialog.cp-photo-gallery button:hover:not(:disabled){background:var(--lumiverse-primary-soft,#9370db26);border-color:var(--lumiverse-border-hover,#9370db66)}
dialog.cp-photo-gallery button:disabled{opacity:.4;cursor:default}
dialog.cp-photo-gallery :focus-visible{outline:2px solid var(--lumiverse-primary,#9370db);outline-offset:2px}
dialog.cp-photo-gallery .gallery-popup-header button{padding:10px;background:transparent;border-color:transparent;color:var(--lumiverse-text-muted,#b7acbf)}
dialog.cp-photo-gallery .info-image-viewport{width:auto;margin:16px 16px 0;border-radius:var(--lumiverse-radius-lg,12px);background:var(--lumiverse-card-image-bg,var(--lumiverse-fill-subtle,#0002));flex:1 1 0;min-height:0;overscroll-behavior:contain}
dialog.cp-photo-gallery .gallery-popup-caption{margin:0;padding:10px 16px;max-height:4.8em;box-sizing:border-box;overflow:auto;overflow-wrap:anywhere;text-align:center;font-size:.93em;color:var(--lumiverse-text-muted,#b7acbf);flex:none}
dialog.cp-photo-gallery .gallery-popup-footer{display:flex;align-items:center;justify-content:center;gap:20px;flex:none;padding:12px 16px;border-top:1px solid var(--lumiverse-border,#9370db30)}
dialog.cp-photo-gallery .gallery-popup-footer>span{min-width:100px;padding:6px 10px;border-radius:var(--lumiverse-radius,8px);text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:.86em;background:var(--lumiverse-primary-soft,#9370db26);color:var(--lumiverse-primary-text,#ba87ff)}
dialog.cp-photo-gallery .info-photo-hint{text-align:center;font-size:.86em;color:var(--lumiverse-text-muted,#b7acbf);padding:0 16px 12px;margin:0;flex:none}
dialog.cp-photo-gallery .gallery-popup-message{margin:0;padding:8px 16px;text-align:center;color:var(--lumiverse-text-muted,#b7acbf);flex:none}
dialog.cp-photo-gallery>button{align-self:center;margin:0 16px 8px}
dialog.cp-photo-gallery [hidden]{display:none!important}
@media(max-width:600px){
  dialog.jar-native.cp-photo-gallery{width:calc((100vw - 16px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)) / var(--lumiverse-ui-scale,1));height:calc((100dvh - 16px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px)) / var(--lumiverse-ui-scale,1));border-radius:var(--lumiverse-radius-lg,12px)}
  dialog.cp-photo-gallery .gallery-popup-header{padding:8px 12px}
  dialog.cp-photo-gallery .info-image-viewport{margin:12px 12px 0}
  dialog.cp-photo-gallery .gallery-popup-footer{gap:8px;padding:10px 12px}
  dialog.cp-photo-gallery .gallery-popup-footer button{padding:8px 10px;font-size:.93em;gap:4px}
  dialog.cp-photo-gallery .gallery-popup-footer>span{min-width:0;padding:6px 8px}
}
@media(prefers-reduced-motion:reduce){dialog.cp-photo-gallery button{transition:none}}
`;

// extension/src/page-info-style.ts
var pageInfoCss = `${tickerCss}
${sourceLayoutCss}
${photoGalleryCss}
.jar-native.info-popup{--site-color:#c4a2ef;--info-accent:color-mix(in srgb,var(--site-color) 38%,var(--cp-text));--info-tint:#a982dc15;display:flex;flex-direction:column;box-sizing:border-box;height:min(920px,calc(100dvh - 112px));padding:0;overflow:hidden}
.jar-native.info-popup[data-source=janitor]{--site-color:#f38fb6;--info-tint:#ba376228}
.jar-native.info-popup[data-source=chub]{--site-color:#8dc8f5;--info-tint:#4c9ada16}
.jar-native.info-popup[data-source=saucepan]{--site-color:#efbe85;--info-tint:#ce99551a}
.jar-native.info-popup[data-source=datacat]{--site-color:#a0d4c6;--info-tint:#58a99018}
.jar-native .info-preview-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;padding:8px 0;border-bottom:1px solid var(--cp-line);margin-bottom:10px}
.jar-native .info-preview-bar h3{margin:0;min-width:0;flex:0 1 auto;font-size:16px;line-height:1.3}
.jar-native .info-preview-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0;max-width:66%;margin-left:auto}
.jar-native .info-preview-actions .info-credit{max-width:100%;flex:0 1 auto}
.jar-native .info-favorite-slot{display:flex;flex:none}.jar-native .info-favorite-slot[hidden]{display:none}
.jar-native button.info-favorite{display:inline-flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;min-width:44px;padding:10px;border:1px solid color-mix(in srgb,var(--info-accent) 55%,transparent);border-radius:9px;background:var(--info-tint);color:var(--info-accent);cursor:pointer}
.jar-native button.info-favorite svg{display:block;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}
.jar-native button.info-favorite[data-liked=true] svg{fill:currentColor}
.jar-native button.info-favorite[data-liked=unknown]{color:var(--cp-muted)}
.jar-native button.info-favorite:disabled{opacity:.55;cursor:wait}
.jar-native button.info-favorite:focus-visible{outline:2px solid var(--info-accent);outline-offset:2px}
.jar-native .info-favorite-status{flex:none;margin:0 0 8px;font-size:13px;line-height:1.4;color:var(--cp-muted)}
.jar-native .info-favorite-status.error{color:var(--cp-error)}.jar-native .info-favorite-status[hidden]{display:none}
.jar-native .info-credit{min-width:0;max-width:66%;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:5px 12px;overflow-wrap:anywhere;text-align:right;line-height:1.25;font-size:14px;font-weight:650;border:1px solid color-mix(in srgb,var(--info-accent) 55%,transparent);background:var(--info-tint);color:var(--info-accent);border-radius:9px}
.jar-native a.info-credit{text-decoration:underline;text-underline-offset:3px}.jar-native a.info-credit:focus-visible{outline:2px solid var(--info-accent);outline-offset:2px}.jar-native .info-credit[hidden]{display:none}
.jar-native.info-shell{padding:0 clamp(10px,2vw,20px) 12px}.jar-native.info-shell .info-preview-bar{margin-inline:calc(-1 * clamp(10px,2vw,20px));padding-inline:clamp(10px,2vw,20px)}
@media(pointer:coarse){.jar-native a.info-credit{min-height:44px}}
.jar-native.info-popup .info-scroll{max-height:none;padding:0 6px 12px 0;scrollbar-gutter:stable;scroll-behavior:auto}
.jar-native.info-shell{height:max(1000px,calc(1000px / var(--lumiverse-ui-scale,1)));max-height:inherit}
.jar-native .info-card-surface{display:contents}.jar-native .info-card-surface[hidden],.jar-native .info-lorebook-view[hidden]{display:none!important}
.jar-native .info-stage{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0}
.jar-native .info-stage:has(>.info-loading:not([hidden])){min-height:min(200px,30dvh)}
.jar-native .info-loading{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--cp-muted);font-size:14px}
.jar-native .info-loading>span:first-child{display:flex;color:var(--lumiverse-accent,var(--info-accent))}
.jar-native .info-loading[hidden],.jar-native .info-loading button[hidden]{display:none}
.jar-native .info-image-viewer{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;gap:10px;min-height:0;padding:10px;background:var(--lumiverse-bg-opaque,#18141f);overflow:auto}
.jar-native .info-image-viewer[hidden],.jar-native .info-image-viewer>[hidden]{display:none}
.jar-native .info-image-viewer>button{flex:none;min-height:44px;align-self:flex-start}
.jar-native .info-photo-toolbar{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;width:100%;flex-wrap:wrap}
.jar-native .info-photo-toolbar button{min-height:44px;min-width:44px}
.jar-native .info-photo-tools{display:flex;align-items:center;gap:6px}
.jar-native .info-photo-tools[hidden],.jar-native .info-photo-hint[hidden],.jar-native .info-image-viewport>img[hidden]{display:none}
.jar-native .info-photo-percent{min-width:4ch;font-size:12px;color:var(--cp-muted)}
.jar-native .info-photo-hint{flex:none;margin:0;color:var(--cp-muted);font-size:12px}
.jar-native .info-image-viewport{position:relative;flex:1 1 0;min-height:0;width:100%;overflow:hidden;user-select:none}
.jar-native .info-image-viewport>img{position:absolute;display:block;left:50%;top:50%;max-height:none;max-width:none;object-fit:contain;margin:0;transform-origin:center}
@media(min-width:701px) and (any-hover:hover) and (any-pointer:fine){
 .jar-native.info-popup .page-content img{max-height:min(60dvh,600px)!important}
 .jar-native.info-popup .info-cover .info-avatar{max-height:min(55dvh,550px)}
}
.jar-native.info-popup .info-stage,.jar-native.info-popup .info-scroll{flex:1 1 0;min-height:0}
.jar-native.info-popup .info-scroll{height:auto;overflow:auto}
.jar-native.info-shell>.info-preview-bar,.jar-native.info-shell>.info-footer,.jar-native.info-shell>.info-card-surface>.info-preview-bar,.jar-native.info-shell>.info-card-surface>.info-footer{flex:none}
.jar-native .info-page{display:grid;grid-template-columns:minmax(0,34%) minmax(0,1fr);grid-template-areas:"art title" "art meta" "details details";grid-template-rows:auto 1fr auto;align-items:start;gap:10px 24px;min-width:0;padding:clamp(12px,2.2cqi,22px);border:1px solid color-mix(in srgb,var(--info-accent) 35%,var(--cp-line));border-radius:14px;background:linear-gradient(150deg,var(--info-tint),transparent 65%),var(--cp-panel)}
.jar-native .info-cover{grid-area:art;min-width:0;width:100%;box-sizing:border-box;border:1px solid var(--cp-line);border-radius:9px;overflow:hidden;background:var(--cp-panel)}
.jar-native .info-cover .info-avatar{float:none;margin:0;display:block;width:100%;height:auto;max-width:100%;max-height:none;object-fit:contain;border-radius:0}
.jar-native .info-portrait-zoom{display:none}
@container cardreader (width > 600px){
 .jar-native .info-page[data-tall-portrait]:not([data-expanded-portrait]):not([data-without-cover]){grid-template-columns:fit-content(34%) minmax(0,1fr)}
 .jar-native .info-page[data-tall-portrait]:not([data-expanded-portrait]) .info-cover{width:fit-content;max-width:100%}
 .jar-native .info-page[data-tall-portrait]:not([data-expanded-portrait]) .info-avatar{width:auto;max-height:min(44dvh,380px)}
 .jar-native .info-page[data-tall-portrait] .info-cover{position:relative}
 .jar-native .info-page[data-tall-portrait] .info-portrait-zoom{display:block;position:absolute;top:4px;right:4px;max-width:calc(100% - 8px);min-height:32px;padding:2px 6px;font-size:12px;color:#fff;background:#15131be8}
}
.jar-native .info-page[data-without-cover]{grid-template-columns:minmax(0,1fr);grid-template-areas:"title" "meta" "details"}
.jar-native .info-page[data-without-cover] .info-cover{display:none}
.jar-native .info-heading{grid-area:title;min-width:0}
.jar-native .info-metadata{grid-area:meta;min-width:0}
.jar-native .info-source-badge{margin:0 0 5px;color:var(--cp-muted);font-size:12px;font-weight:600;letter-spacing:.03em}
.jar-native .info-heading h2{margin:0;font-size:clamp(24px,3.5cqi,36px);line-height:1.13;letter-spacing:-.025em;color:color-mix(in srgb,var(--info-accent) 45%,var(--cp-text));overflow-wrap:anywhere}
.jar-native .info-main{grid-area:details;min-width:0}
.jar-native .info-teaser{margin:12px 0 0;line-height:1.6}
.jar-native .info-tagline{font-size:15px;line-height:1.6;margin:10px 0 14px;opacity:.9;white-space:pre-wrap}
.jar-native .info-facts{display:flex;flex-wrap:wrap;gap:10px 22px;margin:12px 0 18px}
.jar-native .info-facts>div{min-width:0}.jar-native .info-facts dt{font-size:12px;opacity:.65;margin-bottom:3px}
.jar-native .info-facts dd{font-size:14px;font-weight:600;margin:0;font-variant-numeric:tabular-nums}
.jar-native .info-tags{gap:6px;margin:12px 0}
.jar-native .info-tags span{background:var(--info-tint);border:1px solid #ffffff19;border-radius:6px;padding:3px 8px;font-size:12px;overflow-wrap:anywhere;max-width:100%}
.jar-native .info-section-tabs{display:flex;gap:16px;overflow-x:auto;border-bottom:1px solid #ffffff25;margin:0 0 18px;scrollbar-width:thin}
.jar-native .info-section-tabs button{flex:none;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;padding:10px 0;min-height:44px;font-size:13px;color:inherit;opacity:.7}
.jar-native .info-section-tabs button[aria-selected=true]{color:var(--info-accent);border-bottom-color:var(--info-accent);opacity:1}
.jar-native .info-section{min-width:0;padding:clamp(10px,1.8cqi,18px);border:1px solid var(--cp-line);border-radius:10px;background:var(--cp-panel)}
.jar-native .info-section .page-content>:last-child{margin-bottom:0}
.jar-native .info-lorebooks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px}
.jar-native .info-lorebook-card{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:0;padding:16px;text-align:left;white-space:normal;border:1px solid var(--cp-line);border-radius:12px;background:var(--cp-fill);overflow-wrap:anywhere}
.jar-native article.info-lorebook-card{cursor:default}.jar-native .info-lorebook-card strong{font-size:17px;color:var(--info-accent);line-height:1.35}
.jar-native .info-lorebook-description{font-size:14px;line-height:1.55;color:var(--cp-text)}
.jar-native .info-lorebook-visibility{margin-top:auto;color:var(--cp-muted);font-size:12px}
.jar-native .info-lorebook-view{display:flex;flex-direction:column;min-height:0;min-width:0;max-height:inherit}
.jar-native .lorebook-toolbar{display:flex;flex:none;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--cp-line)}
.jar-native .lorebook-toolbar button{min-height:44px;flex:none}.jar-native .lorebook-toolbar button:first-child{flex:0 1 auto;min-width:0;text-align:left}
.jar-native .lorebook-stage{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column}
.jar-native.info-popup .lorebook-reader{min-height:0;overflow:auto;overscroll-behavior:contain;padding:16px 6px 12px 0;scrollbar-gutter:stable}
.jar-native.info-popup .info-lorebook-view,.jar-native.info-popup .lorebook-stage,.jar-native.info-popup .lorebook-reader{flex:1 1 0;min-height:0}
.jar-native .lorebook-heading{margin:0 0 18px}.jar-native .lorebook-heading h2{font-size:clamp(25px,4vw,36px);line-height:1.2;margin:5px 0;overflow-wrap:anywhere}
.jar-native .lorebook-summary{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}.jar-native .lorebook-metadata{font-size:13px}
.jar-native pre.lorebook-raw{max-height:none;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.6 ui-monospace,monospace}
.jar-native .lb-json-key{color:var(--info-accent)}.jar-native .lb-json-string{color:var(--cp-text)}
.jar-native .lb-entry-tools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.jar-native .lb-entry-switch{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--cp-line);border-radius:9px;background:var(--cp-panel)}
.jar-native .lb-entry-switch button{min-height:36px;padding:4px 10px;border:0;border-radius:6px;background:transparent;color:var(--cp-muted)}
.jar-native .lb-entry-switch button[aria-pressed=true]{background:var(--info-tint);color:var(--info-accent)}
.jar-native .lorebook-section [hidden]{display:none!important}
.jar-native .lb-entry{min-width:0;margin-bottom:8px;border:1px solid var(--cp-line);border-radius:9px;background:var(--cp-fill);overflow-wrap:anywhere}
.jar-native .lb-entry[open]{border-color:color-mix(in srgb,var(--info-accent) 52%,var(--cp-line))}
.jar-native .lb-entry summary{display:flex;align-items:center;gap:10px;min-height:48px;padding:9px 12px;list-style:none;cursor:pointer}
.jar-native .lb-entry summary::-webkit-details-marker{display:none}
.jar-native .lb-entry-num{color:var(--cp-muted);font:12px ui-monospace,monospace}.jar-native .lb-entry[open] .lb-entry-num{color:var(--info-accent)}
.jar-native .lb-entry-heading{min-width:0}.jar-native .lb-entry-heading small{display:block;color:var(--cp-muted)}
.jar-native .lb-entry-tail{margin-left:auto;display:flex;gap:7px;align-items:center}
.jar-native .lb-entry-state,.jar-native .lb-entry-key{border:1px solid var(--cp-line);padding:1px 6px;border-radius:5px;font-size:12px}
.jar-native .lb-entry-caret{height:7px;width:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}.jar-native .lb-entry[open] .lb-entry-caret{transform:rotate(45deg)}
.jar-native .lb-entry-body{padding:0 14px 14px}.jar-native .lb-entry-prose{white-space:pre-wrap;line-height:1.6;margin:0}
.jar-native .lb-entry-meta{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px 7px;margin-top:9px;font-size:12px;color:var(--cp-muted)}
.jar-native .lb-entry-key{color:var(--info-accent);background:var(--info-tint);max-width:100%}.jar-native .lb-entry-rule{display:inline-block;color:var(--cp-muted);margin:8px 12px 0 0}
@media(pointer:coarse){.jar-native .lb-entry-switch button{min-height:44px}}
.jar-native .page-content{font-size:15px;line-height:1.65;overflow-wrap:anywhere;isolation:isolate;contain:layout paint;display:flow-root;container-type:inline-size}
.jar-native .page-content *{max-width:100%!important;min-width:0!important;box-sizing:border-box}
@keyframes cp-ring-turn{from{rotate:0turn}to{rotate:1turn}}
.jar-native .page-content .cp-rotating-ring{animation:cp-ring-turn var(--cp-ring-period) linear var(--cp-ring-delay,0s) infinite var(--cp-ring-direction)}
@supports ((background-clip:text) or (-webkit-background-clip:text)){
 @media (forced-colors:none){.jar-native .page-content .cp-gradient-text{-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}}
}
@media (forced-colors:active){.jar-native .page-content .cp-gradient-text{color:CanvasText!important;-webkit-text-fill-color:CanvasText}}
.jar-native .page-content label{display:inline;margin:0}
.jar-native .page-content .cp-section-tabs{display:block!important;container-type:inline-size}
.jar-native .cp-section-tabs>.cp-section-tablist{display:flex;gap:3px;align-items:stretch;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}
.jar-native .cp-section-tablist>button{position:relative;flex:1 0 auto;min-height:44px;width:auto!important;margin:0!important;padding:5px 3px;font-size:10px;line-height:1.2;text-align:center;white-space:nowrap}
.jar-native .cp-section-tablist>button[aria-selected=true]{box-shadow:inset 0 -2px currentColor}
.jar-native .cp-section-tablist>button:focus-visible{outline-offset:-2px}
.jar-native .cp-section-tablist>button>.cp-section-highlight{position:absolute;inset:0;width:100%!important;height:100%!important;margin:0!important;pointer-events:none}
.jar-native .cp-section-tablist>button:not([aria-selected=true])>.cp-section-highlight,.jar-native .cp-section-tabs>[hidden]{display:none!important}
@container (max-width:400px){
 .jar-native .cp-section-tabs>.cp-section-tablist{gap:2px}
 .jar-native .cp-section-tablist>button{padding-inline:2px!important}
}
.jar-native .page-content input[type=range]{appearance:auto;display:block;width:100%;min-height:32px;margin-inline:0;padding:0;border:0;background:transparent;accent-color:var(--info-accent)}
.jar-native .page-content> :first-child{margin-top:0}
.jar-native .page-content h1{font-size:26px;line-height:1.25;margin:24px 0 12px}
.jar-native .page-content h2{font-size:23px;line-height:1.3;margin:22px 0 10px}
.jar-native .page-content h3{font-size:19px;line-height:1.35;margin:20px 0 8px}
.jar-native .page-content p{margin:0 0 16px}
.jar-native .page-content img{display:block;float:none;margin:0;width:auto;max-width:100%!important;max-height:1200px!important;height:auto!important;object-fit:contain;border-radius:0}
.jar-native .page-content blockquote{margin:16px 0;padding:12px 16px;border-left:3px solid var(--info-accent);background:var(--info-tint);border-radius:0 8px 8px 0}
.jar-native .page-content blockquote>:last-child{margin-bottom:0}
.jar-native .page-content hr{border:0;border-top:1px solid #ffffff30;margin:22px 0}
.jar-native .page-content pre{font-family:ui-monospace,monospace;font-size:13px;border:1px solid #ffffff20;border-radius:8px;padding:12px;background:#0002}
.jar-native .page-content code{font-family:ui-monospace,monospace;font-size:.9em;overflow-wrap:anywhere}
.jar-native .page-content .cp-table-scroll{overflow-x:auto;overscroll-behavior-x:contain}
.jar-native .page-content table{display:table;overflow:visible;border-collapse:collapse;overflow-wrap:normal;word-break:normal}
.jar-native .page-content td,.jar-native .page-content th{vertical-align:middle}
.jar-native .page-content table:not([style]):not(:has([style])) :is(th,td){border:1px solid #ffffff25;padding:6px 10px}
.jar-native .page-content input[type=checkbox]:not(.cp-spoiler input){appearance:auto;display:inline-block;width:1em;height:1em;min-height:0;padding:0;vertical-align:middle;margin:0 .4em 0 0;accent-color:var(--info-accent)}
.jar-native .page-content ul,.jar-native .page-content ol{padding-left:24px}
.jar-native .page-content a{color:var(--info-accent);text-decoration:underline;text-underline-offset:3px}
.jar-native .page-content figure{margin:16px 0}.jar-native .page-content figcaption{font-size:13px;text-align:center;opacity:.8}
.jar-native .info-greeting{border:1px solid #ffffff20;background:#ffffff03;border-radius:10px;margin:0 0 12px;padding:0 14px}
.jar-native .greeting-title{font-size:15px;line-height:1.5;margin:0;padding:14px 0 10px;font-weight:600;overflow-wrap:anywhere}
.jar-native .info-greeting>.page-content{padding:4px 0 12px}
.jar-native .greeting-controls{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 12px;min-width:0}
.jar-native .greeting-controls>button{flex:none;width:44px;min-width:44px;height:44px;padding:0;font-size:22px;line-height:1}
.jar-native .greeting-controls>button:disabled{opacity:.35;cursor:default}
.jar-native .greeting-jump{display:flex;align-items:center;justify-content:center;gap:7px;font-size:13px;white-space:nowrap;min-width:0;margin:0}
.jar-native .greeting-jump input{box-sizing:border-box;width:62px;min-width:0;min-height:44px;padding:6px;text-align:center;font-size:16px;font-variant-numeric:tabular-nums;border:1px solid #ffffff30;border-radius:8px;background:#ffffff08;color:inherit}
.jar-native .greeting-jump input::-webkit-inner-spin-button,.jar-native .greeting-jump input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.jar-native .greeting-jump input{appearance:textfield;-moz-appearance:textfield}
.jar-native .greeting-slide{touch-action:pan-x pan-y pinch-zoom;overflow-anchor:none}
.jar-native .greeting-slide:focus-visible,.jar-native .greeting-controls :focus-visible{outline:2px solid var(--info-accent);outline-offset:3px}
.jar-native .greeting-announcement{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.jar-native.info-popup .info-footer{margin:0;padding:12px 0 0;gap:8px;align-items:center;background:var(--bg-primary,#18141f)}
.jar-native .card-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(145px,100%),1fr));gap:12px}
.jar-native .card-gallery[hidden],.jar-native .gallery-detail[hidden]{display:none}
.jar-native .card-gallery button{display:flex;flex-direction:column;gap:6px;min-width:0;padding:6px;overflow-wrap:anywhere}
.jar-native .card-gallery img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:5px}
.jar-native .gallery-detail img{display:block;float:none;margin:10px auto;max-width:100%;max-height:72vh;object-fit:contain}
.jar-native .gallery-position{margin-inline-start:12px;font-size:13px;font-variant-numeric:tabular-nums}
.jar-native .info-footer .primary{min-width:112px;background:#8056bc}
.jar-native .info-source-link{font-size:13px;color:var(--info-accent);text-decoration:none;margin-left:auto;padding:10px 6px;min-height:44px;display:flex;align-items:center}
.jar-native .info-footer>.info-source-link{margin:0 auto 0 0;padding:8px 10px;border:1px solid var(--cp-line);border-radius:8px;white-space:nowrap}
.jar-native .info-footer>[hidden]{display:none}
@container cardreader (max-width:600px){
 .jar-native .info-page{grid-template-columns:minmax(0,1fr);grid-template-areas:"title" "art" "meta" "details";grid-template-rows:auto;gap:10px;padding:5px}
 .jar-native .info-section:has(>.page-content){padding:0;border:0}
 .jar-native .info-facts,.jar-native .info-tags{margin:8px 0;gap:6px 10px}
}
@media(max-width:600px){
 .jar-native.info-shell{padding:0 3px max(3px,env(safe-area-inset-bottom,0px))}
 .jar-native.info-shell .info-preview-bar{margin:0 0 4px;padding:4px 8px}
 .jar-native.info-shell .info-footer{padding:4px 3px 0}
 .jar-native.info-popup .info-scroll{padding-right:0;scrollbar-gutter:auto}
 .jar-native .info-section-tabs{gap:14px}
 .jar-native .info-footer button{font-size:13px;padding:8px 12px}.jar-native .info-footer .primary{min-width:90px}
 .jar-native .info-source-link{font-size:12px;margin-left:0;flex:1;justify-content:center}
}
${saucepanPreviewCss}
${datacatPreviewCss}
`;

// extension/shared/model.ts
function entries2(book) {
  const value = book.worldInfo?.entries;
  if (!value || typeof value !== "object")
    throw new Error(`${book.name}: lorebook entries are missing.`);
  const rows = Array.isArray(value) ? value : Object.values(value);
  if (rows.length > 1e4 || rows.some((row) => !row || typeof row !== "object" || typeof row.content !== "string"))
    throw new Error(`${book.name}: malformed or oversized lorebook.`);
  return rows;
}

// extension/shared/recovered-lore.ts
var identity2 = (value) => value.normalize("NFKC").trim().replace(/[:：]\s*$/, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
function recoveredSections(text, hints) {
  if (!text.trim())
    return [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const headers = [];
  let offset = 0;
  let fence = "";
  let comment = false;
  const tags = [];
  const outsideComments = (line) => {
    let visible = "", cursor = 0;
    while (cursor < line.length) {
      if (comment) {
        const end = line.indexOf("-->", cursor);
        if (end < 0)
          break;
        comment = false;
        cursor = end + 3;
      } else {
        const start = line.indexOf("<!--", cursor);
        if (start < 0) {
          visible += line.slice(cursor);
          break;
        }
        visible += line.slice(cursor, start);
        comment = true;
        cursor = start + 4;
      }
    }
    return visible;
  };
  for (let index = 0;index < lines.length; index++) {
    const original = lines[index];
    const line = fence ? original : outsideComments(original);
    const marker = line.match(/^[ \t]*(`{3,}|~{3,})(.*)\r?\n?$/);
    if (marker) {
      if (!fence)
        fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
    } else if (!fence) {
      const heading = line.match(/^[ \t]*\[?Name[ \t]*\(([^()\r\n]{1,160})\)[ \t]*\r?\n?$/i);
      if (!tags.length && heading) {
        let next = index + 1;
        while (next < lines.length && !lines[next].trim())
          next++;
        if (/^[ \t]*(?:Age|Sex|Gender|Species|Appearance)\s*\(/i.test(lines[next] || "")) {
          headers.push({ start: offset, heading: heading[1].trim() });
        }
      }
      for (const match of line.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        const tag = match[2].toLowerCase();
        if (match[1]) {
          if (tags.at(-1) === tag)
            tags.pop();
        } else if (!/\/\s*>$/.test(match[0]) && !["br", "hr", "img", "input", "meta", "link"].includes(tag))
          tags.push(tag);
      }
    }
    offset += original.length;
  }
  if (!headers.length)
    return [{ content: text }];
  const byTitle = new Map;
  for (const hint of hints) {
    const key = identity2(hint.title);
    if (key)
      byTitle.set(key, [...byTitle.get(key) || [], hint]);
  }
  const counts = new Map;
  for (const header of headers)
    counts.set(identity2(header.heading), (counts.get(identity2(header.heading)) || 0) + 1);
  const sections = [];
  if (text.slice(0, headers[0].start).trim())
    sections.push({ content: text.slice(0, headers[0].start) });
  else
    headers[0].start = 0;
  headers.forEach((header, index) => {
    const key = identity2(header.heading);
    const candidates = byTitle.get(key) || [];
    const matchedBook = candidates.length === 1 && counts.get(key) === 1 ? candidates[0] : undefined;
    sections.push({ content: text.slice(header.start, headers[index + 1]?.start ?? text.length), heading: header.heading, matchedBook });
  });
  return sections;
}

// extension/shared/lore-boundaries.ts
var htmlTags = new Set("html head body title base link meta style script noscript template slot div span p a br hr img picture source video audio track canvas svg math iframe object embed param section article aside header footer main nav address h1 h2 h3 h4 h5 h6 hgroup blockquote pre code kbd samp var b strong i em u s small sub sup mark q cite time data abbr dfn ruby rt rp bdi bdo wbr ul ol li dl dt dd menu table caption colgroup col thead tbody tfoot tr td th form label input button select option optgroup textarea fieldset legend datalist output progress meter details summary dialog figure figcaption ins del search".split(" "));
var isLoreWrapperTag = (name) => !htmlTags.has(name.toLowerCase()) && !/^(?:examples?|instructions?|system|developer|assistant|user|context|appearance|personality|behaviou?r|background|history|relationships?|abilities|skills|powers|speech|dialogue|goals?|notes?|traits|description)$/i.test(name);
var attributes = /^(?:age|sex|gender|species|race|appearance|personality|occupation|role|height|hair|eyes|body|background|behavior|behaviour)\s*[:=(]/i;
var subsection = /^(?:appearance|personality|behavior|behaviour|background|history|relationships?|abilities|skills|powers|speech|dialogue|goals?|likes|dislikes|outfit|clothing|notes?|traits|description|physical description)(?:\s*[:：])?$/i;
var generic = /^(?:on the road|overview|rules?|setting|world|scenario|description|example(?: dialogue)?|other|misc(?:ellaneous)?)$/i;
var proper = String.raw`[\p{Lu}][\p{L}'’\-]+(?:[ \t]+[\p{Lu}][\p{L}'’\-]+){0,3}`;
var normalized = (value) => value.trim().toLocaleLowerCase("en-US");
var unmark = (text) => text.trim().replace(/^(?:[-*+]\s+)/, "").replace(/\*\*|__/g, "").trim();
function sourceLines(text) {
  const result = [];
  let start = 0, fence = "", comment = false;
  const tags = [];
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) || []) {
    let visible = "", cursor = 0;
    if (fence)
      visible = line;
    else
      while (cursor < line.length) {
        if (comment) {
          const end = line.indexOf("-->", cursor);
          if (end < 0) {
            visible += " ".repeat(line.length - cursor);
            break;
          }
          visible += " ".repeat(end + 3 - cursor);
          cursor = end + 3;
          comment = false;
        } else {
          const next = line.indexOf("<!--", cursor);
          if (next < 0) {
            visible += line.slice(cursor);
            break;
          }
          visible += line.slice(cursor, next);
          cursor = next;
          comment = true;
        }
      }
    const marker = visible.trim().match(/^(`{3,}|~{3,})(.*)$/), inside = !!fence;
    if (marker) {
      if (!fence)
        fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
    }
    const allowed = !inside && !marker && !tags.length;
    const hasTags = /<\/?[a-z][^>]*>/i.test(visible);
    const wrapper = !inside && !marker ? visible.trim().match(/^<(\/?)([a-z][\w-]{0,79})>$/i) : null;
    const topWrapper = wrapper && isLoreWrapperTag(wrapper[2]) && (!wrapper[1] && !tags.length || !!wrapper[1] && tags.length === 1 && tags[0] === wrapper[2].toLowerCase());
    result.push({
      text: line,
      start,
      visible: allowed && !hasTags ? visible : line.replace(/[^\r\n]/g, " "),
      allowed: allowed && !hasTags,
      ...topWrapper ? { wrapper: { name: wrapper[2], closing: !!wrapper[1] } } : {}
    });
    if (!inside && !marker)
      for (const tag of visible.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        const name = tag[2].toLowerCase();
        if (tag[1]) {
          if (tags.at(-1) === name)
            tags.pop();
        } else if (!/\/\s*>$/.test(tag[0]) && !/^(?:br|hr|img|input|meta|link)$/.test(name))
          tags.push(name);
      }
    start += line.length;
  }
  return result;
}
function identityField(text) {
  const value = unmark(text).replace(/^\[\s*/, "");
  const match = value.match(/^(?:full\s+name|character(?:\s+name)?|name|npc)\s*(?:\(([^()\r\n]{1,160})\)|[:=]\s*([^;|\r\n]{1,160}?)(?=\s*\]|$|[;|]))(.*)$/i);
  if (!match)
    return;
  const name = (match[1] || match[2]).trim().replace(/^["“']|["”']$/g, "").trim();
  if (!name || /[.!?]$/.test(name))
    return;
  return { name, rest: match[3].replace(/^[\s;|\]]+/, "") };
}
function bracketName(header) {
  const character = header.match(/^(?:description\s+characters?\s+|(?:inmates?\s+)?characters?\s*:\s*)(.+)$/i) || header.match(/^character\s+(.+?)\s+description\s*:/i) || header.match(/^details regarding the character\s+(.+)$/i);
  if (character)
    return character[1].split(/\s*[:=,(]|\.\s/)[0].trim().slice(0, 160);
  const label = header.split(/[:：\r\n]/)[0].trim().replace(/\]\s*$/, "").trim();
  return label.length <= 100 && !/[.!?;]/.test(label) ? label : "";
}
function bracketSections(lines, length) {
  const starts = [];
  for (const line of lines) {
    if (!line.allowed)
      continue;
    const value = line.visible.trim(), match = value.match(/^\[([\p{L}\p{N}][^\r\n]*)/u);
    if (!match || /^\[[ xX]\](?:\s|$)/.test(value) || /^\[[^\]\r\n]+\]\s*[:(\[]/.test(value))
      continue;
    const close = value.indexOf("]");
    if (close >= 0) {
      if (value.slice(close + 1).trim() || identityField(value))
        continue;
      if (close <= 160 && !/[:：]\s*\S|[.!?]\s/.test(value.slice(1, close)))
        continue;
    }
    starts.push({ start: line.start, body: line.start + line.text.length, name: bracketName(match[1]) });
    if (starts.length > 256)
      throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
  }
  const visible = lines.map((line) => line.visible).join("");
  if (starts.filter((entry, i) => visible.slice(entry.start, starts[i + 1]?.start ?? length).includes("]")).length < 2)
    return [];
  const result = [];
  let prefix;
  starts.forEach((entry, i) => {
    const end = starts[i + 1]?.start ?? length, chunk = visible.slice(entry.start, end);
    if (starts[i + 1] && entry.name && !visible.slice(entry.body, end).trim() && !chunk.includes("]")) {
      prefix ??= entry.start;
      return;
    }
    const close = chunk.lastIndexOf("]");
    result.push({ start: prefix ?? entry.start, end: close < 0 ? end : entry.start + close + 1, name: entry.name });
    prefix = undefined;
  });
  return result;
}
function lorePassages(text, version = 4) {
  const lines = sourceLines(text), boundaries = [];
  const add = (boundary) => {
    if (boundaries.some((b) => b.start === boundary.start))
      return;
    if (boundaries.length >= 256)
      throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
    boundaries.push(boundary);
  };
  const bracketed = version >= 3 ? bracketSections(lines, text.length) : [];
  const inBracket = (offset) => bracketed.some((section) => offset >= section.start && offset < section.end);
  if (version >= 5) {
    let opening;
    const wrappers = [];
    for (const line of lines) {
      if (!line.wrapper)
        continue;
      if (!line.wrapper.closing)
        opening = line;
      else if (opening?.wrapper?.name.toLowerCase() === line.wrapper.name.toLowerCase()) {
        wrappers.push({ start: opening.start, end: line.start + line.text.length, name: opening.wrapper.name.replace(/[_-]+/g, " ") });
        opening = undefined;
      }
    }
    const complete = wrappers.length > 0 && wrappers.every((wrapper, index) => !text.slice(wrappers[index - 1]?.end ?? 0, wrapper.start).trim()) && !text.slice(wrappers.at(-1).end).trim();
    if (complete)
      for (const wrapper of wrappers)
        add({ start: wrapper.start, name: wrapper.name, reason: "Matched outer lore wrapper; nested sections kept together.", level: 0, kind: "wrapper" });
  }
  for (let i = 0;i < lines.length; i++) {
    const line = lines[i], section = bracketed.find((section) => section.start === line.start);
    if (section)
      add({ start: section.start, name: section.name, reason: "Bracketed source section; entry boundaries inferred for review.", level: 0, kind: "bracket" });
    if (version >= 4 && line.allowed) {
      const description = line.visible.match(/^\s*(?:Details regarding the character|Description Character)\s+([^:\r\n]{2,160}):/i);
      if (description && /\b(?:Age|Gender|Gene|Registered Alpha)\s*:/i.test(line.visible.slice(0, 700)))
        add({ start: line.start, name: description[1].split(",")[0].trim(), reason: "Explicit new character description with identifying attributes.", level: 0, kind: "identity" });
    }
    if (!line.allowed || inBracket(line.start))
      continue;
    const fieldText = (value) => version >= 5 ? value.replace(/^(?:[ \t]*>[ \t]*)+/, "") : value;
    const trim = unmark(line.visible);
    let next = i + 1;
    while (next < lines.length && !fieldText(lines[next].visible).trim())
      next++;
    const field = identityField(fieldText(line.visible));
    if (field && (attributes.test(field.rest) || next < lines.length && lines[next].allowed && attributes.test(unmark(fieldText(lines[next].visible))))) {
      const previous = boundaries.at(-1);
      if (previous?.kind === "heading" && normalized(previous.name) === normalized(field.name) && !text.slice(previous.start, line.start).split(`
`).slice(1).join("").trim()) {
        previous.kind = "identity";
        previous.reason = "Heading confirmed by an explicit name field.";
      } else
        add({ start: line.start, name: field.name, reason: "Explicit name field followed by character attributes.", level: 0, kind: "identity" });
      continue;
    }
    const markdown = line.visible.trim().match(/^(#{1,6})\s+(.+?)\s*#*$/);
    const bold = line.visible.trim().match(/^\*\*([^*\r\n]{1,160})\*\*\s*$/);
    const bracket = trim.match(/^\[([^\[\]\r\n]{1,160})\]\s*$/);
    const uppercase = /^[\p{Lu}\p{N}][\p{Lu}\p{N} '\-’]{1,63}$/u.test(trim) && trim.split(/\s+/).length <= 6;
    const heading = markdown?.[2] || bold?.[1] || bracket?.[1] || (uppercase ? trim : "");
    if (!heading || heading.length > 160 || next >= lines.length || !markdown && !bold && !bracket && i > 0 && lines[i - 1].visible.trim())
      continue;
    const previous = boundaries.at(-1), level = markdown?.[1].length || 0;
    if (subsection.test(heading))
      continue;
    if (previous?.kind === "heading" && previous.level && level > previous.level)
      continue;
    const subject = unmark(lines[next].visible).match(new RegExp(String.raw`^(${proper})(?=,|\s+(?:is|was|keeps|lives|works|has)\b)`, "u"))?.[1];
    const namedSubject = subject && !/^(?:The|A|An|You|Your|Travelers|People|Someone)(?:\s|$)/.test(subject) ? subject : "";
    const name = namedSubject || (generic.test(heading) || /^(?:the|a|an|on|in|at|for)\s/i.test(heading) ? "" : heading === heading.toUpperCase() ? heading.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()) : heading);
    add({ start: line.start, name, reason: "Explicit entry heading.", level, kind: "heading" });
  }
  const mask = lines.map((line) => line.visible).join("");
  const pattern = new RegExp(String.raw`(^|[.!?][\t \r\n]+)(${proper})[ \t]*\([^()\r\n]{1,160}\)[ \t]*[.:][\t \r\n]*(?:[Aa]ge[ \t]*:[ \t]*)?\d{1,3}\b(?=[,.;\s])`, "gu");
  const profiles = [];
  for (const match of mask.matchAll(pattern)) {
    if (inBracket(match.index + match[1].length))
      continue;
    if (match[2].length > 160)
      continue;
    if (profiles.length >= 256)
      throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
    profiles.push({ start: match.index + match[1].length, name: match[2], reason: "Repeated character introduction: name, role and age.", level: 0, kind: "profile" });
  }
  if (new Set(profiles.map((profile) => normalized(profile.name))).size >= 2)
    for (const profile of profiles)
      add(profile);
  boundaries.sort((a, b) => a.start - b.start);
  if (!boundaries.length)
    return [{ content: text, name: "", reason: "No reliable entry boundary; kept intact for review." }];
  const result = [];
  if (text.slice(0, boundaries[0].start).trim())
    result.push({ content: text.slice(0, boundaries[0].start), name: "", reason: "Opening text without a clear owner." });
  else
    boundaries[0].start = 0;
  boundaries.forEach((boundary, index) => result.push({ content: text.slice(boundary.start, boundaries[index + 1]?.start ?? text.length), name: boundary.name, reason: boundary.reason }));
  return result;
}

// extension/shared/lore-labels.ts
var unique = (values) => {
  const seen = new Set;
  return values.map((v) => v.trim()).filter((v) => {
    const key = v.toLocaleLowerCase("en-US");
    if (!v || v.length > 160 || seen.has(key))
      return false;
    seen.add(key);
    return true;
  });
};
var clean = (value) => value.replace(/^[\s\["“']+|[\s\]"”':：.]+$/g, "").trim();
var subject = (value) => value.match(/^([\p{Lu}][\p{L}'’\-]*(?:[ \t]+(?:["“][^"”\r\n]{1,40}["”][ \t]+)?[\p{Lu}][\p{L}'’\-]*){0,4})(?=\s*(?:[,(:.]|$))/u)?.[1] || "";
var generic2 = /^(?:character details|details|description|overview|notes?|on the road|rules?|setting|world|scenario|example(?: dialogue)?|other|misc(?:ellaneous)?|unsorted lore|recovered section \d+)$/i;
function loreLabels(content, heading, modern = false) {
  const text = content.trim().replace(/^\[/, "").replace(/\\n/g, `
`).replace(/\\"/g, '"');
  const header = text.split(`
`)[0], short = header.slice(0, 600), introduction = text.slice(0, 800).replace(/\n+/g, " ");
  if ((!heading || generic2.test(heading)) && /^(?:`{3,}|~{3,}|<!--|<\/?[a-z][^>]*>)/i.test(header))
    return { name: "", keys: [] };
  const character = (modern ? introduction.match(/^description\s+characters?\s*:\s*(.+)$/i) : null) || introduction.match(/^(?:description\s+characters?\s+|(?:inmates?\s+)?characters?\s*:\s*)(.+)$/i) || introduction.match(/^details regarding the character\s+(.+)$/i);
  const reversed = introduction.match(/^character\s+(.+?)\s+description\s*:\s*(.*)$/i);
  let name = heading, keys = [];
  if (character || reversed || /^Character Details\s*:/i.test(header)) {
    const intro = character?.[1] || reversed?.[1] || text.slice(header.length).trim();
    const rawLabel = clean(intro.split(/\s*[:=(]|\.\s/)[0].split(/,\s*(?:Male|Female|Age|Alpha|Beta|Gamma|Lycan|Werewolf)\b/i)[0]);
    const label = /^details regarding/i.test(short) ? rawLabel.split(",")[0].trim() : rawLabel;
    const after = (reversed?.[2] || intro.slice(intro.indexOf(":") + 1).replace(/^(?:\s*(?:Details|Full Name|Name)\s*[:=]?\s*)+/i, "")).trim();
    const expanded = subject(after), base = label.split(/\s/)[0];
    name = label;
    if (expanded && expanded.length >= label.length && (expanded.toLocaleLowerCase("en-US").startsWith(base.toLocaleLowerCase("en-US")) || [...expanded.matchAll(/["“]([^"”]+)["”]/g)].some((match) => match[1].toLowerCase() === base.toLowerCase())))
      name = expanded;
    if (/^Character Details\s*:/i.test(header))
      name = subject(intro) || heading;
    keys.push(...label.split(/\s+(?:or|and|&)\s+|,\s*/i));
    if (/\s+or\s+/i.test(label))
      name = label.split(/\s+or\s+/i).at(-1);
    const real = intro.match(/\breal\s+name\s*:\s*([^).;\r\n]{1,100})/i)?.[1];
    if (real) {
      const full = clean(real);
      keys.push(full);
      if (expanded)
        keys.push(expanded);
      if (!name.toLowerCase().includes(full.toLowerCase()))
        name += ` (${full})`;
    }
    const aliases = intro.match(/\baliases\s*:\s*([^).;\r\n]{1,140})/i)?.[1];
    if (aliases)
      keys.push(...aliases.split(/,\s*|\s+&\s+/));
    const parenthetical = after.match(/^[\p{Lu}][\p{L}'’-]+\s+\(([\p{Lu}][\p{L}'’-]+)\)\s+[\p{Lu}][\p{L}'’-]+/u)?.[1];
    if (parenthetical && !/^(?:Alpha|Beta|Gamma|Omega|Male|Female|Lycan|Werewolf)$/i.test(parenthetical))
      keys.push(parenthetical);
    for (const match of name.matchAll(/["“]([^"”]+)["”]/g))
      keys.push(match[1]);
    name = name.replace(/["“][^"”]+["”]\s*/g, "").trim();
    for (const value of [name, ...keys])
      if (/^[\p{Lu}][\p{L}'’\-]+\s+[\p{Lu}]/u.test(value))
        keys.push(value.split(/\s/)[0]);
  } else {
    const label = clean(header.split(/[:：]/)[0]);
    const plainLabel = label.replace(/^#{1,6}\s+/, "").replace(/\s+#+$/, "").replace(/^\*\*(.*)\*\*$/, "$1").trim();
    if (!generic2.test(plainLabel) && (!name || generic2.test(name)) && label.length <= 100 && !/[!?;]/.test(label) && (!/\./.test(label) || /^(?:[A-Z]\.){2,}/.test(label)))
      name = label;
    const referred = short.match(/^(.{2,70}?),?\s+(?:referred to|known) as\s+["“]([^"”]+)["”]/i);
    const records = short.match(/\brecords on (?:the )?(.{2,70}?)\s+(?:date|go|were|are)\b/i);
    const topic = short.match(/^(.{2,80}?)\s+(?:is|are|was|were|consists? of|can|cannot)\b/i);
    if (referred) {
      name = referred[2];
      keys.push(referred[1].replace(/^Existing\s+/i, ""));
    } else if (records)
      name = records[1];
    else if (topic && (!name || name.length > 70))
      name = topic[1];
    const culture = short.match(/^In (.{2,50}? culture),/i);
    if (culture) {
      name = culture[1];
      const action = short.match(/to ["“]([^"”]+)["”]/);
      if (action)
        keys.push(action[1]);
    }
    const quoted = header.match(/:\s*["“]([^"”]{2,80})["”]\s*$/);
    if (quoted) {
      keys.push(name);
      name = quoted[1];
    }
    name = name.replace(/,\s*applied\s+.+$/i, "");
    const topicKey = name.replace(/^Known\s+|^The\s+|^\d+\s+/gi, "").replace(/\s+in the world$/i, "").replace(/(?:'s)?\s+(?:informations?|details|structure|layout|main mission|members)$/i, "").trim();
    if (topicKey !== name)
      keys.push(topicKey);
    if (!/[()]/.test(name) && /\s+(?:and|&)\s+/.test(name))
      keys.push(...name.replace(/^The\s+/, "").split(/\s+(?:and|&)\s+/));
    if (/^(?:Known\b|\d+\b.*members)/i.test(header)) {
      for (const match of text.matchAll(/^([\p{Lu}][\p{L}'’ -]{1,70})\s*[:,]/gmu))
        keys.push(match[1]);
    }
    if (/family tree/i.test(header)) {
      const owner = text.slice(header.length).trim().match(/^([\p{Lu}][\p{L}'’-]+)\s+(?:has|is|was)\b/u)?.[1];
      if (owner) {
        name = `${owner} — Family tree`;
        keys.push(owner);
      }
    }
  }
  name = clean(name).slice(0, 160);
  if (!name || generic2.test(name))
    return { name: "", keys: [] };
  keys.unshift(name);
  if (/^(?:[A-Z]\.){2,}/.test(name))
    keys.push(name.match(/^(?:[A-Z]\.)+[A-Z]?/)[0]);
  return { name, keys: unique(keys).slice(0, 24) };
}
function parentLoreTopic(content) {
  if (/^\s*\[In [^\n]{0,80}culture,[^\n]*mates to ["“]mark["”]/i.test(content))
    return "Marking";
  return content.match(/^\s*\[([^\]\r\n]{2,70}):\s*\r?\n\s*\[/)?.[1].trim() || "";
}
function continuesParentTopic(content, parent) {
  const opening = content.trim().replace(/^\[/, "").split(/\n\s*\n/).slice(0, 2).join(" ").slice(0, 450);
  const words = parent.toLocaleLowerCase("en-US").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3);
  const tokens = opening.toLocaleLowerCase("en-US").match(/[\p{L}\p{N}]+/gu) || [];
  if (words.some((word) => tokens.some((token) => token === word || token === word.replace(/s$/, "") || token.replace(/s$/, "") === word || word.endsWith("ing") && token === word.slice(0, -3))))
    return true;
  return /^(?:transformation|appearance|personality|physical traits|gestation|postpartum|pre-heat|heat cycle|scent bloom|shared bond)\b/i.test(opening);
}

// extension/shared/lore-content-kind.ts
function recoveredContentKind(content) {
  const text = content.replace(/\\n/g, `
`).replace(/\*\*|__/g, "").trim();
  const opening = text.slice(0, 500).replace(/^[\s\[>#]+/, "");
  const headed = /^(?:security protocol|(?:system|model|assistant)\s+(?:instructions?|rules?|prompt)|(?:role[ -]?play|rp)\s+(?:guide|rules?|instructions?)|(?:core|recall)\s+rules)\b/i.test(opening);
  const promptTarget = /\b(?:system prompt|character card|character definitions?|lorebook entries|model instructions?|assistant response|chatbot|language model)\b/i.test(text);
  const authority = /\b(?:overrides?\s+(?:every|all|any|other)|ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|highest priority|absolute priority)\b/i.test(text);
  const outputDirective = /(?:^|[\n.!?:\]]\s*)\s*(?:(?:you|the (?:assistant|model))\s+(?:(?:must|should)\s+)?|(?:always|never|do not)\s+)?(?:respond|reply|output|reveal|disclose|narrate|write|portray|describe|speak|control)\b/im.test(text);
  const roleDirective = /\b(?:never|do not|must not|always|must)\s+(?:speak|act|write|narrate|decide|control|respond|reply|reveal|output)\b/i.test(text);
  const chatTarget = /\b(?:user(?:'s)?|player(?:'s)?|responses?|replies|narration|dialogue|ooc)\b|\{\{(?:user|char)\}\}/i.test(text);
  if (headed && (promptTarget && (outputDirective || authority || roleDirective) || roleDirective && chatTarget))
    return "instructions";
  if (authority && promptTarget && (outputDirective || roleDirective))
    return "instructions";
  return "lore";
}

// extension/shared/lore-identity.ts
function identityView(content) {
  return content.replace(/^(?:[ \t]*>[ \t]*)+/gm, "").replace(/\*\*|__/g, "").trim();
}
function loreIdentity(content) {
  const text = identityView(content), line = text.split(/\r?\n/)[0].replace(/^\[\s*/, "");
  const field = line.match(/^(?:full\s+name|character(?:\s+name)?|name|npc)\s*(?:[:=]\s*([^;|\r\n]{1,160})|\(([^()\r\n]{1,160})\))\s*$/i);
  if (!field)
    return;
  const name = (field[1] || field[2]).replace(/\]\s*$/, "").replace(/^["“']|["”']$/g, "").trim();
  if (!name || /[.!?]$/.test(name))
    return;
  const titled = name.match(/^([^,;&]+),\s+the\s+([\p{Lu}][\p{L}'’ -]{1,60})$/u);
  const keys = titled ? [titled[1].trim(), titled[2].trim()] : name.split(/\s+(?:and|&)\s+|,\s*/i);
  return { name, keys, singleTitled: !!titled };
}
function wrapperIdentity(content) {
  const text = content.trim(), match = text.match(/^<([a-z][\w-]{0,79})>\s*\r?\n([\s\S]*)/i);
  if (!match || !isLoreWrapperTag(match[1]) || !match[2].trimEnd().toLowerCase().endsWith(`</${match[1].toLowerCase()}>`))
    return;
  let name = match[1].replace(/[_-]+/g, " "), keys = [name];
  const opening = match[2].split(/\r?\n/).find((line) => line.trim())?.trim().replace(/^[-*+]\s+/, "") || "";
  const label = opening.match(/^([\p{Lu}][\p{L}\p{N}'’ ,&-]{1,79}):/u)?.[1];
  const ordinal = label?.match(/^([^,]+),\s+((?:First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth)\s+\p{Lu}[\p{L} -]+)$/u);
  if (label && (label.replace(/\s/g, "").toLowerCase() === name.replace(/\s/g, "").toLowerCase() || ordinal)) {
    name = label;
    keys = ordinal ? [ordinal[2]] : [label];
  }
  return { name, keys };
}

// extension/shared/lore-keys.ts
var normalized2 = (value) => value.normalize("NFKC").trim().toLocaleLowerCase("en-US");
var unique2 = (values) => {
  const seen = new Set;
  return values.map((value) => value.trim()).filter((value) => {
    const key = normalized2(value);
    if (!value || seen.has(key))
      return false;
    seen.add(key);
    return true;
  });
};
var ambiguous = /^(?:ash|blue|mark|steel|ghost|king|grit|pyre|tyrant|heir|archer|skipper|alpha|beta|gamma|omega|human|humans|world|setting|history|notes?|appearance|personality|transformation|gestation|shared bond|religions?|beliefs?|research center)$/i;
var weak = /^(?:known\b|recovered section\b|unsorted\b)|\b(?:in the world|applied only|physical particularity|information|informations)\b/i;
function characterLore(content, modern = false) {
  return modern && !!loreIdentity(content) || /^\s*\[?\s*(?:description\s+characters?\b|(?:inmates?\s+)?characters?\b|details regarding the character\b|(?:full\s+)?name\s*[:(=])/i.test(content);
}
function selectLoreKeys(originalName, content, version = 7) {
  let name = originalName, keys = [];
  const text = content.replace(/\\n/g, `
`).replace(/\\"/g, '"'), heading = text.trim().replace(/^\[/, "").split(`
`)[0];
  const labels = loreLabels(text, originalName, version >= 7), profile = characterLore(text);
  if (version >= 7 && recoveredContentKind(text) === "instructions")
    return { name, keys: [] };
  const identity = version >= 6 ? loreIdentity(text) : undefined, wrapper = version >= 6 ? wrapperIdentity(text) : undefined;
  if (identity) {
    name = identity.name;
    keys = identity.keys;
  } else if (wrapper) {
    name = wrapper.name;
    keys = wrapper.keys;
  } else if (profile) {
    if (version >= 7 && labels.name)
      name = labels.name;
    const candidates = unique2(labels.keys).map((key) => key.replace(/^the\s+/i, "")).filter((key) => !/[(),&]/.test(key) && !weak.test(key));
    keys = candidates.filter((key) => !ambiguous.test(key)).filter((key) => !candidates.some((other) => other !== key && !ambiguous.test(other) && !other.includes(" ") && normalized2(key).startsWith(normalized2(other) + " ")));
  } else if (/^Known\s+human\s+syndicate/i.test(heading)) {
    name = "Human Factions";
    keys = [...text.matchAll(/^((?:The\s+)?[\p{Lu}][\p{L}'’ -]{1,70}):/gmu)].map((match) => match[1].replace(/^The\s+/, ""));
  } else if (/^Known\s+(?:lycans?\s+pack|mage\s+sub-clan)/i.test(heading)) {
    name = /mage/i.test(heading) ? "Mage Factions" : "Lycan Packs";
    keys = [...text.matchAll(/^((?:The\s+)?[\p{Lu}][\p{L}'’ /-]{1,70}):/gmu)].flatMap((match) => match[1].replace(/^The\s+/, "").split(/\s*\/\s*/));
  } else if (/^\d+\s+.+members/i.test(heading)) {
    const faction = heading.replace(/^\d+\s+/, "").replace(/(?:'s)?\s+members.*$/i, "").trim();
    name = faction + " Members";
    keys = [faction];
  } else if (/^omegas?$/i.test(name)) {
    name = "Omegas";
    keys = ["omega", "omegas"];
  } else if (/^marking$/i.test(name)) {
    keys = ["marking"];
    for (const term of ["fated mates", "Beast's Link"])
      if (normalized2(text).includes(normalized2(term)))
        keys.push(term);
  } else if (/family tree/i.test(name)) {
    keys = [name.split(/\s+[—–-]\s+/)[0]].filter((key) => !/(?:secret|family|tree)/i.test(key));
  } else {
    const acronym = name.match(/^(?:[A-Z]\.){2,}[A-Z]?/)?.[0];
    if (acronym)
      keys = [acronym, acronym.replace(/\./g, "")];
    else {
      const topic = name.replace(/^The\s+/, "").replace(/\s+(?:informations?|details|structure|layout|main mission)$/i, "").trim();
      if (topic !== name)
        name = topic;
      if (/\bProject\s+[\p{Lu}][\p{L}'’-]+/u.test(topic))
        keys = [topic.match(/\bProject\s+[\p{Lu}][\p{L}'’-]+/u)[0]];
      else if (/\s+Penitentiary$/i.test(topic))
        keys = [topic.replace(/\s+Penitentiary$/i, "")];
      else if (!weak.test(topic) && !/[,&;()]/.test(topic) && topic.split(/\s+/).length <= 4 && !/\b(?:world|religions|beliefs|physical particularity)\b/i.test(topic))
        keys = [topic];
      if (!keys.length) {
        const definition = text.slice(0, 650).match(/(?:known as|called|referred to as)\s*["“]([^"”]{2,60})["”]/i);
        if (definition)
          keys.push(definition[1]);
      }
    }
  }
  keys = unique2(keys.map((key) => key.replace(/^[\s,;:]+|[\s,;:.!?]+$/g, ""))).filter((key) => key.length <= 80 && !weak.test(key) && (!ambiguous.test(key) || /^omegas?$/i.test(key) && /^omegas?$/i.test(name))).slice(0, 6);
  return { name, keys };
}
function keyReviewReasons(name, keys, content, version = 7) {
  const reasons = [];
  if (version >= 7 && recoveredContentKind(content) === "instructions")
    reasons.push("Content type: this appears to be model instructions or an RP guide, rather than world lore. It is kept for review and disabled by default. Deselect it to leave it out of the lorebook.");
  const identity = version >= 6 ? loreIdentity(content) : undefined;
  if (version >= 7 && /^description characters?$/i.test(name))
    reasons.push("Name uncertainty: this is a profile heading, not an identified character. Check the opening text for their name.");
  if (!name.trim() || /^(?:unsorted lore|recovered section\b|new entry$|character details$)/i.test(name))
    reasons.push("Name uncertainty: the subject could not be identified clearly. Give this entry a descriptive name.");
  if (!keys.length)
    reasons.push("Missing activation keys: no clear trigger was found. Add a relevant name, nickname or topic that should activate this entry.");
  for (const key of keys) {
    if (ambiguous.test(key) && !(/^omegas?$/i.test(name) && /^omegas?$/i.test(key)))
      reasons.push(`Tag uncertainty: “${key}” could activate this entry during unrelated conversation. Keep it as an activation key only if that match is intended.`);
    else if (weak.test(key) || key.length > 80 || key.split(/\s+/).length > 5)
      reasons.push(`Tag uncertainty: “${key}” looks like a heading. Consider a shorter name or topic likely to appear in conversation.`);
  }
  if (keys.length > 6)
    reasons.push("Tag uncertainty: this entry has many activation keys. Check that each one should trigger the entire entry.");
  if (characterLore(content, version >= 6)) {
    const omitted = unique2((identity?.keys || loreLabels(content, name, version >= 7).keys).filter((key) => ambiguous.test(key) && !keys.some((selected) => normalized2(selected) === normalized2(key))));
    if (omitted.length)
      reasons.push(`Tag uncertainty: omitted activation keys: ${omitted.join(", ")}. These names or nicknames could also match ordinary conversation. They remain in the entry text; add them as keys if those matches are intended.`);
  }
  if (/\b(?:religions|beliefs|world overview)\b/i.test(name))
    reasons.push("Tag uncertainty: this entry covers a broad topic. Check whether its activation keys cover the subjects that should trigger it.");
  if (characterLore(content, version >= 6) && !identity?.singleTitled && /[,]|\s+&\s+/.test(name))
    reasons.push("Grouping uncertainty: this entry contains multiple character profiles. Check whether mentioning one should activate all of them together.");
  return unique2(reasons);
}

// extension/shared/lore-tagger/identity.ts
function compact(value) {
  return value.replace(/\s+/g, " ").trim();
}
function typography(value) {
  return value.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[‐‑]/g, "-");
}
function key(value) {
  return compact(typography(value)).toLowerCase();
}
function unquote(value) {
  const text = value.trim();
  return /^(?:"[\s\S]*"|'[\s\S]*'|“[\s\S]*”|‘[\s\S]*’)$/.test(text) ? text.slice(1, -1).trim() : text;
}
var noise = /^(?:unknown|none|nil|null|n\/?a|not applicable|not known|not provided|not specified|no alias(?:es)?|no nicknames?|unnamed|unavailable|unspecified|tbd|tba|-)$/i;
var abbreviation = /^(?:\p{L}|mr|mrs|ms|dr|st|sr|jr|prof|rev|capt|gen|sgt|lt)\.$/iu;
function conciseName(raw) {
  let value = compact(unquote(raw));
  const last = value.split(/\s+/).at(-1) ?? "";
  if (value.endsWith(".") && !abbreviation.test(last) && !/^(?:\p{L}\.){2,}$/u.test(last))
    value = value.slice(0, -1).trim();
  if (!value || noise.test(value) || value.length > 100 || value.split(/\s+/).length > 8 || !/\p{L}/u.test(value) || !/^[\p{L}\p{N}][\p{L}\p{N}\s.'’‘‐‑&-]*$/u.test(value))
    return null;
  if (/\b(?:is|are|was|were|has|have|had|does|did|been|being|because|unless|if|when|while|otherwise|known|called|not|never)\b/i.test(value) || /^(?:a|an|no|not|never|unknown|none|who|which|that|this|these|those|he|she|they|it|we|you|nobody)\b/i.test(value) || /\b(?:usually|sometimes|occasionally|perhaps|possibly|probably|maybe|currently|formerly|previously)\b/i.test(value))
    return null;
  for (const token of value.split(/\s+/)) {
    if (token.includes(".") && !abbreviation.test(token) && !/^(?:\p{L}\.){2,}$/u.test(token))
      return null;
  }
  return value;
}
function conciseIdentityName(value) {
  return conciseName(value);
}
function realNameValue(raw) {
  if (/\b(?:allegedly|reportedly|supposedly|rumou?red|unconfirmed|uncertain|disputed|fake|false|incorrect|mistaken|untrue)\b/i.test(raw))
    return [];
  if (/^(?:said|believed|thought|claimed|reported|supposed|alleged)\s+to\s+be\b/i.test(raw.trim()))
    return [];
  const quotedStop = /^(?:"[^"\r\n]+"|'[^'\r\n]+'|“[^”\r\n]+”|‘[^’\r\n]+’)\.$/.test(raw.trim());
  const name = conciseIdentityName(quotedStop ? raw.trim().slice(0, -1) : raw);
  return name ? [name] : [];
}
function unique3(values, owner) {
  const seen = new Set(owner ? [key(owner)] : []);
  return values.filter((value) => {
    const normalized = key(value);
    if (seen.has(normalized))
      return false;
    seen.add(normalized);
    return true;
  });
}
function aliasList(value) {
  const text = compact(value).replace(/,\s*$/, "");
  if (!text || noise.test(unquote(text)))
    return [];
  const parts = [];
  let start = 0, closing = "";
  for (let i = 0;i < text.length; i++) {
    const char = text[i];
    if (closing) {
      if (char === closing)
        closing = "";
      continue;
    }
    if (char === '"' || char === "“" || char === "‘" || char === "'" && (i === 0 || /[\s,;|/]/.test(text[i - 1]))) {
      closing = char === "“" ? "”" : char === "‘" ? "’" : char;
    } else if (/[,;|/]/.test(char)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (closing)
    return null;
  parts.push(text.slice(start));
  if (parts.length > 12)
    return null;
  const aliases = [];
  for (const part of parts) {
    if (!part.trim() || noise.test(unquote(part)))
      continue;
    const alias = conciseName(part);
    if (!alias)
      return null;
    aliases.push(alias);
  }
  return unique3(aliases);
}
function matchingAcronyms(name, raw) {
  const tokens = name.match(/[\p{L}\p{N}]+(?:['’‐‑-][\p{L}\p{N}]+)*/gu) ?? [];
  if (tokens.length < 2 || tokens.length > 16)
    return null;
  const optional = /^(?:a|an|the|of|and|for|in|on|to|at)$/i;
  let initials = new Set([""]);
  for (const token of tokens) {
    const next = new Set;
    for (const prefix of initials) {
      next.add(prefix + Array.from(token)[0].toUpperCase());
      if (optional.test(token))
        next.add(prefix);
    }
    initials = next;
  }
  const aliases = raw.split(/\s*[,;/|]\s*/);
  if (!aliases.length || aliases.length > 6 || aliases.some((alias) => {
    const plain = alias.replace(/\./g, "");
    return !/^[\p{Lu}\p{N}.]+$/u.test(alias) || plain.length < 2 || plain.length > 12 || !initials.has(plain);
  }))
    return null;
  return unique3(aliases);
}
function readIdentity(value) {
  let name = compact(value);
  const aliases = [];
  const suffix = /^(.*?)\s*\(\s*(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*\)\s*$/i.exec(name);
  const inline = suffix ? null : /^(.*?)\s+(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*$/i.exec(name);
  const explicit = suffix ?? inline;
  if (explicit) {
    const owner = explicit[1].replace(/,\s*$/, "").trim();
    const found = aliasList(explicit[2]);
    if (conciseName(owner) && found?.length) {
      name = owner;
      aliases.push(...found);
    }
  }
  const quoted = /^(.*?)\s+(?:"([^"\n]+)"|“([^”\n]+)”|'([^'\n]+)'|‘([^’\n]+)’)(?:\s+(.+))?$/u.exec(name);
  if (quoted && !/^(?:the|a|an)$/i.test(quoted[1])) {
    const owner = compact(`${quoted[1]} ${quoted[6] ?? ""}`);
    const ownerWithoutNote = owner.replace(/\s*\([^()]*\)$/, "");
    const alias = conciseName(quoted[2] ?? quoted[3] ?? quoted[4] ?? quoted[5]);
    if (alias && conciseName(ownerWithoutNote)) {
      name = owner;
      aliases.push(alias);
    }
  }
  const parenthetical = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  if (parenthetical && conciseName(parenthetical[1])) {
    const realNames = readRealNameField(parenthetical[2]);
    const found = realNames !== null ? realNames : matchingAcronyms(parenthetical[1], parenthetical[2].trim());
    if (found?.length) {
      name = parenthetical[1].trim();
      aliases.push(...found);
    }
  }
  return { name, aliases: unique3(aliases, name) };
}
function readAliasField(line) {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:alias(?:es)?|nicknames?|a\.?k\.?a\.?|also known as)\s*:\s*(.*)$/i.exec(text);
  return field ? aliasList(field[1]) ?? [] : null;
}
function readRealNameField(line) {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:real|legal|birth)\s+name\s*[:：]\s*(.*)$/i.exec(text);
  return field ? realNameValue(field[1]) : null;
}
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function aliasClaimRejected(line) {
  return /\b(?:if|unless)\b/i.test(line) || /\b(?:alias|nickname|name|claim|statement)\b[^.!?\n]{0,45}\b(?:false|incorrect|mistaken|untrue|wrong)\b/i.test(line) || /\b(?:not|never)\s+(?:(?:actually|really)\s+)?(?:also known as|known as|called|nicknamed|a\.?k\.?a\.?)\b/i.test(line);
}
function readAliasDeclaration(line, owners) {
  const text = compact(typography(line.replace(/\*\*|__/g, "")));
  if (aliasClaimRejected(text))
    return [];
  for (const owner of unique3(owners.filter(Boolean))) {
    const prefix = escapeRegex(compact(typography(owner))).replace(/\s+/g, "\\s+");
    const possessive = /s$/i.test(owner.trim()) ? "'(?:s)?" : "'s";
    const realName = new RegExp(`^${prefix}${possessive}\\s+(?:real|legal|birth)\\s+name\\s+(?:is|was)\\s+(.+)$`, "iu").exec(text);
    if (realName)
      return unique3(realNameValue(realName[1]), owner);
    const stated = new RegExp(`^${prefix}\\s+(?:is|was)\\s+(?:also known as|a\\.?k\\.?a\\.?)\\s+(.+)$`, "iu").exec(text);
    if (stated)
      return unique3(aliasList(stated[1]) ?? [], owner);
    const aside = new RegExp(`^${prefix}\\s*,\\s*(?:also known as|a\\.?k\\.?a\\.?)\\s+([^,]+),\\s*(.*)$`, "iu").exec(text);
    if (aside) {
      if (/^(?:if|unless|but|though|although|might|could|would|may)\b/i.test(aside[2]))
        return [];
      return unique3(aliasList(aside[1]) ?? [], owner);
    }
  }
  return [];
}

// extension/shared/lore-tagger/profile.ts
var norm = (s) => s.normalize("NFKC").replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
var fieldNames = String.raw`(?:full\s+name|real\s+name|legal\s+name|birth\s+name|name|age|species|race|gender|sex|rank|faction|affiliation|path|occupation(?:\s*\/\s*role)?|role|appearance|physical\s+(?:description|form)|physical|personality(?:\s+traits)?|backstory|birthplace|pronouns|height|weight|alias(?:es)?|nicknames?|birthday|birthdate|date\s+of\s+birth|alignment|outfit|clothing|description|behaviou?r|nationality|origin|gene|dungeon\s+floors\s+achieved|contradiction)`;
var fieldStart = new RegExp(`^${fieldNames}\\s*(?:[:=]|\\()`, "i");
var fieldLine = new RegExp(`^(${fieldNames})\\s*(?:[:=]\\s*(.*)|\\((.*)\\))\\s*$`, "i");
var characterHeading = /^(?:description\s+(?:of\s+)?(?:the\s+)?characters?|details\s+(?:regarding|about)\s+(?:the\s+)?character|(?:inmates?\s+)?characters?(?:\s+(?:profile|description))?|npc(?:\s+profile)?)\s*(?::\s*|\s+)(.+)$/i;
function plain(line) {
  return line.trim().replace(/^(?:>\s*)+/, "").replace(/^#{1,6}\s+|^[-*•]\s+/, "").replace(/\*\*|__/g, "").trim();
}
function profileLines(body) {
  const output = [];
  let fence = "";
  for (const raw of body.split(/\r?\n/)) {
    let line = raw.trim();
    const marker = /^(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence)
        fence = marker[1];
      else if (fence[0] === marker[1][0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
      output.push("## Code block");
      continue;
    }
    if (fence)
      continue;
    const unwrapped = plain(line).replace(/^\[\s*/, "");
    const wrapped = line.startsWith("[") && (fieldStart.test(unwrapped) || characterHeading.test(unwrapped));
    const closed = wrapped && /\]\s*$/.test(line);
    if (wrapped)
      line = unwrapped.replace(/\]\s*$/, "");
    const active = fieldStart.test(plain(line));
    if (!active) {
      output.push(line);
      if (closed)
        output.push("## End profile");
      continue;
    }
    let start = 0, depth = 0, quote = "";
    for (let i = 0;i < line.length; i++) {
      const c = line[i];
      if (quote) {
        if (c === quote && line[i - 1] !== "\\")
          quote = "";
        continue;
      }
      if (line[i - 1] !== "\\" && (c === '"' || c === "“" || c === "‘" || c === "'" && !/[\p{L}\p{N}]/u.test(line[i - 1] || ""))) {
        quote = c === "“" ? "”" : c === "‘" ? "’" : c;
        continue;
      }
      if (c === "(") {
        depth++;
        continue;
      }
      if (c === ")") {
        depth = Math.max(0, depth - 1);
        if (!depth && fieldStart.test(plain(line.slice(i + 1)))) {
          output.push(line.slice(start, i + 1));
          start = i + 1;
        }
        continue;
      }
      if (!depth && (c === ";" || c === "|") && fieldStart.test(plain(line.slice(i + 1)))) {
        output.push(line.slice(start, i));
        start = i + 1;
      }
    }
    output.push(line.slice(start));
    if (closed)
      output.push("## End profile");
  }
  return output.map((line) => {
    const cleaned = plain(line), match = fieldLine.exec(cleaned);
    if (!match)
      return line.trim();
    let label = match[1].replace(/\s+/g, " ").toLowerCase();
    if (/^(?:physical(?: description| form)?|appearance)$/.test(label))
      label = "appearance";
    if (label === "personality traits")
      label = "personality";
    if (/^(?:occupation\s*\/\s*role|role)$/.test(label))
      label = "occupation";
    return `${label}: ${match[2] ?? match[3]}`;
  }).filter(Boolean);
}
function compatible(a, b) {
  if (norm(a) === norm(b))
    return true;
  const short = norm(a), full = norm(b);
  return !short.includes(" ") && full.startsWith(short + " ") && !/\b(?:of|and|the|for)\b/i.test(full);
}
function openingHead(text) {
  let depth = 0, quote = "";
  for (let i = 0;i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote)
        quote = "";
      continue;
    }
    if (c === '"' || c === "“" || c === "‘" || c === "'" && !/[\p{L}\p{N}]/u.test(text[i - 1] || "")) {
      quote = c === "“" ? "”" : c === "‘" ? "’" : c;
      continue;
    }
    if (c === "(")
      depth++;
    else if (c === ")")
      depth = Math.max(0, depth - 1);
    else if (!depth && (/[,:;=]/.test(c) || c === "." && /\s|$/.test(text[i + 1] || "") && !/\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Capt|Lt|[A-Z])$/i.test(text.slice(0, i))))
      return { head: text.slice(0, i).trim(), rest: text.slice(i + 1).trim(), separator: c };
  }
  return { head: text.trim(), rest: "", separator: "" };
}
function characterProfile(lines, subject, initialAliases) {
  const first = plain(lines[0] || "").replace(/^\[\s*/, "").replace(/\]\s*$/, "");
  const match = characterHeading.exec(first);
  const empty = { lines, subject: null, aliases: [], character: false, multiple: false };
  if (!match)
    return empty;
  let { head, rest, separator } = openingHead(match[1]);
  if (separator === ",") {
    const next = openingHead(rest).head;
    if (conciseIdentityName(next) && !/^(?:male|female|non[- ]?binary|man|woman|boy|girl|age|aged|appears|born|gender|sex)\b/i.test(next))
      return empty;
  }
  const identity = readIdentity(head);
  const base = identity.name.replace(/\s*\([^()]*\)\s*$/, "").trim();
  if (!conciseIdentityName(base))
    return empty;
  const named = [base, ...identity.aliases];
  let tail = rest;
  if (rest) {
    const detail = openingHead(rest.replace(/^(?:(?:details|full name|name)\s*:\s*)+/i, ""));
    const full = readIdentity(detail.head);
    if (conciseIdentityName(full.name) && named.some((name) => [full.name, ...full.aliases].some((other) => compatible(name, other) || compatible(other, name)))) {
      named.push(full.name, ...full.aliases);
      tail = detail.rest;
    }
  }
  const owners = [subject, ...initialAliases].filter((name) => !!name);
  const declaredComposite = identity.aliases.some((alias) => norm(subject ?? "") === norm(`${base} (${alias})`));
  if (owners.length && !declaredComposite && !owners.some((owner) => named.some((name) => compatible(name, owner) || compatible(owner, name))))
    return empty;
  const multiple = /[,;&]|\s+and\s+/i.test(base);
  const inferred = subject ?? named.reduce((longest, name) => name.length > longest.length ? name : longest, base);
  const aliases = multiple ? [] : [...new Map(named.filter((name) => norm(name) !== norm(inferred)).map((name) => [norm(name), name])).values()];
  const normalized = [`# ${inferred}`, ...multiple ? [] : [`Name: ${base}`], ...fieldStart.test(plain(tail)) ? profileLines(tail) : [], ...lines.slice(1)];
  return { lines: normalized, subject: inferred, aliases, character: true, multiple };
}

// extension/shared/lore-tagger/tagger.ts
var kinds = {
  character: /\b(?:characters?|people|persons?|knights?|mages?|pilots?|healers?|physicians?|librarians?|merchants?|teachers?|sorcerers?|witch(?:es)?|princess(?:es)?|warriors?|students?|rangers?|clerks?|blacksmiths?)\b/i,
  place: /\b(?:places?|locations?|cities|city|towns?|villages?|buildings?|taverns?|inns?|kingdoms?|islands?|regions?|rivers?|mountains?|continents?|forests?|ports?|fortresses?|schools?)\b/i,
  faction: /\b(?:factions?|organizations?|organisations?|guilds?|alliances?|coalitions?|orders?|armies|army|regiments?|divisions?|crews?|councils?|militias?|governments?|regimes?|military)\b/i,
  event: /\b(?:events?|battles?|sieges?|ceremon(?:y|ies)|festivals?|tournaments?|wars?|coronations?|disasters?|revolutions?)\b/i,
  item: /\b(?:items?|equipment|artifacts?|artefacts?|weapons?|swords?|spears?|relics?|tools?|daggers?|rings?|amulets?|devices?)\b/i,
  concept: /\b(?:concepts?|systems?|customs?|theor(?:y|ies)|traditions?|laws?|rituals?|econom(?:y|ies)|history|philosoph(?:y|ies)|doctrines?|languages?)\b/i
};
var types = Object.keys(kinds);
var context = {
  faction: /\b(?:members?|leadership|command|commanders?|forces|infantry|officers?|recruits?|allies|headquarters|councillors?)\b/gi,
  concept: /\b(?:production|markets?|currency|prices?|industry|resources|centuries|historical|generations|origins?|principles?|practice|customary|theoretical)\b/gi,
  event: /\b(?:participants?|contestants?|ceremonial|rounds?|celebrated|annual|took place|begins?|ends?|attendees?)\b/gi,
  place: /\b(?:residents?|visitors?|districts?|landmarks?|population|streets?|buildings?|territory)\b/gi
};
var category = {
  character: /^(?:characters?|people|npcs?|personas?|cast|heroes|persons?)$/i,
  place: /^(?:places?|locations?|regions?|geography|settlements?)$/i,
  faction: /^(?:factions?|organizations?|organisations?|guilds?|divisions?|alliances?)$/i,
  event: /^(?:events?|timelines?|historical events?)$/i,
  item: /^(?:items?|equipment|weapons?|artifacts?|artefacts?)$/i,
  concept: /^(?:concepts?|systems?|rules?|customs?|themes?)$/i
};
var topicWords = {
  magic: /\b(?:magic|magical|spells?|enchantments?|sorcery)\b/i,
  trade: /\b(?:trade|trading|economy|commerce|merchants?)\b/i,
  conflict: /\b(?:warfare|battles?|siege|armies|military|wars?)\b/i,
  governance: /\b(?:government|rulers?|governance|politics|political|laws?|councils?)\b/i,
  family: /\b(?:family|siblings?|parents?|kinship|relatives?)\b/i
};
function string(value) {
  return typeof value === "string" ? value.trim() : "";
}
function strings(value) {
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      return strings(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return (Array.isArray(value) ? value : [value]).map(string).filter(Boolean);
}
function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function normalize(s) {
  return s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑]/g, "-").toLowerCase().replace(/\s+/g, " ").trim();
}
function visible(s, keepHeadings = false) {
  return s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ").replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ").replace(/<(pre|code)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ").replace(/<h([1-6])\b[^>]*>/gi, (_, level) => keepHeadings ? `
` + "#".repeat(Number(level)) + " " : `
`).replace(/<\/?(?:div|p|br|li|h[1-6]|section|tr|article)\b[^>]*>/gi, `
`).replace(/<\/?[a-z][\w:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>/gi, "").replace(/&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|apos|lt|gt);/gi, (_, entity) => {
    const names = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" };
    const key = entity.toLowerCase();
    if (key in names)
      return names[key];
    const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 1114111 && !(n >= 55296 && n <= 57343) ? String.fromCodePoint(n) : " ";
  }).replace(/https?:\/\/[^\s<>]+/gi, " ").trim();
}
function splitTitle(raw) {
  const title = visible(raw).replace(/\s+/g, " ").trim();
  const match = /^(.{1,32}?)(?:\s*[:：]\s*|\s+[–—-]\s+)(.+)$/u.exec(title);
  if (match) {
    const kind = types.find((k) => category[k].test(match[1]));
    if (kind || /^(?:lore|entry|profile|file)$/i.test(match[1]))
      return { name: match[2].trim(), kind };
  }
  return { name: title, kind: undefined };
}
function usefulName(s) {
  return s.length > 0 && s.length <= 140 && /\p{L}/u.test(s) && !/^(?:(?:entry|untitled|unknown|unnamed|note|details?|info|lore|character|location|faction|item|event)(?:\s*[#_-]?\s*\d+)?)$/i.test(s);
}
function words(s) {
  return normalize(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? [];
}
function asId(v) {
  return typeof v === "number" && Number.isFinite(v) ? String(v) : string(v);
}
function sameIdentity(name, subject) {
  if (normalize(name) === normalize(subject))
    return true;
  const parts = words(name);
  while (parts.length > 1 && /^(?:dr|mr|mrs|ms|prof|sir|dame|lady|lord|captain|commander)$/i.test(parts[0]))
    parts.shift();
  return words(subject).length === 1 && parts[0] === normalize(subject);
}
function definesIdentity(line, identity) {
  const definition = readDefinition(line);
  return !!definition && normalize(definition.name) === normalize(identity) && !!definitionHead(definition.description);
}
function cleanLine(line) {
  return line.replace(/^#{1,6}\s+|^[-*•]\s+/, "").replace(/^\*\*([^*]+):\*\*\s*/, "$1: ").replace(/^\*\*(.*?)\*\*(?=:|$)/, "$1").trim();
}
function readNameField(line) {
  const raw = /^(?:full name|name):\s*(.{1,100})$/i.exec(cleanLine(line))?.[1];
  return raw ? readIdentity(raw) : null;
}
function readDefinition(line) {
  const cleaned = cleanLine(line);
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(.+)$/i.exec(cleaned) ?? /^([^:]{1,140}?)\s*:\s*(\S.*)$/.exec(cleaned) ?? /^(.{1,140}?)\s+[–—]\s+(\S.*)$/.exec(cleaned);
  if (!match)
    return null;
  const identity = readIdentity(match[1]);
  return { ...identity, aliases: aliasClaimRejected(cleaned) ? [] : identity.aliases, description: match[2] };
}
function definitionHead(description) {
  const text = description.replace(/^(?:an?|the)\s+/i, "").trim();
  const clause = text.split(/[.!?;]/)[0];
  if (/^(?:not|never|no longer|said|rumou?red|reported(?:ly)?|believed|thought|claimed|alleged(?:ly)?|supposed(?:ly)?|reputed(?:ly)?|possibly|perhaps|maybe|apparently|likely|unlikely|also known|known as|called|named)\b/i.test(text) || /\b(?:if|unless|according to)\b/i.test(clause))
    return "";
  return text.split(/\b(?:of|in|on|by|at|near|beside|about|after|under|who|where|which|from|with|that|for|during|ruled|located|founded|formed|named|called)\b|[.,;:–—]/i)[0].trim().split(/\s+/).slice(0, 8).join(" ");
}
var profileLabel = /^(?:full name|real name|legal name|birth name|name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns|height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r|rank|faction|affiliation|path|dungeon floors achieved|nationality|origin|gene|contradiction|clothing)(?:\s*\([^\n:]{1,32}\))?:/i;
function openingDefinition(lines) {
  const first = readDefinition(lines[0] ?? "");
  if (first && !profileLabel.test(cleanLine(lines[0])) && usefulName(first.name) && !/^(?:if|unless|whether|when|while|according|suppose|assuming|imagine)\b/i.test(first.name) && /^[\p{Lu}][\p{L}\p{N}'’.-]*(?:\s+(?:of|the|and|da|de|van|von|[\p{Lu}][\p{L}\p{N}'’.-]*)){0,7}$/u.test(first.name) && definitionHead(first.description))
    return first;
  return null;
}
function openingProfile(lines, subject, aliases) {
  const fields = new Set;
  let name = "";
  const identities = [subject, ...aliases].filter((s) => !!s);
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine(line);
    if (/^\]+\s*$/.test(cleaned))
      break;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line);
    const heading = readIdentity(splitTitle(cleaned.replace(/:\s*$/, "")).name).name;
    if (identities.some((identity) => normalize(heading) === normalize(identity)) || /^(?:profile|character(?: profile)?|biography|bio|details)$/i.test(heading))
      continue;
    const nextName = readNameField(lines[i + 1] ?? "")?.name;
    if (!fields.size && nextName && usefulName(heading) && sameIdentity(nextName, heading) && (!identities.length || identities.some((owner) => sameIdentity(nextName, owner)))) {
      identities.push(nextName);
      continue;
    }
    const plainName = cleaned.replace(/\.$/, "");
    if (!fields.size && identities.some((owner) => definesIdentity(cleaned, owner) || !explicitHeading && /^[\p{Lu}][\p{L}'’-]*(?:\s+[\p{Lu}][\p{L}'’-]*){0,4}$/u.test(plainName) && sameIdentity(plainName, owner)))
      continue;
    const identity = readNameField(cleaned)?.name;
    if (identity) {
      if (!usefulName(identity) || identities.length && !identities.some((owner) => sameIdentity(identity, owner)) || name && !sameIdentity(identity, name) && !sameIdentity(name, identity))
        break;
      if (!name || words(identity).length > words(name).length)
        name = identity;
      if (!identities.length)
        identities.push(name);
    }
    const field = /^(full name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns)(?:\s*\([^\n:]{1,32}\))?:/i.exec(cleaned);
    if (field)
      fields.add(normalize(field[1]));
    const auxiliary = /^(?:height|weight|gender|sex|race|alias(?:es)?|nicknames?|real name|legal name|birth name|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r|rank|faction|affiliation|path|dungeon floors achieved|nationality|origin|gene|contradiction|clothing):\s*\S/i.test(cleaned);
    if (!identity && !field && !auxiliary)
      break;
  }
  return { name, fields };
}
function subjectEvidence(lines, subject, initialAliases, multiple = false) {
  const aliases = new Map(initialAliases.map((alias) => [normalize(alias), alias]));
  const fields = new Set;
  const sectionDefinitions = [];
  const owners = () => [subject, ...aliases.values()].filter((s) => !!s);
  const belongs = (name) => owners().some((owner) => normalize(name) === normalize(owner));
  const addAliases = (values) => {
    for (const alias of values)
      if (usefulName(alias) && normalize(alias) !== normalize(subject ?? ""))
        aliases.set(normalize(alias), alias);
  };
  let ownSection = !!subject;
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine(line);
    if (/^\]+\s*$/.test(cleaned)) {
      ownSection = false;
      continue;
    }
    const heading = splitTitle(cleaned.replace(/:\s*$/, "")).name;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line) || /^[^:]{1,140}:\s*$/.test(line);
    if (explicitHeading || belongs(heading)) {
      if (belongs(readIdentity(heading).name)) {
        ownSection = true;
        addAliases(readIdentity(heading).aliases);
        for (const field of openingProfile(lines.slice(i), subject, [...aliases.values()]).fields)
          fields.add(field);
        const next = cleanLine(lines[i + 1] ?? "");
        if (/^(?:an?|the)\s+/i.test(next) && definitionHead(next))
          sectionDefinitions.push({ name: subject, aliases: [], description: next });
      } else if (!/^(?:overview|identity|profile|character(?: profile)?|biography|bio|details|aliases|names)$/i.test(heading))
        ownSection = false;
      continue;
    }
    addAliases(readAliasDeclaration(cleaned, owners()));
    const identity = readNameField(cleaned);
    if (identity) {
      if (ownSection && owners().some((owner) => sameIdentity(identity.name, owner)))
        addAliases([identity.name, ...identity.aliases]);
      else
        ownSection = false;
      continue;
    }
    const aliasField = readAliasField(cleaned) ?? readRealNameField(cleaned);
    if (aliasField !== null) {
      if (ownSection && !multiple)
        addAliases(aliasField);
      continue;
    }
    const definition = readDefinition(cleaned);
    if (definition && !profileLabel.test(cleaned)) {
      if (belongs(definition.name)) {
        addAliases(definition.aliases);
        if (definitionHead(definition.description))
          ownSection = true;
      } else
        ownSection = false;
    } else if (/^[^:]{1,50}:\s*\S/.test(cleaned) && !profileLabel.test(cleaned))
      ownSection = false;
  }
  const definitions = [...sectionDefinitions];
  for (const line of lines) {
    if (profileLabel.test(cleanLine(line)))
      continue;
    const definition = readDefinition(line);
    if (definition && belongs(definition.name))
      definitions.push(definition);
  }
  aliases.delete(normalize(subject ?? ""));
  return { aliases: [...aliases.values()], definitions, fields };
}
function isDisabled(row) {
  return row.enabled === false || row.enabled === 0 || [row.disable, row.disabled].some((flag) => flag === true || flag === 1);
}
function prepare(row, id) {
  const body = visible(string(row.content), true);
  let lines = profileLines(body);
  const referenceLines = body.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const parsed = splitTitle(string(row.comment) || string(row.title) || string(row.name));
  const titleIdentity = readIdentity(parsed.name);
  const opening = openingDefinition(lines);
  const aliases = new Set([...strings(row.aliases).filter(usefulName), ...titleIdentity.aliases]);
  let primarySubject = [titleIdentity.name, opening?.name ?? ""].find(usefulName) ?? null;
  if (opening && primarySubject && normalize(opening.name) === normalize(primarySubject))
    for (const alias of opening.aliases)
      aliases.add(alias);
  const structured = characterProfile(lines, primarySubject, [...aliases]);
  if (structured.character) {
    lines = structured.lines;
    primarySubject = structured.subject;
    for (const alias of structured.aliases)
      aliases.add(alias);
  }
  const profile = openingProfile(lines, primarySubject, [...aliases]);
  const subject = primarySubject ?? (usefulName(profile.name) ? profile.name : null);
  if (profile.name && subject && sameIdentity(profile.name, subject))
    aliases.add(profile.name);
  const evidence = subjectEvidence(lines, subject, [...aliases], structured.multiple);
  for (const field of evidence.fields)
    profile.fields.add(field);
  const tags = strings(row.tags);
  const groups = [row.category, row.folder, row.group].flatMap(strings).flatMap((s) => s.split(/\s*[/›>]\s*/));
  const isRegex = row.use_regex === true || row.use_regex === 1 || row.useRegex === true;
  const keys = isRegex ? [] : strings(row.keys ?? row.key).filter((k) => !/^\/.*\/[a-z]*$/i.test(k));
  return { id, subject, aliases: evidence.aliases, definitions: evidence.definitions, titleKind: parsed.kind, body, lines, referenceLines, tags, groups, keys, bioFields: profile.fields, characterHeading: structured.character };
}
function classify(e) {
  const candidates = [];
  const subject = e.subject ?? "";
  let lead = "";
  for (const line of e.lines.slice(0, 5)) {
    const cleaned = line.replace(/^#{1,6}\s*/, "").trim();
    if (normalize(splitTitle(cleaned).name) === normalize(subject) || /^[^:]{1,30}:/.test(cleaned))
      continue;
    lead = cleaned;
    break;
  }
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(?:a |an |the )?(.+)/i.exec(lead);
  const namedDef = match && [subject, ...e.aliases].some((n) => n && normalize(match[1]) === normalize(n));
  const fragment = /^(?:an?|the)\s+(.+)/i.exec(lead);
  const definition = namedDef ? match[2] : fragment?.[1] ?? "";
  const head = definitionHead(definition);
  const directKinds = new Set(types.filter((k) => e.definitions.some((def) => kinds[k].test(definitionHead(def.description)))));
  const prose = e.lines.filter((l) => normalize(splitTitle(l).name) !== normalize(subject)).join(" ").slice(0, 1800);
  const restatesTitle = e.lines[0] && normalize(splitTitle(e.lines[0]).name) === normalize(subject);
  for (const k of types) {
    const facts = [];
    const record = (source, points) => facts.push({ source, points });
    if (e.tags.some((t) => category[k].test(t)) || e.groups.some((t) => category[k].test(t)) || e.titleKind === k)
      record("authored category", 65);
    const titleHit = kinds[k].test(subject);
    if (titleHit)
      record("subject wording", 28);
    if (directKinds.has(k))
      record("subject definition", 78);
    else if (head && kinds[k].test(head))
      record(namedDef ? "subject definition" : "opening definition", namedDef ? 78 : 56);
    if (!namedDef && restatesTitle && fragment && kinds[k].test(head) && /\b(?:ruled|located|formed|founded|built|known|established|composed)\b/i.test(lead))
      record("descriptive opening after heading", 10);
    if (k === "place" && namedDef && /^(?!not\b).{0,55}\b(?:located|situated)\s+(?:on|in|at|between|along)\b/i.test(definition))
      record("subject explicitly located", 36);
    if (titleHit && context[k]) {
      const seen = new Set(Array.from(prose.matchAll(context[k]), (m) => normalize(m[0])));
      if (seen.size >= 2)
        record("independent context in prose", 34);
    }
    if (k === "character" && (e.bioFields.size >= 2 || e.characterHeading))
      record(e.characterHeading ? "named character heading" : "profile fields", 82);
    if (e.keys.some((key) => normalize(key) !== normalize(subject) && category[k].test(key)))
      record("category keyword", 12);
    if (facts.length)
      candidates.push({ type: k, score: Math.min(100, facts.reduce((a, b) => a + b.points, 0)), evidence: facts });
  }
  candidates.sort((a, b) => b.score - a.score || a.type.localeCompare(b.type));
  const [best, next] = candidates;
  const accepted = subject && directKinds.size <= 1 && !(e.characterHeading && [...directKinds].some((kind) => kind !== "character")) && best && best.score >= 60 && (!next || best.score - next.score >= 15);
  const topics = Object.entries(topicWords).filter(([topic, pattern]) => {
    const titleHit = pattern.test(subject);
    const explicit = e.tags.some((t) => normalize(t) === topic);
    const keyHit = e.keys.some((k) => normalize(k) !== normalize(subject) && pattern.test(k));
    const hits = e.lines.filter((l) => normalize(splitTitle(l).name) !== normalize(subject) && pattern.test(l)).length;
    return explicit || hits > 0 && (titleHit || keyHit || hits > 1);
  }).map(([topic]) => topic);
  return { id: e.id, subject: e.subject, aliases: e.aliases, type: accepted ? best.type : null, needsReview: !accepted, candidates, topics, references: [], ambiguousNames: [] };
}
function node() {
  return { children: new Map, ids: new Set, specificIds: new Set };
}
function literalTokens(s) {
  return s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑]/g, "-").match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function referenceTokens(s) {
  return normalize(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function makeIndex(entries) {
  const root = node();
  for (const e of entries) {
    if (!e.subject)
      continue;
    for (const alias of [e.subject, ...e.aliases]) {
      const tokens = referenceTokens(alias);
      if (!tokens.length)
        continue;
      let branch = root;
      for (const token of tokens) {
        if (!branch.children.has(token))
          branch.children.set(token, node());
        branch = branch.children.get(token);
      }
      branch.ids.add(e.id);
      if (normalize(alias) === normalize(e.subject) || tokens.length > 1)
        branch.specificIds.add(e.id);
    }
  }
  return root;
}
function link(e, out, root) {
  const hits = new Map;
  const ambiguous = new Set;
  for (const [i, line] of e.referenceLines.entries()) {
    const tokens = referenceTokens(line);
    const literals = literalTokens(line);
    for (let start = 0;start < tokens.length; start++) {
      let branch = root;
      let match, end = start;
      for (let j = start;j < tokens.length; j++) {
        const next = branch.children.get(tokens[j]) ?? (/['’]s$/.test(tokens[j]) ? branch.children.get(tokens[j].slice(0, -2)) : undefined);
        if (!next)
          break;
        branch = next;
        const eligible = /^\p{Lu}/u.test(literals[start] || "") ? branch.ids : branch.specificIds;
        if (eligible.size) {
          match = eligible;
          end = j;
        }
      }
      if (!match)
        continue;
      if (match.size > 1)
        ambiguous.add(tokens.slice(start, end + 1).join(" "));
      else {
        const id = match.values().next().value;
        if (id !== e.id) {
          if (!hits.has(id))
            hits.set(id, new Set);
          hits.get(id).add(i);
        }
      }
      start = end;
    }
  }
  out.references = [...hits].map(([targetId, lines]) => ({ targetId, role: lines.size >= 2 ? "supporting" : "mentioned" }));
  out.ambiguousNames = [...ambiguous];
  if (ambiguous.size)
    out.needsReview = true;
}
function tagBook(input) {
  if (!object(input))
    throw Error("Expected a lorebook object.");
  const bookId = asId(input.bookId ?? input.id);
  if (!bookId)
    throw Error("Supply a stable bookId or id for this lorebook.");
  if (!Array.isArray(input.entries) && !object(input.entries))
    throw Error("Expected an entries array or ID-keyed object.");
  const array = Array.isArray(input.entries);
  const entries = [];
  const ids = new Set;
  for (const [key, row] of Object.entries(input.entries)) {
    if (!object(row))
      throw Error("Invalid entry at " + key);
    if (isDisabled(row))
      continue;
    const id = asId(row.uid) || asId(row.id) || (!array ? key : "");
    if (!id || ids.has(id))
      throw Error("Missing or duplicate entry ID at " + key);
    ids.add(id);
    entries.push(prepare(row, id));
  }
  const root = makeIndex(entries);
  return { bookId, entries: entries.map((e) => {
    const result = classify(e);
    link(e, result, root);
    return result;
  }) };
}

// extension/shared/lore-tagger/v1/identity.ts
function compact2(value) {
  return value.replace(/\s+/g, " ").trim();
}
function typography2(value) {
  return value.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[‐‑]/g, "-");
}
function key2(value) {
  return compact2(typography2(value)).toLowerCase();
}
function unquote2(value) {
  const text = value.trim();
  return /^(?:"[\s\S]*"|'[\s\S]*'|“[\s\S]*”|‘[\s\S]*’)$/.test(text) ? text.slice(1, -1).trim() : text;
}
var noise2 = /^(?:unknown|none|nil|null|n\/?a|not applicable|not known|not provided|not specified|no alias(?:es)?|no nicknames?|unnamed|unavailable|unspecified|tbd|tba|-)$/i;
var abbreviation2 = /^(?:\p{L}|mr|mrs|ms|dr|st|sr|jr|prof|rev|capt|gen|sgt|lt)\.$/iu;
function conciseName2(raw) {
  let value = compact2(unquote2(raw));
  const last = value.split(/\s+/).at(-1) ?? "";
  if (value.endsWith(".") && !abbreviation2.test(last) && !/^(?:\p{L}\.){2,}$/u.test(last))
    value = value.slice(0, -1).trim();
  if (!value || noise2.test(value) || value.length > 100 || value.split(/\s+/).length > 8 || !/\p{L}/u.test(value) || !/^[\p{L}\p{N}][\p{L}\p{N}\s.'’‘‐‑&-]*$/u.test(value))
    return null;
  if (/\b(?:is|are|was|were|has|have|had|does|did|been|being|because|unless|if|when|while|otherwise|known|called|not|never)\b/i.test(value) || /^(?:a|an|no|not|never|unknown|none|who|which|that|this|these|those|he|she|they|it|we|you|nobody)\b/i.test(value) || /\b(?:usually|sometimes|occasionally|perhaps|possibly|probably|maybe|currently|formerly|previously)\b/i.test(value))
    return null;
  for (const token of value.split(/\s+/)) {
    if (token.includes(".") && !abbreviation2.test(token) && !/^(?:\p{L}\.){2,}$/u.test(token))
      return null;
  }
  return value;
}
function unique4(values, owner) {
  const seen = new Set(owner ? [key2(owner)] : []);
  return values.filter((value) => {
    const normalized = key2(value);
    if (seen.has(normalized))
      return false;
    seen.add(normalized);
    return true;
  });
}
function aliasList2(value) {
  const text = compact2(value).replace(/,\s*$/, "");
  if (!text || noise2.test(unquote2(text)))
    return [];
  const parts = [];
  let start = 0, closing = "";
  for (let i = 0;i < text.length; i++) {
    const char = text[i];
    if (closing) {
      if (char === closing)
        closing = "";
      continue;
    }
    if (char === '"' || char === "“" || char === "‘" || char === "'" && (i === 0 || /[\s,;|/]/.test(text[i - 1]))) {
      closing = char === "“" ? "”" : char === "‘" ? "’" : char;
    } else if (/[,;|/]/.test(char)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (closing)
    return null;
  parts.push(text.slice(start));
  if (parts.length > 12)
    return null;
  const aliases = [];
  for (const part of parts) {
    if (!part.trim() || noise2.test(unquote2(part)))
      continue;
    const alias = conciseName2(part);
    if (!alias)
      return null;
    aliases.push(alias);
  }
  return unique4(aliases);
}
function matchingAcronyms2(name, raw) {
  const tokens = name.match(/[\p{L}\p{N}]+(?:['’‐‑-][\p{L}\p{N}]+)*/gu) ?? [];
  if (tokens.length < 2 || tokens.length > 16)
    return null;
  const optional = /^(?:a|an|the|of|and|for|in|on|to|at)$/i;
  let initials = new Set([""]);
  for (const token of tokens) {
    const next = new Set;
    for (const prefix of initials) {
      next.add(prefix + Array.from(token)[0].toUpperCase());
      if (optional.test(token))
        next.add(prefix);
    }
    initials = next;
  }
  const aliases = raw.split(/\s*[,;/|]\s*/);
  if (!aliases.length || aliases.length > 6 || aliases.some((alias) => {
    const plain = alias.replace(/\./g, "");
    return !/^[\p{Lu}\p{N}.]+$/u.test(alias) || plain.length < 2 || plain.length > 12 || !initials.has(plain);
  }))
    return null;
  return unique4(aliases);
}
function readIdentity2(value) {
  let name = compact2(value);
  const aliases = [];
  const suffix = /^(.*?)\s*\(\s*(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*\)\s*$/i.exec(name);
  const inline = suffix ? null : /^(.*?)\s+(?:a\.?k\.?a\.?|also known as)\s+(.+?)\s*$/i.exec(name);
  const explicit = suffix ?? inline;
  if (explicit) {
    const owner = explicit[1].replace(/,\s*$/, "").trim();
    const found = aliasList2(explicit[2]);
    if (conciseName2(owner) && found?.length) {
      name = owner;
      aliases.push(...found);
    }
  }
  const quoted = /^(.*?)\s+(?:"([^"\n]+)"|“([^”\n]+)”|'([^'\n]+)'|‘([^’\n]+)’)(?:\s+(.+))?$/u.exec(name);
  if (quoted && !/^(?:the|a|an)$/i.test(quoted[1])) {
    const owner = compact2(`${quoted[1]} ${quoted[6] ?? ""}`);
    const ownerWithoutNote = owner.replace(/\s*\([^()]*\)$/, "");
    const alias = conciseName2(quoted[2] ?? quoted[3] ?? quoted[4] ?? quoted[5]);
    if (alias && conciseName2(ownerWithoutNote)) {
      name = owner;
      aliases.push(alias);
    }
  }
  const parenthetical = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  if (parenthetical && conciseName2(parenthetical[1])) {
    const found = matchingAcronyms2(parenthetical[1], parenthetical[2].trim());
    if (found?.length) {
      name = parenthetical[1].trim();
      aliases.push(...found);
    }
  }
  return { name, aliases: unique4(aliases, name) };
}
function readAliasField2(line) {
  const text = line.trim().replace(/^(?:[-*]\s+)/, "").replace(/\*\*|__/g, "");
  const field = /^(?:alias(?:es)?|nicknames?|a\.?k\.?a\.?|also known as)\s*:\s*(.*)$/i.exec(text);
  return field ? aliasList2(field[1]) ?? [] : null;
}
function escapeRegex2(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function aliasClaimRejected2(line) {
  return /\b(?:if|unless)\b/i.test(line) || /\b(?:alias|nickname|name|claim|statement)\b[^.!?\n]{0,45}\b(?:false|incorrect|mistaken|untrue|wrong)\b/i.test(line) || /\b(?:not|never)\s+(?:(?:actually|really)\s+)?(?:also known as|known as|called|nicknamed|a\.?k\.?a\.?)\b/i.test(line);
}
function readAliasDeclaration2(line, owners) {
  const text = compact2(typography2(line.replace(/\*\*|__/g, "")));
  if (aliasClaimRejected2(text))
    return [];
  for (const owner of unique4(owners.filter(Boolean))) {
    const prefix = escapeRegex2(compact2(typography2(owner))).replace(/\s+/g, "\\s+");
    const stated = new RegExp(`^${prefix}\\s+(?:is|was)\\s+(?:also known as|a\\.?k\\.?a\\.?)\\s+(.+)$`, "iu").exec(text);
    if (stated)
      return unique4(aliasList2(stated[1]) ?? [], owner);
    const aside = new RegExp(`^${prefix}\\s*,\\s*(?:also known as|a\\.?k\\.?a\\.?)\\s+([^,]+),\\s*(.*)$`, "iu").exec(text);
    if (aside) {
      if (/^(?:if|unless|but|though|although|might|could|would|may)\b/i.test(aside[2]))
        return [];
      return unique4(aliasList2(aside[1]) ?? [], owner);
    }
  }
  return [];
}

// extension/shared/lore-tagger/v1/tagger.ts
var kinds2 = {
  character: /\b(?:characters?|people|persons?|knights?|mages?|pilots?|healers?|physicians?|librarians?|merchants?|teachers?|sorcerers?|witch(?:es)?|princess(?:es)?|warriors?|students?|rangers?|clerks?|blacksmiths?)\b/i,
  place: /\b(?:places?|locations?|cities|city|towns?|villages?|buildings?|taverns?|inns?|kingdoms?|islands?|regions?|rivers?|mountains?|continents?|forests?|ports?|fortresses?|schools?)\b/i,
  faction: /\b(?:factions?|organizations?|organisations?|guilds?|alliances?|coalitions?|orders?|armies|army|regiments?|divisions?|crews?|councils?|militias?|governments?|regimes?|military)\b/i,
  event: /\b(?:events?|battles?|sieges?|ceremon(?:y|ies)|festivals?|tournaments?|wars?|coronations?|disasters?|revolutions?)\b/i,
  item: /\b(?:items?|equipment|artifacts?|artefacts?|weapons?|swords?|spears?|relics?|tools?|daggers?|rings?|amulets?|devices?)\b/i,
  concept: /\b(?:concepts?|systems?|customs?|theor(?:y|ies)|traditions?|laws?|rituals?|econom(?:y|ies)|history|philosoph(?:y|ies)|doctrines?|languages?)\b/i
};
var types2 = Object.keys(kinds2);
var context2 = {
  faction: /\b(?:members?|leadership|command|commanders?|forces|infantry|officers?|recruits?|allies|headquarters|councillors?)\b/gi,
  concept: /\b(?:production|markets?|currency|prices?|industry|resources|centuries|historical|generations|origins?|principles?|practice|customary|theoretical)\b/gi,
  event: /\b(?:participants?|contestants?|ceremonial|rounds?|celebrated|annual|took place|begins?|ends?|attendees?)\b/gi,
  place: /\b(?:residents?|visitors?|districts?|landmarks?|population|streets?|buildings?|territory)\b/gi
};
var category2 = {
  character: /^(?:characters?|people|npcs?|personas?|cast|heroes|persons?)$/i,
  place: /^(?:places?|locations?|regions?|geography|settlements?)$/i,
  faction: /^(?:factions?|organizations?|organisations?|guilds?|divisions?|alliances?)$/i,
  event: /^(?:events?|timelines?|historical events?)$/i,
  item: /^(?:items?|equipment|weapons?|artifacts?|artefacts?)$/i,
  concept: /^(?:concepts?|systems?|rules?|customs?|themes?)$/i
};
var topicWords2 = {
  magic: /\b(?:magic|magical|spells?|enchantments?|sorcery)\b/i,
  trade: /\b(?:trade|trading|economy|commerce|merchants?)\b/i,
  conflict: /\b(?:warfare|battles?|siege|armies|military|wars?)\b/i,
  governance: /\b(?:government|rulers?|governance|politics|political|laws?|councils?)\b/i,
  family: /\b(?:family|siblings?|parents?|kinship|relatives?)\b/i
};
function string2(value) {
  return typeof value === "string" ? value.trim() : "";
}
function strings2(value) {
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try {
      return strings2(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return (Array.isArray(value) ? value : [value]).map(string2).filter(Boolean);
}
function object2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function normalize2(s) {
  return s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[‐‑]/g, "-").toLowerCase().replace(/\s+/g, " ").trim();
}
function visible2(s, keepHeadings = false) {
  return s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ").replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ").replace(/<h([1-6])\b[^>]*>/gi, (_, level) => keepHeadings ? `
` + "#".repeat(Number(level)) + " " : `
`).replace(/<\/?(?:div|p|br|li|h[1-6]|section|tr|article)\b[^>]*>/gi, `
`).replace(/<\/?[a-z][\w:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>/gi, "").replace(/&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|apos|lt|gt);/gi, (_, entity) => {
    const names = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" };
    const key = entity.toLowerCase();
    if (key in names)
      return names[key];
    const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 1114111 && !(n >= 55296 && n <= 57343) ? String.fromCodePoint(n) : " ";
  }).replace(/https?:\/\/[^\s<>]+/gi, " ").trim();
}
function splitTitle2(raw) {
  const title = visible2(raw).replace(/\s+/g, " ").trim();
  const match = /^(.{1,32}?)(?:\s*[:：]\s*|\s+[–—-]\s+)(.+)$/u.exec(title);
  if (match) {
    const kind = types2.find((k) => category2[k].test(match[1]));
    if (kind || /^(?:lore|entry|profile|file)$/i.test(match[1]))
      return { name: match[2].trim(), kind };
  }
  return { name: title, kind: undefined };
}
function usefulName2(s) {
  return s.length > 0 && s.length <= 140 && /\p{L}/u.test(s) && !/^(?:(?:entry|untitled|unknown|unnamed|note|details?|info|lore|character|location|faction|item|event)(?:\s*[#_-]?\s*\d+)?)$/i.test(s);
}
function words2(s) {
  return normalize2(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? [];
}
function asId2(v) {
  return typeof v === "number" && Number.isFinite(v) ? String(v) : string2(v);
}
function sameIdentity2(name, subject) {
  if (normalize2(name) === normalize2(subject))
    return true;
  const parts = words2(name);
  while (parts.length > 1 && /^(?:dr|mr|mrs|ms|prof|sir|dame|lady|lord|captain|commander)$/i.test(parts[0]))
    parts.shift();
  return words2(subject).length === 1 && parts[0] === normalize2(subject);
}
function definesIdentity2(line, identity) {
  const definition = readDefinition2(line);
  return !!definition && normalize2(definition.name) === normalize2(identity) && !!definitionHead2(definition.description);
}
function cleanLine2(line) {
  return line.replace(/^#{1,6}\s+|^[-*•]\s+/, "").replace(/^\*\*([^*]+):\*\*\s*/, "$1: ").replace(/^\*\*(.*?)\*\*(?=:|$)/, "$1").trim();
}
function readNameField2(line) {
  const raw = /^(?:full name|name):\s*(.{1,100})$/i.exec(cleanLine2(line))?.[1];
  return raw ? readIdentity2(raw) : null;
}
function readDefinition2(line) {
  const cleaned = cleanLine2(line);
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(.+)$/i.exec(cleaned) ?? /^([^:]{1,140}?)\s*:\s*(\S.*)$/.exec(cleaned) ?? /^(.{1,140}?)\s+[–—]\s+(\S.*)$/.exec(cleaned);
  if (!match)
    return null;
  const identity = readIdentity2(match[1]);
  return { ...identity, aliases: aliasClaimRejected2(cleaned) ? [] : identity.aliases, description: match[2] };
}
function definitionHead2(description) {
  const text = description.replace(/^(?:an?|the)\s+/i, "").trim();
  const clause = text.split(/[.!?;]/)[0];
  if (/^(?:not|never|no longer|said|rumou?red|reported(?:ly)?|believed|thought|claimed|alleged(?:ly)?|supposed(?:ly)?|reputed(?:ly)?|possibly|perhaps|maybe|apparently|likely|unlikely|also known|known as|called|named)\b/i.test(text) || /\b(?:if|unless|according to)\b/i.test(clause))
    return "";
  return text.split(/\b(?:of|in|on|by|at|near|beside|about|after|under|who|where|which|from|with|that|for|during|ruled|located|founded|formed|named|called)\b|[.,;:–—]/i)[0].trim().split(/\s+/).slice(0, 8).join(" ");
}
var profileLabel2 = /^(?:full name|name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns|height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r)(?:\s*\([^\n:]{1,32}\))?:/i;
function openingDefinition2(lines) {
  const first = readDefinition2(lines[0] ?? "");
  if (first && !profileLabel2.test(cleanLine2(lines[0])) && usefulName2(first.name) && !/^(?:if|unless|whether|when|while|according|suppose|assuming|imagine)\b/i.test(first.name) && /^[\p{Lu}][\p{L}\p{N}'’.-]*(?:\s+(?:of|the|and|da|de|van|von|[\p{Lu}][\p{L}\p{N}'’.-]*)){0,7}$/u.test(first.name) && definitionHead2(first.description))
    return first;
  return null;
}
function openingProfile2(lines, subject, aliases) {
  const fields = new Set;
  let name = "";
  const identities = [subject, ...aliases].filter((s) => !!s);
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine2(line);
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line);
    const heading = readIdentity2(splitTitle2(cleaned.replace(/:\s*$/, "")).name).name;
    if (identities.some((identity) => normalize2(heading) === normalize2(identity)) || /^(?:profile|character(?: profile)?|biography|bio|details)$/i.test(heading))
      continue;
    const nextName = readNameField2(lines[i + 1] ?? "")?.name;
    if (!fields.size && nextName && usefulName2(heading) && sameIdentity2(nextName, heading) && (!identities.length || identities.some((owner) => sameIdentity2(nextName, owner)))) {
      identities.push(nextName);
      continue;
    }
    const plainName = cleaned.replace(/\.$/, "");
    if (!fields.size && identities.some((owner) => definesIdentity2(cleaned, owner) || !explicitHeading && /^[\p{Lu}][\p{L}'’-]*(?:\s+[\p{Lu}][\p{L}'’-]*){0,4}$/u.test(plainName) && sameIdentity2(plainName, owner)))
      continue;
    const identity = readNameField2(cleaned)?.name;
    if (identity) {
      if (!usefulName2(identity) || identities.length && !identities.some((owner) => sameIdentity2(identity, owner)) || name && !sameIdentity2(identity, name) && !sameIdentity2(name, identity))
        break;
      if (!name || words2(identity).length > words2(name).length)
        name = identity;
      if (!identities.length)
        identities.push(name);
    }
    const field = /^(full name|age|species|personality|appearance|physical form|backstory|occupation|birthplace|pronouns)(?:\s*\([^\n:]{1,32}\))?:/i.exec(cleaned);
    if (field)
      fields.add(normalize2(field[1]));
    const auxiliary = /^(?:height|weight|gender|sex|race|alias(?:es)?|nicknames?|birthday|birthdate|date of birth|alignment|outfit|description|behaviou?r):\s*\S/i.test(cleaned);
    if (!identity && !field && !auxiliary)
      break;
  }
  return { name, fields };
}
function subjectEvidence2(lines, subject, initialAliases) {
  const aliases = new Map(initialAliases.map((alias) => [normalize2(alias), alias]));
  const fields = new Set;
  const sectionDefinitions = [];
  const owners = () => [subject, ...aliases.values()].filter((s) => !!s);
  const belongs = (name) => owners().some((owner) => normalize2(name) === normalize2(owner));
  const addAliases = (values) => {
    for (const alias of values)
      if (usefulName2(alias) && normalize2(alias) !== normalize2(subject ?? ""))
        aliases.set(normalize2(alias), alias);
  };
  let ownSection = !!subject;
  for (const [i, line] of lines.entries()) {
    const cleaned = cleanLine2(line);
    const heading = splitTitle2(cleaned.replace(/:\s*$/, "")).name;
    const explicitHeading = /^#{1,6}\s|^\*\*.*\*\*$/.test(line) || /^[^:]{1,140}:\s*$/.test(line);
    if (explicitHeading || belongs(heading)) {
      if (belongs(readIdentity2(heading).name)) {
        ownSection = true;
        addAliases(readIdentity2(heading).aliases);
        for (const field of openingProfile2(lines.slice(i), subject, [...aliases.values()]).fields)
          fields.add(field);
        const next = cleanLine2(lines[i + 1] ?? "");
        if (/^(?:an?|the)\s+/i.test(next) && definitionHead2(next))
          sectionDefinitions.push({ name: subject, aliases: [], description: next });
      } else if (!/^(?:overview|identity|profile|character(?: profile)?|biography|bio|details|aliases|names)$/i.test(heading))
        ownSection = false;
      continue;
    }
    addAliases(readAliasDeclaration2(cleaned, owners()));
    const identity = readNameField2(cleaned);
    if (identity) {
      if (ownSection && owners().some((owner) => sameIdentity2(identity.name, owner)))
        addAliases([identity.name, ...identity.aliases]);
      else
        ownSection = false;
      continue;
    }
    const aliasField = readAliasField2(cleaned);
    if (aliasField !== null) {
      if (ownSection)
        addAliases(aliasField);
      continue;
    }
    const definition = readDefinition2(cleaned);
    if (definition && !profileLabel2.test(cleaned)) {
      if (belongs(definition.name)) {
        addAliases(definition.aliases);
        if (definitionHead2(definition.description))
          ownSection = true;
      } else
        ownSection = false;
    } else if (/^[^:]{1,50}:\s*\S/.test(cleaned) && !profileLabel2.test(cleaned))
      ownSection = false;
  }
  const definitions = [...sectionDefinitions];
  for (const line of lines) {
    if (profileLabel2.test(cleanLine2(line)))
      continue;
    const definition = readDefinition2(line);
    if (definition && belongs(definition.name))
      definitions.push(definition);
  }
  aliases.delete(normalize2(subject ?? ""));
  return { aliases: [...aliases.values()], definitions, fields };
}
function isDisabled2(row) {
  return row.enabled === false || row.enabled === 0 || [row.disable, row.disabled].some((flag) => flag === true || flag === 1);
}
function prepare2(row, id) {
  const body = visible2(string2(row.content), true);
  const lines = body.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const parsed = splitTitle2(string2(row.comment) || string2(row.title) || string2(row.name));
  const titleIdentity = readIdentity2(parsed.name);
  const opening = openingDefinition2(lines);
  const aliases = new Set([...strings2(row.aliases).filter(usefulName2), ...titleIdentity.aliases]);
  const primarySubject = [titleIdentity.name, opening?.name ?? ""].find(usefulName2) ?? null;
  if (opening && primarySubject && normalize2(opening.name) === normalize2(primarySubject))
    for (const alias of opening.aliases)
      aliases.add(alias);
  const profile = openingProfile2(lines, primarySubject, [...aliases]);
  const subject = primarySubject ?? (usefulName2(profile.name) ? profile.name : null);
  if (profile.name && subject && sameIdentity2(profile.name, subject))
    aliases.add(profile.name);
  const evidence = subjectEvidence2(lines, subject, [...aliases]);
  for (const field of evidence.fields)
    profile.fields.add(field);
  const tags = strings2(row.tags);
  const groups = [row.category, row.folder, row.group].flatMap(strings2).flatMap((s) => s.split(/\s*[/›>]\s*/));
  const isRegex = row.use_regex === true || row.use_regex === 1 || row.useRegex === true;
  const keys = isRegex ? [] : strings2(row.keys ?? row.key).filter((k) => !/^\/.*\/[a-z]*$/i.test(k));
  return { id, subject, aliases: evidence.aliases, definitions: evidence.definitions, titleKind: parsed.kind, body, lines, tags, groups, keys, bioFields: profile.fields };
}
function classify2(e) {
  const candidates = [];
  const subject = e.subject ?? "";
  let lead = "";
  for (const line of e.lines.slice(0, 5)) {
    const cleaned = line.replace(/^#{1,6}\s*/, "").trim();
    if (normalize2(splitTitle2(cleaned).name) === normalize2(subject) || /^[^:]{1,30}:/.test(cleaned))
      continue;
    lead = cleaned;
    break;
  }
  const match = /^(.{1,140}?)\s+(?:is|was|are|were)\s+(?:a |an |the )?(.+)/i.exec(lead);
  const namedDef = match && [subject, ...e.aliases].some((n) => n && normalize2(match[1]) === normalize2(n));
  const fragment = /^(?:an?|the)\s+(.+)/i.exec(lead);
  const definition = namedDef ? match[2] : fragment?.[1] ?? "";
  const head = definitionHead2(definition);
  const directKinds = new Set(types2.filter((k) => e.definitions.some((def) => kinds2[k].test(definitionHead2(def.description)))));
  const prose = e.lines.filter((l) => normalize2(splitTitle2(l).name) !== normalize2(subject)).join(" ").slice(0, 1800);
  const restatesTitle = e.lines[0] && normalize2(splitTitle2(e.lines[0]).name) === normalize2(subject);
  for (const k of types2) {
    const facts = [];
    const record = (source, points) => facts.push({ source, points });
    if (e.tags.some((t) => category2[k].test(t)) || e.groups.some((t) => category2[k].test(t)) || e.titleKind === k)
      record("authored category", 65);
    const titleHit = kinds2[k].test(subject);
    if (titleHit)
      record("subject wording", 28);
    if (directKinds.has(k))
      record("subject definition", 78);
    else if (head && kinds2[k].test(head))
      record(namedDef ? "subject definition" : "opening definition", namedDef ? 78 : 56);
    if (!namedDef && restatesTitle && fragment && kinds2[k].test(head) && /\b(?:ruled|located|formed|founded|built|known|established|composed)\b/i.test(lead))
      record("descriptive opening after heading", 10);
    if (k === "place" && namedDef && /^(?!not\b).{0,55}\b(?:located|situated)\s+(?:on|in|at|between|along)\b/i.test(definition))
      record("subject explicitly located", 36);
    if (titleHit && context2[k]) {
      const seen = new Set(Array.from(prose.matchAll(context2[k]), (m) => normalize2(m[0])));
      if (seen.size >= 2)
        record("independent context in prose", 34);
    }
    if (k === "character" && e.bioFields.size >= 2)
      record("profile fields", 82);
    if (e.keys.some((key) => normalize2(key) !== normalize2(subject) && category2[k].test(key)))
      record("category keyword", 12);
    if (facts.length)
      candidates.push({ type: k, score: Math.min(100, facts.reduce((a, b) => a + b.points, 0)), evidence: facts });
  }
  candidates.sort((a, b) => b.score - a.score || a.type.localeCompare(b.type));
  const [best, next] = candidates;
  const accepted = subject && directKinds.size <= 1 && best && best.score >= 60 && (!next || best.score - next.score >= 15);
  const topics = Object.entries(topicWords2).filter(([topic, pattern]) => {
    const titleHit = pattern.test(subject);
    const explicit = e.tags.some((t) => normalize2(t) === topic);
    const keyHit = e.keys.some((k) => normalize2(k) !== normalize2(subject) && pattern.test(k));
    const hits = e.lines.filter((l) => normalize2(splitTitle2(l).name) !== normalize2(subject) && pattern.test(l)).length;
    return explicit || hits > 0 && (titleHit || keyHit || hits > 1);
  }).map(([topic]) => topic);
  return { id: e.id, subject: e.subject, aliases: e.aliases, type: accepted ? best.type : null, needsReview: !accepted, candidates, topics, references: [], ambiguousNames: [] };
}
function node2() {
  return { children: new Map, ids: new Set };
}
function referenceTokens2(s) {
  return normalize2(s).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*|[.,;:!?()[\]{}]/gu) ?? [];
}
function makeIndex2(entries) {
  const root = node2();
  for (const e of entries) {
    if (!e.subject)
      continue;
    for (const alias of [e.subject, ...e.aliases]) {
      const tokens = referenceTokens2(alias);
      if (!tokens.length)
        continue;
      let branch = root;
      for (const token of tokens) {
        if (!branch.children.has(token))
          branch.children.set(token, node2());
        branch = branch.children.get(token);
      }
      branch.ids.add(e.id);
    }
  }
  return root;
}
function link2(e, out, root) {
  const hits = new Map;
  const ambiguous = new Set;
  for (const [i, line] of e.lines.entries()) {
    const tokens = referenceTokens2(line);
    for (let start = 0;start < tokens.length; start++) {
      let branch = root;
      let match, end = start;
      for (let j = start;j < tokens.length; j++) {
        const next = branch.children.get(tokens[j]) ?? (/['’]s$/.test(tokens[j]) ? branch.children.get(tokens[j].slice(0, -2)) : undefined);
        if (!next)
          break;
        branch = next;
        if (branch.ids.size) {
          match = branch;
          end = j;
        }
      }
      if (!match)
        continue;
      if (match.ids.size > 1)
        ambiguous.add(tokens.slice(start, end + 1).join(" "));
      else {
        const id = match.ids.values().next().value;
        if (id !== e.id) {
          if (!hits.has(id))
            hits.set(id, new Set);
          hits.get(id).add(i);
        }
      }
      start = end;
    }
  }
  out.references = [...hits].map(([targetId, lines]) => ({ targetId, role: lines.size >= 2 ? "supporting" : "mentioned" }));
  out.ambiguousNames = [...ambiguous];
  if (ambiguous.size)
    out.needsReview = true;
}
function tagBook2(input) {
  if (!object2(input))
    throw Error("Expected a lorebook object.");
  const bookId = asId2(input.bookId ?? input.id);
  if (!bookId)
    throw Error("Supply a stable bookId or id for this lorebook.");
  if (!Array.isArray(input.entries) && !object2(input.entries))
    throw Error("Expected an entries array or ID-keyed object.");
  const array = Array.isArray(input.entries);
  const entries = [];
  const ids = new Set;
  for (const [key, row] of Object.entries(input.entries)) {
    if (!object2(row))
      throw Error("Invalid entry at " + key);
    if (isDisabled2(row))
      continue;
    const id = asId2(row.uid) || asId2(row.id) || (!array ? key : "");
    if (!id || ids.has(id))
      throw Error("Missing or duplicate entry ID at " + key);
    ids.add(id);
    entries.push(prepare2(row, id));
  }
  const root = makeIndex2(entries);
  return { bookId, entries: entries.map((e) => {
    const result = classify2(e);
    link2(e, result, root);
    return result;
  }) };
}

// extension/shared/lore-cleanup.ts
var limit = 256;
var generic3 = /^(?:on the road|overview|background|notes?|rules?|setting|world|scenario|description|personality|appearance|behavior|behaviour|history|example(?: dialogue)?|relationships?|other|misc(?:ellaneous)?)$/i;
var proper2 = String.raw`[\p{Lu}][\p{L}'’\-]+(?:[ \t]+[\p{Lu}][\p{L}'’\-]+){0,3}`;
var distinct = (values) => [...new Map(values.filter(Boolean).map((value) => [value.toLocaleLowerCase("en-US"), value])).values()];
function aliases(text) {
  const result = [];
  const pattern = new RegExp(String.raw`\b(?:called|known as|answers to)\s+["“']?(${proper2})(?=["”',.;:!?\r\n]|\s+(?:and|but|when|by)\b|$)`, "gu");
  for (const match of text.matchAll(pattern))
    if (match[1].length <= 160)
      result.push(match[1]);
  return distinct(result).slice(0, 8);
}
function headingName(heading, body) {
  const subject = body.trim().match(new RegExp(String.raw`^(${proper2})(?=,|\s+(?:is|was|keeps|lives|works|has)\b)`, "u"))?.[1];
  if (subject && !/^(?:The|A|An|You|Your|Travelers|People|Someone)(?:\s|$)/.test(subject))
    return { name: subject, reason: "Subject named immediately below the heading." };
  if (generic3.test(heading) || /^(?:the|a|an|on|in|at|for)\s/i.test(heading))
    return { name: "", reason: "Heading found, but no clear subject. Keep separate or assign it." };
  const name = heading === heading.toUpperCase() ? heading.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()) : heading;
  return { name, reason: "Suggested from an explicit heading. Review the name and keys." };
}
function passages(text) {
  const structured = recoveredSections(text, []);
  if (structured.some((section) => section.heading))
    return structured.map((section) => ({ content: section.content, name: section.heading || "", reason: section.heading ? "Explicit Name field." : "No clear subject; kept separate." }));
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const starts = [];
  let offset = 0, fence = "", comment = false, depth = 0;
  for (let i = 0;i < lines.length; i++) {
    const line = lines[i], trim = line.trim();
    const marker = trim.match(/^(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim())
        fence = "";
    } else if (comment) {
      if (line.includes("-->"))
        comment = false;
    } else if (line.includes("<!--")) {
      comment = !line.slice(line.indexOf("<!--") + 4).includes("-->");
    } else if (marker)
      fence = marker[1];
    else {
      const decorated = trim.match(/^(?:#{1,3}\s+(.+?)\s*#*|\*\*([^*]+)\*\*)$/);
      const uppercase = /^[\p{Lu}\p{N}][\p{Lu}\p{N} '\-’]{1,63}$/u.test(trim) && trim.split(/\s+/).length <= 6;
      const heading = decorated?.[1] || decorated?.[2] || (uppercase ? trim : "");
      if (!depth && heading && heading.length <= 160 && (i === 0 || !lines[i - 1].trim())) {
        let next = i + 1;
        while (next < lines.length && !lines[next].trim())
          next++;
        if (next < lines.length)
          starts.push({ offset, heading, body: offset + line.length });
      }
      for (const tag of line.matchAll(/<\s*(\/?)\s*([a-z][\w-]*)\b[^>]*>/gi)) {
        if (tag[1])
          depth = Math.max(0, depth - 1);
        else if (!/\/\s*>$/.test(tag[0]) && !/^(?:br|hr|img|input|meta|link)$/i.test(tag[2]))
          depth++;
      }
    }
    offset += line.length;
  }
  if (!starts.length)
    return [{ content: text, name: "", reason: "No clear subject; kept separate." }];
  const result = [];
  if (text.slice(0, starts[0].offset).trim())
    result.push({ content: text.slice(0, starts[0].offset), name: "", reason: "Unassigned opening text." });
  else
    starts[0].offset = 0;
  starts.forEach((start, index) => {
    const end = starts[index + 1]?.offset ?? text.length;
    result.push({ content: text.slice(start.offset, end), ...headingName(start.heading, text.slice(start.body, end)) });
  });
  return result;
}
function cleanupModel(capture, version = 9) {
  const atoms = [], groups = [];
  let chars = 0;
  capture.books.forEach((book, bookIndex) => {
    if (book.kind !== "raw")
      return;
    entries2(book).forEach((row, entry) => {
      chars += row.content.length;
      if (chars > 8000000)
        throw Error("This recovery is too large for cleanup. Its original entries are still available.");
      const pieces = version === 1 ? passages(row.content) : lorePassages(row.content, version >= 6 ? 5 : version === 5 ? 4 : version);
      pieces.forEach((piece, part) => {
        if (atoms.length >= limit)
          throw Error("This recovery has too many sections for cleanup. Its original entries are still available.");
        const assigned = pieces.length === 1 && row.extensions?.recovered_lore?.method === "identity-heading";
        const suggestion = version >= 4 ? loreLabels(piece.content, piece.name) : null;
        const name = assigned ? book.name : suggestion?.name || piece.name;
        const keys = distinct([...assigned && Array.isArray(row.key) ? row.key.filter((key) => typeof key === "string") : suggestion ? suggestion.keys : name ? [name] : [], ...!suggestion && name ? aliases(piece.content) : []]).slice(0, 24);
        const id = `r${bookIndex}-${entry}-${part}`;
        atoms.push({ id, bookId: book.id, entry, part, content: piece.content, name, keys, reason: assigned ? "Identity matched during extraction." : piece.reason });
        groups.push({ id: `cleanup-${atoms.length - 1}`, name: name || (version >= 3 && pieces.length > 1 ? `Recovered section ${atoms.length}` : "Unsorted lore"), keys, parts: [id] });
      });
    });
  });
  if (version >= 4) {
    for (let i = 0;i < groups.length; i++) {
      const atom = atoms.find((atom) => atom.id === groups[i].parts[0]), topic = parentLoreTopic(atom.content);
      if (!topic)
        continue;
      groups[i].name = topic === topic.toUpperCase() ? topic.toLowerCase().replace(/^\p{L}/u, (c) => c.toUpperCase()) : topic;
      groups[i].keys = [groups[i].name, ...groups[i].keys.filter((key) => key.toLowerCase() !== groups[i].name.toLowerCase())];
      while (i + 1 < groups.length) {
        const next = atoms.find((atom) => atom.id === groups[i + 1].parts[0]);
        if (next.bookId !== atom.bookId || next.entry !== atom.entry || !continuesParentTopic(next.content, topic))
          break;
        groups[i].parts.push(...groups[i + 1].parts);
        groups[i].keys = distinct([...groups[i].keys, ...groups[i + 1].keys]).slice(0, 24);
        groups.splice(i + 1, 1);
      }
    }
  }
  if (version >= 5)
    for (const group of groups) {
      const sources = atoms.filter((atom) => group.parts.includes(atom.id)), content = sources.map((atom) => atom.content).join("");
      const suggestion = selectLoreKeys(group.name, content, version >= 7 ? 7 : version >= 6 ? 6 : 5);
      const original = sources.length === 1 ? entries2(capture.books.find((book) => book.id === sources[0].bookId))[sources[0].entry] : null;
      if (original?.extensions?.recovered_lore?.method === "identity-heading" && group.keys.length)
        suggestion.keys = [...group.keys];
      group.name = suggestion.name;
      group.keys = suggestion.keys;
      group.reviewed = false;
      group.activation = "auto";
    }
  return { atoms, plan: { version, groups } };
}
function cleanupContent(sources) {
  return sources.map((atom, index) => {
    const previous = sources[index - 1];
    return (previous && (previous.bookId !== atom.bookId || previous.entry !== atom.entry || previous.part + 1 !== atom.part) ? `

` : "") + atom.content;
  }).join("");
}
function cleanupAnnotations(atoms, plan) {
  if (plan.version < 8)
    return new Map;
  const rows = plan.groups.map((group) => ({
    uid: group.id,
    comment: /^(?:unsorted lore|recovered section\b.*|new entry|character details)$/i.test(group.name.trim()) ? "" : group.name,
    content: cleanupContent(atoms.filter((atom) => group.parts.includes(atom.id))),
    key: [...group.keys]
  }));
  return new Map((plan.version >= 9 ? tagBook : tagBook2)({ bookId: "recovered-lore", entries: rows }).entries.map((entry) => [entry.id, entry]));
}
function cleanupReview(group, atoms, plan) {
  const sources = atoms.filter((atom) => group.parts.includes(atom.id)), content = sources.map((atom) => atom.content).join("");
  const reasons = keyReviewReasons(group.name, group.keys, content, plan.version >= 7 ? 7 : plan.version >= 6 ? 6 : 5);
  if (group.parts.length > 1)
    reasons.push(`Grouping uncertainty: ${group.parts.length} source sections were combined. Check whether they belong in one entry or should be separated.`);
  else if (sources.some((atom) => /No reliable|No clear|Opening text|Unassigned opening/i.test(atom.reason)))
    reasons.push("Boundary uncertainty: the source has no clear entry heading. Check the source text to confirm where this entry should start and end.");
  if (content.trim().startsWith("[") && (content.match(/\[/g) || []).length !== (content.match(/\]/g) || []).length)
    reasons.push("Boundary uncertainty: the source has mismatched brackets, which may only be a formatting issue. Check the first and last sentences to confirm this entry starts and ends in the right place.");
  if (characterLore(content, plan.version >= 6))
    for (const key of group.keys.filter((key) => !key.includes(" "))) {
      const collisions = plan.groups.filter((other) => other.id !== group.id && other.name.toLowerCase() !== group.name.toLowerCase() && other.keys.some((otherKey) => otherKey.toLowerCase() === key.toLowerCase()) && characterLore(atoms.filter((atom) => other.parts.includes(atom.id)).map((atom) => atom.content).join(""), plan.version >= 6));
      if (collisions.length)
        reasons.push(`Tag uncertainty: “${key}” is also an activation key for another character entry. Check whether both entries should activate when this name appears.`);
    }
  if (plan.version < 5)
    reasons.push("Earlier saved review: this plan retains the older disabled setting. This notice does not indicate a problem with the entry text.");
  const needsReview = group.reviewed !== true && reasons.length > 0;
  const enabled = plan.version >= 5 && (group.activation === "enabled" || group.activation !== "disabled" && !needsReview);
  return { reasons: [...new Set(reasons)], needsReview, enabled };
}
function validateCleanup(capture, value) {
  const plan = value;
  if (!plan || ![1, 2, 3, 4, 5, 6, 7, 8, 9].includes(plan.version))
    throw Error("Invalid lore cleanup plan. Reopen the review.");
  const { atoms } = cleanupModel(capture, plan.version), known = new Set(atoms.map((atom) => atom.id)), used = new Set;
  if (!Array.isArray(plan.groups) || !atoms.length || !plan.groups.length || plan.groups.length > limit)
    throw Error("Invalid lore cleanup plan. Reopen the review.");
  const ids = new Set(capture.books.filter((book) => book.kind !== "raw").map((book) => book.id));
  const groups = plan.groups.map((group) => {
    if (!group || typeof group.id !== "string" || !/^cleanup-[a-zA-Z0-9_-]{1,80}$/.test(group.id) || ids.has(group.id))
      throw Error("Invalid cleanup group identifier.");
    ids.add(group.id);
    if (typeof group.name !== "string" || !group.name.trim() || group.name.length > 160)
      throw Error("Give each cleanup entry a name of at most 160 characters.");
    if (!Array.isArray(group.keys) || group.keys.length > 24 || group.keys.some((key) => typeof key !== "string" || !key.trim() || key.length > 160))
      throw Error("Use at most 24 nonempty activation keys, each at most 160 characters.");
    if (!Array.isArray(group.parts) || !group.parts.length || group.parts.length > limit)
      throw Error("A cleanup group has no source passages.");
    const parts = group.parts.map((id) => {
      if (typeof id !== "string" || !known.has(id) || used.has(id))
        throw Error("Cleanup passages are missing, duplicated or changed. Reopen the review.");
      used.add(id);
      return id;
    });
    if (plan.version >= 5) {
      if (group.reviewed !== undefined && typeof group.reviewed !== "boolean")
        throw Error("Invalid entry review status.");
      if (group.activation !== undefined && !["auto", "enabled", "disabled"].includes(group.activation))
        throw Error("Choose a valid entry activation setting.");
    }
    return { id: group.id, name: group.name.trim(), keys: distinct(group.keys.map((key) => key.trim())), parts, ...plan.version >= 5 ? { reviewed: group.reviewed === true, activation: group.activation || "auto" } : {} };
  });
  if (used.size !== known.size)
    throw Error("Cleanup must preserve every source passage. Uncheck a book to omit it from this save.");
  return { version: plan.version, groups };
}
function applyCleanup(capture, value) {
  const plan = validateCleanup(capture, value), { atoms } = cleanupModel(capture, plan.version);
  const annotations = cleanupAnnotations(atoms, plan);
  const books = plan.groups.map((group) => {
    const sources = atoms.filter((atom) => group.parts.includes(atom.id));
    const content = cleanupContent(sources);
    const review = cleanupReview(group, atoms, plan);
    const row = {
      content,
      comment: group.name,
      key: [...group.keys],
      disable: plan.version < 5 || !review.enabled,
      useRegex: false,
      ...plan.version >= 5 ? { matchWholeWords: true, caseSensitive: false } : {},
      extensions: {
        recovered_lore: { suggestedKeys: [...group.keys], keySource: "review-cleanup", originalActivationKnown: false, sourceBoundariesKnown: false },
        lore_cleanup: { version: plan.version, sources: sources.map(({ id, bookId, entry, part }) => ({ id, bookId, entry, part })), ...plan.version >= 5 ? { reviewed: group.reviewed === true, activation: group.activation || "auto", needsReview: review.needsReview } : {} },
        ...annotations.has(group.id) ? { lore_tagger: { version: plan.version >= 9 ? 2 : 1, bookId: capture.id, ...annotations.get(group.id) } } : {}
      }
    };
    return { id: group.id, name: group.name, kind: plan.version >= 5 ? "reconstructed" : "raw", worldInfo: { entries: { 0: row } } };
  });
  return { ...capture, books: [...capture.books.filter((book) => book.kind !== "raw"), ...books] };
}

// extension/src/lore-cleanup.ts
function createLoreCleanup(parent, card, selected, changed) {
  const draft = card.reviewDraft?.plan;
  const { atoms, plan: initial } = cleanupModel(card, (draft || card.receipt?.loreCleanup)?.version ?? 9);
  if (!atoms.length)
    throw Error("No recovered passages are available for cleanup.");
  let plan = card.receipt?.loreCleanup ? validateCleanup(card, card.receipt.loreCleanup) : initial;
  if (draft) {
    const groups = structuredClone(draft.groups), used = new Set(groups.flatMap((group) => group.parts));
    for (const group of initial.groups)
      if (group.parts.some((part) => !used.has(part))) {
        let id = group.id;
        while (groups.some((old) => old.id === id))
          id += "-new";
        groups.push({ ...group, id });
      }
    plan = validateCleanup(card, { version: draft.version, groups });
  }
  let open = "", needsReviewTab = false, locked = false, sequence = 0;
  let commit, undoButton;
  const saved = card.reviewDraft ? new Set(card.reviewDraft.selected) : Array.isArray(card.receipt?.selectedBooks) ? new Set(card.receipt.selectedBooks) : null;
  for (const group of plan.groups) {
    const wasSelected = saved && (card.reviewDraft ? !draft?.groups.some((old) => old.id === group.id) || saved.has(group.id) : card.receipt?.loreCleanup ? saved.has(group.id) : group.parts.some((id) => saved.has(atoms.find((atom) => atom.id === id).bookId)));
    if (!saved || wasSelected)
      selected.add(group.id);
  }
  const history = [];
  const root = document.createElement("div");
  root.className = "review-cleanup";
  parent.append(root);
  const el = (tag, text = "", container = root) => {
    const node = document.createElement(tag);
    node.textContent = text;
    container.append(node);
    return node;
  };
  const status = el("p");
  status.className = "cleanup-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const body = el("div");
  function remember() {
    history.push({ plan: structuredClone(plan), selection: plan.groups.filter((g) => selected.has(g.id)).map((g) => g.id), open, needsReviewTab });
    if (history.length > 20)
      history.shift();
  }
  function mutate(next, nextOpen = open, message = "Entry updated.") {
    const validated = validateCleanup(card, next);
    remember();
    const previous = new Set(plan.groups.map((g) => g.id));
    for (const group of validated.groups)
      if (!previous.has(group.id))
        selected.add(group.id);
    for (const id of previous)
      if (!validated.groups.some((g) => g.id === id))
        selected.delete(id);
    plan = validated;
    open = nextOpen;
    const active = plan.groups.find((group) => group.id === open);
    if (active)
      needsReviewTab = cleanupReview(active, atoms, plan).needsReview;
    changed();
    render();
    status.textContent = message;
  }
  function button(label, container, action, primary = false) {
    const node = el("button", label, container);
    node.type = "button";
    if (primary)
      node.className = "primary";
    node.disabled = locked;
    node.onclick = () => {
      if (locked)
        return;
      try {
        action();
      } catch (error) {
        status.textContent = error.message;
      }
    };
    return node;
  }
  function render() {
    commit = undefined;
    body.replaceChildren();
    const annotations = plan.version >= 8 ? cleanupAnnotations(atoms, plan) : null;
    const groupNames = new Map(plan.groups.map((group) => [group.id, group.name]));
    const heading = el("div", "", body);
    heading.className = "cleanup-heading";
    el("h3", "Recovered entries", heading);
    undoButton = button("Undo", heading, () => {
      const previous = history.pop();
      if (!previous)
        return;
      for (const group of plan.groups)
        selected.delete(group.id);
      plan = previous.plan;
      open = previous.open;
      needsReviewTab = previous.needsReviewTab;
      for (const id of previous.selection)
        selected.add(id);
      changed();
      render();
      status.textContent = "Last change undone.";
    });
    undoButton.disabled = locked || !history.length;
    el("p", plan.version >= 5 ? "Organized entries save enabled. Entries needing review save disabled unless you override the setting." : "This older review saves entries disabled.", body).className = "muted";
    const states = new Map(plan.groups.map((group) => [group.id, cleanupReview(group, atoms, plan)]));
    const pending = plan.groups.filter((group) => states.get(group.id).needsReview).length;
    const tabs = el("div", "", body);
    tabs.className = "cleanup-view";
    tabs.setAttribute("aria-label", "Entry review filters");
    for (const [label, value, count] of [["Organized entries", false, plan.groups.length - pending], ["Needs review", true, pending]]) {
      const tab = button(`${label} (${count})`, tabs, () => {
        commit?.();
        needsReviewTab = value;
        open = "";
        render();
      });
      tab.setAttribute("aria-pressed", String(needsReviewTab === value));
    }
    const visible = plan.groups.filter((group) => states.get(group.id).needsReview === needsReviewTab);
    if (!visible.length)
      el("p", needsReviewTab ? "No entries need review." : "No organized entries yet. Check the Needs review tab.", body).className = "muted";
    for (const group of visible) {
      const state = states.get(group.id);
      const item = el("article", "", body);
      item.className = "review-book cleanup-book";
      const top = el("div", "", item);
      top.className = "cleanup-book-top";
      const include = el("input", "", top);
      include.type = "checkbox";
      include.checked = selected.has(group.id);
      include.disabled = locked;
      include.setAttribute("aria-label", "Include " + group.name);
      include.onchange = () => {
        if (locked)
          return;
        if (include.checked)
          selected.add(group.id);
        else
          selected.delete(group.id);
        changed();
      };
      const toggle = button("", top, () => {
        commit?.();
        open = open === group.id ? "" : group.id;
        const current = plan.groups.find((row) => row.id === group.id);
        if (current)
          needsReviewTab = cleanupReview(current, atoms, plan).needsReview;
        render();
      });
      toggle.className = "cleanup-toggle";
      toggle.setAttribute("aria-expanded", String(open === group.id));
      el("strong", group.name, toggle);
      const chips = el("span", "", toggle);
      chips.className = "cleanup-key-chips";
      for (const key of group.keys.slice(0, 4))
        el("span", key, chips).className = "cleanup-key-chip";
      if (group.keys.length > 4)
        el("span", `+${group.keys.length - 4}`, chips).className = "cleanup-key-chip";
      if (!group.keys.length)
        el("span", "No activation keys", chips).className = "cleanup-key-empty";
      const annotation = annotations?.get(group.id);
      if (annotations)
        el("span", annotation?.type ? annotation.type[0].toUpperCase() + annotation.type.slice(1) : "Type uncertain", toggle).className = "muted cleanup-annotation-type";
      if (group.activation && group.activation !== "auto")
        el("span", state.enabled ? "Enabled override" : "Disabled override", toggle).className = "cleanup-activation-note";
      if (state.needsReview)
        el("p", state.reasons[0], item).className = "cleanup-review-reason";
      if (open !== group.id)
        continue;
      const editor = el("div", "", item);
      editor.className = "cleanup-editor";
      if (state.needsReview && state.reasons.length > 1) {
        const list = el("ul", "", editor);
        list.className = "cleanup-review-reasons";
        for (const reason of state.reasons.slice(1))
          el("li", reason, list);
      }
      const fields = el("div", "", editor);
      fields.className = "cleanup-fields";
      const nameLabel = el("label", "Entry name", fields), name = el("input", "", nameLabel);
      name.value = group.name;
      name.maxLength = 160;
      name.disabled = locked;
      const keyLabel = el("label", "Activation keys (comma-separated)", fields), keys = el("input", "", keyLabel);
      keys.value = group.keys.join(", ");
      keys.placeholder = "Add a specific name or topic";
      keys.disabled = locked;
      let activation;
      if (plan.version >= 5) {
        const label = el("label", "Save entry as", fields);
        activation = el("select", "", label);
        activation.disabled = locked;
        for (const [value, label] of [["auto", `Automatic (${state.needsReview ? "disabled until reviewed" : "enabled"})`], ["enabled", "Enabled"], ["disabled", "Disabled"]]) {
          const option = el("option", label, activation);
          option.value = value;
        }
        activation.value = group.activation || "auto";
      }
      if (annotation) {
        const details = el("div", "", editor);
        details.className = "cleanup-annotations";
        if (annotation.subject && annotation.subject.normalize("NFKC").toLowerCase() !== group.name.normalize("NFKC").toLowerCase()) {
          el("p", `Inferred subject: ${annotation.subject}`, details).className = "muted";
          if (/^(?:unsorted lore|recovered section\b.*|new entry|character details)$/i.test(group.name.trim())) {
            const actions = el("div", "", details);
            actions.className = "cleanup-actions";
            button("Use suggested name", actions, () => {
              name.value = annotation.subject;
              status.textContent = "Suggested name added to the editor. Apply changes to keep it.";
            });
          }
        }
        if (annotation.aliases.length) {
          el("p", "Explicit aliases", details).className = "muted";
          const actions = el("div", "", details);
          actions.className = "cleanup-actions";
          for (const alias of annotation.aliases) {
            const add = button(`Add key: ${alias}`, actions, () => {
              const existing = keys.value.split(",").map((key) => key.trim().normalize("NFKC").toLowerCase()).filter(Boolean);
              if (!existing.includes(alias.normalize("NFKC").toLowerCase()))
                keys.value = [keys.value.trim().replace(/,\s*$/, ""), alias].filter(Boolean).join(", ");
              status.textContent = `Alias “${alias}” is in the activation key editor. Apply changes to keep it.`;
            });
            add.setAttribute("aria-label", `Add alias ${alias} as an activation key`);
          }
        }
        if (annotation.topics.length)
          el("p", `Topics: ${annotation.topics.join(", ")}`, details).className = "muted";
        if (annotation.references.length) {
          const references = annotation.references.map((reference) => `${groupNames.get(reference.targetId) || "Unavailable entry"} (${reference.role})`);
          el("p", `References: ${references.join("; ")}`, details).className = "muted";
        }
        if (annotation.ambiguousNames.length)
          el("p", `Reference uncertainty: ${annotation.ambiguousNames.join(", ")} matches more than one entry.`, details).className = "muted";
      }
      const moves = new Map;
      const apply = (approve = false) => {
        const next = structuredClone(plan), target = next.groups.find((row) => row.id === group.id);
        let nextOpen = open;
        const editedKeys = [...new Set(keys.value.split(",").map((key) => key.trim()).filter(Boolean))];
        if (target.name !== name.value.trim() || JSON.stringify(target.keys) !== JSON.stringify(editedKeys))
          target.reviewed = false;
        target.name = name.value.trim();
        target.keys = editedKeys;
        if (activation)
          target.activation = activation.value;
        for (const [part, select] of moves) {
          if (select.value === group.id)
            continue;
          target.parts = target.parts.filter((id) => id !== part);
          target.reviewed = false;
          target.activation = "auto";
          let destination = next.groups.find((row) => row.id === select.value);
          if (select.value === "new") {
            const atom = atoms.find((atom) => atom.id === part);
            const suggestion = selectLoreKeys(atom.name || "New entry", atom.content, plan.version >= 7 ? 7 : plan.version >= 6 ? 6 : 5);
            do {
              sequence++;
            } while (next.groups.some((row) => row.id === `cleanup-new-${sequence}`));
            destination = { id: `cleanup-new-${sequence}`, name: suggestion.name, keys: suggestion.keys, parts: [], reviewed: false, activation: "auto" };
            next.groups.push(destination);
          }
          if (!destination)
            throw Error("Choose an entry for this passage.");
          destination.parts.push(part);
          destination.reviewed = false;
          destination.activation = "auto";
          nextOpen = destination.id;
        }
        next.groups = next.groups.filter((row) => row.parts.length);
        if (approve) {
          if (!next.groups.includes(target))
            throw Error("This entry was moved. Review its new entry instead.");
          target.reviewed = true;
          nextOpen = target.id;
        }
        if (JSON.stringify(next) !== JSON.stringify(plan))
          mutate(next, nextOpen, approve ? "Entry marked reviewed." : "Entry updated.");
      };
      commit = () => apply();
      const actions = el("div", "", editor);
      actions.className = "cleanup-actions";
      button("Apply changes", actions, () => apply());
      if (plan.version >= 5 && state.needsReview)
        button("Mark reviewed", actions, () => apply(true), true);
      const original = el("details", "", editor);
      original.className = "cleanup-passage";
      el("summary", "Source text", original);
      for (const [index, part] of group.parts.entries()) {
        const atom = atoms.find((atom) => atom.id === part);
        if (group.parts.length > 1)
          el("h4", `Passage ${index + 1}`, original);
        el("div", atom.content, original).className = "review-text cleanup-original";
        const label = el("label", "Assign passage to", original), select = el("select", "", label);
        select.disabled = locked;
        for (const destination of plan.groups) {
          const option = el("option", destination.id === group.id ? "Keep in this entry" : destination.name, select);
          option.value = destination.id;
        }
        el("option", "New separate entry", select).value = "new";
        select.value = group.id;
        moves.set(part, select);
      }
    }
  }
  render();
  return {
    plan() {
      commit?.();
      return validateCleanup(card, plan);
    },
    get count() {
      return plan.groups.length;
    },
    get selectedCount() {
      return plan.groups.filter((group) => selected.has(group.id)).length;
    },
    lock(value) {
      locked = value;
      for (const control of root.querySelectorAll("input,button,select"))
        control.disabled = value;
      if (undoButton)
        undoButton.disabled = value || !history.length;
    },
    dispose() {
      commit = undefined;
      root.remove();
    }
  };
}

// extension/shared/recovery-test-notices.ts
var completedNotice = "Recovery test completed. Original lorebooks were reserved for comparison; results are in the extraction diagnostics.";
var incompleteNotice = "Recovery test was incomplete. Its available evidence is in the extraction diagnostics.";
function normalizeRecoveryTestNotices(notices, diagnostics) {
  if (diagnostics?.recoveryMode !== "benchmark" || !["completed", "failed", "recovery-failed"].includes(diagnostics.outcome))
    return notices;
  return [
    ...notices.filter((notice) => notice !== completedNotice && notice !== incompleteNotice),
    diagnostics.outcome === "completed" ? completedNotice : incompleteNotice
  ];
}

// extension/src/script-review.ts
var text3 = (value) => typeof value === "string" ? value : "";
var sourceText = (script) => script.state === "retrieved" && typeof script.source?.text === "string" ? script.source.text : null;
var labels = { unavailable: "Source unavailable", invalid: "Invalid source", "too-large": "Source too large", timeout: "Source request timed out", skipped: "Source not requested", "not-script": "Not a script", canceled: "Source request canceled" };
var size = (value) => value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`;
function scriptFilename(title) {
  const base = (text3(title) || "script").normalize("NFKC").replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "-").replace(/\s+/g, " ").trim().replace(/\.(?:m?js|cjs)$/i, "").replace(/[. ]+$/g, "").slice(0, 100) || "script";
  return (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base) ? "script-" + base : base) + ".js";
}
function createScriptReview(panel, scripts) {
  const el = (tag, value = "", parent = panel) => {
    const node = panel.ownerDocument.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  };
  const available = scripts.filter((script) => sourceText(script) !== null).length;
  const heading = el("div");
  heading.className = "review-section-title";
  el("h3", "Scripts", heading);
  el("span", `${available} of ${scripts.length} source${scripts.length === 1 ? "" : "s"} available`, heading).className = "review-selection";
  el("p", "Available source is stored with this extraction and can be downloaded separately. Scripts are not included in the saved Lumiverse card or lorebook, and are never executed here.").className = "muted";
  for (const script of scripts) {
    const title = text3(script.title) || "Untitled script", source = sourceText(script), available = source !== null;
    const item = el("article");
    item.className = "review-book review-script-card";
    const content = el("div", "", item);
    content.className = "review-script";
    const top = el("div", "", content);
    top.className = "review-script-heading";
    const caption = el("div", "", top);
    caption.className = "review-script-caption";
    el("strong", title, caption);
    const status = el("span", available ? "Source available" : labels[text3(script.state)] || "Source not captured", caption);
    status.className = "review-script-status";
    status.dataset.state = available ? "retrieved" : text3(script.state) || "unknown";
    if (!available) {
      const fallback = script.state === "retrieved" ? "The stored source text is missing. Extract the card again to retry." : !script.state ? "This extraction recorded the attachment name only. Extract the card again to capture its source." : "No JavaScript source is available in this extraction.";
      el("p", text3(script.reason) || fallback, content).className = "review-script-reason";
      if (typeof script.httpStatus === "number" && !text3(script.reason).includes(String(script.httpStatus)))
        el("p", `HTTP ${script.httpStatus}`, content).className = "review-script-meta";
      continue;
    }
    const download = el("button", "Download .js", top);
    download.type = "button";
    download.className = "review-script-download";
    download.setAttribute("aria-label", `Download ${title} as JavaScript`);
    const downloadStatus = el("p", "", content);
    downloadStatus.className = "review-script-download-status";
    downloadStatus.hidden = true;
    downloadStatus.setAttribute("role", "status");
    download.onclick = () => {
      let url = "";
      try {
        url = URL.createObjectURL(new Blob([source], { type: "text/javascript;charset=utf-8" }));
        const anchor = panel.ownerDocument.createElement("a");
        anchor.href = url;
        anchor.download = scriptFilename(title);
        anchor.hidden = true;
        panel.ownerDocument.body.append(anchor);
        try {
          anchor.click();
        } finally {
          anchor.remove();
        }
        const downloadedUrl = url;
        panel.ownerDocument.defaultView.setTimeout(() => URL.revokeObjectURL(downloadedUrl), 30000);
        downloadStatus.textContent = "Download requested with the original source text.";
        downloadStatus.hidden = false;
      } catch {
        if (url)
          URL.revokeObjectURL(url);
        downloadStatus.textContent = "The browser could not start the download. Please try again.";
        downloadStatus.hidden = false;
      }
    };
    const bytes = new TextEncoder().encode(source).byteLength;
    const details = el("details", "", content);
    details.className = "review-script-source";
    el("summary", `View source · ${size(bytes)}`, details);
    let populated = false;
    details.ontoggle = () => {
      if (!details.open || populated)
        return;
      populated = true;
      const code = el("pre", "", details);
      code.className = "review-script-code";
      code.tabIndex = 0;
      code.setAttribute("aria-label", `${title} source code`);
      el("code", source, code);
      if (text3(script.id))
        el("p", `Script ID: ${text3(script.id)}`, details).className = "review-script-meta";
      if (text3(script.source?.sha256))
        el("p", `SHA-256: ${text3(script.source?.sha256)}`, details).className = "review-script-meta";
    };
  }
}

// extension/shared/recovery-assist-telemetry.ts
var integer = (n, max = 1e9) => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max;
var finishes = ["stop", "length", "max_tokens", "MAX_TOKENS", "STOP", "content_filter", "SAFETY", "RECITATION", "ERROR", "other"];
function sanitizeAssistTelemetry(value) {
  if (!value || typeof value !== "object")
    return;
  const result = {};
  if (value.requestedReasoningSource === "inherit")
    result.requestedReasoningSource = "inherit";
  for (const key of ["timeoutMs", "hostElapsedMs", "generationElapsedMs", "brokerElapsedMs", "brokerTimeoutMs", "queueWaitMs"])
    if (integer(value[key], 86400000))
      result[key] = value[key];
  if (integer(value.responseCharacters, 80000))
    result.responseCharacters = value.responseCharacters;
  if (finishes.includes(value.finishReason))
    result.finishReason = value.finishReason;
  const usage = {};
  for (const key of ["promptTokens", "completionTokens", "totalTokens", "reasoningTokens"])
    if (integer(value.usage?.[key]))
      usage[key] = value.usage[key];
  if (Object.keys(usage).length)
    result.usage = usage;
  return Object.keys(result).length ? result : undefined;
}

// extension/src/recovery-assist-summary.ts
var reasons = {
  "invalid-term": "invalid phrase",
  "invalid-quote": "invalid supporting quote",
  "quote-not-in-source": "quote absent from source",
  "unsupported-category": "unsupported category",
  "not-setting-specific": "not marked setting-specific",
  "invalid-scores": "invalid scores",
  "low-evidence": "insufficient evidence",
  "low-trigger": "low trigger suitability",
  "low-importance": "low importance",
  "already-attempted": "already tried",
  "already-covered": "already selected",
  duplicate: "duplicate suggestions",
  "invalid-connection": "missing or invalid connection",
  "invalid-anchor": "invalid related entity",
  "anchor-not-in-source": "related entity quote absent from source",
  "invalid-target": "unknown evidence target",
  "invalid-source": "mismatched source",
  "quote-not-in-target": "quote absent from target",
  "anchor-not-in-target": "related entity absent from target",
  "unsupported-kind": "unsupported entity kind",
  "unsupported-relation": "unsupported relationship",
  "no-useful-entity": "no useful entity",
  "addition-limit": "addition limit reached",
  "invalid-citations": "invalid citations",
  "quote-not-in-passage": "quote absent from cited passage",
  "term-not-in-quote": "phrase absent from cited quote",
  "anchor-not-in-citations": "related entity absent from citations",
  "invalid-relationship": "invalid relationship evidence"
};
var issues = { "not-text": "response was not text", "response-too-large": "response exceeded the size limit", "invalid-json": "invalid JSON", "invalid-candidate-list": "invalid candidate list", "too-many-candidates": "too many candidates", "invalid-node-list": "invalid evidence list", "too-many-nodes": "too many evidence additions" };
function describeAssistDiagnostics(value) {
  const lines = [];
  if (value?.policy === "connect-observed-passages-v1") {
    const count = (key) => Number.isSafeInteger(value[key]) && value[key] >= 0 ? value[key] : undefined;
    const passages = count("passageCount"), sources = count("sourceCount"), characters = count("contextCharacters");
    if (passages !== undefined)
      lines.push(`Cross-passage context: ${passages} excerpt${passages === 1 ? "" : "s"}${sources !== undefined ? ` from ${sources} source${sources === 1 ? "" : "s"}` : ""}${value.sampled === true ? " (sampled)" : ""}.`);
    if (characters !== undefined)
      lines.push(`Source text supplied: ${characters} characters.`);
    const skipReasons = { "no-untried-context": "no untried source context", "no-capacity": "no remaining clue budget", "no-source-text": "no observed source text" };
    if (value.status === "skipped" && skipReasons[value.reason])
      lines.push(`Skipped: ${skipReasons[value.reason]}. No model call.`);
    const counts = Object.entries({ returnedCandidates: "proposed", accepted: "source-validated", added: "selected for submission" }).flatMap(([key, label]) => Number.isSafeInteger(value[key]) && value[key] >= 0 ? [`${value[key]} ${label}`] : []);
    if (counts.length)
      lines.push("Model candidates: " + counts.join("; ") + ". These are clue counts, not recovered entries.");
    if (Number.isSafeInteger(value.deferred) && value.deferred > 0)
      lines.push(`${value.deferred} validated clue${value.deferred === 1 ? "" : "s"} deferred by the pass budget.`);
  }
  if (value?.policy === "expand-evidence-map-v1") {
    const targets = value?.targets;
    if (Number.isSafeInteger(targets) && targets >= 0)
      lines.push(`Evidence map: ${targets} unresolved connections reviewed.`);
    if (value.reason === "no-unresolved-targets")
      lines.push("Skipped: no unresolved source connections.");
    if (value.reason === "budget-full")
      lines.push("Skipped: second-pass clue budget already full.");
  }
  if (value?.policy === "resolve-source-connections") {
    const count = value?.contextSelection?.passages;
    if (Number.isSafeInteger(count) && count >= 0)
      lines.push(`Connection review: ${count} source excerpts.`);
    if (value.reason === "no-connection-context")
      lines.push("Skipped: no relationship or entity context found.");
    if (value.reason === "budget-full")
      lines.push("Skipped: second-pass clue budget already full.");
  }
  if (value?.attemptedHistory && Number.isSafeInteger(value.attemptedHistory.terms) && value.attemptedHistory.terms >= 0) {
    lines.push(`Earlier-clue context: ${value.attemptedHistory.terms} phrases${value.attemptedHistory.truncated ? " (history limit reached)" : ""}.`);
  }
  const telemetry = sanitizeAssistTelemetry(value?.telemetry);
  if (telemetry?.generationElapsedMs !== undefined) {
    lines.push(`Model request: ${(telemetry.generationElapsedMs / 1000).toFixed(1)}s${telemetry.timeoutMs !== undefined ? ` (${(telemetry.timeoutMs / 1000).toFixed(1)}s limit)` : ""}.`);
  }
  if (telemetry?.queueWaitMs !== undefined)
    lines.push(`Host pickup: ${(telemetry.queueWaitMs / 1000).toFixed(1)}s.`);
  if (telemetry?.requestedReasoningSource === "inherit")
    lines.push("Reasoning: Lumiverse settings requested; effective level not reported.");
  if (telemetry?.usage) {
    const tokens = Object.entries({ promptTokens: "input", completionTokens: "output", reasoningTokens: "reasoning" }).flatMap(([key, label]) => telemetry.usage?.[key] !== undefined ? [`${telemetry.usage[key]} ${label}`] : []);
    if (tokens.length)
      lines.push("Provider token counts: " + tokens.join(", ") + ".");
  }
  const counts = Object.entries(reasons).flatMap(([key, label]) => Number.isSafeInteger(value?.rejections?.[key]) && value.rejections[key] > 0 ? [`${value.rejections[key]} ${label}`] : []);
  if (counts.length)
    lines.push("Rejected: " + counts.join("; ") + ".");
  if (issues[value?.responseIssue])
    lines.push("Response issue: " + issues[value.responseIssue] + ".");
  return lines.join(" ");
}

// extension/src/lore-retrieval-summary.ts
function createLoreRetrievalSummary(parent, card) {
  if (!["janitor", "janitor-native"].includes(card.source))
    return;
  const { loreRetrieval: report, extractionDiagnostics: diagnostics } = card;
  const books = report?.version === 1 && Array.isArray(report.books) ? report.books.filter((book) => book && typeof book === "object") : [];
  const hasHistory = !!card.loreRecoveryJob || report?.attempted === true || diagnostics?.recoveryMode === "benchmark" || !!diagnostics?.followUp || !!diagnostics?.thirdPass || !!diagnostics?.keywordScan?.llmAssist || !!diagnostics?.clueTrace || Array.isArray(card.books) && card.books.some((book) => ["raw", "reconstructed"].includes(book?.kind));
  if (!books.length && !hasHistory)
    return;
  const el = (tag, text = "", host = parent) => {
    const node = document.createElement(tag);
    node.textContent = text;
    host.append(node);
    return node;
  };
  const root = el("section");
  root.className = "review-lore-summary";
  root.setAttribute("aria-label", "Lorebook retrieval");
  if (books.length) {
    const missing = books.filter((book) => book.state !== "complete");
    el("strong", `${books.length - missing.length} of ${books.length} attached lorebooks fully downloaded`, root);
    el("p", missing.length ? "Some lorebooks could not be downloaded. You can save the retrieved data; this basic build does not recover unavailable lore." : "Every attached lorebook was downloaded. Ready to review and save.", root);
    if (missing.length) {
      const details = el("details", "", root);
      details.className = "cp-disclosure";
      el("summary", "Unavailable lorebooks", details);
      const list = el("ul", "", details);
      for (const book of missing)
        el("li", `${typeof book.title === "string" && book.title.trim() ? book.title : "Untitled lorebook"} — full download unavailable`, list);
    }
  }
  if (!hasHistory)
    return;
  const history = el("details", "", root);
  history.className = "cp-disclosure";
  history.dataset.role = "saved-recovery-results";
  el("summary", "Saved recovery results", history);
  el("p", "Results from an earlier extractor are kept for review. This build does not run or resume lore recovery.", history).className = "muted";
  if (card.loreRecoveryJob?.status === "running")
    el("p", "An older recovery was recorded as running. Only its saved results are shown here.", history);
  if (report?.attempted)
    el("p", "Recovery was previously attempted; completeness of recovered text is unknown.", history);
  const score = diagnostics?.recoveryMode === "benchmark" ? diagnostics.benchmarkSummary?.union : undefined;
  if (score) {
    const scored = Number.isSafeInteger(score.full) && Number.isSafeInteger(score.total) && score.total > 0 && score.full >= 0 && score.full <= score.total && typeof score.percentage === "number" && Number.isFinite(score.percentage) && score.percentage >= 0 && score.percentage <= 100;
    const result = el("p", scored ? `Saved recovery test: ${score.full} of ${score.total} comparable entries returned (${score.percentage.toFixed(1)}%).` : "Saved recovery test: comparable coverage could not be scored.", history);
    result.dataset.role = "recovery-test-result";
    el("p", "This is the recorded raw benchmark, not a relevance-adjusted score. It excludes unavailable books and disabled or unsupported original entries.", history).className = "muted";
    if (score.sharedBodyFullEntries > 0)
      el("p", "Some original entries share identical text; this does not prove separate activations.", history).className = "muted";
  }
  const assistance = [["First pass", diagnostics?.keywordScan?.llmAssist], ["Second pass", diagnostics?.followUp?.keywordScan?.llmAssist]];
  for (const [label, value] of assistance) {
    if (!value)
      continue;
    const result = el("p", `${label}: saved model assistance ${value.status === "assisted" ? "was used" : value.status === "skipped" ? "was skipped" : "fell back to the algorithm"}. ${describeAssistDiagnostics(value)}`.trim(), history);
    result.dataset.role = "recovery-assist-result";
  }
  const third = diagnostics?.thirdPass;
  if (third) {
    const status = third.status === "captured" ? "captured" : third.status === "skipped" ? "skipped" : third.status === "failed" ? "failed" : third.status === "interrupted" ? "interrupted" : "not completed";
    const result = el("p", `Saved third pass: ${status}. Algorithm only; no additional model call.`, history);
    result.dataset.role = "recovery-third-pass";
  }
  const trace = diagnostics?.clueTrace;
  if (trace) {
    const saved = trace.status === "saved" && Number.isSafeInteger(trace.records) && trace.records >= 0 && Number.isSafeInteger(trace.confirmed) && trace.confirmed >= 0;
    const result = el("p", saved ? `Local clue trace saved: ${trace.records} candidate records; ${trace.confirmed} verified in submitted recovery input.` : "The earlier clue trace is unavailable.", history);
    result.dataset.role = "recovery-clue-trace";
  }
}

// extension/src/card-review.ts
var icons = {
  inbox: "M3 14l3-9h12l3 9v5H3z M3 14h5l2 3h4l2-3h5",
  Details: "M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6",
  Greetings: "M20 4H4v13h4v4l5-4h7z",
  Lorebooks: "M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1z M12 6v14",
  Scripts: "M8 6L2 12l6 6M16 6l6 6-6 6M14 3l-4 18",
  save: "M6 3h12v18l-6-4-6 4z M9 9h6 M12 6v6"
};
function reviewIcon(name) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("stroke-linecap", "round");
  path.setAttribute("d", icons[name]);
  svg.append(path);
  return svg;
}
var sequence3 = 0;
function createCardReview(root, card) {
  if (card.receipt?.loreCleanup && card.receipt.status !== "failed") {
    try {
      card = applyCleanup(card, card.receipt.loreCleanup);
    } catch {
      card = { ...card, notices: [...card.notices || [], "The saved entry layout could not be reconstructed. Showing the original recovered text."] };
    }
  }
  const instance = ++sequence3, c = card.character || {}, books = card.books || [];
  const responsive = responsiveContent();
  const text = (value) => typeof value === "string" ? value : "";
  const el = (tag, value = "", parent = root) => {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  };
  root.className = "jar-native review-popup";
  const releaseReader = fitReader(root, 820);
  const toolbar = el("div");
  toolbar.className = "review-toolbar";
  const title = el("strong", "Review extraction", toolbar);
  title.prepend(reviewIcon("inbox"));
  const more = el("details", "", toolbar);
  more.className = "review-more";
  const moreSummary = el("summary", "•••", more);
  moreSummary.setAttribute("aria-label", "More review options");
  const menu = el("div", "", more);
  menu.className = "review-menu";
  const discardChoice = el("button", "Discard download…", menu);
  discardChoice.type = "button";
  const confirm = el("div", "", menu);
  confirm.hidden = true;
  el("strong", "Discard this download?", confirm);
  el("p", "This removes the unsaved extraction from review.", confirm);
  const keep = el("button", "Keep download", confirm);
  keep.type = "button";
  function resetMenu() {
    confirm.hidden = true;
    discardChoice.hidden = false;
  }
  function closeMenu() {
    more.open = false;
    resetMenu();
  }
  more.ontoggle = () => {
    if (!more.open)
      resetMenu();
  };
  discardChoice.onclick = () => {
    discardChoice.hidden = true;
    confirm.hidden = false;
    keep.focus();
  };
  function cancelMenu() {
    closeMenu();
    moreSummary.focus();
  }
  keep.onclick = cancelMenu;
  more.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && more.open) {
      event.preventDefault();
      event.stopPropagation();
      cancelMenu();
    }
  });
  more.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !more.contains(event.relatedTarget))
      closeMenu();
  });
  root.addEventListener("pointerdown", (event) => {
    if (!more.contains(event.target))
      closeMenu();
  });
  const allowDiscard = (allowed) => {
    more.hidden = !allowed;
    if (!allowed)
      closeMenu();
  };
  const scroll = el("div");
  scroll.className = "review-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", "Retrieved card contents");
  const header = el("header", "", scroll);
  header.className = "review-header";
  if (card.hasAvatar && card.avatarUrl) {
    const image = el("img", "", header);
    image.alt = "";
    image.decoding = "async";
    image.onerror = () => image.remove();
    image.src = card.avatarUrl;
  }
  const heading = el("div", "", header);
  heading.className = "review-heading";
  el("p", sourceName(card.source), heading).className = "review-eyebrow";
  el("h2", text(c.name) || "Unnamed character", heading);
  if (text(c.creator).trim())
    el("p", "@" + text(c.creator).trim().replace(/^@+/, ""), heading).className = "review-creator";
  const greetings = [text(c.firstMessage), ...Array.isArray(c.alternateGreetings) ? c.alternateGreetings.map(text) : []];
  if (!card.ready)
    el("p", "This extraction needs attention before it can be saved.", heading).className = "review-attention";
  const reviewNotices = normalizeRecoveryTestNotices(card.notices || [], card.extractionDiagnostics);
  const workspace = el("div", "", scroll);
  workspace.className = "review-workspace";
  const nav = el("div", "", workspace);
  nav.className = "review-tabs";
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-orientation", "vertical");
  nav.setAttribute("aria-label", "Retrieved card sections");
  const reader = el("div", "", workspace);
  reader.className = "review-reader";
  if (reviewNotices.length) {
    const notices = el("details", "", reader);
    notices.className = "review-notices cp-disclosure";
    el("summary", `${reviewNotices.length} extraction notice${reviewNotices.length === 1 ? "" : "s"}`, notices);
    const list = el("ul", "", notices);
    for (const notice of reviewNotices)
      el("li", text(notice), list);
  }
  const sections = [];
  let current = 0;
  let sectionSelect;
  function select(index) {
    if (sectionSelect)
      sectionSelect.selectedIndex = index;
    if (index !== current) {
      sections[current].offset = scroll.scrollTop;
      current = index;
    }
    sections.forEach((item, i) => {
      item.panel.hidden = i !== index;
      item.button.tabIndex = i === index ? 0 : -1;
      item.button.setAttribute("aria-selected", String(i === index));
    });
    scroll.scrollTop = sections[index].offset;
  }
  function section(label, count) {
    const index = sections.length, button = el("button", label, nav);
    button.type = "button";
    button.id = `card-review-${instance}-tab-${index}`;
    button.setAttribute("role", "tab");
    button.prepend(reviewIcon(label));
    if (count !== undefined) {
      button.setAttribute("aria-label", `${label} · ${count}`);
      el("span", String(count), button).className = "review-tab-count";
    }
    const panel = el("section", "", reader);
    panel.className = "review-section";
    panel.id = `card-review-${instance}-panel-${index}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    panel.tabIndex = 0;
    button.setAttribute("aria-controls", panel.id);
    button.onclick = () => select(index);
    sections.push({ button, panel, offset: 0 });
    return panel;
  }
  function field(parent, label, value, formatCreatorNotes = false) {
    const block = el("div", "", parent);
    block.className = "review-field";
    el("h3", label, block);
    const content = text(value);
    if (formatCreatorNotes && hasPageMarkup(content)) {
      const source = sourceIds.find((site) => site === card.source) ?? "janitor";
      const base = sourcePageUrl(card.sourceUrl, source) ?? "https://" + sourceHosts[source] + "/";
      const body = el("div", "", block);
      body.className = "page-content";
      responsive.render(body, () => appendPageContent(body, content, base, source));
    } else
      el("div", content || "Empty in source.", block).className = "review-text";
  }
  const details = section("Details");
  el("h3", "Character details", details);
  field(details, "Description", c.description);
  for (const [label, key] of [["Personality", "personality"], ["Scenario", "scenario"]])
    if (text(c[key]).trim())
      field(details, label, c[key]);
  if (c.tags?.length) {
    const tags = el("div", "", details);
    tags.className = "review-tags";
    tags.setAttribute("aria-label", "Character tags");
    for (const tag of c.tags)
      el("span", text(tag), tags);
  }
  const additionalFields = [["Creator notes", "creatorNotes"], ["Example dialogue", "exampleMessages"], ["System prompt", "systemPrompt"], ["Post-history instructions", "postHistoryInstructions"]].filter(([, key]) => text(c[key]).trim());
  if (additionalFields.length) {
    const additional = el("details", "", details);
    additional.className = "review-additional cp-disclosure";
    el("summary", "Additional details", additional);
    additional.ontoggle = () => {
      if (!additional.open)
        return;
      additional.ontoggle = null;
      for (const [label, key] of additionalFields)
        field(additional, label, c[key], key === "creatorNotes");
    };
  }
  const greetingPanel = section("Greetings", greetings.length);
  el("h3", "Greetings", greetingPanel);
  const greetingAnchor = el("div", "", greetingPanel);
  greetingAnchor.className = "review-greeting-anchor";
  greetingAnchor.setAttribute("aria-hidden", "true");
  createGreetingPager(greetingPanel, greetings.map((html, i) => ({ html, title: i === 0 ? "First greeting" : `Alternate greeting ${i}` })), (field, value) => {
    el("div", value, field).className = "review-text";
  }, scroll, greetingAnchor, root);
  const lore = section("Lorebooks", books.length), selected = new Set, checks = [];
  const loreHeading = el("div", "", lore);
  loreHeading.className = "review-section-title";
  el("h3", "Lorebooks", loreHeading);
  const summary = el("span", "", loreHeading);
  summary.className = "review-selection";
  summary.setAttribute("aria-live", "polite");
  const loreRecoveryHost = el("div", "", lore);
  loreRecoveryHost.className = "review-recovery-host";
  createLoreRetrievalSummary(loreRecoveryHost, card);
  let cleanup;
  const updateSelection = () => {
    const compiled = card.source === "janitor-native" && (!card.receipt || card.receipt.status === "failed" || card.receipt.loreLayout === "single-book-v1");
    const count = compiled ? selected.size ? 1 : 0 : books.filter((book) => book.kind !== "raw").length + (cleanup?.count || 0);
    const entryCount = (cleanup?.selectedCount || 0) + books.filter((book) => selected.has(book.id) && (!cleanup || book.kind !== "raw")).reduce((sum, book) => sum + Object.values(book.worldInfo?.entries || {}).length, 0);
    summary.textContent = compiled ? `${entryCount} ${entryCount === 1 ? "entry" : "entries"} selected · ${count} lorebook${count === 1 ? "" : "s"}` : `${selected.size} selected`;
    if (cleanup || compiled) {
      const tab = sections.find((section) => section.panel === lore).button;
      tab.setAttribute("aria-label", `Lorebooks · ${count}`);
      const badge = tab.querySelector(".review-tab-count");
      if (badge)
        badge.textContent = String(count);
    }
  };
  if (!books.length) {
    summary.hidden = true;
    const empty = el("div", "", lore);
    empty.className = "review-empty";
    el("h3", "No lorebooks retrieved", empty);
    el("p", "Choose Save card to add the character and its greetings.", empty);
  } else {
    el("p", card.source === "janitor-native" && (!card.receipt || card.receipt.status === "failed" || card.receipt.loreLayout === "single-book-v1") ? `Selected entries will be saved in one lorebook named “${text(card.character.name)}”.` : "Choose what to attach to this card.", lore).className = "muted";
    const savedSelection = card.reviewDraft ? new Set(card.reviewDraft.selected) : Array.isArray(card.receipt?.selectedBooks) ? new Set(card.receipt.selectedBooks) : null;
    const editable = card.source === "janitor-native" && (!card.receipt || card.receipt.status === "failed") && books.some((book) => book.kind === "raw");
    if (editable) {
      try {
        cleanup = createLoreCleanup(lore, card, selected, updateSelection);
      } catch (error) {
        el("p", error.message, lore).className = "muted";
      }
    }
    for (const book of books) {
      if (cleanup && book.kind === "raw")
        continue;
      const rows = Object.values(book.worldInfo?.entries || {}), item = el("article", "", lore);
      item.className = "review-book";
      const label = el("label", "", item);
      label.className = "check review-book-choice";
      const check = el("input", "", label);
      check.type = "checkbox";
      checks.push(check);
      check.checked = savedSelection ? savedSelection.has(book.id) || !!card.reviewDraft && !card.reviewDraft.bookIds.includes(book.id) : true;
      if (check.checked)
        selected.add(book.id);
      const caption = el("span", "", label);
      el("strong", text(book.name) || "Untitled lorebook", caption);
      el("span", `${rows.length} entr${rows.length === 1 ? "y" : "ies"}`, caption).className = "review-book-meta";
      check.onchange = () => {
        if (check.checked)
          selected.add(book.id);
        else
          selected.delete(book.id);
        updateSelection();
      };
      const contents = el("details", "", item), toggle = el("summary", "", contents);
      toggle.setAttribute("aria-label", "View entries in " + (text(book.name) || "Untitled lorebook"));
      let populated = false;
      contents.ontoggle = () => {
        if (!contents.open || populated)
          return;
        populated = true;
        for (const [i, entry] of rows.entries()) {
          const entryPanel = el("details", "", contents);
          entryPanel.className = "review-entry";
          const keys = entry.key ?? entry.keys ?? [], disabled = book.kind === "raw" || !!(entry.disable ?? entry.disabled ?? entry.enabled === false);
          el("summary", `${entry.comment || entry.name || `Entry ${i + 1}`}${disabled ? " · Disabled" : ""}`, entryPanel);
          let shown = false;
          entryPanel.ontoggle = () => {
            if (!entryPanel.open || shown)
              return;
            shown = true;
            const keyText = Array.isArray(keys) ? keys.join(", ") : String(keys);
            const suggested = ["raw", "reconstructed"].includes(book.kind) && Array.isArray(entry.extensions?.recovered_lore?.suggestedKeys) && entry.extensions.recovered_lore.suggestedKeys.length > 0;
            el("p", (suggested ? "Suggested keys: " : "Keys: ") + (keyText || "None"), entryPanel).className = "muted";
            el("div", text(entry.content), entryPanel).className = "review-text";
          };
        }
      };
    }
    el("p", "Vectorization stays off for imported entries.", lore).className = "review-footnote";
  }
  updateSelection();
  if (card.source === "janitor-native" || Array.isArray(card.scripts)) {
    const known = Array.isArray(card.scripts), scripts = known ? card.scripts.filter((script) => script && typeof script === "object") : [];
    const panel = section("Scripts", known ? scripts.length : undefined);
    if (scripts.length) {
      createScriptReview(panel, scripts);
    } else {
      el("h3", "Scripts", panel);
      const empty = el("div", "", panel);
      empty.className = "review-empty";
      el("h3", known ? "No scripts attached" : "Script details unavailable", empty);
      el("p", known ? "No script attachments were detected for this card." : "This older extraction did not record attachment types. Extract the card again to refresh its scripts and lorebook counts.", empty);
    }
  }
  sectionSelect = compactSectionPicker(nav, "Review section", sections.map((s) => s.button), select);
  const hasLoreRetrieval = card.loreRetrieval?.version === 1 && Array.isArray(card.loreRetrieval.books) && card.loreRetrieval.books.length > 0;
  select((books.length || hasLoreRetrieval || card.loreRecoveryJob?.status === "running") && ["janitor", "janitor-native"].includes(card.source) ? sections.findIndex((s) => s.panel === lore) : 0);
  const footer = el("footer");
  footer.className = "review-footer";
  const receiptBox = el("div", "", footer);
  receiptBox.className = "status review-status";
  receiptBox.setAttribute("role", "status");
  receiptBox.setAttribute("aria-live", "polite");
  const recoveryHelp = el("p", "Recheck recognizes a finished save or unlocks retry after incomplete items are removed. It never changes or deletes your cards or lorebooks.", footer);
  recoveryHelp.className = "muted";
  recoveryHelp.hidden = true;
  const actions = el("div", "", footer);
  actions.className = "review-actions";
  return { selected, receiptBox, actions, recoveryHelp, loreRecoveryHost, discardActions: confirm, allowDiscard, cleanupPlan: () => cleanup?.plan(), dispose: () => {
    releaseReader();
    responsive.clear();
    cleanup?.dispose();
  }, lock: (locked) => {
    for (const check of checks)
      check.disabled = locked;
    cleanup?.lock(locked);
  } };
}

// extension/src/card-review-style.ts
var cardReviewCss = `
.jar-native.review-popup{
  display:flex;flex-direction:column;padding:0;min-height:0;max-height:min(82dvh,790px);overflow:hidden;
  color:var(--cp-text);background:var(--cp-panel);--review-pink:#f5b5cf;--review-success:var(--cp-success)
}
@media (min-width:601px) and (hover:hover) and (pointer:fine){
  .jar-native.review-popup{height:min(82dvh,790px);max-height:inherit}
  .jar-native.review-popup>.review-toolbar{flex:none}
}
.jar-native .review-toolbar,.jar-native .review-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--cp-raised)}
.jar-native .review-toolbar{position:relative;z-index:4;min-height:49px;padding:2px 16px;border-bottom:1px solid var(--cp-line)}
.jar-native .review-toolbar strong,.jar-native .review-actions .primary{display:inline-flex;align-items:center;gap:8px}
.jar-native .review-toolbar strong{font-size:15px}
.jar-native .review-toolbar svg,.jar-native .review-tabs svg,.jar-native .review-actions svg{width:16px;height:16px;flex:none}
.jar-native .review-toolbar svg{color:var(--cp-accent)}
.jar-native .review-more{border:0}
.jar-native .review-more>summary{display:grid;place-content:center;min-width:44px;min-height:44px;list-style:none;color:var(--cp-muted);letter-spacing:2px}
.jar-native .review-more>summary::-webkit-details-marker,.jar-native .review-book>details>summary::-webkit-details-marker{display:none}
.jar-native .review-menu{position:absolute;right:10px;top:calc(100% - 2px);width:max-content;max-width:calc(100% - 20px);border:1px solid var(--cp-line);border-radius:9px;padding:5px;background:var(--cp-raised);box-shadow:0 6px 20px #0004}
.jar-native .review-menu>div{padding:8px}
.jar-native .review-menu p{margin:4px 0 12px;font-size:13px}
.jar-native .review-menu button{font-size:13px}
.jar-native .review-menu button:last-child,.jar-native .review-menu>button{color:var(--cp-error)}
.jar-native .review-menu>div button+button{margin-inline-start:6px}
.jar-native .review-scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;scroll-behavior:auto;overflow-wrap:anywhere}
.jar-native .review-lore-recovery{margin:10px 0 14px;padding:5px 10px;background:var(--cp-fill);border:1px solid var(--cp-line);border-radius:8px;min-width:0}
.jar-native .review-recovery-row{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.jar-native .review-recovery-row strong{flex:1 1 130px;min-width:0;color:var(--cp-warning);font-size:13px}
.jar-native .review-lore-recovery[data-state=complete] strong{color:var(--review-success)}
.jar-native .review-lore-recovery p{font-size:13px;color:var(--cp-muted);margin:6px 0 8px;overflow-wrap:anywhere}
.jar-native .review-recovery-details{border-top:1px solid var(--cp-line);margin-top:5px;padding-top:4px}
.jar-native .review-lore-recovery button{min-height:44px;max-width:100%;padding:6px 10px;font-size:13px;white-space:normal}
.jar-native .review-lore-recovery .review-recovery-toggle{background:transparent;border-color:transparent;color:var(--cp-muted);padding-inline:6px}
.jar-native .review-header{position:relative;isolation:isolate;display:grid;align-items:center;min-height:clamp(110px,18dvh,160px);overflow:hidden;background:linear-gradient(110deg,#2f2337,#18131e 80%);border-bottom:1px solid var(--cp-line)}
.jar-native .review-header>img{position:absolute;inset:0;z-index:-2;float:none;margin:0;width:100%;height:100%;max-width:none;max-height:none;object-fit:cover;object-position:50% 37%;border-radius:0}
.jar-native .review-header:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#211a2af5 0%,#211a2ad9 34%,#211a2a69 67%,#211a2a36)}
.jar-native .review-heading{width:fit-content;max-width:90%;padding:17px clamp(14px,3cqw,28px);color:#fff5fa;text-shadow:0 1px 5px #160e18}
.jar-native .review-heading h2{color:inherit;font:500 clamp(24px,4.2cqw,38px)/1.15 Georgia,serif;letter-spacing:-.025em;margin:4px 0 6px;overflow-wrap:anywhere}
.jar-native .review-heading .review-eyebrow,.jar-native .review-heading .review-creator{color:var(--review-pink);font-size:12px;font-weight:650;margin:0}
.jar-native .review-heading .review-creator{color:#f5d6e3}
.jar-native .review-attention{color:#ffce95;font-size:13px}
.jar-native .review-notices{border:1px solid #cd965d50;background:var(--cp-fill);border-radius:8px;margin:14px clamp(14px,2.5cqw,24px) 0;padding:0 12px;color:var(--cp-text);font-size:13px}
.jar-native .review-notices summary{font-weight:600}.jar-native .review-notices ul{margin:0 0 9px;padding-inline-start:20px}
.jar-native .review-workspace{display:grid;grid-template-columns:clamp(138px,22%,175px) minmax(0,1fr);min-height:min(260px,37dvh)}
.jar-native .review-tabs{position:sticky;top:0;align-self:start;display:grid;gap:4px;padding:14px 8px}
.jar-native .review-reader{min-width:0;border-inline-start:1px solid var(--cp-line)}
.jar-native .review-tabs button{display:flex;align-items:center;text-align:start;gap:8px;border:0;min-height:40px;padding:8px 10px;color:var(--cp-muted);background:transparent;font-size:13px}
.jar-native .review-tabs button[aria-selected=true]{color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 19%,var(--cp-panel))}
.jar-native .review-tab-count{margin-inline-start:auto;font-size:12px;font-variant-numeric:tabular-nums}
.jar-native .review-section{min-width:0;padding:18px clamp(14px,2.5cqw,24px)}
.jar-native .review-section>h3,.jar-native .review-section-title h3{font-size:19px;line-height:1.35;letter-spacing:-.02em;margin:0}
.jar-native .review-section-title{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.jar-native .review-selection,.jar-native .review-section>.muted,.jar-native .review-footnote{color:var(--cp-muted);font-size:13px}
.jar-native .review-section>.muted{margin:3px 0 12px}
.jar-native .review-footnote{margin:10px 0 0;font-size:12px}
.jar-native .review-field{margin:16px 0}.jar-native .review-field>h3{font-size:13px;color:var(--cp-accent);margin:0 0 5px}
.jar-native .review-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.65}
.jar-native .review-additional{margin-top:16px;padding:0;border:0;border-top:1px solid var(--cp-line)}
.jar-native .review-additional>summary{min-height:44px;padding:11px 2px;cursor:pointer;font-weight:600}
.jar-native .review-tags{display:flex;flex-wrap:wrap;gap:6px}.jar-native .review-tags span{background:var(--cp-fill);border:1px solid var(--cp-line);border-radius:6px;padding:3px 8px;font-size:12px}
.jar-native .review-greeting-anchor{height:0}
.jar-native .review-section .greeting-slide{padding:0 12px}
.jar-native .review-book{position:relative;min-width:0;margin:7px 0 0;border:1px solid var(--cp-line);border-radius:8px;background:var(--cp-fill)}
.jar-native .review-script{padding:14px;overflow-wrap:anywhere}
.jar-native .review-script-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.jar-native .review-script-caption{min-width:0;flex:1 1 140px}.jar-native .review-script-caption strong{display:block;font-size:14px}
.jar-native .review-script-status{display:block;margin-top:3px;font-size:12px;color:var(--cp-muted)}
.jar-native .review-script-status[data-state=retrieved]{color:var(--review-success)}
.jar-native .review-script-download{flex:none;font-size:12px;padding:7px 10px;min-height:40px}
.jar-native .review-script-reason,.jar-native .review-script-meta,.jar-native .review-script-download-status{font-size:12px;color:var(--cp-muted);margin:8px 0 0;overflow-wrap:anywhere}
.jar-native .review-script-source{border:0;border-top:1px solid var(--cp-line);margin:12px 0 0;padding:0}
.jar-native .review-script-source>summary{min-height:40px;padding:10px 0;font-size:12px;color:var(--cp-muted);cursor:pointer}
.jar-native .review-script-code{max-width:100%;max-height:360px;overflow:auto;overscroll-behavior:contain;white-space:pre;overflow-wrap:normal;tab-size:2;margin:10px 0 0;padding:12px;border:1px solid var(--cp-line);border-radius:6px;background:var(--cp-panel);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:1.6}
.jar-native .review-script-code code{font:inherit;white-space:inherit;color:var(--cp-text)}
.jar-native .review-book-choice{display:flex;align-items:center;gap:10px;min-height:53px;margin:0 44px 0 0;padding:8px 0 8px 12px;cursor:pointer}
.jar-native .review-book-choice input{margin:0;width:17px;height:17px;accent-color:var(--cp-accent)}
.jar-native .review-book-choice strong,.jar-native .review-book-meta{display:block;overflow-wrap:anywhere}
.jar-native .review-book-choice strong{font-size:14px}.jar-native .review-book-meta{font-size:12px;color:var(--cp-muted)}
.jar-native .review-book-meta.recovered{color:var(--cp-warning)}
.jar-native .review-book>details{border:0;margin:0;padding:0}
.jar-native .review-book>details>summary{display:grid;place-content:center;list-style:none;position:absolute;inset:0 0 auto auto;width:44px;height:53px;color:var(--cp-muted)}
.jar-native .review-book>details>summary:after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.jar-native .review-book>details[open]>summary:after{transform:rotate(225deg)}
.jar-native .review-entry{padding:0 12px;border:0;border-top:1px solid var(--cp-line)}
.jar-native .review-entry summary{font-size:13px}.jar-native .review-entry .review-text{padding-bottom:12px}
.jar-native .review-empty{padding:16px 0}.jar-native .review-empty h3{font-size:15px}
.jar-native.review-popup>.review-footer{position:static;flex:none;flex-wrap:wrap;min-width:0;gap:8px 12px;margin:0;padding:10px 16px max(10px,env(safe-area-inset-bottom,0px));border-top:1px solid var(--cp-line);background:var(--cp-raised)}
.jar-native .review-status.status{flex:1 1 9em;min-width:0;max-height:15dvh;overflow:auto;margin:0;padding:0;border:0;background:transparent;color:var(--cp-muted);font-size:13px}
.jar-native .review-status:is([data-state=ready],[data-state=done]){color:var(--review-success)}
.jar-native .review-status:is([data-state=failed],[data-state=partial],[data-state=interrupted],[data-state=incomplete]){color:var(--cp-warning)}
.jar-native .review-status:before{content:"";display:inline-block;width:6px;height:6px;vertical-align:middle;margin-inline-end:7px;border-radius:50%;background:currentColor}
.jar-native .review-footer>.muted{flex-basis:100%;margin:0;max-height:12dvh;overflow:auto;font-size:12px}
.jar-native .review-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:0;margin-inline-start:auto}
.jar-native .review-actions button{padding:8px 14px;font-size:13px}
.jar-native .review-actions .primary{order:2}
@container cardreader (max-width:600px){
  .jar-native .review-workspace{display:block;min-height:min(230px,35dvh)}
  .jar-native .review-tabs{display:none}
  .jar-native .review-workspace>.section-picker{margin:0;padding:7px 12px;border-bottom:1px solid var(--cp-line);background:var(--cp-raised)}
  .jar-native .review-reader{border:0}
  .jar-native .review-notices{margin-inline:12px}
  .jar-native .review-section{padding:14px 12px}
  .jar-native .review-greeting-anchor{position:relative;top:-58px}
  .jar-native .review-toolbar,.jar-native.review-popup>.review-footer{padding-inline:12px}
  .jar-native .review-actions{gap:5px}.jar-native .review-actions button{padding-inline:10px}
}

.jar-native .review-cleanup{margin:14px 0 18px}
.jar-native .cleanup-heading,.jar-native .cleanup-view,.jar-native .cleanup-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.jar-native .cleanup-heading{justify-content:space-between}.jar-native .cleanup-heading h3{margin:0;font-size:17px}
.jar-native .cleanup-view{margin:12px 0}.jar-native .cleanup-view button{flex:1;font-size:13px}
.jar-native .cleanup-view button[aria-pressed=true]{color:var(--cp-text);background:color-mix(in srgb,var(--cp-accent) 19%,var(--cp-panel))}
.jar-native .cleanup-book-top{display:flex;gap:10px;align-items:center;padding:0 12px}
.jar-native .cleanup-book-top>input{flex:none;width:17px;height:17px;accent-color:var(--cp-accent)}
.jar-native .cleanup-toggle{flex:1;min-width:0;text-align:start;border:0;background:transparent;padding:11px 0;white-space:normal;overflow-wrap:anywhere}
.jar-native .cleanup-toggle strong{display:block;font-size:14px}
.jar-native .cleanup-key-chips{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}.jar-native .cleanup-key-chip{font-size:11px;line-height:1.4;padding:3px 7px;border-radius:5px;background:var(--cp-fill);color:var(--cp-muted)}
.jar-native .cleanup-key-empty,.jar-native .cleanup-activation-note{display:block;font-size:11px;color:var(--cp-muted);margin-top:5px}
.jar-native .cleanup-review-reason{font-size:12px;color:var(--cp-warning);margin:0;padding:0 12px 10px 39px;overflow-wrap:anywhere}.jar-native .cleanup-review-reasons{font-size:12px;color:var(--cp-muted);padding-left:20px}
.jar-native .cleanup-editor{border-top:1px solid var(--cp-line);padding:12px}
.jar-native .cleanup-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.jar-native .cleanup-editor label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--cp-muted);min-width:0}
.jar-native .cleanup-editor input,.jar-native .cleanup-editor select{width:100%;min-width:0;font-size:14px}
.jar-native .cleanup-passage{padding:0;border:0;border-top:1px solid var(--cp-line);margin-top:12px}
.jar-native .cleanup-passage>summary{min-height:44px;padding:10px 0;font-size:12px;color:var(--cp-muted)}
.jar-native .cleanup-original{background:var(--cp-fill);border-radius:6px;padding:10px;margin:5px 0 12px;font-size:13px}
.jar-native .cleanup-actions{justify-content:flex-end;margin-top:12px}
.jar-native .cleanup-status,.jar-native .cleanup-integrity{font-size:12px;color:var(--cp-muted)}
.jar-native .cleanup-status:empty{display:none}.jar-native .cleanup-integrity{margin:12px 0 0}
@container cardreader (max-width:600px){.jar-native .cleanup-fields{grid-template-columns:1fr}.jar-native .cleanup-editor input,.jar-native .cleanup-editor select{font-size:16px;min-height:44px}}
`;

// extension/src/browser-filters.ts
function createFiltersPanel(root, actions) {
  const el = (tag, text = "", parent = root) => {
    const n = document.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
  };
  let excluded = [], includeNsfw = false, ready = false, saving = false, revision = 0, savedRevision = 0, dead = false;
  el("h2", "Browsing preferences");
  el("p", "Your content filters and excluded tags apply to all sites and save automatically to your Lumiverse account.").className = "muted";
  const status = el("p", "Loading filters…");
  status.className = "filter-save-status";
  status.setAttribute("role", "status");
  const retry = el("button", "Retry");
  retry.type = "button";
  retry.hidden = true;
  retry.onclick = () => ready ? void persist() : actions.retryLoad();
  const controls = el("fieldset");
  controls.className = "filter-controls";
  controls.disabled = true;
  el("legend", "Content", controls);
  const content = el("label", "", controls);
  content.className = "check content-setting";
  const nsfw = el("input", "", content);
  nsfw.type = "checkbox";
  nsfw.setAttribute("role", "switch");
  el("span", "Show NSFW cards", content);
  el("p", "Include cards marked NSFW. This filter relies on site ratings, so unrated or mislabeled content may still appear.", controls).className = "muted";
  nsfw.onchange = () => {
    includeNsfw = nsfw.checked;
    revision++;
    actions.changed([...excluded], includeNsfw);
    persist();
  };
  el("h3", "Excluded tags", controls);
  const chips = el("div", "", controls);
  chips.className = "excluded-tags";
  chips.setAttribute("aria-label", "Excluded tags");
  const form = el("form", "", controls);
  form.className = "filter-add";
  const label = el("label", "Add excluded tags", form), input = el("input", "", label);
  input.type = "search";
  input.placeholder = "Enter tags, separated by commas";
  input.maxLength = 2000;
  const add = el("button", "Exclude", form);
  add.type = "submit";
  add.className = "primary";
  const message = el("p", "", controls);
  message.className = "muted";
  message.setAttribute("role", "status");
  const help = el("details", "", controls);
  help.className = "cp-disclosure";
  el("summary", "How tag matching works", help);
  el("p", "Tags match whole words or phrases, ignoring case, emoji, spaces, hyphens and underscores. For example, “male” won’t hide “female.” Selecting an excluded tag in Browse allows just that tag for the current search.", help).className = "muted";
  function update(next) {
    try {
      excluded = validateExcludedTags(next);
      revision++;
      actions.changed([...excluded], includeNsfw);
      render();
      persist();
    } catch (e) {
      message.textContent = e.message;
    }
  }
  function remove(key) {
    update(excluded.filter((t) => tagKey(t) !== key));
  }
  function render() {
    chips.replaceChildren();
    if (!excluded.length)
      el("p", "No tags excluded.", chips).className = "muted";
    for (const tag of excluded) {
      const b = el("button", tag + " ×", chips);
      b.type = "button";
      b.className = "tag-chip";
      b.setAttribute("aria-label", "Allow " + tag);
      b.onclick = () => remove(tagKey(tag));
    }
  }
  async function persist() {
    if (saving || !ready || dead)
      return;
    saving = true;
    retry.hidden = true;
    try {
      let changed = false;
      while (savedRevision !== revision && !dead) {
        const current = revision, snapshot = [...excluded];
        status.textContent = "Saving…";
        await actions.save(snapshot, includeNsfw);
        savedRevision = current;
        changed = true;
      }
      if (!dead) {
        status.textContent = "Saved";
        if (changed)
          actions.saved?.();
      }
    } catch {
      if (!dead) {
        status.textContent = "Changes apply here, but could not be saved. Retry before closing.";
        retry.hidden = false;
      }
    } finally {
      saving = false;
    }
  }
  input.oninput = () => {
    message.textContent = "";
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const raw = input.value.split(/[,\n]+/).map((t) => t.trim()).filter(Boolean);
    if (!raw.length)
      return;
    try {
      const tags = validateExcludedTags(raw);
      input.value = "";
      message.textContent = "";
      update([...excluded, ...tags]);
    } catch (e) {
      message.textContent = e.message;
    }
  };
  return {
    load(value, showNsfw = false) {
      excluded = validateExcludedTags(value);
      includeNsfw = showNsfw === true;
      nsfw.checked = includeNsfw;
      ready = true;
      controls.disabled = false;
      status.textContent = "";
      retry.hidden = true;
      actions.changed([...excluded], includeNsfw);
      render();
    },
    loadError() {
      status.textContent = "Could not load your saved filters. Retry to start browsing.";
      retry.hidden = false;
    },
    dispose() {
      dead = true;
    }
  };
}

// extension/shared/accounts.ts
var accountSources = ["janitor", "chub", "saucepan", "datacat"];

// extension/src/account-panel.ts
function signInError(message) {
  if (/(?:^|\s)(?:page\.)?(?:goto|screenshot|evaluate|waitForTimeout):|NS_BINDING_ABORTED|net::ERR_|Call log:|Target page, context or browser has been closed/i.test(message)) {
    return "Sign-in was interrupted. Check your account status and try again if you’re still signed out.";
  }
  if (/browserType\.launch|launchPersistentContext|Failed to launch browser/i.test(message)) {
    return "The browser couldn’t open. Check Browser integration in Settings and try again.";
  }
  return message;
}
function accountErrorMessage(message) {
  return message.replace(/\bCard\s+Pulls\b/gi, "Character Browser").replace(/(Log in again|Check your account|(?:Log|Sign) in to (?:JanitorAI|Chub\.ai|Saucepan|Datacat)(?: again)?) (?:in|from) Character Browser settings/gi, "$1 using the site's account status on Browse").replace("Open Character Browser settings to log in to JanitorAI or verify access on your Lumiverse PC", "Open the JanitorAI account status on Browse to sign in or verify access").replace("Add the client ID Datacat approved for Character Browser in Settings first", "Open the Datacat account status on Browse and enter your approved client ID first").replace(/\b(Log|log) in\b/g, (_, verb) => verb === "Log" ? "Sign in" : "sign in");
}
function createAccountIndicator(host, dropdown, showSite, onClose) {
  const badge = document.createElement("button"), text = document.createElement("span");
  badge.type = "button";
  badge.className = "source-account-status";
  dropdown.id = "pulls-account-dropdown";
  dropdown.className = "account-dropdown";
  dropdown.hidden = true;
  dropdown.setAttribute("role", "region");
  badge.setAttribute("aria-controls", dropdown.id);
  badge.setAttribute("aria-expanded", "false");
  text.setAttribute("role", "status");
  text.setAttribute("aria-atomic", "true");
  badge.append(text);
  host.append(badge);
  const statuses = new Map;
  let source = "janitor", checking = true, needsLease = false, challenged = false, lease = "", browserRequired = false;
  let pressedInside = false;
  const inside = (event) => event.composedPath().some((node) => node === badge || node === dropdown);
  function pointerStart(event) {
    pressedInside = inside(event);
  }
  function pointerCancel() {
    pressedInside = false;
  }
  function outside(event) {
    const beganInside = pressedInside;
    pressedInside = false;
    if (inside(event) || beganInside)
      return;
    const navigation = event.composedPath().some((node) => node?.matches?.(".site-switcher,.workspace-tabs"));
    if (!navigation) {
      event.preventDefault();
      event.stopPropagation();
    }
    close();
  }
  function keyboardOutside(event) {
    if (event.key === "Tab" && !inside(event))
      close();
  }
  function escape(event) {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing)
      return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  }
  function open() {
    if (!dropdown.hidden)
      return;
    dropdown.setAttribute("aria-label", sourceName(source) + " account");
    dropdown.hidden = false;
    dropdown.scrollTop = 0;
    badge.setAttribute("aria-expanded", "true");
    host.ownerDocument.addEventListener("pointerdown", pointerStart, true);
    host.ownerDocument.addEventListener("pointercancel", pointerCancel, true);
    host.ownerDocument.addEventListener("click", outside, true);
    host.ownerDocument.addEventListener("keyup", keyboardOutside, true);
    showSite(source);
  }
  function close(focus = false) {
    if (dropdown.hidden)
      return;
    host.ownerDocument.removeEventListener("pointerdown", pointerStart, true);
    host.ownerDocument.removeEventListener("pointercancel", pointerCancel, true);
    host.ownerDocument.removeEventListener("click", outside, true);
    host.ownerDocument.removeEventListener("keyup", keyboardOutside, true);
    pressedInside = false;
    dropdown.hidden = true;
    badge.setAttribute("aria-expanded", "false");
    onClose();
    if (focus)
      badge.focus({ preventScroll: true });
  }
  badge.onclick = () => dropdown.hidden ? open() : close();
  badge.onkeydown = (event) => {
    if (!dropdown.hidden)
      escape(event);
  };
  dropdown.onkeydown = escape;
  function render() {
    const state = statuses.get(source)?.state;
    let label = checking ? "Checking…" : "Unknown", tone = "neutral";
    if (state === "signed_out" || state === "guest") {
      label = "Signed out";
      tone = "danger";
    } else if (state === "expired") {
      label = "Sign in again";
      tone = "warning";
    } else if (state === "verification_required" || source === "datacat" && (challenged || state === "signed_in" && needsLease)) {
      label = source === "datacat" ? "Verify downloads" : "Verify account";
      tone = "warning";
    } else if (state === "signed_in") {
      label = "Signed in";
      tone = "success";
    }
    if (source === "janitor" && browserRequired) {
      label = "Browser needed";
      tone = "neutral";
    }
    const description = label + " · " + sourceName(source) + " account options";
    if (badge.title !== description) {
      badge.title = description;
      badge.setAttribute("aria-label", description);
      if (text.textContent !== label)
        text.textContent = label;
      badge.dataset.tone = tone;
    }
  }
  render();
  return {
    open,
    close,
    isOpen: () => !dropdown.hidden,
    browserRequired(value) {
      browserRequired = value;
      render();
    },
    dispose() {
      close();
      badge.onclick = null;
      badge.onkeydown = null;
      dropdown.onkeydown = null;
    },
    select(site) {
      if (site !== source)
        close();
      source = site;
      render();
    },
    show(accounts) {
      checking = false;
      for (const account of accounts)
        statuses.set(account.source, account);
      render();
    },
    unavailable() {
      checking = false;
      statuses.clear();
      render();
    },
    leaseNeeded(value, expiry) {
      if (expiry && expiry !== lease && !value)
        challenged = false;
      lease = expiry;
      needsLease = value;
      render();
    },
    challenge(value) {
      challenged = value;
      render();
    }
  };
}
function createAccountPanel(root, actions, sources = accountSources) {
  const el = (tag, text, parent) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const heading = el("div", "", root);
  heading.className = "results-header";
  const identity = el("div", "", heading);
  identity.className = "dropdown-account-heading";
  const siteName = el("strong", "", identity);
  const check = el("button", "Check all accounts", heading);
  check.type = "button";
  const feedback = el("div", "", root);
  const notice = el("p", "", feedback);
  notice.className = "muted";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  const waiting = el("div", "", feedback);
  waiting.hidden = true;
  const waitText = el("span", "", waiting);
  waitText.setAttribute("role", "status");
  const cancelWait = el("button", "Cancel request", waiting);
  cancelWait.type = "button";
  cancelWait.onclick = () => actions.cancelWaiting?.();
  let canOpenDesktop = false, busy = false, dead = false, checking = null;
  const cards = new Map;
  function renderButtons(source) {
    const card = cards.get(source);
    const state = card.box.dataset.state, signedIn = state === "signed_in";
    const label = signedIn ? "Signed in" : state === "expired" ? "Sign in again" : state === "verification_required" ? "Verify account" : "Sign in";
    const loginText = card.action?.kind === "login" ? card.queued ? "Sign-in queued…" : "Opening sign-in…" : label;
    if (card.button.textContent !== loginText)
      card.button.textContent = loginText;
    card.button.setAttribute("aria-label", card.action?.kind === "login" ? card.button.textContent : state === "verification_required" ? "Verify account on " + sourceName(source) : label + " to " + sourceName(source));
    card.button.disabled = signedIn || !!card.action || source === "chub" && linking;
    card.desktop.hidden = !canOpenDesktop || source === "datacat" || signedIn;
    card.desktop.disabled = !card.desktop.hidden && card.button.disabled;
    if (card.logout) {
      card.logout.hidden = state === "signed_out" && card.action?.kind !== "logout";
      card.logout.disabled = !!card.action || source === "chub" && linking;
      const logoutText = card.action?.kind === "logout" ? card.queued ? "Sign-out queued…" : "Signing out…" : "Sign out";
      if (card.logout.textContent !== logoutText)
        card.logout.textContent = logoutText;
    }
  }
  function renderCheck() {
    check.disabled = busy || !!checking;
    const label = checking === "queued" ? "Check queued…" : checking === "running" ? "Checking accounts…" : "Check all accounts";
    if (check.textContent !== label)
      check.textContent = label;
  }
  const run = async (action) => {
    notice.hidden = true;
    try {
      await action();
    } catch (e) {
      if (!dead) {
        notice.hidden = false;
        notice.textContent = e.message;
      }
    }
  };
  function press(source, kind, handler) {
    const card = cards.get(source);
    if (card.action)
      return;
    const pressed = { kind, source };
    card.action = pressed;
    renderButtons(source);
    run(async () => {
      try {
        await handler();
      } finally {
        if (!dead && card.action === pressed) {
          card.action = undefined;
          renderButtons(source);
        }
      }
    });
  }
  check.onclick = () => {
    if (!busy)
      run(actions.check);
  };
  for (const source of sources) {
    const status = el("span", "Not checked yet", identity);
    status.className = "account-state";
    status.setAttribute("role", "status");
    status.hidden = true;
    const box = el("div", "", root);
    box.className = "account-card";
    box.dataset.source = source;
    box.hidden = true;
    const time = el("p", "", box);
    time.className = "muted";
    const button = el("button", "Sign in", box);
    button.type = "button";
    button.className = "account-login primary";
    button.setAttribute("aria-label", "Sign in to " + sourceName(source));
    button.onclick = () => {
      if (!button.disabled)
        press(source, "login", () => actions.login(source));
    };
    const signOut = actions.signOut;
    const desktop = el("button", "Sign in on the Lumiverse computer", box);
    desktop.type = "button";
    desktop.hidden = true;
    desktop.className = "account-desktop-login";
    desktop.title = "Open a separate browser window on the computer running Lumiverse.";
    desktop.onclick = () => {
      if (!desktop.hidden && !desktop.disabled)
        press(source, "login", () => actions.login(source, true));
    };
    const card = { box, status, time, button, desktop, logout: signOut ? el("button", "Sign out", box) : undefined };
    cards.set(source, card);
    const logout = card.logout;
    if (signOut && logout) {
      logout.type = "button";
      logout.setAttribute("aria-label", "Sign out of " + sourceName(source));
      logout.onclick = () => {
        if (!logout.disabled)
          press(source, "logout", () => signOut(source));
      };
    }
  }
  let linking = false, connect, tokenField, chubOptions;
  function clearToken() {
    if (tokenField)
      tokenField.value = "";
    if (chubOptions)
      chubOptions.open = false;
  }
  if (actions.linkChub) {
    const linkChub = actions.linkChub;
    const details = el("details", "", cards.get("chub").box);
    details.className = "cp-disclosure";
    chubOptions = details;
    el("summary", "Sign in another way?", details);
    el("p", "Sign in to Chub.ai in your browser. Copy an access token from the Tokens page and paste it below.", details);
    const link = el("a", "Open Chub.ai’s Tokens page ↗", details);
    link.className = "account-token-link";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    wireSourceLink(link, "chub", "https://chub.ai/my_stages?active=tokens", "Copy this address to open Chub.ai in your browser.");
    const form = el("form", "", details), input = el("input", "", el("label", "Chub.ai access token", form));
    tokenField = input;
    input.required = true;
    input.type = "password";
    input.autocomplete = "off";
    input.maxLength = 4096;
    input.spellcheck = false;
    const submit = el("button", "Connect Chub.ai account", form);
    connect = submit;
    submit.type = "submit";
    const result = el("p", "", form);
    result.setAttribute("role", "status");
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (busy || linking || !input.value.trim())
        return;
      linking = true;
      submit.disabled = true;
      submit.textContent = "Connecting…";
      const token = input.value.trim();
      input.value = "";
      renderButtons("chub");
      result.textContent = "Checking the Chub.ai account…";
      try {
        await linkChub(token);
        if (!dead) {
          result.textContent = "Chub.ai account connected.";
          details.open = false;
        }
      } catch (error) {
        if (!dead)
          result.textContent = error.message;
      } finally {
        linking = false;
        if (!dead) {
          submit.disabled = busy;
          submit.textContent = "Connect Chub.ai account";
          renderButtons("chub");
        }
      }
    };
  }
  return {
    clearToken,
    desktopAvailable(value) {
      if (value === canOpenDesktop)
        return;
      canOpenDesktop = value;
      for (const site of cards.keys())
        renderButtons(site);
    },
    feedback,
    datacatBox: cards.get("datacat")?.box,
    select(source) {
      if (source !== "chub")
        clearToken();
      siteName.textContent = sourceName(source);
      for (const [site, card] of cards)
        card.status.hidden = card.box.hidden = site !== source;
    },
    datacatMethod(configured) {
      const button = cards.get("datacat").button;
      button.hidden = configured;
    },
    show(accounts) {
      if (dead || !Array.isArray(accounts))
        return;
      for (const account of accounts) {
        const c = cards.get(account.source);
        if (!c)
          continue;
        const text = account.state === "signed_in" ? account.username ? "Signed in as " + account.username : "Signed in · username unavailable" : account.state === "expired" ? "Session expired. Sign in again." : account.state === "signed_out" ? "Signed out" : account.state === "guest" ? "Guest access" : account.state === "verification_required" ? "Verify your account to continue." : account.state === "error" ? "Could not check account status. Try again." : "Not checked yet";
        c.status.textContent = text;
        c.box.dataset.state = account.state;
        const signedIn = account.state === "signed_in";
        renderButtons(account.source);
        if (account.source === "chub" && chubOptions) {
          chubOptions.hidden = signedIn;
          if (signedIn)
            clearToken();
        }
        c.time.textContent = account.checkedAt > 0 && account.state !== "unknown" ? "Checked " + new Date(account.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      }
    },
    busy(value) {
      busy = value;
      renderCheck();
      if (connect)
        connect.disabled = value || linking;
    },
    checkState(value) {
      checking = value;
      renderCheck();
    },
    action(source, kind, queued = false) {
      const card = cards.get(source);
      card.action = kind ? { source, kind } : undefined;
      card.queued = queued;
      renderButtons(source);
    },
    waiting(action, reason = "") {
      waiting.hidden = !action;
      const message = action ? sourceName(action.source) + (action.kind === "login" ? " sign-in will open " : " will sign out ") + reason + ". " : "";
      if (waitText.textContent !== message)
        waitText.textContent = message;
    },
    error(message) {
      if (!dead) {
        notice.hidden = false;
        notice.textContent = message;
      }
    },
    dispose() {
      dead = true;
      clearToken();
    }
  };
}

// extension/src/datacat-browser-tab.ts
function reserveDatacatTab() {
  let tab = null, navigated = false;
  try {
    tab = window.open("about:blank", "_blank");
    if (tab) {
      tab.opener = null;
      tab.document.title = "Connecting to Datacat";
      const policy = tab.document.createElement("meta");
      policy.name = "referrer";
      policy.content = "no-referrer";
      tab.document.head.append(policy);
      tab.document.body.textContent = "Preparing your Datacat sign-in or verification page. If this page stays blank, return to Lumiverse and use the Open Datacat button.";
      tab.document.body.style.cssText = "font:18px/1.5 system-ui,sans-serif;margin:32px;max-width:640px";
    }
  } catch {
    try {
      tab?.close();
    } catch {}
    tab = null;
  }
  return {
    navigate(value) {
      try {
        const url = new URL(value);
        if (url.origin !== "https://datacat.run" || url.username || url.password || !["/client-link", "/client-verify"].includes(url.pathname))
          throw Error("Invalid Datacat link.");
        if (!tab || tab.closed)
          return false;
        tab.location.replace(url.href);
        navigated = true;
        return true;
      } catch {
        return false;
      }
    },
    closeBlank() {
      if (!navigated)
        try {
          tab?.close();
        } catch {}
    }
  };
}

// extension/src/datacat-account.ts
var datacatAccountCss = `
.jar-native .datacat-connect,.jar-native .datacat-handoff{display:flex;flex-direction:column;gap:10px;min-width:0}
.jar-native .datacat-connect>button,.jar-native .datacat-handoff button{width:100%;min-height:44px;margin:0;align-self:stretch}
.jar-native .datacat-handoff{padding:12px;border:1px solid #b69ae0;border-radius:10px;background:#9470c51a}
.jar-native .datacat-open{display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:48px;width:100%;padding:12px;border:1px solid #c5a6ef;border-radius:9px;background:#7651a5;color:#fff;font:inherit;font-weight:600;line-height:1.4;text-align:center;text-decoration:none;overflow-wrap:anywhere}
.jar-native .datacat-handoff summary{cursor:pointer;font-size:13px;padding:8px 0}
.jar-native .datacat-handoff input{box-sizing:border-box;width:100%;min-width:0;margin:8px 0}
`;
function datacatAccount(host, request, refresh, options = {}) {
  function add(tag, label, parent = host) {
    const node = document.createElement(tag);
    node.textContent = label;
    parent.append(node);
    return node;
  }
  const group = add("div", "");
  group.className = "datacat-connect";
  group.hidden = true;
  const setup = add("details", "", group);
  const setupLabel = add("summary", "Set up Datacat account linking", setup);
  const application = add("a", "Request a Character Browser client ID from Datacat", setup);
  application.href = "https://datacat.run/creatortools/api-access";
  application.target = "_blank";
  application.rel = "noopener noreferrer";
  const form = add("form", "", setup);
  const input = add("input", "", add("label", "Approved Character Browser client ID", form));
  input.required = true;
  input.maxLength = 160;
  input.autocomplete = "off";
  const save = add("button", "Save client ID", form);
  save.type = "submit";
  const begin = add("button", "Link Datacat account", group);
  begin.className = "account-login";
  const verify = add("button", "Verify downloads", group);
  const unlink = add("button", "Disconnect account", group);
  for (const node of [begin, verify, unlink])
    node.type = "button";
  const verification = add("p", "", group);
  verification.className = "datacat-verification";
  const status = add("p", "", group);
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const handoff = add("div", "", group);
  handoff.className = "datacat-handoff";
  handoff.hidden = true;
  add("strong", "Open Datacat to continue", handoff);
  const approval = add("a", "", handoff);
  approval.className = "datacat-open";
  approval.target = "_blank";
  approval.rel = "noopener noreferrer";
  approval.hidden = true;
  const fallback = add("details", "", handoff);
  add("summary", "Link not opening? Copy it to your browser", fallback);
  const address = add("input", "", fallback);
  address.readOnly = true;
  address.setAttribute("aria-label", "Datacat browser link");
  address.onclick = () => address.select();
  const copy = add("button", "Copy link", fallback);
  copy.type = "button";
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      status.textContent = "Link copied. Paste it into Safari or Chrome, complete the step, then return here.";
    } catch {
      address.focus();
      address.select();
      status.textContent = "Select and copy the link above, then paste it into Safari or Chrome.";
    }
  };
  const cancel = add("button", "Cancel request", handoff);
  cancel.type = "button";
  cancel.hidden = true;
  let state = { configured: false, linked: false }, dead = false, working = false;
  let timer, pending = "", expires = 0, checking = false, retries = 0;
  let openingTab = null;
  let expiryTimer;
  function renderVerification() {
    clearTimeout(expiryTimer);
    const until = Date.parse(state.verificationExpiresAt || "");
    const valid = Number.isFinite(until) && until > Date.now() + 5000;
    options.onLeaseNeeded?.(state.pending?.flow === "verification" || state.linked && "verificationExpiresAt" in state && !valid, state.verificationExpiresAt || "");
    if (valid) {
      verification.textContent = "Downloads verified until " + new Date(until).toLocaleString() + ". Datacat sets this expiry; signing in does not make verification permanent.";
      expiryTimer = setTimeout(renderVerification, Math.min(until - Date.now() - 5000, 60000));
    } else {
      verification.textContent = Number.isFinite(until) ? "Download verification expired. Use Verify downloads when prompted." + (state.linked ? " Your account is still linked." : "") : "No active download verification. Use Verify downloads when Datacat requests a security check.";
      if (Number.isFinite(until) && status.textContent?.startsWith("Downloads verified."))
        status.textContent = "";
    }
    verification.hidden = !state.configured;
  }
  function render() {
    setup.hidden = !!options.verificationOnly || state.linked || !!state.official || !!pending;
    setupLabel.textContent = state.configured ? "Change client ID" : "Set up Datacat account linking";
    begin.hidden = !!options.verificationOnly || !state.configured || !!pending;
    begin.textContent = state.linked ? state.accountState === "linked_anonymous" ? "Guest connected" : "Signed in" : "Link Datacat account";
    verify.hidden = !state.configured && !state.official || !!pending;
    unlink.hidden = !!options.separateSignOut || !!options.verificationOnly || !state.linked || !!pending;
    for (const btn of [save, begin, verify, unlink])
      btn.disabled = working || !!pending;
    if (state.linked)
      begin.disabled = true;
    handoff.hidden = cancel.hidden = approval.hidden = !pending;
    renderVerification();
  }
  function clear() {
    clearTimeout(timer);
    pending = "";
    expires = 0;
    retries = 0;
    approval.removeAttribute("href");
    address.value = "";
    fallback.open = false;
    render();
  }
  function show(value) {
    if (dead || !value)
      return;
    state = value;
    group.hidden = false;
    render();
    if (value.pending && !working && pending !== value.pending.id) {
      try {
        adopt(value.pending);
        status.textContent = "Resuming your Datacat request. Complete the browser step, or wait while the result is checked.";
      } catch (error) {
        status.textContent = error.message;
      }
    }
  }
  async function run(action) {
    if (dead || working)
      return;
    working = true;
    render();
    try {
      await action();
    } catch (error) {
      if (!dead)
        status.textContent = error.message;
    } finally {
      working = false;
      if (!dead)
        render();
    }
  }
  async function poll(id) {
    if (dead || pending !== id || checking)
      return;
    if (expires && Date.now() >= expires) {
      clear();
      status.textContent = "This Datacat link expired. Start a new request.";
      return;
    }
    checking = true;
    try {
      const result = await request("poll", { id });
      if (dead || id !== pending)
        return;
      if (result.pending) {
        retries = 0;
        timer = setTimeout(() => void poll(id), Math.max(1000, result.interval || 3000));
        return;
      }
      clear();
      if (result.verificationExpiresAt)
        state = { ...state, verificationExpiresAt: result.verificationExpiresAt };
      status.textContent = result.verified ? "Downloads verified. Retry Extract." : result.account?.state === "guest" ? "Guest access connected." : "Account linked.";
      renderVerification();
      options.onAccessChanged?.();
      await refresh();
      if (result.verified && !dead)
        options.onVerified?.();
    } catch (error) {
      if (!dead && pending === id) {
        if (error?.retryable) {
          const delay = Math.min(30000, 3000 * 2 ** Math.min(retries++, 4));
          status.textContent = "Connection interrupted. Your Datacat link is still available; checking again shortly.";
          timer = setTimeout(() => void poll(id), delay);
        } else {
          clear();
          status.textContent = error.message;
        }
      }
    } finally {
      checking = false;
    }
  }
  function adopt(result) {
    const link = new URL(result.url);
    const pathname = result.flow !== "verification" ? "/client-link" : "/client-verify";
    if (!["account", "guest", "verification"].includes(result.flow) || link.origin !== "https://datacat.run" || link.username || link.password || link.pathname !== pathname)
      throw Error("Invalid Datacat link.");
    clearTimeout(timer);
    pending = result.id;
    expires = result.expires || 0;
    retries = 0;
    approval.href = link.href;
    approval.textContent = result.flow === "guest" ? "Open Datacat guest access" : result.flow === "account" ? "Continue to Datacat sign-in" : "Open Datacat security check";
    address.value = link.href;
    render();
    timer = setTimeout(() => void poll(result.id), Math.max(1000, result.interval || 3000));
  }
  function start(flow) {
    if (dead || working)
      return Promise.resolve();
    if (pending) {
      handoff.scrollIntoView?.({ block: "nearest" });
      approval.focus();
      return Promise.resolve();
    }
    const tab = reserveDatacatTab();
    openingTab = tab;
    return run(async () => {
      try {
        status.textContent = "Preparing your Datacat link…";
        status.scrollIntoView?.({ block: "nearest" });
        const result = await request(flow);
        if (dead)
          return;
        adopt({ ...result, flow: result.flow || flow });
        const opened = tab.navigate(approval.href);
        status.textContent = opened ? "Datacat opened in a new browser tab. Finish there, then return to Lumiverse. This request will resume if you reload." : "Your browser did not open the new tab. Tap the highlighted Open Datacat button below, then return here when finished.";
        if (!opened) {
          handoff.scrollIntoView?.({ block: "nearest" });
          approval.focus({ preventScroll: true });
        }
      } finally {
        tab.closeBlank();
        if (openingTab === tab)
          openingTab = null;
      }
    });
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      const value = await request("configure", { clientId: input.value });
      if (dead)
        return;
      input.value = "";
      setup.open = false;
      show(value);
      status.textContent = "Client ID saved.";
      options.onAccessChanged?.();
      await refresh();
    });
  };
  begin.onclick = () => void start("account");
  verify.onclick = () => void start("verification");
  unlink.onclick = () => void run(async () => {
    const value = await request("disconnect");
    if (dead)
      return;
    show(value);
    status.textContent = "Account disconnected.";
    options.onAccessChanged?.();
    await refresh();
  });
  cancel.onclick = () => {
    const id = pending;
    if (!id)
      return;
    run(async () => {
      await request("cancel", { id });
      if (dead || pending !== id)
        return;
      clear();
      status.textContent = "Canceled.";
      await refresh();
    });
  };
  const resume = () => {
    if (document.hidden || dead)
      return;
    renderVerification();
    if (pending && !checking) {
      clearTimeout(timer);
      poll(pending);
    } else if (!pending && !working)
      refresh().catch(() => {});
  };
  document.addEventListener("visibilitychange", resume);
  return { show, reset() {
    state = { configured: state.configured, official: state.official, hosted: state.hosted, linked: false };
    clear();
    status.textContent = "";
  }, linked: () => state.linked, hosted: () => !!state.hosted || !!state.official || state.linked, verify: () => start("verification"), dispose() {
    dead = true;
    openingTab?.closeBlank();
    clearTimeout(timer);
    clearTimeout(expiryTimer);
    document.removeEventListener("visibilitychange", resume);
    group.remove();
  } };
}

// extension/src/datacat-verification.ts
function createDatacatVerification(ctx, actions) {
  const modal = ctx.ui.showModal({ title: "Datacat verification required", width: 520, maxHeight: 760, persistent: true });
  const body = document.createElement("div");
  body.className = "jar-native verification-panel";
  modal.root.append(body);
  const explanation = document.createElement("p");
  explanation.textContent = "Datacat needs a security check before this card can be extracted. Press Verify downloads, complete the check in the new tab, then return here. This card will retry automatically and save directly to Lumiverse with its retrieved lorebooks when the download succeeds.";
  body.append(explanation);
  let closed = false, retrying = false, verified = false;
  const controls = document.createElement("div");
  body.append(controls);
  const message = document.createElement("p");
  message.setAttribute("role", "status");
  body.append(message);
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry extraction";
  retry.hidden = true;
  body.append(retry);
  async function resume() {
    if (closed || retrying || !verified)
      return;
    retrying = true;
    retry.disabled = true;
    message.textContent = "Verified. Retrying this card…";
    try {
      await actions.retry();
      if (!closed)
        modal.dismiss();
    } catch (error) {
      if (!closed) {
        message.textContent = error.message;
        retry.hidden = false;
      }
    } finally {
      retrying = false;
      retry.disabled = false;
    }
  }
  const panel = datacatAccount(controls, actions.request, actions.refresh, { verificationOnly: true, onVerified: () => {
    verified = true;
    controls.hidden = true;
    resume();
  } });
  panel.show({ configured: true, linked: false, official: true });
  retry.onclick = () => void resume();
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Close";
  close.onclick = () => modal.dismiss();
  body.append(close);
  modal.onDismiss(() => {
    if (closed)
      return;
    closed = true;
    panel.dispose();
    actions.closed();
  });
  actions.request("settings").then((state) => {
    if (!closed)
      panel.show(state);
  }).catch(() => {});
  return { dismiss: () => modal.dismiss() };
}

// extension/src/frontend-native.ts
var css = `
#pulls-panel-recent>section{margin-block:20px 28px}#pulls-panel-recent>section>h2{font-size:18px;margin:0}#pulls-panel-recent .history-item{flex-wrap:wrap;gap:6px 10px}#pulls-panel-recent .history-item>div{flex-basis:180px}
#pulls-panel-recent .history-filters{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;min-width:0;margin:8px 0;padding:0;border:0}
#pulls-panel-recent .history-filters label{display:inline-flex;align-items:center;gap:6px;min-height:44px;margin:0}
#pulls-panel-recent .history-filters select{width:auto}
.jar-native{font:inherit;color:var(--text-primary,#eee);padding:16px;line-height:1.5;overflow:auto;min-width:0;box-sizing:border-box}.jar-native *{box-sizing:border-box}
.jar-native h2{font-size:21px;margin:0 0 8px;overflow-wrap:anywhere}.jar-native h3{font-size:16px;margin:16px 0 8px}.jar-native p{margin:8px 0 12px}.jar-native .muted{opacity:.75;font-size:13px}
.jar-native label{display:block;margin:10px 0}.jar-native input:not([type=checkbox]),.jar-native select{width:100%;display:block;min-height:46px;background:var(--bg-secondary,#211d29);color:inherit;border:1px solid #ffffff30;border-radius:9px;padding:10px;font:inherit}
.jar-native button{font:inherit;min-height:44px;padding:9px 14px;border:1px solid #ffffff30;border-radius:9px;background:var(--bg-secondary,#292334);color:inherit;cursor:pointer}.jar-native button.primary{background:#8056bc;color:#fff}.jar-native button:disabled{opacity:.5;cursor:wait}
.jar-native .row{display:flex;flex-wrap:wrap;gap:9px;margin:12px 0}.jar-native .status{white-space:pre-wrap;overflow-wrap:anywhere;background:#9470c51f;border-radius:9px;padding:12px;margin:12px 0}.jar-native .error{background:#cb574126;color:#ffbaa8}
.jar-native summary{cursor:pointer;min-height:40px;padding:9px 0;overflow-wrap:anywhere}.jar-native details{border-bottom:1px solid #ffffff20}.jar-native pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:14px;max-height:340px;overflow:auto;border-left:2px solid #9470c5;padding:10px;margin:6px 0 14px}
.jar-native .check{display:flex;align-items:flex-start;gap:10px;min-height:44px}.jar-native input[type=checkbox]{width:20px;height:20px;flex-shrink:0;accent-color:#a17bdb}.jar-native img{max-width:120px;max-height:160px;object-fit:cover;border-radius:9px;float:right;margin:0 0 12px 14px}
.jar-native :focus-visible{outline:2px solid #b69ae0;outline-offset:3px}.jar-native [hidden]{display:none!important}.jar-native .review-footer{position:sticky;bottom:0;background:var(--bg-primary,#18141f);padding:12px 0;margin-top:16px;border-top:1px solid #ffffff20;clear:both}
.jar-native .catalog{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:12px;margin:12px 0}.jar-native .catalog-card{min-width:0;border:1px solid #ffffff25;border-radius:10px;padding:10px;overflow-wrap:anywhere}.jar-native .catalog-card img{float:none;margin:0;width:100%;max-width:none;max-height:none;aspect-ratio:4/5;object-fit:cover}.jar-native .catalog-card h3{margin:8px 0}.jar-native .catalog-card p{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;font-size:13px}.jar-native .catalog-card button{width:100%;padding:8px 4px}.jar-native .catalog-card a{display:block;color:#c5a6ef;margin:8px 0;font-size:13px}
.jar-native .catalog-art{position:relative}
.jar-native .downloaded-badge{position:absolute;top:5px;left:5px;z-index:2;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;border:1px solid #9ce8b7;background:#16733e;color:#fff;font-size:20px;font-weight:800;line-height:1;box-shadow:0 1px 5px #0008;user-select:none}
.jar-native .catalog-art:has(.downloaded-badge):not(:has(img)){min-height:38px}
.jar-native .catalog-art:empty{display:none}.jar-native .catalog-card .media-badge{position:absolute;inset:4px 4px auto auto;width:auto;min-height:36px;min-width:36px;padding:4px 7px;border:1px solid #ffffff45;border-radius:8px;background:#19171ddd;color:white;line-height:1.25}.jar-native .media-badge span{display:none;font-size:12px;margin-inline-start:5px}.jar-native .media-badge[aria-expanded=true] span{display:inline}.jar-native .catalog-card .media-badge:only-child{position:static;float:right}
.jar-native .feed-options{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}.jar-native .feed-options button[aria-pressed=true]{background:#8056bc;border-color:#b99cde;color:white}.jar-native .feed-heading{font-size:18px}.jar-native .catalog[aria-busy=true]{min-height:70px}
.jar-native.pulls-workspace{padding:0;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden}.jar-native .pulls-top{flex:none;padding:12px 16px 0;border-bottom:1px solid #ffffff20;background:var(--bg-primary,#15121c)}
.jar-native .source-tabs{display:flex;gap:6px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}.jar-native .source-tabs button{flex:1 0 auto;min-width:100px;border-color:transparent;background:transparent;border-radius:9px 9px 0 0;font-size:14px}.jar-native .source-tabs [aria-selected=true]{background:#9470c526;color:#d5b8ff;border-bottom:3px solid #a77fdd}
.jar-native .source-tabs small{display:block;font-size:0.78em;line-height:1.2;font-weight:normal}
.jar-native .source-tabs .filter-tab{position:relative;flex:0 0 46px;min-width:46px;padding:7px;font-size:24px;line-height:1}.jar-native .filter-controls{margin:16px 0;padding:0;border:0;min-width:0}.jar-native .filter-controls legend{font-weight:600;font-size:16px}.jar-native .excluded-tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.jar-native .tag-chip{font-size:13px;background:#9470c526;overflow-wrap:anywhere;max-width:100%}.jar-native .filter-add{display:flex;align-items:flex-end;gap:8px;margin:16px 0}.jar-native .filter-add label{flex:1;min-width:0;margin:0;font-size:13px}.jar-native .filter-add input{margin-top:5px}.jar-native .tag-choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:4px 16px}.jar-native .tag-choices .check{margin:0;align-items:center;overflow-wrap:anywhere}.jar-native .filter-save-status{font-size:13px;color:var(--text-secondary,#c5b1e2)}
.jar-native .source-panel{overflow:auto;flex:1;min-height:0;padding:16px;overscroll-behavior:contain;scrollbar-gutter:stable}.jar-native .account{margin-bottom:16px}.jar-native .account summary{font-size:13px;opacity:.8}
.jar-native .browse-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:8px 16px}.jar-native .browse-toolbar .feed-options{margin:0}.jar-native .browse-toolbar label{margin:0;font-size:12px;display:flex;gap:7px;align-items:center;min-width:0;max-width:100%}.jar-native .browse-toolbar select{width:auto;min-width:0;max-width:100%;padding:8px;min-height:44px}.jar-native .browse-toolbar .sort-select{min-width:150px}.jar-native .browse-toolbar .lorebook-filter{min-height:44px;cursor:pointer}
.jar-native .search-row{position:relative;display:flex;gap:8px;margin:12px 0}.jar-native .search-row input:not([type=checkbox]){flex:1;min-width:0}.jar-native .results-header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px}.jar-native .results-header h3,.jar-native .results-header h2{margin:0}.jar-native .results-header button{background:transparent;font-size:13px}.jar-native .catalog{grid-template-columns:repeat(auto-fill,minmax(min(190px,100%),1fr))}.jar-native .catalog-card{display:flex;flex-direction:column;background:#ffffff04}.jar-native .catalog-card h3{font-size:15px;line-height:1.35}.jar-native .catalog-card p{margin:8px 0}.jar-native .catalog-card a{margin-top:auto;padding-top:8px}.jar-native .load-more{display:block;margin:18px auto;width:min(100%,320px)}
.jar-native .history-item{display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid #ffffff20}.jar-native .history-item>div{min-width:0;flex:1}.jar-native .history-item h3{margin:0;overflow-wrap:anywhere}.jar-native .history-item p{margin:5px 0}.jar-native .status:empty{display:none}
.jar-native .search-field{position:relative;flex:1;min-width:0}.jar-native .search-field input{padding-right:44px}.jar-native .search-field input::-webkit-search-cancel-button{display:none}.jar-native .clear-search{position:absolute;right:1px;top:1px;width:42px;padding:0;background:transparent;border:0;font-size:22px}
.jar-native .card-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:auto;padding-top:12px}.jar-native .card-actions a,.jar-native .card-actions button{display:flex;align-items:center;justify-content:center;min-width:0;min-height:44px;padding:8px 4px;font:inherit;font-size:14px;line-height:1.3;text-align:center;white-space:nowrap}.jar-native .card-actions a{margin:0;border:1px solid #ffffff30;border-radius:9px;background:var(--bg-secondary,#292334);color:inherit;text-decoration:none}
.jar-native.info-popup{overflow:hidden}.jar-native .info-scroll{max-height:min(65dvh,650px,max(80px,calc(100dvh - 230px)));overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;padding:2px 8px 12px 2px}.jar-native .info-footer{margin:12px 0 0;padding-top:12px;border-top:1px solid #ffffff20}.jar-native .info-tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 16px}.jar-native .info-tags span{background:#9470c526;border-radius:12px;padding:3px 9px;font-size:12px}.jar-native .page-content{clear:both;overflow-wrap:anywhere}.jar-native .page-content img{float:none;display:block;margin:12px auto;max-width:100%;max-height:1200px;height:auto}.jar-native .page-content pre{overflow:auto;max-height:none}.jar-native .page-content table{max-width:100%;display:block;overflow:auto}.jar-native .page-content a{color:#c5a6ef}

.jar-native .included-tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.jar-native .content-setting{align-items:center}.jar-native .content-setting input{width:24px;height:24px}.jar-native .source-panel .search-row>.primary{flex:none}
.jar-native .account-card{display:flex;flex-direction:column;min-width:0;padding:14px;border:1px solid #ffffff25;border-radius:12px;background:#9470c50c;overflow-wrap:anywhere}.jar-native .account-card h3{margin:0 0 6px}.jar-native .account-card p{font-size:13px;margin:6px 0}.jar-native .account-card button{margin-top:auto;align-self:flex-start;max-width:100%;font-size:13px;padding:8px 12px}.jar-native .account-card[data-state=signed_in]{border-color:#8dc7a94d}.jar-native .account-card[data-state=expired],.jar-native .account-card[data-state=verification_required]{border-color:#e5a47770}
@media(max-width:540px){.jar-native .source-panel{padding:12px}.jar-native .pulls-top{padding:8px 8px 0}.jar-native .source-tabs button{padding:9px 5px;font-size:13px}.jar-native .catalog{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.jar-native .catalog-card{padding:8px}.jar-native .catalog-card h3{font-size:14px}.jar-native .feed-options button{padding:8px 11px}.jar-native .search-row{flex-wrap:wrap}.jar-native .search-row input:not([type=checkbox]){flex-basis:60%}}
`;
function setup(ctx) {
  return setupWorkspace(ctx, { showDatacat: false });
}
function setupWorkspace(ctx, { showDatacat }) {
  const sourceIds2 = sourceIds.filter((site) => showDatacat || site !== "datacat");
  const tab = ctx.ui.registerDrawerTab({ id: "pulls", title: "Character Browser", shortName: "Cards", description: "Browse JanitorAI, Chub.ai and Saucepan. Review cards and save them with lorebooks in Lumiverse.", keywords: [...sourceIds2.map(sourceName), "lorebooks", "JAR", "extract", "import", "browse"], iconSvg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 6v9m-4-4 4 4 4-4M7 18h10"/></svg>' });
  Object.assign(tab.root.style, { height: "100%", minHeight: "0", overflow: "hidden" });
  const panelVisibility = observePanelVisibility(tab.root, () => {
    if (!disposed && !opened && panelVisibility.visible())
      activatePulls();
  });
  const removeStyle = ctx.dom.addStyle(css + disclosureCss + developerSettingsCss + loginViewCss + pageInfoCss + datacatAccountCss + workspaceCss + cardReviewCss + downloadSafetyCss + downloadManagerCss + loadingCss + browserOnboardingCss + browseSetupCss);
  const root = document.createElement("div");
  root.className = "jar-native";
  tab.root.append(root);
  const el = (tag, text = "", parent = root) => {
    const n = document.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
  };
  let disposed = false, activeJob = null, importId = null, polling = false, pollFailed = false, starting = false, initialized = false, modal = null, reviewId = null, receiptBox = null;
  let syncReviewControls = null;
  let infoPopup = null, infoJob = null;
  const helperTransport = createHelperTransport(ctx);
  let connectionGeneration = 0;
  const startupTimeout = 5000;
  async function request(command, args = {}, timeout, signal) {
    const generation = connectionGeneration;
    try {
      const result = await helperTransport.request(command, args, timeout, signal);
      if ((command === "job" || command === "start" || command === "helper-status") && typeof result?.error === "string")
        result.error = accountErrorMessage(result.error);
      if ((result?.operation || args.operation)?.endsWith?.("-login") && typeof result?.error === "string")
        result.error = signInError(result.error);
      if (command === "janitor-chat-greetings")
        resourcesFreed();
      if ((command === "card-favorite" || command === "catalog-lorebooks") && args.source === "janitor" && !result?.deferred)
        browsers.janitor.wakeMedia();
      if (["catalog-lorebooks", "janitor-media-badge", "chub-gallery-badge", "saucepan-gallery-badge"].includes(command) && result?.deferred !== true)
        resourcesFreed();
      return result;
    } catch (error) {
      if (command === "janitor-chat-greetings" && error?.code !== "GREETINGS_BUSY")
        resourcesFreed();
      if (signal?.aborted)
        throw error;
      if (!disposed && generation === connectionGeneration && connectionInterrupted(error))
        recovery.interrupt();
      if (error instanceof Error)
        error.message = accountErrorMessage(args.operation?.endsWith?.("-login") ? signInError(error.message) : error.message);
      throw error;
    } finally {
      if (["gallery", "tag-options", "card-favorite", "sign-out", "chub-link", "cancel-read"].includes(command))
        resourcesFreed();
    }
  }
  root.classList.add("pulls-workspace");
  const top = el("div");
  top.className = "pulls-top";
  const destinations = el("div", "", top);
  destinations.className = "workspace-tabs";
  destinations.setAttribute("role", "tablist");
  destinations.setAttribute("aria-label", "Character Browser");
  const browseTab = el("button", "Browse", destinations);
  browseTab.type = "button";
  browseTab.id = "pulls-tab-browse";
  browseTab.setAttribute("role", "tab");
  browseTab.setAttribute("aria-controls", "pulls-browser");
  const browserPane = el("section");
  browserPane.id = "pulls-browser";
  browserPane.setAttribute("role", "tabpanel");
  browserPane.setAttribute("aria-labelledby", browseTab.id);
  const sourceBar = el("div", "", browserPane);
  sourceBar.className = "site-switcher";
  const sourceLabel = el("label", "Source", sourceBar);
  sourceLabel.className = "site-select";
  const picker = el("select", "", sourceLabel);
  picker.setAttribute("aria-label", "Card source");
  const tabs = el("div", "", sourceBar);
  tabs.className = "source-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Card sources");
  const browsePages = el("div", "", browserPane);
  browsePages.className = "browse-pages";
  const accountDropdown = el("section", "", browsePages);
  const indicator = createAccountIndicator(sourceBar, accountDropdown, (source) => {
    accountPanel.select(source);
    readAccounts(true);
  }, () => {
    accountPanel.clearToken();
    if (accountCheckPending) {
      accountCheckPending = false;
      accountPanel.checkState(null);
    }
    cancelWaitingAccount();
  });
  const status = el("div", "", top);
  status.className = "status";
  status.hidden = true;
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  let statusTimer;
  const say = (text, error = false) => {
    if (error && connectionInterrupted({ message: text }))
      return;
    clearTimeout(statusTimer);
    status.hidden = !text;
    status.textContent = text;
    status.className = "status" + (error ? " error" : "");
    if (text && !error)
      statusTimer = setTimeout(() => {
        if (!disposed)
          status.hidden = true;
      }, 8000);
  };
  const downloadManager = createDownloadManager(root, { pause: async () => {
    acceptSafety(await request("pause-downloads", { paused: !safety?.paused }));
    wakePoll();
  }, review: async () => {
    const next = pendingReviews()[0];
    if (next)
      await review(next.id);
  }, reconnect: () => recovery.retry(), error: (message) => say(message, true) });
  const recovery = createConnectionRecovery(() => helperTransport.request("state", { reconnect: true }, startupTimeout), (state) => {
    connectionGeneration++;
    downloadManager.setConnection(state);
    if (state !== "connected") {
      needsState = true;
      pollFailed = true;
      for (const read of reads.values())
        read.resumed = true;
      helperTransport.interruptReads();
      showQueue();
      if (state === "failed" && !browseReady)
        showStartupError("Couldn’t connect to Character Browser. Retry to load cards.");
    }
  }, (state) => {
    pollFailed = false;
    needsState = false;
    wakeReads();
    if (!initialized)
      initialize(state);
    else {
      if (activeJob)
        syncDownloads(state);
      else
        restoreDownloads(state);
      if (opened && isBrowser(selectedTab))
        browsers[selectedTab].load();
      readAccounts();
      refreshRecent();
      flushBrowse();
      flushInfo();
      wakePoll();
    }
  });
  const queueErrors = el("details", "", top);
  queueErrors.hidden = true;
  const errorHeading = el("summary", "", queueErrors), errorList = el("ul", "", queueErrors);
  errorList.style.maxHeight = "18vh";
  errorList.style.overflowY = "auto";
  function downloadError(name, message) {
    el("li", name + " — " + message, errorList);
    if (errorList.children.length > 10)
      errorList.firstElementChild?.remove();
    errorHeading.textContent = "Download issues (" + errorList.children.length + ")";
    queueErrors.hidden = false;
  }
  const button = (parent, text, action, primary = false) => {
    const b = el("button", text, parent);
    b.type = "button";
    if (primary)
      b.className = "primary";
    b.onclick = async () => {
      b.disabled = true;
      try {
        await action();
      } catch (e) {
        say(e.message, true);
        if (receiptBox)
          receiptBox.textContent = e.message;
      } finally {
        if (!disposed)
          b.disabled = false;
      }
    };
    return b;
  };
  const panels = {}, tabButtons = {};
  let selectedTab = "janitor", lastSource = "janitor", opened = false, pendingChubSelection = false, browseReady = false;
  let initializing = false, startupFailed = false, deferredState, retryAfterSetup = false;
  function retryFailedStartup() {
    if (disposed || !startupFailed || initializing)
      return;
    if (recovery.active)
      recovery.retry();
    else
      initialize();
  }
  const chubWarning = createChubWarning(ctx, () => selectTab("chub"));
  const isBrowser = (view) => sourceIds2.includes(view);
  const pendingBrowse = new Map;
  let activeBrowse = null;
  const reads = new Map;
  let capacityWakeQueued = false;
  function resourcesFreed() {
    if (disposed || capacityWakeQueued)
      return;
    capacityWakeQueued = true;
    queueMicrotask(() => {
      capacityWakeQueued = false;
      if (disposed || recovery.active)
        return;
      flushAccountAction();
      flushAccountCheck();
      for (const read of [...reads.values()].sort((a, b) => Number(!!b.popup) - Number(!!a.popup)))
        if (!read.id)
          read.resume?.();
      flushInfo();
      drainDownloads();
      syncBackground();
      for (const source of sourceIds2)
        browsers[source]?.wakeBackground();
      flushBrowse();
    });
  }
  const browseKeyFor = (source) => source + ":browse";
  const infoKeyFor = (source) => source + ":info";
  let pendingInfo = null;
  let foregroundOperation = null;
  function canRead(source) {
    if (!sourceIds2.includes(source) || onboarding.blocked())
      return false;
    if (starting)
      return false;
    if (source === "janitor" && browseSetup.blocked())
      return false;
    if (accountCheckPending)
      return false;
    if (source === "chub" && !showNsfwImages && !chubWarning.accepted())
      return false;
    if (pendingAccount?.source === source || runningAccount?.source === source)
      return false;
    if (!activeJob)
      return true;
    if (!foregroundOperation || foregroundOperation === "accounts-check")
      return false;
    return foregroundOperation === inspectOperation(operationSource(foregroundOperation)) || operationSource(foregroundOperation) !== source;
  }
  const tabIds = [...sourceIds2, "recent", "filters"];
  for (const source of tabIds) {
    const name = source === "recent" ? "History" : source === "filters" ? "Settings" : sourceName(source);
    const site = isBrowser(source);
    if (site)
      el("option", name + (source === "datacat" ? " · Experimental" : ""), picker).value = source;
    const b = el("button", source === "recent" ? "History" : name, site ? tabs : destinations);
    b.type = "button";
    b.id = "pulls-tab-" + source;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", "pulls-panel-" + source);
    tabButtons[source] = b;
    if (source === "datacat") {
      const label = el("small", "Experimental", b);
      label.id = b.id + "-status";
      b.setAttribute("aria-label", name);
      b.setAttribute("aria-describedby", label.id);
    }
    if (source === "filters") {
      b.title = "Character Browser settings";
      b.setAttribute("aria-label", "Settings");
      b.className = "filter-tab";
      b.replaceChildren();
      const gear = el("span", "⚙︎", b);
      gear.setAttribute("aria-hidden", "true");
    }
    const panel = el("section", "", site ? browsePages : root);
    panel.className = "source-panel";
    panel.id = "pulls-panel-" + source;
    panel.tabIndex = 0;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", b.id);
    panels[source] = panel;
    b.onclick = () => selectTab(source);
  }
  enableTabKeys(destinations);
  enableTabKeys(tabs);
  picker.onchange = () => selectTab(picker.value);
  browseTab.onclick = () => selectTab(lastSource);
  let loginView = null;
  const start = async (operation, args = {}) => {
    if (activeJob || starting)
      throw Error("A Character Browser action is still running.");
    starting = true;
    accountPanel.busy(true);
    const login = operation.endsWith("-login");
    let opening, canceled = false;
    let cancelSession;
    try {
      if (login && !args.desktopLogin && ctx.ui.showModal) {
        indicator.close(true);
        loginView?.finish();
        opening = loginView = createLoginView(ctx, operationSource(operation), null, {
          request,
          onEnded: wakePoll,
          cancel: async (reopen) => {
            canceled = true;
            if (cancelSession)
              await cancelSession(reopen);
          }
        });
      }
      const job = await request("start", { operation, ...login || operation === "datacat-verify" ? { remoteLogin: true } : {}, ...args });
      if (disposed) {
        if (job.loginView)
          cancelLogin(job.loginView).catch(() => {});
        return;
      }
      if (job.loginView) {
        cancelSession = async (reopenEmail) => {
          if (activeJob !== job.id)
            return;
          loginView = null;
          if (reopenEmail && !disposed) {
            if (selectedTab === "janitor")
              indicator.open();
            pendingAccount = { source: "janitor", kind: "login" };
          }
          clearCancelRetry();
          try {
            await cancelLogin(job.loginView);
          } catch {
            if (disposed || activeJob !== job.id)
              return;
            if (selectedTab === operationSource(operation))
              indicator.open();
            const retry = el("div", "Could not confirm sign-in cancellation. ", accountPanel.feedback);
            retry.setAttribute("role", "alert");
            accountPanel.feedback.prepend(retry);
            const button = el("button", "Retry cancel", retry);
            button.type = "button";
            button.onclick = async () => {
              if (button.disabled || activeJob !== job.id)
                return;
              button.disabled = true;
              try {
                await cancelLogin(job.loginView);
                retry.remove();
              } catch {
                button.disabled = false;
              }
            };
            cancelRetry = retry;
          }
        };
        if (opening) {
          if (!canceled)
            opening.connect(job.loginView);
        } else {
          indicator.close(true);
          loginView?.finish();
          loginView = createLoginView(ctx, operationSource(operation), job.loginView, { request, cancel: cancelSession, onEnded: wakePoll });
        }
      } else if (opening) {
        opening.finish();
        loginView = null;
      }
      acceptQueue(job.queue);
      if (job.safetyWait) {
        acceptSafety(job.safety);
        return job;
      }
      if (job.queueChanged)
        return job;
      activeJob = job.id;
      foregroundOperation = operation;
      if (operation.endsWith("-info"))
        infoJob = job.id;
      if (canceled && cancelSession)
        cancelSession();
      say(login ? "" : job.message || "Starting…");
      wakePoll();
      return job;
    } catch (error) {
      if (opening) {
        opening.finish();
        loginView = null;
        if (disposed || canceled)
          return;
        if (selectedTab === operationSource(operation))
          indicator.open();
      }
      throw error;
    } finally {
      starting = false;
      resourcesFreed();
      if (!disposed)
        accountPanel.busy(!!activeJob);
    }
  };
  async function cancelLogin(access) {
    try {
      await request("login-cancel", access);
    } finally {
      if (!disposed)
        wakePoll();
    }
  }
  const browsers = {};
  let showNsfwImages = false;
  let verificationPopup = null;
  let waiting = [], queueRevision = -1, claiming = "", closingVerification = false;
  const pausedTickets = new Set, downloads = new Map;
  let draining = false, safety = null, safetyReceived = 0, safetyReadAt = 0;
  const safetyNow = () => safety ? safety.now + Date.now() - safetyReceived : Date.now();
  function acceptSafety(value) {
    if (disposed || !value?.sites || safety && value.revision < safety.revision)
      return;
    safety = value;
    safetyReceived = Date.now();
    safetyPanel.show(value);
    showQueue();
  }
  async function readSafety(force = false) {
    if (!force && Date.now() - safetyReadAt < 1200)
      return;
    safetyReadAt = Date.now();
    try {
      acceptSafety(await request("safety"));
    } catch (error) {
      safety = null;
      safetyPanel.error(error.message);
      showQueue();
    }
  }
  const pendingKeys = new Set;
  let enqueueTail = Promise.resolve();
  function acceptQueue(queue) {
    if (!queue || queue.revision <= queueRevision)
      return;
    queueRevision = queue.revision;
    if (queue.batch !== undefined)
      downloadBatch = queue.batch;
    waiting = queue.waiting.map((item) => ({ ...item, canceling: cancelRequests.has(item.ticket) }));
    showQueue();
  }
  let current = null, needsState = false;
  const busyStart = (message) => /another .*action|browser is busy|Character Browser is busy/i.test(message);
  let observed = null, verification = null;
  const downloadChecks = new Map;
  const completedDownloads = new Set;
  let downloadBatch = null, managerLoaded = false, hadActivity = false, sessionFinished = false;
  const trackedReviews = new Set;
  function pendingReviews() {
    const saving = new Set([...downloads.values(), ...serverActive].filter((row) => row.phase === "saving").map((row) => row.captureId));
    return captures.filter((card) => !card.corrupt && card.reviewable !== false && !saving.has(card.id) && ["ready", "partial", "interrupted", "failed", "review"].includes(card.status || "ready")).sort((a, b) => (a.queuedAt || a.ts) - (b.queuedAt || b.ts));
  }
  function showQueue() {
    const live = new Map(serverActive.map((job) => [job.id, job]));
    for (const job of downloads.values())
      live.set(job.id, job);
    if (verification)
      live.set(verification.id, verification);
    const saving = captures.filter((card) => card.status === "running" && !Array.from(live.values()).some((job) => job.captureId === card.id)), busy = live.size + waiting.length + saving.length > 0, reviews = pendingReviews();
    if (busy)
      hadActivity = true;
    else if (hadActivity) {
      sessionFinished = true;
      hadActivity = false;
    }
    for (const card of reviews)
      trackedReviews.add(card.id);
    const rows = [], usedTickets = new Set, usedJobs = new Set, usedCards = new Set;
    const make = (entry) => {
      const queued = waiting.find((item) => item.ticket === entry.ticket), job = Array.from(live.values()).find((item) => item.id === entry.jobId || item.ticket && item.ticket === entry.ticket), card = captures.find((item) => item.id === entry.captureId || item.downloadTicket && item.downloadTicket === entry.ticket);
      if (entry.ticket)
        usedTickets.add(entry.ticket);
      if (job)
        usedJobs.add(job.id);
      if (card)
        usedCards.add(card.id);
      const row = { key: entry.ticket || entry.jobId || entry.captureId, name: entry.name, source: entry.source, state: "done", status: "Finished" };
      if (queued) {
        row.state = "queued";
        row.status = pausedTickets.has(queued.ticket) ? "Could not start" : live.size && Array.from(live.values()).some((job) => job.source === queued.source) ? "Waiting for " + sourceName(queued.source) : safetyWaitText(safety, queued.source, safetyNow());
        if (row.status === "Ready")
          row.status = queued.resumeCount ? "Resuming after interruption" : "Queued";
        if (queued.canceling)
          row.status = "Cancellation pending";
        row.cancel = () => cancelWaiting(queued);
        if (waiting[0]?.ticket !== queued.ticket)
          row.prioritize = async () => {
            const result = await request("prioritize-download", { ticket: queued.ticket });
            acceptQueue(result.queue);
            wakePoll();
          };
        if (pausedTickets.has(queued.ticket))
          row.retry = async () => {
            pausedTickets.delete(queued.ticket);
            await drainDownloads();
          };
      } else if (job) {
        row.state = job.phase === "saving" ? "saving" : "active";
        row.status = job.id === verification?.id ? "Waiting for verification" : job.canceling ? "Canceling" : row.state === "saving" ? "Saving to Lumiverse" : "Downloading";
        if (!job.canceling && row.state !== "saving")
          row.cancel = async () => {
            if (job.id === verification?.id)
              verificationPopup?.dismiss();
            else
              await cancelJob(job.id);
          };
      } else if (card) {
        row.status = card.status === "done" ? "Saved to Lumiverse" : card.status === "running" ? "Saving to Lumiverse" : card.status === "canceled" ? "Canceled" : card.status === "ready" ? "Ready to review" : "Needs attention";
        row.state = card.status === "done" ? "done" : card.status === "running" ? "saving" : card.status === "canceled" ? "canceled" : card.status === "ready" ? "ready" : "failed";
        if (reviews.some((item) => item.id === card.id)) {
          row.review = () => review(card.id);
          if (card.status === "ready")
            row.cancel = () => discard(card.id);
        }
      } else if (entry.status === "queued" || entry.status === "running") {
        row.state = entry.status === "queued" ? "queued" : "active";
        row.status = entry.status === "queued" ? "Queued" : "Starting download";
      } else if (entry.status === "canceled") {
        row.state = "canceled";
        row.status = "Canceled";
      } else if (entry.status === "failed" || entry.error) {
        row.state = "failed";
        row.status = "Download failed";
      }
      return row;
    };
    const batchItems = downloadBatch?.items || [];
    for (const card of [...reviews, ...saving].filter((card) => !batchItems.some((item) => item.captureId === card.id || item.ticket === card.downloadTicket)))
      rows.push(make({ captureId: card.id, name: card.name, source: card.source }));
    let savedReview = false;
    for (const id of trackedReviews) {
      const card = captures.find((item) => item.id === id);
      if (card?.status === "done") {
        savedReview = true;
        sessionFinished = true;
      }
      if (!card || card.status === "done" || card.status === "canceled")
        trackedReviews.delete(id);
    }
    if (busy || sessionFinished || reviews.length)
      for (const item of batchItems)
        rows.push(make(item));
    for (const job of live.values())
      if (!usedJobs.has(job.id))
        rows.push(make({ ...job, jobId: job.id }));
    for (const item of waiting)
      if (!usedTickets.has(item.ticket))
        rows.push(make(item));
    const terminal = batchItems.filter((item) => !waiting.some((row) => row.ticket === item.ticket) && !Array.from(live.values()).some((row) => row.id === item.jobId || row.ticket === item.ticket)).length;
    const active = rows.filter((row) => row.state === "active" || row.state === "saving").length, queued = rows.filter((row) => row.state === "queued").length;
    downloadManager.show({ rows, active, waiting: queued, completed: terminal, total: Math.max(batchItems.length, active + queued), reviews: reviews.length, paused: !!safety?.paused, finished: !busy && (sessionFinished || reviews.length > 0), savedReview, loaded: managerLoaded, offline: pollFailed });
    if (selectedTab === "recent")
      renderHistory();
  }
  async function discard(id) {
    await request("cancel-extraction", { kind: "capture", id });
    if (reviewId === id)
      modal?.dismiss();
    await loadList();
  }
  async function drainDownloads() {
    if (disposed || recovery.active || !initialized || draining || needsState || !safety || safety.paused || accountCheckPending)
      return;
    draining = true;
    try {
      for (const source of [...new Set(waiting.map((item) => item.source))]) {
        if (disposed || recovery.active || needsState || !safety || safety.paused || accountCheckPending)
          break;
        const site = safety.sites[source];
        if (pendingAccount?.source === source || runningAccount?.source === source || downloads.has(source) || site.paused || site.reason || site.nextAt > safetyNow() || source === "datacat" && verificationPopup)
          continue;
        const item = waiting.find((row) => row.source === source);
        if (!item || item.canceling || pausedTickets.has(item.ticket))
          continue;
        claiming = item.ticket;
        showQueue();
        syncBackground();
        try {
          const job = await request("start", { operation: inspectOperation(source), cardName: item.name, ...source === "janitor" ? { url: item.target } : { path: item.target }, queueTicket: item.ticket });
          if (disposed)
            return;
          acceptQueue(job.queue);
          if (job.safetyWait)
            acceptSafety(job.safety);
          else if (job.queueChanged)
            needsState = true;
          else {
            downloads.set(source, { ...item, id: job.id });
            pollDownloads();
            await readSafety(true);
          }
        } catch (error) {
          if (disposed)
            return;
          const message = error.message;
          if (busyStart(message) || error.retryable)
            needsState = true;
          else {
            pausedTickets.add(item.ticket);
            downloadError(item.name, message);
            say(message, true);
          }
        } finally {
          claiming = "";
          if (!disposed) {
            showQueue();
            syncBackground();
            flushBrowse();
          }
        }
      }
    } finally {
      draining = false;
    }
  }
  function pollDownloads(wake = false) {
    if (disposed || recovery.active)
      return;
    for (const download of downloads.values()) {
      if (completedDownloads.has(download.id))
        continue;
      let check = downloadChecks.get(download.id);
      if (!check) {
        check = { checking: false };
        downloadChecks.set(download.id, check);
        checkDownload(download, check);
      } else if (wake || !check.checking && !check.timer)
        checkDownload(download, check);
    }
  }
  async function checkDownload(download, check) {
    const current = () => !disposed && downloadChecks.get(download.id) === check && downloads.get(download.source)?.id === download.id && !completedDownloads.has(download.id);
    if (check.checking)
      return;
    clearTimeout(check.timer);
    check.timer = undefined;
    if (!current()) {
      if (downloadChecks.get(download.id) === check)
        downloadChecks.delete(download.id);
      return;
    }
    if (recovery.active)
      return;
    check.checking = true;
    try {
      let job;
      try {
        job = await request("job", { id: download.id });
      } catch (error) {
        if (error.code === "DOWNLOAD_JOB_MISSING" || String(error.message).includes("no longer available"))
          job = { status: "failed", error: error.message };
        else
          throw error;
      }
      if (!current())
        return;
      if (job.status === "running") {
        Object.assign(downloads.get(download.source), { canceling: !!job.cancelRequested, phase: job.phase, captureId: job.captureId });
        showQueue();
        return;
      }
      const verify = showDatacat && download.source === "datacat" && job.status === "failed" && job.verificationRequired === true && typeof job.retryPath === "string";
      const acknowledged = verify ? null : await request("ack-job", { id: download.id });
      if (disposed)
        return;
      completedDownloads.add(download.id);
      while (completedDownloads.size > 128)
        completedDownloads.delete(completedDownloads.values().next().value);
      if (downloads.get(download.source)?.id === download.id)
        downloads.delete(download.source);
      serverActive = serverActive.filter((item) => item.id !== download.id);
      if (acknowledged)
        acceptQueue(acknowledged.queue);
      if (acknowledged?.resumed || acknowledged?.recovered) {
        say(acknowledged.resumed ? download.name + " will resume automatically." : "");
        await loadList();
        await readSafety(true);
        return;
      }
      if (verify && !verificationPopup)
        verifyExtraction(job.retryPath, download.id, download.name);
      else if (job.status === "failed") {
        downloadError(download.name, job.error || "Extraction failed.");
        readAccounts();
      } else if (job.status === "canceled")
        say(download.name + " canceled.");
      else if (job.saveError)
        downloadError(download.name, job.saveError);
      else if (job.captureId)
        say("");
      await loadList();
      await readSafety(true);
    } catch (error) {
      if (!disposed && !connectionInterrupted(error))
        say(error.message, true);
    } finally {
      check.checking = false;
      if (current()) {
        if (!recovery.active)
          check.timer = setTimeout(() => void checkDownload(download, check), 1500);
      } else if (downloadChecks.get(download.id) === check) {
        downloadChecks.delete(download.id);
        resourcesFreed();
      }
      if (!disposed) {
        showQueue();
        syncBackground();
        flushBrowse();
        flushInfo();
        drainDownloads();
        flushAccountAction();
        flushAccountCheck();
      }
    }
  }
  function verifyExtraction(path, jobId, name) {
    if (disposed)
      return;
    indicator.challenge(true);
    verificationPopup?.dismiss();
    verification = { id: jobId, source: "datacat", name };
    let retried = false;
    const popup = createDatacatVerification(ctx, {
      request: (action, args) => request("datacat-client", { action, ...args }),
      refresh: readAccounts,
      retry: async () => {
        indicator.challenge(false);
        acceptQueue((await request("ack-job", { id: jobId }))?.queue);
        downloads.delete("datacat");
        await readSafety(true);
        await inspectCard("datacat", { path, name });
        retried = true;
      },
      closed: () => {
        if (verificationPopup === popup) {
          verificationPopup = null;
          verification = null;
          if (!activeJob && !starting)
            current = null;
          if (!retried && !disposed && !starting) {
            closingVerification = true;
            needsState = true;
            cancelJob(jobId).then(() => request("ack-job", { id: jobId })).then((result) => acceptQueue(result?.queue)).catch((error) => say(error.message, true)).finally(() => {
              closingVerification = false;
              if (!disposed)
                wakePoll();
            });
          }
          if (!disposed) {
            showQueue();
            drainDownloads();
          }
        }
      }
    });
    verificationPopup = popup;
  }
  async function inspectCard(source, card) {
    const raw = String((source === "janitor" ? card.url : card.path) || "").trim();
    const target = source === "janitor" ? janitorDownloadUrl(raw) : raw;
    if (!target)
      throw Error("Choose a card or paste a character URL.");
    const busy = !!(activeJob || starting || current || pendingKeys.size || waiting.some((item) => !item.canceling) || verificationPopup || needsState);
    const key = source + "/" + target.toLowerCase(), name = String(card.name || target);
    if ([...downloads.values()].some((item) => item.key === key) || pendingKeys.has(key) || waiting.some((item) => item.key === key)) {
      say(name + " is already in the download queue.");
      return;
    }
    const ticket = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    pendingKeys.add(key);
    const save = enqueueTail.then(() => {
      if (!disposed)
        return request("enqueue-download", { source, target, name, ticket });
    });
    enqueueTail = save.then(() => {}, () => {});
    const result = await save.finally(() => pendingKeys.delete(key));
    if (disposed)
      return;
    acceptQueue(result.queue);
    if (result.duplicate)
      say(name + " is already in the download queue.");
    else
      say("");
    await drainDownloads();
  }
  function noteInfoMedia(source, info) {
    if (!sourceIds2.includes(source))
      return;
    if (source === "saucepan" && typeof info.includeNsfw === "boolean" && info.includeNsfw !== showNsfwImages) {
      browsers[source].noteMedia(info.mediaCardId, info.mediaBadge & 2 /* Chat */);
      return;
    }
    const gallery = source === "saucepan" && info.galleryId == null ? info.hasGallery : undefined;
    browsers[source].noteMedia(info.mediaCardId, info.mediaBadge, gallery);
  }
  let previewSource = null, activityRevision = 0, handoff = false;
  function syncBackground() {
    for (const source of sourceIds2)
      browsers[source]?.setBackgroundPaused(!panelVisibility.visible() || !canRead(source));
  }
  function publishActivity(active) {
    if (!previewSource)
      return;
    const source = previewSource, revision = ++activityRevision;
    helperTransport.request("processing-activity", { source, active, revision }, 5000).catch(() => {});
  }
  function cancelRead(key, read) {
    if (reads.get(key) === read)
      reads.delete(key);
    clearTimeout(read.timer);
    read.offAbort?.();
    read.detail?.reject(Error("This read was canceled."));
    if (read.readKey)
      request("cancel-read", { readKey: read.readKey }).catch(() => {});
    resourcesFreed();
  }
  async function openInfo(source, card) {
    if (!sourceIds2.includes(source))
      return;
    if (source === "chub" && !showNsfwImages && !chubWarning.request(() => {
      openInfo(source, card);
    }))
      return;
    handoff = true;
    infoPopup?.dismiss();
    handoff = false;
    infoJob = null;
    previewSource = source;
    publishActivity(true);
    const load = async (refresh = false) => {
      pendingInfo = { source, card, popup, refresh };
      await flushInfo();
    };
    const includeNsfw = showNsfwImages;
    const heartLifetime = new AbortController;
    let greetingRequestId;
    const popup = createPageInfo(ctx, card, source, {
      extract: () => inspectCard(source, card),
      retry: () => load(true),
      includeNsfw,
      favorite: ["saucepan", "chub", "janitor"].includes(source) ? {
        read: () => source === "janitor" ? cancelableRead(request, () => ctx.uuid.v4(), "card-favorite", { source, id: card.id }, heartLifetime.signal) : request("card-favorite", { source, id: card.id }),
        set: (liked) => source === "janitor" ? setJanitorFavorite(request, () => ctx.uuid.v4(), card.id, liked, heartLifetime.signal) : request("card-favorite", { source, id: card.id, liked })
      } : undefined,
      loadLorebook: ["janitor", "chub", "saucepan", "datacat"].includes(source) ? (id, kind, signal) => new Promise((resolve, reject) => {
        if (disposed || infoPopup !== popup) {
          reject(Error("This card preview is closed."));
          return;
        }
        startRead(source, source === "datacat" ? "datacat-lorebook-info" : source === "saucepan" ? "saucepan-lorebook-info" : source === "chub" ? "chub-lorebook-info" : kind === "script" ? "janitor-script-info" : "janitor-lorebook-info", source !== "janitor" ? { path: card.path || card.id, bookId: id } : { url: card.url, ...kind === "script" ? { scriptId: id } : { bookId: id } }, { popup, card, signal, detail: { resolve, reject } }).catch(reject);
      }) : undefined,
      loadGreetings: source === "janitor" ? (signal) => {
        if (!ctx.uuid)
          throw Error("Update Lumiverse to use its frontend UUID helper.");
        greetingRequestId ??= ctx.uuid.v4();
        return loadJanitorGreetings(request, () => ctx.uuid.v4(), card.url, greetingRequestId, signal);
      } : undefined,
      loadGallery: async (id, cover, signal) => {
        const rows = await cancelableRead(request, () => ctx.uuid.v4(), "gallery", { source, id, cover }, signal);
        const images = source === "saucepan" && !includeNsfw ? rows.filter((image) => !image.nsfw) : rows;
        if (!disposed && includeNsfw === showNsfwImages && infoPopup === popup && extraGallery(images, cover, true))
          browsers[source].noteMedia(card.id, 1 /* Gallery */);
        return images;
      },
      access: source === "datacat" ? { label: "Verify downloads", run: async () => {
        if (linkedAccount?.hosted()) {
          popup.dismiss();
          selectTab("datacat");
          indicator.open();
          await linkedAccount.verify();
        } else
          await start("datacat-verify", { path: card.path });
      } } : undefined,
      closed: () => {
        heartLifetime.abort();
        if (infoPopup === popup) {
          for (const [key, read] of reads)
            if (read.popup === popup)
              cancelRead(key, read);
          infoPopup = null;
          infoJob = null;
          pendingInfo = null;
          resourcesFreed();
          if (!handoff) {
            publishActivity(false);
            previewSource = null;
            syncBackground();
            flushBrowse();
          }
        }
      }
    });
    infoPopup = popup;
    syncBackground();
    try {
      await load();
    } catch (e) {
      popup.error(e.message);
    }
  }
  for (const source of sourceIds2)
    browsers[source] = createBrowserPanel(panels[source], source, {
      openCharacterLink: (link) => {
        if (!sourceIds2.includes(link.source))
          return;
        browsers[link.source].searchLink(link.url);
        selectTab(link.source, false);
        flushBrowse();
      },
      busy: () => reads.has(browseKeyFor(source)) || !canRead(source),
      retryStartup: () => {
        if (recovery.active)
          recovery.retry();
        else
          initialize();
      },
      fail: (message) => say(message, true),
      info: (card) => openInfo(source, card),
      inspect: (card) => inspectCard(source, card),
      checkGallery: source === "chub" || source === "saucepan" ? async (id, cover) => !canRead(source) || source === "chub" && !onboarding.ready() ? undefined : await request(source + "-gallery-badge", { id, cover, includeNsfw: showNsfwImages }).then((result) => result.deferred ? undefined : result.hasGallery ?? null) : undefined,
      checkDatacatMedia: source === "datacat" ? async (id) => !canRead(source) ? undefined : (await request("datacat-media-badge", { id })).media ?? null : undefined,
      checkJanitorMedia: source === "janitor" ? async (id) => {
        if (!canRead(source) || reads.has(browseKeyFor(source)) || pendingBrowse.has(source))
          return;
        const result = await request("janitor-media-badge", { id });
        return result.waitingForBrowser ? "idle" : result.deferred === true ? undefined : result.media ?? null;
      } : undefined,
      fetchTags: source === "datacat" ? (ids) => request("catalog-tags", { source: "datacat", ids }) : undefined,
      fetchLorebooks: (ids, signal) => cancelableRead(request, () => ctx.uuid.v4(), "catalog-lorebooks", { source, ids }, signal),
      saveDatacatTokens: (value) => request("save-filters", { datacatTokens: value }),
      fetchTagOptions: source === "datacat" ? (query, signal) => cancelableRead(request, () => ctx.uuid.v4(), "tag-options", { source, query }, signal) : undefined,
      queue: (options) => {
        if (disposed)
          return;
        const reading = reads.get(browseKeyFor(source))?.options;
        if (!options.refresh && reading && browseKey(reading) === browseKey(options) && reading.page === options.page && !pendingBrowse.get(source)?.refresh) {
          pendingBrowse.delete(source);
          return;
        }
        const obsolete = reads.get(browseKeyFor(source));
        if (obsolete?.options && (options.refresh || browseKey(obsolete.options) !== browseKey(options) || obsolete.options.page !== options.page))
          cancelRead(browseKeyFor(source), obsolete);
        pendingBrowse.set(source, options);
        if (startupFailed && !initializing) {
          startupFailed = false;
          if (recovery.active)
            recovery.retry();
          else
            initialize();
        } else
          queueMicrotask(() => {
            flushBrowse();
          });
      }
    }, ctx.components);
  let accountCheckPending = false;
  let janitorSetupBlocked = true;
  const setupRoot = document.createElement("section");
  browsers.janitor.compact.header.after(setupRoot);
  const browseSetup = createBrowseSetup(setupRoot, request, {
    login: async () => {
      indicator.open();
      await requestAccountAction("janitor", "login");
    },
    setup: () => {
      selectTab("filters");
      onboarding.highlight();
    },
    status: (value) => {
      nativePanel.update(value);
      onboarding.update(value);
    },
    changed: () => {
      const blocked = browseSetup.blocked(), resume = janitorSetupBlocked && !blocked;
      janitorSetupBlocked = blocked;
      browsers.janitor.setSetupBlocked(blocked);
      indicator.browserRequired(browseSetup.browserMissing());
      if (blocked && !startupFailed && !reads.has(browseKeyFor("janitor")))
        browsers.janitor.setupNeeded();
      else
        queueMicrotask(() => {
          if (resume && opened && browseReady && !startupFailed && !pendingBrowse.has("janitor") && !reads.has(browseKeyFor("janitor")))
            browsers.janitor.load();
          flushBrowse();
        });
    }
  });
  browsers.janitor.setSetupBlocked(true);
  indicator.browserRequired(true);
  const helperPane = document.createElement("section"), preferencesPane = document.createElement("section"), safetyPane = document.createElement("section"), developerPane = document.createElement("section");
  sectionSwitcher(panels.filters, "Settings sections", [["Browsing", preferencesPane], ["Safety", safetyPane], ["Extractor", helperPane], ["Developer", developerPane]]);
  const developerSettings = createDeveloperSettings(developerPane, request);
  const onboarding = createBrowserOnboarding(root, panels.filters, request, (finished) => {
    if (finished && !disposed) {
      if (initializing && !browseReady)
        retryAfterSetup = true;
      else if (startupFailed)
        retryFailedStartup();
      else if (browseReady && onboarding.ready())
        readAccounts();
    }
    queueMicrotask(() => {
      if (!disposed) {
        browseSetup.refresh();
        flushBrowse();
      }
    });
  }, showDatacat);
  const activityTimer = setInterval(() => {
    if (disposed)
      return;
    syncBackground();
    if (infoPopup && panelVisibility.visible())
      publishActivity(true);
  }, 5000);
  const nativePanel = createNativePanel(helperPane, request, () => {
    initialize();
  }, (value) => browseSetup.update(value));
  const safetyPanel = createDownloadSafetyPanel(safetyPane, { refresh: () => readSafety(true), change: async (command, args) => {
    acceptSafety(await request(command, args));
    wakePoll();
  } }, sourceIds2);
  const accountStates = new Map;
  function refreshSources(sources) {
    if (!disposed)
      for (const source of sources)
        browsers[source]?.refresh();
  }
  function showAccounts(accounts, force) {
    if (!Array.isArray(accounts) || disposed)
      return;
    const changed = new Set(force ? [force] : []);
    for (const account of accounts) {
      if (!sourceIds2.includes(account.source))
        continue;
      const state = JSON.stringify([account.state, account.username || ""]);
      if (accountStates.has(account.source) && accountStates.get(account.source) !== state)
        changed.add(account.source);
      accountStates.set(account.source, state);
      if (account.source === "janitor")
        browseSetup.account(account.state);
    }
    accountPanel.show(accounts);
    indicator.show(accounts);
    refreshSources(changed);
  }
  let accountRead = 0;
  let pendingAccount = null, runningAccount = null;
  let cancelRetry = null;
  function clearCancelRetry() {
    cancelRetry?.remove();
    cancelRetry = null;
  }
  function cancelWaitingAccount() {
    if (pendingAccount)
      accountPanel.action(pendingAccount.source);
    pendingAccount = null;
    accountPanel.waiting(null);
    resourcesFreed();
  }
  function accountWaitReason(action) {
    const source = action.source;
    if (recovery.active)
      return "when the connection returns";
    if (!browseReady)
      return "when Character Browser is ready";
    if (starting || runningAccount)
      return "when the current Character Browser action finishes";
    if (activeJob && (action.kind === "login" || !foregroundOperation || foregroundOperation === "accounts-check" || operationSource(foregroundOperation) === source)) {
      if (foregroundOperation === "accounts-check")
        return "after the account check finishes";
      if (foregroundOperation?.endsWith("-login"))
        return "when the previous sign-in finishes or expires";
      return "when the current Character Browser action finishes";
    }
    if ([...reads.values()].some((read) => read.source === source && (read.id || read.starting)))
      return "after the current card request finishes";
    if (downloads.has(source) || waiting.some((item) => item.ticket === claiming && item.source === source))
      return "after the current download finishes";
    return "";
  }
  async function flushAccountAction() {
    if (!pendingAccount || disposed)
      return;
    const action = pendingAccount;
    if (selectedTab !== action.source || !indicator.isOpen()) {
      cancelWaitingAccount();
      return;
    }
    const reason = accountWaitReason(action);
    if (reason) {
      accountPanel.action(action.source, action.kind, true);
      accountPanel.waiting(action, reason);
      return;
    }
    pendingAccount = null;
    runningAccount = action;
    accountPanel.waiting(null);
    accountPanel.action(action.source, action.kind);
    try {
      if (action.kind === "login")
        await start(action.source + "-login", action.desktop ? { desktopLogin: true } : {});
      else {
        const status = await request("sign-out", { source: action.source });
        if (disposed)
          return;
        accountRead++;
        if (action.source === "datacat") {
          linkedAccount?.reset();
          indicator.challenge(false);
        }
        showAccounts([status], action.source);
        readAccounts();
      }
    } catch (error) {
      if (!disposed)
        accountPanel.error(error.message);
    } finally {
      runningAccount = null;
      resourcesFreed();
      if (!disposed) {
        accountPanel.action(action.source);
        flushAccountAction();
        flushAccountCheck();
        flushBrowse();
        flushInfo();
      }
    }
  }
  function requestAccountAction(source, kind, desktop = false) {
    if (kind === "login" && source !== "datacat" && !onboarding.ready()) {
      indicator.close();
      onboarding.open();
      return Promise.resolve();
    }
    pendingAccount = { source, kind, desktop };
    retryFailedStartup();
    const result = flushAccountAction();
    if (pendingAccount && !recovery.active)
      wakePoll();
    return result;
  }
  const accountPanel = createAccountPanel(accountDropdown, {
    login: (source, desktop) => requestAccountAction(source, "login", desktop),
    signOut: (source) => requestAccountAction(source, "logout"),
    cancelWaiting: cancelWaitingAccount,
    check: async () => {
      accountCheckPending = true;
      accountPanel.checkState("queued");
      retryFailedStartup();
      await flushAccountCheck();
    },
    linkChub: async (token) => {
      const action = { source: "chub", kind: "login" }, reason = accountWaitReason(action);
      if (reason)
        throw Error("Connect your Chub.ai token " + reason + ". It has not been submitted.");
      runningAccount = action;
      try {
        const status = await request("chub-link", { token });
        if (disposed)
          return;
        accountRead++;
        showAccounts([status], "chub");
        readAccounts();
      } finally {
        runningAccount = null;
        resourcesFreed();
        if (!disposed) {
          flushAccountAction();
          flushAccountCheck();
          flushBrowse();
          flushInfo();
          drainDownloads();
        }
      }
    }
  }, sourceIds2);
  const linkedAccount = accountPanel.datacatBox && datacatAccount(accountPanel.datacatBox, (action, args) => request("datacat-client", { action, ...args }), readAccounts, { separateSignOut: true, onLeaseNeeded: indicator.leaseNeeded, onVerified: () => indicator.challenge(false), onAccessChanged: () => refreshSources(["datacat"]) });
  let accountReadTask;
  function readAccounts(sharePending = false) {
    if (sharePending && accountReadTask)
      return accountReadTask;
    const seq = ++accountRead;
    const task = request("accounts").then((data) => {
      if (disposed || seq !== accountRead)
        return;
      const client = ctx.client?.getInfo?.();
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(document.location.hostname);
      accountPanel.desktopAvailable(data.desktopLogin === true && !client?.isMobile && (client?.kind === "desktop" || local));
      if (linkedAccount && data.datacatClient) {
        linkedAccount.show(data.datacatClient);
        accountPanel.datacatMethod(data.datacatClient.independent || data.datacatClient.configured);
      }
      showAccounts(data.accounts);
    }).catch((e) => {
      if (!disposed && seq === accountRead) {
        indicator.unavailable();
        accountPanel.error(e.message);
      }
    }).finally(() => {
      if (accountReadTask === task)
        accountReadTask = undefined;
    });
    accountReadTask = task;
    return task;
  }
  async function flushAccountCheck() {
    if (disposed || !initialized || needsState || recovery.active || !indicator.isOpen() || !accountCheckPending)
      return;
    if ([...reads.values()].some((read) => read.id || read.starting) || downloads.size || claiming || pendingAccount || runningAccount || starting || activeJob)
      return;
    accountCheckPending = false;
    accountPanel.checkState("running");
    try {
      await start("accounts-check");
    } catch (e) {
      accountPanel.error(e.message);
      accountPanel.checkState(null);
    }
  }
  const filterPanel = createFiltersPanel(preferencesPane, { save: (excludedTags, includeNsfw) => request("save-filters", { excludedTags, includeNsfw }), changed: (tags, includeNsfw) => {
    showNsfwImages = includeNsfw;
    for (const source of sourceIds2) {
      browsers[source].setIncludeNsfw(includeNsfw);
      browsers[source].setExcludedTags(tags);
    }
  }, saved: () => refreshSources(sourceIds2), retryLoad: () => {
    initialize();
  } });
  async function flushInfo() {
    if (!pendingInfo || disposed || recovery.active)
      return;
    const { source, card, popup, refresh } = pendingInfo;
    if (!canRead(source) || reads.has(infoKeyFor(source)))
      return;
    pendingInfo = null;
    try {
      await startRead(source, source + "-info", { url: card.url, path: card.path, refresh }, { popup, card, refresh });
    } catch (error) {
      if (infoPopup === popup) {
        if (connectionInterrupted(error)) {
          pendingInfo = { source, card, popup, refresh };
          if (!recovery.active)
            flushInfo();
        } else
          popup.error(error.message);
      }
    }
  }
  async function startRead(source, operation, args, options) {
    const key = options.popup ? infoKeyFor(source) : browseKeyFor(source);
    const read = { ...options, source, readKey: ctx.uuid?.v4() ?? "read-" + Date.now() + "-" + Math.random().toString(36).slice(2) };
    if (options.popup && reads.has(key))
      cancelRead(key, reads.get(key));
    if (reads.has(key))
      throw Error("This page is still loading.");
    reads.set(key, read);
    const abort = () => cancelRead(key, read);
    options.signal?.addEventListener("abort", abort, { once: true });
    read.offAbort = () => options.signal?.removeEventListener("abort", abort);
    const fail = (error) => {
      if (disposed || reads.get(key) !== read)
        return;
      reads.delete(key);
      read.offAbort?.();
      resourcesFreed();
      if (read.detail)
        read.detail.reject(error);
      else if (read.popup && infoPopup === read.popup)
        read.popup.error(error.message);
      else if (read.options)
        browsers[source].error(error.message);
    };
    const schedule = () => {
      clearTimeout(read.timer);
      const delay = read.retryDelay ?? 1500;
      read.retryDelay = Math.min(delay * 2, 6000);
      read.timer = setTimeout(() => {
        attempt().catch(fail);
      }, delay);
    };
    const attempt = async () => {
      let reconnect = false;
      if (disposed || reads.get(key) !== read || read.starting)
        return;
      if (options.signal?.aborted) {
        abort();
        return;
      }
      if (options.options && (!panelVisibility.visible() || !opened || selectedTab !== source)) {
        clearTimeout(read.timer);
        read.offAbort?.();
        reads.delete(key);
        if (!pendingBrowse.has(source))
          pendingBrowse.set(source, options.options);
        return;
      }
      if (recovery.active || !canRead(source)) {
        schedule();
        return;
      }
      try {
        read.starting = true;
        const job = await request("start", { ...args, operation, transient: true, readKey: read.readKey, ...options.options ? { inlineCatalog: true } : { inlineInfo: true } });
        if (disposed || reads.get(key) !== read)
          return;
        if (job.safetyWait) {
          acceptSafety(job.safety);
          throw Error(safetyWaitText(job.safety, source, safetyNow()) + ". Retry this lorebook when downloads are ready.");
        }
        read.id = job.id;
        if (["done", "failed", "canceled", "deferred"].includes(job.status)) {
          finishRead(key, read, job);
          flushBrowse();
        } else
          checkRead(key, read);
      } catch (error) {
        if (reads.get(key) !== read)
          return;
        if (error.code === "RESOURCE_BUSY") {
          schedule();
          return;
        }
        if (connectionInterrupted(error)) {
          reconnect = true;
          request("cancel-read", { readKey: read.readKey }).catch(() => {});
          read.readKey = ctx.uuid?.v4() ?? "read-" + Date.now() + "-" + Math.random().toString(36).slice(2);
          schedule();
          return;
        }
        fail(error);
      } finally {
        read.starting = false;
        flushAccountAction();
        flushAccountCheck();
        if (reconnect && !recovery.active)
          read.resume?.();
      }
    };
    read.resume = () => {
      if (read.starting || read.id)
        return;
      clearTimeout(read.timer);
      read.retryDelay = undefined;
      attempt().catch(fail);
    };
    await attempt();
  }
  function finishRead(key, read, job) {
    if (disposed || reads.get(key) !== read || job.status === "running")
      return;
    reads.delete(key);
    read.offAbort?.();
    resourcesFreed();
    const source = read.source;
    if (job.status === "deferred" && read.options) {
      if (!pendingBrowse.has(source))
        pendingBrowse.set(source, read.options);
      return;
    }
    if (read.detail) {
      if (job.status === "done" && job.info)
        read.detail.resolve(job.info);
      else
        read.detail.reject(Error(job.error || "The source returned no lorebook page."));
      return;
    }
    if (job.status === "failed") {
      if (read.popup) {
        if (infoPopup === read.popup)
          read.popup.error(job.error);
      } else if (!pendingBrowse.has(source))
        browsers[source]?.error(job.error);
      return;
    }
    if (source === "janitor" && job.status === "done" && (job.catalog || job.info))
      browsers.janitor.wakeMedia();
    if (job.catalog && !pendingBrowse.has(source)) {
      const result = { ...job.catalog, source }, requested = read.options;
      if (source === "datacat" && requested && browseKey(result) !== browseKey(requested)) {
        if (requested.minTotalTokens && result.minTotalTokens === undefined)
          browsers[source].error("Reload the updated Character Browser extension to browse with a token minimum.");
        else if (requested.refresh)
          browsers[source].error("Datacat returned a page for different filters. Retry this page.");
        else
          pendingBrowse.set(source, { ...requested, refresh: true });
      } else
        browsers[source].show(result);
    }
    if (job.info) {
      noteInfoMedia(source, job.info);
      if (read.popup && infoPopup === read.popup) {
        try {
          read.popup.show(job.info);
        } catch {
          read.popup.error("Could not display this card preview.");
        }
      }
    } else if (read.popup && infoPopup === read.popup) {
      read.popup.error("The source returned no card details.");
    }
  }
  async function checkRead(key, read) {
    if (disposed || recovery.active || reads.get(key) !== read || !read.id || read.checking)
      return;
    clearTimeout(read.timer);
    read.checking = true;
    try {
      finishRead(key, read, await request("job", { id: read.id }));
    } catch (error) {
      if (connectionInterrupted(error) || disposed || reads.get(key) !== read)
        return;
      if (read.resumed && (error.code === "DOWNLOAD_JOB_MISSING" || error.message.includes("no longer available"))) {
        reads.delete(key);
        if (read.options && !pendingBrowse.has(read.source))
          pendingBrowse.set(read.source, read.options);
        if (read.detail)
          read.detail.reject(Error("The lorebook request expired after reconnecting. Retry this lorebook page."));
        else if (read.popup && read.popup === infoPopup)
          pendingInfo = { source: read.source, card: read.card, popup: read.popup, refresh: read.refresh };
      } else
        finishRead(key, read, { status: "failed", error: error.message });
    } finally {
      read.checking = false;
      if (!disposed && !recovery.active) {
        if (reads.get(key) === read)
          read.timer = setTimeout(() => void checkRead(key, read), 300);
        else {
          flushAccountAction();
          flushAccountCheck();
          flushInfo();
          flushBrowse();
        }
      }
    }
  }
  function wakeReads() {
    for (const [key, read] of reads) {
      if (read.id)
        checkRead(key, read);
      else
        read.resume?.();
    }
  }
  async function flushBrowse() {
    if (disposed || recovery.active || !panelVisibility.visible() || !opened || !browseReady || !isBrowser(selectedTab) || reads.has(browseKeyFor(selectedTab)) || !canRead(selectedTab))
      return;
    const source = selectedTab, options = pendingBrowse.get(source);
    if (!options)
      return;
    if (source === "janitor" && browseSetup.blocked()) {
      browsers.janitor.setupNeeded();
      return;
    }
    pendingBrowse.delete(source);
    try {
      await startRead(source, browseOperation(source), options, { options });
    } catch (e) {
      if (!disposed && !pendingBrowse.has(source)) {
        if (connectionInterrupted(e))
          pendingBrowse.set(source, options);
        else
          browsers[source].error(e.message);
      }
      flushBrowse();
    }
  }
  let compactSource = null;
  function placeBrowseHeader() {
    const width = root.getBoundingClientRect().width;
    const narrow = width > 0 && width <= 560;
    const next = narrow && isBrowser(selectedTab) ? selectedTab : null;
    if (isBrowser(selectedTab))
      browsers[selectedTab].setDesktop(width >= 760 && !winForLayout?.matchMedia?.("(pointer: coarse) and (hover: none)").matches);
    root.classList.toggle("compact-browse", narrow);
    if (next === compactSource)
      return;
    const previous = compactSource;
    compactSource = next;
    if (previous)
      browsers[previous].compact.setCompact(false);
    if (next) {
      const focusPicker = picker === root.ownerDocument.activeElement;
      browsers[next].compact.header.prepend(sourceBar);
      sourceBar.append(accountDropdown);
      browsers[next].compact.setCompact(true);
      if (focusPicker)
        picker.focus({ preventScroll: true });
    } else {
      browserPane.prepend(sourceBar);
      browsePages.prepend(accountDropdown);
    }
  }
  const winForLayout = root.ownerDocument.defaultView;
  const widthObserver = winForLayout?.ResizeObserver ? new winForLayout.ResizeObserver(placeBrowseHeader) : null;
  if (widthObserver)
    widthObserver.observe(root);
  else
    winForLayout?.addEventListener("resize", placeBrowseHeader);
  function selectTab(source, load = true) {
    if (!tabIds.includes(source)) {
      picker.value = lastSource;
      return;
    }
    pendingChubSelection = source === "chub" && !browseReady;
    if (pendingChubSelection) {
      picker.value = lastSource;
      return;
    }
    if (source === "chub" && !showNsfwImages && !chubWarning.request()) {
      picker.value = lastSource;
      return;
    }
    if (source !== selectedTab) {
      indicator.close();
      if (selectedTab === "recent")
        spinHistory(false);
    }
    selectedTab = source;
    browseSetup.select(source);
    const browsing = isBrowser(source);
    browserPane.hidden = !browsing;
    browseTab.tabIndex = browsing ? 0 : -1;
    browseTab.setAttribute("aria-selected", String(browsing));
    if (browsing) {
      lastSource = source;
      picker.value = source;
      indicator.select(source);
    }
    for (const site of sourceIds2)
      browsers[site].setActive(site === source);
    syncBackground();
    for (const key of tabIds) {
      panels[key].hidden = key !== source;
      tabButtons[key].setAttribute("aria-selected", String(key === source));
      tabButtons[key].tabIndex = key === source ? 0 : -1;
    }
    placeBrowseHeader();
    if (load) {
      opened = true;
      if (source === "recent") {
        renderHistory();
        loadList().catch((e) => say(e.message, true));
      } else if (isBrowser(source))
        browsers[source].load();
      flushBrowse();
    }
  }
  const historyHeader = el("div", "", panels.recent);
  historyHeader.className = "results-header";
  el("h2", "Download history", historyHeader);
  button(historyHeader, "Refresh", () => loadList(true));
  const historySearch = el("input", "", panels.recent);
  historySearch.type = "search";
  historySearch.placeholder = "Find a download";
  historySearch.setAttribute("aria-label", "Search download history");
  function recentSection(title, style) {
    const section = el("section", "", panels.recent), heading = el("h2", title, section);
    heading.id = "pulls-" + style;
    section.setAttribute("aria-labelledby", heading.id);
    const list = el("div", "", section);
    list.className = style;
    return list;
  }
  const historyList = recentSection("All downloads", "history-list");
  let captures = [], serverActive = [], historyLimit = 50, listRequest = 0, lastListAt = 0, historyDataRevision = 0, historyRenderKey = "";
  let listVersion, listFingerprint = "";
  let historyLoadError = "";
  const historyFilters = document.createElement("fieldset");
  historyFilters.className = "history-filters";
  historyFilters.setAttribute("aria-label", "Filter download history");
  historyList.before(historyFilters);
  const historyHeading = historyFilters.previousElementSibling;
  const historyLoading = document.createElement("div");
  historyLoading.className = "history-loading";
  historyLoading.setAttribute("role", "status");
  historyLoading.setAttribute("aria-label", "Loading history");
  historyList.before(historyLoading);
  const spinHistory = spinnerSlot(historyLoading, ctx.components, 24);
  const historyHead = document.createElement("div");
  historyHead.className = "history-head";
  historyHeading.before(historyHead);
  historyHead.append(historyHeading);
  const filtersButton = el("button", "Filters", historyHead);
  filtersButton.type = "button";
  historyFilters.id = "pulls-history-options";
  historyFilters.hidden = true;
  filtersButton.setAttribute("aria-expanded", "false");
  filtersButton.setAttribute("aria-controls", historyFilters.id);
  filtersButton.onclick = () => {
    historyFilters.hidden = !historyFilters.hidden;
    filtersButton.setAttribute("aria-expanded", String(!historyFilters.hidden));
  };
  const filterSummary = el("p", "", historyHead);
  filterSummary.className = "history-filter-summary muted";
  filterSummary.hidden = true;
  function historyToggle(text) {
    const label = el("label", "", historyFilters), input = el("input", "", label);
    input.type = "checkbox";
    input.checked = true;
    label.append(text);
    return input;
  }
  const showCompleted = historyToggle("Completed"), showCanceled = historyToggle("Canceled"), showFailed = historyToggle("Failed downloads"), showPending = historyToggle("Needs review");
  const periodLabel = el("label", "Time range", historyFilters), period = el("select", "", periodLabel);
  for (const [value, text] of [["0", "All time"], ["1", "Last 24 hours"], ["7", "Last 7 days"]]) {
    el("option", text, period).value = value;
  }
  historyFilters.onchange = () => {
    const selected = [showCompleted, showCanceled, showFailed, showPending].filter((input) => input.checked).map((input) => input.parentElement.textContent);
    const summary = selected.length === 4 ? [] : selected.length ? selected : ["No statuses"];
    if (period.value !== "0")
      summary.push(period.selectedOptions[0].textContent);
    filterSummary.textContent = summary.join(" · ");
    filterSummary.hidden = !summary.length;
    historyLimit = 50;
    renderHistory();
  };
  const cancelRequests = new Set;
  async function cancelWaiting(item) {
    if (cancelRequests.has(item.ticket))
      return;
    cancelRequests.add(item.ticket);
    item.canceling = true;
    showQueue();
    try {
      const result = await request("cancel-extraction", { kind: "queued", id: item.ticket, source: item.source, name: item.name, persisted: true });
      acceptQueue(result.queue);
      await loadList();
    } finally {
      cancelRequests.delete(item.ticket);
      if (!disposed) {
        showQueue();
        drainDownloads();
      }
    }
  }
  async function cancelJob(id) {
    if (cancelRequests.has(id))
      return;
    cancelRequests.add(id);
    try {
      await request("cancel-extraction", { kind: "job", id });
      if (observed?.id === id)
        observed.canceling = true;
      if (!disposed)
        await loadList();
      if (!disposed)
        wakePoll();
    } finally {
      cancelRequests.delete(id);
      if (!disposed && selectedTab === "recent")
        renderHistory();
    }
  }
  function renderHistory() {
    if (disposed || selectedTab !== "recent")
      return;
    const pending = !managerLoaded && !historyLoadError;
    spinHistory(pending);
    const renderKey = JSON.stringify([managerLoaded, historyLoadError, historyDataRevision, historySearch.value, historyLimit, period.value, showCompleted.checked, showCanceled.checked, showFailed.checked, showPending.checked]);
    if (renderKey === historyRenderKey)
      return;
    historyRenderKey = renderKey;
    historyList.setAttribute("aria-busy", String(pending));
    if (!managerLoaded) {
      historyList.replaceChildren();
      if (historyLoadError) {
        const notice = el("p", historyLoadError, historyList);
        notice.setAttribute("role", "status");
        notice.className = "status error";
      }
      return;
    }
    const focused = document.activeElement, focusedRow = focused?.closest(".history-item");
    const focusId = historyList.contains(focused) ? focusedRow?.dataset.captureId : undefined, focusAction = focused?.dataset.action;
    const focusIndex = focusedRow ? Array.from(historyList.children).indexOf(focusedRow) : -1;
    const scrollTop = panels.recent.scrollTop, scrollLeft = panels.recent.scrollLeft;
    const nextList = document.createElement("div");
    const query = historySearch.value.trim().toLowerCase(), matches = (row) => row.name.toLowerCase().includes(query);
    function row(parent, card, status) {
      const item = el("article", "", parent);
      item.className = "history-item";
      const info = el("div", "", item);
      el("h3", card.name, info);
      el("p", [card.source ? sourceName(card.source) : "", status, card.ts ? new Date(card.ts).toLocaleString() : ""].filter(Boolean).join(" · "), info).className = "muted";
      return item;
    }
    function captureRow(parent, card) {
      const item = row(parent, card, historyState(card.status, card.corrupt).label);
      item.dataset.captureId = card.id;
      if (!card.corrupt && card.reviewable !== false) {
        if (card.status === "done") {
          const original = historyCard(card);
          if (original && sourceIds2.includes(original.source))
            button(item, "Details", () => openInfo(original.source, original)).dataset.action = "details";
          else
            button(item, "Saved details", () => review(card.id)).dataset.action = "details";
        } else
          button(item, "Review", () => review(card.id)).dataset.action = "review";
        if ((card.status || "ready") === "ready")
          button(item, "Discard", () => discard(card.id)).dataset.action = "discard";
        if (card.noticeCount)
          el("p", card.noticeCount + " download notice" + (card.noticeCount === 1 ? "" : "s"), item).className = "history-notice muted";
      }
      if (card.corrupt || ["done", "canceled", "download-failed"].includes(card.status)) {
        const remove = button(item, "×", async () => {
          const index = Array.from(historyList.children).indexOf(item);
          await request("delete-history", { id: card.id, status: card.corrupt ? "unreadable" : card.status, ts: card.ts || 0 });
          await loadList(true);
          if (selectedTab === "recent" && document.activeElement === document.body) {
            const remaining = historyList.querySelectorAll(".remove-history");
            (remaining[Math.min(index, remaining.length - 1)] || filtersButton).focus({ preventScroll: true });
          }
        });
        remove.dataset.action = "delete";
        remove.className = "remove-history";
        remove.title = "Remove from history";
        remove.setAttribute("aria-label", "Remove " + card.name + " from history");
      }
    }
    const records = captures.filter(matches).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const days = Number(period.value), now = Date.now(), cutoff = now - days * 86400000;
    const enabled = { completed: showCompleted.checked, canceled: showCanceled.checked, failed: showFailed.checked, review: showPending.checked };
    const past = records.filter((card) => {
      if (!enabled[historyState(card.status, card.corrupt).category])
        return false;
      return !days || Number.isFinite(card.ts) && card.ts > 0 && card.ts >= cutoff && card.ts <= now;
    });
    for (const card of past.slice(0, historyLimit))
      captureRow(nextList, card);
    if (past.length > historyLimit)
      button(nextList, "Show more downloads", async () => {
        historyLimit += 50;
        renderHistory();
      });
    if (!nextList.childElementCount) {
      const filtering = query || days || !showCompleted.checked || !showCanceled.checked || !showFailed.checked || !showPending.checked;
      el("p", filtering ? "No downloads match. Try a different search or clear the filters." : "No downloads yet. Choose a card in Browse to get started.", nextList).className = "muted";
    }
    historyList.replaceChildren(...Array.from(nextList.childNodes));
    if (focusId && focusAction) {
      const rows = Array.from(historyList.querySelectorAll(".history-item"));
      const row = rows.find((item) => item.dataset.captureId === focusId);
      const action = row ? Array.from(row.querySelectorAll("button")).find((b) => b.dataset.action === focusAction) : undefined;
      (action || rows[Math.min(focusIndex, rows.length - 1)]?.querySelector("button") || filtersButton).focus({ preventScroll: true });
    }
    panels.recent.scrollTop = scrollTop;
    panels.recent.scrollLeft = scrollLeft;
  }
  historySearch.oninput = () => {
    historyLimit = 50;
    renderHistory();
  };
  async function loadList(force = false) {
    if (force)
      listVersion = undefined;
    const seq = ++listRequest;
    if (force && historyLoadError) {
      historyLoadError = "";
      renderHistory();
    }
    let data;
    try {
      data = await request("list", { version: force ? undefined : listVersion, force });
    } catch (error) {
      if (!disposed && seq === listRequest && !managerLoaded) {
        historyLoadError = "Could not load history. Use Refresh to try again.";
        renderHistory();
      }
      throw error;
    }
    if (disposed || seq !== listRequest)
      return;
    historyLoadError = "";
    if (!data.unchanged)
      for (const source of sourceIds2)
        browsers[source].setDownloaded(data.downloadedKeys || []);
    if (!data.unchanged) {
      const fingerprint = JSON.stringify(data.captures || []);
      if (fingerprint !== listFingerprint) {
        captures = data.captures || [];
        listFingerprint = fingerprint;
        historyDataRevision++;
      }
    }
    listVersion = data.version;
    serverActive = (data.active || []).filter((job) => !completedDownloads.has(job.id));
    lastListAt = Date.now();
    managerLoaded = true;
    acceptQueue(data.queue);
    showQueue();
    renderHistory();
  }
  selectTab("janitor", false);
  function showReceipt(receipt, id = reviewId) {
    if (!receiptBox || id !== reviewId)
      return;
    syncReviewControls?.(receipt);
    if (!receipt)
      return;
    receiptBox.dataset.state = receipt.status;
    if (receipt.status === "running") {
      receiptBox.textContent = `Saving ${receipt.name}… ${receipt.progress} of ${receipt.total || "…"} lore entries.`;
      return;
    }
    if (receipt.status === "done") {
      receiptBox.textContent = `Saved ${receipt.name} to Characters with ${receipt.bookIds.length} attached lorebook(s).`;
      return;
    }
    receiptBox.textContent = (receipt.status === "failed" ? "Save can be retried. " : "This save needs review before another attempt. ") + (receipt.error || "") + (receipt.recoveryItems?.length ? `
` + receipt.recoveryItems.map((item) => `${item.kind}: ${item.name} (${item.id})`).join(`
`) : (receipt.characterId ? `
Character: ${receipt.characterId}` : "") + (receipt.bookIds?.length ? `
Lorebooks: ${receipt.bookIds.join(", ")}` : ""));
  }
  async function review(id, draft) {
    modal?.dismiss();
    modal = ctx.ui.showModal({ title: "Review extraction", width: 900, maxHeight: 900, persistent: true });
    const coveredInfo = infoPopup;
    coveredInfo?.setCovered(true);
    let body = document.createElement("div");
    body.className = "jar-native";
    modal.root.append(body);
    reviewId = id;
    const reviewModal = modal;
    const loading = el("div", "", body);
    loading.className = "review-loading";
    loading.setAttribute("role", "status");
    const icon = el("span", "", loading);
    icon.setAttribute("aria-hidden", "true");
    const spin = spinnerSlot(icon, ctx.components, 24);
    spin(true);
    const message = el("span", "Loading retrieved card…", loading);
    const close = button(body, "Close", async () => reviewModal.dismiss());
    let disposeReview;
    modal.onDismiss(() => {
      spin(false);
      disposeReview?.();
      if (modal === reviewModal) {
        modal = null;
        reviewId = null;
        receiptBox = null;
        syncReviewControls = null;
        if (coveredInfo === infoPopup)
          coveredInfo?.setCovered(false);
      }
    });
    close.focus({ preventScroll: true });
    let card;
    try {
      card = await request("preview", { id });
    } catch (error) {
      if (disposed || modal !== reviewModal)
        return;
      spin(false);
      message.textContent = error.message || "Could not load the retrieved card.";
      button(body, "Retry", () => review(id));
      return;
    }
    if (disposed || modal !== reviewModal)
      return;
    spin(false);
    if (sourceIds2.includes(card.mediaSource))
      browsers[card.mediaSource].noteMedia(card.mediaCardId, card.mediaBadge);
    renderCard(card, draft);
    function renderCard(card, draft) {
      const nextBody = document.createElement("div");
      if (draft)
        card.reviewDraft = draft;
      let saving = false;
      const view = createCardReview(nextBody, card), { selected, recoveryHelp } = view;
      const slot = reviewModal.root, hostHeader = slot.parentElement?.previousElementSibling;
      if (slot.hasAttribute("data-spindle-modal") && hostHeader?.querySelector("h3")?.textContent === "Review extraction") {
        hostHeader.style.display = "none";
        slot.parentElement.style.padding = "0";
        slot.parentElement.style.maxHeight = "inherit";
        slot.style.maxHeight = "inherit";
      }
      const footer = view.actions;
      const save = button(footer, "Save card", async () => {
        saving = true;
        view.lock(true);
        view.allowDiscard(false);
        let receipt;
        try {
          receipt = await request("import", { id: card.id, fingerprint: card.fingerprint, loreCleanup: view.cleanupPlan(), books: [...selected] });
        } catch (error) {
          saving = false;
          view.lock(false);
          view.allowDiscard(!card.receipt);
          view.receiptBox.dataset.state = "failed";
          view.receiptBox.textContent = error.message;
          say(error.message, true);
          return;
        }
        saving = false;
        if (modal === reviewModal)
          showReceipt(receipt, id);
        if (receipt.status === "running") {
          importId = id;
          save.hidden = true;
          say("");
        } else if (receipt.status === "done") {
          save.hidden = true;
          say("");
        }
        await loadList();
      }, true);
      save.prepend(reviewIcon("save"));
      if (card.receipt?.status === "running")
        importId = id;
      const recheck = button(footer, "Recheck interrupted save", async () => {
        const result = await request("recover", { id });
        if (modal === reviewModal)
          showReceipt(result, id);
        if (result.status === "done")
          say(`${result.name} was saved successfully. No duplicate was created.`);
        else if (result.status === "failed")
          say("The incomplete items are gone. You can retry Save card.");
        await loadList();
      });
      recheck.className = "review-recheck";
      const syncControls = (receipt) => {
        card.receipt = receipt;
        save.disabled = !card.ready || saving;
        save.hidden = !!receipt && receipt.status !== "failed";
        recheck.hidden = recoveryHelp.hidden = !["partial", "interrupted"].includes(receipt?.status);
        view.lock(saving || !!receipt && receipt.status !== "failed");
        view.allowDiscard(!receipt && !saving);
        if (!receipt) {
          view.receiptBox.dataset.state = card.ready ? "ready" : "incomplete";
          view.receiptBox.textContent = card.ready ? "Ready to save" : "Extraction incomplete";
        }
      };
      button(footer, "Close", async () => reviewModal.dismiss());
      button(view.discardActions, "Discard download", async () => {
        save.disabled = true;
        view.lock(true);
        try {
          await discard(card.id);
        } catch (error) {
          save.disabled = !card.ready;
          view.lock(false);
          throw error;
        }
      });
      disposeReview?.();
      body.replaceWith(nextBody);
      body = nextBody;
      disposeReview = () => view.dispose();
      receiptBox = view.receiptBox;
      syncReviewControls = syncControls;
      showReceipt(card.receipt, id);
      body.tabIndex = -1;
      body.focus({ preventScroll: true });
    }
  }
  async function poll() {
    if (disposed || polling || recovery.active)
      return;
    polling = true;
    let checkingJob = null;
    try {
      if (activeJob) {
        checkingJob = activeJob;
        const job = await request("job", { id: activeJob });
        checkingJob = null;
        if (disposed)
          return;
        if (job.operation)
          foregroundOperation = job.operation;
        if (job.status === "running") {
          if (job.download && (observed?.id !== activeJob || observed?.canceling !== !!job.cancelRequested)) {
            observed = { ...job.download, id: activeJob, canceling: !!job.cancelRequested };
            if (selectedTab === "recent")
              renderHistory();
          }
          if (!foregroundOperation?.endsWith("-login"))
            say(job.cancelRequested ? "Canceling the current extraction…" : job.message || "Extracting…");
        } else {
          const completedJob = activeJob;
          const verify = showDatacat && job.operation === "datacat-inspect" && job.status === "failed" && job.verificationRequired === true && typeof job.retryPath === "string";
          if (!verify) {
            const result = await request("ack-job", { id: activeJob });
            acceptQueue(result?.queue);
          }
          activeJob = null;
          foregroundOperation = null;
          resourcesFreed();
          if (job.operation === "accounts-check")
            accountPanel.checkState(null);
          clearCancelRetry();
          loginView?.finish();
          loginView = null;
          observed = null;
          serverActive = serverActive.filter((item) => item.id !== completedJob);
          const finished = current;
          if (!verify)
            current = null;
          showQueue();
          const source = job.operation ? operationSource(job.operation) : activeBrowse?.source || "janitor";
          activeBrowse = null;
          if (job.status === "canceled") {
            say(job.operation?.endsWith("-login") || job.operation === "datacat-verify" ? "Sign-in canceled." : "Extraction canceled.");
          } else if (job.status === "failed") {
            say(job.error, true);
            if (completedJob === infoJob) {
              infoPopup?.error(job.error);
              infoJob = null;
            }
            if ((job.operation === "browse" || job.operation?.endsWith("-browse")) && !pendingBrowse.has(source))
              browsers[source]?.error(job.error);
            if (verify)
              verifyExtraction(job.retryPath, completedJob, finished?.name || job.download?.name || job.retryPath);
            else if (finished)
              downloadError(finished.name, job.error || "Extraction failed.");
          } else if (job.accounts) {
            accountRead++;
            showAccounts(job.accounts, job.operation?.endsWith("-login") ? source : undefined);
            say(job.operation === "accounts-check" ? "Account status checked." : "Signed in.");
          } else if (job.info) {
            noteInfoMedia(source, job.info);
            if (completedJob === infoJob) {
              infoPopup?.show(job.info);
              infoJob = null;
            }
            say("");
          } else if (job.catalog) {
            if (!pendingBrowse.has(source))
              browsers[source]?.show({ ...job.catalog, source });
            say("");
            if (opened && isBrowser(selectedTab))
              browsers[selectedTab].load();
          } else {
            if (job.captureId)
              say((finished?.name || job.download?.name || "Your card") + " is ready to review in the download manager.");
            else
              say("Access verified. Choose a card, then select Extract.");
          }
          if (selectedTab === "recent" && (job.captureId || job.download || finished || job.status === "canceled"))
            await loadList();
          if (job.operation === "datacat-inspect" && job.captureId)
            indicator.challenge(false);
          if (job.operation === "datacat-verify" && job.status === "done")
            refreshSources(["datacat"]);
          if (job.status === "failed" || job.accounts || job.operation === "datacat-verify")
            readAccounts();
          accountPanel.busy(false);
        }
      }
      await flushAccountAction();
      await readSafety();
      if (!draining && !closingVerification) {
        const state = await request("state");
        if (disposed)
          return;
        syncDownloads(state);
        needsState = false;
      }
      pollDownloads();
      if (Date.now() - lastListAt > 3000)
        await loadList();
      if (needsState && !closingVerification && !activeJob && !starting) {
        const state = await request("state");
        if (disposed)
          return;
        restoreDownloads(state);
        foregroundOperation = null;
        needsState = false;
      }
      if (!activeJob && selectedTab === "recent" && serverActive.length) {
        const job = await request("job", { id: serverActive[0].id }).catch((error) => {
          if (String(error.message).includes("no longer available"))
            return null;
          throw error;
        });
        if (!job || job.status !== "running" || !!job.cancelRequested !== !!serverActive[0]?.canceling)
          await loadList();
      }
      if (importId) {
        const receipt = await request("receipt", { id: importId });
        if (reviewId === importId)
          showReceipt(receipt);
        if (receipt?.status !== "running") {
          importId = null;
          loadList().catch(() => {});
          say(receipt?.status === "done" ? "" : receipt?.error || "Save status unavailable.", receipt?.status !== "done");
        }
      }
      if (!recovery.active)
        pollFailed = false;
      showQueue();
    } catch (e) {
      pollFailed = true;
      showQueue();
      say(e.message, true);
      if (checkingJob && activeJob === checkingJob && (e.code === "DOWNLOAD_JOB_MISSING" || e.message.includes("no longer available"))) {
        clearCancelRetry();
        loginView?.finish();
        loginView = null;
        await request("ack-job", { id: checkingJob }).catch(() => {});
        if (activeJob === infoJob) {
          infoPopup?.error(e.message);
          infoJob = null;
        }
        if (activeBrowse)
          browsers[activeBrowse.source].error(e.message);
        if (current)
          downloadError(current.name, e.message);
        serverActive = serverActive.filter((row) => row.id !== activeJob);
        observed = null;
        current = null;
        activeJob = null;
        foregroundOperation = null;
        accountPanel.checkState(null);
        activeBrowse = null;
        showQueue();
        await flushAccountAction();
      }
    } finally {
      polling = false;
      if (!disposed)
        accountPanel.busy(!!activeJob || starting);
      drainDownloads();
      flushAccountAction();
      flushInfo();
      flushAccountCheck();
      flushBrowse();
    }
  }
  let timer, ticking = false, pollAgain = false;
  async function tick() {
    if (disposed)
      return;
    if (ticking) {
      pollAgain = true;
      return;
    }
    ticking = true;
    try {
      if (initializing)
        flushBrowse();
      else if (!startupFailed)
        await poll();
    } finally {
      ticking = false;
      clearTimeout(timer);
      const workPending = !!(activeJob || starting || reads.size || importId || downloads.size || waiting.length || serverActive.length || needsState || pendingAccount);
      if (!disposed)
        timer = setTimeout(tick, frontendPollDelay({ again: pollAgain, urgentRead: !!(activeBrowse || infoJob), failed: pollFailed, visible: opened && panelVisibility.visible(), workPending }));
      pollAgain = false;
    }
  }
  function wakePoll() {
    clearTimeout(timer);
    pollDownloads(true);
    tick();
  }
  const refreshRecent = () => {
    if (selectedTab === "recent")
      loadList().catch((error) => say(error.message, true));
  };
  const win = document.defaultView;
  let backgrounded = document.visibilityState === "hidden";
  function resume() {
    if (disposed)
      return;
    if (!recovery.active) {
      for (const read of reads.values())
        read.resumed = true;
      helperTransport.interruptReads();
    }
    recovery.retry(true);
  }
  const visibility = () => {
    if (document.visibilityState === "hidden") {
      backgrounded = true;
      syncBackground();
      if (infoPopup)
        publishActivity(false);
      return;
    }
    syncBackground();
    if (infoPopup)
      publishActivity(true);
    if (backgrounded) {
      backgrounded = false;
      resume();
    } else if (!recovery.active) {
      refreshRecent();
      wakePoll();
    }
  };
  const pageShow = (e) => {
    if (e.persisted) {
      backgrounded = false;
      resume();
    }
  };
  const offline = () => recovery.interrupt();
  document.addEventListener("visibilitychange", visibility);
  win?.addEventListener("pageshow", pageShow);
  win?.addEventListener("online", resume);
  win?.addEventListener("offline", offline);
  function activatePulls() {
    opened = true;
    panelVisibility.activated();
    syncBackground();
    onboarding.activate();
    browseSetup.activate();
    if (isBrowser(selectedTab))
      browsers[selectedTab].load();
    if (recovery.active) {
      recovery.retry();
      return;
    }
    wakeReads();
    if (initialized)
      readAccounts();
    refreshRecent();
    wakePoll();
    flushBrowse();
  }
  const offActivation = tab.onActivate(activatePulls);
  function showStartupError(message) {
    startupFailed = true;
    if (pendingAccount || accountCheckPending) {
      cancelWaitingAccount();
      accountCheckPending = false;
      accountPanel.checkState(null);
      accountPanel.error(message);
    }
    indicator.unavailable();
    filterPanel.loadError();
    const sources = new Set(pendingBrowse.keys());
    if (isBrowser(selectedTab))
      sources.add(selectedTab);
    for (const source of sources)
      browsers[source].error(message, true);
    pendingBrowse.clear();
  }
  function restoreDownloads(state) {
    if (!starting) {
      activeJob = state.currentDownload ? null : state.jobId || null;
    }
    syncDownloads(state);
  }
  function syncDownloads(state) {
    if (state.queue && state.queue.revision < queueRevision)
      return;
    if (state.downloads)
      downloads.clear();
    for (const [source, item] of Object.entries(state.downloads || {}))
      if (sourceIds.includes(source) && item?.id && item.id !== verification?.id && !completedDownloads.has(item.id))
        downloads.set(source, item);
    if (state.jobId && state.currentDownload?.source && !completedDownloads.has(state.jobId))
      downloads.set(state.currentDownload.source, { ...state.currentDownload, id: state.jobId });
    acceptQueue(state.queue);
    showQueue();
    pollDownloads();
  }
  async function initialize(restoredState) {
    if (initializing) {
      if (restoredState)
        deferredState = restoredState;
      return;
    }
    initializing = true;
    initialized = false;
    browseReady = false;
    startupFailed = false;
    for (const source of sourceIds2)
      browsers[source].clearStartupError();
    try {
      const state = restoredState ?? await request("state", {}, startupTimeout);
      if (disposed)
        return;
      browsers.datacat?.loadDatacatTokens(state.filters?.datacatTokens);
      filterPanel.load(state.filters?.excludedTags || [], state.filters?.includeNsfw === true);
      restoreDownloads(state);
      browseSetup.refresh();
      readAccounts(true);
      browseReady = true;
      flushAccountAction();
      if (pendingChubSelection)
        selectTab("chub");
      if (opened && isBrowser(selectedTab))
        browsers[selectedTab].load();
      flushBrowse();
      accountPanel.busy(!!activeJob);
      readAccounts(true);
      await Promise.all([loadList().catch((e) => say(e.message, true)), readSafety(true)]);
      if (disposed)
        return;
      const savedImport = state.importId || state.captureId;
      if (savedImport) {
        const receipt = await request("receipt", { id: savedImport });
        if (receipt?.status === "running")
          importId = savedImport;
        else if (["partial", "interrupted"].includes(receipt?.status))
          say("A save needs attention in the download manager.");
      }
    } catch (e) {
      if (disposed)
        return;
      if (!browseReady && e.retryable === true && !recovery.active)
        recovery.interrupt();
      if (!recovery.active) {
        if (browseReady)
          say(e.message, true);
        else if (!retryAfterSetup)
          showStartupError(e.message);
      }
    } finally {
      initializing = false;
      initialized = browseReady;
      const retrySetup = retryAfterSetup;
      retryAfterSetup = false;
      if (deferredState) {
        const snapshot = deferredState;
        deferredState = undefined;
        if (!disposed && !initialized) {
          initialize(snapshot);
          return;
        }
      }
      if (retrySetup && !disposed && !initialized && !recovery.active) {
        initialize();
        return;
      }
      if (!disposed) {
        flushAccountCheck();
        flushBrowse();
        wakePoll();
      }
    }
  }
  initialize();
  return () => {
    clearInterval(activityTimer);
    publishActivity(false);
    developerSettings.dispose();
    for (const [key, read] of reads)
      cancelRead(key, read);
    panelVisibility.dispose();
    widthObserver?.disconnect();
    winForLayout?.removeEventListener("resize", placeBrowseHeader);
    indicator.dispose();
    recovery.dispose();
    for (const read of reads.values()) {
      clearTimeout(read.timer);
      read.detail?.reject(Error("Character Browser is closed."));
    }
    reads.clear();
    win?.removeEventListener("pageshow", pageShow);
    win?.removeEventListener("online", resume);
    win?.removeEventListener("offline", offline);
    disposed = true;
    for (const check of downloadChecks.values())
      clearTimeout(check.timer);
    downloadChecks.clear();
    onboarding.dispose();
    browseSetup.dispose();
    spinHistory(false);
    loginView?.dismiss();
    loginView = null;
    chubWarning.dispose();
    clearTimeout(timer);
    clearTimeout(statusTimer);
    verificationPopup?.dismiss();
    downloadManager.dispose();
    safetyPanel.dispose();
    linkedAccount?.dispose();
    accountPanel.dispose();
    filterPanel.dispose();
    for (const source of sourceIds2)
      browsers[source].dispose();
    infoPopup?.dismiss();
    helperTransport.dispose();
    document.removeEventListener("visibilitychange", visibility);
    offActivation();
    modal?.dismiss();
    removeStyle();
    tab.destroy();
  };
}
export {
  setup
};
