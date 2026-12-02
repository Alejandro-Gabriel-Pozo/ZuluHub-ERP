import {
  armarDestinoDeLogo,
  type PartesDeDireccion,
} from "../capacidades/activos/direccion-externa";
import type { MemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ImagenesExternas } from "../puertos/imagenes-externas";

/**
 * Los bytes de un logo para el centro de un QR, como `data:` WebP; `null` si no hay qué poner (sin logo, cuenta no declarada o activa, o el traedor no pudo): el QR sale entonces sin logo (falla cerrado,
 * un QR sin logo se lee igual). El logo se trae con el traedor seguro (nunca un fetch propio) y sin repetir viajes: `clave` es la de la memoria (quién y qué dirección exacta). UN solo lugar:
 * el portal y la carta arman así el logo de su QR.
 */
export async function logoParaElQr(
  d: Readonly<{ traedor: Pick<ImagenesExternas, "traerLogo">; memoria: MemoriaDeLogos }>,
  clave: string,
  partes: PartesDeDireccion,
  cuentasDeclaradas: readonly string[],
): Promise<string | null> {
  const destino = armarDestinoDeLogo(partes, cuentasDeclaradas);
  if (!destino.ok) return null;
  const bytes = await d.memoria.obtener(clave, async () => {
    const traido = await d.traedor.traerLogo(destino.valor);
    return traido.ok ? ok(traido.valor) : err({ transitorio: traido.error === "OCUPADO" });
  });
  return bytes === null ? null : `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`;
}
