import { sql } from "kysely";
import { CLASE_DE_LA_SENA } from "../dominio/clases";

/**
 * La seña retenida NO cuenta en el saldo (DEC-CCL-025; dueño, 22/12/2026: «no suma»). Es plata del cliente guardada para su reserva: ni baja lo que debe ni le da crédito para comprar a cuenta.
 * Cuenta SOLO la parte ya aplicada (imputada) a una deuda: si no, el cargo saldado con la seña volvería a figurar impago. Vive acá, UNA vez, para todas las lecturas del saldo.
 * Previene: vender a cuenta por encima del límite con la plata de una seña. Chequeo: `test/integracion/cuenta-corriente-sena-fuera-del-saldo.test.ts`.
 */

/**
 * Lo que un asiento mueve el saldo, con `a` = `asiento_de_saldo` y `s` = su `saldo_de_asiento` (LEFT JOIN): su importe, salvo la seña, que mueve solo lo aplicado. Una seña anulada y su
 * espejo mueven cero (ya sumaban cero).
 */
export const importeQueCuenta = sql`case
  when a.clase <> ${sql.lit(CLASE_DE_LA_SENA)} then a.importe
  when a.naturaleza = 'ORIGINAL' and s.anulado = false then -s.importe_imputado
  else 0.00
end`;

/** La seña todavía retenida de la fila `s` de `saldo_de_parte`: se suma a su saldo en la MISMA sentencia (una sola foto de la base). */
export const senaRetenidaDeLaParte = sql`coalesce((
  select sum(d.tope - d.importe_imputado)
  from asiento_de_saldo a
  join saldo_de_asiento d on d.empresa_id = a.empresa_id and d.asiento_id = a.id
  where a.empresa_id = s.empresa_id and a.parte_id = s.parte_id and a.sentido = s.sentido and a.moneda = s.moneda
    and a.clase = ${sql.lit(CLASE_DE_LA_SENA)} and a.naturaleza = 'ORIGINAL' and d.anulado = false
), 0.00)`;
