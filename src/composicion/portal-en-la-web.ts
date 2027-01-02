import { randomBytes } from "node:crypto";
import {
  CAPACIDAD_DE_LA_MEMORIA_DE_IMAGENES_DEL_PORTAL,
  crearMemoriaDeLogos,
} from "../capacidades/activos/memoria-de-logos";
import { crearPortalPublico } from "../adaptadores/postgres/portal-publico";
import { crearSitioPublico } from "../adaptadores/postgres/sitio-publico";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../capacidades/planes/perillas";
import { crearCasosDeUsoDePortal, crearConsultasDePortal } from "../modulos/portal/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

/** El puerto de azar del código del portal (la llave del QR de la empresa): 128 bits al azar en base64url (22 caracteres). Corre solo al crear; el dominio no tiene azar. */
export const generarCodigoDePortal = (): string => randomBytes(16).toString("base64url");

/**
 * El portal de la vidriera (0078): su caso de uso de guardar y su consulta de administración, sobre las transacciones de la app (la `Tx` compuesta ya lleva `portales`, `cuentasDeImagen`,
 * `sucursales`, la auditoría y la autorización). El guard exige `vidrieras.administrar_portal` para guardar y `vidrieras.ver` para leer, dentro de la transacción.
 */
export function armarPortalEnLaWeb({
  conexiones,
  reglas,
  reloj,
}: Pick<BaseDeWeb, "conexiones" | "reglas" | "reloj">) {
  return {
    /** El portal PÚBLICO (la página del comensal): la lectura por código dentro de la marca del host, sobre la puerta pública (rol `pedernal_publico`, solo lectura); el plan se mira en cada visita. */
    portalPublico: perezoso(() =>
      crearPortalPublico(conexiones.transaccionesPublicas(), reloj, {
        catalogoDeModulos: CATALOGO_DE_MODULOS,
        catalogoDePerillas: CATALOGO_DE_PERILLAS,
      }),
    ),
    /** El sitio PÚBLICO de la empresa dueña del host: misma puerta de solo lectura y mismo plan en cada visita. */
    sitioPublico: perezoso(() =>
      crearSitioPublico(conexiones.transaccionesPublicas(), reloj, {
        catalogoDeModulos: CATALOGO_DE_MODULOS,
        catalogoDePerillas: CATALOGO_DE_PERILLAS,
      }),
    ),
    /**
     * La memoria de los bytes de la imagen del portal y de las fotos de sus tarjetas (acotada, con corte de fallos): una sola por instancia del servidor, compartida por todos los pedidos. Es la
     * MISMA pieza que la de los logos, con otra capacidad (cada imagen puede pesar 3 MB). El traedor es `imagenesExternas` (el de siempre).
     */
    memoriaDeImagenesDelPortal: perezoso(() =>
      crearMemoriaDeLogos(() => reloj.ahora().getTime(), {
        capacidad: CAPACIDAD_DE_LA_MEMORIA_DE_IMAGENES_DEL_PORTAL,
      }),
    ),
    casosDeUsoDePortal: perezoso(() =>
      crearCasosDeUsoDePortal({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        generarCodigoDePortal,
      }),
    ),
    consultasDePortal: perezoso(() =>
      crearConsultasDePortal({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
