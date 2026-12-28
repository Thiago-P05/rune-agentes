"use strict";
// La app no dice si la barra está a la vista ni cuánto mide. Se deduce de Layout.SideWidth(), el
// ancho que le tocaría al panel lateral: lo que queda de la ventana sin la barra ni el chat. Al
// esconder, mostrar o estirar la barra cambia en el momento. Las cuentas son las de la app
// (features/panels/src/width.rs).

const GAPS = 24, NEAR = 1, CALM = 400, STEP = 40; // al estirar la barra, la app avisa de a 32
const CHAT = 600, CHAT_FIT = 450, CHAT_MIN = 400, SIDE_MIN = 320, SIDE_FIT = [480, 800];
const near = (a, b) => Math.abs(a - b) <= NEAR;

function chatMax(room, floor, pane) {
    const least = floor + SIDE_MIN;
    return room < least ? (room * floor) / least : Math.max(floor, room - pane);
}
// El chat nunca se estiró a mano: el resultado sale exacto.
const usual = (side, room) => SIDE_FIT.some((pane) => near(side, room - Math.min(CHAT, chatMax(room, CHAT_FIT, pane))));
// El chat tiene un ancho propio, deducido de la medida anterior: qué daría con otro lugar libre.
const custom = (side, room, next) => next - Math.min(room - side, chatMax(next, CHAT_MIN, SIDE_MIN));

module.exports = function sidebar(start) {
    let { width, open } = start, last = null, calm = 0;
    const room = (shows) => last.total - GAPS - (shows ? width : 0);

    // Devuelve si algo cambió. `place` identifica la página: cada chat guarda su propio ancho. Con el
    // mapa a la vista (`live`) el divisor del chat queda tapado y lo único que se estira es la barra.
    function read(side, total, place, now, live) {
        if (!(side > 0) || !(total > 0)) return false;
        const was = [width, open].join(), prev = last;
        last = { side, total, place };
        const same = prev && prev.place === place && prev.total === total;
        if (!same) calm = now + CALM;
        const shown = usual(side, room(true)), hidden = usual(side, room(false));
        // Si este chat venía con ancho propio, que ahora coincida con el de fábrica es casualidad.
        const exact = shown !== hidden && (!same || prev.exact);
        last.exact = exact;
        if (exact && (!same || shown !== open)) open = shown;
        else if (same && now >= calm && side !== prev.side) {
            const gained = open ? side - prev.side : prev.side - side, floor = open ? prev.side : side;
            const flip = !exact && (near(side, custom(prev.side, room(open), room(!open))) || (near(floor, SIDE_MIN) && gained > (live ? STEP : width / 2) && gained <= width + NEAR));
            if (flip) open = !open;
            else if (live && open && Math.abs(gained) < width / 2) {
                width -= gained;
                last.exact = prev.exact;
            }
        }
        return was !== [width, open].join();
    }
    return {
        read,
        // Medida directa, de la fila que ocupa toda la barra.
        measured(w) { const change = w !== width; width = w; return change; },
        get left() { return open ? width : 0; },
        get state() { return { width, open }; },
    };
};
