import "server-only";
import { ACCIONES_DE_LAS_NOTAS_DE_UNA_FACTURA } from "../../../src/modulos/compras/publico";
import { avisoDelPermisoQueFalta } from "./aviso-del-permiso-que-falta";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import {
  anularLaDevolucion,
  comprasParaDevolver,
  type ComprasParaDevolverParaLaPantalla,
  devolverAlProveedor,
  fichaDeLaDevolucion,
  hojaDeDevolver,
  listarLasDevoluciones,
  type DependenciasDeDevolucionesAlProveedorWeb,
  type DevolucionRegistradaParaLaPantalla,
  type FichaDeDevolucionParaLaPantalla,
  type HojaDeDevolverParaLaPantalla,
  type ListaDeDevolucionesParaLaPantalla,
} from "../../../src/composicion/devoluciones-al-proveedor-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeLaDevolucion } from "../ui/plantillas/compras/devoluciones/resultado-de-devolucion";
import { rutaDeLaDevolucion } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { permisosDeLaPersona, puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * «Devoluciones al proveedor» (Compras N4): las lecturas para las páginas y las acciones para los formularios. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN actúa (la empresa y la persona salen de la
 * SESIÓN, nunca del formulario ni de la dirección) y DÓNDE (la sucursal elegida en este dispositivo y validada contra las que la persona puede elegir; nunca la que diga el navegador; sin ninguna, el genérico,
 * nunca «todas»); y llaman a `src/composicion/devoluciones-al-proveedor-web.ts`, donde se prueba todo lo demás. El permiso, el alcance, el nivel de la empresa, la idempotencia y toda cuenta los decide el
 * caso de uso dentro de su transacción. Ninguna acción redirige (un `redirect` dentro de una acción pierde el host): devuelven el resultado y la pantalla navega.
 */

export type {
  ComprasParaDevolverParaLaPantalla,
  DevolucionRegistradaParaLaPantalla,
  FichaDeDevolucionParaLaPantalla,
  HojaDeDevolverParaLaPantalla,
  ListaDeDevolucionesParaLaPantalla,
};

const dependencias: DependenciasDeDevolucionesAlProveedorWeb = {
  consultas: web.consultasDeCompras,
  consultasDeStock: web.consultasDeStock,
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

const SIN_SUCURSAL = { ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") } as const;

/** Las devoluciones de la sucursal con la que trabaja la persona; `parametros` es lo que trae la dirección (la consulta toma solo el cursor). */
export async function cargarLasDevoluciones(
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<ListaDeDevolucionesParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
  return listarLasDevoluciones(dependencias, contexto, sucursal.dato.efectiva, parametros);
}

/** El detalle de una devolución de la sucursal con la que trabaja la persona; una de otra sucursal es indistinguible de una que no existe. */
export async function cargarLaFichaDeDevolucion(
  contexto: ContextoOperativo,
  devolucionId: string,
): Promise<Respuesta<FichaDeDevolucionParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
  return fichaDeLaDevolucion(dependencias, contexto, sucursal.dato.efectiva, devolucionId);
}

/** Lo que la hoja «Devolver» ofrece en la sucursal con la que trabaja la persona: los depósitos de cuarentena y rechazo con su existencia y los motivos. */
export async function cargarLaHojaDeDevolver(
  contexto: ContextoOperativo,
): Promise<Respuesta<HojaDeDevolverParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
  return hojaDeDevolver(dependencias, contexto, sucursal.dato.efectiva);
}

/** Las compras del proveedor elegido con algo por devolver, en la sucursal con la que trabaja la persona: para elegir de cuál viene cada producto devuelto. Solo informa (el tope lo impone el servidor al guardar). */
export function cargarLasComprasParaDevolver(
  pedido: unknown,
): Promise<Respuesta<ComprasParaDevolverParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
    return comprasParaDevolver(dependencias, contexto, sucursal.dato.efectiva, pedido);
  });
}

export type AccionesDeLaDevolucion = Readonly<{
  devolver: boolean;
  anular: boolean;
  faltaParaLaNota?: string | null;
}>;

/** Lo que la persona puede hacer con las devoluciones: solo ayuda para ofrecer o esconder botones (cada acción vuelve a pasar por el guard dentro de su transacción). Sin permisos leídos, todo cerrado. */
export async function accionesDeLasDevoluciones(
  contexto: ContextoOperativo,
): Promise<AccionesDeLaDevolucion> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return { devolver: false, anular: false };
  const puede = (accion: ClaveAccion): boolean => permisos.acciones.includes(accion);
  return {
    devolver: puede("devoluciones_a_proveedor.registrar"),
    anular: puede("devoluciones_a_proveedor.anular"),
    // La pantalla de notas pide las dos de ver; anular la de crédito, la suya.
    faltaParaLaNota: avisoDelPermisoQueFalta(permisos.acciones, [
      ...ACCIONES_DE_LAS_NOTAS_DE_UNA_FACTURA,
      "notas_de_credito_de_proveedor.anular",
    ]),
  };
}

/** Si la persona puede abrir «Devolver» (`devoluciones_a_proveedor.registrar`): sin permiso la pantalla nace cerrada (el genérico). Ocultar no es autorizar: «Devolver» vuelve a pasar por el guard. */
export async function puedeDevolver(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "devoluciones_a_proveedor.registrar");
}

/**
 * «Devolver»: registra la devolución en la sucursal con la que trabaja la persona. La clave de idempotencia viaja en el pedido y la valida la composición. El permiso, el nivel de la empresa y toda cuenta
 * los decide el caso de uso dentro de su transacción.
 */
export function registrarLaDevolucionDelFormulario(
  pedido: unknown,
): Promise<Respuesta<DevolucionRegistradaParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
    return devolverAlProveedor(dependencias, contexto, sucursal.dato.efectiva, pedido);
  });
}

const textoDe = (datos: FormData, nombre: string): string => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : "";
};

/** Anular una devolución con el motivo del formulario; la devolución la liga la página con `.bind` (no viaja en un campo). Repetir es seguro en el servidor (una ya anulada no escribe). */
export async function anularLaDevolucionDeLaPantalla(
  devolucionId: string,
  datos: FormData,
): Promise<ResultadoDeLaDevolucion> {
  const r = await conLaEmpresa((contexto) =>
    anularLaDevolucion(dependencias, contexto, { devolucionId, motivo: textoDe(datos, "motivo") }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: rutaDeLaDevolucion(devolucionId) }
    : { estado: "ERROR", error: r.error };
}
