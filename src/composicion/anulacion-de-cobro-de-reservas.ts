import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAccion } from "../capacidades/permisos/exigir";
import {
  anularIngresoDeDineroEnTx,
  type ErrorAlAnularIngresoDeDinero,
  type TxDeCaja,
} from "../modulos/caja/publico";
import {
  anularLaSenaEnElLibroEnTx,
  repetirSiOtroGano,
  UNICAS_DE_LA_COBRANZA,
  type ErrorAlAnularLaSenaEnElLibro,
} from "../modulos/cuenta_corriente/publico";
import {
  armarAnularCobroDeEstadia,
  type AnulacionDeSenaParaReservas,
} from "../modulos/reservas/publico";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/**
 * Anular la seña de una estadía: Reservas declara lo que necesita y acá se enchufan Caja y cuenta corriente sobre la MISMA transacción. A diferencia de «anular cobranza a cuenta», los permisos de
 * Caja NO se dan por cumplidos: se leen los de la persona (DEC-RES-126).
 */
export type ErrorAlAnularLaSena = ErrorAlAnularLaSenaEnElLibro | ErrorAlAnularIngresoDeDinero;

export function crearAnulacionDeSenaParaReservas(
  reglas: ReglasDeEmpresa,
): AnulacionDeSenaParaReservas<TxDeApp, ErrorAlAnularLaSena> {
  return {
    async anularEnTx(tx, contexto, persona, entrada) {
      const puede = async (accion: "movimientos_caja.anular_de_otros" | "devoluciones.registrar") =>
        (await exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto))).ok;
      // El libro primero (sus claves salen del pedido), después la Caja.
      const libro = await anularLaSenaEnElLibroEnTx(tx, contexto, entrada);
      if (!libro.ok) return libro;
      const caja = await anularIngresoDeDineroEnTx(
        tx as unknown as TxDeCaja,
        contexto,
        persona,
        {
          claveDeIdempotencia: entrada.clave,
          movimientoDeDineroId: entrada.ingresoId,
          motivo: entrada.motivo,
        },
        {
          puedeAnularDeOtros: await puede("movimientos_caja.anular_de_otros"),
          puedeDevolver: await puede("devoluciones.registrar"),
          desdeElLibro: true,
        },
      );
      return caja.ok
        ? { ok: true, valor: { yaExistia: libro.valor.yaExistia && caja.valor.yaExistia } }
        : caja;
    },
    repetirSiOtroGano: (correr) =>
      repetirSiOtroGano(correr, [
        ...UNICAS_DE_LA_COBRANZA,
        "movimiento_caja_anula_uk",
        "anulacion_de_cobro_de_reserva_pkey",
        "anulacion_de_cobro_de_reserva_cobro_uk",
      ]),
  };
}

export function crearAnulacionDeCobroDeReservas(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return {
    anularCobroDeEstadia: armarAnularCobroDeEstadia<TxDeApp, ErrorAlAnularLaSena>({
      transacciones: d.transacciones,
      reglas: d.reglas,
      anulacion: crearAnulacionDeSenaParaReservas(d.reglas),
    }),
  };
}
