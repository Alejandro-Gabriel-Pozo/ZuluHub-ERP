import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { esUuid } from "./filas";
import type { ProduccionDb } from "./esquema";
import type { ConciliacionGuardada } from "./modelo";

export type AltaDeConciliacion = Readonly<{
  ordenId: string;
  productoId: string;
  articuloId: string;
  composicionId: string;
  depositoId: string;
  unidadId: string;
  /** Texto decimal exacto, mayor que cero: la foto del saldo leído bajo la cerradura. */
  saldoTeorico: string;
  respuesta: "CONTADO" | "NO_SE";
  cantidadContada: string | null;
  diferencia: string | null;
  estado: "CONCILIADA" | "PENDIENTE";
  movimientoId: string | null;
  registradaPor: PersonaId;
  registradaEn: Date;
}>;

/**
 * Las conciliaciones de tanda (0145, PRO-1): una por orden, de solo inserción. Todo el SQL va con la empresa del contexto; ningún método actualiza ni borra (la base lo impide aunque se intente). Una segunda conciliación de la misma orden
 * la rechaza la base (`conciliacion_orden_uk`): el caso de uso consulta antes y el único cierra la carrera.
 */
export interface RepositorioDeConciliaciones {
  porOrden(empresa: EmpresaId, ordenId: string): Promise<ConciliacionGuardada | null>;
  insertar(empresa: EmpresaId, alta: AltaDeConciliacion): Promise<ConciliacionGuardada>;
}

type Fila = {
  id: string;
  orden_id: string;
  producto_id: string;
  articulo_id: string;
  composicion_id: string;
  deposito_id: string;
  unidad_id: string;
  saldo_teorico: string;
  respuesta: string;
  cantidad_contada: string | null;
  diferencia: string | null;
  estado: string;
  movimiento_id: string | null;
  registrada_por: string;
  registrada_en: Date;
};

const COLUMNAS = sql`c.id, c.orden_id, c.producto_id, c.articulo_id, c.composicion_id, c.deposito_id, c.unidad_id,
  c.saldo_teorico::text as saldo_teorico, c.respuesta, c.cantidad_contada::text as cantidad_contada, c.diferencia::text as diferencia,
  c.estado, c.movimiento_id, c.registrada_por, c.registrada_en`;

function aConciliacion(f: Fila): ConciliacionGuardada {
  if (f.respuesta !== "CONTADO" && f.respuesta !== "NO_SE")
    throw new RangeError(`producción: respuesta de conciliación desconocida «${f.respuesta}»`);
  if (f.estado !== "CONCILIADA" && f.estado !== "PENDIENTE")
    throw new RangeError(`producción: estado de conciliación desconocido «${f.estado}»`);
  return {
    id: f.id,
    ordenId: f.orden_id,
    productoId: f.producto_id,
    articuloId: f.articulo_id,
    composicionId: f.composicion_id,
    depositoId: f.deposito_id,
    unidadId: f.unidad_id,
    saldoTeorico: f.saldo_teorico,
    respuesta: f.respuesta,
    cantidadContada: f.cantidad_contada,
    diferencia: f.diferencia,
    estado: f.estado,
    movimientoId: f.movimiento_id,
    registradaPor: f.registrada_por,
    registradaEn: f.registrada_en,
  };
}

export function crearRepositorioDeConciliaciones(
  db: Kysely<ProduccionDb>,
): RepositorioDeConciliaciones {
  const leer = async (empresa: EmpresaId, ordenId: string) => {
    if (!esUuid(ordenId)) return null;
    const { rows } = await sql<Fila>`
      select ${COLUMNAS} from conciliacion_de_tanda c
       where c.empresa_id = ${empresa} and c.orden_id = ${ordenId}`.execute(db);
    return rows[0] === undefined ? null : aConciliacion(rows[0]);
  };
  return {
    porOrden: leer,
    async insertar(empresa, alta) {
      await sql`
        insert into conciliacion_de_tanda (empresa_id, orden_id, producto_id, articulo_id, composicion_id, deposito_id, unidad_id, saldo_teorico,
                                           respuesta, cantidad_contada, diferencia, estado, movimiento_id, registrada_por, registrada_en)
        values (${empresa}, ${alta.ordenId}, ${alta.productoId}, ${alta.articuloId}, ${alta.composicionId}, ${alta.depositoId}, ${alta.unidadId},
                ${alta.saldoTeorico}, ${alta.respuesta}, ${alta.cantidadContada}, ${alta.diferencia}, ${alta.estado}, ${alta.movimientoId},
                ${alta.registradaPor}, ${alta.registradaEn})`.execute(db);
      const guardada = await leer(empresa, alta.ordenId);
      if (guardada === null) throw new Error("la conciliación recién escrita no es visible");
      return guardada;
    },
  };
}
