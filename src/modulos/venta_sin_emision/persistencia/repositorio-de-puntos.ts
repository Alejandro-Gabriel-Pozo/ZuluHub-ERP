import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

export type PuntoDeVentaExterno = Readonly<{
  id: string;
  emisorId: string;
  sucursalId: string;
  numero: number;
  estado: "ACTIVO" | "INACTIVO";
  claveDeIdempotencia: string;
  creadoPor: string;
  creadoEn: Date;
  desactivadoPor: string | null;
  desactivadoEn: Date | null;
  reactivadoPor: string | null;
  reactivadoEn: Date | null;
  version: number;
}>;

export type NumeroInicial = Readonly<{ tipo: string; numero: number }>;

export type AltaDePunto = Readonly<{
  emisorId: string;
  sucursalId: string;
  numero: number;
  claveDeIdempotencia: string;
  creadoPor: string;
}>;

/**
 * Los puntos de venta externos de la empresa (0154; una sucursal cada uno) y su número inicial por tipo. El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la tabla
 * (la clave de idempotencia, el id y el número ACTIVO por empresa y emisor): dos altas a la vez del mismo número dejan UN punto activo, y quien pierde no recibe fila. Desactivar y
 * reactivar escriben solo el estado y quién; la hora la fija la base y el disparador de transición cuida el rastro. Reactivar con el número ocupado por otro punto activo lo frena
 * la única parcial (`pve_numero_activo_uk`): sale como el error de persistencia tipado y el caso de uso lo traduce.
 */
export interface RepositorioDePuntosExternos {
  /** `undefined` si ya había un punto con esa clave o un punto ACTIVO con ese número (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDePunto): Promise<PuntoDeVentaExterno | undefined>;
  porClave(empresa: EmpresaId, clave: string): Promise<PuntoDeVentaExterno | null>;
  /** El punto ACTIVO de ese emisor con ese número (el que ocupa el número), si lo hay. */
  activoConNumero(
    empresa: EmpresaId,
    emisorId: string,
    numero: number,
  ): Promise<PuntoDeVentaExterno | null>;
  /** El punto, sin bloquearlo (cargar un comprobante no serializa a todos los que cargan en el mismo punto: la base lo toma `FOR SHARE` al insertar). */
  porId(empresa: EmpresaId, id: string): Promise<PuntoDeVentaExterno | null>;
  /** El punto tomado `FOR UPDATE`: desactivarlo y cargarle un comprobante a la vez se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<PuntoDeVentaExterno | null>;
  /** Todos, por número; los desactivados solo si se piden. */
  listar(empresa: EmpresaId, incluirDesactivados: boolean): Promise<readonly PuntoDeVentaExterno[]>;
  /** `null` si la versión ya no es la esperada. */
  desactivar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    persona: string,
  ): Promise<PuntoDeVentaExterno | null>;
  reactivar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    persona: string,
  ): Promise<PuntoDeVentaExterno | null>;
  /** Un número inicial por tipo (solo inserción en el alta). */
  insertarNumeroInicial(empresa: EmpresaId, puntoId: string, inicial: NumeroInicial): Promise<void>;
  numerosIniciales(empresa: EmpresaId, puntoId: string): Promise<readonly NumeroInicial[]>;
  /** El número inicial de un tipo tomado `FOR UPDATE` (corregirlo y cargar un comprobante a la vez se serializan por el disparador). */
  inicialBloqueado(
    empresa: EmpresaId,
    puntoId: string,
    tipo: string,
  ): Promise<NumeroInicial | null>;
  corregirNumeroInicial(
    empresa: EmpresaId,
    puntoId: string,
    tipo: string,
    numero: number,
  ): Promise<NumeroInicial | null>;
}

const COLUMNAS = [
  "id",
  "emisor_id",
  "sucursal_id",
  "numero",
  "estado",
  "clave_idempotencia",
  "creado_por",
  "creado_en",
  "desactivado_por",
  "desactivado_en",
  "reactivado_por",
  "reactivado_en",
  "version",
] as const;

type Fila = {
  id: string;
  emisor_id: string;
  sucursal_id: string;
  numero: number;
  estado: "ACTIVO" | "INACTIVO";
  clave_idempotencia: string;
  creado_por: string;
  creado_en: Date;
  desactivado_por: string | null;
  desactivado_en: Date | null;
  reactivado_por: string | null;
  reactivado_en: Date | null;
  version: number;
};

const aPunto = (f: Fila): PuntoDeVentaExterno => ({
  id: f.id,
  emisorId: f.emisor_id,
  sucursalId: f.sucursal_id,
  numero: f.numero,
  estado: f.estado,
  claveDeIdempotencia: f.clave_idempotencia,
  creadoPor: f.creado_por,
  creadoEn: f.creado_en,
  desactivadoPor: f.desactivado_por,
  desactivadoEn: f.desactivado_en,
  reactivadoPor: f.reactivado_por,
  reactivadoEn: f.reactivado_en,
  version: f.version,
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDePuntosExternos(
  db: Kysely<VentaSinEmisionDb>,
): RepositorioDePuntosExternos {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("punto_de_venta_externo").select(COLUMNAS).where("empresa_id", "=", empresa);
  async function cambiarEstado(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio:
      | { estado: "INACTIVO"; desactivado_por: string }
      | { estado: "ACTIVO"; reactivado_por: string },
  ) {
    const fila = await db
      .updateTable("punto_de_venta_externo")
      .set(cambio)
      .where("empresa_id", "=", empresa)
      .where("id", "=", id)
      .where("version", "=", versionEsperada)
      .returning(COLUMNAS)
      .executeTakeFirst();
    return fila === undefined ? null : aPunto(fila);
  }
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("punto_de_venta_externo")
        .values({
          empresa_id: empresa,
          emisor_id: alta.emisorId,
          sucursal_id: alta.sucursalId,
          numero: alta.numero,
          clave_idempotencia: alta.claveDeIdempotencia,
          creado_por: alta.creadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aPunto(fila);
    },
    async porClave(empresa, clave) {
      const fila = await base(empresa).where("clave_idempotencia", "=", clave).executeTakeFirst();
      return fila === undefined ? null : aPunto(fila);
    },
    async activoConNumero(empresa, emisorId, numero) {
      const fila = await base(empresa)
        .where("emisor_id", "=", emisorId)
        .where("numero", "=", numero)
        .where("estado", "=", "ACTIVO")
        .executeTakeFirst();
      return fila === undefined ? null : aPunto(fila);
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aPunto(fila);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aPunto(fila);
    },
    async listar(empresa, incluirDesactivados) {
      let consulta = base(empresa);
      if (!incluirDesactivados) consulta = consulta.where("estado", "=", "ACTIVO");
      return (await consulta.orderBy("numero").orderBy("id").execute()).map(aPunto);
    },
    desactivar: (empresa, id, versionEsperada, persona) =>
      cambiarEstado(empresa, id, versionEsperada, { estado: "INACTIVO", desactivado_por: persona }),
    reactivar: (empresa, id, versionEsperada, persona) =>
      cambiarEstado(empresa, id, versionEsperada, { estado: "ACTIVO", reactivado_por: persona }),
    async insertarNumeroInicial(empresa, puntoId, inicial) {
      await db
        .insertInto("numero_inicial_de_punto_externo")
        .values({
          empresa_id: empresa,
          punto_id: puntoId,
          tipo: inicial.tipo,
          numero: inicial.numero,
        })
        .execute();
    },
    async numerosIniciales(empresa, puntoId) {
      const filas = await db
        .selectFrom("numero_inicial_de_punto_externo")
        .select(["tipo", "numero"])
        .where("empresa_id", "=", empresa)
        .where("punto_id", "=", puntoId)
        .orderBy("tipo")
        .execute();
      return filas.map((f) => ({ tipo: f.tipo, numero: f.numero }));
    },
    async inicialBloqueado(empresa, puntoId, tipo) {
      const fila = await db
        .selectFrom("numero_inicial_de_punto_externo")
        .select(["tipo", "numero"])
        .where("empresa_id", "=", empresa)
        .where("punto_id", "=", puntoId)
        .where("tipo", "=", tipo)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : { tipo: fila.tipo, numero: fila.numero };
    },
    async corregirNumeroInicial(empresa, puntoId, tipo, numero) {
      const fila = await db
        .updateTable("numero_inicial_de_punto_externo")
        .set({ numero })
        .where("empresa_id", "=", empresa)
        .where("punto_id", "=", puntoId)
        .where("tipo", "=", tipo)
        .returning(["tipo", "numero"])
        .executeTakeFirst();
      return fila === undefined ? null : { tipo: fila.tipo, numero: fila.numero };
    },
  };
}
