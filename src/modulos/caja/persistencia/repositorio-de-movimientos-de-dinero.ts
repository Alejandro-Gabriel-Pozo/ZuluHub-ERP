import { sql, type Kysely } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  personaId,
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { esUuid } from "../dominio/identificadores";
import type {
  CategoriaDeSalida,
  SentidoDeMovimientoDeDinero,
} from "../dominio/movimiento-de-dinero";
import type { OrigenDevoluble } from "../dominio/devolucion";
import type { CajaDb } from "./esquema";

/** Un movimiento de dinero por alta. Lo que el sentido no admite va `null` (la base lo repite en `movimiento_de_dinero_forma_ck`). */
export type MovimientoDeDineroNuevo = Readonly<{
  empresa: EmpresaId;
  sucursalId: SucursalId;
  sesionId: string;
  sentido: SentidoDeMovimientoDeDinero;
  importe: Importe;
  categoria: CategoriaDeSalida | null;
  concepto: string | null;
  motivo: string | null;
  terceroNombre: string | null;
  terceroPersonaId: string | null;
  referencia: string | null;
  devuelveA: string | null;
  /** La cobranza que devuelve (0114), con el pedido de devolución que agrupa sus líneas; `null` fuera de una devolución de cobranza. */
  devuelveOrigen?: Readonly<{ tipo: OrigenDevoluble; id: string; devolucionId: string }> | null;
  /** El egreso manual de la salida; `null` en la entrada (sus movimientos son los cobros con origen del acto). */
  movimientoId: string | null;
  /** El rubro de gasto de la salida (0134): solo gasto menor y «otro»; ausente o `null` en lo demás. La base repite la regla. */
  rubroId?: string | null | undefined;
  /** La sucursal a la que se imputa el gasto (0134); ausente o `null` = la de la caja. Solo con rubro. */
  sucursalImputadaId?: string | null | undefined;
  claveDeIdempotencia: string;
  huella: string;
  registradoEn: Date;
  registradoPor: PersonaId;
}>;

/**
 * Una salida de dinero con rubro tal como la ve Compras para marcarla contra un gasto (GS-MARCA): sin el nombre del tercero ni la referencia. `sucursalId` es la sucursal a la que se IMPUTA (la imputada o, si no hay, la
 * de la caja); `anulada`: su egreso tiene una anulación espejo (la misma regla que el tope de devoluciones).
 */
export type SalidaConRubro = Readonly<{
  id: string;
  sucursalId: SucursalId;
  importe: Importe;
  fechaNegocio: FechaCivil;
  categoria: CategoriaDeSalida;
  rubroId: string;
  motivo: string;
  anulada: boolean;
}>;

export type MovimientoDeDineroGuardado = Readonly<{
  id: string;
  sucursalId: SucursalId;
  sesionId: string;
  sentido: SentidoDeMovimientoDeDinero;
  importe: Importe;
  categoria: CategoriaDeSalida | null;
  concepto: string | null;
  motivo: string | null;
  terceroNombre: string | null;
  terceroPersonaId: string | null;
  referencia: string | null;
  devuelveA: string | null;
  devuelveOrigen: Readonly<{ tipo: OrigenDevoluble; id: string; devolucionId: string }> | null;
  movimientoId: string | null;
  /** El rubro de gasto (0134); `null` en lo anterior a la migración y en las salidas que no lo llevan. */
  rubroId: string | null;
  /** La sucursal imputada (0134); `null` = la sucursal de la caja. */
  sucursalImputadaId: string | null;
  claveDeIdempotencia: string;
  huella: string;
  registradoEn: Date;
  registradoPor: PersonaId;
}>;

/**
 * Persistencia del acto «movimiento de dinero» (0091): solo inserción (disparadores de la base, también para el dueño). Sin caso de uso todavía
 * (PR-S2, PR-E1, PR-D1). La base repite todas las reglas (sesión abierta, egreso, tope de devoluciones, cuadre de la entrada).
 */
export interface RepositorioDeMovimientosDeDinero {
  /** Alta del acto; devuelve el id que genera la base. Una clave repetida choca con `movimiento_de_dinero_clave_uk`. */
  insertar(nuevo: MovimientoDeDineroNuevo): Promise<string>;
  /** El acto hecho con esa clave de idempotencia, si hay. */
  porClave(empresa: EmpresaId, clave: string): Promise<MovimientoDeDineroGuardado | null>;
  obtener(empresa: EmpresaId, id: string): Promise<MovimientoDeDineroGuardado | null>;
  /** Los actos de la jornada de una sucursal (la fecha de negocio de su sesión), por orden de registro. Solo lectura. */
  deLaJornada(
    empresa: EmpresaId,
    sucursal: SucursalId,
    fecha: FechaCivil,
  ): Promise<MovimientoDeDineroGuardado[]>;
  /** Lo ya devuelto de una entrada: Σ de sus devoluciones vigentes (las que no se anularon el mismo día). */
  devueltoDe(empresa: EmpresaId, entradaId: string): Promise<Importe>;
  /** El acto que apunta a ese egreso de caja (a lo sumo uno: `movimiento_de_dinero_movimiento_uk`), si hay. Solo lectura. */
  delMovimiento(
    empresa: EmpresaId,
    movimientoId: string,
  ): Promise<MovimientoDeDineroGuardado | null>;
  /** Las líneas (actos) de un pedido de devolución, por orden de registro. Vacío si no existe en la empresa. Solo lectura. */
  deLaDevolucion(empresa: EmpresaId, devolucionId: string): Promise<MovimientoDeDineroGuardado[]>;
  /**
   * Todas las líneas de devolución que citan un origen (una cobranza), vigentes y anuladas, por orden de registro. `anulada`: su egreso tiene una anulación espejo (la misma regla
   * que el tope de la base). Solo lectura, con la empresa en el filtro.
   */
  deDevolucionesDeOrigen(
    empresa: EmpresaId,
    tipo: OrigenDevoluble,
    id: string,
  ): Promise<Array<MovimientoDeDineroGuardado & Readonly<{ anulada: boolean }>>>;
  /** Lo ya devuelto de una cobranza: Σ de sus devoluciones vigentes (las que no tienen su egreso anulado). */
  devueltoDeOrigen(empresa: EmpresaId, tipo: OrigenDevoluble, id: string): Promise<Importe>;
  /** Lo que queda por devolver de un origen (una entrada de dinero o una cobranza de ticket): la función de la base, la regla única del tope. */
  devolvibleDeOrigen(empresa: EmpresaId, tipo: string, id: string): Promise<Importe>;
  /**
   * Las salidas con rubro, NO anuladas, de ese importe exacto, imputadas a una de esas sucursales y con la fecha de negocio de su sesión a lo sumo `dias` antes o después de `fecha`, de la más reciente a la más antigua
   * (hasta `limite`). Solo lectura, con la empresa en el filtro. Si hay muchas, `limite` corta: Compras no ofrece más que eso.
   */
  salidasConRubroParaMarcar(
    empresa: EmpresaId,
    filtro: Readonly<{
      importe: Importe;
      sucursales: readonly SucursalId[];
      fecha: FechaCivil;
      dias: number;
      limite: number;
    }>,
  ): Promise<SalidaConRubro[]>;
  /** Una salida con rubro por su id (anulada o no); `null` si no existe, es de otra empresa o no es una salida con rubro. Solo lectura. */
  salidaConRubro(empresa: EmpresaId, id: string): Promise<SalidaConRubro | null>;
}

type FilaDeSalidaConRubro = Readonly<{
  id: string;
  sucursal: string;
  importe: string;
  fecha_negocio: string;
  categoria: CategoriaDeSalida;
  rubro_id: string;
  motivo: string;
  anulada: boolean;
}>;

const aSalidaConRubro = (f: FilaDeSalidaConRubro): SalidaConRubro => ({
  id: f.id,
  sucursalId: sucursalId(f.sucursal),
  importe: importeDesdeTexto(ARS, f.importe),
  fechaNegocio: f.fecha_negocio as FechaCivil,
  categoria: f.categoria,
  rubroId: f.rubro_id,
  motivo: f.motivo,
  anulada: f.anulada,
});

type Fila = Readonly<{
  id: string;
  sucursal_id: string;
  sesion_id: string;
  sentido: SentidoDeMovimientoDeDinero;
  importe: string;
  categoria: CategoriaDeSalida | null;
  concepto: string | null;
  motivo: string | null;
  tercero_nombre: string | null;
  tercero_persona_id: string | null;
  referencia: string | null;
  devuelve_a: string | null;
  devuelve_origen_tipo: OrigenDevoluble | null;
  devuelve_origen_id: string | null;
  devolucion_id: string | null;
  movimiento_id: string | null;
  rubro_id: string | null;
  sucursal_imputada_id: string | null;
  clave: string;
  huella: string;
  registrado_en: Date;
  registrado_por: string;
}>;

const aGuardado = (f: Fila): MovimientoDeDineroGuardado => ({
  id: f.id,
  sucursalId: sucursalId(f.sucursal_id),
  sesionId: f.sesion_id,
  sentido: f.sentido,
  importe: importeDesdeTexto(ARS, f.importe),
  categoria: f.categoria,
  concepto: f.concepto,
  motivo: f.motivo,
  terceroNombre: f.tercero_nombre,
  terceroPersonaId: f.tercero_persona_id,
  referencia: f.referencia,
  devuelveA: f.devuelve_a,
  devuelveOrigen:
    f.devuelve_origen_tipo === null
      ? null
      : {
          tipo: f.devuelve_origen_tipo,
          id: f.devuelve_origen_id as string,
          devolucionId: f.devolucion_id as string,
        },
  movimientoId: f.movimiento_id,
  rubroId: f.rubro_id,
  sucursalImputadaId: f.sucursal_imputada_id,
  claveDeIdempotencia: f.clave,
  huella: f.huella,
  registradoEn: f.registrado_en,
  registradoPor: personaId(f.registrado_por),
});

export function crearRepositorioDeMovimientosDeDinero(
  db: Kysely<CajaDb>,
): RepositorioDeMovimientosDeDinero {
  const columnas = [
    "d.id as id",
    "d.sucursal_id as sucursal_id",
    "d.sesion_id as sesion_id",
    "d.sentido as sentido",
    sql<string>`d.importe::text`.as("importe"),
    "d.categoria as categoria",
    "d.concepto as concepto",
    "d.motivo as motivo",
    "d.tercero_nombre as tercero_nombre",
    "d.tercero_persona_id as tercero_persona_id",
    "d.referencia as referencia",
    "d.devuelve_a as devuelve_a",
    "d.devuelve_origen_tipo as devuelve_origen_tipo",
    "d.devuelve_origen_id as devuelve_origen_id",
    "d.devolucion_id as devolucion_id",
    "d.movimiento_id as movimiento_id",
    "d.rubro_id as rubro_id",
    "d.sucursal_imputada_id as sucursal_imputada_id",
    "d.clave as clave",
    "d.huella as huella",
    "d.registrado_en as registrado_en",
    "d.registrado_por as registrado_por",
  ] as const;

  return {
    async insertar(nuevo) {
      const fila = await db
        .insertInto("movimiento_de_dinero")
        .values({
          empresa_id: nuevo.empresa,
          sucursal_id: nuevo.sucursalId,
          sesion_id: nuevo.sesionId,
          sentido: nuevo.sentido,
          importe: importeATexto(nuevo.importe),
          categoria: nuevo.categoria,
          concepto: nuevo.concepto,
          motivo: nuevo.motivo,
          tercero_nombre: nuevo.terceroNombre,
          tercero_persona_id: nuevo.terceroPersonaId,
          referencia: nuevo.referencia,
          devuelve_a: nuevo.devuelveA,
          devuelve_origen_tipo: nuevo.devuelveOrigen?.tipo ?? null,
          devuelve_origen_id: nuevo.devuelveOrigen?.id ?? null,
          devolucion_id: nuevo.devuelveOrigen?.devolucionId ?? null,
          movimiento_id: nuevo.movimientoId,
          rubro_id: nuevo.rubroId ?? null,
          sucursal_imputada_id: nuevo.sucursalImputadaId ?? null,
          clave: nuevo.claveDeIdempotencia,
          huella: nuevo.huella,
          registrado_en: nuevo.registradoEn,
          registrado_por: nuevo.registradoPor,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },

    async porClave(empresa, clave) {
      const fila = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(columnas)
        .where("d.empresa_id", "=", empresa)
        .where("d.clave", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aGuardado(fila);
    },

    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(columnas)
        .where("d.empresa_id", "=", empresa)
        .where("d.id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aGuardado(fila);
    },

    async deLaJornada(empresa, sucursal, fecha) {
      const filas = await db
        .selectFrom("movimiento_de_dinero as d")
        .innerJoin("sesion_caja as s", (unir) =>
          unir.onRef("s.id", "=", "d.sesion_id").onRef("s.empresa_id", "=", "d.empresa_id"),
        )
        .select(columnas)
        .where("d.empresa_id", "=", empresa)
        .where("d.sucursal_id", "=", sucursal)
        .where(sql<boolean>`s.fecha_negocio = ${fecha}::date`)
        .orderBy("d.registrado_en")
        .orderBy("d.id")
        .execute();
      return filas.map(aGuardado);
    },

    async devueltoDe(empresa, entradaId) {
      if (!esUuid(entradaId)) return importeDesdeTexto(ARS, "0.00");
      const fila = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(sql<string>`coalesce(sum(d.importe), 0)::text`.as("total"))
        .where("d.empresa_id", "=", empresa)
        .where("d.devuelve_a", "=", entradaId)
        // Vigente = su egreso no tiene una anulación espejo (misma regla que `movimiento_de_dinero_devolvible` en la base).
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("movimiento_caja as a")
                .select("a.id")
                .whereRef("a.empresa_id", "=", "d.empresa_id")
                .whereRef("a.anula_a", "=", "d.movimiento_id")
                .where("a.clase", "=", "ANULACION"),
            ),
          ),
        )
        .executeTakeFirstOrThrow();
      return importeDesdeTexto(ARS, fila.total);
    },

    async delMovimiento(empresa, movimientoId) {
      if (!esUuid(movimientoId)) return null;
      const fila = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(columnas)
        .where("d.empresa_id", "=", empresa)
        .where("d.movimiento_id", "=", movimientoId)
        .executeTakeFirst();
      return fila === undefined ? null : aGuardado(fila);
    },

    async deLaDevolucion(empresa, devolucionId) {
      if (!esUuid(devolucionId)) return [];
      const filas = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(columnas)
        .where("d.empresa_id", "=", empresa)
        .where("d.devolucion_id", "=", devolucionId)
        .orderBy("d.registrado_en")
        .orderBy("d.id")
        .execute();
      return filas.map(aGuardado);
    },

    async deDevolucionesDeOrigen(empresa, tipo, id) {
      if (!esUuid(id)) return [];
      const filas = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(columnas)
        .select((eb) =>
          eb
            .exists(
              eb
                .selectFrom("movimiento_caja as a")
                .select("a.id")
                .whereRef("a.empresa_id", "=", "d.empresa_id")
                .whereRef("a.anula_a", "=", "d.movimiento_id")
                .where("a.clase", "=", "ANULACION"),
            )
            .as("anulada"),
        )
        .where("d.empresa_id", "=", empresa)
        .where("d.devuelve_origen_tipo", "=", tipo)
        .where("d.devuelve_origen_id", "=", id)
        .where("d.devolucion_id", "is not", null)
        .orderBy("d.registrado_en")
        .orderBy("d.id")
        .execute();
      return filas.map((f) => ({ ...aGuardado(f), anulada: f.anulada === true }));
    },

    async devueltoDeOrigen(empresa, tipo, id) {
      if (!esUuid(id)) return importeDesdeTexto(ARS, "0.00");
      const fila = await db
        .selectFrom("movimiento_de_dinero as d")
        .select(sql<string>`coalesce(sum(d.importe), 0)::text`.as("total"))
        .where("d.empresa_id", "=", empresa)
        .where("d.devuelve_origen_tipo", "=", tipo)
        .where("d.devuelve_origen_id", "=", id)
        // Vigente = su egreso no tiene una anulación espejo (la misma regla que `movimiento_de_dinero_devolvible_de_origen` en la base).
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("movimiento_caja as a")
                .select("a.id")
                .whereRef("a.empresa_id", "=", "d.empresa_id")
                .whereRef("a.anula_a", "=", "d.movimiento_id")
                .where("a.clase", "=", "ANULACION"),
            ),
          ),
        )
        .executeTakeFirstOrThrow();
      return importeDesdeTexto(ARS, fila.total);
    },

    async salidasConRubroParaMarcar(empresa, filtro) {
      if (filtro.sucursales.length === 0) return [];
      const { rows } = await sql<FilaDeSalidaConRubro>`
        select d.id, coalesce(d.sucursal_imputada_id, d.sucursal_id) as sucursal, d.importe::text as importe, s.fecha_negocio::text as fecha_negocio,
               d.categoria, d.rubro_id, d.motivo, false as anulada
          from movimiento_de_dinero d
          join sesion_caja s on s.id = d.sesion_id and s.empresa_id = d.empresa_id
         where d.empresa_id = ${empresa}::uuid and d.sentido = 'SALIDA' and d.rubro_id is not null
           and d.importe = ${importeATexto(filtro.importe)}::numeric
           and coalesce(d.sucursal_imputada_id, d.sucursal_id) = any(${[...filtro.sucursales]}::uuid[])
           and s.fecha_negocio between (${filtro.fecha}::date - ${filtro.dias}::int) and (${filtro.fecha}::date + ${filtro.dias}::int)
           and not exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION')
         order by s.fecha_negocio desc, d.id
         limit ${filtro.limite}`.execute(db);
      return rows.map(aSalidaConRubro);
    },

    async salidaConRubro(empresa, id) {
      if (!esUuid(id)) return null;
      const { rows } = await sql<FilaDeSalidaConRubro>`
        select d.id, coalesce(d.sucursal_imputada_id, d.sucursal_id) as sucursal, d.importe::text as importe, s.fecha_negocio::text as fecha_negocio,
               d.categoria, d.rubro_id, d.motivo,
               exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION') as anulada
          from movimiento_de_dinero d
          join sesion_caja s on s.id = d.sesion_id and s.empresa_id = d.empresa_id
         where d.empresa_id = ${empresa}::uuid and d.id = ${id}::uuid and d.sentido = 'SALIDA' and d.rubro_id is not null`.execute(
        db,
      );
      const fila = rows[0];
      return fila === undefined ? null : aSalidaConRubro(fila);
    },

    async devolvibleDeOrigen(empresa, tipo, id) {
      if (!esUuid(id)) return importeDesdeTexto(ARS, "0.00");
      const { rows } = await sql<{ total: string }>`
        select public.movimiento_de_dinero_devolvible_de_origen(${empresa}::uuid, ${tipo}::text, ${id}::uuid)::numeric(18,2)::text as total`.execute(
        db,
      );
      return importeDesdeTexto(ARS, rows[0]?.total ?? "0.00");
    },
  };
}
