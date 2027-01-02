import type { SitioPublicado } from "../../../puertos/sitio-publico";
import { direccionCanonica } from "../metadatos";
import { EXTENSION_DE_LOGO_SERVIDO } from "../vidriera/logo-publico";
import { rutaPublicaDeLaCarta } from "../vidriera/ruta-publica";

/**
 * La vista del sitio público, lista para pintar: función PURA. El texto se parte en párrafos y renglones (nunca se interpreta como marcado). Las fotos se sirven desde
 * el propio host del sitio; la carta se enlaza en SU host (los QR y sus direcciones no cambian).
 */
export type TarjetaDelSitioVista = Readonly<{
  nombre: string;
  telefono: string | null;
  hrefDelTelefono: string | null;
  foto: string | null;
  carta: Readonly<{ href: string; texto: string }> | null;
}>;

export type VistaDelSitio = Readonly<{
  encabezado: string;
  parrafos: readonly (readonly string[])[];
  tituloDeSucursales: string | null;
  tarjetas: readonly TarjetaDelSitioVista[];
  alojamiento: readonly Readonly<{
    nombre: string;
    telefono: string | null;
    hrefDelTelefono: string | null;
    tipos: readonly Readonly<{ nombre: string; capacidad: string }>[];
  }>[];
}>;

export type TextosDelSitio = Readonly<{
  /** Con el marcador `{nombre}`. */
  verLaCarta: string;
  hastaUnaPersona: string;
  /** Con el marcador `{n}`. */
  hastaVarias: string;
}>;

const hrefDe = (telefono: string | null): string | null => {
  const digitos = telefono?.replace(/[^0-9]/g, "") ?? "";
  return digitos === "" ? null : `tel:${digitos}`;
};

export const rutaDeLaFotoDelSitio = (indice: number, version: string): string =>
  `/foto/${String(indice)}/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

export function armarVistaDelSitio(sitio: SitioPublicado, textos: TextosDelSitio): VistaDelSitio {
  return {
    encabezado: sitio.encabezado,
    parrafos: sitio.texto === null ? [] : sitio.texto.split("\n\n").map((p) => p.split("\n")),
    tituloDeSucursales: sitio.tarjetas.length === 0 ? null : sitio.tituloDeSucursales,
    tarjetas: sitio.tarjetas.map((t, indice) => {
      return {
        nombre: t.nombre,
        telefono: t.telefono,
        hrefDelTelefono: hrefDe(t.telefono),
        foto: t.foto === null ? null : rutaDeLaFotoDelSitio(indice, t.foto.version),
        carta:
          t.carta === null
            ? null
            : {
                href: direccionCanonica(t.carta.host, rutaPublicaDeLaCarta(t.carta)),
                texto: textos.verLaCarta.replaceAll("{nombre}", t.nombre),
              },
      };
    }),
    alojamiento: sitio.alojamiento.map((s) => ({
      nombre: s.nombre,
      telefono: s.telefono,
      hrefDelTelefono: hrefDe(s.telefono),
      tipos: s.tipos.map((t) => ({
        nombre: t.nombre,
        capacidad:
          t.plazas === 1
            ? textos.hastaUnaPersona
            : textos.hastaVarias.replaceAll("{n}", String(t.plazas)),
      })),
    })),
  };
}
