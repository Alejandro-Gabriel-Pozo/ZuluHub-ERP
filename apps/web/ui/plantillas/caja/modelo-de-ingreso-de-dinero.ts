import { nombreDelTipo } from "./modelo-de-medios-de-pago";

/**
 * El modelo de la pantalla «Ingreso de dinero» (plata que entra a la caja sin ticket ni factura): lo que se arma con lo que se escribió y NADA más. Puro: sin React ni servidor. El dinero viaja como
 * TEXTO decimal sin signo (la moneda la pone el servidor). La pantalla no valida el negocio (medio, cuenta, caja abierta, quién pagó): lo decide el servidor dentro de su transacción; el botón
 * apagado es solo una ayuda. En pantalla, un solo medio por ingreso (el servidor admite hasta 50).
 */

/** La ruta de la pantalla (la fila del menú, la ficha y los enlaces la importan de acá). */
export const RUTA_DE_INGRESO_DE_DINERO = "/caja/ingreso-de-dinero";

/** Un medio activo y las cuentas de cobro de la sucursal que admite. */
export type MedioDelIngreso = Readonly<{
  medioDePagoId: string;
  tipo: string;
  nombre: string | null;
  cuentas: readonly Readonly<{ cuentaDeCobroId: string; nombre: string }>[];
}>;

/** El medio como se lee: su nombre propio si lo tiene, si no el de su tipo. */
export const nombreDelMedioDelIngreso = (medio: MedioDelIngreso): string =>
  medio.nombre !== null && medio.nombre !== "" ? medio.nombre : nombreDelTipo(medio.tipo);

/** Un ingreso ya registrado en la sesión abierta, para listarlo y poder anularlo. */
export type IngresoListado = Readonly<{
  id: string;
  importe: Readonly<{ monto: string }>;
  concepto: string | null;
  quienPago: string | null;
  anulado: boolean;
  /** Lo cargó hoy quien mira (DEC-CAJ-160): lo anula aunque sea efectivo. */
  propioDeHoy?: boolean;
  /** Es el cobro de una estadía: se gestiona desde la cuenta de la estadía, acá no se ofrece nada. */
  deReserva?: boolean;
  /** Está en la cuenta de un cliente: se anula desde ahí. */
  deCuentaCorriente?: boolean;
  /** Lo devuelto hasta ahora; `"0.00"` si nada. */
  devuelto: Readonly<{ monto: string }>;
  medios: readonly Readonly<{
    medioTipo: string;
    medioNombre: string | null;
    cuentaNombre: string | null;
  }>[];
}>;

/** «Efectivo» o «Transferencia · Banco»; con varios medios, separados por coma. */
export const mediosDelIngresoListado = (ingreso: IngresoListado): string =>
  ingreso.medios
    .map((m) => {
      const medio =
        m.medioNombre !== null && m.medioNombre !== "" ? m.medioNombre : nombreDelTipo(m.medioTipo);
      return m.cuentaNombre === null || m.cuentaNombre === ""
        ? medio
        : `${medio} · ${m.cuentaNombre}`;
    })
    .join(", ");

/** Lo que se escribió en el formulario (`""`: nada). */
export type ValoresDelIngreso = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string;
  importe: string;
  concepto: string;
  quienPago: string;
}>;

export const INGRESO_VACIO: ValoresDelIngreso = {
  medioDePagoId: "",
  cuentaDeCobroId: "",
  importe: "",
  concepto: "",
  quienPago: "",
};

/** Un importe positivo escrito como texto decimal canónico (`"250.50"`): lo que entrega `CampoImporte`; cero no se envía. */
const ES_IMPORTE_POSITIVO = /^(?!0+(\.0+)?$)[0-9]+(\.[0-9]{1,2})?$/;

/** Si hay con qué enviar: un medio elegido y un importe positivo. Es solo una ayuda (el servidor decide al enviar). */
export const puedeRegistrarElIngreso = (valores: ValoresDelIngreso): boolean =>
  valores.medioDePagoId !== "" && ES_IMPORTE_POSITIVO.test(valores.importe);

/**
 * El pedido de «Registrar ingreso»: solo viaja lo que la frontera lee (`entradaDeIngresoDeDinero`); la empresa, la persona y la sucursal las pone el servidor. La clave la genera la pantalla por
 * intento: repetirlo no duplica el ingreso.
 */
export const armarElPedidoDeIngreso = (
  claveDeIdempotencia: string,
  cajaId: string,
  valores: ValoresDelIngreso,
  confirmaSinIdentificar: boolean,
) => ({
  claveDeIdempotencia,
  cajaId,
  medioDePagoId: valores.medioDePagoId,
  cuentaDeCobroId: valores.cuentaDeCobroId === "" ? null : valores.cuentaDeCobroId,
  importe: valores.importe,
  concepto: valores.concepto,
  quienPago: valores.quienPago,
  confirmaSinIdentificar,
});

/** El pedido de anular un ingreso (todos sus cobros, con motivo). */
export const armarElPedidoDeAnulacionDeIngreso = (
  claveDeIdempotencia: string,
  movimientoDeDineroId: string,
  motivo: string,
) => ({ claveDeIdempotencia, movimientoDeDineroId, motivo });

/** Algún cobro fue en efectivo: anularlo pide además el permiso de devolver (DEC-CAJ-143). El servidor decide igual al enviar. */
export const tieneEfectivo = (ingreso: IngresoListado): boolean =>
  ingreso.medios.some((m) => m.medioTipo === "EFECTIVO");

/** Anularlo pide el permiso de devolver: efectivo que no cargó hoy quien mira (DEC-CAJ-143 y DEC-CAJ-160). */
export const pideDevolver = (ingreso: IngresoListado): boolean =>
  tieneEfectivo(ingreso) && ingreso.propioDeHoy !== true;

/** Lo gestiona otra pantalla (la cuenta de la estadía o la del cliente): la lista no ofrece nada, porque el servidor lo rechazaría. */
export const seGestionaAfuera = (ingreso: IngresoListado): boolean =>
  ingreso.deReserva === true || ingreso.deCuentaCorriente === true;

/** Si hay algo devuelto para mostrar. */
export const tieneDevoluciones = (ingreso: IngresoListado): boolean =>
  /[1-9]/.test(ingreso.devuelto.monto);

/** Lo que se escribió en la hoja «Devolver» (`""`: nada). */
export type ValoresDeLaDevolucion = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string;
  importe: string;
  motivo: string;
}>;

export const DEVOLUCION_VACIA: ValoresDeLaDevolucion = {
  medioDePagoId: "",
  cuentaDeCobroId: "",
  importe: "",
  motivo: "",
};

/** Si hay con qué enviar: medio, importe positivo y motivo. Es solo una ayuda (el servidor decide al enviar). */
export const puedeDevolverElIngreso = (valores: ValoresDeLaDevolucion): boolean =>
  valores.medioDePagoId !== "" &&
  ES_IMPORTE_POSITIVO.test(valores.importe) &&
  valores.motivo.trim() !== "";

/** El pedido de «Devolver» lo de un ingreso; la clave la genera la pantalla por intento. */
export const armarElPedidoDeDevolucionDeIngreso = (
  claveDeIdempotencia: string,
  cajaId: string,
  ingresoId: string,
  valores: ValoresDeLaDevolucion,
) => ({
  claveDeIdempotencia,
  cajaId,
  ingresoId,
  medioDePagoId: valores.medioDePagoId,
  cuentaDeCobroId: valores.cuentaDeCobroId === "" ? null : valores.cuentaDeCobroId,
  importe: valores.importe,
  motivo: valores.motivo,
});
