import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «RESPUESTAS A LOS PEDIDOS DE PAGO» (DDD:174). Una ruta (`/compras/pedidos-de-pago/respuestas`), solo lectura: por respuesta, el pedido, las marcas (sin asignar, dudosa, desconocida), quién escribió y cuándo, el asunto y
 * el texto. Los adjuntos NO se guardan ni se muestran (dueño 22/12/2026). La comprueba `test/web/ficha-de-respuestas-de-pedidos.test.ts`. No crea acciones ni permisos.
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

export type FichaDeRespuestasDePedidos = Readonly<{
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
    "el dueño (DEC-COM-206: «dudosa» y «desconocida») y el orquestador por la delegación de la fila 173 (título y reutilización de textos aprobados), 22/12/2026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-206 y DEC-COM-213",
};
const USO = "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-respuestas.ts";
const texto = (para: string): TextoDeFicha => ({ usos: [USO, para], fuente: APROBADO });

export const FICHA_DE_RESPUESTAS_DE_PEDIDOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/pedidos-de-pago/respuestas/page.tsx",
    "apps/web/servidor/respuestas-de-pedidos.ts",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/PantallaDeRespuestas.tsx",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-respuestas.ts",
    "src/composicion/respuestas-de-pedidos-web.ts",
  ],
  rutas: ["/compras/pedidos-de-pago/respuestas"],
  titulo: "compras.pedidos_de_pago.respuestas_titulo",
  acceso: "pedidos_de_pago.ver",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.pedidos_de_pago.respuestas_titulo": texto("título de la pantalla y fila del menú"),
    "compras.pedidos_de_pago.respuesta_dudosa": texto(
      "marca de la respuesta que no pasa la verificación",
    ),
    "compras.pedidos_de_pago.respuesta_desconocida": texto(
      "marca de la respuesta sin dato de verificación",
    ),
    "compras.orden.pedido": texto("encabezado de cada respuesta, con el número del pedido"),
    "stock.lotes.sin_asignar": texto(
      "marca de la respuesta de una dirección que no es la del destinatario",
    ),
    "catalogo.lista.sin_resultados": texto("lista vacía"),
    "compras.error.sin_permiso": texto("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeRespuestasDePedidos;
