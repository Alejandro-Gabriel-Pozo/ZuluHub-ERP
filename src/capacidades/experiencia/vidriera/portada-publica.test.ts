import { describe, expect, it, vi } from "vitest";
import { direccionCanonica, type PartesDeDireccion } from "../../activos/direccion-externa";
import { crearMemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { VidrieraPublicada } from "../../../puertos/vidriera-publica";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { AlcanceDelHost } from "../puerta";
import {
  portadaPublicaDeLaCarta,
  rutaDeLaPortadaServida,
  type DependenciasDeLaPortadaPublica,
} from "./portada-publica";

const HOST = { marcaId: "marca-1", duenio: { tipo: "MARCA" } } as unknown as AlcanceDelHost;
const PARTES: PartesDeDireccion = {
  proveedor: "CLOUDINARY",
  cuenta: "demo",
  idPublico: "portadas/cafe",
  version: "1700000001",
  extension: "jpg",
};
const BYTES = new Uint8Array([4, 5, 6]);

const vidrieraConPortada = (
  portada: PartesDeDireccion | null,
  codigo = "cafe-1",
  cuentasDeImagen: readonly string[] = ["demo"],
): VidrieraPublicada =>
  ({
    id: "v1",
    codigo,
    identidad: { portada, logo: null },
    cuentasDeImagen,
  }) as unknown as VidrieraPublicada;

function armar(
  vidriera: VidrieraPublicada | null,
  traedor: ImagenesExternas["traerImagenDelPortal"] = () => Promise.resolve(ok(BYTES)),
) {
  const porCodigo = vi.fn(() => Promise.resolve(vidriera));
  const traerImagenDelPortal = vi.fn(traedor);
  const dependencias: DependenciasDeLaPortadaPublica = {
    vidriera: { porCodigo },
    traedor: { traerImagenDelPortal },
    memoria: crearMemoriaDeLogos(() => 0),
  };
  return { dependencias, porCodigo, traerImagenDelPortal };
}

const pedir = (d: DependenciasDeLaPortadaPublica, tramo = "1700000001.webp", codigo = "cafe-1") =>
  portadaPublicaDeLaCarta(d, HOST, codigo, tramo);

describe("rutaDeLaPortadaServida", () => {
  it("cuelga de la carta y lleva la versión con el sufijo .webp", () => {
    expect(rutaDeLaPortadaServida("/cafe-1", "1700000001")).toBe("/cafe-1/portada/1700000001.webp");
    expect(rutaDeLaPortadaServida("", "7")).toBe("/portada/7.webp");
  });
});

describe("portadaPublicaDeLaCarta: lo que se sirve", () => {
  it("la versión guardada: pide el destino exacto (cuenta de la carta, transformación de la imagen del portal) y entrega los bytes", async () => {
    const { dependencias, porCodigo, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES));
    expect(await pedir(dependencias)).toBe(BYTES);
    expect(porCodigo).toHaveBeenCalledWith(HOST, "cafe-1");
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
    expect(traerImagenDelPortal.mock.calls[0]?.[0]).toMatchObject({
      host: "res.cloudinary.com",
      variante: "PORTAL",
    });
    expect(traerImagenDelPortal.mock.calls[0]?.[0].url).toContain("/v1700000001/portadas/cafe.jpg");
  });

  it("la segunda visita sale de la memoria, no del tercero (la carta se vuelve a mirar siempre)", async () => {
    const { dependencias, porCodigo, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES));
    await pedir(dependencias);
    await pedir(dependencias);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
    expect(porCodigo).toHaveBeenCalledTimes(2);
  });

  it("20 visitas a la vez, una sola conexión saliente", async () => {
    const { dependencias, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES), async () => {
      await new Promise((r) => setTimeout(r, 20));
      return ok(BYTES);
    });
    const todas = await Promise.all(Array.from({ length: 20 }, () => pedir(dependencias)));
    expect(todas.every((b) => b === BYTES)).toBe(true);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });
});

describe("portadaPublicaDeLaCarta: todo lo demás es la misma respuesta vacía", () => {
  it.each([
    ["sin el sufijo .webp", "1700000001"],
    ["con otra extensión", "1700000001.png"],
    ["vacío", ""],
  ])("un tramo %s no toca ni la carta", async (_n, tramo) => {
    const { dependencias, porCodigo, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES));
    expect(await pedir(dependencias, tramo)).toBeNull();
    expect(porCodigo).not.toHaveBeenCalled();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("una carta que no se sirve (otra marca, fuera de línea, sin plan): sin ir a internet", async () => {
    const { dependencias, traerImagenDelPortal } = armar(null);
    expect(await pedir(dependencias)).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("la cuenta de la portada no está entre las declaradas por la empresa de la carta (otra, retirada o ninguna): el mismo vacío y NINGÚN pedido saliente", async () => {
    for (const cuentas of [[], ["otra-cuenta"], ["demo2", "de-agencia"]]) {
      const { dependencias, traerImagenDelPortal } = armar(
        vidrieraConPortada(PARTES, "cafe-1", cuentas),
      );
      expect(await pedir(dependencias), cuentas.join(",")).toBeNull();
      expect(traerImagenDelPortal).not.toHaveBeenCalled();
    }
    const { dependencias, traerImagenDelPortal } = armar(
      vidrieraConPortada(PARTES, "cafe-1", ["otra", "demo"]),
    );
    expect(await pedir(dependencias)).toBe(BYTES);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });

  it("una carta sin portada", async () => {
    const { dependencias, traerImagenDelPortal } = armar(vidrieraConPortada(null));
    expect(await pedir(dependencias)).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it.each(["1699999999.webp", "1700000002.webp", "17000000010.webp", ".webp", "v1700000001.webp"])(
    "una versión vieja o inventada (%s) se corta ANTES de ir a internet",
    async (tramo) => {
      const { dependencias, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES));
      expect(await pedir(dependencias, tramo)).toBeNull();
      expect(traerImagenDelPortal).not.toHaveBeenCalled();
    },
  );

  it("unas partes que ya no pasan la forma del proveedor (dato malo de la base)", async () => {
    const { dependencias, traerImagenDelPortal } = armar(
      vidrieraConPortada({ ...PARTES, cuenta: "Cuenta Ajena!" }),
    );
    expect(await pedir(dependencias)).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });
});

describe("portadaPublicaDeLaCarta: cuando el tercero falla", () => {
  it("un fallo se recuerda: la visita siguiente no vuelve a salir", async () => {
    const { dependencias, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES), () =>
      Promise.resolve(err("TIEMPO_AGOTADO")),
    );
    expect(await pedir(dependencias)).toBeNull();
    expect(await pedir(dependencias)).toBeNull();
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });

  it("«ocupado» no se recuerda: es del momento, no de la imagen", async () => {
    let llamadas = 0;
    const { dependencias, traerImagenDelPortal } = armar(vidrieraConPortada(PARTES), () =>
      Promise.resolve(++llamadas === 1 ? err("OCUPADO" as const) : ok(BYTES)),
    );
    expect(await pedir(dependencias)).toBeNull();
    expect(await pedir(dependencias)).toBe(BYTES);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(2);
  });

  it("una portada cambiada no hereda el fallo ni los bytes de la anterior", async () => {
    const memoria = crearMemoriaDeLogos(() => 0);
    const traerImagenDelPortal = vi.fn<ImagenesExternas["traerImagenDelPortal"]>((d) =>
      Promise.resolve(
        d.url.includes("/v1700000001/") ? err("NO_ES_UNA_IMAGEN" as const) : ok(BYTES),
      ),
    );
    const con = (portada: PartesDeDireccion): DependenciasDeLaPortadaPublica => ({
      vidriera: { porCodigo: () => Promise.resolve(vidrieraConPortada(portada)) },
      traedor: { traerImagenDelPortal },
      memoria,
    });
    expect(await pedir(con(PARTES))).toBeNull();
    expect(await pedir(con({ ...PARTES, version: "1800000000" }), "1800000000.webp")).toBe(BYTES);
  });

  it("la misma imagen en otra carta se trae aparte (la clave lleva el código)", async () => {
    const memoria = crearMemoriaDeLogos(() => 0);
    const traerImagenDelPortal = vi.fn(() => Promise.resolve(ok(BYTES)));
    const de = (codigo: string): DependenciasDeLaPortadaPublica => ({
      vidriera: { porCodigo: () => Promise.resolve(vidrieraConPortada(PARTES, codigo)) },
      traedor: { traerImagenDelPortal },
      memoria,
    });
    await pedir(de("cafe-1"), "1700000001.webp", "cafe-1");
    await pedir(de("cafe-2"), "1700000001.webp", "cafe-2");
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(2);
  });

  it("la portada y el logo de la misma dirección no comparten memoria (la clave lleva «portada»)", async () => {
    const memoria = crearMemoriaDeLogos(() => 0);
    const traerImagenDelPortal = vi.fn(() => Promise.resolve(ok(BYTES)));
    const dependencias: DependenciasDeLaPortadaPublica = {
      vidriera: { porCodigo: () => Promise.resolve(vidrieraConPortada(PARTES)) },
      traedor: { traerImagenDelPortal },
      memoria,
    };
    const otros = new Uint8Array([9]);
    // Algo ya guardado en la memoria bajo la clave del LOGO de esa misma carta y dirección no se sirve como portada.
    await memoria.obtener(`cafe-1|${direccionCanonica(PARTES)}`, () => Promise.resolve(ok(otros)));
    expect(await pedir(dependencias)).toBe(BYTES);
  });
});
