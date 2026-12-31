import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «PEDIR EL PAGO DE FACTURAS A ADMINISTRACIÓN» (DDD:174: toda pantalla nueva nace con ficha). Una ruta (`/compras/proveedores/[id]/pedir-pago`), a la que se llega desde la ficha del proveedor. La
 * comprueba `test/web/ficha-de-pedir-el-pago.test.ts`. No crea acciones, permisos ni textos.
 *
 * SIN MAQUETA propia: lo mínimo para enviar el pedido.
 *  1. Sin el correo, la recepción o el destinatario el pedido se arma igual, sin mandarlo, y la pantalla lo dice (DEC-COM-276, que corrige DEC-COM-199 y 215).
 *  2. Sin destinatario elegido, además sale el enlace a elegirlo (solo a quien puede).
 *  3. La lista de pedidos enviados no está en esta pantalla: cada factura muestra lo suyo en su historial.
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

export type FichaDePedirElPago = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la pantalla. */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const YA_EXISTENTE: FuenteDeTexto = {
  decidio:
    "el dueño (17/12/2026: pide el pago el gerente o el administrador, DEC-COM-198) y el orquestador por la delegación del 15/11/2026: textos ya aprobados y en uso, se reutilizan sin duplicar",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-196",
};
const uso = (detalle: string): TextoDeFicha => ({
  usos: ["apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedir-pago.ts", detalle],
  fuente: YA_EXISTENTE,
});

export const FICHA_DE_PEDIR_EL_PAGO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/proveedores/[id]/pedir-pago/page.tsx",
    "apps/web/app/s/app/acciones-de-pedir-pago.ts",
    "apps/web/servidor/pedir-pago.ts",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/FormularioDePedirPago.cliente.tsx",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedir-pago.ts",
    "src/composicion/pedir-pago-web.ts",
    "src/composicion/envio-de-pedidos-disponible.ts",
    "src/composicion/envio-de-pedidos-configurado.ts",
  ],
  rutas: ["/compras/proveedores/[id]/pedir-pago"],
  titulo: "roles.accion.pedidos_de_pago.enviar",
  acceso: "pedidos_de_pago.enviar",
  botones: [
    {
      id: "enviar-pedido",
      texto: "compras.ficha.enviar_pedido",
      hace: { envia: "pedidos_de_pago.enviar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "elegir-destinatario",
      texto: "roles.accion.pedidos_de_pago.configurar",
      hace: { navega: "/compras/pedidos-de-pago/destinatario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/compras/proveedores/[id]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reintentar",
      texto: "estado.reintentar",
      hace: { envia: "pedidos_de_pago.enviar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "roles.accion.pedidos_de_pago.enviar": uso("título y enlace desde la ficha del proveedor"),
    "compras.cuenta.elegir_facturas": uso("encabezado de la lista de facturas"),
    "compras.notas.importe_a_pagar": uso("importe a pedir de cada factura"),
    "compras.cuenta.pendiente": uso("lo que se debe de cada factura"),
    "compras.control.vence": uso("vencimiento de cada factura"),
    "clientes.formulario.nota": uso("nota del pedido"),
    "ventas.venta.total": uso("total a pedir"),
    "compras.ficha.enviar_pedido": uso("botón que envía"),
    "roles.accion.pedidos_de_pago.configurar": uso("enlace cuando no hay destinatario"),
    "catalogo.lista.sin_resultados": uso("sin facturas para pedir"),
    "catalogo.accion.cancelar": uso("volver a la ficha"),
    "estado.reintentar": uso("reintentar un envío sin respuesta"),
    "conexion.verificando": uso("envío sin respuesta"),
    "conexion.no_se_puede_enviar": uso("sin conexión"),
    "compras.error.sin_permiso": uso("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePedirElPago;
