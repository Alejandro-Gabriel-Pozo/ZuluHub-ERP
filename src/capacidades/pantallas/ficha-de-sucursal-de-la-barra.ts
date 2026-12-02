import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * FICHA de la pieza «Sucursal de la barra» (dueño, 02/12/2026, «Sí a las tres, aprobado», maqueta «Sucursal en la barra»): no es una pantalla sino una fila del armazón de operación. Dice la sucursal con
 * la que se trabaja, SIEMPRE a la vista (también con una sola) y, con varias, deja cambiarla en un toque sin pasar por «Cuenta». Es lo que arregla «no puedo saber dónde estoy ni cambiarlo»: el selector de
 * «Cuenta» solo guardaba un recuerdo del navegador que nadie leía; la sucursal con la que opera el servidor es la cookie de «Elegir sucursal», que esta pieza escribe con la misma validación.
 *
 * SIN TEXTOS NUEVOS. Reusa tres claves ya aprobadas. Sin campos ni datos nuevos (los dos campos del formulario son ocultos o botones de envío: la sucursal elegida y la dirección de la que se parte).
 *
 * LO QUE APROBÓ EL DUEÑO (las tres respuestas): (1) se RETIRA el selector local de «Cuenta» y su archivo; (2) al cambiar con un formulario a medio completar se recarga SIN aviso (primera versión);
 * (3) el nombre de la sucursal se muestra junto al total en cobrar, emitir y cerrar caja.
 *
 * ESTADOS: una sola sucursal (solo el nombre); varias (botón con lista; la actual marcada); sin elegir (botón de aviso: nunca «todas»; la puerta `/sucursal` del primer ingreso se mantiene); alcance limitado
 * (solo sus sucursales); una cerrada («{nombre} · Cerrada», se puede elegir para mirar; operar en ella lo rechaza cada operación); sin permiso o sin poder listar (no se dibuja nada).
 * AL CAMBIAR: la misma pantalla si es una del menú; si estaba en el detalle de algo de la sucursal anterior, la lista de su área; si no se reconoce, el Inicio (`rutaTrasCambiarDeSucursal`).
 *
 * QUÉ NO ES (fuera de alcance, no hecho a propósito): no cambia la puerta «Elegir sucursal» al ingresar ni «Ver comprobantes»; no agrega ningún aviso al cambiar con un formulario a medio completar; no se
 * muestra en las pantallas de administración (no dependen de la sucursal); no recuerda la elección por empresa en el dispositivo más allá de la cookie de 30 días que ya existía.
 */
export type FichaDeSucursalDeLaBarra = Readonly<{
  archivos: readonly string[];
  /** Los textos que usa, todos ya aprobados: clave y lo que dice. */
  textos: Readonly<Partial<Record<ClaveDeTexto, string>>>;
  estados: readonly string[];
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

export const FICHA_DE_SUCURSAL_DE_LA_BARRA = {
  archivos: [
    "apps/web/ui/patrones/SucursalDeLaBarra.cliente.tsx",
    "apps/web/ui/patrones/SucursalDelArmazon.cliente.tsx",
    "apps/web/ui/patrones/modelo-de-sucursal-de-la-barra.ts",
    "apps/web/ui/navegacion/ruta-de-retorno.ts",
    "apps/web/ui/plantillas/sesion/BarraSuperior.tsx",
    "apps/web/ui/plantillas/sesion/ArmazonDeOperacion.tsx",
    "apps/web/pantallas/operacion.tsx",
    "apps/web/servidor/facturacion.ts",
    "apps/web/app/s/app/acciones-de-sucursal.ts",
  ],
  textos: {
    "sucursal.etiqueta": "Sucursal",
    "sucursal.elegir": "Elegí una sucursal",
    "fiscal.pantalla.listado_sucursal_cerrada": "{nombre} · Cerrada",
  },
  estados: ["una", "varias", "sin-elegir", "alcance-limitado", "cerrada", "sin-permiso"],
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeSucursalDeLaBarra;
