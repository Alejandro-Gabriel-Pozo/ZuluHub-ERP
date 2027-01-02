import { armarDestino, direccionCanonica } from "../../activos/direccion-externa";
import type { FalloDeTraida, MemoriaDeLogos } from "../../activos/memoria-de-logos";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../../activos/proveedores-de-imagen";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { SitioPublico } from "../../../puertos/sitio-publico";
import { indiceDeLaRuta } from "../portal/imagen-publica-del-portal";
import type { AlcanceDelHost } from "../puerta";
import { versionDeLaRuta } from "../vidriera/logo-publico";

/**
 * La foto de una tarjeta servida desde el host del sitio (`/foto/<lugar>/<versión>.webp`), con las mismas puertas que la del portal: el sitio se lee como la página, la
 * foto sale de lo LEÍDO, la versión tiene que ser la guardada antes de salir a ningún lado y la cuenta, una declarada por la empresa. Todo lo demás es `null`.
 */
export async function fotoPublicaDelSitio(
  dependencias: Readonly<{
    sitio: SitioPublico;
    traedor: Pick<ImagenesExternas, "traerImagenDelPortal">;
    memoria: MemoriaDeLogos;
  }>,
  host: AlcanceDelHost,
  lugar: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  const indice = indiceDeLaRuta(lugar);
  const version = versionDeLaRuta(tramoDeVersion);
  if (indice === null || version === null) return null;
  const sitio = await dependencias.sitio.delHost(host);
  const foto = sitio?.tarjetas[indice]?.foto ?? null;
  if (sitio === null || foto === null || foto.version !== version) return null;
  const destino = armarDestino(foto, ANCHO_DE_LA_FOTO_DE_TARJETA, sitio.cuentasDeImagen);
  if (!destino.ok) return null;
  const clave = `sitio|${sitio.empresaId}|${String(indice)}|${direccionCanonica(foto)}`;
  return dependencias.memoria.obtener(clave, async () => {
    const traido = await dependencias.traedor.traerImagenDelPortal(destino.valor);
    if (traido.ok) return ok(traido.valor);
    return err<FalloDeTraida>({ transitorio: traido.error === "OCUPADO" });
  });
}
