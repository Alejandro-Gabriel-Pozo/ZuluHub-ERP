/**
 * El QR de la carta como PNG, armado en el navegador a partir del SVG que ya dibujó el servidor (nada viaja ni se guarda en el servidor).
 * Por qué PNG: un SVG no se guarda en Fotos ni se manda bien por WhatsApp, y en iPhone un enlace `data:` con `download` no baja nada.
 * El lado es un múltiplo ENTERO del lado del dibujo (módulos más margen) y el mínimo es `LADO_MINIMO_DEL_PNG`: cada módulo cae sobre píxeles enteros, sin bordes borrosos (un QR borroso se lee peor).
 */
export const LADO_MINIMO_DEL_PNG = 1024;

const LADO_DEL_DIBUJO = /^<svg\b.{0,400}?\sviewBox="0 0 (\d{1,4}) (\d{1,4})"/;

/** El lado del dibujo (en módulos, margen incluido) que declara el `viewBox` del SVG del servidor; `null` si el SVG no es de esa forma. */
export function ladoDelDibujo(svg: string): number | null {
  const encontrado = LADO_DEL_DIBUJO.exec(svg);
  const lado = Number(encontrado?.[1]);
  return encontrado?.[1] === encontrado?.[2] && lado > 0 ? lado : null;
}

/** El lado en píxeles: el menor múltiplo entero de `lado` que llega a `LADO_MINIMO_DEL_PNG`. */
export const ladoDelPng = (lado: number): number => lado * Math.ceil(LADO_MINIMO_DEL_PNG / lado);

const comoDataUri = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function cargarImagen(src: string): Promise<HTMLImageElement> {
  return new Promise((resolver, rechazar) => {
    const imagen = new Image();
    imagen.onload = () => resolver(imagen);
    imagen.onerror = () => rechazar(new Error("No se pudo leer el SVG del QR."));
    imagen.src = src;
  });
}

/** Dibuja `svg` en un lienzo fuera de pantalla (`OffscreenCanvas`: Safari 16.4 o más; en uno anterior rechaza y la pantalla deja el SVG) con fondo blanco, tamaño fijo y sin suavizado, y lo devuelve como PNG. Rechaza si el SVG no tiene la forma esperada o el navegador no puede armar el PNG. */
export async function qrComoPng(svg: string): Promise<Blob> {
  const dibujo = ladoDelDibujo(svg);
  if (dibujo === null) throw new Error("El SVG del QR no declara su lado.");
  const lado = ladoDelPng(dibujo);
  const imagen = await cargarImagen(comoDataUri(svg));
  if (typeof OffscreenCanvas === "undefined")
    throw new Error("El navegador no tiene lienzo fuera de pantalla.");
  const lienzo = new OffscreenCanvas(lado, lado);
  const contexto = lienzo.getContext("2d");
  if (contexto === null) throw new Error("El navegador no dibuja en un lienzo.");
  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, lado, lado);
  contexto.imageSmoothingEnabled = false;
  contexto.drawImage(imagen, 0, 0, lado, lado);
  return lienzo.convertToBlob({ type: "image/png" });
}

/** Verdadero en iPhone y iPad (también un iPad que se presenta como Mac): allí «Guardar imagen» sale de la hoja de compartir; en el resto, la descarga común del enlace. */
function esDispositivoDeApple(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator;
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

/** Si la hoja de compartir de archivos corresponde: un dispositivo de Apple cuyo navegador sabe compartir este archivo. */
export function sePuedeCompartir(archivo: File): boolean {
  return (
    esDispositivoDeApple() &&
    typeof navigator.canShare === "function" &&
    typeof navigator.share === "function" &&
    navigator.canShare({ files: [archivo] })
  );
}

let compartiendo = false;

export type ResultadoDeCompartir = "compartido" | "cancelado" | "fallo";

/**
 * Abre la hoja de compartir con el archivo. Se llama dentro del toque y sin esperas previas (Safari lo exige; por eso el PNG se arma antes).
 * Con la hoja abierta otro toque no abre una segunda (el navegador la rechaza): se ignora. Si la persona la cierra es «cancelado» y no se baja nada; «fallo» es cualquier otra razón (la pantalla cae a la descarga común).
 */
export async function compartirArchivo(archivo: File): Promise<ResultadoDeCompartir> {
  if (compartiendo) return "cancelado";
  compartiendo = true;
  try {
    await navigator.share({ files: [archivo] });
    return "compartido";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "cancelado" : "fallo";
  } finally {
    compartiendo = false;
  }
}
