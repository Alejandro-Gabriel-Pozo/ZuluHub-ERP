import { armarControlarArticulo, armarDejarDeControlar } from "./articulos";
import { armarAbrirConteo, armarCancelarConteo, armarRegistrarConteo } from "./conteos";
import { armarAplicarConteo } from "./aplicar-conteo";
import { armarCambiarCalidadDeLote, armarControlarLote, armarDejarDeControlarLote } from "./lotes";
import { armarCorregirLote } from "./corregir-lote";
import { armarReasignarLote } from "./reasignar-lote";
import { armarGuardarComposicion, armarRetirarComposicion } from "./composiciones";
import { armarGuardarComposicionPropia, armarVolverALaCentral } from "./composiciones-propias";
import type { DependenciasDeStock } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarAnularMovimiento } from "./anulaciones";
import { armarAjustarPendiente, armarDescontarPendiente } from "./pendientes";
import {
  armarAjustar,
  armarRegistrarEntrada,
  armarRegistrarSalida,
  armarTransferir,
} from "./movimientos";
import {
  armarCrearDeposito,
  armarDesactivarDeposito,
  armarEditarDeposito,
  armarReactivarDeposito,
} from "./depositos";
import { armarExportarExistencias, armarExportarMovimientos } from "./exportaciones";

/**
 * Los casos de uso de stock, listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara
 * `DECLARACIONES` (qué acción exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeStock(dependencias: DependenciasDeStock) {
  return {
    // depósitos y artículos (E5-T4)
    crearDeposito: armarCrearDeposito(dependencias),
    editarDeposito: armarEditarDeposito(dependencias),
    desactivarDeposito: armarDesactivarDeposito(dependencias),
    reactivarDeposito: armarReactivarDeposito(dependencias),
    controlarArticulo: armarControlarArticulo(dependencias),
    dejarDeControlar: armarDejarDeControlar(dependencias),
    // movimientos (E5-T5)
    registrarEntrada: armarRegistrarEntrada(dependencias),
    registrarSalida: armarRegistrarSalida(dependencias),
    transferir: armarTransferir(dependencias),
    ajustar: armarAjustar(dependencias),
    anularMovimiento: armarAnularMovimiento(dependencias),
    // «Ventas sin descontar» (DEC-STK-030)
    descontarPendiente: armarDescontarPendiente(dependencias),
    ajustarPendiente: armarAjustarPendiente(dependencias),
    // conteo físico (E5-T6)
    abrirConteo: armarAbrirConteo(dependencias),
    registrarConteo: armarRegistrarConteo(dependencias),
    aplicarConteo: armarAplicarConteo(dependencias),
    cancelarConteo: armarCancelarConteo(dependencias),
    // composiciones (E5-T7)
    guardarComposicion: armarGuardarComposicion(dependencias),
    retirarComposicion: armarRetirarComposicion(dependencias),
    // receta propia por sucursal (CYN 74)
    guardarComposicionPropia: armarGuardarComposicionPropia(dependencias),
    volverALaCentral: armarVolverALaCentral(dependencias),
    // lotes y calidad (E6-T7)
    controlarLote: armarControlarLote(dependencias),
    dejarDeControlarLote: armarDejarDeControlarLote(dependencias),
    cambiarCalidadDeLote: armarCambiarCalidadDeLote(dependencias),
    corregirLote: armarCorregirLote(dependencias),
    reasignarLote: armarReasignarLote(dependencias),
    // exportaciones a Excel
    exportarExistenciasDeStock: armarExportarExistencias(dependencias),
    exportarMovimientosDeStock: armarExportarMovimientos(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeStock = ReturnType<typeof crearCasosDeUsoDeStock>;
