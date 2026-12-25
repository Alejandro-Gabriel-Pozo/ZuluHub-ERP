import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";
import { textoDelAvisoDeDiferencias } from "./fuente-del-aviso-de-diferencias";

/**
 * LA FICHA DE LA CUENTA DEL PROVEEDOR EN LA FICHA DEL PROVEEDOR DE COMPRAS (DDD:174: toda pantalla nueva nace con ficha; Compras CP-2c-1). Suma a la ficha del proveedor (`ficha-de-proveedor-de-compras.ts`) la sección «Pagos»:
 * «Pagar a cuenta» (a las facturas abiertas, «La más antigua primero» o «Elegir facturas»), «Registrar anticipo» (saldo a favor repartido por sucursal) y «Anular» un pago o una retención. Ambos paneles llevan fecha, medios con su
 * importe, caja y motivo con efectivo y retenciones con los datos del certificado (la advertencia «Faltan datos del certificado» no bloquea); lo que se calcula en vivo («Se cancela de la deuda», «Saldo a favor») es una vista previa
 * exacta y el servidor vuelve a hacer la cuenta. Una sola vez: botón apagado mientras envía, clave del intento fijada por la página, el repetido se ve como éxito; con la red cortada o la respuesta perdida el panel no se cae: dice «Verificando si se registró…» y «Reintentar» manda el MISMO pedido con la misma clave (textos ya aprobados, reutilizados). Gerente y administrador (`comprobantes_de_proveedor.pagar` y `.anular_pago`);
 * quien opera no ve nada. La comprueba `test/web/ficha-de-cuenta-del-proveedor-de-compras.test.ts`. No crea acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y un permiso que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`pago-a-cuenta-y-retenciones.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño, DDD:294):
 *  1. «Otra» pide su descripción con el texto ya aprobado «Descripción» (`fiscal.pantalla.emitir_descripcion`): SUPUESTO a confirmar, reversible con una línea (DEC-COM-058).
 *  2. Cada pago de la lista se titula con el texto del botón que lo creó («Pagar a cuenta» o «Registrar anticipo»): no hay un texto aprobado de «tipo de pago» (SUPUESTO a confirmar, DEC-COM-058).
 *  3. El reparto del anticipo ofrece una fila por sucursal del alcance (partes iguales, el sobrante a la primera); sin sucursales, «Sin sucursal» al 100. Sin botón de agregar o quitar filas.
 *  4. La sección «Pagos» solo se dibuja si la lectura del servidor la permite: con alcance menor que todas las sucursales (DEC-COM-048) la sección queda oculta.
 *  6. (CP-2c-2) «Aplicar anticipo» y «Deshacer aplicación» viven en el detalle de una factura (`/compras/facturas/[id]`) y de un gasto (`/compras/gastos/[id]`) y, «Aplicar anticipo», también en «Anticipos sin factura aplicada» de la ficha del proveedor; las dos se ofrecen según el permiso (pagar y anular pagos) y la lectura exige alcance sobre todas las sucursales (DEC-COM-048).
 *  5. (CP-2c-2) «Completar datos» y el listado «Retenciones con datos incompletos» (`/compras/retenciones-incompletas`, entrada de menú del área Compras con el permiso de pagar): el período usa «Desde», «Hasta», «Aplicar filtros» y «Página siguiente» del listado de comprobantes, y «Sin resultados» sin filas.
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

export type FichaDeCuentaDelProveedorDeCompras = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** Las acciones de permiso que exigen los botones. */
  acciones: readonly ClaveAccion[];
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_FICHA: FuenteDeTexto = {
  decidio:
    "el dueño: textos de la cuenta del proveedor aprobados el 04/12/2026 (DEC-COM-057); lo reutilizado, ya aprobado en su pantalla",
  donde:
    "Pedernal-docs, ficha de pantalla FICHA-CP-2c.md y maqueta pago-a-cuenta-y-retenciones.html; arquitectura/decisiones/registro/DEC-COM-057.json",
};
const USO = "apps/web/ui/plantillas/compras/cuenta/";
const REUTILIZADO: TextoDeFicha = {
  usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
  fuente: DE_LA_FICHA,
};

export const FICHA_DE_CUENTA_DEL_PROVEEDOR_DE_COMPRAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/proveedores/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/retenciones-incompletas/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/facturas/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gastos/[id]/page.tsx",
    "apps/web/pantallas/anticipos-del-comprobante.tsx",
    "apps/web/ui/plantillas/compras/cuenta/HojaDeAplicarAnticipo.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/SeccionDeAnticiposDelComprobante.tsx",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-anticipos.ts",
    "apps/web/ui/plantillas/compras/cuenta/FormularioDeFiltrosDeRetenciones.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/HojaDeCompletarDatos.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/PantallaDeRetencionesIncompletas.tsx",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-retenciones-incompletas.ts",
    "apps/web/app/s/app/acciones-de-cuenta-del-proveedor.ts",
    "apps/web/servidor/cuenta-del-proveedor.ts",
    "apps/web/servidor/acciones-de-la-cuenta-del-proveedor.ts",
    "apps/web/ui/plantillas/compras/cuenta/FacturasAElegir.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/PreguntasDelPedido.cliente.tsx",
    "apps/web/servidor/respuestas-sobre-pedidos.ts",
    "apps/web/ui/plantillas/compras/cuenta/FilaDeRetencionDelPanel.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/HojaDeAnularEnLaCuenta.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/PanelDeCuenta.cliente.tsx",
    "apps/web/ui/plantillas/compras/cuenta/SeccionDeCuenta.tsx",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-cuenta.ts",
    "apps/web/ui/plantillas/compras/cuenta/modelo-de-pagos.ts",
    "apps/web/ui/plantillas/compras/cuenta/resultado-de-cuenta.ts",
    "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
    "src/composicion/cuenta-del-proveedor-web.ts",
    "src/composicion/entradas-de-cuenta-del-proveedor.ts",
  ],
  rutas: [
    "/compras/proveedores/[id]",
    "/compras/retenciones-incompletas",
    "/compras/facturas/[id]",
    "/compras/gastos/[id]",
  ],
  acciones: ["comprobantes_de_proveedor.pagar", "comprobantes_de_proveedor.anular_pago"],
  botones: [
    {
      id: "abrir-pagar-a-cuenta",
      texto: "compras.cuenta.pagar_a_cuenta",
      hace: { abre: "panel-de-pagar-a-cuenta" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-registrar-anticipo",
      texto: "compras.cuenta.registrar_anticipo",
      hace: { abre: "panel-de-anticipo" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-pago-a-cuenta",
      texto: "catalogo.accion.guardar",
      hace: { envia: "comprobantes_de_proveedor.pagar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-medio",
      texto: "caja.medios.agregar",
      hace: { abre: "fila-de-medio" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-retencion",
      texto: "compras.cuenta.agregar_retencion",
      hace: { abre: "fila-de-retencion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar",
      texto: "catalogo.accion.quitar",
      hace: { abre: "fila-de-medio-o-de-retencion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-aplicar-anticipo",
      texto: "compras.cuenta.aplicar_anticipo",
      hace: { abre: "hoja-de-aplicar-anticipo" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-aplicar-anticipo",
      texto: "compras.cuenta.aplicar_anticipo",
      hace: { envia: "comprobantes_de_proveedor.pagar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-deshacer-aplicacion",
      texto: "compras.cuenta.deshacer_aplicacion",
      hace: { abre: "hoja-de-deshacer-aplicacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-deshacer-aplicacion",
      texto: "compras.cuenta.deshacer_aplicacion",
      hace: { envia: "comprobantes_de_proveedor.anular_pago" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-completar-datos",
      texto: "compras.cuenta.completar_datos",
      hace: { abre: "hoja-de-completar-datos" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-completar-datos",
      texto: "catalogo.accion.guardar",
      hace: { envia: "comprobantes_de_proveedor.pagar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-anular",
      texto: "ventas.ticket.anular",
      hace: { abre: "hoja-de-anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-anulacion",
      texto: "ventas.ticket.anular",
      hace: { envia: "comprobantes_de_proveedor.anular_pago" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.pagos.es_el_del_pedido": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.pagos.si": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.pagos.no": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.pagar_a_cuenta": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.registrar_anticipo": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.elegir_facturas": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.la_mas_antigua_primero": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.importe_transferido": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.se_cancela_de_la_deuda": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.retenciones": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.agregar_retencion": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.tipo_de_retencion": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.referencia": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.saldo_a_favor": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.retencion.ganancias": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.retencion.ingresos_brutos": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.retencion.suss": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.retencion.otra": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.numero_de_certificado": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.fecha_del_certificado": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.regimen": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.base": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.alicuota": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.faltan_datos_del_certificado": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.aviso_retencion_declarada": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.pendiente": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.pagos": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    ...textoDelAvisoDeDiferencias(`${USO}textos-de-cuenta.ts`),
    "compras.pago.declarar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "fiscal.pantalla.rotulo_fecha": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "ventas.cobro.medio": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.pantalla.titulo": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "ventas.ticket.motivo": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "ventas.cobro.importe": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "catalogo.dato.sin_elegir": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "ventas.ticket.anular": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.estado.anulado": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "catalogo.accion.cancelar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "vidriera.producto.cerrar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "catalogo.accion.guardar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.agregar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "catalogo.accion.quitar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.campo.sucursal": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.gasto.porcentaje": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.gasto.sin_sucursal": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.gasto.suma_de_porcentajes": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.factura.iva": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "fiscal.pantalla.emitir_descripcion": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.control.vence": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.tipo.efectivo": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.tipo.tarjeta_debito": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.tipo.tarjeta_credito": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.tipo.transferencia": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.tipo.qr": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "caja.medios.tipo.otro": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.aplicar_anticipo": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.deshacer_aplicacion": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.anticipos_sin_factura": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.retenciones_incompletas": {
      usos: [`${USO}textos-de-cuenta.ts`],
      fuente: DE_LA_FICHA,
    },
    "compras.cuenta.incompletas": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.falta": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.cuenta.completar_datos": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
    "compras.factura.aplicada": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "compras.compra.proveedor": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "fiscal.pantalla.listado_rotulo_desde": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "fiscal.pantalla.listado_rotulo_hasta": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "fiscal.pantalla.listado_aplicar": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "catalogo.lista.sin_resultados": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
    "conexion.verificando": REUTILIZADO,
    "conexion.no_se_puede_enviar": REUTILIZADO,
    "estado.reintentar": REUTILIZADO,
    "fiscal.pantalla.tipo_factura": {
      usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
      fuente: DE_LA_FICHA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeCuentaDelProveedorDeCompras;
