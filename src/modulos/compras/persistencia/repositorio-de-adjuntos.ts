import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/** Lo que adjunto de Compras se cuelga: una factura (o gasto) o un pago a proveedor. Exactamente uno de los dos. */
export type ObjetivoDeAdjunto =
  Readonly<{ tipo: "COMPROBANTE"; id: string }> | Readonly<{ tipo: "PAGO"; id: string }>;

export type SubidaGuardada = Readonly<{
  id: string;
  objetivo: ObjetivoDeAdjunto;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  huellaSha256: string;
  clavePendiente: string;
  claveDeIdempotencia: string;
  creadaPor: string;
  creadaEn: Date;
}>;

export type AdjuntoGuardado = Readonly<{
  id: string;
  /** La subida de la que nació (solo el original; el espejo no la lleva). */
  subidaId: string | null;
  objetivo: ObjetivoDeAdjunto;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  huellaSha256: string;
  claveDelObjeto: string;
  /** El original que anula (solo el espejo). */
  anulaA: string | null;
  motivoDeAnulacion: string | null;
  registradoPor: string;
  registradoEn: Date;
}>;

export type SubidaNueva = Readonly<{
  id: string;
  objetivo: ObjetivoDeAdjunto;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  huellaSha256: string;
  clavePendiente: string;
  claveDeIdempotencia: string;
  creadaPor: PersonaId;
}>;

/** Un original del objetivo, vigente o anulado (la anulación la da su fila espejo: quién, cuándo y por qué). */
export type AdjuntoConAnulacion = Readonly<{
  adjunto: AdjuntoGuardado;
  anulacion: Readonly<{ por: string; en: Date; motivo: string }> | null;
}>;

/** El adjunto nace con el MISMO id que su subida (es determinista: confirmar dos veces es el mismo adjunto) y su clave definitiva lleva ese id. */
export type AdjuntoNuevo = Readonly<{
  subida: SubidaGuardada;
  claveDelObjeto: string;
  registradoPor: PersonaId;
}>;

/** Cuántos adjuntos vigentes admite un objetivo (los mismos 10 del disparador de 0195; una prueba de integración los compara). */
export const TOPE_DE_ADJUNTOS_VIGENTES = 10;

export type ResultadoDeConfirmar =
  | Readonly<{ estado: "CREADO" | "YA_EXISTIA"; adjunto: AdjuntoGuardado }>
  | Readonly<{ estado: "TOPE" }>;

/**
 * Los adjuntos (0195), de solo inserción. Confirmar es idempotente por la única `(empresa, subida)`: `confirmar` toma el MISMO bloqueo por objetivo que el disparador de la base, vuelve a mirar si la subida ya tiene su adjunto
 * y recién ahí inserta (con `ON CONFLICT DO NOTHING` como red: devuelve `null` si otro ya lo hizo). Así dos confirmaciones a la vez de la misma subida dejan UN adjunto y la perdedora ve el existente, sin savepoints ni un error
 * de tope aunque el objetivo ya esté lleno. Anular es una fila espejo con la clave y los datos del original.
 */
export interface RepositorioDeAdjuntos {
  insertarSubida(empresa: EmpresaId, subida: SubidaNueva): Promise<void>;
  subidaPorClave(empresa: EmpresaId, clave: string): Promise<SubidaGuardada | null>;
  subidaPorId(empresa: EmpresaId, id: string): Promise<SubidaGuardada | null>;
  /** El adjunto original que nació de esa subida, si ya se confirmó. */
  adjuntoDeLaSubida(empresa: EmpresaId, subidaId: string): Promise<AdjuntoGuardado | null>;
  /**
   * Confirma la subida: bloquea el objetivo, devuelve el adjunto que ya existía (`YA_EXISTIA`), dice `TOPE` si el objetivo ya tiene 10 vigentes o inserta el nuevo (`CREADO`). Que sea lo que se pidió lo verifica la base.
   */
  confirmar(empresa: EmpresaId, alta: AdjuntoNuevo): Promise<ResultadoDeConfirmar>;
  porId(empresa: EmpresaId, id: string): Promise<AdjuntoGuardado | null>;
  /** El id del espejo que anuló ese adjunto, o `null` si sigue vigente. */
  espejoDe(empresa: EmpresaId, adjuntoId: string): Promise<string | null>;
  /** Anula el adjunto con una fila espejo (bloquea el objetivo antes). Devuelve el id del espejo. */
  anular(
    empresa: EmpresaId,
    original: AdjuntoGuardado,
    datos: Readonly<{ motivo: string; por: PersonaId }>,
  ): Promise<string>;
  /** Los adjuntos VIGENTES (originales sin espejo) del objetivo, del más viejo al más nuevo. */
  vigentesDe(empresa: EmpresaId, objetivo: ObjetivoDeAdjunto): Promise<readonly AdjuntoGuardado[]>;
  /** TODOS los originales del objetivo, también los anulados (para mostrarlos; el tope cuenta solo los vigentes), del más viejo al más nuevo. */
  historiaDe(
    empresa: EmpresaId,
    objetivo: ObjetivoDeAdjunto,
  ): Promise<readonly AdjuntoConAnulacion[]>;
}

/** El mismo texto que arma el disparador de la base para serializar las altas de un objetivo (`archivo_adjunto_validar_alta`, 0195). */
const textoDelBloqueo = (empresa: string, objetivo: ObjetivoDeAdjunto): string =>
  `${empresa}:${objetivo.id}`;

type FilaDeAdjunto = {
  id: string;
  subida_id: string | null;
  comprobante_id: string | null;
  pago_id: string | null;
  nombre_original: string;
  tipo_de_contenido: string;
  tamano_en_bytes: string | number;
  huella_sha256: string;
  clave_del_objeto: string;
  anula_a: string | null;
  motivo_de_anulacion: string | null;
  registrado_por: string;
  registrado_en: Date;
};

type FilaDeSubida = {
  id: string;
  comprobante_id: string | null;
  pago_id: string | null;
  nombre_original: string;
  tipo_de_contenido: string;
  tamano_declarado: string | number;
  huella_sha256: string;
  clave_pendiente: string;
  clave_idempotencia: string;
  creada_por: string;
  creada_en: Date;
};

const objetivoDe = (f: {
  comprobante_id: string | null;
  pago_id: string | null;
}): ObjetivoDeAdjunto =>
  f.comprobante_id !== null
    ? { tipo: "COMPROBANTE", id: f.comprobante_id }
    : { tipo: "PAGO", id: f.pago_id as string };

const aAdjunto = (f: FilaDeAdjunto): AdjuntoGuardado => ({
  id: f.id,
  subidaId: f.subida_id,
  objetivo: objetivoDe(f),
  nombre: f.nombre_original,
  tipo: f.tipo_de_contenido,
  tamanoEnBytes: Number(f.tamano_en_bytes),
  huellaSha256: f.huella_sha256,
  claveDelObjeto: f.clave_del_objeto,
  anulaA: f.anula_a,
  motivoDeAnulacion: f.motivo_de_anulacion,
  registradoPor: f.registrado_por,
  registradoEn: f.registrado_en,
});

const aSubida = (f: FilaDeSubida): SubidaGuardada => ({
  id: f.id,
  objetivo: objetivoDe(f),
  nombre: f.nombre_original,
  tipo: f.tipo_de_contenido,
  tamanoEnBytes: Number(f.tamano_declarado),
  huellaSha256: f.huella_sha256,
  clavePendiente: f.clave_pendiente,
  claveDeIdempotencia: f.clave_idempotencia,
  creadaPor: f.creada_por,
  creadaEn: f.creada_en,
});

export function crearRepositorioDeAdjuntos(db: Kysely<ComprasDb>): RepositorioDeAdjuntos {
  const adjuntos = () =>
    db
      .selectFrom("archivo_adjunto as a")
      .select([
        "a.id as id",
        "a.subida_id as subida_id",
        "a.comprobante_id as comprobante_id",
        "a.pago_id as pago_id",
        "a.nombre_original as nombre_original",
        "a.tipo_de_contenido as tipo_de_contenido",
        "a.tamano_en_bytes as tamano_en_bytes",
        "a.huella_sha256 as huella_sha256",
        "a.clave_del_objeto as clave_del_objeto",
        "a.anula_a as anula_a",
        "a.motivo_de_anulacion as motivo_de_anulacion",
        "a.registrado_por as registrado_por",
        "a.registrado_en as registrado_en",
      ]);
  const subidas = () =>
    db
      .selectFrom("subida_de_archivo as s")
      .select([
        "s.id as id",
        "s.comprobante_id as comprobante_id",
        "s.pago_id as pago_id",
        "s.nombre_original as nombre_original",
        "s.tipo_de_contenido as tipo_de_contenido",
        "s.tamano_declarado as tamano_declarado",
        "s.huella_sha256 as huella_sha256",
        "s.clave_pendiente as clave_pendiente",
        "s.clave_idempotencia as clave_idempotencia",
        "s.creada_por as creada_por",
        "s.creada_en as creada_en",
      ]);
  const bloquear = async (empresa: EmpresaId, objetivo: ObjetivoDeAdjunto): Promise<void> => {
    await sql`select pg_advisory_xact_lock(hashtextextended(${textoDelBloqueo(empresa, objetivo)}, 0))`.execute(
      db,
    );
  };

  return {
    async insertarSubida(empresa, s) {
      await db
        .insertInto("subida_de_archivo")
        .values({
          id: s.id,
          empresa_id: empresa,
          comprobante_id: s.objetivo.tipo === "COMPROBANTE" ? s.objetivo.id : null,
          pago_id: s.objetivo.tipo === "PAGO" ? s.objetivo.id : null,
          nombre_original: s.nombre,
          tipo_de_contenido: s.tipo,
          tamano_declarado: s.tamanoEnBytes,
          huella_sha256: s.huellaSha256,
          clave_pendiente: s.clavePendiente,
          clave_idempotencia: s.claveDeIdempotencia,
          creada_por: s.creadaPor,
        })
        .execute();
    },
    async subidaPorClave(empresa, clave) {
      const fila = await subidas()
        .where("s.empresa_id", "=", empresa)
        .where("s.clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aSubida(fila);
    },
    async subidaPorId(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await subidas()
        .where("s.empresa_id", "=", empresa)
        .where("s.id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aSubida(fila);
    },
    async adjuntoDeLaSubida(empresa, subidaId) {
      if (!esUuid(subidaId)) return null;
      const fila = await adjuntos()
        .where("a.empresa_id", "=", empresa)
        .where("a.subida_id", "=", subidaId)
        .executeTakeFirst();
      return fila === undefined ? null : aAdjunto(fila);
    },
    async confirmar(empresa, alta) {
      const { subida } = alta;
      await bloquear(empresa, subida.objetivo);
      const previo = await this.adjuntoDeLaSubida(empresa, subida.id);
      if (previo !== null) return { estado: "YA_EXISTIA", adjunto: previo };
      if ((await this.vigentesDe(empresa, subida.objetivo)).length >= TOPE_DE_ADJUNTOS_VIGENTES)
        return { estado: "TOPE" };
      const insertada = await db
        .insertInto("archivo_adjunto")
        .values({
          id: subida.id,
          empresa_id: empresa,
          subida_id: subida.id,
          comprobante_id: subida.objetivo.tipo === "COMPROBANTE" ? subida.objetivo.id : null,
          pago_id: subida.objetivo.tipo === "PAGO" ? subida.objetivo.id : null,
          nombre_original: subida.nombre,
          tipo_de_contenido: subida.tipo,
          tamano_en_bytes: subida.tamanoEnBytes,
          huella_sha256: subida.huellaSha256,
          clave_del_objeto: alta.claveDelObjeto,
          anula_a: null,
          motivo_de_anulacion: null,
          registrado_por: alta.registradoPor,
        })
        .onConflict((c) => c.columns(["empresa_id", "subida_id"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      const guardado = await this.adjuntoDeLaSubida(empresa, subida.id);
      if (guardado === null) throw new Error("el adjunto confirmado no se encuentra");
      return { estado: insertada === undefined ? "YA_EXISTIA" : "CREADO", adjunto: guardado };
    },
    async porId(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await adjuntos()
        .where("a.empresa_id", "=", empresa)
        .where("a.id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aAdjunto(fila);
    },
    async espejoDe(empresa, adjuntoId) {
      if (!esUuid(adjuntoId)) return null;
      const fila = await db
        .selectFrom("archivo_adjunto as a")
        .select("a.id")
        .where("a.empresa_id", "=", empresa)
        .where("a.anula_a", "=", adjuntoId)
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async anular(empresa, original, datos) {
      await bloquear(empresa, original.objetivo);
      const fila = await db
        .insertInto("archivo_adjunto")
        .values({
          empresa_id: empresa,
          subida_id: null,
          comprobante_id: original.objetivo.tipo === "COMPROBANTE" ? original.objetivo.id : null,
          pago_id: original.objetivo.tipo === "PAGO" ? original.objetivo.id : null,
          nombre_original: original.nombre,
          tipo_de_contenido: original.tipo,
          tamano_en_bytes: original.tamanoEnBytes,
          huella_sha256: original.huellaSha256,
          clave_del_objeto: original.claveDelObjeto,
          anula_a: original.id,
          motivo_de_anulacion: datos.motivo,
          registrado_por: datos.por,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
    async vigentesDe(empresa, objetivo) {
      if (!esUuid(objetivo.id)) return [];
      const columna = objetivo.tipo === "COMPROBANTE" ? "a.comprobante_id" : "a.pago_id";
      const filas = await adjuntos()
        .where("a.empresa_id", "=", empresa)
        .where(columna, "=", objetivo.id)
        .where("a.anula_a", "is", null)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("archivo_adjunto as e")
                .select("e.id")
                .whereRef("e.empresa_id", "=", "a.empresa_id")
                .whereRef("e.anula_a", "=", "a.id"),
            ),
          ),
        )
        .orderBy("a.registrado_en")
        .orderBy("a.id")
        .execute();
      return filas.map(aAdjunto);
    },
    async historiaDe(empresa, objetivo) {
      if (!esUuid(objetivo.id)) return [];
      const columna = objetivo.tipo === "COMPROBANTE" ? "a.comprobante_id" : "a.pago_id";
      const originales = await adjuntos()
        .where("a.empresa_id", "=", empresa)
        .where(columna, "=", objetivo.id)
        .where("a.anula_a", "is", null)
        .orderBy("a.registrado_en")
        .orderBy("a.id")
        .execute();
      const espejos = await adjuntos()
        .where("a.empresa_id", "=", empresa)
        .where(columna, "=", objetivo.id)
        .where("a.anula_a", "is not", null)
        .execute();
      const anulaciones = new Map(
        espejos
          .map(aAdjunto)
          .map((e) => [
            e.anulaA,
            { por: e.registradoPor, en: e.registradoEn, motivo: e.motivoDeAnulacion as string },
          ]),
      );
      return originales
        .map(aAdjunto)
        .map((adjunto) => ({ adjunto, anulacion: anulaciones.get(adjunto.id) ?? null }));
    },
  };
}
