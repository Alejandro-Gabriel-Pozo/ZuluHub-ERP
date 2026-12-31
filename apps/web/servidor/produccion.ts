import "server-only";
import { redirect } from "next/navigation";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularLaOrden,
  cancelarLaOrden,
  listarLasOrdenes,
  verLaOrden,
  type DependenciasDeProduccionWeb,
  type OrdenesParaLaLista,
  type OrdenParaLaPantalla,
} from "../../../src/composicion/produccion-web";
import type { EntradaDeLaListaDeOrdenes } from "../../../src/composicion/entradas-de-produccion";
import {
  cargarLaOrdenParaCerrar,
  cerrarLaOrden,
  type DependenciasDeCierreDeOrdenWeb,
  type OrdenParaCerrar,
} from "../../../src/composicion/cierre-de-orden-web";
import {
  abrirLaOrden,
  cargarLaNuevaOrden,
  type DependenciasDeNuevaOrdenWeb,
  type OfertaDeProduccion,
} from "../../../src/composicion/nueva-orden-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { rutaDeLaOrden } from "../ui/plantillas/produccion/filtros-de-ordenes";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * Las órdenes de producción (maqueta `produccion.html`): la lista, la ficha, cancelar y anular. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa y llaman a
 * `src/composicion/produccion-web.ts`, donde se prueba el resto. La sucursal de la lista la fija el SERVIDOR: es la elegida en este dispositivo (cookie validada contra las que la persona
 * puede elegir, `sucursalDelPedido`), nunca la que diga el navegador; sin ninguna, el genérico (nunca se asume «todas»). El permiso (`transformaciones.*`), el módulo en desarrollo y el
 * alcance de sucursales los decide el servidor dentro de la transacción: la pantalla no replica ninguna regla. Cómo se repite sin duplicar: cancelar lo cancelado y anular lo anulado no
 * escriben ni auditan (`yaEstaba`). El id de la orden no viaja en el formulario: lo fija la página al armar la acción (`bind`).
 */

const dependencias: DependenciasDeProduccionWeb = {
  casosDeUso: web.casosDeUsoDeProduccion,
  consultas: web.consultasDeProduccion,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeNuevaOrden: DependenciasDeNuevaOrdenWeb = {
  casosDeUso: web.casosDeUsoDeProduccion,
  consultas: web.consultasDeStock,
  consultasDeCatalogo: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeCierre: DependenciasDeCierreDeOrdenWeb = {
  casosDeUso: web.casosDeUsoDeProduccion,
  consultas: web.consultasDeProduccion,
  respuesta: dependenciasDeSesion.respuesta,
};

const SIN_SUCURSAL = {
  ok: false,
  error: errorDeCodigo("PRODUCCION_ACCION_NO_PERMITIDA"),
} as const;

/** Las órdenes de la sucursal elegida, con el filtro de la dirección. */
export async function cargarLasOrdenes(
  contexto: ContextoOperativo,
  entrada: EntradaDeLaListaDeOrdenes,
): Promise<Respuesta<OrdenesParaLaLista>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
  return listarLasOrdenes(dependencias, contexto, sucursal.dato.efectiva, entrada);
}

/** La ficha de una orden de la empresa, con el contexto que ya resolvió la página. */
export function cargarLaOrden(
  contexto: ContextoOperativo,
  ordenId: string,
): Promise<Respuesta<OrdenParaLaPantalla>> {
  return verLaOrden(dependencias, contexto, { ordenId });
}

/** Termina la acción: el error ya traducido, o vuelve a la ficha de la orden (con su estado nuevo). `redirect` corta la ejecución. */
function aLaFicha(respuesta: Respuesta<unknown>, ordenId: string): ResultadoDeAccion {
  if (!respuesta.ok) return { error: respuesta.error };
  redirect(rutaDeLaOrden(ordenId));
}

export async function cancelarLaOrdenDeLaFicha(
  ordenId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return aLaFicha(
    await conLaEmpresa(async (contexto) => {
      const r = await cancelarLaOrden(dependencias, contexto, {
        ordenId,
        motivo: textoDe(datos, "motivo"),
      });
      // Sin el permiso (lo perdió con la hoja abierta) se nombra cuál falta (DEC-PAN-138).
      return r.ok
        ? r
        : {
            ok: false as const,
            error: await errorConElPermisoQueFalta(contexto, r.error, [
              "transformaciones.cancelar",
            ]),
          };
    }),
    ordenId,
  );
}

export async function anularLaOrdenDeLaFicha(
  ordenId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return aLaFicha(
    await conLaEmpresa(async (contexto) => {
      const r = await anularLaOrden(dependencias, contexto, {
        ordenId,
        motivo: textoDe(datos, "motivo"),
        // La confirmación de «Va a quedar en negativo»: sin ella el aviso volvería sin fin.
        confirmar: textoDe(datos, "confirmar"),
      });
      // Sin el permiso (lo perdió con la hoja abierta) se nombra cuál falta (DEC-PAN-138).
      return r.ok
        ? r
        : {
            ok: false as const,
            error: await errorConElPermisoQueFalta(contexto, r.error, ["transformaciones.anular"]),
          };
    }),
    ordenId,
  );
}

/** Lo que ofrece «Nueva orden» en la sucursal elegida en este dispositivo (nunca la que diga el navegador; sin ninguna, el genérico). */
export async function cargarLaNuevaOrdenDeLaSucursal(
  contexto: ContextoOperativo,
): Promise<Respuesta<OfertaDeProduccion>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
  return cargarLaNuevaOrden(dependenciasDeNuevaOrden, contexto, sucursal.dato.efectiva);
}

/** Abre la orden con lo que escribió la persona; si sale bien, va a la ficha de la orden. La clave de idempotencia la fija la página (`bind`): repetir el envío devuelve la misma orden. */
export async function abrirLaOrdenDelFormulario(
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
    return abrirLaOrden(dependenciasDeNuevaOrden, contexto, sucursal.dato.efectiva, {
      clave,
      productoId: textoDe(datos, "productoId"),
      cantidad: textoDe(datos, "cantidad"),
      // Sin estos tres, la fecha cargada se perdía (no se podía abrir) y la respuesta de «¿Cuánto queda?» se guardaba como «No sé» sin avisar, dejando mal la existencia.
      vence: textoDe(datos, "vence"),
      cuantoQueda: textoDe(datos, "cuantoQueda"),
      noSe: textoDe(datos, "noSe"),
      confirmar: textoDe(datos, "confirmar"),
    });
  });
  if (!respuesta.ok) return { error: respuesta.error };
  redirect(rutaDeLaOrden(respuesta.dato.ordenId));
}

/** La orden abierta a cerrar, con lo esperado de cada ingrediente. La orden sale de la empresa del servidor: una ajena, inexistente o que ya no está abierta es el genérico. */
export function cargarLaOrdenParaElCierre(
  contexto: ContextoOperativo,
  ordenId: string,
): Promise<Respuesta<OrdenParaCerrar>> {
  return cargarLaOrdenParaCerrar(dependenciasDeCierre, contexto, { ordenId });
}

/**
 * Cierra la orden con lo que escribió la persona; si sale bien, vuelve a la ficha (ya cerrada). La orden y la clave de idempotencia las fija la página (`bind`): repetir el envío devuelve el mismo cierre. Lo real de
 * cada ingrediente viaja por posición (`consumos`, en el orden del formulario); la unidad y el producto de cada uno los pone el servidor desde la orden.
 */
export async function cerrarLaOrdenDelFormulario(
  ordenId: string,
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return aLaFicha(
    await conLaEmpresa((contexto) =>
      cerrarLaOrden(dependenciasDeCierre, contexto, {
        ordenId,
        clave,
        obtenido: textoDe(datos, "obtenido"),
        vence: textoDe(datos, "vence"),
        consumos: datos.getAll("consumos").map((c) => (typeof c === "string" ? c : "")),
        confirmar: textoDe(datos, "confirmar"),
      }),
    ),
    ordenId,
  );
}
