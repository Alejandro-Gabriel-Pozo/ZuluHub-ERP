import { describe, expect, it, vi } from "vitest";
import type { PartesDeDireccion } from "../../activos/direccion-externa";
import { crearMemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { ProductoPublicado, VidrieraPublicada } from "../../../puertos/vidriera-publica";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { AlcanceDelHost } from "../puerta";
import { direccionDeProducto } from "./direccion";
import {
  fotoPublicaDelProducto,
  rutaDeLaFotoDelProducto,
  type DependenciasDeLaFotoPublica,
} from "./foto-publica";

/**
 * La foto de un producto servida desde la carta (DEC-CAT-044): el camino feliz y cada corte con `null`, sin salir a internet cuando no corresponde. Cubre la deuda de pruebas que dejaron
 * #917 y #934 (el archivo entró sin prueba propia y la mutación del grupo «vidriera (piezas puras)» quedó debajo del 95 %).
 */

const HOST = { marcaId: "marca-1", duenio: { tipo: "MARCA" } } as unknown as AlcanceDelHost;
const ID_DE_LA_CARTA = "v1";

const partes = (idPublico: string, version = "1700000000"): PartesDeDireccion => ({
  proveedor: "CLOUDINARY",
  cuenta: "demo",
  idPublico,
  version,
  extension: "jpg",
});

const producto = (id: string, nombre: string, foto: PartesDeDireccion | null): ProductoPublicado =>
  ({
    id,
    nombre,
    descripcion: null,
    agotado: false,
    foto: foto === null ? null : { partes: foto, alt: null, visible: true },
  }) as unknown as ProductoPublicado;

const CAFE = producto("p-cafe", "Café", partes("fotos/cafe"));
const MEDIALUNA = producto("p-medialuna", "Medialuna", partes("fotos/medialuna", "1800000000"));
const SIN_FOTO = producto("p-agua", "Agua", null);

const carta = (
  productos: readonly ProductoPublicado[] = [CAFE, MEDIALUNA, SIN_FOTO],
  codigo = "cafe-1",
  cuentasDeImagen: readonly string[] = ["demo"],
): VidrieraPublicada =>
  ({
    id: ID_DE_LA_CARTA,
    codigo,
    cuentasDeImagen,
    secciones: [{ productos: productos.slice(0, 1) }, { productos: productos.slice(1) }],
  }) as unknown as VidrieraPublicada;

const segmentoDe = (p: ProductoPublicado): string =>
  direccionDeProducto(ID_DE_LA_CARTA, { productoId: p.id, nombre: p.nombre }).segmento;

/** Bytes distintos por imagen: la prueba distingue qué foto se entregó. */
const bytesDe = (url: string): Uint8Array =>
  new Uint8Array(url.includes("medialuna") ? [2, 2] : [1, 1]);

function armar(
  vidriera: VidrieraPublicada | null,
  traedor: ImagenesExternas["traerImagenDelPortal"] = (d) => Promise.resolve(ok(bytesDe(d.url))),
  memoria = crearMemoriaDeLogos(() => 0),
) {
  const porCodigo = vi.fn(() => Promise.resolve(vidriera));
  const traerImagenDelPortal = vi.fn(traedor);
  const dependencias: DependenciasDeLaFotoPublica = {
    vidriera: { porCodigo },
    traedor: { traerImagenDelPortal },
    memoria,
  };
  return { dependencias, porCodigo, traerImagenDelPortal };
}

describe("rutaDeLaFotoDelProducto", () => {
  it("arma `<carta>/foto/<segmento>/<versión>.webp` y escapa el segmento", () => {
    expect(rutaDeLaFotoDelProducto("/cafe-1", "cafe-1a2b3c4d", "1700000000")).toBe(
      "/cafe-1/foto/cafe-1a2b3c4d/1700000000.webp",
    );
    expect(rutaDeLaFotoDelProducto("", "a b", "7")).toBe("/foto/a%20b/7.webp");
  });
});

describe("fotoPublicaDelProducto: lo que se sirve", () => {
  it("la foto del producto pedido, con su versión: lee la carta con la puerta, pide UN destino exacto y entrega sus bytes", async () => {
    const { dependencias, porCodigo, traerImagenDelPortal } = armar(carta());
    const bytes = await fotoPublicaDelProducto(
      dependencias,
      HOST,
      "cafe-1",
      segmentoDe(CAFE),
      "1700000000.webp",
    );
    expect(bytes).toEqual(new Uint8Array([1, 1]));
    expect(porCodigo).toHaveBeenCalledWith(HOST, "cafe-1");
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
    const destino = traerImagenDelPortal.mock.calls[0]?.[0];
    expect(destino?.host).toBe("res.cloudinary.com");
    expect(destino?.url.startsWith("https://res.cloudinary.com/demo/image/upload/")).toBe(true);
    expect(destino?.url.endsWith("/v1700000000/fotos/cafe.jpg")).toBe(true);
  });

  it("el otro producto de la carta (en otra sección) entrega SU foto, no la del primero", async () => {
    const { dependencias, traerImagenDelPortal } = armar(carta());
    const bytes = await fotoPublicaDelProducto(
      dependencias,
      HOST,
      "cafe-1",
      segmentoDe(MEDIALUNA),
      "1800000000.webp",
    );
    expect(bytes).toEqual(new Uint8Array([2, 2]));
    expect(traerImagenDelPortal.mock.calls[0]?.[0].url.endsWith("/fotos/medialuna.jpg")).toBe(true);
  });

  it("dos productos de la misma carta no comparten memoria: cada foto se trae aparte", async () => {
    const { dependencias, traerImagenDelPortal } = armar(carta());
    const cafe = await fotoPublicaDelProducto(
      dependencias,
      HOST,
      "cafe-1",
      segmentoDe(CAFE),
      "1700000000.webp",
    );
    const medialuna = await fotoPublicaDelProducto(
      dependencias,
      HOST,
      "cafe-1",
      segmentoDe(MEDIALUNA),
      "1800000000.webp",
    );
    expect(cafe).toEqual(new Uint8Array([1, 1]));
    expect(medialuna).toEqual(new Uint8Array([2, 2]));
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(2);
  });

  it("la segunda visita a la misma foto sale de la memoria (la carta se vuelve a mirar siempre)", async () => {
    const { dependencias, porCodigo, traerImagenDelPortal } = armar(carta());
    for (let i = 0; i < 2; i++) {
      await fotoPublicaDelProducto(
        dependencias,
        HOST,
        "cafe-1",
        segmentoDe(CAFE),
        "1700000000.webp",
      );
    }
    expect(porCodigo).toHaveBeenCalledTimes(2);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });
});

describe("fotoPublicaDelProducto: todo lo demás es la misma respuesta vacía", () => {
  it.each(["1700000000", "1700000000.png", ""])(
    "un tramo de versión sin `.webp` (%j) no toca ni la carta",
    async (tramo) => {
      const { dependencias, porCodigo, traerImagenDelPortal } = armar(carta());
      expect(
        await fotoPublicaDelProducto(dependencias, HOST, "cafe-1", segmentoDe(CAFE), tramo),
      ).toBeNull();
      expect(porCodigo).not.toHaveBeenCalled();
      expect(traerImagenDelPortal).not.toHaveBeenCalled();
    },
  );

  it("una carta que no se sirve: vacío y sin ir a internet", async () => {
    const { dependencias, traerImagenDelPortal } = armar(null);
    expect(
      await fotoPublicaDelProducto(
        dependencias,
        HOST,
        "cafe-1",
        segmentoDe(CAFE),
        "1700000000.webp",
      ),
    ).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it.each(["no-es-un-segmento!", "cafe-00000000", ""])(
    "un segmento que no resuelve a un producto de la carta (%j)",
    async (segmento) => {
      const { dependencias, traerImagenDelPortal } = armar(carta());
      expect(
        await fotoPublicaDelProducto(dependencias, HOST, "cafe-1", segmento, "1700000000.webp"),
      ).toBeNull();
      expect(traerImagenDelPortal).not.toHaveBeenCalled();
    },
  );

  it("un producto sin foto", async () => {
    const { dependencias, traerImagenDelPortal } = armar(carta());
    expect(
      await fotoPublicaDelProducto(
        dependencias,
        HOST,
        "cafe-1",
        segmentoDe(SIN_FOTO),
        "1700000000.webp",
      ),
    ).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it.each(["1699999999.webp", "1800000000.webp"])(
    "una versión que no es la guardada (%s) se corta ANTES de ir a internet",
    async (tramo) => {
      const { dependencias, traerImagenDelPortal } = armar(carta());
      expect(
        await fotoPublicaDelProducto(dependencias, HOST, "cafe-1", segmentoDe(CAFE), tramo),
      ).toBeNull();
      expect(traerImagenDelPortal).not.toHaveBeenCalled();
    },
  );

  it("la cuenta de la foto no está declarada por la empresa de la carta: vacío y NINGÚN pedido saliente", async () => {
    const { dependencias, traerImagenDelPortal } = armar(
      carta(undefined, "cafe-1", ["otra-cuenta"]),
    );
    expect(
      await fotoPublicaDelProducto(
        dependencias,
        HOST,
        "cafe-1",
        segmentoDe(CAFE),
        "1700000000.webp",
      ),
    ).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });
});

describe("fotoPublicaDelProducto: cuando el tercero falla", () => {
  it("un fallo se recuerda: la visita siguiente no vuelve a salir", async () => {
    const { dependencias, traerImagenDelPortal } = armar(carta(), () =>
      Promise.resolve(err("TIEMPO_AGOTADO" as const)),
    );
    for (let i = 0; i < 2; i++) {
      expect(
        await fotoPublicaDelProducto(
          dependencias,
          HOST,
          "cafe-1",
          segmentoDe(CAFE),
          "1700000000.webp",
        ),
      ).toBeNull();
    }
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });

  it("«ocupado» no se recuerda: la visita siguiente vuelve a salir y entrega la foto", async () => {
    let llamadas = 0;
    const { dependencias, traerImagenDelPortal } = armar(carta(), (d) =>
      Promise.resolve(++llamadas === 1 ? err("OCUPADO" as const) : ok(bytesDe(d.url))),
    );
    const pedir = () =>
      fotoPublicaDelProducto(dependencias, HOST, "cafe-1", segmentoDe(CAFE), "1700000000.webp");
    expect(await pedir()).toBeNull();
    expect(await pedir()).toEqual(new Uint8Array([1, 1]));
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(2);
  });
});
