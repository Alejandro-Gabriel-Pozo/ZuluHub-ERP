import { sql } from "kysely";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { ORIGEN_DEL_MOVIMIENTO_DE_DINERO } from "../dominio/movimiento-de-dinero";
import { efectoDelCobro, type EfectoDelCobro } from "../efecto-del-cobro";

/** Una devolución (`movimiento_de_dinero d`) cuenta mientras su egreso no tenga anulación: una regla, un lugar. */
export const DEVOLUCION_SIN_ANULAR = sql`not exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION')`;

/**
 * Las tres columnas con las que se decide si un cobro sigue en efecto, para sumar a una lectura que tenga el movimiento del cobro como `m` y el cobro como `co`. Con la empresa en cada subconsulta
 * (además de la RLS) y los importes como texto. La devolución de un ticket se ata a la cobranza (`devuelve_origen_*`); la de un ingreso, al ingreso (`devuelve_a`); una devolución anulada no cuenta.
 */
export const columnasDeEfectoDelCobro = () =>
  [
    sql<boolean>`exists (select 1 from movimiento_caja a where a.empresa_id = m.empresa_id and a.anula_a = m.id and a.clase = 'ANULACION')`.as(
      "cobro_anulado",
    ),
    sql<string>`(
      select coalesce(sum(d.importe), 0)::text from movimiento_de_dinero d
       where d.empresa_id = m.empresa_id
         and ((d.devuelve_origen_tipo = co.origen_tipo and d.devuelve_origen_id = co.origen_id)
              or (co.origen_tipo = ${ORIGEN_DEL_MOVIMIENTO_DE_DINERO} and d.devuelve_a = co.origen_id))
         and ${DEVOLUCION_SIN_ANULAR}
    )`.as("devuelto_del_origen"),
    sql<string>`(
      select coalesce(sum(m2.importe), 0)::text from cobro c2
        join movimiento_caja m2 on m2.id = c2.movimiento_id and m2.empresa_id = c2.empresa_id
       where c2.empresa_id = m.empresa_id and c2.origen_tipo = co.origen_tipo and c2.origen_id = co.origen_id
    )`.as("cobrado_del_origen"),
  ] as const;

export const efectoDeLaFila = (
  fila: Readonly<{
    cobro_anulado: boolean;
    devuelto_del_origen: string;
    cobrado_del_origen: string;
  }>,
): EfectoDelCobro =>
  efectoDelCobro({
    anulado: fila.cobro_anulado,
    devueltoDelOrigen: importeDesdeTexto(ARS, fila.devuelto_del_origen),
    cobradoDelOrigen: importeDesdeTexto(ARS, fila.cobrado_del_origen),
  });
