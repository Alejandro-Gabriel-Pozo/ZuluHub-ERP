import { confirmacionDeEfectivoNegativo } from "./errores-de-caja";
import { z } from "zod";
import { MEDIOS_DE_PAGO, TIPOS_DE_RETENCION } from "../modulos/compras/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera de la cuenta del proveedor (Compras CP-2c-1): de lo que manda el navegador a lo que reciben `declararPagoACuenta`, `registrarAnticipoAProveedor`, `anularPagoACuenta` y `anularRetencionDePago`. Lista de permitidos: solo
 * se toman los campos declarados; cualquier otro (`empresaId`, `sucursalId` suelta, `importe` del pago…) hace inválido el pedido (el genérico). Lo transferido NO es un campo: es la suma de los medios. Cada pedido lleva la clave de la
 * pantalla abierta (idempotencia: repetir es lo mismo). Los importes, las fechas y los porcentajes viajan como texto y los valida el dominio; el tipo de retención y el medio son de listas cerradas (una regla, un lugar).
 * Chequeo: `entradas-de-cuenta-del-proveedor.test.ts`.
 */

const MEDIO = z.strictObject({ medio: z.enum(MEDIOS_DE_PAGO), importe: texto });
const RETENCION = z.strictObject({
  tipo: z.enum(TIPOS_DE_RETENCION),
  importe: texto,
  descripcion: texto.nullish(),
  numeroDeCertificado: texto.nullish(),
  fechaDelCertificado: texto.nullish(),
  regimen: texto.nullish(),
  base: texto.nullish(),
  alicuota: texto.nullish(),
  referencia: texto.nullish(),
});

/** Lo que no se informó no viaja (un campo vacío del formulario es «no informado»). */
const sinVacios = <T extends Record<string, unknown>>(objeto: T): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(objeto).filter(([, v]) => v !== null && v !== undefined && v !== ""),
  );

const COMUN = {
  clave: identificador,
  proveedorId: identificador,
  fechaDePago: texto,
  medios: z.array(MEDIO).min(1).max(MEDIOS_DE_PAGO.length),
  retenciones: z.array(RETENCION).max(20).optional(),
  cajaId: identificador.nullish(),
  motivo: texto.nullish(),
  confirmaEfectivoNegativo: z.boolean().optional(),
};

type Retenciones = readonly Record<string, unknown>[];

function armar(v: {
  cajaId?: string | null | undefined;
  motivo?: string | null | undefined;
  retenciones?: readonly Record<string, unknown>[] | undefined;
  confirmaEfectivoNegativo?: boolean | undefined;
}): Readonly<{
  retenciones?: Retenciones;
  salidaDeCaja?: { cajaId: string; motivo: string };
  confirmaciones?: readonly string[];
}> {
  return {
    ...confirmacionDeEfectivoNegativo(v.confirmaEfectivoNegativo),
    ...(v.retenciones === undefined || v.retenciones.length === 0
      ? {}
      : { retenciones: v.retenciones.map(sinVacios) }),
    // Caja y motivo van juntos o ninguno: una caja sin motivo (o al revés) llega al servidor como una salida mal formada y se rechaza allá.
    ...((v.cajaId ?? null) === null && (v.motivo ?? null) === null
      ? {}
      : { salidaDeCaja: { cajaId: v.cajaId ?? "", motivo: v.motivo ?? "" } }),
  };
}

export type EntradaWebDePagoACuenta = Readonly<{
  clave: string;
  proveedorId: string;
  fechaDePago: string;
  medios: readonly Readonly<{ medio: (typeof MEDIOS_DE_PAGO)[number]; importe: string }>[];
  retenciones?: Retenciones;
  imputaciones?: readonly Readonly<{ comprobanteId: string; importe: string }>[];
  loMasAntiguo?: true;
  delPedido?: readonly Readonly<{ pedidoId: string; esElPago: boolean }>[] | undefined;
  vistas?:
    | readonly Readonly<{ comprobanteId: string; pendiente: string; pagos: readonly string[] }>[]
    | undefined;
  avisado?: string | undefined;
  salidaDeCaja?: Readonly<{ cajaId: string; motivo: string }>;
  confirmaciones?: readonly string[];
}>;

/** Lo contestado a «¿Este pago es el del pedido…?», una respuesta por pedido. */
const DEL_PEDIDO = z
  .array(z.strictObject({ pedidoId: identificador, esElPago: z.boolean() }))
  .max(100)
  .optional();

const FORMA_DE_PAGAR = z.strictObject({
  ...COMUN,
  imputaciones: z
    .array(z.strictObject({ comprobanteId: identificador, importe: texto }))
    .max(100)
    .optional(),
  loMasAntiguo: z.literal(true).optional(),
  vistas: z
    .array(
      z.strictObject({
        comprobanteId: identificador,
        pendiente: texto,
        // fuente-unica: ajeno — cantidad de pagos de una factura que la pantalla mostraba, no es el largo de un texto
        pagos: z.array(identificador).max(200),
      }),
    )
    .max(1000)
    .optional(),
  avisado: texto.optional(),
  delPedido: DEL_PEDIDO,
});

export function entradaDePagoACuenta(
  crudo: unknown,
): Resultado<EntradaWebDePagoACuenta, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_PAGAR, crudo);
  if (!leida.ok) return leida;
  const {
    cajaId,
    motivo,
    retenciones,
    imputaciones,
    loMasAntiguo,
    confirmaEfectivoNegativo,
    ...resto
  } = leida.valor;
  return {
    ok: true,
    valor: {
      ...resto,
      ...armar({ cajaId, motivo, retenciones, confirmaEfectivoNegativo }),
      ...(imputaciones === undefined ? {} : { imputaciones }),
      ...(loMasAntiguo === undefined ? {} : { loMasAntiguo }),
    },
  };
}

export type EntradaWebDeAnticipo = Readonly<{
  clave: string;
  proveedorId: string;
  fechaDePago: string;
  medios: EntradaWebDePagoACuenta["medios"];
  retenciones?: Retenciones;
  reparto?: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  salidaDeCaja?: Readonly<{ cajaId: string; motivo: string }>;
  confirmaciones?: readonly string[];
}>;

const FORMA_DE_ANTICIPO = z.strictObject({
  ...COMUN,
  reparto: z
    .array(z.strictObject({ sucursalId: identificador.nullable(), porcentaje: texto }))
    .max(20)
    .optional(),
});

export function entradaDeAnticipo(crudo: unknown): Resultado<EntradaWebDeAnticipo, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_ANTICIPO, crudo);
  if (!leida.ok) return leida;
  const { cajaId, motivo, retenciones, reparto, confirmaEfectivoNegativo, ...resto } = leida.valor;
  return {
    ok: true,
    valor: {
      ...resto,
      ...armar({ cajaId, motivo, retenciones, confirmaEfectivoNegativo }),
      ...(reparto === undefined ? {} : { reparto }),
    },
  };
}

export type EntradaWebDeAnularPagoACuenta = Readonly<{
  clave: string;
  pagoId: string;
  motivo: string;
  devolverEnCajaId?: string | undefined;
}>;
const FORMA_DE_ANULAR_PAGO = z.strictObject({
  clave: identificador,
  pagoId: identificador,
  motivo: texto,
  devolverEnCajaId: identificador.optional(),
});
export function entradaDeAnularPagoACuenta(
  crudo: unknown,
): Resultado<EntradaWebDeAnularPagoACuenta, ErrorDeEntrada> {
  return leer(FORMA_DE_ANULAR_PAGO, crudo);
}

export type EntradaWebDeAnularRetencion = Readonly<{
  clave: string;
  retencionId: string;
  motivo: string;
}>;
const FORMA_DE_ANULAR_RETENCION = z.strictObject({
  clave: identificador,
  retencionId: identificador,
  motivo: texto,
});
export function entradaDeAnularRetencion(
  crudo: unknown,
): Resultado<EntradaWebDeAnularRetencion, ErrorDeEntrada> {
  return leer(FORMA_DE_ANULAR_RETENCION, crudo);
}

/** Solo el proveedor: lo que piden las lecturas de la ficha. */
export type EntradaWebDeProveedor = Readonly<{ proveedorId: string }>;
const FORMA_DE_PROVEEDOR = z.strictObject({ proveedorId: identificador });
export function entradaDeProveedorDeLaCuenta(
  crudo: unknown,
): Resultado<EntradaWebDeProveedor, ErrorDeEntrada> {
  return leer(FORMA_DE_PROVEEDOR, crudo);
}

/**
 * «Completar datos» de una retención (CP-2c-2): la clave de la hoja abierta, la retención y la VERSIÓN de los datos que vio quien completa (si otra persona completó antes, el servidor lo rechaza). Solo viajan los datos que se
 * informaron (lo vacío no es «borrar»: no se manda); el motivo solo si se pisa un dato ya informado. Lista de permitidos: ni el tipo ni el importe de la retención son campos.
 */
export type EntradaWebDeCompletarDatos = Readonly<{
  clave: string;
  retencionId: string;
  versionVista: number;
  numeroDeCertificado?: string;
  fechaDelCertificado?: string;
  regimen?: string;
  base?: string;
  alicuota?: string;
  referencia?: string;
  motivo?: string;
}>;
const FORMA_DE_COMPLETAR = z.strictObject({
  clave: identificador,
  retencionId: identificador,
  versionVista: z.number().int().min(0).max(1_000_000),
  numeroDeCertificado: texto.nullish(),
  fechaDelCertificado: texto.nullish(),
  regimen: texto.nullish(),
  base: texto.nullish(),
  alicuota: texto.nullish(),
  referencia: texto.nullish(),
  motivo: texto.nullish(),
});
export function entradaDeCompletarDatos(
  crudo: unknown,
): Resultado<EntradaWebDeCompletarDatos, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_COMPLETAR, crudo);
  if (!leida.ok) return leida;
  return { ok: true, valor: sinVacios(leida.valor) as EntradaWebDeCompletarDatos };
}

/** El listado de retenciones con datos incompletos: el período (fechas civiles, sin ninguna es el mes en curso) y el cursor de la página siguiente; nada más. */
export type EntradaWebDeRetencionesIncompletas = Readonly<{
  desde?: string;
  hasta?: string;
  despuesDe?: string;
}>;
const FORMA_DE_INCOMPLETAS = z.strictObject({
  desde: texto.nullish(),
  hasta: texto.nullish(),
  despuesDe: texto.nullish(),
});
export function entradaDeRetencionesIncompletas(
  crudo: unknown,
): Resultado<EntradaWebDeRetencionesIncompletas, ErrorDeEntrada> {
  const leida = leer(FORMA_DE_INCOMPLETAS, crudo);
  if (!leida.ok) return leida;
  return { ok: true, valor: sinVacios(leida.valor) };
}

/** Aplicar un saldo a favor (un anticipo) contra una factura o un gasto (CP-2c-2): la clave de la hoja abierta, el pago, el comprobante y el importe (texto decimal). Nada más: la empresa y quién aplica salen de la sesión. */
export type EntradaWebDeAplicarAnticipo = Readonly<{
  clave: string;
  pagoId: string;
  comprobanteId: string;
  importe: string;
  delPedido?: readonly Readonly<{ pedidoId: string; esElPago: boolean }>[] | undefined;
}>;
const FORMA_DE_APLICAR = z.strictObject({
  clave: identificador,
  pagoId: identificador,
  comprobanteId: identificador,
  importe: texto,
  delPedido: DEL_PEDIDO,
});
export function entradaDeAplicarAnticipo(
  crudo: unknown,
): Resultado<EntradaWebDeAplicarAnticipo, ErrorDeEntrada> {
  return leer(FORMA_DE_APLICAR, crudo);
}

/** Deshacer lo aplicado de un pago contra un comprobante (CP-2c-2): como aplicar, con el motivo obligatorio; sin importe es todo lo aplicado de ese pago. */
export type EntradaWebDeDeshacerAplicacion = Readonly<{
  clave: string;
  pagoId: string;
  comprobanteId: string;
  importe?: string | undefined;
  motivo: string;
}>;
const FORMA_DE_DESHACER = z.strictObject({
  clave: identificador,
  pagoId: identificador,
  comprobanteId: identificador,
  importe: texto.optional(),
  motivo: texto,
});
export function entradaDeDeshacerAplicacion(
  crudo: unknown,
): Resultado<EntradaWebDeDeshacerAplicacion, ErrorDeEntrada> {
  return leer(FORMA_DE_DESHACER, crudo);
}

/** Solo el comprobante: lo que pide la lectura de lo aplicado (CP-2c-2). */
export type EntradaWebDeComprobanteDeLaCuenta = Readonly<{ comprobanteId: string }>;
const FORMA_DE_COMPROBANTE = z.strictObject({ comprobanteId: identificador });
export function entradaDeComprobanteDeLaCuenta(
  crudo: unknown,
): Resultado<EntradaWebDeComprobanteDeLaCuenta, ErrorDeEntrada> {
  return leer(FORMA_DE_COMPROBANTE, crudo);
}
