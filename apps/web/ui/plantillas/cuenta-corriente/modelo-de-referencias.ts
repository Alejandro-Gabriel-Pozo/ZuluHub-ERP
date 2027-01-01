import type {
  ReferenciaADocumento,
  ReferenciasDeUnMovimiento,
} from "../../../../../src/capacidades/experiencia/vista-de-referencias";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { nombreDe, type TipoVisible } from "../facturacion/modelo-del-detalle";
import { nombreConNumeroImpreso } from "../ventas-cargadas/modelo-de-comprobantes-cargados";

/** La clase del cargo del saldo inicial en el libro (`ver referencias-de-la-cuenta.ts`). */
const CLASE_DEL_SALDO_INICIAL = "SALDO_INICIAL";

/** Una referencia lista para dibujar: su nombre y, si la persona puede ir, adónde. */
export type Vinculo = Readonly<{ id: string; texto: string; href: string | null }>;

export function armarElVinculo(r: ReferenciaADocumento): Vinculo {
  if (r.destino === "SIN_DOCUMENTO") {
    return {
      id: r.id,
      texto: texto(
        {},
        r.tipo === CLASE_DEL_SALDO_INICIAL
          ? "cuenta_corriente.saldo_inicial.titulo"
          : "cuenta_corriente.movimiento.movimiento",
      ),
      href: null,
    };
  }
  if (r.destino === "TICKET") {
    return {
      id: r.id,
      texto: texto({}, "ventas.ticket.numero", { numero: r.numero ?? "" }),
      href: r.enlace ? `/ventas/tickets-del-dia/${r.id}` : null,
    };
  }
  const tipo = r.tipo ?? "";
  if (r.destino === "FACTURA") {
    return {
      id: r.id,
      texto: nombreDe({}, tipo as TipoVisible, r.numero),
      href: r.enlace ? `/facturacion/comprobantes/${r.id}` : null,
    };
  }
  return {
    id: r.id,
    texto: nombreConNumeroImpreso(tipo, r.numero ?? ""),
    href: r.enlace ? `/ventas-cargadas/${r.id}` : null,
  };
}

export type ReferenciasArmadas = Readonly<{
  documento: Vinculo | null;
  /** El rótulo de la lista («Cubre»), o `null` si no cubrió nada. */
  rotuloDeCubre: string | null;
  cubre: readonly Readonly<{ vinculo: Vinculo; importe: string; anulado: string | null }>[];
  quedoAFavor: string | null;
}>;

export function armarLasReferencias(r: ReferenciasDeUnMovimiento | null): ReferenciasArmadas {
  return {
    documento: r?.documento ? armarElVinculo(r.documento) : null,
    rotuloDeCubre:
      r !== null && r.cubre.length > 0 ? texto({}, "cuenta_corriente.movimiento.cubre") : null,
    cubre: (r?.cubre ?? []).map((c) => ({
      vinculo: armarElVinculo(c.documento),
      importe: formatearImporte(c.importe.monto),
      anulado: c.vigente ? null : texto({}, "caja.estado.anulado"),
    })),
    quedoAFavor: r?.quedaAFavor
      ? texto({}, "cuenta_corriente.movimiento.quedo_a_favor", {
          importe: formatearImporte(r.quedaAFavor.monto),
        })
      : null,
  };
}
