import { describe, expect, it, vi } from "vitest";
import type { PartesDeDireccion } from "../../activos/direccion-externa";
import { crearMemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ErrorDeTraida } from "../../../puertos/imagenes-externas";
import type { PortalPublicado } from "../../../puertos/portal-publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  imagenPublicaDelPortal,
  indiceDeLaRuta,
  rutaDeLaFotoDelPortal,
  rutaDeLaImagenDelPortal,
  rutaDelLogoDelPortal,
  type DependenciasDeLaImagenDelPortal,
} from "./imagen-publica-del-portal";

const HOST = { marcaId: "m1", duenio: { tipo: "MARCA" } } as const;
const BYTES = new Uint8Array([1, 2, 3]);
const partes = (
  idPublico: string,
  version = "1700000000",
  cuenta = "mi-cuenta",
): PartesDeDireccion => ({
  proveedor: "CLOUDINARY",
  cuenta,
  idPublico,
  version,
  extension: "jpg",
});
const PORTAL: PortalPublicado = {
  codigo: "CODIGO-DEL-PORTAL-1234567",
  cuentasDeImagen: ["mi-cuenta"],
  logo: partes("empresa/logo", "1700000005"),
  variante: "B",
  lineaSuperior: null,
  titulo: null,
  colorEncabezado: null,
  colorPagina: null,
  colorDetras: null,
  logoVisible: true,
  imagen: partes("portal/fondo"),
  tarjetas: [
    {
      orden: 2,
      nombre: "Norte",
      telefono: null,
      foto: partes("portal/norte", "1700000002"),
      codigoDeCarta: "c2",
      nombreDeDireccionDeCarta: null,
      color: null,
      logo: null,
    },
    {
      orden: 1,
      nombre: "Centro",
      telefono: null,
      foto: partes("portal/centro", "1700000001"),
      codigoDeCarta: "c1",
      nombreDeDireccionDeCarta: null,
      color: null,
      logo: null,
    },
    {
      orden: 3,
      nombre: "Sin foto",
      telefono: null,
      foto: null,
      codigoDeCarta: "c3",
      nombreDeDireccionDeCarta: null,
      color: null,
      logo: null,
    },
  ],
  zonas: [],
};

function armar(
  portal: PortalPublicado | null,
  traedor: (d: unknown) => Promise<Resultado<Uint8Array, ErrorDeTraida>> = () =>
    Promise.resolve(ok(BYTES)),
) {
  const porCodigo = vi.fn(() => Promise.resolve(portal));
  const traerImagenDelPortal = vi.fn(traedor);
  const traerLogo = vi.fn(traedor);
  const dependencias: DependenciasDeLaImagenDelPortal = {
    portal: { porCodigo },
    traedor: { traerImagenDelPortal, traerLogo },
    memoria: crearMemoriaDeLogos(() => 0),
  };
  return { dependencias, porCodigo, traerImagenDelPortal, traerLogo };
}
const pedirImagen = (d: DependenciasDeLaImagenDelPortal, tramo = "1700000000.webp") =>
  imagenPublicaDelPortal(d, HOST, PORTAL.codigo, { tipo: "IMAGEN" }, tramo);

describe("direcciones servidas", () => {
  it("la imagen y la foto se arman y se leen con el mismo sufijo .webp; el lugar es un entero sin signo ni ceros de más", () => {
    expect(rutaDeLaImagenDelPortal("ABC", "17")).toBe("/portal/ABC/imagen/17.webp");
    expect(rutaDeLaFotoDelPortal("ABC", 2, "17")).toBe("/portal/ABC/foto/2/17.webp");
    expect([indiceDeLaRuta("0"), indiceDeLaRuta("12")]).toEqual([0, 12]);
    for (const malo of ["", "-1", "01", "1.5", "1e3", "abc", "99999"]) {
      expect(indiceDeLaRuta(malo), malo).toBeNull();
    }
  });
});

describe("imagenPublicaDelPortal", () => {
  it("la imagen de la B: lee el portal con la puerta del host, pide el destino con c_limit y entrega los bytes", async () => {
    const { dependencias, porCodigo, traerImagenDelPortal } = armar(PORTAL);
    expect(await pedirImagen(dependencias)).toBe(BYTES);
    expect(porCodigo).toHaveBeenCalledWith(HOST, PORTAL.codigo);
    const destino = traerImagenDelPortal.mock.calls[0]?.[0] as { ruta: string; host: string };
    expect(destino.host).toBe("res.cloudinary.com");
    expect(destino.ruta).toContain("c_limit,w_1600,h_1600,f_webp,q_80");
    expect(destino.ruta).toContain("/mi-cuenta/image/upload/");
  });

  it("la foto sale de la tarjeta que ocupa ese lugar del listado (en su orden), con la versión de esa foto", async () => {
    const { dependencias, traerImagenDelPortal } = armar(PORTAL);
    const foto = await imagenPublicaDelPortal(
      dependencias,
      HOST,
      PORTAL.codigo,
      { tipo: "FOTO", indice: 0 },
      "1700000001.webp",
    );
    expect(foto).toBe(BYTES);
    const destino = traerImagenDelPortal.mock.calls[0]?.[0] as { ruta: string };
    expect(destino.ruta).toContain("portal/centro");
    expect(destino.ruta).toContain("c_fill,ar_4:3,w_480");
  });

  it("corta con `null` SIN pedir nada: tramo mal formado, portal que no se ve, versión que no es la guardada, imagen de la A, foto que no existe o tarjeta sin foto", async () => {
    const a = armar(PORTAL);
    expect(await pedirImagen(a.dependencias, "1700000000")).toBeNull();
    expect(await pedirImagen(a.dependencias, "1700000000.png")).toBeNull();
    expect(await pedirImagen(a.dependencias, "1700000099.webp")).toBeNull();
    expect(a.porCodigo).toHaveBeenCalledTimes(1);
    const sinPortal = armar(null);
    expect(await pedirImagen(sinPortal.dependencias)).toBeNull();
    const enA = armar({ ...PORTAL, variante: "A" });
    expect(await pedirImagen(enA.dependencias)).toBeNull();
    const fotos = armar(PORTAL);
    for (const indice of [2, 3, 99]) {
      expect(
        await imagenPublicaDelPortal(
          fotos.dependencias,
          HOST,
          PORTAL.codigo,
          { tipo: "FOTO", indice },
          "1700000000.webp",
        ),
      ).toBeNull();
    }
    for (const x of [a, sinPortal, enA, fotos])
      expect(x.traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("una imagen de una cuenta que la empresa no declaró (o ya retiró) no se pide: el mismo `null`", async () => {
    const sinCuentas = armar({ ...PORTAL, cuentasDeImagen: [] });
    expect(await pedirImagen(sinCuentas.dependencias)).toBeNull();
    const deOtra = armar({ ...PORTAL, cuentasDeImagen: ["otra-cuenta"] });
    expect(await pedirImagen(deOtra.dependencias)).toBeNull();
    expect(sinCuentas.traerImagenDelPortal).not.toHaveBeenCalled();
    expect(deOtra.traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("repetir el pedido no vuelve a salir (memoria), y dos pedidos a la vez comparten un solo viaje", async () => {
    const { dependencias, traerImagenDelPortal } = armar(PORTAL);
    const [a, b] = await Promise.all([pedirImagen(dependencias), pedirImagen(dependencias)]);
    expect([a, b]).toEqual([BYTES, BYTES]);
    await pedirImagen(dependencias);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });

  it("si el traedor falla: `null`; lo definitivo se recuerda (no se vuelve a pedir) y lo transitorio («no hay lugar ahora») se reintenta", async () => {
    const roto = armar(PORTAL, () => Promise.resolve(err<ErrorDeTraida>("DEMASIADO_GRANDE")));
    expect(await pedirImagen(roto.dependencias)).toBeNull();
    expect(await pedirImagen(roto.dependencias)).toBeNull();
    expect(roto.traerImagenDelPortal).toHaveBeenCalledTimes(1);
    const ocupado = armar(PORTAL, () => Promise.resolve(err<ErrorDeTraida>("OCUPADO")));
    expect(await pedirImagen(ocupado.dependencias)).toBeNull();
    expect(await pedirImagen(ocupado.dependencias)).toBeNull();
    expect(ocupado.traerImagenDelPortal).toHaveBeenCalledTimes(2);
  });

  it("el ícono del portal: el logo de la empresa pedido CUADRADO (64, contain) por el traedor del logo, con su propia memoria; versión distinta, cuenta no declarada o sin logo: `null` sin pedir nada", async () => {
    const { dependencias, traerLogo, traerImagenDelPortal } = armar(PORTAL);
    const pedir = (d: DependenciasDeLaImagenDelPortal, tramo = "1700000005.webp") =>
      imagenPublicaDelPortal(d, HOST, PORTAL.codigo, { tipo: "ICONO" }, tramo);
    expect(await pedir(dependencias)).toBe(BYTES);
    const destino = traerLogo.mock.calls[0]?.[0] as { ruta: string; variante: string };
    expect(destino.ruta).toContain("c_pad,w_64,h_64,b_white,f_webp,q_80");
    expect(destino.variante).toBe("ICONO");
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
    // El logo y el ícono del mismo portal no comparten memoria.
    await imagenPublicaDelPortal(
      dependencias,
      HOST,
      PORTAL.codigo,
      { tipo: "LOGO" },
      "1700000005.webp",
    );
    expect(traerLogo).toHaveBeenCalledTimes(2);
    const otras = [
      [armar(PORTAL), "1799999999.webp"],
      [armar({ ...PORTAL, cuentasDeImagen: [] }), "1700000005.webp"],
      [armar({ ...PORTAL, logo: null }), "1700000005.webp"],
    ] as const;
    for (const [{ dependencias: d, traerLogo: t }, tramo] of otras) {
      expect(await pedir(d, tramo)).toBeNull();
      expect(t).not.toHaveBeenCalled();
    }
  });

  it("el logo de la empresa: sale por el traedor del LOGO (240 de lado) con la transformación de logo; versión distinta, cuenta no declarada o sin logo: `null` sin pedir nada", async () => {
    expect(rutaDelLogoDelPortal("ABC", "17")).toBe("/portal/ABC/logo/17.webp");
    const { dependencias, traerLogo, traerImagenDelPortal } = armar(PORTAL);
    const pedir = (d: DependenciasDeLaImagenDelPortal, tramo = "1700000005.webp") =>
      imagenPublicaDelPortal(d, HOST, PORTAL.codigo, { tipo: "LOGO" }, tramo);
    expect(await pedir(dependencias)).toBe(BYTES);
    const destino = traerLogo.mock.calls[0]?.[0] as { ruta: string };
    expect(destino.ruta).toContain("c_limit,w_240,h_240,f_webp,q_80");
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
    const otras = [
      armar(PORTAL),
      armar({ ...PORTAL, cuentasDeImagen: [] }),
      armar({ ...PORTAL, logo: null }),
    ];
    expect(
      await pedir(otras[0]?.dependencias as DependenciasDeLaImagenDelPortal, "1799999999.webp"),
    ).toBeNull();
    expect(await pedir(otras[1]?.dependencias as DependenciasDeLaImagenDelPortal)).toBeNull();
    expect(await pedir(otras[2]?.dependencias as DependenciasDeLaImagenDelPortal)).toBeNull();
    for (const x of otras) expect(x.traerLogo).not.toHaveBeenCalled();
  });
});
