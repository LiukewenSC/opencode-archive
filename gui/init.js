// OpenCode Archive (OpenCode Desktop GUI plugin, contract 1.22).
// Adds server-side session archiving to Desktop:
//   - /archive and /unarchive slash commands
//   - Archive/Unarchive current session in the command palette
//   - Archive in the sidebar session row right-click menu

const plugin = require("@opencode/plugin");

module.exports = plugin.defineWindow((ctx) => {
  const I18n = ctx.GetService("I18n");
  const Server = ctx.GetService("Server");
  const Sessions = ctx.GetService("Sessions");
  const Toast = ctx.GetService("Toast");

  function tr(key, args) {
    return I18n && I18n.T ? I18n.T(key, args) : key;
  }

  function failure(res) {
    if (!res) return tr("error.noResponse");
    if (res.error) return res.error;
    if (res.status) return tr("error.http", { status: res.status });
    return tr("error.requestFailed");
  }

  function findSession(sessionId) {
    if (!sessionId) return null;
    const routed = Sessions.Routed();
    if (routed && routed.id === sessionId) return routed;
    const all = Sessions.List({ server: "*" }) || [];
    const found = all.find((session) => session.id === sessionId);
    if (found) return found;
    return Sessions.Get(sessionId);
  }

  async function setArchived(session, archived) {
    if (!session) throw new Error(tr("error.noSession"));
    if (session.parentId) throw new Error(tr("error.childSession"));
    const options = session.serverId ? { server: session.serverId } : undefined;
    const res = await Server.RequestAsync(
      "PATCH",
      "/api/session/" + Server.EncodeUri(session.id),
      { archived: archived },
      options
    );
    if (!res || !res.ok) throw new Error(failure(res));
  }

  async function changeArchived(session, archived) {
    try {
      await setArchived(session, archived);
      Toast.Success(
        tr(archived ? "toast.archived" : "toast.unarchived"),
        session.title || session.id
      );
    } catch (err) {
      Toast.Error(
        tr(archived ? "toast.archiveFailed" : "toast.unarchiveFailed"),
        String(err && err.message ? err.message : err)
      );
    }
  }

  ctx.AddCommand({
    id: "archive",
    title: tr("command.archive.title"),
    description: tr("command.archive.description"),
    keywords: tr("command.archive.keywords"),
    group: tr("command.group"),
    section: "session",
    order: 240,
    slash: { name: "archive" },
    requiresSession: true,
    run: async () => {
      await changeArchived(Sessions.Routed(), true);
    },
  });

  ctx.AddCommand({
    id: "unarchive",
    title: tr("command.unarchive.title"),
    description: tr("command.unarchive.description"),
    keywords: tr("command.unarchive.keywords"),
    group: tr("command.group"),
    section: "session",
    order: 241,
    slash: { name: "unarchive" },
    requiresSession: true,
    run: async () => {
      await changeArchived(Sessions.Routed(), false);
    },
  });

  ctx.AddMenuItem({
    menu: "session.row",
    id: "archive-row",
    title: tr("menu.archive"),
    order: 50,
    when: (sessionId) => Boolean(sessionId),
    run: (sessionId) => {
      if (!sessionId) return;
      void changeArchived(findSession(sessionId), true);
    },
  });
});
