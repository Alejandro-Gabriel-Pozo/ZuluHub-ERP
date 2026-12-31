import {
  armarDestinoDeLogo,
  type PartesDeDireccion,
} from "../../../capacidades/activos/direccion-externa";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { RepositorioDeCartas } from "../persistencia/repositorio-de-cartas";
import type { RepositorioDeCuentasDeImagen } from "../persistencia/repositorio-de-cuentas-de-imagen";

/**
 * EL logo para imprimir de una sucursal (DEC-FIS-052, dueño, 15/12/2026): la única función que decide qué logo lleva un comprobante, para que la hoja y el PDF no sepan de dónde sale.
 * ORDEN DE RESOLUCIÓN (decisión del dueño, marca blanca «Nivel 1» y decisión 104: un logo propio por sucursal, que la sucursal sube desde el celular):
 *   1. el logo PROPIO de la sucursal: todavía no existe (su subida y su pantalla son un tramo aparte); cuando exista entra acá, como primer eslabón, sin tocar la hoja ni el PDF;
 *   2. el logo de la CARTA de esa sucursal (`vidriera_publica.logo_*`);
 *   3. ninguno: la hoja sale sin logo y sin hueco.
 * Un eslabón cuenta solo si la empresa tiene declarada y ACTIVA la cuenta de imágenes de su logo (la misma puerta, `armarDestinoDeLogo`, que usa la carta pública): una cuenta retirada, o unas
 * partes que la base guardó mal, lo dejan en `null`. La carta de OTRA sucursal o de la empresa no se hereda. Lee con la conexión de la transacción de quien llama (las políticas de la base filtran por empresa).
 * Previene: un logo de una cuenta de imágenes que la empresa retiró, o de otra sucursal. Chequeo: `test/integracion/fiscal-logo-de-impresion.test.ts` y `logo-para-imprimir.test.ts`.
 */
export type PiezasDelLogoParaImprimir = Readonly<{
  cartasPublicas: Pick<RepositorioDeCartas, "deLaSucursal">;
  cuentasDeImagen: Pick<RepositorioDeCuentasDeImagen, "activas">;
}>;

export async function logoParaImprimirDeLaSucursal(
  piezas: PiezasDelLogoParaImprimir,
  empresa: EmpresaId,
  sucursal: SucursalId,
): Promise<PartesDeDireccion | null> {
  const carta = await piezas.cartasPublicas.deLaSucursal(empresa, sucursal);
  const logo = carta?.logo ?? null;
  if (logo === null) return null;
  const activas = await piezas.cuentasDeImagen.activas(empresa);
  const cuentas = activas.filter((c) => c.proveedor === logo.proveedor).map((c) => c.cuenta);
  return armarDestinoDeLogo(logo, cuentas).ok ? logo : null;
}
