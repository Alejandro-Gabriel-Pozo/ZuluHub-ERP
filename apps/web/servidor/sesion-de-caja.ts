import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cargarElConteo,
  cargarLaCaja,
  type ConteoParaLaPantalla,
  type LaCajaParaLaPantalla,
} from "../../../src/composicion/lecturas-de-sesion-de-caja-web";
import {
  abrirLaCaja,
  anularElMovimiento,
  anotarElConteoDeCaja,
  cancelarElCierreDeCaja,
  cerrarLaCaja,
  confirmarElConteoDeCaja,
  iniciarElCierreDeCaja,
  registrarElAjuste,
  registrarElMovimiento,
  registrarLaSalidaDeDinero,
  anularElIngresoDeDinero,
  cargarLosMediosDelIngreso,
  devolverElIngresoDeDinero,
  cargarLosIngresosDeLasSesiones,
  registrarElIngresoDeDinero,
  type DependenciasDeSesionDeCajaWeb,
} from "../../../src/composicion/sesion-de-caja-web";
import type { MedioParaCorregir } from "../../../src/capacidades/experiencia/vista-del-cierre";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { laSucursal } from "./cajas";
import { conLaEmpresa } from "./con-la-empresa";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { cargarLosRubrosActivos } from "./rubros-de-gasto";
import { dependenciasDeSesion } from "./sesion";
import { sucursalesAbiertasParaElegir } from "./sucursal-elegida";

/**
 * La pantalla «Caja» del mostrador: las lecturas y las acciones de abrir, contar y cerrar, mover efectivo, ajustar y anular un movimiento. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y
 * DÓNDE actúa y llaman a `src/composicion/sesion-de-caja-web.ts`, donde se prueba todo lo demás. La sucursal la fija el SERVIDOR (la elegida en este dispositivo, validada contra las que la persona
 * puede elegir, `laSucursal`), nunca la que diga el navegador; sin ninguna, el genérico (nunca se asume «todas»). La empresa y la persona salen de la sesión. Del pedido solo viene lo que cada
 * acción declara (la clave que generó la pantalla, la sesión o el movimiento, los importes y los motivos): el permiso, el estado de la caja y la jornada los decide el servidor dentro de su
 * transacción; la pantalla no replica ninguna regla. Cada acción que escribe lleva la clave de la pantalla o se resuelve por el estado de la sesión: repetirla no duplica nada.
 */

const dependencias: DependenciasDeSesionDeCajaWeb = {
  casosDeUso: web.casosDeUsoDeCaja,
  consultas: web.consultasDeCaja,
  consultasDeRubros: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Lo que muestra la pantalla «Caja» de la sucursal elegida. Con el contexto que ya resolvió la página. */
export async function cargarLaCajaDeLaSucursal(
  contexto: ContextoOperativo,
): Promise<Respuesta<LaCajaParaLaPantalla>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  return cargarLaCaja(dependencias, contexto, sucursal.dato);
}

/** A qué se puede imputar una salida de gasto: los rubros activos (`null` si quien mira no tiene `rubros_de_gasto.ver`), las sucursales de su alcance y la de la caja. */
export type ImputacionParaLaSalida = Readonly<{
  rubros: readonly Readonly<{ id: string; nombre: string }>[] | null;
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  sucursalDeLaCajaId: string;
}>;

/**
 * Lo que ofrece la pantalla «Salida de dinero» para imputar el gasto (GS-CAJA). La sucursal de la caja es la elegida en el dispositivo, validada por el servidor (`laSucursal`); las que se pueden elegir
 * son las ABIERTAS de su alcance (el caso de uso lo vuelve a validar). Los rubros solo con `rubros_de_gasto.ver`: sin él (o si la lectura falla) la PANTALLA no ofrece el campo y el botón queda apagado. El caso
 * de uso NO exige `rubros_de_gasto.ver` al imputar (pregunta pendiente al dueño). Solo lectura.
 */
export async function cargarLaImputacionDeLaSalida(
  contexto: ContextoOperativo,
): Promise<Respuesta<ImputacionParaLaSalida>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  const sucursales = await sucursalesAbiertasParaElegir(contexto);
  if (!sucursales.ok) return sucursales;
  const rubros = await cargarLosRubrosActivos(contexto);
  return {
    ok: true,
    dato: {
      rubros: rubros.ok ? rubros.dato.map((r) => ({ id: r.id, nombre: r.nombre })) : null,
      sucursales: sucursales.dato.map((s) => ({ id: s.id, nombre: s.nombre })),
      sucursalDeLaCajaId: sucursal.dato,
    },
  };
}

/** Lo que hay que contar para cerrar la sesión (pantalla «Contar»). Con el contexto que ya resolvió la página. */
export function cargarElConteoDeLaCaja(
  contexto: ContextoOperativo,
  pedido: unknown,
): Promise<Respuesta<ConteoParaLaPantalla>> {
  return cargarElConteo(dependencias, contexto, pedido);
}

export function abrirLaCajaDeLaSucursal(pedido: unknown) {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return abrirLaCaja(dependencias, contexto, sucursal.dato, pedido);
  });
}

/** El rechazo por permiso sale con su nombre, para saber a quién pedírselo (DEC-PAN-138). */
async function diciendoElPermiso<D>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<D>,
  acciones: readonly ClaveAccion[],
): Promise<Respuesta<D>> {
  return respuesta.ok
    ? respuesta
    : { ...respuesta, error: await errorConElPermisoQueFalta(contexto, respuesta.error, acciones) };
}

export function iniciarElCierreDeLaCaja(pedido: unknown) {
  return conLaEmpresa(async (contexto) =>
    diciendoElPermiso(contexto, await iniciarElCierreDeCaja(dependencias, contexto, pedido), [
      "sesiones_caja.iniciar_cierre",
      "sesiones_caja.cerrar_de_otros",
    ]),
  );
}

export function cancelarElCierreDeLaCaja(pedido: unknown) {
  return conLaEmpresa(async (contexto) =>
    diciendoElPermiso(contexto, await cancelarElCierreDeCaja(dependencias, contexto, pedido), [
      "sesiones_caja.cancelar_cierre",
      "sesiones_caja.cancelar_cierre_de_otros",
    ]),
  );
}

export function anotarElConteoDeLaCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => anotarElConteoDeCaja(dependencias, contexto, pedido));
}

export function confirmarElConteoDeLaCaja(pedido: unknown) {
  return conLaEmpresa(async (contexto) =>
    diciendoElPermiso(contexto, await confirmarElConteoDeCaja(dependencias, contexto, pedido), [
      "sesiones_caja.cerrar",
      "sesiones_caja.cerrar_de_otros",
    ]),
  );
}

export function cerrarLaCajaConElArqueo(pedido: unknown) {
  return conLaEmpresa(async (contexto) =>
    diciendoElPermiso(contexto, await cerrarLaCaja(dependencias, contexto, pedido), [
      "sesiones_caja.cerrar",
      "sesiones_caja.cerrar_de_otros",
    ]),
  );
}

export function registrarElMovimientoDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => registrarElMovimiento(dependencias, contexto, pedido));
}

export function registrarElAjusteDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => registrarElAjuste(dependencias, contexto, pedido));
}

export function anularElMovimientoDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => anularElMovimiento(dependencias, contexto, pedido));
}

/** Los medios y cuentas que ofrece «Ingreso de dinero» en la sucursal elegida. */
export async function cargarLosMediosParaElIngreso(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly MedioParaCorregir[]>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  return cargarLosMediosDelIngreso(dependencias, contexto, sucursal.dato);
}

/** Los ingresos de cada caja abierta (por id de sesión). */
export function cargarLosIngresosDeLaCaja(
  contexto: ContextoOperativo,
  sesionIds: readonly string[],
) {
  return cargarLosIngresosDeLasSesiones(dependencias, contexto, sesionIds);
}

export function registrarElIngresoDeDineroDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => registrarElIngresoDeDinero(dependencias, contexto, pedido));
}

export function anularElIngresoDeDineroDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => anularElIngresoDeDinero(dependencias, contexto, pedido));
}

export function devolverElIngresoDeDineroDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => devolverElIngresoDeDinero(dependencias, contexto, pedido));
}

export function registrarLaSalidaDeDineroDeCaja(pedido: unknown) {
  return conLaEmpresa((contexto) => registrarLaSalidaDeDinero(dependencias, contexto, pedido));
}
