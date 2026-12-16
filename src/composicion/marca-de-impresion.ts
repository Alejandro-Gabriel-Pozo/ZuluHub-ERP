import { direccionCanonica } from "../capacidades/activos/direccion-externa";
import {
  logoParaImprimirDeLaSucursal,
  type PiezasDelLogoParaImprimir,
} from "../modulos/catalogo/publico";
import type { MarcaParaImprimir } from "../modulos/fiscal/publico";
import type { EmpresaId, SucursalId } from "../primitivas/identificadores/marca";

/**
 * La marca con que se imprime un comprobante: lo que la empresa tiene cargado para esa SUCURSAL, y nada más.
 *
 * - Logo: el que decide `logoParaImprimirDeLaSucursal` (módulo catálogo: hoy el de la carta de la sucursal; el logo propio de la sucursal entrará ahí como primer eslabón, DEC-FIS-052).
 *   Sale como la dirección canónica del proveedor, nunca como bytes: quien lo trae lo hace por el traedor seguro (`logo-de-impresion.ts`).
 * - Nombre de fantasía y color: siguen sin dato por empresa (D-112, dueño, 04/11/2026): `null`. Solo el logo se levanta.
 *
 * Previene: que la hoja o el PDF decidan de dónde sale el logo. Chequeo: `test/integracion/fiscal-logo-de-impresion.test.ts`.
 */

export const MARCA_DE_IMPRESION_VACIA: MarcaParaImprimir = {
  nombreDeFantasia: null,
  logoUrl: null,
  colorPrincipal: null,
};

export type MarcaDeImpresion = Readonly<{
  deLaEmpresa(empresa: EmpresaId, sucursal: SucursalId): Promise<MarcaParaImprimir>;
}>;

export function crearMarcaDeImpresion(piezas: PiezasDelLogoParaImprimir): MarcaDeImpresion {
  return {
    async deLaEmpresa(empresa, sucursal) {
      const logo = await logoParaImprimirDeLaSucursal(piezas, empresa, sucursal);
      return logo === null
        ? MARCA_DE_IMPRESION_VACIA
        : { ...MARCA_DE_IMPRESION_VACIA, logoUrl: direccionCanonica(logo) };
    },
  };
}
