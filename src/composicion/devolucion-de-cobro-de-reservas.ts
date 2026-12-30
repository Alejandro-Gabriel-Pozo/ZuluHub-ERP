import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import {
  devolverIngresoDeDineroEnTx,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
  traducirErroresDeDevolucion,
  UNICAS_DE_LA_DEVOLUCION,
  type ErrorAlDevolverIngresoDeDinero,
} from "../modulos/caja/publico";
import {
  devolverLaSenaEnElLibroEnTx,
  repetirSiOtroGano,
  type ErrorAlDevolverLaSenaEnElLibro,
} from "../modulos/cuenta_corriente/publico";
import {
  armarDevolverCobroDeEstadia,
  type DevolucionDeSenaParaReservas,
} from "../modulos/reservas/publico";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/**
 * Devolver la seña de una estadía: Reservas declara lo que necesita y acá se enchufan Caja y cuenta corriente sobre la MISMA transacción. La plata sale primero (su salida de caja es el origen del
 * cargo en la cuenta del cliente) y el cargo nace imputado a la seña; si algo falla, no queda nada.
 */
export type ErrorAlDevolverLaSena =
  ErrorAlDevolverLaSenaEnElLibro | ErrorAlDevolverIngresoDeDinero | "DEVOLUCION_SUPERA_LO_COBRADO";

export const devolucionDeSenaParaReservas: DevolucionDeSenaParaReservas<
  TxDeApp,
  ErrorAlDevolverLaSena
> = {
  reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA,
  async devolverEnTx(tx, contexto, persona, entrada) {
    const caja = await devolverIngresoDeDineroEnTx(
      tx,
      contexto,
      persona,
      {
        claveDeIdempotencia: entrada.clave,
        cajaId: entrada.cajaId,
        ingresoId: entrada.ingresoId,
        medioDePagoId: entrada.medioDePagoId,
        cuentaDeCobroId: entrada.cuentaDeCobroId,
        importe: entrada.importe,
        motivo: entrada.motivo,
        confirmaciones: entrada.confirmaciones,
      },
      { desdeElLibro: true },
    );
    if (!caja.ok) return caja;
    const { movimientoDeDineroId, quedaPorDevolver, yaExistia } = caja.valor;
    if (yaExistia) {
      return {
        ok: true,
        valor: { movimientoDeDineroId, asientoId: "", quedaPorDevolver, yaExistia },
      };
    }
    const salida = await tx.movimientosDeDinero.obtener(contexto.empresaId, movimientoDeDineroId);
    if (salida === null) throw new Error("invariante rota: una devolución sin su salida de dinero");
    const libro = await devolverLaSenaEnElLibroEnTx(tx, contexto, {
      ingresoId: entrada.ingresoId,
      movimientoDeDineroId,
      importe: salida.importe,
    });
    return libro.ok
      ? {
          ok: true,
          valor: {
            movimientoDeDineroId,
            asientoId: libro.valor.asientoId,
            quedaPorDevolver,
            yaExistia,
          },
        }
      : libro;
  },
  repetirSiOtroGano: async (correr) =>
    traducirErroresDeDevolucion(
      await repetirSiOtroGano(correr, [
        ...UNICAS_DE_LA_DEVOLUCION,
        "devolucion_de_cobro_de_reserva_pkey",
      ]),
    ),
};

export function crearDevolucionDeCobroDeReservas(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return {
    devolverCobroDeEstadia: armarDevolverCobroDeEstadia<TxDeApp, ErrorAlDevolverLaSena>({
      transacciones: d.transacciones,
      reglas: d.reglas,
      devolucion: devolucionDeSenaParaReservas,
    }),
  };
}
