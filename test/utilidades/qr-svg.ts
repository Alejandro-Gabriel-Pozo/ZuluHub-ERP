import jsQR from "jsqr";

/**
 * Lee un QR dibujado por `qrComoSvg` o `qrConLogoComoSvg` como lo haría un lector: lo pasa a píxeles (cada módulo, `escala` píxeles; el logo, de gris medio, como una imagen cualquiera) y se lo da a `jsqr`.
 * Devuelve el texto que decodifica, o `null` si no se puede leer. Solo entiende el formato de esos dos dibujos (rutas `M x y h w v1 h-w z`, un `rect` de fondo y de respaldo y una `image`).
 */
export function leerElQrDelSvg(svg: string, escala = 6): string | null {
  const lado = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)?.[1] ?? "0");
  if (lado === 0) return null;
  const px = lado * escala;
  const datos = new Uint8ClampedArray(px * px * 4).fill(255);
  const pintar = (x0: number, y0: number, ancho: number, alto: number, gris: number): void => {
    for (let y = Math.round(y0 * escala); y < Math.round((y0 + alto) * escala); y++) {
      for (let x = Math.round(x0 * escala); x < Math.round((x0 + ancho) * escala); x++) {
        const i = (y * px + x) * 4;
        datos[i] = datos[i + 1] = datos[i + 2] = gris;
        datos[i + 3] = 255;
      }
    }
  };
  const camino = /<path d="([^"]*)"/.exec(svg)?.[1] ?? "";
  for (const m of camino.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    pintar(Number(m[1]), Number(m[2]), Number(m[3]), 1, 0);
  }
  // El respaldo blanco (un `rect` con x e y) y el logo (una `image`, de gris medio: ni claro ni oscuro).
  for (const m of svg.matchAll(
    /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#ffffff"\/>/g,
  )) {
    pintar(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), 255);
  }
  for (const m of svg.matchAll(
    /<image x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g,
  )) {
    pintar(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), 128);
  }
  return jsQR(datos, px, px)?.data ?? null;
}
