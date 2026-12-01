import { randomBytes } from "node:crypto";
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
}: Pick<BaseDeWeb, "conexiones" | "reglas">) {
  return {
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
