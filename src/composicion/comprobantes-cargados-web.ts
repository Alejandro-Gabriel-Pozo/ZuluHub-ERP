import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  ComprobanteDeLaLista,
  DetalleDelComprobante,
  ListaDeComprobantes,
} from "../modulos/venta_sin_emision/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeLaListaDeComprobantes,
  entradaDelDetalleDelComprobante,
} from "./entradas-de-venta-sin-emision";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { Web } from "./web";

/**
 * La LISTA y el DETALLE de los comprobantes cargados para las pantallas (CVC-3b-2). Son LECTURAS: no escriben ni auditan. La empresa y quién mira salen de la sesión; el permiso (`ventas_cargadas.ver`), la sucursal
 * activa (validada contra el alcance, nunca «todas»), el orden y la paginación los decide la consulta del módulo (CVC-3b-1). La sucursal que la persona dice tener elegida llega como dato y el servidor la verifica.
 * Todo sale campo por campo (lista de permitidos): los importes como texto decimal exacto (la nota de crédito, con su signo menos), los instantes en ISO UTC (la pantalla los muestra en hora de Argentina) y las fechas
 * de negocio como `AAAA-MM-DD`. Los ids de persona NO salen: en su lugar va el correo (`personasParaMostrar`, una sola vez por detalle); si identidad no deja ver a las personas (permiso), el detalle sale igual con el
 * correo en `null` y no se inventa un nombre. Nunca salen la clave de idempotencia ni la huella. Todo rechazo de negocio sale como el genérico, salvo la sucursal sin elegir (su texto ya existe).
 * Chequeo: `test/integracion/comprobantes-cargados-web.test.ts`.
 */

export type DependenciasDeComprobantesCargadosWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeVentaSinEmision"]>,
    "listarComprobantesCargados" | "detalleDelComprobanteCargado"
  >;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type ReferenciaParaLaPantalla = Readonly<{
  id: string;
  tipo: string;
  puntoNumero: number;
  numero: number;
}>;

export type FilaDeLaListaParaLaPantalla = Readonly<{
  id: string;
  tipo: string;
  /** La letra del tipo; `null` en el tique (no lleva). */
  letra: string | null;
  tratamiento: "CON_DESGLOSE" | "SOLO_TOTAL";
  puntoNumero: number;
  numero: number;
  fecha: string;
  /** Decimal exacto con el signo de la nota de crédito. */
  importe: string;
  receptorNombre: string | null;
  /** El documento del receptor tal como se cargó; `null` = consumidor final. */
  receptorDocumento: string | null;
  sucursalId: string;
  estado: "PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO";
  motivoDeAnulacion: string | null;
  reemplazadaPor: ReferenciaParaLaPantalla | null;
  sobreLaFactura: ReferenciaParaLaPantalla | null;
  sinCobroVinculado: boolean;
}>;

export type CobroVinculadoParaLaPantalla = Readonly<{
  cobroId: string;
  tipo: "TICKET" | "INGRESO_DE_DINERO" | "OTRO";
  ticketNumero: number | null;
  caja: string;
  registradoEn: string;
  medioTipo: string | null;
  medioNombre: string | null;
  importe: string;
  importeCubierto: string;
  disponible: string | null;
}>;

export type ListaParaLaPantalla = Readonly<{
  sucursal: Readonly<{ id: string; nombre: string; activa: boolean }>;
  sucursalesParaElegir: readonly Readonly<{ id: string; nombre: string; activa: boolean }>[];
  filas: readonly FilaDeLaListaParaLaPantalla[];
  /** El id del último visto para pedir la página que sigue; `null` en la última. */
  siguiente: string | null;
}>;

export type DetalleParaLaPantalla = FilaDeLaListaParaLaPantalla &
  Readonly<{
    /** La `version` del comprobante: la que anular y corregir mandan de vuelta para saber que nadie lo tocó mientras se miraba. */
    version: number;
    /** El cliente del comprobante, si tiene (0242): para conservarlo o cambiarlo al corregir. */
    clienteId: string | null;
    clienteNombre: string | null;
    /** El punto de venta externo con el que se cargó (su número es `puntoNumero`): para precargar una corrección. */
    puntoId: string;
    clase: string;
    fechaDeServicioDesde: string | null;
    fechaDeServicioHasta: string | null;
    fechaDeVencimientoDePago: string | null;
    netoGravado: string | null;
    noGravado: string | null;
    exento: string | null;
    iva: string | null;
    moneda: string;
    medioDePago: Readonly<{ id: string; tipo: string; nombre: string | null }> | null;
    aCuenta: boolean;
    referencia: string | null;
    cae: string | null;
    caeVencimiento: string | null;
    lineas: readonly Readonly<{
      numero: number;
      conceptoId: string;
      concepto: string;
      alicuota: string;
      neto: string;
      iva: string;
    }>[];
    notas: readonly Readonly<{
      id: string;
      tipo: string;
      puntoNumero: number;
      numero: number;
      fecha: string;
      importe: string;
      estado: "PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO";
    }>[];
    /** La historia: los correos (`null` si no se pueden mostrar) y los instantes en ISO UTC. */
    registradoPor: string | null;
    registradoEn: string;
    /** Los cobros de caja vinculados hoy. */
    cobrosVinculados: readonly CobroVinculadoParaLaPantalla[];
    /** En la cuenta corriente del cliente: se cobra por ahí, no con cobros de caja. */
    enCuentaCorriente: boolean;
    completadoPor: string | null;
    completadoEn: string | null;
    anuladoPor: string | null;
    anuladoEn: string | null;
    /** El comprobante que este reemplaza, con la corrección: por qué se lo anuló, quién (correo) y cuándo. */
    reemplazaA:
      | (ReferenciaParaLaPantalla &
          Readonly<{
            motivo: string | null;
            corregidoPor: string | null;
            corregidoEn: string | null;
          }>)
      | null;
  }>;

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

const aLaFila = (f: ComprobanteDeLaLista): FilaDeLaListaParaLaPantalla => ({
  id: f.id,
  tipo: f.tipo,
  letra: f.letra,
  tratamiento: f.tratamiento,
  puntoNumero: f.puntoNumero,
  numero: f.numero,
  fecha: f.fecha,
  importe: f.importe,
  receptorNombre: f.receptorNombre,
  receptorDocumento: f.receptorDocumento,
  sucursalId: f.sucursalId,
  estado: f.estado,
  motivoDeAnulacion: f.motivoDeAnulacion,
  reemplazadaPor: f.reemplazadaPor,
  sobreLaFactura: f.sobreLaFactura,
  sinCobroVinculado: f.sinCobroVinculado,
});

const aLaLista = (l: ListaDeComprobantes): ListaParaLaPantalla => ({
  sucursal: { id: l.sucursal.id, nombre: l.sucursal.nombre, activa: l.sucursal.activa },
  sucursalesParaElegir: l.sucursalesParaElegir.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    activa: s.activa,
  })),
  filas: l.filas.map(aLaFila),
  siguiente: l.siguiente,
});

/** La lista de la sucursal activa (la elegida que dice la persona, verificada por el servidor), con los filtros permitidos y la página que sigue. El orden de la pantalla es el más nuevo primero. */
export function leerLaListaDeComprobantesCargados(
  d: DependenciasDeComprobantesCargadosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ListaParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeLaListaDeComprobantes,
    (entrada) =>
      d.consultas().listarComprobantesCargados(contexto, {
        sucursalElegida: entrada.sucursalElegida ?? null,
        estado: entrada.estado,
        puntoDeVentaExternoId: entrada.puntoDeVentaExternoId,
        desde: entrada.desde,
        hasta: entrada.hasta,
        orden: entrada.orden ?? "DESCENDENTE",
        despuesDe: entrada.despuesDe,
      }),
    aLaLista,
  );
}

type Correos = (id: string) => string | null;

async function correosDe(
  d: DependenciasDeComprobantesCargadosWeb,
  contexto: ContextoOperativo,
  ids: readonly string[],
): Promise<Resultado<Correos, unknown>> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return ok((): string | null => null);
  const personas = await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids: unicos });
  // Sin permiso para ver personas, el detalle sale con el correo en `null`; cualquier otro fallo (base, entrada) no se esconde.
  if (
    !personas.ok &&
    !(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))
  ) {
    return err(personas.error);
  }
  const correos = personas.ok ? personas.valor : new Map<string, string>();
  return ok((id: string): string | null => correos.get(personaId(id)) ?? null);
}

const aDetalle = (x: DetalleDelComprobante, correoDe: Correos): DetalleParaLaPantalla => ({
  ...aLaFila(x),
  version: x.version,
  clienteId: x.clienteId,
  clienteNombre: x.clienteNombre,
  puntoId: x.puntoId,
  clase: x.clase,
  fechaDeServicioDesde: x.fechaDeServicioDesde,
  fechaDeServicioHasta: x.fechaDeServicioHasta,
  fechaDeVencimientoDePago: x.fechaDeVencimientoDePago,
  netoGravado: x.netoGravado,
  noGravado: x.noGravado,
  exento: x.exento,
  iva: x.iva,
  moneda: x.moneda,
  medioDePago:
    x.medioDePago === null
      ? null
      : { id: x.medioDePago.id, tipo: x.medioDePago.tipo, nombre: x.medioDePago.nombre },
  aCuenta: x.aCuenta,
  referencia: x.referencia,
  cae: x.cae,
  caeVencimiento: x.caeVencimiento,
  lineas: x.lineas.map((l) => ({
    numero: l.numero,
    conceptoId: l.conceptoId,
    concepto: l.concepto,
    alicuota: l.alicuota,
    neto: l.neto,
    iva: l.iva,
  })),
  notas: x.notas.map((n) => ({
    id: n.id,
    tipo: n.tipo,
    puntoNumero: n.puntoNumero,
    numero: n.numero,
    fecha: n.fecha,
    importe: n.importe,
    estado: n.estado,
  })),
  registradoPor: correoDe(x.registradoPor),
  registradoEn: x.registradoEn.toISOString(),
  cobrosVinculados: x.cobrosVinculados.map((c) => ({
    cobroId: c.cobroId,
    tipo: c.tipo,
    ticketNumero: c.ticketNumero,
    caja: c.caja,
    registradoEn: c.registradoEn.toISOString(),
    medioTipo: c.medioTipo,
    medioNombre: c.medioNombre,
    importe: c.importe,
    importeCubierto: c.importeCubierto,
    disponible: c.disponible,
  })),
  enCuentaCorriente: x.enCuentaCorriente,
  completadoPor: x.completadoPor === null ? null : correoDe(x.completadoPor),
  completadoEn: x.completadoEn === null ? null : x.completadoEn.toISOString(),
  anuladoPor: x.anuladoPor === null ? null : correoDe(x.anuladoPor),
  anuladoEn: x.anuladoEn === null ? null : x.anuladoEn.toISOString(),
  reemplazaA:
    x.reemplazaA === null
      ? null
      : {
          id: x.reemplazaA.id,
          tipo: x.reemplazaA.tipo,
          puntoNumero: x.reemplazaA.puntoNumero,
          numero: x.reemplazaA.numero,
          motivo: x.reemplazaA.motivoDeAnulacion,
          corregidoPor: x.reemplazaA.anuladoPor === null ? null : correoDe(x.reemplazaA.anuladoPor),
          corregidoEn:
            x.reemplazaA.anuladoEn === null ? null : x.reemplazaA.anuladoEn.toISOString(),
        },
});

/** El detalle de un comprobante del alcance de la persona; uno que no existe, de otra empresa o de una sucursal ajena es el mismo error (el genérico). */
export function leerElDetalleDelComprobanteCargado(
  d: DependenciasDeComprobantesCargadosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DetalleParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDelDetalleDelComprobante,
    async (entrada) => {
      const detalle = await d
        .consultas()
        .detalleDelComprobanteCargado(contexto, entrada.comprobanteId);
      if (!detalle.ok) return detalle;
      const personas = [
        detalle.valor.registradoPor,
        ...(detalle.valor.completadoPor === null ? [] : [detalle.valor.completadoPor]),
        ...(detalle.valor.anuladoPor === null ? [] : [detalle.valor.anuladoPor]),
        ...(detalle.valor.reemplazaA?.anuladoPor == null
          ? []
          : [detalle.valor.reemplazaA.anuladoPor]),
      ];
      const correos = await correosDe(d, contexto, personas);
      if (!correos.ok) return correos;
      return ok({ detalle: detalle.valor, correoDe: correos.valor });
    },
    ({ detalle, correoDe }) => aDetalle(detalle, correoDe),
  );
}
