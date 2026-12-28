![Mapa de agentes en Rune](docs/agentes-preview.jpg)

# Agentes para OpenCode (Rune)

Un mapa de todos tus agentes: una tarjeta por sesión, con sus subagentes colgando como un organigrama y separados por servidor.

Son dos vistas del mismo mapa, con un botón para pasar de una a otra:

| Vista | Cómo se abre | Un clic en un agente |
|---|---|---|
| **Al costado** | Fila **Agentes** de la barra, `Ctrl+Alt+X` o `/agentes` | Abre su chat en una columna, al lado del principal. El siguiente lo reemplaza; con `Ctrl` + clic se suma otro |
| **Grande** | `Ctrl+Alt+M`, o `Ctrl` + clic en la fila | Te lleva a ese chat |

Las columnas las pone [Rune Chats](https://github.com/Thiago-P05/rune-chats) 1.1.0 o posterior. Sin ese plugin, el clic abre el chat principal en las dos vistas.

- **La fila** muestra cuántos agentes están en curso. En el mapa grande, elegir un chat, `Escape` o la cruz vuelven al chat.
- **Cada tarjeta:** nombre de la sesión, modelo, estado, servidor y carpeta.
- **Estados:** en progreso, te espera, sin leer, completado, falló, detenido y sin actividad.
- **Sin leer:** borde violeta en los chats que terminaron después de la última vez que los abriste. Van después de los que están en curso y se ven en Hoy aunque sean de otro día. No incluye los que marcás como no leídos a mano: la app no lo informa.
- **Filtros:** En curso y Hoy, que junta todo lo que trabajó desde las 00:00, aunque el chat se haya creado antes. Vale también para cada subagente.
- **Orden:** un bloque por servidor, hasta cuatro agentes por fila (al costado, los que entren) y los subagentes de a dos debajo de cada uno.
- **Moverse:** arrastrar, rueda o flechas. **Zoom:** `Ctrl` + rueda, `+`, `-` o los botones. **Ver todo:** `F` (hasta 20 %; con muchos agentes hay que desplazarse).

Si escondés, mostrás o estirás la barra, el mapa se acomoda solo. La app no informa ese dato, así que se deduce del ancho que queda libre; con el panel lateral del chat achicado al mínimo en una ventana chica puede no notarlo. Si estirás la barra con el mapa cerrado y lo abrís con el atajo, se corrige al pasar el mouse por la fila Agentes.

Se actualiza solo mientras alguna de las dos vistas está abierta; cerrado no consulta nada. Lee las 500 sesiones más recientes de cada servidor. No pide permisos y no escribe en ningún servidor.

## Instalar

Copiá la carpeta `plugin` como `rune-agentes` dentro de la carpeta `plugins` de la app y activalo en Configuración, Plugins.

## Pruebas

`node --test test/agentes.test.js`

## Créditos y licencia

La idea del mapa viene del centro de mando de [Gentle Shell](https://github.com/Gentleman-Programming/gentle-shell-gpui); el código es propio. [MIT](LICENSE).