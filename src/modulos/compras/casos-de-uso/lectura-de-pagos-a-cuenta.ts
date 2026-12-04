import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { periodoDeRetenciones, type PeriodoDeRetenciones } from "../dominio/periodo-de-retenciones";
import { esUuid } from "../dominio/identificadores";
import type { DatosDelCertificado, TipoDeRetencion } from "../dominio/retencion";
import { exigirAlcanceDelComprobante } from "./comun";
import type { DependenciasDeConsultasDeCompras, TxDeConsultasDeCompras } from "./contrato";

/**
 * Lo que leen las pantallas de la cuenta del proveedor (Compras CP-2a-2): los anticipos sin aplicar, los pagos a cuenta de un proveedor con sus retenciones y las retenciones con datos incompletos. SOLO LECTURA. Todo
 * filtra por la empresa del contexto. Guard `comprobantes_de_proveedor.pagar` (gerente y administrador: nadie más ve saldos ni anticipos) y alcance sobre TODAS las sucursales (un saldo o un anticipo puede ser «sin
 * sucursal» y el listado fiscal es de la empresa): con un alcance menor, `SUCURSAL_FUERA_DE_ALCANCE` sin leer nada.
 */
const directorio = crearDirectorioDePartes();
const LIMITE_DE_PAGINA = 200;
const LIMITE_DE_PAGOS = 100;

type RLectura<S> = Resultado<
  S,
  "CURSOR_INVALIDO" | "IDENTIFICADOR_INVALIDO" | "SUCURSAL_FUERA_DE_ALCANCE" | "PERIODO_INVALIDO"
>;

async function conAlcanceTotal<S>(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  trabajo: () => Promise<RLectura<S>>,
): Promise<RLectura<S>> {
  if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
    return err("SUCURSAL_FUERA_DE_ALCANCE");
  }
  return trabajo();
}

export type AnticipoSinAplicar = Readonly<{
  pagoId: string;
  proveedorId: string;
  proveedorNombre: string | null;
  fechaDePago: string;
  /** El asiento del saldo: 1 = el anticipo; 10 + n = la retención n que quedó abierta. */
  orden: number;
  clase: string;
  importe: string;
  aplicado: string;
  pendiente: string;
}>;

/** Los saldos a favor abiertos que salen de un ANTICIPO (de un proveedor o de todos), del más antiguo al más nuevo; con `pendiente` > 0 todavía se pueden aplicar. */
export function anticiposSinFacturaAplicadaDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ proveedorId?: string | undefined }>,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
): Promise<RLectura<readonly AnticipoSinAplicar[]>> {
  const { empresaId } = contexto;
  if (entrada.proveedorId !== undefined && !esUuid(entrada.proveedorId)) {
    return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
  }
  return conAlcanceTotal(tx, contexto, async () => {
    const proveedores =
      entrada.proveedorId === undefined
        ? await tx.retencionesDePago.proveedoresConAnticipos(empresaId)
        : [entrada.proveedorId];
    const filas: Omit<AnticipoSinAplicar, "proveedorNombre">[] = [];
    for (const proveedorId of proveedores) {
      const creditos = await libro.creditosAbiertosDelProveedor(tx, contexto, { proveedorId });
      if (!creditos.ok)
        throw new Error(`el libro no pudo leer los saldos a favor: ${creditos.error}`);
      for (const c of creditos.valor) {
        const pago = await tx.pagosACuentaDeProveedor.obtener(empresaId, c.pagoId);
        if (pago === null || pago.tipo !== "ANTICIPO" || pago.proveedorId !== proveedorId) continue;
        filas.push({ ...c, proveedorId, fechaDePago: pago.fechaDePago });
      }
    }
    const nombres = await directorio.nombresParaMostrar(tx, empresaId, [
      ...new Set(filas.map((f) => f.proveedorId)),
    ]);
    return ok(
      filas
        .sort((a, b) =>
          a.fechaDePago !== b.fechaDePago
            ? a.fechaDePago < b.fechaDePago
              ? -1
              : 1
            : a.pagoId !== b.pagoId
              ? a.pagoId < b.pagoId
                ? -1
                : 1
              : a.orden - b.orden,
        )
        .map((f) => ({ ...f, proveedorNombre: nombres.get(f.proveedorId) ?? null })),
    );
  });
}

export type RetencionDeUnPago = Readonly<{
  retencionId: string;
  numero: number;
  tipo: TipoDeRetencion;
  descripcion: string | null;
  importe: string;
  estado: "VIGENTE" | "ANULADA";
  /** La versión de los datos vigentes (0 = los de la fila original): es lo que manda quien completa. */
  versionDeLosDatos: number;
  datos: DatosDelCertificado;
}>;
export type PagoACuentaDeUnProveedor = Readonly<{
  pagoId: string;
  tipo: "PAGO" | "ANTICIPO";
  fechaDePago: string;
  importe: string;
  medios: readonly Readonly<{ medio: string; importe: string }>[];
  estado: "VIGENTE" | "ANULADO";
  motivoDeAnulacion: string | null;
  retenciones: readonly RetencionDeUnPago[];
}>;

/** Los pagos a cuenta y anticipos de un proveedor (los 100 más nuevos), con sus medios y sus retenciones con los datos vigentes del certificado. */
export function pagosDeUnProveedorDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ proveedorId: string }>,
): Promise<RLectura<readonly PagoACuentaDeUnProveedor[]>> {
  const { empresaId } = contexto;
  if (!esUuid(entrada.proveedorId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
  return conAlcanceTotal(tx, contexto, async () => {
    const pagos = await tx.retencionesDePago.pagosDeUnProveedor(
      empresaId,
      entrada.proveedorId,
      LIMITE_DE_PAGOS,
    );
    const salida: PagoACuentaDeUnProveedor[] = [];
    for (const { pago, anulado, motivoDeAnulacion } of pagos) {
      const retenciones: RetencionDeUnPago[] = [];
      for (const r of await tx.pagosACuentaDeProveedor.retencionesDe(empresaId, pago.id)) {
        const vigente = await tx.retencionesDePago.datosVigentesDe(empresaId, r.id);
        retenciones.push({
          retencionId: r.id,
          numero: r.numero,
          tipo: r.tipo,
          descripcion: r.descripcion,
          importe: r.importe,
          estado: r.anulada ? "ANULADA" : "VIGENTE",
          versionDeLosDatos: vigente.version,
          datos: vigente.datos,
        });
      }
      salida.push({
        pagoId: pago.id,
        tipo: pago.tipo,
        fechaDePago: pago.fechaDePago,
        importe: pago.importe,
        medios: await tx.pagosACuentaDeProveedor.mediosDe(empresaId, pago.id),
        estado: anulado ? "ANULADO" : "VIGENTE",
        motivoDeAnulacion,
        retenciones,
      });
    }
    return ok(salida);
  });
}

export type EntradaDeRetencionesIncompletas = Readonly<{
  /** Fechas civiles `YYYY-MM-DD` de la fecha del PAGO; sin ninguna, el mes en curso (Argentina). El rango no pasa de 366 días. */
  desde?: string | undefined;
  hasta?: string | undefined;
  /** El `siguiente` de la página anterior (con el mismo período). */
  despuesDe?: string | undefined;
}>;
export type RetencionIncompletaDeLista = Readonly<{
  retencionId: string;
  pagoId: string;
  fechaDePago: string;
  proveedorId: string;
  proveedorNombre: string | null;
  proveedorCuit: string | null;
  tipo: TipoDeRetencion;
  descripcion: string | null;
  importe: string;
  /** La versión de los datos vigentes (0 = los de la fila original): es lo que manda quien completa. */
  versionDeLosDatos: number;
  /** Los datos vigentes: `null` es «falta». La referencia no cuenta para estar completa. */
  datos: DatosDelCertificado;
}>;
export type PaginaDeRetencionesIncompletas = Readonly<{
  periodo: PeriodoDeRetenciones;
  /** «N incompletas de M» y la suma de lo incompleto, de TODO el período (no solo de la página). */
  resumen: Readonly<{ incompletas: number; total: number; sumaIncompleta: string }>;
  filas: readonly RetencionIncompletaDeLista[];
  siguiente: string | null;
}>;

const FORMA_DEL_CURSOR_DE_RETENCIONES = /^(\d{4}-\d{2}-\d{2})_([0-9a-f-]{36})_([0-9a-f-]{36})$/;

/**
 * Las retenciones VIGENTES (sin espejo, ni espejo ni de un pago anulado) a las que les falta alguno de número, fecha, régimen, base o alícuota, mirando el dato vigente; el período es el mes de la fecha del pago (con
 * desde/hasta, tope 366 días). Del más antiguo al más nuevo (fecha del pago, proveedor, id), paginado estable de 200 con cursor. Sin exportación.
 */
export function retencionesConDatosIncompletosDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeRetencionesIncompletas,
): Promise<RLectura<PaginaDeRetencionesIncompletas>> {
  const { empresaId } = contexto;
  return conAlcanceTotal(tx, contexto, async () => {
    const periodo = periodoDeRetenciones(entrada, contexto.ahora);
    if (!periodo.ok) return err("PERIODO_INVALIDO");
    let despuesDe: { fechaDePago: string; proveedorId: string; id: string } | null = null;
    if (entrada.despuesDe !== undefined) {
      const partes = FORMA_DEL_CURSOR_DE_RETENCIONES.exec(entrada.despuesDe);
      if (
        partes === null ||
        !fechaCivilDesdeTexto(partes[1] as string).ok ||
        !esUuid(partes[2] as string) ||
        !esUuid(partes[3] as string)
      ) {
        return err("CURSOR_INVALIDO");
      }
      despuesDe = {
        fechaDePago: partes[1] as string,
        proveedorId: partes[2] as string,
        id: partes[3] as string,
      };
    }
    const filas = await tx.retencionesDePago.retencionesIncompletas(empresaId, {
      desde: periodo.valor.desde,
      hasta: periodo.valor.hasta,
      despuesDe,
      limite: LIMITE_DE_PAGINA + 1,
    });
    const pagina = filas.slice(0, LIMITE_DE_PAGINA);
    const ids = [...new Set(pagina.map((f) => f.proveedorId))];
    const nombres = await directorio.nombresParaMostrar(tx, empresaId, ids);
    const partes = await tx.partes.obtenerVarias(empresaId, ids);
    const cuits = new Map(
      partes.map((p) => [p.id, p.documento?.tipo === "CUIT" ? p.documento.numero : null] as const),
    );
    const resumen = await tx.retencionesDePago.resumenDeRetenciones(
      empresaId,
      periodo.valor.desde,
      periodo.valor.hasta,
    );
    const ultima = pagina.at(-1);
    return ok({
      periodo: periodo.valor,
      resumen: {
        incompletas: resumen.incompletas,
        total: resumen.total,
        sumaIncompleta: resumen.suma,
      },
      filas: pagina.map((f) => ({
        retencionId: f.retencionId,
        pagoId: f.pagoId,
        fechaDePago: f.fechaDePago,
        proveedorId: f.proveedorId,
        proveedorNombre: nombres.get(f.proveedorId) ?? null,
        proveedorCuit: cuits.get(f.proveedorId) ?? null,
        tipo: f.tipo,
        descripcion: f.descripcion,
        importe: f.importe,
        versionDeLosDatos: f.versionDeLosDatos,
        datos: f.datos,
      })),
      siguiente:
        filas.length > LIMITE_DE_PAGINA && ultima !== undefined
          ? `${ultima.fechaDePago}_${ultima.proveedorId}_${ultima.retencionId}`
          : null,
    });
  });
}

export type FacturaAbiertaDelProveedor = Readonly<{
  comprobanteId: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  /** `AAAA-MM-DD`; `null` si no tiene vencimiento de pago. */
  vencimientoDePago: string | null;
  /** Texto decimal en pesos. */
  total: string;
  pendiente: string;
}>;

/**
 * Las facturas y gastos del proveedor con algo pendiente en el libro, DENTRO del alcance de quien mira, de la que vence primero a la que vence último (la «más antigua primero» de «Pagar a cuenta»). Guard `comprobantes_de_proveedor.pagar`
 * (lo pone `leer`); sin libro de saldos, vacío. Lo fuera de alcance no se muestra (el servidor lo vuelve a verificar al pagar).
 */
export async function facturasAbiertasDelProveedorDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ proveedorId: string }>,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
): Promise<RLectura<readonly FacturaAbiertaDelProveedor[]>> {
  if (!esUuid(entrada.proveedorId)) return err("IDENTIFICADOR_INVALIDO");
  const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, {
    proveedorId: entrada.proveedorId,
  });
  if (!abiertos.ok) throw new Error("no se pudieron leer los cargos abiertos del proveedor");
  const filas: FacturaAbiertaDelProveedor[] = [];
  for (const cargo of abiertos.valor) {
    const c = await tx.comprobantesDeProveedor.obtener(contexto.empresaId, cargo.comprobanteId);
    if (c === null || c.proveedorId !== entrada.proveedorId || c.estado === "ANULADO") continue;
    if (!(await exigirAlcanceDelComprobante(tx, contexto, c.id)).ok) continue;
    filas.push({
      comprobanteId: c.id,
      tipo: c.tipo,
      puntoDeVenta: c.puntoDeVenta,
      numero: c.numero,
      vencimientoDePago: c.fechaDeVencimientoDePago,
      total: c.totalSegunFactura,
      pendiente: cargo.pendiente,
    });
  }
  return ok(
    filas.sort((a, b) =>
      (a.vencimientoDePago ?? "9999-12-31") === (b.vencimientoDePago ?? "9999-12-31")
        ? a.comprobanteId < b.comprobanteId
          ? -1
          : 1
        : (a.vencimientoDePago ?? "9999-12-31") < (b.vencimientoDePago ?? "9999-12-31")
          ? -1
          : 1,
    ),
  );
}

export type AplicacionAlComprobante = Readonly<{
  pagoId: string;
  tipo: "PAGO" | "ANTICIPO";
  fechaDePago: string;
  /** Texto decimal en pesos: lo aplicado de ese pago contra el comprobante (lo que el pago imputó al pagarse no cuenta). */
  aplicado: string;
}>;

export type AplicacionesDelComprobante = Readonly<{
  proveedorId: string;
  /** Texto decimal en pesos: lo que falta pagar del comprobante en el libro (`"0.00"` si nada o si no tiene cargo en el libro). */
  pendiente: string;
  aplicaciones: readonly AplicacionAlComprobante[];
}>;

/**
 * Lo que se aplicó de saldos a favor (anticipos, excedentes y retenciones abiertas) contra UN comprobante, pago por pago, para mostrar «Aplicada» y ofrecer «Deshacer aplicación». Solo los pagos VIGENTES del proveedor del comprobante;
 * un comprobante de otra empresa, que no existe o fuera de alcance es `IDENTIFICADOR_INVALIDO` / `SUCURSAL_FUERA_DE_ALCANCE` sin leer nada más (no se distingue «no existe» de «no es tuyo»). Guard `comprobantes_de_proveedor.pagar`
 * (lo pone `leer`) y alcance sobre TODAS las sucursales (DEC-COM-048: lo aplicado sale de pagos y anticipos). Sin cargo en el libro, vacío.
 */
export function aplicacionesAlComprobanteDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ comprobanteId: string }>,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
): Promise<RLectura<AplicacionesDelComprobante>> {
  const { empresaId } = contexto;
  if (!esUuid(entrada.comprobanteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
  return conAlcanceTotal(tx, contexto, async () => {
    const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, entrada.comprobanteId);
    if (comprobante === null) return err("IDENTIFICADOR_INVALIDO");
    const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
    if (!alcance.ok) return err("SUCURSAL_FUERA_DE_ALCANCE");
    const pagos = await tx.retencionesDePago.pagosDeUnProveedor(
      empresaId,
      comprobante.proveedorId,
      LIMITE_DE_PAGOS,
    );
    const vigentes = pagos.filter((p) => !p.anulado);
    const pedidos = [];
    for (const { pago } of vigentes) {
      const retenciones = (await tx.pagosACuentaDeProveedor.retencionesDe(empresaId, pago.id)).map(
        (r) => r.numero,
      );
      pedidos.push({ pagoId: pago.id, retenciones });
    }
    const aplicado = await libro.aplicacionesAlComprobante(tx, contexto, {
      comprobanteId: comprobante.id,
      pagos: pedidos,
    });
    if (!aplicado.ok) throw new Error(`el libro no pudo leer lo aplicado: ${aplicado.error}`);
    const porPago = new Map(vigentes.map(({ pago }) => [pago.id, pago] as const));
    const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, {
      proveedorId: comprobante.proveedorId,
    });
    if (!abiertos.ok) throw new Error("no se pudieron leer los cargos abiertos del proveedor");
    return ok({
      proveedorId: comprobante.proveedorId,
      pendiente:
        abiertos.valor.find((c) => c.comprobanteId === comprobante.id)?.pendiente ?? "0.00",
      aplicaciones: aplicado.valor.flatMap((a) => {
        const pago = porPago.get(a.pagoId);
        return pago === undefined
          ? []
          : [
              {
                pagoId: a.pagoId,
                tipo: pago.tipo,
                fechaDePago: pago.fechaDePago,
                aplicado: a.aplicado,
              },
            ];
      }),
    });
  });
}
