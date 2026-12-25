import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { direccionCanonica } from "../capacidades/activos/direccion-externa";
import {
  logoParaImprimirDeLaSucursal,
  type PiezasDelLogoParaImprimir,
} from "../modulos/catalogo/publico";
import {
  crearRepositorioDeDatosFiscales,
  crearRepositorioDeDomicilios,
  crearRepositorioDeEmisores,
  versionVigente,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import {
  crearRepositorioDeEmpresas,
  crearRepositorioDeSucursales,
  type EmpresasDb,
} from "../modulos/empresas/publico";
import type { LecturaDelMembrete } from "../modulos/presupuestos/publico";
import { formatearDomicilio } from "../primitivas/domicilio/domicilio";
import type { EmpresaId, SucursalId } from "../primitivas/identificadores/marca";

/**
 * El membrete del PDF de un presupuesto, leído de donde vive cada dato (DEC-VEN-126): razón social y domicilio de los Datos fiscales vigentes del emisor principal (los de la factura), CUIT de la
 * empresa, contacto de la sucursal y logo por el MISMO resolvedor de la factura. Corre sobre la conexión de la transacción del caso de uso, así que las políticas de la base aíslan por empresa.
 */
export type PiezasDelMembrete = PiezasDelLogoParaImprimir;

/** El único punto de entrada al logo: hoy delega en el de la factura. Cuando Fiscal publique su resolvedor único, se cambia acá. */
const logoDelPresupuesto = (piezas: PiezasDelMembrete, empresa: EmpresaId, sucursal: SucursalId) =>
  logoParaImprimirDeLaSucursal(piezas, empresa, sucursal);

export function armarMembreteDePresupuesto(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
  piezas: PiezasDelMembrete,
): LecturaDelMembrete {
  const empresas = crearRepositorioDeEmpresas(db.withTables<EmpresasDb>());
  const sucursales = crearRepositorioDeSucursales(db.withTables<EmpresasDb>());
  const emisores = crearRepositorioDeEmisores(db.withTables<FiscalDb>());
  const datosFiscales = crearRepositorioDeDatosFiscales(db.withTables<FiscalDb>());
  const domicilios = crearRepositorioDeDomicilios(db.withTables<FiscalDb>());
  /** Los Datos fiscales vigentes del emisor principal (los de la factura), o `null`. */
  const datosFiscalesVigentes = async (empresa: EmpresaId, ahora: Date) => {
    const emisor = await emisores.delPrincipal(empresa);
    return emisor === null
      ? null
      : versionVigente(await datosFiscales.confirmadas(empresa, emisor.id), ahora);
  };
  return {
    async razonSocial(empresa, ahora) {
      return (await datosFiscalesVigentes(empresa, ahora))?.razonSocial ?? null;
    },
    async leer(empresa, sucursalDelPresupuesto, ahora) {
      const datosDeLaEmpresa = await empresas.obtener(empresa);
      const sucursal = await sucursales.obtener(empresa, sucursalDelPresupuesto);
      // Las claves foráneas lo garantizan: que falte es un defecto.
      if (datosDeLaEmpresa === null || sucursal === null) {
        throw new Error("el membrete no se puede leer");
      }
      const datos = await datosFiscalesVigentes(empresa, ahora);
      const domicilio =
        datos === null ? null : await domicilios.obtener(empresa, datos.domicilioFiscalId);
      const logo = await logoDelPresupuesto(piezas, empresa, sucursalDelPresupuesto);
      return {
        razonSocial: datos?.razonSocial ?? null,
        cuit: datosDeLaEmpresa.cuit,
        domicilio: domicilio === null ? null : formatearDomicilio(domicilio.domicilio),
        telefono: sucursal.contacto.telefono,
        correo: sucursal.contacto.correo,
        web: sucursal.contacto.web,
        logoUrl: logo === null ? null : direccionCanonica(logo),
      };
    },
  };
}
