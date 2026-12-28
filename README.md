![Mapa de agentes en Rune](docs/agentes-preview.jpg)

# Agentes para OpenCode (Rune)

Un mapa de todos tus agentes: una tarjeta por sesión, con sus subagentes colgando como un organigrama y separados por servidor.

- **Abrir:** fila **Agentes** de la barra lateral, debajo de Bots, o `Ctrl+Alt+M`. La fila muestra cuántos están en curso. Ocupa el área del chat y la barra sigue a mano; elegir un chat, `Escape` o la cruz vuelven al chat.
- **Cada tarjeta:** nombre de la sesión, modelo, estado, servidor y carpeta. Un clic abre esa sesión.
- **Estados:** en progreso, te espera, completado, falló, detenido y sin actividad.
- **Filtros:** En curso y Hoy, que junta todo lo que trabajó desde las 00:00, aunque el chat se haya creado antes. Vale también para cada subagente.
- **Orden:** un bloque por servidor, hasta cuatro agentes por fila y los subagentes de a dos debajo de cada uno.
- **Moverse:** arrastrar, rueda o flechas. **Zoom:** `Ctrl` + rueda, `+`, `-` o los botones. **Ver todo:** `F` (hasta 20 %; con muchos agentes hay que desplazarse).

Si escondés, mostrás o estirás la barra, el mapa se acomoda solo. La app no informa ese dato, así que se deduce del ancho que queda libre; con el panel lateral del chat achicado al mínimo en una ventana chica puede no notarlo. Si estirás la barra con el mapa cerrado y lo abrís con el atajo, se corrige al pasar el mouse por la fila Agentes.

Se actualiza solo mientras está abierto; cerrado no consulta nada. Lee las 500 sesiones más recientes de cada servidor. No pide permisos y no escribe en ningún servidor.

## Instalar

Copiá la carpeta `plugin` como `rune-agentes` dentro de la carpeta `plugins` de la app y activalo en Configuración, Plugins.

## Pruebas

`node --test test/agentes.test.js`

## Créditos y licencia

La idea del mapa viene del centro de mando de [Gentle Shell](https://github.com/Gentleman-Programming/gentle-shell-gpui); el código es propio. [MIT](LICENSE).