import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { MedioParaCorregir } from "../capacidades/experiencia/vista-del-cierre";
import { ok } from "../primitivas/resultado/resultado";
import type { ContextoOperativo } from "../contexto/contexto";
import type { IngresoVisto } from "../modulos/caja/publico";
import type { ImporteJson } from "../primitivas/dinero/importe";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAjusteDeCaja,
  entradaDeAnulacionDeMovimiento,
  entradaDeApertura,
  entradaDeAnulacionDeIngreso,
  entradaDeDevolucionDeIngreso,
  entradaDeCierreDeCaja,
  entradaDeDeclaracionDeConteo,
  entradaDeIngresoDeDinero,
  entradaDeMovimientoDeCaja,
  entradaDeSalidaDeDinero,
  entradaDeSesionDeCaja,
  entradaDeCancelacionDeCierre,
} from "./entradas-de-sesion-de-caja";
import { accionDeCaja } from "./errores-de-caja";
import { mediosParaElegir } from "./lectura-del-cierre";
import type { Web } from "./web";

/**
 * Pantalla «Caja» del mostrador (maqueta `caja.html`, textos del 15/11/2026): las acciones de abrir, contar y cerrar, mover efectivo,
 * ajustar y anular un movimiento (las lecturas están en `lecturas-de-sesion-de-caja-web.ts`). Mismas reglas que `cajas-web.ts` más estas:
 *  - **La sucursal la fija el servidor** (la elegida en el dispositivo, validada contra el alcance de la persona): llega como argumento, nunca del pedido del navegador, y los casos
 *    de uso y consultas la vuelven a validar. Ninguna elegida es el genérico: nunca «todas». Una sesión o un movimiento se identifican por su id y el servidor deriva su sucursal.
 *  - **Todo lo decide el servidor dentro de su transacción**: el permiso (el ajuste es solo de gerente y administrador: `movimientos_caja.ajustar`; el operador anula solo lo que cargó
 *    él), el estado de la sesión, la jornada y el arqueo. La pantalla no replica ninguna regla; los avisos son el genérico «Esta acción no está permitida» (P5).
 *  - **Repetir no duplica**: abrir, registrar un movimiento, un ajuste y anular llevan la clave que generó la pantalla (la misma clave devuelve lo hecho con `yaExistia`; la misma clave con
 *    otro contenido es rechazada); iniciar y cancelar el cierre y cerrar la caja se resuelven por el estado de la sesión (`yaEstabaEnCierre`, `yaEstabaAbierta`, `yaEstabaCerrada`). Dos aperturas
 *    a la vez de la misma caja: una abre y la otra recibe el genérico. Un movimiento o ajuste nunca se borra: se anula con un registro nuevo.
 *  - **Dinero** como texto decimal con moneda (ARS) y sin redondeo; las fechas, de negocio (Argentina) tal como las sella el servidor al abrir.
 * «‹» desde Contar cancela el cierre y deja en la auditoría lo ya contado (DEC-CAJ-176).
 */

export type DependenciasDeSesionDeCajaWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCaja"]>,
    | "abrirSesion"
    | "iniciarCierre"
    | "cancelarCierre"
    | "anotarConteo"
    | "declararConteo"
    | "cerrarSesion"
    | "registrarMovimientoManual"
    | "registrarSalidaDeDinero"
    | "registrarIngresoDeDinero"
    | "anularIngresoDeDinero"
    | "devolverIngresoDeDinero"
    | "registrarAjuste"
    | "anularMovimientoDeCaja"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCaja"]>,
    | "estadoDeLaCaja"
    | "ultimaSesionDeLaCaja"
    | "resumenDeSesion"
    | "movimientosDeSesion"
    | "ingresosDeLaSesion"
    | "fichaDeSesion"
    | "prepararCierre"
    | "listarMediosDePago"
    | "listarCuentasDeCobro"
  >;
  /** Los nombres de los rubros de gasto (Compras) para la lista de movimientos. Sin permiso o con un error, la lista sale sin rubros. */
  consultasDeRubros: () => Pick<ReturnType<Web["consultasDeCompras"]>, "listarNombresDeRubros">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Una línea del arqueo que acaba de cerrarse: por id de medio y de cuenta (los nombres y el tipo ya los tiene la pantalla de «Contar»). */
export type LineaCerradaParaLaPantalla = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  esperado: ImporteJson;
  /** Efectivo: billetes + monedas; demás medios: el total declarado; `null` si la línea quedó conforme. */
  contado: ImporteJson | null;
  conforme: boolean;
  /** contado − esperado; `null` si es conforme. */
  diferencia: ImporteJson | null;
}>;

export function abrirLaCaja(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ sesionId: string; fechaDeNegocio: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeApertura,
    (entrada) => d.casosDeUso().abrirSesion(contexto, { ...entrada, sucursalId }),
    (salida) => ({
      sesionId: salida.sesionId,
      fechaDeNegocio: salida.fechaDeNegocio,
      yaExistia: salida.yaExistia,
    }),
  );
}

export function iniciarElCierreDeCaja(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstabaEnCierre: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeSesionDeCaja,
    (entrada) => d.casosDeUso().iniciarCierre(contexto, { sesionId: entrada.sesionId }),
    (salida) => ({ yaEstabaEnCierre: salida.yaEstabaEnCierre }),
  );
}

export function cancelarElCierreDeCaja(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstabaAbierta: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeCancelacionDeCierre,
    (entrada) =>
      d.casosDeUso().cancelarCierre(contexto, {
        sesionId: entrada.sesionId,
        contado: entrada.contado,
      }),
    (salida) => ({ yaEstabaAbierta: salida.yaEstabaAbierta }),
  );
}

/** Lo que se lleva contado, mientras se cuenta: sin nada escrito no hay qué anotar (DEC-CAJ-176). */
export function anotarElConteoDeCaja(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeCancelacionDeCierre,
    ({ sesionId, contado }) =>
      contado === undefined
        ? Promise.resolve(ok(null))
        : d.casosDeUso().anotarConteo(contexto, { sesionId, contado }),
    () => null,
  );
}

const lineaCerradaDe = (l: LineaCerradaParaLaPantalla): LineaCerradaParaLaPantalla => ({
  medioDePagoId: l.medioDePagoId,
  cuentaDeCobroId: l.cuentaDeCobroId,
  esperado: l.esperado,
  contado: l.contado,
  conforme: l.conforme,
  diferencia: l.diferencia,
});

/** «Confirmar conteo» (conteo ciego): anota lo contado y devuelve recién entonces lo esperado y la diferencia. */
export function confirmarElConteoDeCaja(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<
  Respuesta<Readonly<{ arqueo: readonly LineaCerradaParaLaPantalla[]; declaraciones: number }>>
> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeDeclaracionDeConteo,
    (entrada) => d.casosDeUso().declararConteo(contexto, entrada),
    (salida) => ({
      arqueo: salida.arqueo.map(lineaCerradaDe),
      declaraciones: salida.declaraciones,
    }),
  );
}

/** Cierra la caja con el arqueo: el efectivo por billetes y monedas, los demás medios con su total o «conforme». Repetir el mismo cierre devuelve lo hecho (`yaEstabaCerrada`). */
export function cerrarLaCaja(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<
  Respuesta<Readonly<{ arqueo: readonly LineaCerradaParaLaPantalla[]; yaEstabaCerrada: boolean }>>
> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeCierreDeCaja,
    (entrada) => d.casosDeUso().cerrarSesion(contexto, entrada),
    (salida) => ({
      arqueo: salida.arqueo.map(lineaCerradaDe),
      yaEstabaCerrada: salida.yaEstabaCerrada,
    }),
  );
}

export function registrarElMovimiento(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ movimientoId: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeMovimientoDeCaja,
    (entrada) => d.casosDeUso().registrarMovimientoManual(contexto, entrada),
    (salida) => ({ movimientoId: salida.movimientoId, yaExistia: salida.yaExistia }),
  );
}

/**
 * La salida de dinero sin compra (maqueta `salida-de-dinero.html`): categoría, importe, motivo, quién recibió (un nombre o nadie) y referencia. El permiso (`salidas_de_dinero.registrar`, y el del
 * medio si no es efectivo), la caja abierta, la categoría válida y el tope los decide el caso de uso dentro de su transacción. Repetir con la misma clave devuelve lo hecho (`yaExistia`).
 */
export function registrarLaSalidaDeDinero(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<
  Respuesta<Readonly<{ movimientoId: string; yaExistia: boolean; sinIdentificar: boolean }>>
> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeSalidaDeDinero,
    (entrada) => d.casosDeUso().registrarSalidaDeDinero(contexto, entrada),
    (salida) => ({
      movimientoId: salida.movimientoId,
      yaExistia: salida.yaExistia,
      // Lo dice el servidor (la categoría lo exige y no se dijo quién recibió): la pantalla no lo recalcula.
      sinIdentificar: salida.sinIdentificar,
    }),
  );
}

/**
 * El ingreso de dinero sin ticket ni factura (una seña, una deuda, un adelanto). El permiso (`ingresos_de_dinero.registrar`), la caja abierta, el medio y la cuenta los decide el caso de uso dentro de su
 * transacción. Sin quién pagó y sin confirmar, no escribe nada y sale `CAJA_INGRESO_SIN_IDENTIFICAR`. Repetir con la misma clave devuelve lo hecho (`yaExistia`).
 */
export function registrarElIngresoDeDinero(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<
  Respuesta<Readonly<{ movimientoDeDineroId: string; yaExistia: boolean; sinIdentificar: boolean }>>
> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeIngresoDeDinero,
    (entrada) => d.casosDeUso().registrarIngresoDeDinero(contexto, entrada),
    (salida) => ({
      movimientoDeDineroId: salida.movimientoDeDineroId,
      yaExistia: salida.yaExistia,
      sinIdentificar: salida.sinIdentificar,
    }),
  );
}

/** Anula un ingreso (todos sus cobros o ninguno) con un registro espejo y su motivo. Quién puede y hasta cuándo lo decide el caso de uso. */
export function anularElIngresoDeDinero(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeAnulacionDeIngreso,
    (entrada) => d.casosDeUso().anularIngresoDeDinero(contexto, entrada),
    (salida) => ({ yaExistia: salida.yaExistia }),
  );
}

/**
 * Devuelve toda o parte de un ingreso, por cualquier medio activo, desde la caja abierta en cuyo bloque se pidió. El permiso (`devoluciones.registrar`), la sucursal de la caja, el tope y el efectivo
 * que no alcanza los decide el caso de uso dentro de su transacción. Repetir con la misma clave devuelve lo hecho (`yaExistia`).
 */
export function devolverElIngresoDeDinero(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeDevolucionDeIngreso,
    (entrada) => d.casosDeUso().devolverIngresoDeDinero(contexto, entrada),
    (salida) => ({ yaExistia: salida.yaExistia }),
  );
}

/** Los medios activos y, de cada uno, las cuentas activas de la sucursal que admite: lo que ofrece «Ingreso de dinero» (la misma regla que «Corregir medio» del cierre). */
export function cargarLosMediosDelIngreso(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<readonly MedioParaCorregir[]>> {
  return accionDeCaja(
    d.respuesta,
    sucursalId,
    () => ok(sucursalId),
    (sucursal) => mediosParaElegir(d.consultas(), contexto, sucursal),
    (medios) => medios,
  );
}

/** Los ingresos de cada caja abierta, por id de sesión, para anularlos desde «Ingreso de dinero». Si una lectura falla, falla todo: nunca una lista a medias. */
export function cargarLosIngresosDeLasSesiones(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  sesionIds: readonly string[],
): Promise<Respuesta<Readonly<Record<string, readonly IngresoVisto[]>>>> {
  return accionDeCaja(
    d.respuesta,
    sesionIds,
    () => ok(sesionIds),
    async (ids) => {
      const porSesion: Record<string, readonly IngresoVisto[]> = {};
      for (const sesionId of ids) {
        const leido = await d.consultas().ingresosDeLaSesion(contexto, { sesionId });
        if (!leido.ok) return leido;
        porSesion[sesionId] = leido.valor.ingresos;
      }
      return ok(porSesion);
    },
    (porSesion) => porSesion,
  );
}

/** Solo gerente y administrador (lo exige el caso de uso con `movimientos_caja.ajustar`, no la pantalla). */
export function registrarElAjuste(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ movimientoId: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeAjusteDeCaja,
    // El ajuste de la pantalla es el de la sesión abierta: corregir una jornada cerrada es otro caso de uso (`registrarDiferenciaDeJornadaCerrada`).
    (entrada) => d.casosDeUso().registrarAjuste(contexto, entrada),
    (salida) => ({ movimientoId: salida.movimientoId, yaExistia: salida.yaExistia }),
  );
}

/** Se anula con un registro nuevo y un motivo: el movimiento original queda intacto. */
export function anularElMovimiento(
  d: DependenciasDeSesionDeCajaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ anulacionId: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeAnulacionDeMovimiento,
    (entrada) => d.casosDeUso().anularMovimientoDeCaja(contexto, entrada),
    (salida) => ({ anulacionId: salida.anulacionId, yaExistia: salida.yaExistia }),
  );
}
