import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { alcanzaParaVerElGasto } from "../dominio/alcance-del-gasto";
import { repartoDelCargoDelGasto } from "../dominio/gasto";
import { esUuid } from "../dominio/identificadores";
import type { TxDeConsultasDeCompras } from "./contrato";
import { FORMA_DEL_CURSOR_SEPARADO, type PaginaDe } from "./lectura-separada";
import { TAMANO_DE_PAGINA } from "./lectura";

/**
 * Lo que leen las pantallas de «Gastos» (Compras, GS-2): la lista y la ficha de un gasto. SOLO LECTURA. Todo filtra por la empresa del contexto; el alcance es el de VER (DEC-COM-177: TODAS o al menos
 * una sucursal con porcentaje de su imputación vigente; «sin sucursal» exige TODAS; la lista trae solo los que se ven). Los importes salen SOLO si la consulta que envuelve esta lectura exigió `costos.ver` (`conImportes`); sin ellos nada de dinero viaja.
 */

const directorio = crearDirectorioDePartes();

export type EstadoDeGasto = "A_PAGAR" | "ANULADO";

export type EntradaDeListarGastos = Readonly<{
  /** El `siguiente` de la página anterior. */
  despuesDe?: string | undefined;
  /** Con importes: la consulta exige además `costos.ver`. */
  conImportes?: boolean | undefined;
}>;

export type GastoDeLista = Readonly<{
  comprobanteId: string;
  proveedorId: string;
  /** El nombre del proveedor; `null` si no se puede mostrar (parte anonimizada). */
  proveedorNombre: string | null;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fechaNegocio: string;
  /** El mes de IVA (`AAAA-MM-01`); `null` si no se guardó. */
  periodo: string | null;
  rubros: readonly string[];
  /** `null` sin `costos.ver`. */
  totalSegunFactura: string | null;
  estado: EstadoDeGasto;
}>;

export type FichaDeGasto = Readonly<{
  comprobanteId: string;
  proveedorId: string;
  proveedorNombre: string | null;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fechaDelComprobante: string | null;
  fechaDeVencimientoDePago: string | null;
  fechaNegocio: string;
  periodo: string | null;
  enDolares: Readonly<{ totalOriginal: string; cotizacion: string }> | null;
  periodoDelGasto: string | null;
  estado: EstadoDeGasto;
  /** Solo si está anulado: el motivo que escribió quien lo anuló. */
  motivoDeAnulacion: string | null;
  renglones: readonly Readonly<{
    numero: number;
    rubroId: string | null;
    rubro: string;
    alicuota: string | null;
    /** `null` sin `costos.ver`. */
    netoDeLinea: string | null;
    ivaDeLinea: string | null;
  }>[];
  /** La imputación por sucursal, en el orden fijo del reparto; el importe es lo que esa sucursal carga (el mismo reparto que el cargo del libro); `null` sin `costos.ver`. */
  imputaciones: readonly Readonly<{
    sucursalId: string | null;
    porcentaje: string;
    importe: string | null;
  }>[];
  /** El número del ajuste cuya imputación rige (0 = la original): lo que manda quien ajusta para detectar que alguien ajustó antes. */
  ajusteVigente: number;
  /** La imputación original (número 0) y cada ajuste con quién, cuándo y por qué, del primero al último. */
  historial: readonly Readonly<{
    numero: number;
    motivo: string | null;
    registradoPor: string | null;
    registradoEn: string | null;
    imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  }>[];
  /** `null` sin `costos.ver`. */
  totales: Readonly<{
    netoGravado: string;
    noGravado: string;
    exento: string;
    iva: string;
    tributosTotal: string;
    totalCalculado: string;
    totalSegunFactura: string;
  }> | null;
}>;

type RLectura<S> = Resultado<
  S,
  "CURSOR_INVALIDO" | "IDENTIFICADOR_INVALIDO" | "SUCURSAL_FUERA_DE_ALCANCE"
>;

const estadoDeGasto = (estado: "REGISTRADO" | "ANULADO"): EstadoDeGasto =>
  estado === "ANULADO" ? "ANULADO" : "A_PAGAR";

export async function listarGastosDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeListarGastos,
): Promise<RLectura<PaginaDe<GastoDeLista>>> {
  // Con alcance acotado la lista trae los gastos cuya imputación vigente toca AL MENOS UNA sucursal del alcance (ver, DEC-COM-177); «sin sucursal» exige TODAS y una lista vacía no ve ninguno.
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  let despuesDe: { fechaNegocio: string; id: string } | null = null;
  if (entrada.despuesDe !== undefined) {
    const partes = FORMA_DEL_CURSOR_SEPARADO.exec(entrada.despuesDe);
    if (
      partes === null ||
      !esUuid(partes[2] as string) ||
      !fechaCivilDesdeTexto(partes[1] as string).ok
    ) {
      return err("CURSOR_INVALIDO");
    }
    despuesDe = { fechaNegocio: partes[1] as string, id: partes[2] as string };
  }
  const filas = await tx.gastos.lista(contexto.empresaId, {
    despuesDe,
    limite: TAMANO_DE_PAGINA + 1,
    alcance: alcance === "TODAS" ? null : alcance,
  });
  const pagina = filas.slice(0, TAMANO_DE_PAGINA);
  const nombres = await directorio.nombresParaMostrar(tx, contexto.empresaId, [
    ...new Set(pagina.map((f) => f.proveedorId)),
  ]);
  const ultima = pagina.at(-1);
  return ok({
    filas: pagina.map((f) => ({
      comprobanteId: f.id,
      proveedorId: f.proveedorId,
      proveedorNombre: nombres.get(f.proveedorId) ?? null,
      tipo: f.tipo,
      puntoDeVenta: f.puntoDeVenta,
      numero: f.numero,
      fechaNegocio: f.fechaNegocio,
      periodo: f.periodo,
      rubros: f.rubros,
      totalSegunFactura: entrada.conImportes === true ? f.totalSegunFactura : null,
      estado: estadoDeGasto(f.estado),
    })),
    siguiente:
      filas.length > TAMANO_DE_PAGINA && ultima !== undefined
        ? `${ultima.fechaNegocio}|${ultima.id}`
        : null,
  });
}

/** La ficha de un gasto. `null` si no existe, es de otra empresa o no es un gasto (indistinguible). */
export async function fichaDeGastoDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ comprobanteId: string; conImportes?: boolean | undefined }>,
): Promise<Resultado<FichaDeGasto | null, "IDENTIFICADOR_INVALIDO" | "SUCURSAL_FUERA_DE_ALCANCE">> {
  if (!esUuid(entrada.comprobanteId)) return err("IDENTIFICADOR_INVALIDO");
  const { empresaId } = contexto;
  const gasto = await tx.gastos.periodoDe(empresaId, entrada.comprobanteId);
  if (gasto === null) return ok(null);
  // Ver un gasto exige TODAS o al menos una sucursal de su imputación vigente (DEC-COM-177): se mira ANTES de leer nada más.
  const vigente = await tx.gastos.imputacionVigenteDe(empresaId, entrada.comprobanteId);
  const imputaciones = vigente.filas;
  const alcanceDeQuienMira = await tx.autorizacion.sucursalesDelActor(contexto);
  if (!alcanzaParaVerElGasto(alcanceDeQuienMira, imputaciones)) {
    return err("SUCURSAL_FUERA_DE_ALCANCE");
  }
  const c = await tx.comprobantesDeProveedor.obtener(empresaId, entrada.comprobanteId);
  if (c === null) return ok(null);
  const conImportes = entrada.conImportes === true;
  const [lineas, importes, tributos, nombres, ajustes, originales] = await Promise.all([
    tx.detalleDeComprobantes.lineasDe(empresaId, c.id),
    tx.detalleDeComprobantes.importesDe(empresaId, c.id),
    tx.detalleDeComprobantes.tributosDe(empresaId, c.id),
    directorio.nombresParaMostrar(tx, empresaId, [c.proveedorId]),
    tx.gastos.ajustesDe(empresaId, c.id),
    tx.gastos.imputacionesDe(empresaId, c.id),
  ]);
  // El importe de cada sucursal: el mismo reparto que el del cargo (una regla, un lugar), con lo guardado.
  const reparto = conImportes
    ? repartoDelCargoDelGasto(
        {
          importesPorAlicuota: importes,
          netoGravado: c.netoGravado,
          noGravado: c.noGravado,
          exento: c.exento,
          tributos,
          totalCalculado: c.totalCalculado,
          totalSegunFactura: c.totalSegunFactura,
        },
        imputaciones.map((i) => ({ sucursalId: i.sucursalId, porcentaje: i.porcentaje })),
        vigente.regla,
      )
    : null;
  const importeDe = (sucursalId: string | null): string | null => {
    if (reparto === null || !reparto.ok) return null;
    return reparto.valor.find((r) => r.sucursalId === sucursalId)?.importe ?? "0.00";
  };
  return ok({
    comprobanteId: c.id,
    proveedorId: c.proveedorId,
    proveedorNombre: nombres.get(c.proveedorId) ?? null,
    tipo: c.tipo,
    puntoDeVenta: c.puntoDeVenta,
    numero: c.numero,
    fechaDelComprobante: c.fechaDelComprobante,
    fechaDeVencimientoDePago: c.fechaDeVencimientoDePago,
    fechaNegocio: c.fechaNegocio,
    periodo: gasto.periodo,
    enDolares: c.enDolares,
    periodoDelGasto: c.periodoDelGasto,
    estado: estadoDeGasto(c.estado),
    motivoDeAnulacion: c.estado === "ANULADO" ? c.motivoDeAnulacion : null,
    renglones: lineas.map((l) => ({
      numero: l.numero,
      rubroId: l.conceptoId ?? null,
      rubro: l.descripcion,
      alicuota: l.alicuota,
      netoDeLinea: conImportes ? l.netoDeLinea : null,
      ivaDeLinea: conImportes ? l.ivaDeLinea : null,
    })),
    imputaciones: imputaciones.map((i) => ({
      sucursalId: i.sucursalId,
      porcentaje: i.porcentaje,
      importe: importeDe(i.sucursalId),
    })),
    ajusteVigente: vigente.ajusteNumero,
    // La historia: la imputación original (número 0) y cada ajuste, del primero al último; nada se borra. Se muestra cada versión que quien mira podría ver (DEC-COM-177: toca al menos una sucursal de su alcance); una anterior sin ninguna de sus sucursales no sale.
    historial: [
      {
        numero: 0,
        motivo: null,
        registradoPor: null,
        registradoEn: null,
        imputaciones: originales.map((i) => ({
          sucursalId: i.sucursalId,
          porcentaje: i.porcentaje,
        })),
      },
      ...ajustes.map((a) => ({
        numero: a.numero,
        motivo: a.motivo,
        registradoPor: a.registradoPor,
        registradoEn: a.registradoEn.toISOString(),
        imputaciones: a.filas.map((i) => ({ sucursalId: i.sucursalId, porcentaje: i.porcentaje })),
      })),
    ].filter((h) => alcanzaParaVerElGasto(alcanceDeQuienMira, h.imputaciones)),
    totales: conImportes
      ? {
          netoGravado: c.netoGravado,
          noGravado: c.noGravado,
          exento: c.exento,
          iva: c.iva,
          tributosTotal: c.tributosTotal,
          totalCalculado: c.totalCalculado,
          totalSegunFactura: c.totalSegunFactura,
        }
      : null,
  });
}
