import type { CoberturaParaLaPantalla } from "../../../../../src/capacidades/experiencia/vista-de-cobertura";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import { medios } from "../cuenta-corriente/modelo-de-cuenta-corriente";
import { rutaDeLaFichaDeCuenta } from "../cuenta-corriente/rutas-de-cuenta-corriente";
import { nombreDe, type TipoVisible } from "./modelo-del-detalle";

type RenglonDeCobertura = Readonly<{
  id: string;
  concepto: string;
  fecha: string;
  importe: string;
  href: string;
  /** «Anulado» si se deshizo: queda a la vista y no suma. */
  anulado: string | null;
}>;

export type CoberturaArmada = Readonly<{
  titulo: string;
  /** Lo que quedó a cuenta, con su nombre; `null` sin permiso de ver la cuenta. */
  cargado: Readonly<{ rotulo: string; importe: string }> | null;
  renglones: readonly RenglonDeCobertura[];
  /** El texto de «todavía no se cobró nada», o `null`. */
  vacio: string | null;
  /** «Falta cobrar» con su importe, o «Saldada» sin importe. */
  estado: Readonly<{ rotulo: string; importe: string | null }>;
}>;

type Movimiento = NonNullable<CoberturaParaLaPantalla["detalle"]>["movimientos"][number];

function concepto(d: DiccionarioResuelto, m: Movimiento): string {
  if (m.tipo === "COBRANZA") {
    return texto(d, "cuenta_corriente.movimiento.cobranza", { medio: medios(null, m.medios) });
  }
  if (m.tipo === "SALDO_A_FAVOR") return texto(d, "compras.cuenta.saldo_a_favor");
  if (m.tipo === "COMPENSACION") return texto(d, "cuenta_corriente.movimiento.compensacion");
  if (m.tipo === "NOTA_DE_CREDITO" && m.nota !== null) {
    return nombreDe(d, m.nota.tipo as TipoVisible, m.nota.numero);
  }
  return texto(d, "cuenta_corriente.movimiento.movimiento");
}

export function armarLaCobertura(
  c: CoberturaParaLaPantalla,
  /** La factura que se está viendo: viaja en el enlace a la cuenta para que «Volver» regrese a ella. */
  facturaId: string,
  d: DiccionarioResuelto = {},
): CoberturaArmada {
  const { detalle } = c;
  const saldada = /^0(\.0+)?$/.test(c.falta.monto);
  return {
    titulo: texto(d, "cuenta_corriente.factura.titulo"),
    cargado:
      detalle === null
        ? null
        : {
            rotulo: texto(d, "ventas.anulaciones.a_cuenta_corriente"),
            importe: formatearImporte(detalle.cargado.monto),
          },
    renglones:
      detalle === null
        ? []
        : detalle.movimientos.map((m) => ({
            id: m.asientoId,
            concepto: concepto(d, m),
            fecha: formatearFecha(m.fecha),
            importe: formatearImporte(m.importe.monto),
            href:
              m.nota !== null
                ? `/facturacion/comprobantes/${m.nota.id}`
                : `${rutaDeLaFichaDeCuenta(detalle.clienteId)}?factura=${facturaId}#mov-${m.asientoId}`,
            anulado: m.vigente ? null : texto(d, "caja.estado.anulado"),
          })),
    vacio:
      detalle !== null && detalle.movimientos.length === 0
        ? texto(d, "cuenta_corriente.factura.sin_movimientos")
        : null,
    estado: saldada
      ? { rotulo: texto(d, "cuenta_corriente.factura.saldada"), importe: null }
      : {
          rotulo: texto(d, "ventas.cobro.falta_cobrar"),
          importe: formatearImporte(c.falta.monto),
        },
  };
}
