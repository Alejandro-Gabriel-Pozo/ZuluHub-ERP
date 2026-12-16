import { describe, expect, it } from "vitest";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { empresaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ErrorDeTraida } from "../puertos/imagenes-externas";
import { logoDeImpresion } from "./logo-de-impresion";

/**
 * El logo de la hoja impresa (DEC-FIS-052): se trae por el traedor seguro, afuera de la transacción, con la memoria de los logos de la carta; cualquier fallo da `null`
 * (la hoja sale sin logo). Acá el traedor es un falso que cuenta los viajes.
 */

const URL_DEL_LOGO = "https://res.cloudinary.com/mi-cuenta/image/upload/v1700000000/logo.webp";
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46]);
const A = empresaId("empresa-a");
const B = empresaId("empresa-b");

function armar(
  resultado: () => Promise<
    ReturnType<typeof ok<Uint8Array>> | ReturnType<typeof err<ErrorDeTraida>>
  >,
) {
  const destinos: unknown[] = [];
  const traedor = {
    traerLogo: (destino: unknown) => {
      destinos.push(destino);
      return resultado();
    },
  };
  const memoria = crearMemoriaDeLogos(() => 0);
  return { d: { traedor, memoria } as Parameters<typeof logoDeImpresion>[0], destinos };
}

describe("logoDeImpresion", () => {
  it("el logo traído sale como data: WebP en base64", async () => {
    const { d, destinos } = armar(() => Promise.resolve(ok(WEBP)));
    expect(await logoDeImpresion(d, A, URL_DEL_LOGO)).toBe(
      `data:image/webp;base64,${Buffer.from(WEBP).toString("base64")}`,
    );
    expect(destinos).toHaveLength(1);
  });

  it("sin dirección no sale a ninguna parte", async () => {
    const { d, destinos } = armar(() => Promise.resolve(ok(WEBP)));
    expect(await logoDeImpresion(d, A, null)).toBeNull();
    expect(destinos).toHaveLength(0);
  });

  it.each([
    "http://evil.test/mi-cuenta/image/upload/v1/logo.webp",
    "https://res.cloudinary.com.evil.test/mi-cuenta/image/upload/v1/logo.webp",
    "https://res.cloudinary.com/mi-cuenta/video/upload/v1/logo.webp",
    "no es una dirección",
    "",
  ])("una dirección que el proveedor no admite (%s) no se pide", async (direccion) => {
    const { d, destinos } = armar(() => Promise.resolve(ok(WEBP)));
    expect(await logoDeImpresion(d, A, direccion)).toBeNull();
    expect(destinos).toHaveLength(0);
  });

  it("si el traedor falla o se cuelga, o lanza, da null y no rompe", async () => {
    for (const falla of [
      () => Promise.resolve(err<ErrorDeTraida>("TIEMPO_AGOTADO")),
      () => Promise.resolve(err<ErrorDeTraida>("NO_ES_UNA_IMAGEN")),
      () => Promise.reject(new Error("sin red")),
    ]) {
      const { d } = armar(falla);
      expect(await logoDeImpresion(d, A, URL_DEL_LOGO)).toBeNull();
    }
  });

  it("repetir la impresión o pedirla a la vez es UN solo viaje por empresa y logo; otra empresa no comparte lo traído", async () => {
    const { d, destinos } = armar(() => Promise.resolve(ok(WEBP)));
    const [uno, dos] = await Promise.all([
      logoDeImpresion(d, A, URL_DEL_LOGO),
      logoDeImpresion(d, A, URL_DEL_LOGO),
    ]);
    expect(uno).toBe(dos);
    expect(await logoDeImpresion(d, A, URL_DEL_LOGO)).toBe(uno);
    expect(destinos).toHaveLength(1);
    await logoDeImpresion(d, B, URL_DEL_LOGO);
    expect(destinos).toHaveLength(2);
  });
});
