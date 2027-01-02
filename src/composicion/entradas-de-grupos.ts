import { z } from "zod";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";

/** La forma de lo que llega de «Grupos de sucursales» (lista de permitidos). El nombre, las sucursales y el tope los decide el dominio. */
// fuente-unica: ajeno — cota de forma de la frontera sobre la lista recibida; no es el largo de ningún dato
const SUCURSALES = z.array(identificador).max(200);

const CREAR = z.object({
  claveDeCreacion: identificador,
  nombre: texto,
  sucursales: SUCURSALES,
});
const EDITAR = z.object({
  grupoId: identificador,
  versionEsperada: entero,
  nombre: texto,
  sucursales: SUCURSALES,
});
const BAJA = z.object({ grupoId: identificador, versionEsperada: entero });

export const leerElPedidoDeCrearGrupo = (crudo: unknown) => leer(CREAR, crudo);
export const leerElPedidoDeEditarGrupo = (crudo: unknown) => leer(EDITAR, crudo);
export const leerElPedidoDeBajaDeGrupo = (crudo: unknown) => leer(BAJA, crudo);
