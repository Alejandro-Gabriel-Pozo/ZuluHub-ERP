import { describe, expect, it } from "vitest";
import {
  BYTES_DE_UN_NONCE,
  cabecerasDe,
  CARTA_INDEXABLE_SEGUN_DUENIO,
  esIndexable,
  esRutaIndexableDeLaCarta,
  esNonceValido,
  nonceDe,
  politicaDeContenido,
  RUTA_DEL_REPORTE_DE_CSP,
  type SuperficieDeRespuesta,
} from "./cabeceras";

const NONCE = nonceDe(new Uint8Array(16).fill(1));
const SUPERFICIES: readonly SuperficieDeRespuesta[] = [
  "APP",
  "LANDING",
  "CARTA",
  "NEUTRA",
  "SISTEMA",
];

describe("nonceDe", () => {
  it("es el base64 de los bytes", () => {
    expect(nonceDe(new Uint8Array(16).fill(0))).toBe("AAAAAAAAAAAAAAAAAAAAAA==");
    expect(nonceDe(new Uint8Array(16).fill(255))).toBe("/////////////////////w==");
    expect(nonceDe(Uint8Array.from({ length: 16 }, (_, i) => i))).toBe("AAECAwQFBgcICQoLDA0ODw==");
  });

  it("exige al menos 16 bytes", () => {
    expect(BYTES_DE_UN_NONCE).toBe(16);
    expect(() => nonceDe(new Uint8Array(15))).toThrow(RangeError);
    expect(() => nonceDe(new Uint8Array(0))).toThrow(/16 bytes/);
    expect(nonceDe(new Uint8Array(16))).toHaveLength(24);
    expect(nonceDe(new Uint8Array(24))).toHaveLength(32);
  });

  it("lo que fabrica siempre es válido", () => {
    for (let n = 16; n < 40; n += 1) {
      expect(esNonceValido(nonceDe(new Uint8Array(n).fill(n)))).toBe(true);
    }
  });
});

describe("esNonceValido", () => {
  it.each([
    ["AAAAAAAAAAAAAAAAAAAAAA==", true],
    ["AAAAAAAAAAAAAAAAAAAAAA", true],
    ["abcDEF012345+/abcDEF01==", true],
    ["a".repeat(22), true],
    ["a".repeat(21), false],
    ["", false],
    ["AAAAAAAAAAAAAAAAAAAAAA===", false],
    ["AAAAAAAAAAAAAAAAAAAAAA;", false],
    ["AAAAAAAAAAAAAAAAAAAAAA'", false],
    ["AAAAAAAAAAAAAAAAAAAAAA ", false],
    [" AAAAAAAAAAAAAAAAAAAAAA", false],
    ["AAAAAAAAAAAAAAAAAAAAAA\n", false],
    ["AAAAAAAAAAAAAAAAAAAAAA-_", false],
    ["AAAAA=AAAAAAAAAAAAAAAAAA", false],
    ["AAAAAAAAAAAAAAAAAAAAAA==x", false],
    ["ÁAAAAAAAAAAAAAAAAAAAAA", false],
  ])("%j → %s", (nonce, esperado) => {
    expect(esNonceValido(nonce)).toBe(esperado);
  });
});

describe("politicaDeContenido", () => {
  const politica = politicaDeContenido(NONCE);
  const directivas = new Map(
    politica.split("; ").map((d) => [d.slice(0, d.indexOf(" ")), d.slice(d.indexOf(" ") + 1)]),
  );

  it("scripts propios con nonce y strict-dynamic, nada más", () => {
    expect(directivas.get("script-src")).toBe(`'self' 'nonce-${NONCE}' 'strict-dynamic'`);
    expect(politica).not.toContain("unsafe-inline");
    expect(politica).not.toContain("unsafe-eval");
  });

  it("estilos propios o con nonce", () => {
    expect(directivas.get("style-src")).toBe(`'self' 'nonce-${NONCE}'`);
  });

  it("no se puede enmarcar ni usar objetos ni <base>", () => {
    expect(directivas.get("frame-ancestors")).toBe("'none'");
    expect(directivas.get("object-src")).toBe("'none'");
    expect(directivas.get("base-uri")).toBe("'none'");
  });

  it("todo lo demás solo de la propia casa", () => {
    expect(directivas.get("default-src")).toBe("'self'");
    expect(directivas.get("img-src")).toBe("'self' data:");
    expect(directivas.get("font-src")).toBe("'self'");
    expect(directivas.get("connect-src")).toBe("'self'");
    expect(directivas.get("form-action")).toBe("'self'");
    expect([...directivas.keys()]).toHaveLength(12);
  });

  it("el navegador reporta lo que bloquea: report-to (Reporting API) y report-uri de respaldo", () => {
    expect(directivas.get("report-to")).toBe("reporte-csp");
    expect(directivas.get("report-uri")).toBe(RUTA_DEL_REPORTE_DE_CSP);
  });

  it("un nonce distinto da una política distinta", () => {
    const otro = nonceDe(new Uint8Array(16).fill(2));
    expect(politicaDeContenido(otro)).toContain(`'nonce-${otro}'`);
    expect(politicaDeContenido(otro)).not.toContain(NONCE);
  });

  it.each(["", "x", "a;b", "AAAAAAAAAAAAAAAAAAAAAA'; script-src *", "AAAAAAAAAAAAAAAAAAAAAA\n"])(
    "rechaza el nonce %j antes de ponerlo en una cabecera",
    (nonce) => {
      expect(() => politicaDeContenido(nonce)).toThrow(RangeError);
      expect(() => politicaDeContenido(nonce)).toThrow(/nonce inválido/);
      expect(() => cabecerasDe("APP", nonce, { produccion: true })).toThrow(RangeError);
    },
  );
});

describe("esIndexable", () => {
  const DUENIOS = ["MARCA", "MARCA_DE_UNA_EMPRESA", "EMPRESA", null] as const;

  it("la landing solo en producción; la app, la neutra y el sistema nunca", () => {
    for (const s of SUPERFICIES.filter((x) => x !== "CARTA")) {
      for (const produccion of [true, false]) {
        for (const duenio of DUENIOS) {
          expect(
            esIndexable(s, produccion, duenio),
            `${s} ${String(produccion)} ${String(duenio)}`,
          ).toBe(s === "LANDING" && produccion);
        }
      }
    }
  });

  it("la carta del host COMPARTIDO (dueño MARCA) nunca se indexa, en producción o no (dueño, 16/11/2026)", () => {
    expect(esIndexable("CARTA", true, "MARCA")).toBe(false);
    expect(esIndexable("CARTA", false, "MARCA")).toBe(false);
  });

  it("la carta de un dominio propio (dueño EMPRESA) se indexa solo en producción (dueño, 14/12/2026, DEC-CAT-050)", () => {
    expect(esIndexable("CARTA", true, "EMPRESA")).toBe(true);
    expect(esIndexable("CARTA", false, "EMPRESA")).toBe(false);
  });

  it("la carta del dominio de una marca de cliente con UNA sola empresa se indexa solo en producción (DEC-CAT-051)", () => {
    expect(esIndexable("CARTA", true, "MARCA_DE_UNA_EMPRESA")).toBe(true);
    expect(esIndexable("CARTA", false, "MARCA_DE_UNA_EMPRESA")).toBe(false);
  });

  it("la carta sin dueño conocido se cierra", () => {
    expect(esIndexable("CARTA", true, null)).toBe(false);
  });
});

describe("esIndexable: la regla con la tabla como dato", () => {
  const ABIERTA = { MARCA: true, MARCA_DE_UNA_EMPRESA: true, EMPRESA: true } as const;
  const SOLO_EMPRESA = { MARCA: false, MARCA_DE_UNA_EMPRESA: false, EMPRESA: true } as const;

  it("la tabla de producción es exactamente esta: el host compartido cerrado, el dominio propio abierto, y no se puede cambiar en caliente", () => {
    expect(CARTA_INDEXABLE_SEGUN_DUENIO).toEqual({
      MARCA: false,
      MARCA_DE_UNA_EMPRESA: true,
      EMPRESA: true,
    });
    expect(Object.isFrozen(CARTA_INDEXABLE_SEGUN_DUENIO)).toBe(true);
  });

  it("con la tabla abierta, la carta con dueño conocido se indexa en producción, y solo ahí", () => {
    for (const duenio of ["MARCA", "EMPRESA"] as const) {
      expect(esIndexable("CARTA", true, duenio, ABIERTA)).toBe(true);
      expect(esIndexable("CARTA", false, duenio, ABIERTA)).toBe(false);
    }
  });

  it("con la tabla abierta, sin dueño conocido sigue cerrada, y la app, la neutra y el sistema no se abren por eso", () => {
    expect(esIndexable("CARTA", true, null, ABIERTA)).toBe(false);
    for (const s of ["APP", "NEUTRA", "SISTEMA"] as const) {
      for (const duenio of ["MARCA", "MARCA_DE_UNA_EMPRESA", "EMPRESA", null] as const) {
        expect(esIndexable(s, true, duenio, ABIERTA), `${s} ${String(duenio)}`).toBe(false);
      }
    }
  });

  it("sin dueño conocido no se consulta la tabla: ni una tabla con una entrada «null» abre la carta", () => {
    const rara = { ...ABIERTA, null: true } as unknown as typeof ABIERTA;
    expect(esIndexable("CARTA", true, null, rara)).toBe(false);
  });

  it("la tabla se consulta por el dueño: abierta solo para la empresa, la marca sigue cerrada", () => {
    expect(esIndexable("CARTA", true, "EMPRESA", SOLO_EMPRESA)).toBe(true);
    expect(esIndexable("CARTA", true, "MARCA", SOLO_EMPRESA)).toBe(false);
  });

  it("`cabecerasDe` pasa el dueño y la tabla: carta indexable sin `X-Robots-Tag`; sin dueño, con `noindex`", () => {
    const con = cabecerasDe("CARTA", NONCE, {
      produccion: true,
      duenio: "EMPRESA",
      ruta: "/abc",
      tabla: SOLO_EMPRESA,
    });
    expect(con["X-Robots-Tag"]).toBeUndefined();
    const sinDuenio = cabecerasDe("CARTA", NONCE, {
      produccion: true,
      ruta: "/abc",
      tabla: SOLO_EMPRESA,
    });
    expect(sinDuenio["X-Robots-Tag"]).toBe("noindex");
    const marca = cabecerasDe("CARTA", NONCE, {
      produccion: true,
      duenio: "MARCA",
      ruta: "/abc",
      tabla: SOLO_EMPRESA,
    });
    expect(marca["X-Robots-Tag"]).toBe("noindex");
  });
});

describe("cabecerasDe: en un host de carta indexable, solo la carta, el portal y la raíz quedan sin `noindex` (DEC-CAT-050, DEC-CAT-069)", () => {
  const indexable = (ruta?: string) =>
    cabecerasDe("CARTA", NONCE, {
      produccion: true,
      duenio: "EMPRESA",
      ...(ruta === undefined ? {} : { ruta }),
    })["X-Robots-Tag"];

  it("la carta (por código o por nombre de dirección) y el portal, sin `noindex`", () => {
    for (const ruta of ["/CODIGOdeVEINTIDOSletras", "/los-miches", "/portal/CODIGOdelPORTAL_1-x"]) {
      expect(indexable(ruta), ruta).toBeUndefined();
    }
  });

  it("DEC-CAT-069: la raíz de un host indexable va sin cabecera (decide la meta de la página); compartido y fuera de producción la mantienen cerrada", () => {
    expect(indexable("/")).toBeUndefined();
    expect(esRutaIndexableDeLaCarta("/")).toBe(true);
    const cerrada = (produccion: boolean, duenio: "MARCA" | "MARCA_DE_UNA_EMPRESA") =>
      cabecerasDe("CARTA", NONCE, { produccion, duenio, ruta: "/" })["X-Robots-Tag"];
    expect(cerrada(true, "MARCA"), "host compartido").toBe("noindex");
    expect(cerrada(false, "MARCA_DE_UNA_EMPRESA"), "fuera de producción").toBe("noindex");
    expect(cerrada(true, "MARCA_DE_UNA_EMPRESA"), "marca de una empresa").toBeUndefined();
  });

  it("violación inyectada: el producto, las imágenes, el mapa y cualquier ruta rara siguen con `noindex`", () => {
    for (const ruta of [
      "/CODIGOdeVEINTIDOSletras/milanesa-1a2b3c4d",
      "/CODIGOdeVEINTIDOSletras/logo/3.webp",
      "/portal/CODIGO/imagen/3.webp",
      "/portal/",
      "/los-miches/",
      "/robots.txt",
      "/sitemap.xml",
      "/los%2Fmiches",
      "/" + "a".repeat(65),
      "",
    ]) {
      expect(indexable(ruta), JSON.stringify(ruta)).toBe("noindex");
    }
    expect(esRutaIndexableDeLaCarta("/portal")).toBe(true);
  });

  it("sin ruta se cierra, y fuera de producción o en el host compartido ni la carta se abre", () => {
    expect(indexable()).toBe("noindex");
    const fuera = cabecerasDe("CARTA", NONCE, {
      produccion: false,
      duenio: "EMPRESA",
      ruta: "/abc",
    });
    expect(fuera["X-Robots-Tag"]).toBe("noindex");
    const compartido = cabecerasDe("CARTA", NONCE, {
      produccion: true,
      duenio: "MARCA",
      ruta: "/abc",
    });
    expect(compartido["X-Robots-Tag"]).toBe("noindex");
  });

  it("la landing no depende de la ruta", () => {
    expect(cabecerasDe("LANDING", NONCE, { produccion: true })["X-Robots-Tag"]).toBeUndefined();
  });
});

describe("cabecerasDe", () => {
  it.each(SUPERFICIES)("%s: las cabeceras de seguridad, con sus valores exactos", (s) => {
    const c = cabecerasDe(s, NONCE, { produccion: true });
    expect(c["Content-Security-Policy"]).toBe(politicaDeContenido(NONCE));
    expect(c["Reporting-Endpoints"]).toBe(`reporte-csp="${RUTA_DEL_REPORTE_DE_CSP}"`);
    expect(c["Strict-Transport-Security"]).toBe("max-age=31536000");
    // Los hosts son dominios de clientes: sus subdominios no son nuestros.
    expect(c["Strict-Transport-Security"]).not.toMatch(/includeSubDomains|preload/i);
    expect(c["X-Content-Type-Options"]).toBe("nosniff");
    expect(c["Referrer-Policy"]).toBe("same-origin");
    expect(c["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(c["Cache-Control"]).toBe("private, no-store");
  });

  it("la excepción del logo solo quita Cache-Control (el resto de las cabeceras de seguridad siguen) y solo con `cacheDelLogo` en verdadero", () => {
    for (const s of SUPERFICIES) {
      const con = cabecerasDe(s, NONCE, { produccion: true, cacheDelLogo: true });
      expect("Cache-Control" in con).toBe(false);
      const resto: Record<string, string> = { ...cabecerasDe(s, NONCE, { produccion: true }) };
      delete resto["Cache-Control"];
      expect(con).toEqual(resto);
      expect(
        cabecerasDe(s, NONCE, { produccion: true, cacheDelLogo: false })["Cache-Control"],
      ).toBe("private, no-store");
    }
  });

  it("nunca manda X-Powered-By ni cookies", () => {
    for (const s of SUPERFICIES) {
      const nombres = Object.keys(cabecerasDe(s, NONCE, { produccion: true })).map((n) =>
        n.toLowerCase(),
      );
      expect(nombres).not.toContain("x-powered-by");
      expect(nombres).not.toContain("set-cookie");
    }
  });

  it("X-Robots-Tag: noindex salvo la landing en producción", () => {
    for (const s of SUPERFICIES) {
      for (const produccion of [true, false]) {
        const c = cabecerasDe(s, NONCE, { produccion });
        if (s === "LANDING" && produccion) {
          expect(Object.keys(c)).not.toContain("X-Robots-Tag");
          expect(Object.keys(c)).toHaveLength(7);
        } else {
          expect(c["X-Robots-Tag"]).toBe("noindex");
          expect(Object.keys(c)).toHaveLength(8);
        }
      }
    }
  });

  it("está congelado", () => {
    expect(Object.isFrozen(cabecerasDe("APP", NONCE, { produccion: false }))).toBe(true);
  });
});
