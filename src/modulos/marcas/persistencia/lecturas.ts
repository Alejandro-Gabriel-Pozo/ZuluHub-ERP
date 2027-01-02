import { sql, type Kysely } from "kysely";
import {
  empresaId,
  marcaComercialId,
  type EmpresaId,
  type MarcaComercialId,
  type TenantId,
} from "../../../primitivas/identificadores/marca";
import {
  SUPERFICIES_DE_DOMINIO,
  type DuenioDeDominio,
  type SuperficieDeDominio,
} from "../dominio/ciclo-de-dominio";
import {
  decidirConfiguracionPublica,
  type ConfiguracionPublica,
  type VersionPublicaDeMarca,
} from "../dominio/configuracion-publica";
import type { Host } from "../dominio/host";
import type { DatosDeMarcaParaMail } from "../dominio/marca-de-mail";
import { versionVigente } from "../dominio/vigencia";
import type { HostsPropiosDb, MarcasParaMailDb, PublicoDb } from "./tablas";

/**
 * Lecturas de marcas que NO son de plataforma (ADR-005): la resolución pública de un host y los datos de
 * la marca de un tenant para sus mails. Solo leen; no hay ninguna escritura acá. Ninguna restricción
 * ni error de la base se atrapa: salen tal cual y el adaptador de transacciones los tipa.
 */

/** Un host que se puede servir: lo único que la puerta pública sabe de él. */
export type HostServible = Readonly<{
  host: Host;
  superficie: SuperficieDeDominio;
  duenio: DuenioDeDominio;
  marcaId: MarcaComercialId;
  /**
   * La ÚNICA empresa de la marca dueña de un host de CARTA (DEC-CAT-051): el dominio de una marca de cliente que, de hecho, es de una sola empresa. `null` en cualquier otro caso (host de una empresa,
   * otra superficie, la marca principal, una marca con cero o con más de una empresa). Lo usa la regla de indexación; nunca amplía lo que el host sirve.
   */
  empresaUnicaDeLaMarca: EmpresaId | null;
}>;

export interface LecturaPublicaDeMarcas {
  /**
   * El host para esa superficie, SOLO si se puede servir (§B.2.1). Se sirve cuando se cumplen todas:
   *  1. el dominio está ACTIVO en esa superficie (coincidencia exacta del host: la vista de 0007);
   *  2. su marca está ACTIVA (el `JOIN` de la misma vista, bajo la política pública de `marca`);
   *  3. su marca tiene al menos UNA versión confirmada y ya vigente (la política pública de
   *     `version_de_marca`): sin versión no hay nombre, tema ni logo que servir y la puerta responde la
   *     página neutra. La vista de 0007 NO exige esto; la exigencia es de esta consulta y la cubre una
   *     prueba de integración que falla si se la quita.
   * Cualquier otro caso (desconocido, retirado, en verificación, de otra superficie, de una marca
   * retirada o sin versión) es `null`, sin distinguir cuál. Una sola consulta: ningún caso toma otro
   * camino que se pueda notar. Solo un host de CARTA servible de una marca suma después la cuenta de sus empresas (`empresaUnicaDeLaMarca`, DEC-CAT-051).
   */
  resolverHost(host: Host, superficie: SuperficieDeDominio): Promise<HostServible | null>;

  /**
   * La configuración pública de la marca de un host: su nombre, su tema y su aspecto validados (con la
   * herencia de la cadena de marcas), el host canónico de su aplicación y el id de la marca que resolvió
   * el host. Se sirve bajo EXACTAMENTE el mismo criterio
   * que `resolverHost` (es la misma consulta, no una copia) y devuelve `null` en todo lo demás, sin
   * distinguir por qué. Del resto, nada de ids, empresa ni tenant. Una sola foto de la base (la de la transacción):
   * una versión nueva que se confirma mientras tanto se ve entera o no se ve, nunca a medias.
   */
  configuracionDeHost(
    host: Host,
    superficie: SuperficieDeDominio,
  ): Promise<ConfiguracionPublica | null>;
}

/** Hasta dos empresas alcanza para saber si hay exactamente una. */
const EMPRESAS_PARA_SABER_SI_ES_UNA = 2;

/**
 * La única empresa de una marca de CLIENTE, o `null` (DEC-CAT-051). Lista de permitidos: solo cuenta si la marca NO es la principal y sus tenants suman EXACTAMENTE una empresa (en cualquier estado:
 * una dada de baja también cuenta, así un host compartido nunca pasa por «una» mientras quede otra). Lee con las políticas `*_publico_de_host` de 0122 (la marca → sus tenants → sus empresas), fijando
 * las variables solo dentro de esta transacción y vaciándolas al terminar, como `codigosDelHost` del portal. Ninguna política ni columna nueva.
 */
async function empresaUnicaDeLaMarca(
  db: Kysely<PublicoDb>,
  marca: MarcaComercialId,
): Promise<EmpresaId | null> {
  const fila = await db
    .selectFrom("marca")
    .select(["es_principal"])
    .where("id", "=", marca)
    .executeTakeFirst();
  if (fila === undefined || fila.es_principal) return null;
  const fijar = async (clave: string, valor: string): Promise<void> => {
    await sql`select set_config(${clave}, ${valor}, true)`.execute(db);
  };
  try {
    await fijar("app.marca_del_host", marca);
    await fijar("app.empresa_del_host", "");
    const tenants = await db
      .selectFrom("tenant")
      .select(["id"])
      .where("marca_id", "=", marca)
      .execute();
    if (tenants.length === 0) return null;
    await fijar("app.tenants_del_host", tenants.map((t) => t.id).join(","));
    const empresas = await db
      .selectFrom("empresa")
      .select(["id"])
      .where(
        "tenant_id",
        "in",
        tenants.map((t) => t.id),
      )
      .limit(EMPRESAS_PARA_SABER_SI_ES_UNA)
      .execute();
    const [unica] = empresas;
    return empresas.length === 1 && unica !== undefined ? empresaId(unica.id) : null;
  } finally {
    // Lo que siga en la misma transacción no tiene que ver de más.
    for (const clave of ["app.marca_del_host", "app.empresa_del_host", "app.tenants_del_host"]) {
      await fijar(clave, "");
    }
  }
}

/** La cadena de herencia llega a tres marcas (la base limita el nivel a 2): se corta ahí por si acaso. */
const ESLABONES_MAXIMOS_DE_LA_CADENA = 3;

/** Un valor de la base que el CHECK correspondiente no deja pasar: si llega otro, algo se rompió. */
function superficieDeLaBase(valor: string): SuperficieDeDominio {
  const encontrada = SUPERFICIES_DE_DOMINIO.find((s) => s === valor);
  if (encontrada === undefined) throw new RangeError(`superficie desconocida en la base: ${valor}`);
  return encontrada;
}

/**
 * El host servible y nada más: la vista de 0007 (dominio ACTIVO de marca ACTIVA) y, además, que la marca
 * tenga al menos una versión confirmada y ya empezada (la política pública de `version_de_marca`). Es el
 * ÚNICO lugar donde vive el criterio «se puede servir»: la resolución y la configuración lo comparten.
 */
async function buscarHostServible(
  db: Kysely<PublicoDb>,
  host: Host,
  superficie: SuperficieDeDominio,
): Promise<HostServible | null> {
  const fila = await db
    .selectFrom("resolucion_de_host as r")
    .select(["r.host", "r.superficie", "r.duenio_marca_id", "r.duenio_empresa_id", "r.marca_id"])
    .where("r.host", "=", host)
    .where("r.superficie", "=", superficie)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom("version_de_marca as v")
          .select("v.marca_id")
          .whereRef("v.marca_id", "=", "r.marca_id"),
      ),
    )
    .limit(1)
    .executeTakeFirst();
  if (fila === undefined) return null;
  // El CHECK `dominio_duenio_ck` garantiza que exactamente uno de los dos dueños está definido.
  const duenio: DuenioDeDominio =
    fila.duenio_marca_id !== null
      ? { tipo: "MARCA", marcaId: marcaComercialId(fila.duenio_marca_id) }
      : { tipo: "EMPRESA", empresaId: empresaId(fila.duenio_empresa_id as string) };
  return {
    // El CHECK `dominio_host_ck` (host_valido) garantiza la misma forma que `normalizarHost`.
    host: fila.host as Host,
    superficie: superficieDeLaBase(fila.superficie),
    duenio,
    marcaId: marcaComercialId(fila.marca_id),
    empresaUnicaDeLaMarca: null,
  };
}

export function crearLecturaPublicaDeMarcas(db: Kysely<PublicoDb>): LecturaPublicaDeMarcas {
  return {
    async resolverHost(host, superficie) {
      const servible = await buscarHostServible(db, host, superficie);
      // Solo el host de CARTA de una marca pregunta por su única empresa: es lo único que la regla de indexación mira (DEC-CAT-051).
      if (
        servible === null ||
        servible.superficie !== "CARTA" ||
        servible.duenio.tipo !== "MARCA"
      ) {
        return servible;
      }
      return {
        ...servible,
        empresaUnicaDeLaMarca: await empresaUnicaDeLaMarca(db, servible.duenio.marcaId),
      };
    },

    async configuracionDeHost(host, superficie) {
      const servible = await buscarHostServible(db, host, superficie);
      if (servible === null) return null;

      // La marca y sus ancestros, de la marca hacia arriba. La política pública de `marca` deja ver solo
      // las ACTIVAS: un ancestro retirado corta la cadena y sus colores dejan de heredarse. `ahora` es la
      // hora de la base en esta transacción: la misma contra la que la política de `version_de_marca`
      // decide qué versiones ya empezaron (no se mezcla con el reloj de la aplicación).
      const cadena = await sql<{ id: string; ahora: Date }>`
        with recursive cadena (id, marca_padre_id, profundidad) as (
          select m.id, m.marca_padre_id, 0 from marca m where m.id = ${servible.marcaId}
          union all
          select p.id, p.marca_padre_id, c.profundidad + 1
            from marca p join cadena c on p.id = c.marca_padre_id
           where c.profundidad + 1 < ${ESLABONES_MAXIMOS_DE_LA_CADENA}
        )
        select id, now() as ahora from cadena order by profundidad`.execute(db);
      const ahora = cadena.rows[0]?.ahora;
      if (ahora === undefined) return null;
      const ids = cadena.rows.map((r) => r.id);

      const versiones = await db
        .selectFrom("version_de_marca")
        .select(["marca_id", "numero", "vigente_desde", "nombre_visible", "tema", "aspecto"])
        .where("marca_id", "in", ids)
        .execute();
      // Las políticas dejan pasar solo versiones confirmadas (con número y vigencia).
      const deLaMarca = (id: string): readonly VersionPublicaDeMarca[] =>
        versiones.flatMap((v) =>
          v.marca_id !== id || v.numero === null || v.vigente_desde === null
            ? []
            : [
                {
                  numero: v.numero,
                  vigenteDesde: v.vigente_desde,
                  nombreVisible: v.nombre_visible,
                  tema: v.tema,
                  aspecto: v.aspecto,
                },
              ],
        );

      // El host canónico de la aplicación de la PROPIA marca (no se hereda): ACTIVO por la política.
      const canonico = await db
        .selectFrom("dominio")
        .select("host")
        .where("duenio_marca_id", "=", servible.marcaId)
        .where("superficie", "=", "APP")
        .where("es_canonico", "=", true)
        .limit(1)
        .executeTakeFirst();

      return decidirConfiguracionPublica({
        marcaId: servible.marcaId,
        cadena: ids.map(deLaMarca),
        // El CHECK `dominio_host_ck` garantiza la forma de un host normalizado.
        hostCanonico: canonico === undefined ? null : (canonico.host as Host),
        ahora,
      });
    },
  };
}

export interface LecturaDeMarcaParaMail {
  /**
   * Lo que hace falta saber de la marca de un tenant para decidir desde dónde sale su mail
   * (`decidirMarcaDeMail`): si es la principal, el nombre visible de SU versión vigente a `ahora` y su
   * host canónico ACTIVO de la aplicación. `null` si el tenant no se ve (otro tenant, o inexistente).
   */
  delTenant(tenantId: TenantId, ahora: Date): Promise<DatosDeMarcaParaMail | null>;
}

export function crearLecturaDeMarcaParaMail(db: Kysely<MarcasParaMailDb>): LecturaDeMarcaParaMail {
  return {
    async delTenant(tenantId, ahora) {
      const tenant = await db
        .selectFrom("tenant")
        .select("marca_id")
        .where("id", "=", tenantId)
        .executeTakeFirst();
      if (tenant === undefined) return null;
      const marca = await db
        .selectFrom("marca")
        .select(["id", "es_principal"])
        .where("id", "=", tenant.marca_id)
        .executeTakeFirst();
      if (marca === undefined) return null;

      const versiones = await db
        .selectFrom("version_de_marca")
        .select(["numero", "vigente_desde", "nombre_visible"])
        .where("marca_id", "=", marca.id)
        .execute();
      // La política de 0007 deja pasar solo versiones confirmadas (con número y vigencia); `versionVigente`
      // aplica «la última decisión manda» con el `ahora` del llamador.
      const vigente = versionVigente(
        versiones.flatMap((v) =>
          v.numero === null || v.vigente_desde === null
            ? []
            : [
                {
                  numero: v.numero,
                  vigenteDesde: v.vigente_desde,
                  nombreVisible: v.nombre_visible,
                },
              ],
        ),
        ahora,
      );

      const dominio = await db
        .selectFrom("dominio")
        .select("host")
        .where("marca_id", "=", marca.id)
        .where("superficie", "=", "APP")
        .where("es_canonico", "=", true)
        .limit(1)
        .executeTakeFirst();

      return {
        esPrincipal: marca.es_principal,
        nombreVisible: vigente?.nombreVisible ?? null,
        // El CHECK `dominio_host_ck` garantiza la forma de un host normalizado.
        hostCanonico: dominio === undefined ? null : (dominio.host as Host),
      };
    },
  };
}

/**
 * El host ACTIVO que la empresa del contexto tiene para una superficie (dominio propio, DEC-0913: a lo sumo uno por empresa y superficie). Lo lee la app con su rol y NO filtra por
 * empresa ni por estado en la consulta: el rol no tiene privilegio sobre esas columnas (solo `host`, `superficie`, `marca_id` y `es_canonico`) y la política `dominio_app_leer_propio` (0095)
 * deja ver lo ACTIVO de la empresa del contexto firmado. Pero la app TAMBIÉN ve los canónicos de su marca (`dominio_app_leer`, 0007): `es_canonico = false` los deja afuera (un host de
 * empresa nunca es canónico: `dominio_canonico_ck`), así que nunca devuelve el de la marca por el propio. Sin contexto, o con otro, no hay filas (falla cerrado). `null` si no hay.
 */
export interface LecturaDeHostsPropios {
  activoDe(superficie: "APP" | "CARTA" | "SITIO"): Promise<Host | null>;
  /**
   * El host ACTIVO y CANÓNICO de la CARTA de UNA marca (el host compartido por sus empresas, p. ej. `carta.<hotel>`): el que el alta registra para la marca. La app lo ve por la política
   * `dominio_app_leer` (0007: activo y canónico, de cualquier marca), así que se pide SIEMPRE con la marca (`marca_id`, columna que el rol puede leer): nunca el de otra. `null` si no hay.
   */
  canonicoDeLaCartaDeLaMarca(marca: string): Promise<Host | null>;
}

export function crearLecturaDeHostsPropios(db: Kysely<HostsPropiosDb>): LecturaDeHostsPropios {
  return {
    async activoDe(superficie) {
      const fila = await db
        .selectFrom("dominio")
        .select("host")
        .where("superficie", "=", superficie)
        .where("es_canonico", "=", false)
        .orderBy("host")
        .limit(1)
        .executeTakeFirst();
      // El CHECK `dominio_host_ck` garantiza la forma de un host normalizado.
      return fila === undefined ? null : (fila.host as Host);
    },
    async canonicoDeLaCartaDeLaMarca(marca) {
      const fila = await db
        .selectFrom("dominio")
        .select("host")
        .where("superficie", "=", "CARTA")
        .where("es_canonico", "=", true)
        .where("marca_id", "=", marca)
        .orderBy("host")
        .limit(1)
        .executeTakeFirst();
      return fila === undefined ? null : (fila.host as Host);
    },
  };
}
