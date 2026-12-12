import { netoUnitarioDeUnPrecioConIva } from "../../../primitivas/dinero/precio-neto";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import { porcentajeDeAlicuota } from "./alicuota";
import type { ModoDePrecio } from "./calculo-de-renglones";
import type { LetraDeComprobante } from "./comprobante-emitido";
import type { RenglonCalculado } from "./comprobante-nuevo";
import { PRIMERA_VERSION_CON_NETO_EN_LA_A } from "./versiones-de-representacion";

/**
 * Si la hoja de ese comprobante imprime el precio unitario SIN IVA (versión 6, DEC-FIS-041): solo la Factura A (y sus notas) cuyo precio se
 * cargó con IVA incluido. La B y la C no cambian; la A cargada sin IVA ya tiene el neto; las versiones 1 a 5 reimprimen idéntico.
 */
export const conNetoEnLaA = (
  comprobante: Readonly<{ versionDeRepresentacion: number; modoDePrecio: ModoDePrecio }>,
  letra: LetraDeComprobante,
): boolean =>
  comprobante.versionDeRepresentacion >= PRIMERA_VERSION_CON_NETO_EN_LA_A &&
  letra === "A" &&
  comprobante.modoDePrecio === "IVA_INCLUIDO";

/**
 * El precio unitario que se imprime en el renglón, como texto decimal. Con `conNeto`, el neto de ese precio (4 decimales, DEC-FIS-042);
 * sin alícuota con IVA (exento, no gravado o ninguna) el precio ya es neto y sale tal cual. El importe de la línea NO cambia (sigue con
 * IVA) y lo informado a ARCA tampoco: el neto por alícuota sale de los totales.
 */
export function precioUnitarioImpreso(renglon: RenglonCalculado, conNeto: boolean): string {
  if (!conNeto || renglon.alicuota === null) return precioUnitarioATexto(renglon.precioUnitario);
  const porcentaje = porcentajeDeAlicuota(renglon.alicuota);
  if (porcentaje === null) return precioUnitarioATexto(renglon.precioUnitario);
  return precioUnitarioATexto(
    netoUnitarioDeUnPrecioConIva(renglon.precioUnitario, porcentaje, POLITICA_VIGENTE),
  );
}
