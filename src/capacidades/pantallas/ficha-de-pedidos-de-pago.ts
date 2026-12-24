import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «PEDIDOS DE PAGO» (DDD:174). La lista (`/compras/pedidos-de-pago`) y el detalle (`/compras/pedidos-de-pago/[id]`), con «Cerrar pedido» y «Anular». La comprueba `test/web/ficha-de-pedidos-de-pago.test.ts`.
 * No crea acciones ni permisos.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** El botón ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDePedidosDePago = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la fila del menú y la lectura. */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const APROBADO: FuenteDeTexto = {
  decidio:
    "el dueño (DEC-COM-205 y DEC-COM-214) y el orquestador por la delegación de la fila 173 (textos nuevos y reutilización de aprobados), 23/12/2026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-214 y DEC-COM-223",
};
const DEL_MOTIVO: FuenteDeTexto = {
  decidio:
    "el dueño pidió avisar que el correo no salió y por qué; el orquestador aceptó los textos por la delegación del 15/11 (filas 173 y 174), DEC-COM-237",
  donde: "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174",
};
const USO = "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos.ts";
const texto = (para: string): TextoDeFicha => ({ usos: [USO, para], fuente: APROBADO });
const LISTA = "apps/web/app/s/app/(operacion)/compras/pedidos-de-pago";

export const FICHA_DE_PEDIDOS_DE_PAGO = {
  archivos: [
    `${LISTA}/page.tsx`,
    `${LISTA}/[id]/page.tsx`,
    "apps/web/app/s/app/acciones-de-pedidos-de-pago.ts",
    "apps/web/servidor/pedidos-de-pago.ts",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/PantallaDeListaDePedidos.tsx",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/PantallaDeDetalleDePedido.tsx",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/HojaDeCerrarPedido.cliente.tsx",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/modelo-de-pedidos.ts",
    USO,
    "src/composicion/pedidos-de-pago-web.ts",
  ],
  rutas: ["/compras/pedidos-de-pago", "/compras/pedidos-de-pago/[id]"],
  titulo: "roles.accion.pedidos_de_pago.ver",
  acceso: "pedidos_de_pago.ver",
  botones: [
    {
      id: "respuestas",
      texto: "compras.pedidos_de_pago.respuestas_titulo",
      hace: { navega: "/compras/pedidos-de-pago/respuestas" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cerrar",
      texto: "compras.pedidos_de_pago.cerrar",
      hace: { envia: "pedidos_de_pago.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular",
      texto: "ventas.ticket.anular",
      hace: { envia: "pedidos_de_pago.anular" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "roles.accion.pedidos_de_pago.ver": texto("título de las pantallas y fila del menú"),
    "compras.compra.proveedor": texto("rótulo del proveedor"),
    "ventas.venta.total": texto("rótulo del total"),
    "clientes.formulario.nota": texto("rótulo de la nota"),
    "ventas.ticket.motivo": texto("motivo de la anulación"),
    "ventas.ticket.anular": texto("botón de anular un pedido cuyo correo falló"),
    "caja.estado.anulado": texto("estado"),
    "presupuestos.estado.enviado": texto("estado y resultado de un intento de correo"),
    "compras.pedidos_de_pago.sin_enviar": texto("estado: el correo todavía no salió"),
    "compras.pedidos_de_pago.no_se_pudo_enviar": texto(
      "estado y resultado de un intento de correo",
    ),
    "compras.pedidos_de_pago.causa_pedido_anulado": {
      usos: [USO, "por qué un intento de correo no salió"],
      fuente: DEL_MOTIVO,
    },
    "compras.pedidos_de_pago.causa_proveedor_de_correo": {
      usos: [USO, "por qué un intento de correo no salió"],
      fuente: DEL_MOTIVO,
    },
    "compras.pedidos_de_pago.causa_se_reintenta": {
      usos: [USO, "por qué un intento de correo no salió"],
      fuente: DEL_MOTIVO,
    },
    "compras.pedidos_de_pago.causa_archivos": {
      usos: [USO, "por qué un intento de correo no salió"],
      fuente: DEL_MOTIVO,
    },
    "compras.pedidos_de_pago.causa_factura_anulada": {
      usos: [USO, "por qué un intento de correo no salió"],
      fuente: DEL_MOTIVO,
    },
    "compras.pedidos_de_pago.causa_deuda_cambiada": {
      usos: [USO, "por qué un intento de correo no salió"],
      fuente: DEL_MOTIVO,
    },
    "ventas.servicio.cerrado": texto("marca de cerrado"),
    "compras.pedidos_de_pago.cerrar": texto("botón y título de la confirmación"),
    "compras.pedidos_de_pago.cerrar_aviso": texto("confirmación de cerrar"),
    "catalogo.accion.cancelar": texto("salir de la confirmación sin cerrar"),
    "vidriera.producto.cerrar": texto("nombre accesible del cierre de la hoja"),
    "catalogo.lista.sin_resultados": texto("lista vacía"),
    "compras.pedidos_de_pago.respuestas_titulo": texto("enlace a las respuestas"),
    "compras.error.sin_permiso": texto("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePedidosDePago;
