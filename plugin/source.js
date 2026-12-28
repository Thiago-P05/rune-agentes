"use strict";
// Lee las sesiones de cada servidor y las mantiene al día mientras el mapa está abierto.

const LIMIT = 500, PARENTS = 40, COALESCE = 0.4;
const DONE = { succeeded: 1, failed: 1, interrupted: 1 };
const EVENTS = ["session.execution.", "session.created", "session.deleted", "session.renamed", "session.model.selected",
    "session.agent.selected", "session.archived", "session.unarchived", "session.forked", "session.viewed", "permission.", "form."];

module.exports = function source(ctx, changed) {
    const server = ctx.GetService("Server"), servers = ctx.GetService("Servers"), sessions = ctx.GetService("Sessions");
    const held = new Map(), gone = new Set();
    let links = [], drawing = false, disposed = false;
    ctx.Disposing.Connect(() => { disposed = true; close(); });

    function draw() {
        if (drawing) return;
        drawing = true;
        task.delay(0.05, () => { drawing = false; if (!disposed) changed(); });
    }
    function of(key) {
        if (!held.has(key)) held.set(key, { key, sessions: new Map(), active: new Set(), touched: new Set(), status: "loading", version: 0, loading: false, again: false, waiting: false, asked: "" });
        return held.get(key);
    }
    async function get(key, path) {
        try {
            const answer = await server.RequestAsync("GET", path, undefined, { server: key });
            return answer.ok ? answer.json : null;
        } catch (e) {
            return null;
        }
    }
    const one = async (key, id) => {
        const json = await get(key, "/api/session/" + server.EncodeUri(id));
        const info = json && (json.data || json);
        return info && info.id ? info : null;
    };

    async function load(key) {
        const state = of(key);
        if (state.loading) { state.again = true; return; }
        state.loading = true;
        const [list, active, info] = await Promise.all([
            get(key, "/api/session?archived=false&order=desc&limit=" + LIMIT),
            get(key, "/api/session/active"),
            key === "local" ? get(key, "/api/info") : null,
        ]);
        if (info && info.hostname) state.name = info.hostname;
        if (list && Array.isArray(list.data)) {
            const found = new Map(list.data.map((info) => [info.id, info]));
            // Un subagente reciente puede colgar de una sesión que quedó fuera de la página.
            for (let level = 0; level < 4; level++) {
                const missing = [...new Set([...found.values()].map((i) => i.parentID).filter((id) => id && !found.has(id)))].slice(0, PARENTS);
                if (!missing.length) break;
                const parents = (await Promise.all(missing.map((id) => one(key, id)))).filter(Boolean);
                if (!parents.length) break;
                for (const info of parents) found.set(info.id, info);
            }
            for (const id of gone) found.delete(id);
            state.sessions = found;
            state.active = new Set(Object.keys((active && (active.data || active)) || {}));
            state.status = "ready";
        } else {
            state.status = "failed";
            state.active.clear();
        }
        state.version++;
        state.loading = false;
        draw();
        const again = state.again && links.length && held.get(key) === state;
        state.again = false;
        if (again) load(key);
    }

    function touch(state, id) {
        state.touched.add(id);
        if (state.waiting) return;
        state.waiting = true;
        task.delay(COALESCE, async () => {
            state.waiting = false;
            const ids = [...state.touched];
            state.touched.clear();
            if (!links.length) return;
            const found = await Promise.all(ids.map((id) => one(state.key, id)));
            for (const info of found) {
                if (!info || gone.has(info.id)) continue;
                if (info.time && info.time.archived) state.sessions.delete(info.id);
                else state.sessions.set(info.id, info);
            }
            state.version++;
            draw();
        });
    }

    function onEvent(event) {
        const state = held.get(event.serverId), data = event.data || {};
        const id = data.sessionID || (data.form && data.form.sessionID) || (data.info && data.info.id);
        if (!state || typeof id !== "string") return;
        if (state.loading) state.again = true;
        const run = event.type.startsWith("session.execution.") ? event.type.slice(18) : "";
        if (run === "started") state.active.add(id);
        else if (DONE[run]) {
            state.active.delete(id);
            const info = state.sessions.get(id);
            if (info) state.sessions.set(id, { ...info, outcome: run, time: { ...info.time, idle: Date.now() } });
        }
        if (event.type === "session.deleted") { gone.add(id); state.sessions.delete(id); state.active.delete(id); }
        else touch(state, id);
        state.version++;
        draw();
    }

    const list = () => servers.List() || [];
    // Carga los servidores nuevos y los que cambiaron de estado; olvida los que se quitaron.
    function refresh(every) {
        const now = list();
        for (const key of [...held.keys()]) if (!now.some((s) => s.key === key)) held.delete(key);
        for (const s of now) {
            const state = of(s.key), asked = s.state || "listed";
            if (!every && state.asked === asked && state.status !== "failed") continue;
            state.asked = asked;
            load(s.key);
        }
    }
    function open() {
        close();
        for (const prefix of EVENTS) links.push(server.OnEvent(prefix, { server: "*" }).Connect(onEvent));
        links.push(servers.Changed.Connect(() => {
            refresh(false);
            draw();
        }));
        links.push(server.Connected.Connect((up) => { if (up) refresh(true); }));
        refresh(true);
    }
    function close() {
        for (const link of links) link.Disconnect();
        links = [];
    }
    const status = (key) => (id) => { const s = sessions.Get(id, key); return s ? s.status : undefined; };

    return { list, of, open, close, status };
};