"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function tomlValue(source, key) {
  const match = source.match(new RegExp("^" + key + "\\s*=\\s*(.+)$", "m"));
  assert.ok(match, "missing plugin.toml key: " + key);
  return JSON.parse(match[1].trim());
}

// --- Manifest and package metadata ---
const pkg = JSON.parse(read("package.json"));
assert.strictEqual(pkg.name, "@liukewen/opencode-archive");
assert.strictEqual(pkg.version, "0.1.0");
assert.strictEqual(pkg.exports["./gui-experimental"], "./gui/plugin.toml");
assert.deepStrictEqual(pkg.files, ["gui", "README.md", "LICENSE"]);
assert.strictEqual(pkg.publishConfig.access, "public");

const manifest = read("gui/plugin.toml");
assert.strictEqual(tomlValue(manifest, "id"), "opencode-archive");
assert.strictEqual(tomlValue(manifest, "name"), "OpenCode Archive");
assert.strictEqual(tomlValue(manifest, "version"), pkg.version);
assert.strictEqual(tomlValue(manifest, "contract"), "1.22");
assert.deepStrictEqual(tomlValue(manifest, "capabilities"), ["server-write"]);
assert.strictEqual(tomlValue(manifest, "entry"), "init.js");
assert.ok(tomlValue(manifest, "description").length > 0);
assert.ok(fs.existsSync(path.join(root, "gui", tomlValue(manifest, "entry"))));

// --- Locales ---
const localeKeys = [
  "menu.archive",
  "command.group",
  "command.archive.title",
  "command.archive.description",
  "command.archive.keywords",
  "command.unarchive.title",
  "command.unarchive.description",
  "command.unarchive.keywords",
  "toast.archived",
  "toast.unarchived",
  "toast.archiveFailed",
  "toast.unarchiveFailed",
  "error.noSession",
  "error.childSession",
  "error.noResponse",
  "error.requestFailed",
  "error.http",
];
const locales = {};
for (const lang of ["en", "zh", "zht"]) {
  const data = JSON.parse(read(`gui/locales/${lang}.json`));
  assert.deepStrictEqual(Object.keys(data).sort(), [...localeKeys].sort(), `${lang} locale keys mismatch`);
  for (const key of localeKeys) {
    assert.strictEqual(typeof data[key], "string", `${lang}.${key} must be a string`);
    assert.ok(data[key].length > 0, `${lang}.${key} must not be empty`);
  }
  locales[lang] = data;
}
assert.strictEqual(locales.en["command.archive.title"], "Archive current session");
assert.strictEqual(locales.zh["command.archive.title"], "归档当前会话");
assert.strictEqual(locales.zht["command.archive.title"], "歸檔目前會話");

// --- Load the plugin with a fake @opencode/plugin host ---
const originalLoad = Module._load;
let defineWindow = null;
Module._load = function (request, parent, isMain) {
  if (request === "@opencode/plugin") {
    return {
      defineWindow(fn) {
        defineWindow = fn;
        return fn;
      },
    };
  }
  return originalLoad.apply(this, arguments);
};
let exported;
try {
  exported = require("../gui/init.js");
} finally {
  Module._load = originalLoad;
}
assert.strictEqual(typeof defineWindow, "function", "plugin must call defineWindow");
assert.strictEqual(exported, defineWindow);

function makeI18n(catalog) {
  return {
    T(key, args) {
      let text = Object.prototype.hasOwnProperty.call(catalog, key) ? catalog[key] : key;
      if (args) {
        for (const [name, value] of Object.entries(args)) {
          text = text.replace(new RegExp("\\{\\{" + name + "\\}\\}", "g"), String(value));
        }
      }
      return text;
    },
  };
}

function setup({ lang = "en", routed = null, list = [], get, onRequest } = {}) {
  const commands = new Map();
  const menus = [];
  const requests = [];
  const toasts = [];
  const sessions = {
    listOptions: [],
    Routed() {
      return routed;
    },
    List(options) {
      sessions.listOptions.push(options);
      return list;
    },
    Get(id, server) {
      if (get !== undefined) return typeof get === "function" ? get(id, server) : get;
      const all = list.concat(routed ? [routed] : []);
      return all.find((session) => session.id === id && (server === undefined || session.serverId === server)) || null;
    },
  };
  const server = {
    EncodeUri(text) {
      return encodeURIComponent(text);
    },
    async RequestAsync(method, requestPath, body, options) {
      const call = { method, path: requestPath, body, options };
      requests.push(call);
      if (onRequest) return onRequest(call);
      return { ok: true, status: 200, json: {}, text: "", error: undefined };
    },
  };
  const toast = {
    Success(title, description) {
      toasts.push({ kind: "success", title, description });
    },
    Error(title, description) {
      toasts.push({ kind: "error", title, description });
    },
  };
  const services = { I18n: makeI18n(locales[lang]), Server: server, Sessions: sessions, Toast: toast };
  const ctx = {
    GetService(name) {
      assert.ok(Object.prototype.hasOwnProperty.call(services, name), "unexpected service: " + name);
      return services[name];
    },
    AddCommand(spec) {
      assert.ok(!commands.has(spec.id), "duplicate command: " + spec.id);
      commands.set(spec.id, spec);
    },
    AddMenuItem(spec) {
      menus.push(spec);
    },
  };
  defineWindow(ctx);
  return { commands, menus, requests, toasts, sessions };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function main() {
// --- Registration and localized labels ---
{
  const app = setup({ lang: "zh" });
  assert.deepStrictEqual([...app.commands.keys()].sort(), ["archive", "unarchive"]);

  const archive = app.commands.get("archive");
  assert.strictEqual(archive.title, "归档当前会话");
  assert.strictEqual(archive.group, "会话");
  assert.strictEqual(archive.section, "session");
  assert.strictEqual(archive.requiresSession, true);
  assert.deepStrictEqual(archive.slash, { name: "archive" });
  assert.strictEqual(typeof archive.run, "function");

  const unarchive = app.commands.get("unarchive");
  assert.strictEqual(unarchive.title, "取消归档当前会话");
  assert.strictEqual(unarchive.requiresSession, true);
  assert.deepStrictEqual(unarchive.slash, { name: "unarchive" });

  assert.strictEqual(app.menus.length, 1);
  const menu = app.menus[0];
  assert.strictEqual(menu.menu, "session.row");
  assert.strictEqual(menu.id, "archive-row");
  assert.strictEqual(menu.title, "归档");
  assert.strictEqual(menu.when("ses_1"), true);
  assert.strictEqual(menu.when(""), false);
}

// --- Archive and unarchive commands ---
{
  const session = { id: "ses/a b", title: "My session", serverId: "local" };
  const app = setup({ routed: session });
  await app.commands.get("archive").run();
  assert.strictEqual(app.requests.length, 1);
  assert.deepStrictEqual(app.requests[0], {
    method: "PATCH",
    path: "/api/session/ses%2Fa%20b",
    body: { archived: true },
    options: { server: "local" },
  });
  assert.deepStrictEqual(app.toasts, [
    { kind: "success", title: "Session archived", description: "My session" },
  ]);
}
{
  const session = { id: "ses_remote", title: "", serverId: "srv-2" };
  const app = setup({ routed: session });
  await app.commands.get("unarchive").run();
  assert.deepStrictEqual(app.requests[0], {
    method: "PATCH",
    path: "/api/session/ses_remote",
    body: { archived: false },
    options: { server: "srv-2" },
  });
  assert.deepStrictEqual(app.toasts, [
    { kind: "success", title: "Session unarchived", description: "ses_remote" },
  ]);
}

// --- Missing session and child session guards ---
{
  const app = setup({ routed: null });
  await app.commands.get("archive").run();
  assert.strictEqual(app.requests.length, 0);
  assert.deepStrictEqual(app.toasts, [
    { kind: "error", title: "Could not archive session", description: "No session is open." },
  ]);

  const app2 = setup({ routed: null });
  await app2.commands.get("unarchive").run();
  assert.strictEqual(app2.requests.length, 0);
  assert.deepStrictEqual(app2.toasts, [
    { kind: "error", title: "Could not unarchive session", description: "No session is open." },
  ]);
}
{
  const child = { id: "ses_child", title: "Child", parentId: "ses_parent", serverId: "local" };
  const app = setup({ routed: child });
  await app.commands.get("archive").run();
  assert.strictEqual(app.requests.length, 0);
  assert.deepStrictEqual(app.toasts, [
    {
      kind: "error",
      title: "Could not archive session",
      description: "Child sessions cannot be archived on their own. Archive the parent session instead.",
    },
  ]);
}

// --- Error responses and localization ---
{
  const session = { id: "ses_1", title: "One", serverId: "local" };
  const cases = [
    [{ ok: false, status: 409, error: undefined }, "Request failed (HTTP 409)."],
    [{ ok: false, status: 500, error: "archive refused" }, "archive refused"],
    [{ ok: false, status: 0, error: undefined }, "Request failed."],
    [undefined, "No response from the server."],
  ];
  for (const [response, expected] of cases) {
    const app = setup({ routed: session, onRequest: () => response });
    await app.commands.get("archive").run();
    assert.strictEqual(app.requests.length, 1);
    assert.deepStrictEqual(app.toasts, [
      { kind: "error", title: "Could not archive session", description: expected },
    ]);
  }

  const zhApp = setup({
    lang: "zh",
    routed: session,
    onRequest: () => ({ ok: false, status: 409, error: undefined }),
  });
  await zhApp.commands.get("archive").run();
  assert.deepStrictEqual(zhApp.toasts, [
    { kind: "error", title: "归档失败", description: "请求失败（HTTP 409）" },
  ]);
}

// --- Session row menu ---
{
  const remote = { id: "ses_remote_row", title: "Remote row", serverId: "srv-3" };
  const app = setup({ routed: null, list: [remote], get: null });
  const result = app.menus[0].run(remote.id);
  assert.strictEqual(result, undefined);
  await tick();
  assert.deepStrictEqual(app.sessions.listOptions, [{ server: "*" }]);
  assert.deepStrictEqual(app.requests[0], {
    method: "PATCH",
    path: "/api/session/ses_remote_row",
    body: { archived: true },
    options: { server: "srv-3" },
  });
  assert.deepStrictEqual(app.toasts, [
    { kind: "success", title: "Session archived", description: "Remote row" },
  ]);
}
{
  const fallback = { id: "ses_fallback", title: "Fallback", serverId: "local" };
  const app = setup({
    routed: null,
    list: [],
    get: (id) => (id === fallback.id ? fallback : null),
  });
  app.menus[0].run(fallback.id);
  await tick();
  assert.deepStrictEqual(app.requests[0], {
    method: "PATCH",
    path: "/api/session/ses_fallback",
    body: { archived: true },
    options: { server: "local" },
  });
  assert.deepStrictEqual(app.toasts, [
    { kind: "success", title: "Session archived", description: "Fallback" },
  ]);
}
{
  const app = setup({ routed: null, list: [], get: null });
  app.menus[0].run("ses_missing");
  await tick();
  assert.strictEqual(app.requests.length, 0);
  assert.deepStrictEqual(app.toasts, [
    { kind: "error", title: "Could not archive session", description: "No session is open." },
  ]);
}

// --- No runtime dependencies on the host modules beyond @opencode/plugin ---
const init = read("gui/init.js");
assert.ok(!/require\(["'](?!@opencode\/plugin)/.test(init), "gui/init.js must only require the host @opencode/plugin module");
assert.ok(!/node_modules/.test(read("package.json")));

console.log("plugin.test.cjs: all checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
