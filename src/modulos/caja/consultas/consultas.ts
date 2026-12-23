import type { DependenciasDeConsultasDeCaja } from "./contrato";
import type { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import { armarCobrosDevolublesDeUnOrigen } from "./cobros-devolubles-de-un-origen";
import { armarCobradoPorOrigenDeLaJornada } from "./cobrado-por-origen-de-la-jornada";
import { armarCobrosDeLaJornada } from "./cobros-de-la-jornada";
import { armarConciliacionDeLaJornada } from "./conciliacion-de-la-jornada";
import { armarIngresosDeLaSesion } from "./ingresos-de-la-sesion";
import { armarInformeDeCajaDelDia } from "./informe-de-caja-del-dia";
import { armarMovimientosManualesDeLaJornada } from "./movimientos-manuales-de-la-jornada";
import { armarSesionesDeLaJornada } from "./sesiones-de-la-jornada";
import { armarEstadoDeLaCaja } from "./estado-de-la-caja";
import { armarUltimaSesionDeLaCaja } from "./ultima-sesion-de-la-caja";
import { armarListarCajas } from "./listar-cajas";
import { armarHistorialDeCajaFuerte } from "./historial-de-caja-fuerte";
import { armarListarCajasFuertes } from "./listar-cajas-fuertes";
import { armarListarCuentasDeCobro } from "./listar-cuentas-de-cobro";
import { armarListarMediosDePago } from "./listar-medios-de-pago";
import { armarListarSesiones } from "./listar-sesiones";
import { armarFichaDeSesion } from "./ficha-de-sesion";
import { armarMovimientosDeSesion } from "./movimientos-de-sesion";
import { armarOpcionesDeApertura } from "./opciones-de-apertura";
import { armarPrepararCierre } from "./preparar-cierre";
import { armarResumenDeSesion } from "./resumen-de-sesion";

/**
 * Las consultas por pantalla de caja (ADR-005). El `satisfies` exige que cada una tenga su declaración (qué acción exige): una consulta
 * sin declarar, o con una acción que no existe en el catálogo, no compila. La configuración y la operación de la caja (apertura, sesiones,
 * movimientos y cierre) y el cierre del día de caja (e3b §4.5).
 */
export function crearConsultasDeCaja(dependencias: DependenciasDeConsultasDeCaja) {
  return {
    listarCajas: armarListarCajas(dependencias),
    listarCajasFuertes: armarListarCajasFuertes(dependencias),
    historialDeCajaFuerte: armarHistorialDeCajaFuerte(dependencias),
    listarMediosDePago: armarListarMediosDePago(dependencias),
    listarCuentasDeCobro: armarListarCuentasDeCobro(dependencias),
    opcionesDeApertura: armarOpcionesDeApertura(dependencias),
    resumenDeSesion: armarResumenDeSesion(dependencias),
    movimientosDeSesion: armarMovimientosDeSesion(dependencias),
    ingresosDeLaSesion: armarIngresosDeLaSesion(dependencias),
    prepararCierre: armarPrepararCierre(dependencias),
    listarSesiones: armarListarSesiones(dependencias),
    fichaDeSesion: armarFichaDeSesion(dependencias),
    estadoDeLaCaja: armarEstadoDeLaCaja(dependencias),
    ultimaSesionDeLaCaja: armarUltimaSesionDeLaCaja(dependencias),
    sesionesDeLaJornada: armarSesionesDeLaJornada(dependencias),
    cobrosDeLaJornada: armarCobrosDeLaJornada(dependencias),
    movimientosManualesDeLaJornada: armarMovimientosManualesDeLaJornada(dependencias),
    conciliacionDeLaJornada: armarConciliacionDeLaJornada(dependencias),
    cobradoPorOrigenDeLaJornada: armarCobradoPorOrigenDeLaJornada(dependencias),
    informeDeCajaDelDia: armarInformeDeCajaDelDia(dependencias),
    cobrosDevolublesDeUnOrigen: armarCobrosDevolublesDeUnOrigen(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS, unknown>;
}

export type ConsultasDeCaja = ReturnType<typeof crearConsultasDeCaja>;
