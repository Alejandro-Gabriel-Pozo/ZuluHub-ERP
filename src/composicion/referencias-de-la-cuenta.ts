import type {
  ReferenciaADocumento,
  ReferenciasDeUnMovimiento,
} from "../capacidades/experiencia/vista-de-referencias";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../contexto/contexto";
import type { MovimientoAReferir } from "../modulos/cuenta_corriente/publico";
import { compararPorAntiguedad } from "../modulos/saldos_de_partes/publico";
import {
  importeAJson,
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { TxDeApp } from "./conexiones";
import {
  claveDelOrigen,
  documentosReferidos,
  type PiezasDeDocumentos,
} from "./documentos-referidos";

/**
 * Lo que cada movimiento de la ficha de la cuenta suma a su fila (pantalla 2 de cobros y facturas): de qué factura es, qué cubrió un cobro o un saldo a favor (con lo deshecho) y cuánto le quedó
 * a favor. Corre en la MISMA foto que el estado de cuenta, así los importes cierran al centavo con las filas. Solo lectura.
 */
type PiezasDeReferencias = PiezasDeDocumentos &
  Pick<TxDeApp, "asientos" | "historialDeCargos" | "cargosDeSaldantes">;

function comoPiezas(tx: object): PiezasDeReferencias {
  for (const pieza of [
    "asientos",
    "historialDeCargos",
    "cargosDeSaldantes",
    "comprobantes",
    "numerosDeComprobantesCargados",
  ] as const) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de la ficha no trae la pieza «${pieza}»`);
    }
  }
  return tx as PiezasDeReferencias;
}

/** Los movimientos que son un pago del cliente: los únicos que «cubren» algo y pueden quedar a favor. */
const PAGOS: ReadonlySet<string> = new Set(["COBRANZA", "SALDO_A_FAVOR"]);

export function crearReferenciasDeLaCuenta(reglas: ReglasDeEmpresa) {
  return async function referencias(
    transaccion: object,
    contexto: ContextoOperativo,
    movimientos: readonly MovimientoAReferir[],
  ): Promise<ReadonlyMap<string, ReferenciasDeUnMovimiento>> {
    const tx = comoPiezas(transaccion);
    const { empresaId } = contexto;
    const anulados = new Set(movimientos.flatMap((m) => (m.anulaA === null ? [] : [m.anulaA])));
    const pagos = movimientos.filter((m) => m.naturaleza === "ORIGINAL" && PAGOS.has(m.tipo));
    const cargosPorPago = await tx.cargosDeSaldantes.cargosDe(
      empresaId,
      pagos.map((m) => m.asientoId),
    );

    // Cada cargo se lee una vez: su historial (el que sabe netear lo deshecho) y de qué documento es.
    const cargos = new Map<
      string,
      Readonly<{
        origen: Readonly<{ origenTipo: string; origenId: string }>;
        clase: string;
        antiguedad: Parameters<typeof compararPorAntiguedad>[0];
        historial: Awaited<ReturnType<PiezasDeReferencias["historialDeCargos"]["delCargo"]>>;
      }>
    >();
    for (const cargoId of new Set([...cargosPorPago.values()].flat())) {
      const asiento = await tx.asientos.obtener(empresaId, cargoId);
      if (asiento === null) continue;
      cargos.set(cargoId, {
        origen: { origenTipo: asiento.origenTipo, origenId: asiento.origenId },
        clase: asiento.clase,
        antiguedad: asiento,
        historial: await tx.historialDeCargos.delCargo(empresaId, cargoId),
      });
    }

    const documentos = await documentosReferidos(tx, reglas, contexto, [
      ...movimientos.filter((m) => m.tipo === "FACTURA_A_CUENTA"),
      ...[...cargos.values()].map((c) => c.origen),
    ]);
    const documentoDe = (o: Readonly<{ origenTipo: string; origenId: string }>) =>
      documentos.get(claveDelOrigen(o)) ?? null;

    const porMovimiento = new Map<string, ReferenciasDeUnMovimiento>();
    for (const m of movimientos) {
      const cubre: {
        documento: ReferenciaADocumento;
        importe: ReturnType<typeof importeAJson>;
        vigente: boolean;
      }[] = [];
      let quedaAFavor: ReturnType<typeof importeAJson> | null = null;
      const esPago = pagos.includes(m);
      if (esPago) {
        let aplicado = importeCero(ARS);
        // Del más antiguo al más nuevo, como se reparte un pago: la lista sale siempre igual.
        const pagados = (cargosPorPago.get(m.asientoId) ?? [])
          .flatMap((cargoId) => {
            const cargo = cargos.get(cargoId);
            return cargo === undefined ? [] : [[cargoId, cargo] as const];
          })
          .sort(([, a], [, b]) => compararPorAntiguedad(a.antiguedad, b.antiguedad));
        for (const [cargoId, cargo] of pagados) {
          const parte = cargo.historial.find((h) => h.asientoId === m.asientoId);
          if (parte === undefined) continue;
          if (parte.vigente) aplicado = sumar(aplicado, parte.importe);
          // Lo que no tiene documento (saldo inicial, ajuste) se lista igual: la suma tiene que cerrar con el importe de la fila.
          const documento = documentoDe(cargo.origen) ?? {
            destino: "SIN_DOCUMENTO" as const,
            id: cargoId,
            tipo: cargo.clase,
            numero: null,
            enlace: false,
          };
          cubre.push({ documento, importe: importeAJson(parte.importe), vigente: parte.vigente });
        }
        // El importe de un pago viene restando: lo pagado es su opuesto.
        const pagado = restar(importeCero(ARS), importeDesdeTexto(ARS, m.importe.monto));
        const resto = restar(pagado, aplicado);
        if (!anulados.has(m.asientoId) && resto.unidades > 0n) quedaAFavor = importeAJson(resto);
      }
      porMovimiento.set(m.asientoId, {
        documento: m.tipo === "FACTURA_A_CUENTA" ? documentoDe(m) : null,
        cubre,
        quedaAFavor,
      });
    }
    return porMovimiento;
  };
}
