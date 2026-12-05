import "server-only";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../src/capacidades/experiencia/respuesta";
import {
  ajustarLaImputacion,
  anularElGasto,
  cotizarElGasto,
  fichaDelGasto,
  listarLosGastos,
  registrarElGasto,
  rubrosParaElegir,
  type DependenciasDeGastosWeb,
  type FichaDeGastoParaLaPantalla,
  type GastoAjustadoParaLaPantalla,
  type GastoRegistradoParaLaPantalla,
  type ListaDeGastosParaLaPantalla,
  type RubroParaElegirEnLaPantalla,
} from "../../../src/composicion/gastos-web";
import type { FacturaCotizadaParaLaPantalla } from "../../../src/composicion/comprar-web";
import {
  anularLaMarca,
  marcarLaSalida,
  salidasDeUnGasto,
  type DependenciasDeSalidasDeUnGastoWeb,
  type SalidasDeUnGastoParaLaPantalla,
} from "../../../src/composicion/salidas-de-un-gasto-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { rutaDelGasto } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalesParaElegir } from "./sucursal-elegida";

/**
 * «Gastos» (Compras GS-2): las lecturas para las páginas y la acción para el formulario. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN actúa (la empresa y la persona salen de la SESIÓN, nunca del formulario
 * ni de la dirección) y llaman a `src/composicion/gastos-web.ts`, donde se prueba todo lo demás. El gasto es de la empresa y se reparte por porcentaje entre sucursales; el alcance, el permiso (`gastos.ver`,
 * `gastos.registrar`), la idempotencia y toda cuenta los decide el servidor dentro de su transacción. Los importes se piden SOLO si la persona puede ver costos (`costos.ver`): sin eso, nada de dinero llega a la
 * pantalla. Ninguna acción redirige (un `redirect` dentro de una acción pierde el host): devuelven el resultado y la pantalla navega.
 */

export type {
  FichaDeGastoParaLaPantalla,
  GastoAjustadoParaLaPantalla,
  GastoRegistradoParaLaPantalla,
  ListaDeGastosParaLaPantalla,
  RubroParaElegirEnLaPantalla,
  SalidasDeUnGastoParaLaPantalla,
};

const dependencias: DependenciasDeGastosWeb = {
  consultas: web.consultasDeCompras,
  casosDeUso: web.casosDeUsoDeCompras,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

const NO_PERMITIDO = { ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") } as const;

/** Los gastos de la empresa; `parametros` es lo que trae la dirección (la consulta toma solo el cursor). Con importes solo si la persona puede ver costos. */
export async function cargarLosGastos(
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<ListaDeGastosParaLaPantalla>> {
  return listarLosGastos(
    dependencias,
    contexto,
    parametros,
    await puedeLaAccion(contexto, "costos.ver"),
  );
}

/** La ficha de un gasto; con importes solo si la persona puede ver costos. */
export async function cargarLaFichaDelGasto(
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<FichaDeGastoParaLaPantalla>> {
  return fichaDelGasto(
    dependencias,
    contexto,
    comprobanteId,
    await puedeLaAccion(contexto, "costos.ver"),
  );
}

/** Las sucursales que el alcance de la persona deja ver, con su nombre (para rotular la imputación). Sin poder leerlas, ninguna: nunca se inventa un nombre. */
export async function cargarLasSucursalesDelGasto(
  contexto: ContextoOperativo,
): Promise<readonly Readonly<{ id: string; nombre: string }>[]> {
  const lista = await sucursalesParaElegir(contexto);
  return lista.ok ? lista.dato.map((s) => ({ id: s.id, nombre: s.nombre })) : [];
}

/** Si la persona puede registrar un gasto (`gastos.registrar`): solo ayuda para ofrecer o esconder el enlace; la pantalla y la acción vuelven a pedir el permiso. */
export function puedeRegistrarUnGasto(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "gastos.registrar");
}

/** Lo que necesita «Nuevo gasto»: los rubros activos y las sucursales para repartir. Sin permiso para registrar la pantalla no se abre (el genérico): nace cerrada. */
export async function cargarLoDeNuevoGasto(contexto: ContextoOperativo): Promise<
  Respuesta<
    Readonly<{
      rubros: readonly RubroParaElegirEnLaPantalla[];
      sucursales: readonly Readonly<{ id: string; nombre: string }>[];
      puedeAgregarProveedor: boolean;
    }>
  >
> {
  if (!(await puedeLaAccion(contexto, "gastos.registrar"))) return NO_PERMITIDO;
  const rubros = await rubrosParaElegir(dependencias, contexto);
  if (!rubros.ok) return rubros;
  return {
    ok: true,
    dato: {
      rubros: rubros.dato,
      sucursales: await cargarLasSucursalesDelGasto(contexto),
      puedeAgregarProveedor: await puedeLaAccion(contexto, "partes.crear"),
    },
  };
}

/** Las cuentas del gasto antes de guardarlo (solo lectura). */
export function cotizarElGastoDelFormulario(
  gasto: unknown,
): Promise<Respuesta<FacturaCotizadaParaLaPantalla>> {
  return conLaEmpresa((contexto) => cotizarElGasto(dependencias, contexto, gasto));
}

/** «Nuevo gasto»: registra el gasto. La clave de idempotencia viaja en el pedido y la valida la composición. */
export function registrarElGastoDelFormulario(
  pedido: unknown,
): Promise<Respuesta<GastoRegistradoParaLaPantalla>> {
  return conLaEmpresa((contexto) => registrarElGasto(dependencias, contexto, pedido));
}

/** Si la persona puede ajustar la imputación de un gasto (`gastos.ajustar_imputacion`): solo ayuda para ofrecer o esconder la acción; la pantalla y la acción vuelven a pedir el permiso y el alcance. */
export function puedeAjustarLaImputacion(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "gastos.ajustar_imputacion");
}

/** Si la persona puede anular un gasto (`gastos.anular`): solo ayuda para ofrecer o esconder la acción; la acción vuelve a pedir el permiso y el alcance. */
export function puedeAnularUnGasto(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "gastos.anular");
}

/** «Ajustar imputación»: corrige el reparto de un gasto. La clave de idempotencia y el ajuste que se vio viajan en el pedido y los valida la composición. */
export function ajustarLaImputacionDelFormulario(
  pedido: unknown,
): Promise<Respuesta<GastoAjustadoParaLaPantalla>> {
  return conLaEmpresa((contexto) => ajustarLaImputacion(dependencias, contexto, pedido));
}

const textoDe = (datos: FormData, nombre: string): string => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : "";
};

/** Lo que devuelve una hoja con motivo a su pantalla (la forma que lee `useActionState`). Nunca trae un id interno de más. */
export type ResultadoDeAnularElGasto =
  Readonly<{ estado: "HECHO"; ruta: string }> | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

/** «Anular» un gasto con el motivo del formulario; el gasto lo liga la página con `.bind` (no viaja en un campo). Repetir es seguro en el servidor (uno ya anulado no escribe). */
export async function anularElGastoDeLaPantalla(
  comprobanteId: string,
  datos: FormData,
): Promise<ResultadoDeAnularElGasto> {
  const r = await conLaEmpresa((contexto) =>
    anularElGasto(dependencias, contexto, { comprobanteId, motivo: textoDe(datos, "motivo") }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: rutaDelGasto(comprobanteId) }
    : { estado: "ERROR", error: r.error };
}

/**
 * Lo que necesita «Ajustar imputación»: la ficha (para ver la imputación vigente y el número del ajuste que se ve) y las sucursales para repartir. Sin permiso para ajustar la pantalla no se abre (el genérico): nace
 * cerrada; el alcance lo vuelve a decidir la ficha (un gasto fuera del alcance de la persona sale igual que uno que no existe) y la acción.
 */
export async function cargarLoDeAjustarLaImputacion(
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<
  Respuesta<
    Readonly<{
      ficha: FichaDeGastoParaLaPantalla;
      sucursales: readonly Readonly<{ id: string; nombre: string }>[];
    }>
  >
> {
  if (!(await puedeLaAccion(contexto, "gastos.ajustar_imputacion"))) return NO_PERMITIDO;
  const ficha = await fichaDelGasto(dependencias, contexto, comprobanteId, false);
  if (!ficha.ok) return ficha;
  return {
    ok: true,
    dato: { ficha: ficha.dato, sucursales: await cargarLasSucursalesDelGasto(contexto) },
  };
}

const dependenciasDeSalidas: DependenciasDeSalidasDeUnGastoWeb = {
  consultas: web.consultasDeCompras,
  casosDeUso: web.casosDeUsoDeCompras,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Si la persona puede marcar una salida con su gasto (`gastos.registrar`): solo ayuda para ofrecer o esconder el aviso y el botón; el caso de uso vuelve a pedir el permiso y el alcance. */
export function puedeMarcarUnaSalida(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "gastos.registrar");
}

/** Las salidas de Caja candidatas a marcarse contra un gasto y las marcas vigentes que ya tiene. Sin `gastos.ver` o con un gasto fuera de alcance, el genérico (la ficha no se rompe por eso). */
export function cargarLasSalidasDelGasto(
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<SalidasDeUnGastoParaLaPantalla>> {
  return salidasDeUnGasto(dependenciasDeSalidas, contexto, comprobanteId);
}

/** «Esa salida ya tiene factura»: marca la salida contra el gasto con el motivo del formulario. El gasto, la salida y la clave del envío los liga la página con `.bind` (no viajan en un campo). */
export async function marcarLaSalidaDeLaPantalla(
  comprobanteId: string,
  salidaId: string,
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAnularElGasto> {
  const r = await conLaEmpresa((contexto) =>
    marcarLaSalida(dependenciasDeSalidas, contexto, {
      clave,
      salidaId,
      comprobanteId,
      motivo: textoDe(datos, "motivo"),
    }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: rutaDelGasto(comprobanteId) }
    : { estado: "ERROR", error: r.error };
}

/** Anula la marca de una salida con el motivo del formulario; el gasto, la marca y la clave los liga la página con `.bind`. */
export async function anularLaMarcaDeLaPantalla(
  comprobanteId: string,
  marcaId: string,
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAnularElGasto> {
  const r = await conLaEmpresa((contexto) =>
    anularLaMarca(dependenciasDeSalidas, contexto, {
      clave,
      marcaId,
      motivo: textoDe(datos, "motivo"),
    }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: rutaDelGasto(comprobanteId) }
    : { estado: "ERROR", error: r.error };
}
