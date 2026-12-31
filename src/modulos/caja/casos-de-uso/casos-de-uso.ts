import { armarDesactivarCaja, armarReactivarCaja } from "./cambiar-estado-de-caja";
import {
  armarDesactivarCuentaDeCobro,
  armarReactivarCuentaDeCobro,
} from "./cambiar-estado-de-cuenta-de-cobro";
import {
  armarDesactivarMedioDePago,
  armarReactivarMedioDePago,
} from "./cambiar-estado-de-medio-de-pago";
import type { DependenciasDeCaja } from "./contrato";
import { armarAbrirSesion } from "./abrir-sesion";
import { armarAnularDevolucion } from "./anular-devolucion";
import { armarAnularMovimientoDeCaja } from "./anular-movimiento";
import { armarAnotarConteo } from "./anotar-conteo";
import { armarDeclararConteo } from "./declarar-conteo";
import { armarCancelarCierre } from "./cancelar-cierre";
import { armarCerrarSesion } from "./cerrar-sesion";
import { armarCrearCaja } from "./crear-caja";
import { armarCrearCajaFuerte } from "./crear-caja-fuerte";
import { armarArrancarCajaFuerte, armarContarCajaFuerte } from "./contar-caja-fuerte";
import { armarAnularTraspasoDeCajaFuerte, armarTraspasarCajaFuerte } from "./traspasar-caja-fuerte";
import { armarCrearCuentaDeCobro } from "./crear-cuenta-de-cobro";
import { armarCrearMedioDePago } from "./crear-medio-de-pago";
import { armarCorregirMedioDeCobro } from "./corregir-medio-de-cobro";
import { armarDarConformeGeneral } from "./dar-conforme-general";
import { armarDeclararTotal } from "./declarar-total";
import { armarDevolverDinero, armarDevolverDineroSinNotaDeCredito } from "./devolver-dinero";
import type { DECLARACIONES } from "./declaraciones";
import { armarAsegurarCajaPorDefecto } from "./caja-por-defecto";
import { armarEditarCaja } from "./editar-caja";
import { armarEditarCuentaDeCobro } from "./editar-cuenta-de-cobro";
import { armarEditarMedioDePago } from "./editar-medio-de-pago";
import { armarIniciarCierre } from "./iniciar-cierre";
import { armarAnularIngresoDeDinero } from "./anular-ingreso-de-dinero";
import { armarDevolverIngresoDeDinero } from "./devolver-ingreso-de-dinero";
import { armarRegistrarAjuste } from "./registrar-ajuste";
import { armarRegistrarIngresoDeDinero } from "./registrar-ingreso-de-dinero";
import { armarRegistrarDiferenciaDeJornadaCerrada } from "./registrar-diferencia-de-jornada-cerrada";
import { armarRegistrarMovimientoManual } from "./registrar-movimiento-manual";
import { armarRegistrarSalidaDeDinero } from "./registrar-salida-de-dinero";
import { armarExportarCajaDelDia } from "./exportar-caja-del-dia";

/**
 * Los casos de uso de la caja, listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara
 * `DECLARACIONES` (qué acción exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 * La configuración (cajas, medios de pago y cuentas de cobro) y la operación de la caja (sesión, cierre, movimientos manuales, ajustes y
 * anulaciones) y la contribución al cierre del día (corregir el medio de un cobro, declarar un total y el «conforme general»).
 */
export function crearCasosDeUsoDeCaja(dependencias: DependenciasDeCaja) {
  return {
    crearCaja: armarCrearCaja(dependencias),
    asegurarCajaPorDefecto: armarAsegurarCajaPorDefecto(dependencias),
    editarCaja: armarEditarCaja(dependencias),
    desactivarCaja: armarDesactivarCaja(dependencias),
    reactivarCaja: armarReactivarCaja(dependencias),
    crearMedioDePago: armarCrearMedioDePago(dependencias),
    editarMedioDePago: armarEditarMedioDePago(dependencias),
    desactivarMedioDePago: armarDesactivarMedioDePago(dependencias),
    reactivarMedioDePago: armarReactivarMedioDePago(dependencias),
    crearCuentaDeCobro: armarCrearCuentaDeCobro(dependencias),
    editarCuentaDeCobro: armarEditarCuentaDeCobro(dependencias),
    desactivarCuentaDeCobro: armarDesactivarCuentaDeCobro(dependencias),
    reactivarCuentaDeCobro: armarReactivarCuentaDeCobro(dependencias),
    abrirSesion: armarAbrirSesion(dependencias),
    iniciarCierre: armarIniciarCierre(dependencias),
    anotarConteo: armarAnotarConteo(dependencias),
    declararConteo: armarDeclararConteo(dependencias),
    cancelarCierre: armarCancelarCierre(dependencias),
    cerrarSesion: armarCerrarSesion(dependencias),
    registrarMovimientoManual: armarRegistrarMovimientoManual(dependencias),
    registrarSalidaDeDinero: armarRegistrarSalidaDeDinero(dependencias),
    devolverDinero: armarDevolverDinero(dependencias),
    devolverDineroSinNotaDeCredito: armarDevolverDineroSinNotaDeCredito(dependencias),
    anularDevolucion: armarAnularDevolucion(dependencias),
    registrarIngresoDeDinero: armarRegistrarIngresoDeDinero(dependencias),
    anularIngresoDeDinero: armarAnularIngresoDeDinero(dependencias),
    devolverIngresoDeDinero: armarDevolverIngresoDeDinero(dependencias),
    registrarAjuste: armarRegistrarAjuste(dependencias),
    registrarDiferenciaDeJornadaCerrada: armarRegistrarDiferenciaDeJornadaCerrada(dependencias),
    anularMovimientoDeCaja: armarAnularMovimientoDeCaja(dependencias),
    corregirMedioDeCobro: armarCorregirMedioDeCobro(dependencias),
    declararTotal: armarDeclararTotal(dependencias),
    darConformeGeneral: armarDarConformeGeneral(dependencias),
    crearCajaFuerte: armarCrearCajaFuerte(dependencias),
    arrancarCajaFuerte: armarArrancarCajaFuerte(dependencias),
    traspasarCajaFuerte: armarTraspasarCajaFuerte(dependencias),
    anularTraspasoDeCajaFuerte: armarAnularTraspasoDeCajaFuerte(dependencias),
    contarCajaFuerte: armarContarCajaFuerte(dependencias),
    exportarCajaDelDia: armarExportarCajaDelDia(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeCaja = ReturnType<typeof crearCasosDeUsoDeCaja>;
