import { sql, type Kysely } from "kysely";
import type { EstadoDeEmpresa, EstadoDeTenant } from "../../../contexto/estados";
import { empresaId as aEmpresaId, tenantId } from "../../../primitivas/identificadores/marca";
import type { SitioLeido } from "../dominio/sitio-publicado";
import { COLUMNAS_PUBLICAS_DE_PORTAL } from "./esquema";
import type { PublicoDePortalDb } from "./lector-publico-de-portal";
import { aTarjeta, imagenDeLaFila } from "./repositorio-de-portales";

export type PublicoDeSitioDb = PublicoDePortalDb & {
  /** Las columnas que 0482 otorga al rol público. */
  sitio_de_empresa: {
    empresa_id: string;
    titulo: string;
    titulo_de_sucursales: string | null;
    texto: string | null;
  };
  dominio: {
    host: string;
    superficie: string;
    estado: string;
    duenio_empresa_id: string | null;
    duenio_marca_id: string | null;
    marca_id: string;
  };
};

/**
 * La lectura de la puerta pública de un sitio (0482): SOLO LECTURA, rol `pedernal_publico`, dentro de UNA transacción. `empresaDelHost` sale del dueño del host que la puerta
 * resolvió, nunca de un dato del navegador. Las dos variables son locales a la transacción (`set_config(…, true)`). La base solo deja ver un sitio PUBLICADO.
 */
export interface LecturaPublicaDeSitios {
  deLaEmpresa(empresaDelHost: string): Promise<SitioLeido | null>;
}

const ESTADOS_DE_EMPRESA: readonly EstadoDeEmpresa[] = [
  "PROVISIONING",
  "ACTIVE",
  "SUSPENDED",
  "CANCELLED",
  "DELETING",
];
const ESTADOS_DE_TENANT: readonly EstadoDeTenant[] = ["ACTIVE", "SUSPENDED"];

function estadoDe<E extends string>(permitidos: readonly E[], texto: string): E {
  const estado = permitidos.find((e) => e === texto);
  if (estado === undefined) throw new RangeError(`estado inválido en la base: ${texto}`);
  return estado;
}

export function crearLecturaPublicaDeSitios(db: {
  withTables<T extends object>(): Kysely<T & PublicoDeSitioDb>;
}): LecturaPublicaDeSitios {
  const k = db.withTables<object>();
  /** El host propio de la carta de la empresa; si no tiene, el de su marca cuando es uno solo. Con ninguno o varios no se adivina. */
  async function hostDeLaCarta(empresa: string, marca: string): Promise<string | null> {
    const activos = () =>
      k
        .selectFrom("dominio")
        .select("host")
        .where("superficie", "=", "CARTA")
        .where("estado", "=", "ACTIVO")
        .orderBy("host")
        .limit(2);
    const propios = await activos().where("duenio_empresa_id", "=", empresa).execute();
    if (propios.length > 0) return propios[0]?.host ?? null;
    const deLaMarca = await activos().where("duenio_marca_id", "=", marca).execute();
    return deLaMarca.length === 1 ? (deLaMarca[0]?.host ?? null) : null;
  }
  return {
    async deLaEmpresa(empresaDelHost) {
      await sql`select set_config('app.empresa_del_sitio', ${empresaDelHost}, true)`.execute(k);
      const sitio = await k
        .selectFrom("sitio_de_empresa")
        .select(["empresa_id", "titulo", "titulo_de_sucursales", "texto"])
        .where("empresa_id", "=", empresaDelHost)
        .executeTakeFirst();
      if (sitio === undefined) return null;
      const empresa = await k
        .selectFrom("empresa")
        .select(["id", "tenant_id", "estado"])
        .where("id", "=", sitio.empresa_id)
        .executeTakeFirst();
      if (empresa === undefined) return null;
      await sql`select set_config('app.tenant_del_sitio', ${empresa.tenant_id}, true)`.execute(k);
      const tenant = await k
        .selectFrom("tenant")
        .select(["id", "estado", "marca_id"])
        .where("id", "=", empresa.tenant_id)
        .executeTakeFirst();
      if (tenant === undefined) return null;
      const tarjetas = await k
        .selectFrom("portal_tarjeta")
        .select([...COLUMNAS_PUBLICAS_DE_PORTAL.portal_tarjeta])
        .where("empresa_id", "=", empresa.id)
        .orderBy("orden")
        .orderBy("sucursal_id")
        .execute();
      const abiertas = await k
        .selectFrom("sucursal")
        .select(["id"])
        .where("empresa_id", "=", empresa.id)
        .where("activa", "=", true)
        .execute();
      const cartas = await k
        .selectFrom("vidriera_publica")
        .select(["sucursal_id", "codigo", "nombre_de_direccion", "nombre", "color_propio"])
        .where("empresa_id", "=", empresa.id)
        .where("estado", "=", "EN_LINEA")
        .orderBy("sucursal_id")
        .execute();
      const cuentas = await k
        .selectFrom("cuenta_de_imagen_declarada")
        .select(["cuenta"])
        .where("empresa_id", "=", empresa.id)
        .where("proveedor", "=", "CLOUDINARY")
        .where("estado", "=", "ACTIVA")
        .orderBy("cuenta")
        .execute();
      return {
        empresaId: aEmpresaId(empresa.id),
        tenantId: tenantId(tenant.id),
        marcaId: tenant.marca_id,
        estadoDeLaEmpresa: estadoDe(ESTADOS_DE_EMPRESA, empresa.estado),
        estadoDelTenant: estadoDe(ESTADOS_DE_TENANT, tenant.estado),
        encabezado: sitio.titulo,
        tituloDeSucursales: sitio.titulo_de_sucursales,
        texto: sitio.texto,
        cuentasDeImagen: cuentas.map((c) => c.cuenta),
        sucursalesAbiertas: abiertas.map((s) => s.id),
        tarjetas: tarjetas.map(aTarjeta),
        cartas: cartas.map((c) => ({
          sucursalId: c.sucursal_id,
          codigo: c.codigo,
          nombreDeDireccion: c.nombre_de_direccion,
          nombre: c.nombre,
          colorPropio: c.color_propio,
          logo: imagenDeLaFila({
            proveedor: null,
            cuenta: null,
            idPublico: null,
            version: null,
            extension: null,
          }),
        })),
        hostDeLaCarta: await hostDeLaCarta(empresa.id, tenant.marca_id),
      };
    },
  };
}
