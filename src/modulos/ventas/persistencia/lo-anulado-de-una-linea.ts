import { sql, type RawBuilder } from "kysely";

/**
 * LO ANULADO DE UNA LÍNEA (una sola regla; toda lista de anulaciones la usa). Anular EN PARTE anula la línea entera y copia al mismo precio lo que sigue
 * (`linea_copiada`, modo RESTO): lo que se anuló es la línea MENOS su resto. Sin resto, la línea entera. Previene: contar como anulado lo que sigue en la
 * cuenta (3 cafés, se anula 1: se leía 3). Numérico exacto de la base, con el importe de cada renglón redondeado a 2 como en la cuenta.
 *
 * La consulta que los use nombra `l` a la línea anulada (`linea_cuenta l`).
 */
const restoDeLaLinea = (columna: RawBuilder<unknown>) =>
  sql`coalesce((select sum(${columna})
                  from linea_copiada rk
                  join linea_cuenta r on r.empresa_id = rk.empresa_id and r.id = rk.linea_nueva_id
                 where rk.empresa_id = l.empresa_id and rk.linea_origen_id = l.id and rk.modo = 'RESTO'), 0)`;

export const LO_ANULADO = {
  cantidad: sql`(l.cantidad - ${restoDeLaLinea(sql`r.cantidad`)})`,
  importe: sql`(round(coalesce(l.importe_fijo, l.precio_unitario * l.cantidad), 2)
    - ${restoDeLaLinea(sql`round(coalesce(r.importe_fijo, r.precio_unitario * r.cantidad), 2)`)})`,
} as const;
