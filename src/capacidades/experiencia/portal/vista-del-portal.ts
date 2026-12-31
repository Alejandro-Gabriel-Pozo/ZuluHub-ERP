import type { PortalPublicado } from "../../../puertos/portal-publico";
import { rutaDelLogoServido } from "../vidriera/logo-publico";
import { colorDeLaCarta, type TextoSobreColor } from "../vidriera/color-de-la-vidriera";
import { rutaPublicaDeLaCarta } from "../vidriera/ruta-publica";

/**
 * La vista del portal público (la página que ve el comensal al escanear el QR de la empresa), ya lista para pintar: función PURA, sin base, red ni reloj. De lo que lee la puerta pública
 * (`PortalPublicado`) a lo que se dibuja:
 *  - **Variante A**: el listado de tarjetas (nombre, teléfono, foto), cada una con el enlace a la carta de su sucursal.
 *  - **Variante B**: la imagen con una zona por sucursal (un enlace con foco y nombre «Ver la carta de …») y, debajo, el MISMO listado de texto: la imagen no es la única forma de llegar.
 * Los colores son los guardados con el control de contraste de la carta (`colorDeLaCarta`: 7:1, el texto lo elige el sistema). La posición de una zona sale a una hoja de estilo con el nonce del pedido
 * (la CSP no deja atributos `style`): solo se escribe un número que ya tiene la forma de un porcentaje (`^\d{1,3}(\.\d{1,2})?$`); lo que no la tenga, la zona no se dibuja (nace cerrado).
 * Nada de lo que pega el comerciante llega acá: los nombres y teléfonos ya los validó el dominio al guardar, y las imágenes llegan como PARTES, nunca como dirección.
 */

/** Cómo se llega a cada imagen servida por nosotros (la CSP no deja imágenes de otro sitio); `null` si todavía no se sirve. */
export type RutasDeImagenDelPortal = Readonly<{
  imagen: string | null;
  /** El logo de la empresa para el encabezado (servido por el portal); `null` si no se muestra. */
  logo: string | null;
  /** La foto de la tarjeta que ocupa ese lugar del listado (de 0 en adelante, en el orden de `tarjetasEnOrden`). */
  foto: (indice: number) => string | null;
}>;

export type TextosDelPortalPublico = Readonly<{
  /** Con el marcador `{nombre}`. */
  verLaCarta: string;
  volverAlPortal: string;
  /** Lo que se ve cuando el portal no tiene línea superior ni título propios (vacío = «el de siempre»). */
  lineaPorDefecto: string;
  tituloPorDefecto: string;
}>;

export type ColorVisto = Readonly<{ hex: string; texto: TextoSobreColor }>;

export type TarjetaVista = Readonly<{
  nombre: string;
  telefono: string | null;
  /** `tel:` con los dígitos del teléfono; `null` si no tiene. */
  hrefDelTelefono: string | null;
  /** La carta de la sucursal, en el host de quien mira. */
  href: string;
  /** El nombre accesible del enlace: «Ver la carta de {nombre}». */
  etiqueta: string;
  foto: string | null;
  /** La clase CSS que pinta el color propio de esa sucursal (`pt0`, `pt1`…) o `null` si no tiene color; la regla sale en `css`. */
  clase: string | null;
  /** El logo de esa sucursal (el de su carta, servido por la ruta de la carta); `null` si no lo tiene o su cuenta no está declarada. */
  logo: string | null;
}>;

export type ZonaVista = Readonly<{
  /** La clase CSS que posiciona la zona (`pz0`, `pz1`…): la regla sale en `css`. */
  clase: string;
  nombre: string;
  href: string;
  etiqueta: string;
}>;

export type VistaDelPortal = Readonly<{
  variante: "A" | "B";
  lineaSuperior: string;
  titulo: string;
  encabezado: ColorVisto | null;
  pagina: ColorVisto | null;
  detras: ColorVisto | null;
  imagen: string | null;
  logo: string | null;
  tarjetas: readonly TarjetaVista[];
  zonas: readonly ZonaVista[];
  /** La hoja de estilo del portal (colores y posición de las zonas): solo números con forma de porcentaje y colores `#rrggbb` ya validados. */
  css: string;
}>;

const PORCENTAJE = /^\d{1,3}(?:\.\d{1,2})?$/;

const colorVisto = (hex: string | null): ColorVisto | null => {
  if (hex === null) return null;
  const c = colorDeLaCarta(hex);
  return c.ok ? { hex: c.valor.hex, texto: c.valor.textoSobreColor } : null;
};

/** El camino de los RECURSOS de una carta (su logo): cuelgan del código. El enlace a la carta en sí es su dirección pública (`rutaPublicaDeLaCarta`). */
const caminoDeRecursosDeCarta = (codigo: string): string => `/${encodeURIComponent(codigo)}`;

const soloDigitos = (t: string): string => t.replace(/[^0-9]/g, "");

const reemplazar = (plantilla: string, nombre: string): string =>
  plantilla.replaceAll("{nombre}", nombre);

function cssDelPortal(
  v: Readonly<{
    encabezado: ColorVisto | null;
    pagina: ColorVisto | null;
    detras: ColorVisto | null;
  }>,
  zonas: readonly Readonly<{ clase: string; x: string; y: string; ancho: string; alto: string }>[],
  coloresDeTarjetas: readonly Readonly<{ clase: string; color: ColorVisto }>[],
): string {
  const variable = (nombre: string, c: ColorVisto | null): string =>
    c === null
      ? ""
      : `--portal-${nombre}:${c.hex};--portal-${nombre}-texto:${c.texto === "BLANCO" ? "#ffffff" : "#000000"};`;
  const raiz = `${variable("encabezado", v.encabezado)}${variable("pagina", v.pagina)}${variable("detras", v.detras)}`;
  const reglas = zonas.map(
    (z) => `.${z.clase}{left:${z.x}%;top:${z.y}%;width:${z.ancho}%;height:${z.alto}%}`,
  );
  const tarjetas = coloresDeTarjetas.map((t) => `.${t.clase}{--portal-tarjeta:${t.color.hex}}`);
  return [raiz === "" ? "" : `:root{${raiz}}`, ...tarjetas, ...reglas].join("");
}

/** Las tarjetas en el orden en que se ven (por `orden`; a igual `orden`, el de la lectura): el lugar de cada una es el que usa la dirección de su foto. Una sola definición del orden. */
export const tarjetasEnOrden = (portal: PortalPublicado): PortalPublicado["tarjetas"] =>
  [...portal.tarjetas].sort((a, b) => a.orden - b.orden);

export function armarVistaDelPortal(
  portal: PortalPublicado,
  textos: TextosDelPortalPublico,
  rutas: RutasDeImagenDelPortal,
): VistaDelPortal {
  const encabezado = colorVisto(portal.colorEncabezado);
  const pagina = colorVisto(portal.colorPagina);
  const detras = colorVisto(portal.colorDetras);
  const coloresDeTarjetas: { clase: string; color: ColorVisto }[] = [];
  const enOrden = tarjetasEnOrden(portal);
  const tarjetasDeTodas: TarjetaVista[] = enOrden.map((t, indice) => {
    const digitos = t.telefono === null ? "" : soloDigitos(t.telefono);
    // La identidad de la sucursal: su color propio (con el contraste de la carta) y el logo de su carta, que sale por la ruta de la propia carta.
    const color = colorVisto(t.color);
    const clase = color === null ? null : `pt${String(indice)}`;
    if (color !== null && clase !== null) coloresDeTarjetas.push({ clase, color });
    return {
      clase,
      logo:
        t.logo === null
          ? null
          : rutaDelLogoServido(caminoDeRecursosDeCarta(t.codigoDeCarta), t.logo.version),
      nombre: t.nombre,
      telefono: t.telefono,
      hrefDelTelefono: digitos === "" ? null : `tel:${digitos}`,
      href: rutaPublicaDeLaCarta({
        codigo: t.codigoDeCarta,
        nombreDeDireccion: t.nombreDeDireccionDeCarta,
      }),
      etiqueta: reemplazar(textos.verLaCarta, t.nombre),
      foto: rutas.foto(indice),
    };
  });
  const conImagen = portal.variante === "B" && rutas.imagen !== null;
  const dibujables = conImagen
    ? portal.zonas.filter(
        (z) =>
          PORCENTAJE.test(z.x) &&
          PORCENTAJE.test(z.y) &&
          PORCENTAJE.test(z.ancho) &&
          PORCENTAJE.test(z.alto),
      )
    : [];
  // La B muestra la sucursal CON zona solo como zona (transparente, sobre la imagen) y la que NO tiene zona dibujable como tarjeta debajo, para que siga alcanzable (dueño, 03/12/2026: «Sí, tarjeta para la
  // que no tenga zona»). La A, y la B sin imagen, muestran todas las tarjetas. La zona se une a su tarjeta por la carta de la sucursal.
  const conZona = new Set(dibujables.map((z) => z.codigoDeCarta));
  const tarjetas = tarjetasDeTodas.filter((_, i) => !conZona.has(enOrden[i]?.codigoDeCarta ?? ""));
  const zonas: ZonaVista[] = dibujables.map((z, i) => ({
    clase: `pz${String(i)}`,
    nombre: z.nombre,
    href: rutaPublicaDeLaCarta({
      codigo: z.codigoDeCarta,
      nombreDeDireccion: z.nombreDeDireccionDeCarta,
    }),
    etiqueta: reemplazar(textos.verLaCarta, z.nombre),
  }));
  return {
    variante: portal.variante,
    lineaSuperior: portal.lineaSuperior ?? textos.lineaPorDefecto,
    titulo: portal.titulo ?? textos.tituloPorDefecto,
    encabezado,
    pagina,
    detras,
    imagen: conImagen ? rutas.imagen : null,
    logo: rutas.logo,
    tarjetas,
    zonas,
    css: cssDelPortal(
      { encabezado, pagina, detras },
      dibujables.map((z, i) => ({
        clase: `pz${String(i)}`,
        x: z.x,
        y: z.y,
        ancho: z.ancho,
        alto: z.alto,
      })),
      coloresDeTarjetas,
    ),
  };
}
