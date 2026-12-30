import type { Generated, Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ListaDeMotivos } from "../dominio/motivo";

/** La tabla `motivo` (0290) tal como la ve la aplicación: lo que fija la base va como `Generated`. */
export type MotivosDb = {
  motivo: {
    id: Generated<string>;
    empresa_id: string;
    lista: string;
    tipo: string;
    texto: string;
    activo: Generated<boolean>;
    fijo: Generated<boolean>;
    orden: Generated<number>;
    version: Generated<number>;
    creado_por: string | null;
  };
};

export type MotivoDeEmpresa = Readonly<{
  id: string;
  lista: ListaDeMotivos;
  tipo: string;
  texto: string;
  activo: boolean;
  fijo: boolean;
  orden: number;
  version: number;
}>;

export type AltaDeMotivo = Readonly<{
  /** Lo manda quien llama: es la idempotencia del alta. */
  id: string;
  lista: ListaDeMotivos;
  tipo: string;
  texto: string;
  orden: number;
  creadoPor: string;
}>;

export interface RepositorioDeMotivos {
  /** `undefined` si ya había uno con ese id o un ACTIVO con ese texto (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeMotivo): Promise<MotivoDeEmpresa | undefined>;
  obtener(empresa: EmpresaId, id: string): Promise<MotivoDeEmpresa | null>;
  /** El motivo tomado `FOR UPDATE`. */
  bloquear(empresa: EmpresaId, id: string): Promise<MotivoDeEmpresa | null>;
  /** Todos los de la lista, desactivados incluidos, en el orden de la pantalla. */
  listar(empresa: EmpresaId, lista: ListaDeMotivos): Promise<readonly MotivoDeEmpresa[]>;
  /** `null` si la versión ya no es la esperada. El «Otro», el último activo de un tipo y el texto repetido los frena la base. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ texto?: string; activo?: boolean; orden?: number }>,
  ): Promise<MotivoDeEmpresa | null>;
}

const COLUMNAS = ["id", "lista", "tipo", "texto", "activo", "fijo", "orden", "version"] as const;

type Fila = {
  id: string;
  lista: string;
  tipo: string;
  texto: string;
  activo: boolean;
  fijo: boolean;
  orden: number;
  version: number;
};

const aMotivo = (f: Fila): MotivoDeEmpresa => ({ ...f, lista: f.lista as ListaDeMotivos });

export function crearRepositorioDeMotivos(db: Kysely<MotivosDb>): RepositorioDeMotivos {
  const unDe = (empresa: EmpresaId, id: string) =>
    db.selectFrom("motivo").select(COLUMNAS).where("empresa_id", "=", empresa).where("id", "=", id);
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("motivo")
        .values({
          id: alta.id,
          empresa_id: empresa,
          lista: alta.lista,
          tipo: alta.tipo,
          texto: alta.texto,
          orden: alta.orden,
          creado_por: alta.creadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aMotivo(fila);
    },
    async obtener(empresa, id) {
      const fila = await unDe(empresa, id).executeTakeFirst();
      return fila === undefined ? null : aMotivo(fila);
    },
    async bloquear(empresa, id) {
      const fila = await unDe(empresa, id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aMotivo(fila);
    },
    async listar(empresa, lista) {
      const filas = await db
        .selectFrom("motivo")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("lista", "=", lista)
        .orderBy("orden")
        .orderBy("texto")
        .orderBy("id")
        .execute();
      return filas.map(aMotivo);
    },
    async cambiar(empresa, id, versionEsperada, cambio) {
      const fila = await db
        .updateTable("motivo")
        .set(cambio)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aMotivo(fila);
    },
  };
}
