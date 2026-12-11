import jsQR from "jsqr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { tocar } from "../../pruebas/ayudas";
import { DireccionDeLaCarta } from "./DireccionDeLaCarta.cliente";
import {
  DIRECCION_DEL_QR_DE_PRUEBA,
  QR_DE_PRUEBA_CON_LOGO,
  QR_DE_PRUEBA_SIN_LOGO,
} from "./qr-de-prueba";
import { ladoDelDibujo, ladoDelPng, LADO_MINIMO_DEL_PNG } from "./qr-a-png";

/**
 * «Descargar QR» baja un PNG (Chromium real): dimensiones, PNG válido, fondo blanco, logo WebP presente, un archivo por toque, nada al servidor y la hoja de compartir de iPhone.
 * Lo que NO prueba: el comportamiento de Safari de verdad (ver el informe del PR).
 */
const WEBP_ROJO = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
const MODULOS = 21 + 8; // QR versión 1 con margen de 4 módulos por lado
/** Un QR de juguete con la forma del servidor: fondo blanco, un módulo negro de 3x3 en la esquina de adentro y, opcional, un logo de color en el centro. */
const svg = (conLogo: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MODULOS} ${MODULOS}" shape-rendering="crispEdges">` +
  `<rect width="${MODULOS}" height="${MODULOS}" fill="#ffffff"/><path d="M4 4h3v3h-3z" fill="#000000"/>` +
  (conLogo
    ? `<image x="12" y="12" width="5" height="5" preserveAspectRatio="xMidYMid meet" href="data:image/webp;base64,${WEBP_ROJO}"/>`
    : "") +
  "</svg>";
const direccion = (qrSvg: string | null) => ({
  titulo: "Dirección",
  valor: "https://app.ejemplo.test/CODIGO",
  copiar: "Copiar",
  copiado: "Enlace copiado",
  descargar: "Descargar QR",
  qrSvg,
  noDisponible: null,
});

const fetchReal = globalThis.fetch.bind(globalThis);
type Bajada = { nombre: string; href: string };
/** Intercepta lo que baja el navegador al tocar un enlace con `download`: anota el nombre y la dirección y cancela la descarga real. */
function interceptarDescargas(): Bajada[] {
  const bajadas: Bajada[] = [];
  const alTocar = (evento: Event) => {
    const enlace = (evento.target as Element).closest("a[download]");
    // Si la pantalla ya lo atendió (la hoja de compartir), no es una descarga.
    if (enlace === null || evento.defaultPrevented) return;
    evento.preventDefault();
    bajadas.push({
      nombre: enlace.getAttribute("download") ?? "",
      href: enlace.getAttribute("href") ?? "",
    });
  };
  document.addEventListener("click", alTocar);
  cierres.push(() => document.removeEventListener("click", alTocar));
  return bajadas;
}
const cierres: (() => void)[] = [];
const blobDe = async (href: string): Promise<Blob> => (await fetchReal(href)).blob();
/** Espera a que el enlace apunte al PNG ya armado (antes apunta al SVG). */
const esperarElPng = () =>
  vi.waitFor(
    () => expect(document.querySelector("a[download]")?.getAttribute("href")).toMatch(/^blob:/),
    { timeout: 15_000 },
  );
const descargar = () => page.getByRole("link", { name: "Descargar QR" });

async function pixeles(blob: Blob) {
  const mapa = await createImageBitmap(blob);
  const lienzo = new OffscreenCanvas(mapa.width, mapa.height);
  const contexto = lienzo.getContext("2d");
  if (contexto === null) throw new Error("sin lienzo");
  contexto.drawImage(mapa, 0, 0);
  return {
    ancho: mapa.width,
    alto: mapa.height,
    en: (x: number, y: number) => [...contexto.getImageData(x, y, 1, 1).data],
  };
}

afterEach(() => {
  for (const cerrar of cierres.splice(0)) cerrar();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("el PNG del QR", () => {
  it("el lado es un múltiplo entero del dibujo y llega al mínimo", () => {
    expect(ladoDelDibujo(svg(false))).toBe(MODULOS);
    expect(ladoDelDibujo("<svg></svg>")).toBeNull();
    expect(ladoDelDibujo('<svg viewBox="0 0 29 30">')).toBeNull();
    for (const lado of [29, 33, 41, 57, 177]) {
      expect(ladoDelPng(lado) % lado).toBe(0);
      expect(ladoDelPng(lado)).toBeGreaterThanOrEqual(LADO_MINIMO_DEL_PNG);
      expect(ladoDelPng(lado)).toBeLessThan(LADO_MINIMO_DEL_PNG + lado);
    }
  });

  it("baja un PNG válido, cuadrado, grande, con fondo blanco, módulos negros y el logo WebP", async () => {
    const bajadas = interceptarDescargas();
    await render(<DireccionDeLaCarta direccion={direccion(svg(true))} />);
    await esperarElPng();
    tocar(descargar());
    await vi.waitFor(() => expect(bajadas).toHaveLength(1), { timeout: 15_000 });
    const [bajada] = bajadas;
    expect(bajada?.nombre).toBe("qr-de-la-carta.png");
    const blob = await blobDe(bajada?.href ?? "");
    expect(blob.type).toBe("image/png");
    // Firma de un PNG: 89 50 4E 47 0D 0A 1A 0A.
    const cabecera = [...new Uint8Array(await blob.slice(0, 8).arrayBuffer())];
    expect(cabecera).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const p = await pixeles(blob);
    const lado = ladoDelPng(MODULOS);
    expect([p.ancho, p.alto]).toEqual([lado, lado]);
    expect(lado).toBeGreaterThanOrEqual(1024);
    const modulo = lado / MODULOS;
    // El margen es blanco opaco (nunca transparente, que en un visor oscuro se vería negro).
    expect(p.en(1, 1)).toEqual([255, 255, 255, 255]);
    expect(p.en(lado - 2, lado - 2)).toEqual([255, 255, 255, 255]);
    // El módulo negro, sobre píxeles enteros: sus bordes son negros y blancos puros, sin grises.
    expect(p.en(Math.floor(4.5 * modulo), Math.floor(4.5 * modulo))).toEqual([0, 0, 0, 255]);
    expect(p.en(Math.floor(7.5 * modulo), Math.floor(7.5 * modulo))).toEqual([255, 255, 255, 255]);
    // El logo embebido sale en el PNG: el centro tiene el color del WebP de prueba (un gris medio): ni el blanco del respaldo ni el negro de un módulo.
    const [r, , , a] = p.en(Math.floor(14.5 * modulo), Math.floor(14.5 * modulo));
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(60);
    expect(r).toBeLessThan(200);
  });

  it("con otro nombre de archivo (el del portal) baja ese nombre", async () => {
    const bajadas = interceptarDescargas();
    await render(
      <DireccionDeLaCarta direccion={direccion(svg(false))} archivo="qr-del-portal.png" />,
    );
    await esperarElPng();
    tocar(descargar());
    await vi.waitFor(() => expect(bajadas).toHaveLength(1), { timeout: 15_000 });
    expect(bajadas[0]?.nombre).toBe("qr-del-portal.png");
  });

  it("dos toques seguidos bajan dos archivos (uno por toque) y no escriben nada en el servidor", async () => {
    const bajadas = interceptarDescargas();
    await render(<DireccionDeLaCarta direccion={direccion(svg(false))} />);
    await esperarElPng();
    const red = vi.fn(() => Promise.reject(new Error("no debe salir nada")));
    vi.stubGlobal("fetch", red);
    const abrir = vi.spyOn(XMLHttpRequest.prototype, "open");
    const boton = descargar();
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => expect(bajadas).toHaveLength(2), { timeout: 15_000 });
    // Pasado un rato, siguen siendo dos: ni un tercero ni un reintento.
    await new Promise((r) => setTimeout(r, 100));
    expect(bajadas).toHaveLength(2);
    expect(bajadas.map((b) => b.nombre)).toEqual(["qr-de-la-carta.png", "qr-de-la-carta.png"]);
    expect(red).not.toHaveBeenCalled();
    expect(abrir).not.toHaveBeenCalled();
  });

  it("si el SVG no tiene la forma esperada baja el SVG (un archivo antes que ninguno)", async () => {
    const bajadas = interceptarDescargas();
    await render(<DireccionDeLaCarta direccion={direccion("<svg></svg>")} />);
    await new Promise((r) => setTimeout(r, 200));
    tocar(descargar());
    await vi.waitFor(() => expect(bajadas).toHaveLength(1), { timeout: 15_000 });
    expect(bajadas[0]?.nombre).toBe("qr-de-la-carta.svg");
    expect(bajadas[0]?.href).toMatch(/^data:image\/svg\+xml/);
  });

  it("sin QR no hay botón", async () => {
    await render(<DireccionDeLaCarta direccion={direccion(null)} />);
    expect(document.body.textContent).not.toContain("Descargar QR");
  });
});

/** Lo que pasa por el QR igual que por un lector: se dibuja a los píxeles reales del dispositivo y se decodifica. */
function leer(origen: CanvasImageSource, ancho: number, alto: number): string | null {
  const lienzo = new OffscreenCanvas(ancho, alto);
  const contexto = lienzo.getContext("2d");
  if (contexto === null) throw new Error("sin lienzo");
  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, ancho, alto);
  contexto.drawImage(origen, 0, 0, ancho, alto);
  const { data } = contexto.getImageData(0, 0, ancho, alto);
  return jsQR(data, ancho, alto)?.data ?? null;
}

describe("el QR se lee con un decodificador (QR real del servidor, nivel H)", () => {
  const URL_DE_LA_CARTA = DIRECCION_DEL_QR_DE_PRUEBA;
  const conLogo = QR_DE_PRUEBA_CON_LOGO;
  const sinLogo = QR_DE_PRUEBA_SIN_LOGO;

  it.each([
    ["con logo", conLogo],
    ["sin logo", sinLogo],
  ])("el PNG que se baja, %s, se lee", async (_nombre, qr) => {
    const bajadas = interceptarDescargas();
    await render(<DireccionDeLaCarta direccion={direccion(qr)} />);
    await esperarElPng();
    tocar(descargar());
    await vi.waitFor(() => expect(bajadas).toHaveLength(1), { timeout: 15_000 });
    const mapa = await createImageBitmap(await blobDe(bajadas[0]?.href ?? ""));
    expect(leer(mapa, mapa.width, mapa.height)).toBe(URL_DE_LA_CARTA);
  });

  it.each([
    ["con logo", conLogo],
    ["sin logo", sinLogo],
  ])(
    "el QR que se ve en pantalla, %s, se lee al tamaño real del celular (3 píxeles por píxel)",
    async (_nombre, qr) => {
      await render(<DireccionDeLaCarta direccion={direccion(qr)} />);
      const imagen = document.querySelector<HTMLImageElement>("img[data-qr]");
      if (imagen === null) throw new Error("no se mostró el QR");
      await imagen.decode();
      const { width, height } = imagen.getBoundingClientRect();
      expect(width).toBeGreaterThan(150);
      expect(leer(imagen, Math.round(width * 3), Math.round(height * 3))).toBe(URL_DE_LA_CARTA);
    },
  );
});

describe("en iPhone: la hoja de compartir", () => {
  function comoIphone(compartir: (datos: ShareData) => Promise<void>) {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
    );
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    const espia = vi.fn(compartir);
    Object.defineProperty(navigator, "share", { value: espia, configurable: true });
    return espia;
  }
  afterEach(() => {
    Reflect.deleteProperty(navigator, "canShare");
    Reflect.deleteProperty(navigator, "share");
  });

  it("comparte el PNG como archivo, dentro del toque, y no baja nada más", async () => {
    const bajadas = interceptarDescargas();
    const compartir = comoIphone(() => Promise.resolve());
    await render(<DireccionDeLaCarta direccion={direccion(svg(false))} />);
    const boton = descargar();
    // Con el PNG ya armado, el toque comparte en el mismo turno (Safari lo exige).
    await esperarElPng();
    tocar(boton);
    expect(compartir).toHaveBeenCalledTimes(1);
    const archivo = (compartir.mock.calls[0]?.[0] as ShareData).files?.[0];
    expect(archivo?.name).toBe("qr-de-la-carta.png");
    expect(archivo?.type).toBe("image/png");
    await new Promise((r) => setTimeout(r, 50));
    expect(bajadas).toHaveLength(0);
  });

  it("con la hoja abierta, otro toque no abre una segunda", async () => {
    interceptarDescargas();
    let cerrar: () => void = () => undefined;
    const compartir = comoIphone(() => new Promise<void>((r) => (cerrar = r)));
    await render(<DireccionDeLaCarta direccion={direccion(svg(false))} />);
    const boton = descargar();
    await esperarElPng();
    tocar(boton);
    tocar(boton);
    expect(compartir).toHaveBeenCalledTimes(1);
    cerrar();
  });

  it("si la persona cierra la hoja, no se baja nada; si falla por otra razón, se baja el archivo", async () => {
    const bajadas = interceptarDescargas();
    let error: Error = new DOMException("cerrada", "AbortError");
    comoIphone(() => Promise.reject(error));
    await render(<DireccionDeLaCarta direccion={direccion(svg(false))} />);
    const boton = descargar();
    await esperarElPng();
    tocar(boton);
    await new Promise((r) => setTimeout(r, 100));
    expect(bajadas).toHaveLength(0);
    error = new DOMException("no permitido", "NotAllowedError");
    tocar(boton);
    await vi.waitFor(() => expect(bajadas).toHaveLength(1), { timeout: 15_000 });
    expect(bajadas[0]?.nombre).toBe("qr-de-la-carta.png");
  });
});
