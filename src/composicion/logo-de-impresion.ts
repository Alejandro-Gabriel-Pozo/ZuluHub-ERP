import {
  armarDestinoDeLogoParaPdf,
  leerDireccionPegada,
  type PartesDeDireccion,
} from "../capacidades/activos/direccion-externa";
import type { MemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import type { ImagenesExternas } from "../puertos/imagenes-externas";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import { logoParaElQr } from "./logo-para-el-qr";

/**
 * El logo de la empresa para la hoja impresa, como `data:`; `null` si no hay qué poner. Sale del `logoUrl` que armó `marca-de-impresion.ts` (la dirección canónica del logo de la
 * carta de la sucursal, con la cuenta ya comprobada como declarada y activa de ESA empresa) y se trae con el traedor seguro, AFUERA de la transacción de la consulta (una conexión
 * a la base no espera a un tercero). El navegador nunca pide nada afuera: la CSP solo deja imágenes propias y `data:`.
 * Cada destino pide SOLO el formato que usa (sin viaje doble): `PANTALLA` es el WebP de la hoja en pantalla; `PDF` es el JPEG sobre fondo blanco que pdfkit sí embebe (DEC-FIS-054).
 * Cierra por el lado seguro: sin dirección, dirección que ya no se lee, traedor que falla o que se cuelga, o cualquier excepción, dan `null` y la hoja o el PDF salen como sin logo; nunca rompe
 * la impresión ni bloquea un comprobante. Pero NO se calla: cada falla real queda en el registro del servidor con un motivo de lista cerrada (el código de la traída o `EXCEPCION`; nunca la
 * dirección, la empresa ni nada del cliente). La memoria es la misma de los logos de la carta, con la clave del formato, la empresa y la dirección exacta: un logo cambiado no hereda
 * los bytes del anterior y el WebP de la pantalla nunca se sirve al PDF.
 * Chequeo: `src/composicion/logo-de-impresion.test.ts`.
 */

export type FormatoDelLogo = "PANTALLA" | "PDF";

export type DependenciasDelLogo = Readonly<{
  traedor: Pick<ImagenesExternas, "traerLogo" | "traerLogoParaPdf">;
  memoria: MemoriaDeLogos;
  /** El registro del servidor (recibe una línea sin datos del cliente). Si falla, no cambia el resultado. */
  registrar?: (detalle: string) => void;
}>;

/** Lo que la composición de la web recibe para traer el logo de una hoja. */
export type LogoDeImpresion = (
  empresa: EmpresaId,
  logoUrl: string | null,
  formato: FormatoDelLogo,
) => Promise<string | null>;

/** Deja constancia de una falla del logo: solo el formato y un motivo de lista cerrada. */
export function avisarFallaDelLogo(
  d: Pick<DependenciasDelLogo, "registrar">,
  formato: FormatoDelLogo,
  motivo: string,
): void {
  try {
    d.registrar?.(`LOGO_DE_IMPRESION formato=${formato} motivo=${motivo}`);
  } catch {
    // Un registro que falla no puede tapar la impresión.
  }
}

async function logoParaElPdf(
  d: DependenciasDelLogo,
  clave: string,
  partes: PartesDeDireccion,
): Promise<string | null> {
  // La cuenta ya la comprobó la lectura de la marca contra las cuentas ACTIVAS de la empresa; acá solo se vuelve a armar el destino por la misma puerta.
  const destino = armarDestinoDeLogoParaPdf(partes, [partes.cuenta]);
  if (!destino.ok) {
    avisarFallaDelLogo(d, "PDF", destino.error);
    return null;
  }
  const bytes = await d.memoria.obtener(clave, async () => {
    const traido = await d.traedor.traerLogoParaPdf(destino.valor);
    if (traido.ok) return ok(traido.valor);
    avisarFallaDelLogo(d, "PDF", traido.error);
    return err({ transitorio: traido.error === "OCUPADO" });
  });
  return bytes === null ? null : `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;
}

export async function logoDeImpresion(
  d: DependenciasDelLogo,
  empresa: EmpresaId,
  logoUrl: string | null,
  formato: FormatoDelLogo = "PANTALLA",
): Promise<string | null> {
  if (logoUrl === null) return null;
  try {
    const leida = leerDireccionPegada(logoUrl);
    if (!leida.ok) {
      avisarFallaDelLogo(d, formato, leida.error);
      return null;
    }
    const { partes, direccionNormalizada } = leida.valor;
    if (formato === "PDF") {
      return await logoParaElPdf(d, `impresion-pdf|${empresa}|${direccionNormalizada}`, partes);
    }
    return await logoParaElQr(
      d,
      `impresion|${empresa}|${direccionNormalizada}`,
      partes,
      // La cuenta ya la comprobó la lectura de la marca contra las cuentas ACTIVAS de la empresa; acá solo se vuelve a armar el destino por la misma puerta.
      [partes.cuenta],
    );
  } catch {
    avisarFallaDelLogo(d, formato, "EXCEPCION");
    return null;
  }
}
