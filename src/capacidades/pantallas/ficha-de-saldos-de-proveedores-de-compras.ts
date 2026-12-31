import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LOS SALDOS DE PROVEEDORES DE COMPRAS (DDD:174: toda pantalla nueva nace con ficha; Compras CP-5b y CP-4a). Dos pantallas: «Proveedores con saldo» (`/compras/proveedores-con-saldo`: una fila por proveedor con «Debemos», «Saldo a favor»
 * y cuántas facturas «vencida»; se entra tocando la fila, que lleva el nombre completo; se ordena por «Debemos» o por «vencida») y los bloques que suma a la ficha del proveedor (`/compras/proveedores/[id]`): las tres cifras («Debemos»,
 * «Saldo a favor», «Saldo»), «Ajustar saldo», «Facturas a pagar» (la marca «vencida» no bloquea nada), el «Estado de cuenta» (por movimiento, la fecha del comprobante, quién lo cargó y «Registrado» con fecha y hora de Argentina) y el
 * desglose por sucursal, que suma exactamente el saldo. «Ajustar saldo»: «Debemos más» o «Debemos menos», importe, motivo siempre obligatorio y reparto por sucursal con porcentaje a mano (partes iguales, el sobrante a la primera, suma 100;
 * «Sin sucursal» por defecto). «Anular» un ajuste pide el motivo: el original queda visible, tachado y con «Anulado» (solo él) y el registro nuevo dice «Anulación», qué anula y el motivo. «Recuperar saldo a favor» (CP-4a y CP-4b; en «Pagos», junto a los otros botones de pago; solo si hay algún saldo a favor que se pueda reintegrar: anticipo, excedente de un pago o nota de crédito sin aplicar; nunca una retención ni un ajuste manual): el saldo elegido (el más
 * antiguo viene elegido), el medio (el efectivo solo si hay una caja abierta; con él, la caja a la que entra la plata: CP-4b), el importe, la fecha (hoy por defecto) y el motivo; «Registrar reintegro» confirma. Un reintegro vigente se anula con «Anular» y su motivo, igual que un ajuste. Una sola vez:
 * botón apagado mientras envía, clave del intento fijada por la página, el repetido se ve como éxito. Ver saldos: gerente y administrador (`comprobantes_de_proveedor.pagar`) con alcance sobre todas las sucursales; ajustar y anular un ajuste: `cuenta_de_proveedor.ajustar` (gerente
 * y administrador); recuperar un saldo: `comprobantes_de_proveedor.pagar` y anular un reintegro: `comprobantes_de_proveedor.anular_pago` (los dos, gerente y administrador); quien opera no ve nada. La comprueba `test/web/ficha-de-saldos-de-proveedores-de-compras.test.ts`. No crea acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y un permiso que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`cuenta-corriente-proveedores.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño, DDD:294):
 *  1. «Pagar a cuenta» y «Registrar anticipo» siguen dentro de la sección «Pagos» de CP-2c-1 y no en el encabezado junto a «Ajustar saldo»: cambio mínimo y reversible (SUPUESTO a confirmar, DEC-COM-082).
 *  2. El orden de la lista se elige con dos enlaces rotulados «Debemos» y «vencida» (y no con el encabezado de una tabla con flecha); «Debemos» ordena por lo que se debe (no por el saldo neto). SUPUESTO a confirmar (DEC-COM-082).
 *  3. En el estado de cuenta, una factura todavía pendiente se nombra con su tipo y número; una ya pagada, «Factura» sin número (el estado de cuenta del servidor no trae el número). Una clase del libro sin texto aprobado sale con una raya; el reintegro lleva «Reintegro del proveedor» (dueño, 05/12/2026).
 *  4. Si la empresa tiene más proveedores de los que la lista admite no se avisa (no hay un texto aprobado para decirlo): el servidor lo marca (`incompleta`) y queda como pregunta pendiente.
 *  5. Un cargo que no es un comprobante (un ajuste «Debemos más») suma a «Debemos» pero no es una fila de «Facturas a pagar»: se ve en el estado de cuenta.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ envia: ClaveAccion }> | Readonly<{ abre: string }>;
  /** El botón apagado o ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeSaldosDeProveedoresDeCompras = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** Las acciones de permiso que exigen las lecturas y los botones. */
  acciones: readonly ClaveAccion[];
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_FICHA: FuenteDeTexto = {
  decidio:
    "el dueño: los nueve textos de CP-5 aprobados el 04/12/2026 y la maqueta aprobada con cinco correcciones el 05/12/2026 (DEC-COM-081); lo reutilizado, ya aprobado en su pantalla",
  donde:
    "Pedernal-docs, ficha de pantalla FICHA-CP-5-pantallas-de-la-cuenta-del-proveedor.md y maqueta cuenta-corriente-proveedores.html; arquitectura/decisiones/registro/DEC-COM-081.json",
};
const DEL_REINTEGRO: FuenteDeTexto = {
  decidio:
    "el dueño: «Recuperar saldo a favor» y «Registrar reintegro» aprobados el 04/12/2026 y «Reintegro del proveedor» el 05/12/2026; se descarta «Reintegro» suelto (DEC-COM-116)",
  donde:
    "Pedernal-docs, brief briefs/libro/PR-CP-4-reintegro-del-proveedor.md §6; arquitectura/decisiones/registro/DEC-COM-116.json",
};
const USO = "apps/web/ui/plantillas/compras/cuenta/textos-de-saldos.ts";
const de = (
  claves: readonly ClaveDeTexto[],
  fuente: FuenteDeTexto = DE_LA_FICHA,
): Partial<Record<ClaveDeTexto, TextoDeFicha>> =>
  Object.fromEntries(claves.map((c) => [c, { usos: [USO], fuente }]));

export const FICHA_DE_SALDOS_DE_PROVEEDORES_DE_COMPRAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/proveedores-con-saldo/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/proveedores/[id]/page.tsx",
    "apps/web/app/s/app/acciones-de-saldos-de-proveedores.ts",
    "apps/web/servidor/saldos-de-proveedores.ts",
    "apps/web/ui/plantillas/compras/cuenta/HojaDeAjustarSaldo.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/HojaDeRecuperarSaldo.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/PantallaDeProveedoresConSaldo.tsx",
    "apps/web/ui/plantillas/compras/cuenta/SeccionDeSaldoDelProveedor.tsx",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-ajuste-de-saldo.ts",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-reintegro.ts",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-saldos.ts",
    "apps/web/ui/plantillas/compras/cuenta/textos-de-saldos.ts",
    "src/composicion/entradas-de-saldos-de-proveedores.ts",
    "src/composicion/saldos-de-proveedores-web.ts",
  ],
  rutas: ["/compras/proveedores-con-saldo", "/compras/proveedores/[id]"],
  acciones: [
    "comprobantes_de_proveedor.pagar",
    "comprobantes_de_proveedor.anular_pago",
    "cuenta_de_proveedor.ajustar",
  ],
  botones: [
    {
      id: "ordenar-por-debemos",
      texto: "compras.cuenta.debemos",
      hace: { abre: "lista-ordenada-por-lo-que-se-debe" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ordenar-por-vencida",
      texto: "compras.cuenta.vencida",
      hace: { abre: "lista-ordenada-por-facturas-vencidas" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-ajustar-saldo",
      texto: "compras.cuenta.ajustar_saldo",
      hace: { abre: "hoja-de-ajustar-saldo" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-sucursal-al-reparto",
      texto: "compras.ficha.agregar",
      hace: { abre: "fila-del-reparto-del-ajuste" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar-sucursal-del-reparto",
      texto: "catalogo.accion.quitar",
      hace: { abre: "fila-del-reparto-del-ajuste" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "registrar-ajuste",
      texto: "compras.cuenta.registrar_ajuste",
      hace: { envia: "cuenta_de_proveedor.ajustar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-anular-ajuste",
      texto: "ventas.ticket.anular",
      hace: { abre: "hoja-de-anular-ajuste" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-anulacion-de-ajuste",
      texto: "ventas.ticket.anular",
      hace: { envia: "cuenta_de_proveedor.ajustar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-recuperar-saldo",
      texto: "compras.cuenta.recuperar_saldo_a_favor",
      hace: { abre: "hoja-de-recuperar-saldo" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "registrar-reintegro",
      texto: "compras.cuenta.registrar_reintegro",
      hace: { envia: "comprobantes_de_proveedor.pagar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-anular-reintegro",
      texto: "ventas.ticket.anular",
      hace: { abre: "hoja-de-anular-reintegro" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-anulacion-de-reintegro",
      texto: "ventas.ticket.anular",
      hace: { envia: "comprobantes_de_proveedor.anular_pago" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    ...de([
      "compras.cuenta.proveedores_con_saldo",
      "compras.cuenta.saldo",
      "compras.cuenta.debemos",
      "compras.cuenta.estado_de_cuenta",
      "compras.cuenta.facturas_a_pagar",
      "compras.cuenta.vencida",
      "compras.cuenta.ajustar_saldo",
      "compras.cuenta.registrar_ajuste",
      "compras.cuenta.debemos_mas",
      "compras.cuenta.debemos_menos",
      "cierre.conciliacion.registrado",
      "caja.movimiento.anulacion",
      "compras.ficha.agregar",
      "fiscal.pantalla.tipo_nota_de_credito",
      "fiscal.pantalla.tipo_nota_de_debito",
      "catalogo.accion.quitar",
      "ventas.ticket.anular",
    ]),
    ...de(
      [
        "compras.cuenta.recuperar_saldo_a_favor",
        "compras.cuenta.registrar_reintegro",
        "compras.cuenta.reintegro_del_proveedor",
      ],
      DEL_REINTEGRO,
    ),
    ...de(["cierre.error.datos_cambiaron"], DEL_REINTEGRO),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeSaldosDeProveedoresDeCompras;
