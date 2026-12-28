"use strict";
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const data = require("./data");
const source = require("./source");
const board = require("./board");
const sidebar = require("./sidebar");

// Márgenes del área del chat dentro de la ventana, y los de la fila dentro de la barra.
const AREA = { top: 36, edge: 8, row: 14 };

module.exports = plugin.defineWindow((ctx) => {
    const App = ctx.GetService("App"), Tabs = ctx.GetService("Tabs"), Layout = ctx.GetService("Layout");
    const System = ctx.GetService("System"), Models = ctx.GetService("Models"), Sessions = ctx.GetService("Sessions"), Toast = ctx.GetService("Toast");
    const signal = ctx.CreateSignal();
    const changed = () => signal.Fire();
    const feed = source(ctx, changed);
    const Store = ctx.GetService("Store"), savedWidth = Store.Value("barra", 240), savedOpen = Store.Value("abierta", true);
    // Rune Chats, si está: abre chats en columnas y dice cuánto lugar ocupan.
    const Chats = ctx.GetService("Contracts").Use("rune-chats");
    let shown = false, beside = false, feeding = 0, turns = 0, bar = null, page = {};

    function close() {
        if (!shown) return;
        shown = false;
        follow();
        changed();
    }
    // Se lee a los servidores mientras alguno de los dos mapas esté a la vista.
    function follow() {
        const want = shown || beside;
        if (want === Boolean(feeding)) return;
        if (!want) {
            feeding = 0;
            return feed.close();
        }
        const mine = (feeding = ++turns);
        feed.open();
        // Los "hace 3 min" avanzan solo mientras se ven.
        task.spawn(async () => {
            while (mine === feeding) {
                await task.wait(30);
                if (mine === feeding) changed();
            }
        });
    }
    const shared = {
        changed,
        // El reloj del motor está en hora universal; el día tiene que ser el tuyo.
        today: (now) => data.dayStart(now, System.UtcOffset),
        version: () => feed.list().map((s) => [s.key, s.name, s.state, feed.of(s.key).version].join(":")).join(),
        servers: () => feed.list().map((s) => {
            const held = feed.of(s.key);
            return { key: s.key, name: held.name || s.name, local: s.isLocal, status: held.status, trees: data.trees(held.sessions, held.active, feed.status(s.key)) };
        }).sort((a, b) => b.local - a.local),
        modelName(node, short) {
            if (!node.model) return "Sin modelo";
            const info = Models.Get(node.provider, node.model);
            return [(info && info.modelName) || node.model, short ? "" : node.variant].filter(Boolean).join(" · ");
        },
    };
    function main(server, sessionId) {
        close();
        if (!Tabs.Open({ server, sessionId })) Toast.Show({ title: "No se pudo abrir la sesión", variant: "error" });
    }
    // Un clic reemplaza el último chat abierto desde acá; con Ctrl suma otra columna.
    function column(server, sessionId, add) {
        if (sessionId === page.sessionId) return Toast.Show({ title: "Ese agente ya es el chat principal" });
        const chats = Chats.Get();
        if (!chats || !chats.open(sessionId, server, { add })) main(server, sessionId);
    }
    const map = board({ ...shared, id: "agentes-mapa", close, open: main, other: () => (page.sessionId ? lateral : null) });
    const strip = board({ ...shared, id: "agentes-panel", side: true, open: column, other: () => toggle });
    function lateral() {
        close();
        Layout.OpenPanel("lateral");
    }
    function toggle() {
        if (shown) return close();
        shown = true;
        map.reset();
        follow();
        changed();
        task.delay(0.1, () => { if (shown) Layout.Focus("agentes-mapa"); });
    }
    // La fila: el panel al costado del chat. Sin un chat abierto no hay costado, va el mapa grande.
    function press(big) {
        if (shown || big || !page.sessionId || Layout.Narrow()) return toggle();
        Layout.TogglePanel("lateral");
    }
    // Elegir un chat, Inicio o Configuración vuelve a mostrar el área del chat.
    App.RouteChanged.Connect(close);

    const edge = () => (bar = bar || sidebar({ width: savedWidth.Get(), open: savedOpen.Get() }));
    function keep(change) {
        if (!change) return;
        const { width, open } = bar.state;
        savedWidth.Set(width);
        savedOpen.Set(open);
        if (shown) changed();
    }
    function measure(e) {
        if (e.width) keep(edge().measured(Math.round(e.width + AREA.row)));
    }
    // Vacío a propósito: sin algo en este borde la app no actualiza Layout.SideWidth().
    ctx.AddSlot({ id: "medida", at: "window.right", render: () => null });
    ctx.AddSlot({
        id: "mapa", at: "window.overlay",
        render: (view, props) => {
            signal.Version();
            page = { sessionId: props.sessionId, server: props.server };
            const near = Boolean(page.sessionId) && Layout.PanelState("lateral") === "visible";
            if (near !== beside) {
                beside = near;
                if (near) strip.reset();
                task.defer(() => { follow(); changed(); });
            }
            // Las columnas de Rune Chats achican la fila donde están el chat y su costado.
            const chats = Chats.Get(), taken = chats ? chats.width() : 0;
            const change = edge().read(Layout.SideWidth(), props.width - taken, [props.server, props.sessionId].join("|"), Date.now(), shown);
            if (change) task.defer(() => keep(true));
            if (!shown) return null;
            const left = bar.left + AREA.edge, w = props.width - left - AREA.edge, h = props.height - AREA.top - AREA.edge;
            return ui.box({
                key: "agentes", pin: { left, top: AREA.top }, w, h, fill: "bg-base", border: "border-weak", radius: 10, clip: 10, enter: "none", exit: "none",
            }, [map.render(view, w, h)]);
        },
    });
    // Cuántos trabajan o te esperan, a la vista también con el mapa cerrado. Es lo que la app ya sabe: no consulta nada.
    const working = () => (Sessions.List({ server: "*" }) || []).filter((s) => s.busy || /^waiting/.test(s.status || "")).length;
    let live = working();
    function recount() {
        const next = working();
        if (next === live) return;
        live = next;
        changed();
    }
    Sessions.Changed.Connect(recount);
    ctx.GetService("Servers").Changed.Connect(recount);
    ctx.AddSlot({
        id: "agentes", at: "sidebar.section", order: 11,
        render: (view) => {
            signal.Version();
            const on = shown || beside, color = on ? "text-chrome" : "text-faint";
            return view.Memo("fila", on + "|" + live, () => ui.box({ w: "full", h: 28 }, [
                ui.row({ key: "agentes-fila", w: "full", h: 28, px: 8, gap: 8, align: "center", radius: 6, fill: on ? "surface-press" : undefined }, [
                    ui.icon("rune-agentes", { size: 16, color }),
                    ui.text("Agentes", { size: 13, lineHeight: 16, color, noWrap: true, grow: 1 }),
                    live ? ui.icon("agente-en-curso", { size: 14, color: "status-warning" }) : null,
                    live ? ui.text(String(live), { size: 12, lineHeight: 16, color: "text-weak", noWrap: true, tabular: true }) : null,
                ].filter(Boolean)),
                ui.surface({
                    key: "agentes-abrir", pin: { left: 0, top: 0 }, w: "full", h: 28, radius: 6, placeholder: ui.hex("#00000000"), cursor: "default", label: live ? `Agentes, ${live} en curso` : "Agentes",
                    onPointerMove: measure,
                    onPointerDown: (e) => { measure(e); if (e.button === "left") press(Boolean(e.mod || e.ctrl)); },
                }),
            ]));
        },
    });
    ctx.AddPanel({
        id: "lateral", title: "Agentes", icon: "rune-agentes", launcher: false, width: 440,
        render: (view, props) => {
            signal.Version();
            return strip.render(view, props.width, props.height);
        },
    });
    ctx.AddMenuItem({
        menu: "session.panel", id: "lateral", order: 6, title: "Agentes", icon: "rune-agentes", keybind: ctx.id + ".lateral",
        opened: (id) => Layout.PanelState("lateral", id) !== "closed", run: lateral,
    });
    ctx.AddCommand({
        id: "lateral", title: "Agentes: abrir al costado del chat", description: "El mapa en el panel lateral; cada clic abre el chat en una columna", group: "Agentes",
        slash: { name: "agentes" }, keywords: "agents subagentes panel lateral columnas", bind: "mod+alt+x", editable: true, requiresSession: true, run: lateral,
    });
    ctx.AddCommand({
        id: "abrir", title: "Agentes: abrir o cerrar el mapa grande", description: "Todos los agentes y subagentes, por servidor", group: "Agentes",
        keywords: "agents subagentes organigrama servidores sesiones", bind: "mod+alt+m", editable: true, run: toggle,
    });
});