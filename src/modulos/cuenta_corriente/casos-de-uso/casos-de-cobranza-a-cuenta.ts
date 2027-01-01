import { armarAnularCobranzaACuenta } from "./anular-cobranza-a-cuenta";
import {
  armarCobroDeDeudaPorClave,
  armarPrevisualizarCobrarDeuda,
  armarDeudaParaCobrar,
  type DependenciasDeCobrarDeuda,
} from "./lecturas-de-cobrar-deuda";
import { armarBuscarClientesConDeuda } from "./buscar-deudores";
import { armarCobroReciente } from "./cobro-reciente";
import {
  armarCobrarACuenta,
  armarCobrarDeuda,
  type DependenciasDeCobranzaACuenta,
  type TxDeCobranzaACuenta,
} from "./cobranza-a-cuenta";
import type {
  DECLARACIONES_DE_COBRANZA_A_CUENTA,
  DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA,
  DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA,
  DECLARACIONES_DE_SENAS_APLICADAS,
} from "./declaraciones-de-cobranza-a-cuenta";
import { armarDeshacerSenaAplicada, type TxDeDeshacerSena } from "./deshacer-sena-aplicada";
import { armarPrevisualizarCobranzaACuenta } from "./previsualizar-cobranza-a-cuenta";
import {
  armarSenasAplicadasDelCliente,
  type DependenciasDeSenasAplicadas,
} from "./senas-aplicadas-del-cliente";
import { armarAplicarSaldoAFavor } from "./saldo-a-favor";
import { armarSaldoAFavorDelCliente } from "./saldo-a-favor-del-cliente";
import {
  armarHojaParaAplicarSaldo,
  type DependenciasDeLaHojaParaAplicar,
} from "./hoja-para-aplicar-saldo";

/**
 * Los casos de uso de la cobranza a cuenta y del saldo a favor (T1b), listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara
 * `DECLARACIONES_DE_COBRANZA_A_CUENTA`: uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeCobranzaACuenta<Tx extends TxDeDeshacerSena>(
  dependencias: DependenciasDeCobranzaACuenta<Tx>,
) {
  return {
    cobrarACuenta: armarCobrarACuenta(dependencias),
    cobrarDeuda: armarCobrarDeuda(dependencias),
    anularCobranzaACuenta: armarAnularCobranzaACuenta(dependencias),
    aplicarSaldoAFavor: armarAplicarSaldoAFavor(dependencias, "APLICAR"),
    deshacerAplicacionDeSaldoAFavor: armarAplicarSaldoAFavor(dependencias, "DESHACER"),
    deshacerSenaAplicada: armarDeshacerSenaAplicada(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_COBRANZA_A_CUENTA, unknown>;
}

/** Las lecturas de «Cobrar deuda» (DEC-CCL-030): necesitan además quién nombra el ticket o la factura de cada cargo. */
export function crearConsultasDeCobrarDeuda<Tx extends TxDeCobranzaACuenta>(
  dependencias: DependenciasDeCobrarDeuda<Tx>,
) {
  return {
    buscarClientesConDeuda: armarBuscarClientesConDeuda(dependencias),
    deudaParaCobrar: armarDeudaParaCobrar(dependencias),
    previsualizarCobrarDeuda: armarPrevisualizarCobrarDeuda(dependencias),
    cobroDeDeudaPorClave: armarCobroDeDeudaPorClave(dependencias),
    cobroReciente: armarCobroReciente(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA, unknown>;
}

/** Las consultas de la hoja de cobro (T1b-2a): la vista previa del reparto y el saldo a favor, con las mismas dependencias. */
export function crearConsultasDeCobranzaACuenta<Tx extends TxDeCobranzaACuenta>(
  dependencias: DependenciasDeLaHojaParaAplicar<Tx>,
) {
  return {
    previsualizarCobranzaACuenta: armarPrevisualizarCobranzaACuenta(dependencias),
    saldoAFavorDelCliente: armarSaldoAFavorDelCliente(dependencias),
    hojaParaAplicarSaldo: armarHojaParaAplicarSaldo(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA, unknown>;
}

/** Las señas aplicadas a facturas en cuenta de un cliente: la otra mitad de «deshacer una seña aplicada». Nombra cada factura con el mismo apoyo que «Compensar cuentas». */
export function crearConsultasDeSenasAplicadas<Tx extends TxDeDeshacerSena>(
  dependencias: DependenciasDeSenasAplicadas<Tx>,
) {
  return {
    senasAplicadasDelCliente: armarSenasAplicadasDelCliente(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_SENAS_APLICADAS, unknown>;
}
