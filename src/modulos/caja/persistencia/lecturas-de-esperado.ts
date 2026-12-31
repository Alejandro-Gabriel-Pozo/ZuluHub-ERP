import { sql, type Kysely } from "kysely";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TipoDeMedio } from "../estados";
import type { CajaDb } from "./esquema";

/** El esperado de una línea (medio, cuenta) de la sesión: Σ exacta de sus movimientos, con lo que hace falta para mostrarla. */
export type EsperadoDeLinea = Readonly<{
  medioDePagoId: string;
  medioTipo: TipoDeMedio;
  medioNombre: string | null;
  cuentaDeCobroId: string | null;
  cuentaNombre: string | null;
  esperado: Importe;
}>;

/** Lo esperado por (medio, cuenta) de una sesión, con sus nombres. */
export async function esperadoPorLineaDeLaSesion(
  db: Kysely<CajaDb>,
  empresa: EmpresaId,
  sesionId: string,
): Promise<EsperadoDeLinea[]> {
  // Una caja CERRADA muestra lo que quedó en su arqueo: una corrección hecha después no lo cambia (0267). Abierta o contándose, lo que hay hoy.
  const sesion = await db
    .selectFrom("sesion_caja")
    .select("estado")
    .where("empresa_id", "=", empresa)
    .where("id", "=", sesionId)
    .executeTakeFirst();
  const fuente =
    sesion?.estado === "CERRADA"
      ? db
          .selectFrom("arqueo_caja")
          .select([
            "empresa_id",
            "sesion_id",
            "medio_de_pago_id",
            "cuenta_de_cobro_id",
            "esperado as importe",
          ])
      : db
          .selectFrom("importe_de_sesion_por_medio")
          .select(["empresa_id", "sesion_id", "medio_de_pago_id", "cuenta_de_cobro_id", "importe"]);
  const filas = await db
    .selectFrom(fuente.as("m"))
    .innerJoin("medio_de_pago as md", (unir) =>
      unir.onRef("md.id", "=", "m.medio_de_pago_id").onRef("md.empresa_id", "=", "m.empresa_id"),
    )
    .leftJoin("cuenta_de_cobro as cu", (unir) =>
      unir.onRef("cu.id", "=", "m.cuenta_de_cobro_id").onRef("cu.empresa_id", "=", "m.empresa_id"),
    )
    .select([
      "m.medio_de_pago_id as medio_de_pago_id",
      "md.tipo as medio_tipo",
      "md.nombre as medio_nombre",
      "m.cuenta_de_cobro_id as cuenta_de_cobro_id",
      "cu.nombre as cuenta_nombre",
      sql<string>`sum(m.importe)::text`.as("esperado"),
    ])
    .where("m.empresa_id", "=", empresa)
    .where("m.sesion_id", "=", sesionId)
    .groupBy(["m.medio_de_pago_id", "md.tipo", "md.nombre", "m.cuenta_de_cobro_id", "cu.nombre"])
    .orderBy("m.medio_de_pago_id")
    .orderBy("m.cuenta_de_cobro_id")
    .execute();
  return filas.map((fila) => ({
    medioDePagoId: fila.medio_de_pago_id,
    medioTipo: fila.medio_tipo,
    medioNombre: fila.medio_nombre,
    cuentaDeCobroId: fila.cuenta_de_cobro_id,
    cuentaNombre: fila.cuenta_nombre,
    esperado: importeDesdeTexto(ARS, fila.esperado),
  }));
}
