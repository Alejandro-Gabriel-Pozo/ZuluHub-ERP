import { type Kysely, sql } from "kysely";
import type { PlanesDePlataformaDb } from "./tablas";
import type { RepositorioDePlanes } from "./tipos-de-planes";

/**
 * Escritura de los perfiles de rubro y su asignación por empresa (0450). Solo inserción. Quién publica o
 * asigna lo escribe `app_actor_plataforma()`, no quien llama.
 */
export function crearPerfilesDePlanes(
  db: Kysely<PlanesDePlataformaDb>,
): Pick<
  RepositorioDePlanes,
  | "ultimaVersionDePerfil"
  | "publicarPerfil"
  | "empresasConElPerfil"
  | "codigosDePerfilPublicados"
  | "ultimaAsignacionDePerfiles"
  | "asignarPerfiles"
> {
  return {
    async ultimaVersionDePerfil(codigo) {
      const fila = await db
        .selectFrom("perfil_de_rubro")
        .select(["numero", "nombre", "modulos", "vocabulario"])
        .where("codigo", "=", codigo)
        .orderBy("numero", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila ?? null;
    },

    async publicarPerfil(nuevo) {
      return db
        .insertInto("perfil_de_rubro")
        .values({
          codigo: nuevo.codigo,
          numero: nuevo.numero,
          nombre: nuevo.nombre,
          vocabulario: JSON.stringify(nuevo.vocabulario),
          modulos: [...nuevo.modulos],
          motivo: nuevo.motivo,
          creado_por: sql<string>`(select app_actor_plataforma())`,
        })
        .returning(["id", "numero"])
        .executeTakeFirstOrThrow();
    },

    async empresasConElPerfil(codigo) {
      const fila = await db
        .selectFrom((eb) =>
          eb
            .selectFrom("perfil_de_empresa")
            .distinctOn("empresa_id")
            .select("perfiles")
            .orderBy("empresa_id")
            .orderBy("numero", "desc")
            .as("vigente"),
        )
        .select((eb) => eb.fn.countAll<string>().as("empresas"))
        .where(sql<boolean>`${codigo} = any(vigente.perfiles)`)
        .executeTakeFirstOrThrow();
      return Number(fila.empresas);
    },

    async codigosDePerfilPublicados(codigos) {
      if (codigos.length === 0) return new Set<string>();
      const filas = await db
        .selectFrom("perfil_de_rubro")
        .select("codigo")
        .distinct()
        .where("codigo", "in", codigos)
        .execute();
      return new Set(filas.map((fila) => fila.codigo));
    },

    async ultimaAsignacionDePerfiles(empresa) {
      const fila = await db
        .selectFrom("perfil_de_empresa")
        .select(["numero", "perfiles"])
        .where("empresa_id", "=", empresa)
        .orderBy("numero", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila ?? null;
    },

    async asignarPerfiles(nueva) {
      return db
        .insertInto("perfil_de_empresa")
        .values({
          empresa_id: nueva.empresaId,
          numero: nueva.numero,
          perfiles: [...nueva.perfiles],
          motivo: nueva.motivo,
          asignado_por: sql<string>`(select app_actor_plataforma())`,
        })
        .returning(["id", "numero"])
        .executeTakeFirstOrThrow();
    },
  };
}
