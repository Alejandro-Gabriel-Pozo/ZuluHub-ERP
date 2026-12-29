import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import {
  cobrarAlClienteEnTx,
  repetirSiOtroGano,
  UNICAS_DE_LA_COBRANZA,
  type ErrorAlCobrarAlClienteEnTx,
  type TxDeCobranzaACuenta,
} from "../modulos/cuenta_corriente/publico";
import { armarRegistrarCobroDeEstadia, type SenaParaReservas } from "../modulos/reservas/publico";
import type { Transacciones } from "../puertos/transacciones";
import { crearCajaParaCuentaCorriente } from "./caja-para-cuenta-corriente";
import type { TxDeApp } from "./conexiones";

/**
 * El cobro de la seña de una estadía: Reservas declara lo que necesita y acá se enchufa la pieza de cuenta corriente (la misma de «Cobrar a cuenta»), sobre la MISMA transacción que Reservas: el
 * ingreso de Caja, la seña y el vínculo con la estadía van juntos o no va nada.
 */

/** La transacción de la cobranza a cuenta más la lectura del ingreso, para saber de qué sucursal es la caja. */
type TxDeCobroDeSena = TxDeCobranzaACuenta & Pick<TxDeApp, "movimientosDeDinero">;

/** La seña se le puede tomar también a un alta rápida (SUPUESTO DEC-RES-128); eso lo fija este código, nunca el pedido. */
export function crearSenaParaReservas<Tx extends TxDeCobroDeSena>(
  reglas: ReglasDeEmpresa,
): SenaParaReservas<Tx, ErrorAlCobrarAlClienteEnTx> {
  const caja = crearCajaParaCuentaCorriente<Tx>();
  return {
    async registrarEnTx(tx, contexto, persona, entrada) {
      const r = await cobrarAlClienteEnTx(
        { reglas, caja },
        tx,
        contexto,
        persona,
        "SENA",
        {
          claveDeIdempotencia: entrada.clave,
          clienteId: entrada.clienteId,
          cajaId: entrada.cajaId,
          cobros: entrada.cobros,
        },
        "TODA_O_NADA",
        "TAMBIEN_ALTA_RAPIDA",
      );
      if (!r.ok) return r;
      const asientoId = r.valor.asientoDeSenaId;
      const ingreso = await tx.movimientosDeDinero.obtener(contexto.empresaId, r.valor.ingresoId);
      if (asientoId === undefined || ingreso === null) {
        throw new Error("invariante rota: una seña sin su asiento o sin su ingreso");
      }
      return {
        ok: true,
        valor: {
          ingresoId: r.valor.ingresoId,
          asientoId,
          sucursalId: ingreso.sucursalId,
          total: ingreso.importe,
          yaExistia: r.valor.yaExistia,
        },
      };
    },
    repetirSiOtroGano: (correr) =>
      repetirSiOtroGano(correr, [...UNICAS_DE_LA_COBRANZA, "cobro_de_reserva_pkey"]),
  };
}

export function crearCobroDeReservas(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return {
    registrarCobroDeEstadia: armarRegistrarCobroDeEstadia<TxDeApp, ErrorAlCobrarAlClienteEnTx>({
      transacciones: d.transacciones,
      reglas: d.reglas,
      sena: crearSenaParaReservas<TxDeApp>(d.reglas),
    }),
  };
}
