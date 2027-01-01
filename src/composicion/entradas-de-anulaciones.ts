import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera del informe de anulaciones: de la dirección a la entrada de la consulta. Lista de permitidos (esquema estricto): solo la sucursal y las dos fechas; la empresa y la persona salen de la sesión. Acá solo se dice si el dato
 * tiene la FORMA pedida; si el id, las fechas, el período y el alcance valen lo decide la consulta, una sola vez.
 */
const esquema = z.strictObject({ sucursalId: texto, desde: texto, hasta: texto });

export function entradaDeInformeDeAnulaciones(
  crudo: unknown,
): Resultado<z.infer<typeof esquema>, ErrorDeEntrada> {
  return leer(esquema, crudo);
}
