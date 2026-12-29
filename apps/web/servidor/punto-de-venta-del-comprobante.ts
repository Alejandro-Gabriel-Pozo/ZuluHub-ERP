import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  agregarUnPuntoDeVenta,
  leerLosPuntosDeVenta,
  type DependenciasDeFichaDeProveedorWeb,
} from "../../../src/composicion/ficha-de-proveedor-web";
import { accionesDeLaFichaDelProveedor } from "./acciones-de-la-ficha-del-proveedor";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * El punto de venta al cargar un comprobante del proveedor (DEC-COM-288): leer los de la ficha y dar de alta otro. El permiso del alta (`proveedores.editar_ficha`) lo decide el servidor dentro de su transacción; `puedeDarDeAlta` solo esconde la opción.
 */
const dependencias: DependenciasDeFichaDeProveedorWeb = {
  consultas: web.consultasDeCompras,
  consultasDeClientes: web.consultasDeClientes,
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLosPuntosDeVenta(
  parteId: string,
): Promise<Respuesta<Readonly<{ puntos: readonly number[]; puedeDarDeAlta: boolean }>>> {
  return conLaEmpresa(async (c) => {
    const leidos = await leerLosPuntosDeVenta(dependencias, c, parteId);
    if (!leidos.ok) return leidos;
    const { editar } = await accionesDeLaFichaDelProveedor(c);
    return { ok: true, dato: { puntos: leidos.dato.puntos, puedeDarDeAlta: editar } };
  });
}

export function darDeAltaUnPuntoDeVenta(
  parteId: string,
  numero: number,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return conLaEmpresa((c) => agregarUnPuntoDeVenta(dependencias, c, { parteId, numero }));
}
