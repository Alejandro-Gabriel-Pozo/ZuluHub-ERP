import { sql, type Kysely } from "kysely";
import type { EstadoDeEmpresa, EstadoDeTenant } from "../../../contexto/estados";
import { empresaId, tenantId } from "../../../primitivas/identificadores/marca";
import type { CartaDelPortal, PortalLeido } from "../dominio/portal-publicado";
import { COLUMNAS_PUBLICAS_DE_PORTAL, type TablasDePortal } from "./esquema";
import { aDatosDelPortal, aTarjeta, aZona, imagenDeLaFila } from "./repositorio-de-portales";

/** Las tablas que el portal público mira y no son del portal (0044 y 0078: columnas exactas). */
export type PublicoDePortalDb = TablasDePortal & {
  empresa: { id: string; tenant_id: string; estado: string };
  tenant: { id: string; estado: string; marca_id: string };
  sucursal: { id: string; empresa_id: string; activa: boolean };
  cuenta_de_imagen_declarada: {
    empresa_id: string;
    proveedor: string;
    cuenta: string;
    estado: string;
  };
  vidriera_publica: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    codigo: string;
    nombre_de_direccion: string | null;
    nombre: string;
    estado: string;
    color_propio: string | null;
    logo_proveedor: string | null;
    logo_cuenta: string | null;
    logo_id_publico: string | null;
    logo_version: string | null;
    logo_extension: string | null;
  };
};

/**
 * La lectura de la puerta pública de un portal (§2.3 a §2.5): SOLO LECTURA, con el rol `pedernal_publico` y dentro de UNA transacción de foto fija. Sin contexto firmado: lo
 * que se ve lo deciden los `GRANT` por columna y las políticas de 0078 y 0083, que miran `app.codigo_de_portal`. Trae FILAS; si el plan deja servirlo lo decide quien
 * llama con la MISMA regla que la carta (`elPlanDejaServirLaCarta`). Cada consulta pide la lista explícita de columnas otorgadas.
 */
export interface LecturaPublicaDePortales {
  /** `null` si el código no es de un portal (la misma respuesta para todo: sin oráculo). */
  porCodigo(codigo: string): Promise<PortalLeido | null>;
  /**
   * El código del portal de la vidriera de UNA carta, para el enlace «← PORTAL» (`hrefDelPortal`). `null` si el código no es de una carta o su empresa no tiene portal.
   * Usa la política `portal_de_empresa_publico_de_carta` (0078): quien lee una carta con su código lee el portal de SU empresa y de ninguna otra.
   */
  codigoDelPortalDeLaCarta(codigoDeCarta: string): Promise<string | null>;
  /**
   * Los códigos de los portales de UN host, a lo sumo `tope`, en orden estable: los de las empresas de la marca del host o, si el host es de una empresa, solo el de ella. Usa las políticas
   * `*_publico_de_host` (0122): dentro de esta consulta fijan `app.marca_del_host` y `app.empresa_del_host`, y al terminar las vuelven a vaciar para que lo que siga en la misma transacción no vea
   * de más. Quien llama confirma cada código con `porCodigo` (plan, cuenta, empresa que opera): esto solo dice cuáles son los candidatos.
   */
  codigosDelHost(
    host: Readonly<{ marcaId: string; empresaId: string | null }>,
    tope: number,
  ): Promise<readonly string[]>;
}

const COMO_ESTADO_DE_EMPRESA: readonly EstadoDeEmpresa[] = [
  "PROVISIONING",
  "ACTIVE",
  "SUSPENDED",
  "CANCELLED",
  "DELETING",
];
const COMO_ESTADO_DE_TENANT: readonly EstadoDeTenant[] = ["ACTIVE", "SUSPENDED"];

/** Lo que la base guarda y el dominio no conoce es una falla, no un dato: nunca se sirve a ciegas. */
function estadoDe<E extends string>(permitidos: readonly E[], texto: string): E {
  const estado = permitidos.find((e) => e === texto);
  if (estado === undefined) throw new RangeError(`estado inválido en la base: ${texto}`);
  return estado;
}

export function crearLecturaPublicaDePortales(db: {
  withTables<T extends object>(): Kysely<T & PublicoDePortalDb>;
}): LecturaPublicaDePortales {
  const k = db.withTables<object>();
  return {
    async codigosDelHost(host, tope) {
      const fijar = async (clave: string, valor: string): Promise<void> => {
        await sql`select set_config(${clave}, ${valor}, true)`.execute(k);
      };
      const variables = [
        "app.marca_del_host",
        "app.empresa_del_host",
        "app.tenants_del_host",
        "app.empresas_del_host",
      ] as const;
      try {
        // Paso a paso, cada paso con lo que la base le dejó ver al anterior (sin subconsultas entre políticas, 0122): la marca → sus tenants → sus empresas → sus portales.
        await fijar("app.marca_del_host", host.marcaId);
        await fijar("app.empresa_del_host", host.empresaId ?? "");
        const tenants = await k.selectFrom("tenant").select(["id"]).orderBy("id").execute();
        await fijar("app.tenants_del_host", tenants.map((t) => t.id).join(","));
        const empresas = await k.selectFrom("empresa").select(["id"]).orderBy("id").execute();
        await fijar("app.empresas_del_host", empresas.map((e) => e.id).join(","));
        const filas = await k
          .selectFrom("portal_de_empresa")
          .select(["codigo"])
          .orderBy("codigo")
          .limit(tope)
          .execute();
        return filas.map((f) => f.codigo);
      } finally {
        // Lo que siga en la misma transacción no tiene que ver de más.
        for (const clave of variables) await fijar(clave, "");
      }
    },
    async porCodigo(codigo) {
      // El código de la visita: desde acá y hasta el final de la transacción, las políticas dejan ver solo ese portal y lo suyo.
      await sql`select set_config('app.codigo_de_portal', ${codigo}, true)`.execute(k);
      const fila = await k
        .selectFrom("portal_de_empresa")
        .select([...COLUMNAS_PUBLICAS_DE_PORTAL.portal_de_empresa])
        .where("codigo", "=", codigo)
        .executeTakeFirst();
      if (fila === undefined) return null;
      // La empresa que el portal ya mostró: desde acá las políticas de `vidriera_publica` y `sucursal` (0078) dejan ver las de ESA empresa y de ninguna otra.
      await sql`select set_config('app.empresa_del_portal', ${fila.empresa_id}, true)`.execute(k);
      await sql`select set_config('app.id_del_portal', ${fila.id}, true)`.execute(k);
      const empresa = await k
        .selectFrom("empresa")
        .select(["id", "tenant_id", "estado"])
        .where("id", "=", fila.empresa_id)
        .executeTakeFirst();
      if (empresa === undefined) return null;
      const tenant = await k
        .selectFrom("tenant")
        .select(["id", "estado", "marca_id"])
        .where("id", "=", empresa.tenant_id)
        .executeTakeFirst();
      if (tenant === undefined) return null;
      const tarjetas = await k
        .selectFrom("portal_tarjeta")
        .select([...COLUMNAS_PUBLICAS_DE_PORTAL.portal_tarjeta])
        .where("portal_id", "=", fila.id)
        .where("empresa_id", "=", fila.empresa_id)
        .orderBy("orden")
        .orderBy("sucursal_id")
        .execute();
      const zonas = await k
        .selectFrom("portal_zona")
        .select([...COLUMNAS_PUBLICAS_DE_PORTAL.portal_zona])
        .where("portal_id", "=", fila.id)
        .where("empresa_id", "=", fila.empresa_id)
        .orderBy("id")
        .execute();
      const cartas = await k
        .selectFrom("vidriera_publica")
        .select([
          "sucursal_id",
          "codigo",
          "nombre_de_direccion",
          "nombre",
          "color_propio",
          "logo_proveedor",
          "logo_cuenta",
          "logo_id_publico",
          "logo_version",
          "logo_extension",
        ])
        .where("empresa_id", "=", fila.empresa_id)
        .where("estado", "=", "EN_LINEA")
        .orderBy("sucursal_id")
        .execute();
      const abiertas = await k
        .selectFrom("sucursal")
        .select(["id"])
        .where("empresa_id", "=", fila.empresa_id)
        .where("activa", "=", true)
        .execute();
      // Las cuentas ACTIVAS de la empresa de este portal (la política `cuenta_de_imagen_publico_de_portal` de 0118 deja ver solo esas): una imagen de otra cuenta no se sirve.
      const cuentas = await k
        .selectFrom("cuenta_de_imagen_declarada")
        .select(["cuenta"])
        .where("empresa_id", "=", fila.empresa_id)
        .where("proveedor", "=", "CLOUDINARY")
        .where("estado", "=", "ACTIVA")
        .orderBy("cuenta")
        .execute();
      return {
        cuentasDeImagen: cuentas.map((x) => x.cuenta),
        sucursalesAbiertas: abiertas.map((x) => x.id),
        id: fila.id,
        codigo: fila.codigo,
        empresaId: empresaId(fila.empresa_id),
        tenantId: tenantId(tenant.id),
        marcaId: tenant.marca_id,
        estadoDeLaEmpresa: estadoDe(COMO_ESTADO_DE_EMPRESA, empresa.estado),
        estadoDelTenant: estadoDe(COMO_ESTADO_DE_TENANT, tenant.estado),
        datos: aDatosDelPortal(fila),
        tarjetas: tarjetas.map(aTarjeta),
        zonas: zonas.map(aZona),
        cartas: cartas.map((c) => ({
          sucursalId: c.sucursal_id,
          codigo: c.codigo,
          nombreDeDireccion: c.nombre_de_direccion,
          nombre: c.nombre,
          colorPropio: c.color_propio,
          logo: imagenDeLaFila({
            proveedor: c.logo_proveedor,
            cuenta: c.logo_cuenta,
            idPublico: c.logo_id_publico,
            version: c.logo_version,
            extension: c.logo_extension,
          }),
        })),
      };
    },
    async codigoDelPortalDeLaCarta(codigoDeCarta) {
      await sql`select set_config('app.codigo_de_carta', ${codigoDeCarta}, true)`.execute(k);
      const carta = await k
        .selectFrom("vidriera_publica")
        .select(["empresa_id"])
        .where("codigo", "=", codigoDeCarta)
        .executeTakeFirst();
      if (carta === undefined) return null;
      const portal = await k
        .selectFrom("portal_de_empresa")
        .select(["codigo"])
        .where("empresa_id", "=", carta.empresa_id)
        .executeTakeFirst();
      return portal?.codigo ?? null;
    },
  };
}

export type { CartaDelPortal, PortalLeido };
