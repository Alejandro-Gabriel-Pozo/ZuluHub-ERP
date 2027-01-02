import type { Kysely } from "kysely";
import { elPlanDejaServirLaCarta } from "../../capacidades/planes/derechos-de-la-carta";
import {
  armarSitioPublicado,
  crearLecturaPublicaDeSitios,
  type LecturaPublicaDeSitios,
} from "../../modulos/portal/publico";
import {
  crearLecturaDeModulosActivados,
  crearLecturaDePlanes,
  type LecturaDeModulosActivados,
  type LecturaDePlanes,
  type PlanesDb,
} from "../../modulos/planes/publico";
import type { SitioPublico } from "../../puertos/sitio-publico";
import type { TransaccionesPublicas } from "../../puertos/transacciones-publicas";
import { derechosDeLaEmpresaDeUnTenant } from "./derechos-de-uso";
import type { SinTablas } from "./transacciones";
import type { CatalogosDeLaCarta } from "./vidriera-publica";

export type TxPublicaDeSitio = Readonly<{
  sitios: LecturaPublicaDeSitios;
  planes: LecturaDePlanes;
  modulos: LecturaDeModulosActivados;
}>;

export const armarTxPublicaDeSitio = (db: Kysely<SinTablas>): TxPublicaDeSitio => ({
  sitios: crearLecturaPublicaDeSitios(db),
  planes: crearLecturaDePlanes(db.withTables<PlanesDb>()),
  modulos: crearLecturaDeModulosActivados(db.withTables<PlanesDb>()),
});

/**
 * `SitioPublico` sobre la puerta pública. En cada visita y en la misma foto se mira el plan con la MISMA regla que la carta y el portal (módulo `vidriera` y su perilla
 * pública; SUPUESTO, DEC-DOM-003: el sitio depende del módulo). Un fallo de la base se lanza: no se disfraza de «no disponible».
 */
export function crearSitioPublico(
  transacciones: TransaccionesPublicas<TxPublicaDeSitio>,
  reloj: Readonly<{ ahora(): Date }>,
  catalogos: CatalogosDeLaCarta,
): SitioPublico {
  return {
    async delHost(host) {
      const { duenio } = host;
      if (duenio.tipo !== "EMPRESA") return null;
      const leida = await transacciones.leer(async (tx) => {
        const leido = await tx.sitios.deLaEmpresa(duenio.empresaId);
        if (leido === null) return null;
        const sitio = armarSitioPublicado(leido, host);
        if (sitio === null) return null;
        const derechos = await derechosDeLaEmpresaDeUnTenant(tx.planes, catalogos, {
          tenant: leido.tenantId,
          empresa: leido.empresaId,
          ahora: reloj.ahora(),
        });
        const permite = elPlanDejaServirLaCarta({
          catalogoDeModulos: catalogos.catalogoDeModulos,
          modulo: "vidriera",
          perilla: "vidriera_por_qr",
          derechos,
          modulosActivados: await tx.modulos.deLaEmpresa(leido.empresaId),
        });
        return permite ? sitio : null;
      });
      if (!leida.ok) throw new Error(`no se pudo leer el sitio público: ${leida.error.tipo}`);
      return leida.valor;
    },
  };
}
