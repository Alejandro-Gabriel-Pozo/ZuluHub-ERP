import { leerDireccionPegada } from "../capacidades/activos/direccion-externa";
import type { MemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import type { ImagenesExternas } from "../puertos/imagenes-externas";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { logoParaElQr } from "./logo-para-el-qr";

/**
 * El logo de la empresa para la hoja impresa, como `data:` WebP; `null` si no hay qué poner. Sale del `logoUrl` que armó `marca-de-impresion.ts` (la dirección canónica del logo de la
 * carta de la sucursal, con la cuenta ya comprobada como declarada y activa de ESA empresa) y se trae con el traedor seguro, AFUERA de la transacción de la consulta (una conexión
 * a la base no espera a un tercero). El navegador nunca pide nada afuera: la CSP solo deja imágenes propias y `data:`.
 * Cierra por el lado seguro: sin dirección, dirección que ya no se lee, traedor que falla o que se cuelga, o cualquier excepción, dan `null` y la hoja sale como sin logo; nunca rompe la
 * impresión. La memoria es la misma de los logos de la carta (clave con la empresa y la dirección exacta: un logo cambiado no hereda los bytes del anterior).
 * Chequeo: `src/composicion/logo-de-impresion.test.ts`.
 */
export async function logoDeImpresion(
  d: Readonly<{ traedor: Pick<ImagenesExternas, "traerLogo">; memoria: MemoriaDeLogos }>,
  empresa: EmpresaId,
  logoUrl: string | null,
): Promise<string | null> {
  if (logoUrl === null) return null;
  try {
    const leida = leerDireccionPegada(logoUrl);
    if (!leida.ok) return null;
    const { partes, direccionNormalizada } = leida.valor;
    return await logoParaElQr(
      d,
      `impresion|${empresa}|${direccionNormalizada}`,
      partes,
      // La cuenta ya la comprobó la lectura de la marca contra las cuentas ACTIVAS de la empresa; acá solo se vuelve a armar el destino por la misma puerta.
      [partes.cuenta],
    );
  } catch {
    return null;
  }
}
