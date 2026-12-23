import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Contenido, Renglon, Seccion } from "../dominio/contenido";
import type { EstadoDePresupuesto } from "../dominio/estados";
import type { PresupuestosDb } from "./esquema";

export type Presupuesto = Readonly<{
  id: string;
  sucursalId: string;
  numero: number;
  parteId: string;
  modoDePrecio: string;
  total: string;
  validezHasta: string;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicioDesde: string | null;
  servicioHasta: string | null;
  estado: EstadoDePresupuesto;
  revision: number;
  version: number;
  huella: string;
  reemplazaA: string | null;
  motivoDeRechazo: string | null;
  motivoDeAnulacion: string | null;
  /** Si se envió, y entonces tiene su PDF firmado (uno contestado desde borrador no). */
  enviado: boolean;
}>;

/** Las secciones y los renglones de UNA revisión, en el orden en que se imprimen. No cambian nunca: editar escribe otra revisión. */
export type Detalle = Readonly<{
  secciones: readonly Seccion[];
  renglones: readonly Renglon[];
}>;

export type AltaDePresupuesto = Readonly<{
  id: string;
  sucursalId: string;
  numero: number;
  huella: string;
  reemplazaA: string | null;
  creadoPor: string;
  ahora: Date;
  contenido: Contenido;
}>;

export type CambioDeEstado =
  /** Solo con su emisión ya escrita en la misma transacción (la base lo exige, 0224). */
  | Readonly<{ estado: "ENVIADO"; persona: string; ahora: Date }>
  | Readonly<{ estado: "ANULADO"; motivo: string; persona: string; ahora: Date }>
  | Readonly<{
      estado: "ACEPTADO" | "RECHAZADO";
      /** Verdadero solo al aceptar uno pasado su último día de validez. */
      aceptadoVencido: boolean;
      motivo: string | null;
      persona: string;
      ahora: Date;
    }>;

export type FiltroDePresupuestos = Readonly<{
  /** `null`: sin filtro. Vacía: ninguna sucursal (no se ve nada). */
  sucursales: readonly string[] | null;
  estado: EstadoDePresupuesto | null;
  antesDeNumero: number | null;
  limite: number;
}>;

export interface RepositorioDePresupuestos {
  porId(empresa: EmpresaId, id: string): Promise<Presupuesto | null>;
  /** La fila tomada `FOR UPDATE`: toda escritura sobre un presupuesto se serializa acá. */
  bloquear(empresa: EmpresaId, id: string): Promise<Presupuesto | null>;
  listar(empresa: EmpresaId, filtro: FiltroDePresupuestos): Promise<readonly Presupuesto[]>;
  detalle(empresa: EmpresaId, id: string, revision: number): Promise<Detalle>;
  /** El nombre (y nada más) de las partes de la empresa: lo que muestran la lista y el detalle. */
  nombresDeClientes(
    empresa: EmpresaId,
    parteIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
  /** ¿La parte es un cliente ACTIVO de la empresa? La fila queda tomada en modo compartido hasta el fin de la transacción. */
  esCliente(empresa: EmpresaId, parteId: string): Promise<boolean>;
  /** El número siguiente de la empresa. La fila del contador queda bloqueada: dos altas a la vez se turnan, y si la transacción no se confirma el número no se consume. */
  tomarNumero(empresa: EmpresaId): Promise<number>;
  /** `false`: ya había una fila con ese id (no escribió nada del presupuesto). */
  insertar(empresa: EmpresaId, alta: AltaDePresupuesto): Promise<boolean>;
  /** Las secciones y los renglones de una revisión (van después del encabezado, en la misma transacción). */
  insertarDetalle(
    empresa: EmpresaId,
    destino: Readonly<{ id: string; sucursalId: string; revision: number }>,
    detalle: Detalle,
  ): Promise<void>;
  /** Escribe el encabezado de una revisión nueva si la versión sigue siendo `version`. `null`: otro lo cambió. */
  editar(
    empresa: EmpresaId,
    actual: Readonly<{ id: string; version: number; revision: number }>,
    contenido: Contenido,
  ): Promise<Presupuesto | null>;
  cambiarEstado(
    empresa: EmpresaId,
    actual: Readonly<{ id: string; version: number }>,
    cambio: CambioDeEstado,
  ): Promise<Presupuesto | null>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "numero",
  "parte_id",
  "modo_de_precio",
  sql<string>`total::text`.as("total"),
  sql<string>`validez_hasta::text`.as("validez_hasta"),
  "titulo",
  "subtitulo",
  "destinatario",
  sql<string | null>`servicio_desde::text`.as("servicio_desde"),
  sql<string | null>`servicio_hasta::text`.as("servicio_hasta"),
  "estado",
  "revision",
  "version",
  "huella",
  "reemplaza_a",
  "motivo_de_rechazo",
  "motivo_de_anulacion",
  "enviado_en",
] as const;

type Fila = {
  id: string;
  sucursal_id: string;
  numero: number;
  parte_id: string;
  modo_de_precio: string;
  total: string;
  validez_hasta: string;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicio_desde: string | null;
  servicio_hasta: string | null;
  estado: string;
  revision: number;
  version: number;
  huella: string;
  reemplaza_a: string | null;
  motivo_de_rechazo: string | null;
  motivo_de_anulacion: string | null;
  enviado_en: Date | null;
};

const aPresupuesto = (f: Fila): Presupuesto => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  numero: f.numero,
  parteId: f.parte_id,
  modoDePrecio: f.modo_de_precio,
  total: f.total,
  validezHasta: f.validez_hasta,
  titulo: f.titulo,
  subtitulo: f.subtitulo,
  destinatario: f.destinatario,
  servicioDesde: f.servicio_desde,
  servicioHasta: f.servicio_hasta,
  // La base solo admite los estados de la lista (CHECK); el tipo lo refleja.
  estado: f.estado as EstadoDePresupuesto,
  revision: f.revision,
  version: f.version,
  huella: f.huella,
  reemplazaA: f.reemplaza_a,
  motivoDeRechazo: f.motivo_de_rechazo,
  motivoDeAnulacion: f.motivo_de_anulacion,
  enviado: f.enviado_en !== null,
});

const encabezadoDe = (c: Contenido) => ({
  parte_id: c.parteId,
  modo_de_precio: c.modoDePrecio,
  total: c.total,
  validez_hasta: c.validezHasta,
  titulo: c.titulo,
  subtitulo: c.subtitulo,
  destinatario: c.destinatario,
  servicio_desde: c.servicioDesde,
  servicio_hasta: c.servicioHasta,
});

export function crearRepositorioDePresupuestos(
  db: Kysely<PresupuestosDb>,
): RepositorioDePresupuestos {
  const deLaEmpresa = (empresa: EmpresaId) =>
    db.selectFrom("presupuesto").select(COLUMNAS).where("empresa_id", "=", empresa);
  return {
    async porId(empresa, id) {
      const fila = await deLaEmpresa(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aPresupuesto(fila);
    },

    async bloquear(empresa, id) {
      const fila = await deLaEmpresa(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aPresupuesto(fila);
    },

    async listar(empresa, filtro) {
      if (filtro.sucursales?.length === 0) return [];
      let consulta = deLaEmpresa(empresa);
      if (filtro.sucursales !== null) {
        consulta = consulta.where("sucursal_id", "in", filtro.sucursales);
      }
      if (filtro.estado !== null) consulta = consulta.where("estado", "=", filtro.estado);
      if (filtro.antesDeNumero !== null) {
        consulta = consulta.where("numero", "<", filtro.antesDeNumero);
      }
      const filas = await consulta.orderBy("numero", "desc").limit(filtro.limite).execute();
      return filas.map(aPresupuesto);
    },

    async detalle(empresa, id, revision) {
      const secciones = await db
        .selectFrom("presupuesto_seccion")
        .select(["titulo", "descripcion"])
        .where("empresa_id", "=", empresa)
        .where("presupuesto_id", "=", id)
        .where("revision", "=", revision)
        .orderBy("posicion")
        .execute();
      const renglones = await db
        .selectFrom("presupuesto_renglon")
        .select([
          "seccion_posicion",
          sql<string | null>`fecha::text`.as("fecha"),
          "descripcion",
          sql<string>`trim_scale(cantidad)::text`.as("cantidad"),
          sql<string>`trim_scale(precio_unitario)::text`.as("precio_unitario"),
          sql<string | null>`trim_scale(descuento)::text`.as("descuento"),
          "alicuota",
          "unidad",
          "codigo",
          sql<string>`importe::text`.as("importe"),
        ])
        .where("empresa_id", "=", empresa)
        .where("presupuesto_id", "=", id)
        .where("revision", "=", revision)
        .orderBy("posicion")
        .execute();
      return {
        secciones,
        renglones: renglones.map((r) => ({
          seccion: r.seccion_posicion,
          fecha: r.fecha as Renglon["fecha"],
          descripcion: r.descripcion,
          cantidad: r.cantidad,
          precioUnitario: r.precio_unitario,
          descuento: r.descuento,
          alicuota: r.alicuota as Renglon["alicuota"],
          unidad: r.unidad,
          codigo: r.codigo,
          importe: r.importe,
        })),
      };
    },

    async nombresDeClientes(empresa, parteIds) {
      if (parteIds.length === 0) return new Map();
      const filas = await db
        .selectFrom("parte")
        .select(["id", "nombre"])
        .where("empresa_id", "=", empresa)
        .where("id", "in", [...parteIds])
        .execute();
      return new Map(filas.map((f) => [f.id, f.nombre]));
    },

    async esCliente(empresa, parteId) {
      const fila = await db
        .selectFrom("parte_rol")
        .select("parte_id")
        .where("empresa_id", "=", empresa)
        .where("parte_id", "=", parteId)
        .where("rol", "=", "CUSTOMER")
        .where("activo", "=", true)
        .forShare()
        .executeTakeFirst();
      return fila !== undefined;
    },

    async tomarNumero(empresa) {
      await db
        .insertInto("contador_de_presupuesto")
        .values({ empresa_id: empresa, ultimo: 0 })
        .onConflict((c) => c.column("empresa_id").doNothing())
        .execute();
      const fila = await db
        .updateTable("contador_de_presupuesto")
        .set((e) => ({ ultimo: e("ultimo", "+", 1) }))
        .where("empresa_id", "=", empresa)
        .returning("ultimo")
        .executeTakeFirstOrThrow();
      return fila.ultimo;
    },

    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("presupuesto")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          numero: alta.numero,
          ...encabezadoDe(alta.contenido),
          huella: alta.huella,
          reemplaza_a: alta.reemplazaA,
          creado_por: alta.creadoPor,
          dado_de_alta_en: alta.ahora,
        })
        .onConflict((c) => c.column("id").doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },

    async insertarDetalle(empresa, destino, detalle) {
      const clave = { empresa_id: empresa, presupuesto_id: destino.id, revision: destino.revision };
      await db
        .insertInto("presupuesto_seccion")
        .values(
          detalle.secciones.map((s, i) => ({
            ...clave,
            posicion: i + 1,
            titulo: s.titulo,
            descripcion: s.descripcion,
          })),
        )
        .execute();
      await db
        .insertInto("presupuesto_renglon")
        .values(
          detalle.renglones.map((r, i) => ({
            ...clave,
            sucursal_id: destino.sucursalId,
            posicion: i + 1,
            seccion_posicion: r.seccion,
            fecha: r.fecha,
            origen: "LIBRE",
            descripcion: r.descripcion,
            cantidad: r.cantidad,
            precio_unitario: r.precioUnitario,
            descuento: r.descuento,
            alicuota: r.alicuota,
            unidad: r.unidad,
            codigo: r.codigo,
            importe: r.importe,
          })),
        )
        .execute();
    },

    async editar(empresa, actual, contenido) {
      const fila = await db
        .updateTable("presupuesto")
        .set({
          ...encabezadoDe(contenido),
          revision: actual.revision + 1,
          version: actual.version + 1,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", actual.id)
        .where("version", "=", actual.version)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aPresupuesto(fila);
    },

    async cambiarEstado(empresa, actual, cambio) {
      const marcas =
        cambio.estado === "ENVIADO"
          ? { enviado_por: cambio.persona, enviado_en: cambio.ahora }
          : cambio.estado === "ANULADO"
            ? {
                anulado_por: cambio.persona,
                anulado_en: cambio.ahora,
                motivo_de_anulacion: cambio.motivo,
              }
            : {
                aceptado_vencido: cambio.aceptadoVencido,
                respondido_por: cambio.persona,
                respondido_en: cambio.ahora,
                motivo_de_rechazo: cambio.motivo,
              };
      const fila = await db
        .updateTable("presupuesto")
        .set({ estado: cambio.estado, version: actual.version + 1, ...marcas })
        .where("empresa_id", "=", empresa)
        .where("id", "=", actual.id)
        .where("version", "=", actual.version)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aPresupuesto(fila);
    },
  };
}
