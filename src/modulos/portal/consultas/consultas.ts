import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { empresaId } from "../../../primitivas/identificadores/marca";
import type { RepositorioDeCartas, RepositorioDeCuentasDeImagen } from "../../catalogo/publico";
import type { RepositorioDeSucursales } from "../../empresas/publico";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Portal, Sitio } from "../casos-de-uso/contrato";
import type { RepositorioDePortales } from "../persistencia/repositorio-de-portales";
import type { RepositorioDeSitios } from "../persistencia/repositorio-de-sitios";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

export type TxDeConsultasDePortal = Readonly<{
  autorizacion: CargaDeAutorizacion;
  portales: Pick<RepositorioDePortales, "delaEmpresa">;
  sitios: Pick<RepositorioDeSitios, "delaEmpresa" | "hayAlojamiento">;
  /** El host de sitio ACTIVO de la empresa del contexto (política `dominio_app_leer_propio`, 0095). */
  hostsPropios: Readonly<{ activoDe(superficie: "SITIO"): Promise<string | null> }>;
  /** Las sucursales de la empresa y la carta de cada una: lo que el editor del portal necesita para ofrecer su tarjeta o su zona. */
  sucursales: Pick<RepositorioDeSucursales, "listar">;
  cartasPublicas: Pick<RepositorioDeCartas, "deLaSucursal">;
  /** Las cuentas de imagen ACTIVAS de la empresa: el logo del QR solo se trae de una cuenta que la empresa declaró y tiene activa. */
  cuentasDeImagen: Pick<RepositorioDeCuentasDeImagen, "activas">;
}>;

export type DependenciasDeConsultasDePortal = Readonly<{
  transacciones: Transacciones<TxDeConsultasDePortal>;
  reglas: ReglasDeEmpresa;
}>;

/** Una sucursal activa de la empresa que quien pide puede ver, y si su carta está en línea (sin carta, o fuera de línea: `false`, y no lleva tarjeta ni zona). */
export type SucursalDelPortal = Readonly<{ id: string; nombre: string; cartaEnLinea: boolean }>;

/**
 * El portal tal como lo ve quien lo administra, con las sucursales que puede ver (SUPUESTO (DEC-CAT-008): solo las activas y solo las de su alcance, nunca «todas» por defecto). La dirección completa
 * (el host) la arma la pantalla con el de la marca.
 */
export type PortalParaAdministrar = Readonly<{
  portal: Portal;
  rutaPublica: string;
  sucursales: readonly SucursalDelPortal[];
  /** Los nombres de las cuentas de imagen activas de la empresa. */
  cuentasDeImagen: readonly string[];
}>;

export type SitioParaAdministrar = Readonly<{
  sitio: Sitio | null;
  host: string | null;
  tarjetasVisibles: number;
  hayAlojamiento: boolean;
}>;

/**
 * Las consultas del portal, de solo lectura: piden `vidrieras.ver` (los tres roles: el operador solo ve; guardar exige `vidrieras.administrar_portal` y alcance total).
 * Lo de otra empresa no se ve nunca: el repositorio filtra por la empresa del contexto y la base por RLS.
 */
export function crearConsultasDePortal(d: DependenciasDeConsultasDePortal) {
  return {
    /** El sitio de la empresa del contexto (`sitio` en `null` si todavía no lo guardó), su dirección y cuántas tarjetas del portal mostraría. */
    verSitio(
      contexto: ContextoOperativo,
    ): Promise<Resultado<SitioParaAdministrar, MotivoDeRechazo | ErrorDePersistencia>> {
      return d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_CONSULTAS.verSitio.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const empresa = empresaId(contexto.empresaId);
          const portal = await tx.portales.delaEmpresa(empresa);
          return ok({
            sitio: await tx.sitios.delaEmpresa(empresa),
            host: await tx.hostsPropios.activoDe("SITIO"),
            hayAlojamiento: await tx.sitios.hayAlojamiento(empresa),
            tarjetasVisibles: portal?.tarjetas.filter((t) => t.visible).length ?? 0,
          });
        },
      );
    },
    /** El portal de la vidriera del contexto (o `null` si todavía no lo creó). */
    verPortalDeLaVidriera(
      contexto: ContextoOperativo,
    ): Promise<Resultado<PortalParaAdministrar | null, MotivoDeRechazo | ErrorDePersistencia>> {
      return d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_CONSULTAS.verPortalDeLaVidriera.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const empresa = empresaId(contexto.empresaId);
          const portal = await tx.portales.delaEmpresa(empresa);
          if (portal === null) return ok(null);
          // Solo las sucursales activas del alcance de quien pide (el repositorio filtra por empresa y la base por RLS).
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const visibles = (await tx.sucursales.listar(empresa)).filter(
            (s) => s.activa && (alcance === "TODAS" || alcance.includes(s.id)),
          );
          const sucursales: SucursalDelPortal[] = [];
          for (const s of visibles) {
            const carta = await tx.cartasPublicas.deLaSucursal(empresa, s.id);
            sucursales.push({
              id: s.id,
              nombre: s.nombre,
              cartaEnLinea: carta?.estado === "EN_LINEA",
            });
          }
          const cuentasDeImagen = (await tx.cuentasDeImagen.activas(empresa)).map((x) => x.cuenta);
          return ok({
            portal,
            rutaPublica: `/s/portal/${portal.codigo}`,
            sucursales,
            cuentasDeImagen,
          });
        },
      );
    },
  };
}

export type ConsultasDePortal = ReturnType<typeof crearConsultasDePortal>;
