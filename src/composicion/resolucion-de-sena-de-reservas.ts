import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import {
  repetirSiOtroGano,
  retenerLaSenaEnElLibroEnTx,
  UNICAS_DE_LA_COBRANZA,
  type ErrorAlRetenerLaSenaEnElLibro,
} from "../modulos/cuenta_corriente/publico";
import {
  armarAnularResolucionDeSena,
  armarResolverSenaDeEstadia,
  type RetencionDeSenaParaReservas,
} from "../modulos/reservas/publico";
import { anularAsientoEnTx } from "../modulos/saldos_de_partes/publico";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/** Retener la seña de una estadía: Reservas declara lo que necesita y acá se enchufa la cuenta del cliente sobre la MISMA transacción. No mueve Caja. */
export type ErrorAlRetenerLaSena = ErrorAlRetenerLaSenaEnElLibro;

export const retencionDeSenaParaReservas: RetencionDeSenaParaReservas<
  TxDeApp,
  ErrorAlRetenerLaSena
> = {
  retenerEnTx: (tx, contexto, entrada) => retenerLaSenaEnElLibroEnTx(tx, contexto, entrada),
  async anularEnTx(tx, contexto, entrada) {
    const anulado = await anularAsientoEnTx(tx, contexto, {
      asientoId: entrada.asientoId,
      detalle: "ANULACION-DE-PENALIDAD-DE-RESERVA",
      clave: entrada.clave,
    });
    return anulado.ok ? { ok: true, valor: { asientoId: anulado.valor.asientoId } } : anulado;
  },
  repetirSiOtroGano: (correr) =>
    repetirSiOtroGano(correr, [
      // Las claves del libro: el doble clic choca primero ahí.
      ...UNICAS_DE_LA_COBRANZA,
      "imputacion_de_saldo_clave_uk",
      "resolucion_de_sena_pkey",
      "anulacion_de_resolucion_de_sena_pkey",
      "anulacion_de_resolucion_de_sena_una_uk",
    ]),
};

export function crearResolucionDeSenaDeReservas(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  const dependencias = { ...d, retencion: retencionDeSenaParaReservas };
  return {
    resolverSenaDeEstadia: armarResolverSenaDeEstadia<TxDeApp, ErrorAlRetenerLaSena>(dependencias),
    anularResolucionDeSena: armarAnularResolucionDeSena<TxDeApp, ErrorAlRetenerLaSena>(
      dependencias,
    ),
  };
}
