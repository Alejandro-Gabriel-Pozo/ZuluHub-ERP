import qrcode from "qrcode-generator";

/**
 * Dibuja un código QR YA COMO SVG en el servidor: el texto (la dirección `otpauth://` del segundo factor, que lleva el
 * secreto; la URL del QR de una factura) no viaja a ningún dibujante del navegador ni a un servicio externo (h5-p8
 * §2.4 ter). Es el único lugar que importa `qrcode-generator` (regla de arquitectura `qr-solo-en-su-adaptador`): lo
 * usan la autenticación de plataforma y, desde F9, la factura (ADR-014: se extrae al tener dos usos reales).
 *
 * El SVG lo arma este archivo a partir de la matriz de módulos, con SOLO formas (`<rect>` y `<path>`): ningún
 * atributo de texto lleva el texto codificado. Fondo blanco y módulos negros con cuatro módulos de margen (la
 * «zona silenciosa» que pide el estándar), también en modo oscuro: un lector lee mal un QR invertido.
 *
 * El nivel de corrección de errores lo elige quien llama (cada uso tiene su motivo; no hay valor por omisión) y la
 * etiqueta de accesibilidad también: sin etiqueta el SVG no lleva `role` ni `aria-label` y la pone quien lo inserta.
 */

const MARGEN_EN_MODULOS = 4;
/** Nivel de corrección de errores del estándar: «L» 7 %, «M» 15 %, «Q» 25 %, «H» 30 %. */
export type NivelDeCorreccion = "L" | "M" | "Q" | "H";

/** La matriz de módulos del QR (`true` = módulo oscuro), de `texto` en modo bytes. */
export function matrizDelQr(
  texto: string,
  correccion: NivelDeCorreccion,
): readonly (readonly boolean[])[] {
  const qr = qrcode(0, correccion);
  // Sin modo: la librería usa «Byte» por defecto (`mode || 'Byte'`), el que sirve para una dirección `otpauth` o una URL.
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, fila) =>
    Array.from({ length: n }, (_, columna) => qr.isDark(fila, columna)),
  );
}

const ESCAPES_DE_ATRIBUTO: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

/** El SVG de la matriz: una forma por tramo horizontal de módulos oscuros. Con `etiqueta`, lleva `role="img"` y `aria-label`. */
export function svgDeLaMatriz(matriz: readonly (readonly boolean[])[], etiqueta?: string): string {
  const lado = matriz.length + 2 * MARGEN_EN_MODULOS;
  const tramos: string[] = [];
  matriz.forEach((fila, y) => {
    // Cada fila como texto de «1» (oscuro) y «0» (claro): los tramos de módulos oscuros consecutivos son los «1+».
    const texto = fila.map((oscuro) => (oscuro ? "1" : "0")).join("");
    for (const tramo of texto.matchAll(/1+/g)) {
      const ancho = tramo[0].length;
      tramos.push(
        `M${tramo.index + MARGEN_EN_MODULOS} ${y + MARGEN_EN_MODULOS}h${ancho}v1h-${ancho}z`,
      );
    }
  });
  const accesible =
    etiqueta === undefined
      ? ""
      : ` role="img" aria-label="${etiqueta.replace(/[&<>"]/g, (c) => ESCAPES_DE_ATRIBUTO[c] ?? c)}"`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"${accesible}>` +
    `<rect width="${lado}" height="${lado}" fill="#ffffff"/>` +
    `<path d="${tramos.join("")}" fill="#000000"/></svg>`
  );
}

export const qrComoSvg = (
  texto: string,
  correccion: NivelDeCorreccion,
  etiqueta?: string,
): string => svgDeLaMatriz(matrizDelQr(texto, correccion), etiqueta);

/**
 * El tope del logo en el centro de un QR: su respaldo blanco ocupa, como mucho, esta fracción del LADO del dibujo de módulos (sin el margen), o sea el 4 % del área, muy por debajo de lo que el nivel «H»
 * (30 % de corrección) recupera. UNA constante: quien llama no elige un logo más grande; si pide más, se reduce a este tope.
 */
export const FRACCION_MAXIMA_DEL_LOGO_EN_EL_QR = 0.2;

/** Solo un WebP en base64 (lo que entrega el traedor seguro del logo): lo demás no entra en el SVG. Lista de permitidos. */
const DATA_URI_DE_WEBP = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;

/** Dónde cae el logo en un QR de `modulos` por lado: un cuadrado centrado, con su respaldo blanco (un módulo de aire alrededor). Coordenadas del dibujo, con el margen ya sumado. */
export function geometriaDelLogoEnElQr(
  modulos: number,
  fraccion: number = FRACCION_MAXIMA_DEL_LOGO_EN_EL_QR,
): Readonly<{
  respaldo: Readonly<{ x: number; y: number; lado: number }>;
  logo: Readonly<{ x: number; y: number; lado: number }>;
}> {
  // Nunca más que el tope, aunque se pida más; y al menos 3 módulos de respaldo (uno de aire por lado y uno de logo).
  const tope = Math.min(fraccion, FRACCION_MAXIMA_DEL_LOGO_EN_EL_QR);
  const ladoDelRespaldo = Math.max(3, Math.floor(modulos * tope));
  const origen = MARGEN_EN_MODULOS + (modulos - ladoDelRespaldo) / 2;
  return {
    respaldo: { x: origen, y: origen, lado: ladoDelRespaldo },
    logo: { x: origen + 1, y: origen + 1, lado: ladoDelRespaldo - 2 },
  };
}

/**
 * El QR de `texto` (siempre nivel «H») con el logo de la empresa en el centro, embebido como `data:` WebP dentro del propio SVG (así el archivo que se descarga se ve igual en cualquier lado, sin pedir nada).
 * El logo va sobre un respaldo blanco y ocupa a lo sumo `FRACCION_MAXIMA_DEL_LOGO_EN_EL_QR`. Falla cerrado: un `data:` que no es un WebP en base64 devuelve el QR SIN logo (un QR sin logo se lee igual).
 * El texto codificado no aparece en ningún atributo; el único dato nuevo del SVG es el logo.
 */
export function qrConLogoComoSvg(
  texto: string,
  logoComoDataUri: string,
  etiqueta?: string,
  fraccion: number = FRACCION_MAXIMA_DEL_LOGO_EN_EL_QR,
): string {
  const matriz = matrizDelQr(texto, "H");
  const base = svgDeLaMatriz(matriz, etiqueta);
  if (!DATA_URI_DE_WEBP.test(logoComoDataUri)) return base;
  const g = geometriaDelLogoEnElQr(matriz.length, fraccion);
  const centro =
    `<rect x="${g.respaldo.x}" y="${g.respaldo.y}" width="${g.respaldo.lado}" height="${g.respaldo.lado}" fill="#ffffff"/>` +
    `<image x="${g.logo.x}" y="${g.logo.y}" width="${g.logo.lado}" height="${g.logo.lado}" preserveAspectRatio="xMidYMid meet" href="${logoComoDataUri}"/>`;
  return base.replace(/<\/svg>$/, `${centro}</svg>`);
}
