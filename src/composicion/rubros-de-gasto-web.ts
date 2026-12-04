import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { RubroDeGasto } from "../modulos/compras/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeCrearRubroDeGasto,
  entradaDeDesactivarRubroDeGasto,
} from "./entradas-de-rubros-de-gasto";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Rubros de gasto» (Compras GS-1): la lista, el alta y desactivar. Solo quien tiene `rubros_de_gasto.administrar` (gerente y administrador) y con alcance sobre TODAS las sucursales: los rubros son de toda
 * la empresa. Para los demás la lectura y las escrituras rechazan y se ve el genérico, sin distinguir el motivo.
 *  - **Leer no escribe.** La lista trae también los desactivados (no se borran: quedan a la vista).
 *  - **Crear** lleva el id que fija la página al abrirse (la clave de idempotencia): repetir el mismo pedido no duplica y devuelve el rubro ya creado (`yaExistia`); dos pestañas con el mismo nombre dejan UN
 *    rubro y la que pierde recibe «Ya existe un rubro con ese nombre». `yaExistia` solo es un éxito idempotente: no se le muestra error.
 *  - La empresa y quién actúa salen de la sesión; del rubro solo salen el id, el nombre, si está activo y la versión (nunca quién lo creó ni el código contable).
 */

export type DependenciasDeRubrosDeGastoWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "crearRubroDeGasto" | "desactivarRubroDeGasto"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarRubrosDeGasto" | "listarRubrosActivos"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type RubroParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  activo: boolean;
  /** La versión que se vio: vuelve con «Desactivar» para detectar que otra persona lo cambió antes. */
  version: number;
}>;

const aLaPantalla = (r: RubroDeGasto): RubroParaLaPantalla => ({
  id: r.id,
  nombre: r.nombre,
  activo: r.activo,
  version: r.version,
});

/** Los rubros de la empresa, por nombre, sin escribir nada. */
export function leerLosRubrosDeGasto(
  d: DependenciasDeRubrosDeGastoWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RubroParaLaPantalla[]>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().listarRubrosDeGasto(contexto),
    (rubros) => rubros.map(aLaPantalla),
  );
}

export type RubroParaElegir = Readonly<{ id: string; nombre: string }>;

/**
 * Los rubros ACTIVOS para elegir el de una salida de dinero (GS-CAJA): solo lectura, con `rubros_de_gasto.ver` (gerente, administrador y operador). Sin ese permiso, el genérico: la pantalla no ofrece el
 * campo. Solo salen el id y el nombre.
 */
export function leerLosRubrosActivos(
  d: DependenciasDeRubrosDeGastoWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RubroParaElegir[]>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().listarRubrosActivos(contexto),
    (rubros) => rubros.map((r) => ({ id: r.id, nombre: r.nombre })),
  );
}

/** Crea el rubro con el id de la página. Devuelve el rubro (también si ya estaba creado por este mismo pedido). */
export function crearElRubroDeGasto(
  d: DependenciasDeRubrosDeGastoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<RubroParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCrearRubroDeGasto,
    (entrada) => d.casosDeUso().crearRubroDeGasto(contexto, entrada),
    (creado) => aLaPantalla(creado.rubro),
  );
}

/** Desactiva el rubro con la versión que se vio. */
export function desactivarElRubroDeGasto(
  d: DependenciasDeRubrosDeGastoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<RubroParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeDesactivarRubroDeGasto,
    (entrada) => d.casosDeUso().desactivarRubroDeGasto(contexto, entrada),
    aLaPantalla,
  );
}
