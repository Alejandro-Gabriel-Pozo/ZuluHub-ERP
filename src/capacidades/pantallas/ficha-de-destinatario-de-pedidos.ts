import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «ELEGIR A QUIÉN SE PIDEN LOS PAGOS» (DDD:174: toda pantalla nueva nace con ficha; pedido de pago a Administración). Una ruta (`/compras/pedidos-de-pago/destinatario`): un campo con la dirección de
 * correo de Administración (con la vigente, si la hay) y «Guardar». Solo gerente y administrador (DEC-COM-198). La comprueba `test/web/ficha-de-destinatario-de-pedidos.test.ts` contra el catálogo de textos, el
 * de permisos y la tabla del menú. No crea acciones ni permisos ni textos. Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * SIN MAQUETA propia: lo mínimo para fijar el destinatario del pedido de pago.
 *  1. Los tres textos ya existían: el título y la fila del menú son el nombre de la acción («Elegir a quién se piden los pagos»), el rótulo del campo «Email» y «Guardar».
 *  2. Una dirección que el servidor no admite sale con el genérico (interfaz sobria): el campo de tipo correo del navegador ya frena las mal formadas.
 *  3. No hay historial de direcciones en la pantalla (quedan guardadas en la base): no se pidió.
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

export type FichaDeDestinatarioDePedidos = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la fila del menú. */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const YA_EXISTENTE: FuenteDeTexto = {
  decidio:
    "el dueño (17/12/2026: el gerente y el administrador eligen a quién se piden los pagos, DEC-COM-198) y el orquestador por la delegación del 15/11/2026: textos ya aprobados y en uso, se reutilizan sin duplicar",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; catálogo de textos (`clientes.formulario.email`, `catalogo.accion.guardar`, `roles.accion.pedidos_de_pago.configurar`, DEC-COM-196)",
};
const USO = "apps/web/ui/plantillas/compras/pedidos-de-pago/";

export const FICHA_DE_DESTINATARIO_DE_PEDIDOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/pedidos-de-pago/destinatario/page.tsx",
    "apps/web/app/s/app/acciones-de-destinatario-de-pedidos.ts",
    "apps/web/servidor/destinatario-de-pedidos.ts",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/FormularioDelDestinatario.cliente.tsx",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-del-destinatario.ts",
    "src/composicion/destinatario-de-pedidos-web.ts",
    "src/composicion/entradas-de-destinatario-de-pedidos.ts",
  ],
  rutas: ["/compras/pedidos-de-pago/destinatario"],
  titulo: "roles.accion.pedidos_de_pago.configurar",
  acceso: "pedidos_de_pago.configurar",
  botones: [
    {
      id: "guardar-destinatario",
      texto: "catalogo.accion.guardar",
      hace: { envia: "pedidos_de_pago.configurar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "roles.accion.pedidos_de_pago.configurar": {
      usos: ["título de la pantalla y fila del menú de Compras"],
      fuente: YA_EXISTENTE,
    },
    "clientes.formulario.email": {
      usos: [`${USO}textos-del-destinatario.ts`, "rótulo del campo de la dirección"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.accion.guardar": {
      usos: [`${USO}textos-del-destinatario.ts`, "botón «Guardar»"],
      fuente: YA_EXISTENTE,
    },
    "compras.error.sin_permiso": {
      usos: ["cualquier rechazo del servidor y quien no tiene permiso (el genérico)"],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeDestinatarioDePedidos;
