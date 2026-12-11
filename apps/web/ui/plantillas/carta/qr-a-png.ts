/**
 * El QR de la carta como PNG, armado en el navegador a partir del SVG que ya dibujó el servidor (nada viaja ni se guarda en el servidor).
 * Por qué PNG: un SVG no se guarda en Fotos ni se manda bien por WhatsApp, y en iPhone un enlace `data:` con `download` no baja nada.
 * El lado es un múltiplo ENTERO del lado del dibujo (módulos más margen) y el mínimo es `LADO_MINIMO_DEL_PNG`: cada módulo cae sobre píxeles enteros, sin bordes borrosos (un QR borroso se lee peor).
 */
export const LADO_MINIMO_DEL_PNG = 1024;

const LADO_DEL_DIBUJO = /^<svg[^>]*\sviewBox="0 0 (\d{1,4}) \1"/;

/** El lado del dibujo (en módulos, margen incluido) que declara el `viewBox` del SVG del servidor; `null` si el SVG no es de esa forma. */
export function ladoDelDibujo(svg: string): number | null {
  const lado = Number(LADO_DEL_DIBUJO.exec(svg)?.[1]);
  return Number.isInteger(lado) && lado > 0 ? lado : null;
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

/** Dibuja `svg` en un lienzo blanco de tamaño fijo, sin suavizado, y lo devuelve como PNG. Rechaza si el SVG no tiene la forma esperada o el navegador no puede armar el PNG. */
export async function qrComoPng(svg: string): Promise<Blob> {
  const dibujo = ladoDelDibujo(svg);
  if (dibujo === null) throw new Error("El SVG del QR no declara su lado.");
  const lado = ladoDelPng(dibujo);
  const imagen = await cargarImagen(comoDataUri(svg));
  const lienzo = document.createElement("canvas");
  lienzo.width = lado;
  lienzo.height = lado;
  const contexto = lienzo.getContext("2d");
  if (contexto === null) throw new Error("El navegador no dibuja en un lienzo.");
  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, lado, lado);
  contexto.imageSmoothingEnabled = false;
  contexto.drawImage(imagen, 0, 0, lado, lado);
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob(
      (blob) => (blob === null ? rechazar(new Error("No se pudo armar el PNG.")) : resolver(blob)),
      "image/png",
    );
  });
}

/** Verdadero en iPhone y iPad (también un iPad que se presenta como Mac): allí «Guardar imagen» sale de la hoja de compartir; en el resto, la descarga común. */
function esDispositivoDeApple(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator;
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

let compartiendo = false;

export type ResultadoDeEntrega = "compartido" | "cancelado" | "descargado";

/**
 * Entrega el archivo: en un dispositivo de Apple con compartir archivos, la hoja de compartir (se llama SIN esperas previas: Safari exige que sea dentro del toque, por eso el PNG se arma antes);
 * si el usuario la cierra no se baja nada; si falla por otra razón o no existe, la descarga común con un enlace temporal.
 */
export async function entregarArchivo(archivo: File): Promise<ResultadoDeEntrega> {
  // Con la hoja de compartir abierta otro toque no abre una segunda (el navegador la rechaza): se ignora. La descarga común no se frena: cada toque baja su archivo.
  if (compartiendo) return "cancelado";
  if (
    esDispositivoDeApple() &&
    typeof navigator.canShare === "function" &&
    typeof navigator.share === "function" &&
    navigator.canShare({ files: [archivo] })
  ) {
    compartiendo = true;
    try {
      await navigator.share({ files: [archivo] });
      return "compartido";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelado";
    } finally {
      compartiendo = false;
    }
  }
  const direccion = URL.createObjectURL(archivo);
  const enlace = document.createElement("a");
  enlace.href = direccion;
  enlace.download = archivo.name;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // El navegador ya tomó el archivo al hacer clic; se suelta el enlace después para no perderlo en los que bajan de forma diferida.
  setTimeout(() => URL.revokeObjectURL(direccion), 60_000);
  return "descargado";
}
