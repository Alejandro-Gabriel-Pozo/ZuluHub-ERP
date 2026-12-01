import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularLaOrden,
  crearLaOrden,
  fichaDeLaOrden,
  listarLasOrdenes,
  pedirLaOrden,
  type DependenciasDeOrdenesWeb,
  type OrdenCreadaParaLaPantalla,
  type OrdenPedidaParaLaPantalla,
} from "../../../src/composicion/ordenes-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { AccionesDeLaOrden } from "../ui/plantillas/compras/ordenes/modelo-de-ordenes";
import { SIN_ACCIONES_DE_LA_ORDEN } from "../ui/plantillas/compras/ordenes/modelo-de-ordenes";
import type {
  FichaDeOrdenParaLaPantalla,
  ListaDeOrdenesParaLaPantalla,
  OrdenParaRecibir,
} from "../ui/plantillas/compras/ordenes/modelo-de-ordenes";
import type { ResultadoDeLaOrden } from "../ui/plantillas/compras/ordenes/resultado-de-orden";
import { rutaDeLaOrden } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { permisosDeLaPersona, puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import {
  sucursalDelPedido,
  type SucursalDelPedido,
  type SucursalParaElegir,
} from "./sucursal-elegida";

/**
 * «Órdenes de compra» (N4): las lecturas para las páginas y las acciones para los formularios. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN actúa (la empresa y la persona salen de la SESIÓN, nunca del
 * formulario ni de la dirección) y llaman a `src/composicion/ordenes-web.ts`, donde se prueba todo lo demás. El permiso, el alcance de sucursales, el nivel y la perilla del plan, la idempotencia y toda cuenta los decide el
 * servidor dentro de su transacción. Lo único que se resuelve acá es el NOMBRE de la sucursal de destino (la lista de las que la persona puede elegir). Los precios solo se piden si la persona ve costos (`costos.ver`):
 * quien opera ve la orden sin precios. Ninguna acción redirige (un `redirect` dentro de una acción pierde el host): devuelven el resultado y la pantalla navega.
 */

export type {
  FichaDeOrdenParaLaPantalla,
  ListaDeOrdenesParaLaPantalla,
  OrdenCreadaParaLaPantalla,
  OrdenParaRecibir,
  OrdenPedidaParaLaPantalla,
};

const dependencias: DependenciasDeOrdenesWeb = {
  consultas: web.consultasDeCompras,
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

const GENERICO = { ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") } as const;

const nombreDeLaSucursal = (
  sucursales: readonly SucursalParaElegir[],
  id: string | null,
): string | null => (id === null ? null : (sucursales.find((s) => s.id === id)?.nombre ?? null));

/** Las órdenes dentro del alcance de la persona; `parametros` es lo que trae la dirección (la consulta toma solo el cursor). */
export async function cargarLasOrdenes(
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<ListaDeOrdenesParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  const lista = await listarLasOrdenes(dependencias, contexto, parametros);
  if (!lista.ok) return lista;
  return {
    ok: true,
    dato: {
      siguiente: lista.dato.siguiente,
      ordenes: lista.dato.ordenes.map((o) => ({
        ordenId: o.ordenId,
        numero: o.numero,
        proveedor: o.proveedor,
        sucursalDestino: nombreDeLaSucursal(sucursal.dato.elegibles, o.sucursalDestinoId),
        entrega: o.entrega,
        estado: o.estado,
        cobertura: o.cobertura,
      })),
    },
  };
}

/** El detalle de una orden (una ajena o fuera del alcance sale como una que no existe). Los precios solo con `costos.ver`. */
export async function cargarLaFichaDeOrden(
  contexto: ContextoOperativo,
  ordenId: string,
): Promise<Respuesta<FichaDeOrdenParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  const conPrecios = await puedeLaAccion(contexto, "costos.ver");
  const ficha = await fichaDeLaOrden(dependencias, contexto, ordenId, conPrecios);
  if (!ficha.ok) return ficha;
  const o = ficha.dato;
  return {
    ok: true,
    dato: {
      ordenId: o.ordenId,
      numero: o.numero,
      proveedor: o.proveedor,
      sucursalDestino: nombreDeLaSucursal(sucursal.dato.elegibles, o.sucursalDestinoId),
      entrega: o.entrega,
      estado: o.estado,
      cobertura: o.cobertura,
      lineas: o.lineas.map((l) => ({
        numero: l.numero,
        producto: l.producto,
        unidad: l.unidad,
        cantidadPedida: l.cantidadPedida,
        cantidadRecibida: l.cantidadRecibida,
        ...(l.precio === undefined ? {} : { precio: l.precio }),
      })),
    },
  };
}

/** Lo que la persona puede hacer con las órdenes: solo ayuda para ofrecer o esconder botones (cada acción vuelve a pasar por el guard dentro de su transacción). Sin permisos leídos, todo cerrado. */
export async function accionesDeLaOrden(contexto: ContextoOperativo): Promise<AccionesDeLaOrden> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return SIN_ACCIONES_DE_LA_ORDEN;
  const puede = async (accion: Parameters<typeof puedeLaAccion>[1]) =>
    puedeLaAccion(contexto, accion);
  return {
    crear: await puede("ordenes_de_compra.crear"),
    pedir: await puede("ordenes_de_compra.pedir"),
    anular: await puede("ordenes_de_compra.anular"),
    recibir: await puede("recepciones.registrar"),
  };
}

/** Lo que necesita «Nueva orden» antes de dibujar: sin permiso de crear la pantalla nace cerrada (el genérico); las sucursales ABIERTAS que la persona puede elegir y la que trabaja en este dispositivo. */
export async function cargarLoDeNuevaOrden(contexto: ContextoOperativo): Promise<
  Respuesta<
    Readonly<{
      sucursales: readonly Readonly<{ id: string; nombre: string }>[];
      sucursalInicial: string;
    }>
  >
> {
  if (!(await puedeLaAccion(contexto, "ordenes_de_compra.crear"))) return GENERICO;
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  return {
    ok: true,
    dato: {
      sucursales: abiertas(sucursal.dato).map((s) => ({ id: s.id, nombre: s.nombre })),
      sucursalInicial: sucursal.dato.efectiva,
    },
  };
}

const abiertas = (s: SucursalDelPedido): readonly SucursalParaElegir[] =>
  s.elegibles.filter((e) => e.activa);

/**
 * Lo que «Recibir contra esta orden» necesita: la orden tiene que estar PEDIDA, con algo por recibir, y la persona puede registrar recepciones. Se recibe en CUALQUIER sucursal con alcance de quien recibe (decisión del dueño, 01/12/2026): el destino de la orden es solo informativo («dónde se espera recibir»); el stock entra en la sucursal donde se recibe. Las líneas llevan lo que falta
 * recibir (lo calcula el servidor); las retiradas y las ya completas no se ofrecen. Cualquier otra cosa sale como el genérico: nunca una pantalla a medias.
 */
export async function cargarLaOrdenParaRecibir(
  contexto: ContextoOperativo,
  ordenId: string,
): Promise<Respuesta<OrdenParaRecibir>> {
  if (!(await puedeLaAccion(contexto, "recepciones.registrar"))) return GENERICO;
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return GENERICO;
  const ficha = await fichaDeLaOrden(dependencias, contexto, ordenId, false);
  if (!ficha.ok) return ficha;
  const orden = ficha.dato;
  if (orden.estado !== "PEDIDA" || orden.proveedor === null) return GENERICO;
  const lineas = orden.lineas.flatMap((l) =>
    l.producto === null || l.unidad === null || l.cantidadPendiente === null
      ? []
      : l.cantidadPendiente === "0"
        ? []
        : [
            {
              lineaDeOrden: l.numero,
              productoId: l.productoId,
              producto: l.producto,
              unidad: l.unidad,
              pendiente: l.cantidadPendiente,
            },
          ],
  );
  if (lineas.length === 0) return GENERICO;
  return {
    ok: true,
    dato: {
      ordenId: orden.ordenId,
      proveedorId: orden.proveedorId,
      proveedor: orden.proveedor,
      lineas,
    },
  };
}

/** «Nueva orden»: crea el borrador. La clave de idempotencia viaja en el pedido y la valida la composición. */
export function crearLaOrdenDelFormulario(
  pedido: unknown,
): Promise<Respuesta<OrdenCreadaParaLaPantalla>> {
  return conLaEmpresa((contexto) => crearLaOrden(dependencias, contexto, pedido));
}

/** «Pedir»: la orden la liga la página con `.bind` (no viaja en un campo). Repetir es seguro: una sola orden con un solo número. */
export async function pedirLaOrdenDeLaPantalla(ordenId: string): Promise<ResultadoDeLaOrden> {
  const r = await conLaEmpresa((contexto) => pedirLaOrden(dependencias, contexto, { ordenId }));
  return r.ok
    ? { estado: "HECHO", ruta: rutaDeLaOrden(ordenId) }
    : { estado: "ERROR", error: r.error };
}

const textoDe = (datos: FormData, nombre: string): string => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : "";
};

/** «Anular» con el motivo del formulario; la orden la liga la página con `.bind`. */
export async function anularLaOrdenDeLaPantalla(
  ordenId: string,
  datos: FormData,
): Promise<ResultadoDeLaOrden> {
  const r = await conLaEmpresa((contexto) =>
    anularLaOrden(dependencias, contexto, { ordenId, motivo: textoDe(datos, "motivo") }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: rutaDeLaOrden(ordenId) }
    : { estado: "ERROR", error: r.error };
}
