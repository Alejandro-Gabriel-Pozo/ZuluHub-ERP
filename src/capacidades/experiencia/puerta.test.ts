import { describe, expect, it } from "vitest";
import { nonceDe, politicaDeContenido, RUTA_DEL_REPORTE_DE_CSP } from "./cabeceras";
import {
  ENCABEZADO_DE_NONCE,
  HOST_DESCONOCIDO,
  HOST_NO_DISPONIBLE,
  PREFIJO_DE_ENCABEZADO_INTERNO,
  RUTA_INTERNA_DE,
  RUTA_NEUTRA,
  RUTA_DEL_CORREO_RECIBIDO,
  RUTAS_DE_SISTEMA,
  SUPERFICIES_SERVIBLES,
  decidirPuerta,
  duenioParaIndexar,
  esHostDedicado,
  esRutaDeSistema,
  esRutaDelLogoDeLaCarta,
  hostDelPedido,
  sinEncabezadosInternos,
  type EstadoDeLaResolucion,
  type SuperficieServible,
} from "./puerta";

const NONCE = nonceDe(new Uint8Array(16).fill(7));

const resuelta = (superficie: SuperficieServible): EstadoDeLaResolucion => ({
  tipo: "RESUELTA",
  puerta: {
    host: "x.test",
    superficie,
    marcaId: "m1",
    duenio: { tipo: "MARCA" },
    marca: { nombre: "Marca", tema: {}, hostDeApp: null },
  },
});

const decidir = (
  ruta: string,
  resolucion: EstadoDeLaResolucion,
  encabezados: [string, string][] | Record<string, string> = {},
  produccion = false,
) =>
  decidirPuerta({
    encabezados: new Headers(encabezados),
    ruta,
    resolucion,
    produccion,
    nonce: NONCE,
  });

describe("la excepción de caché del logo de la carta (V1c)", () => {
  const RUTA = "/aGD6JLL9SFT82W9bSN1byw/logo/1700000000.webp";
  const cache = (ruta: string, superficie: SuperficieServible) =>
    decidir(ruta, resuelta(superficie)).encabezadosDeRespuesta["Cache-Control"];

  it("la ruta exacta del logo, en la carta, no lleva Cache-Control de la puerta (lo decide la ruta)", () => {
    const d = decidir(RUTA, resuelta("CARTA"));
    expect(d.accion).toBe("REESCRIBIR");
    expect(d.rutaInterna).toBe(`/s/carta${RUTA}`);
    expect("Cache-Control" in d.encabezadosDeRespuesta).toBe(false);
    // Todo lo demás de la puerta sigue: CSP, HSTS, nosniff, noindex.
    expect(d.encabezadosDeRespuesta["X-Content-Type-Options"]).toBe("nosniff");
    expect(d.encabezadosDeRespuesta["Content-Security-Policy"]).toBe(politicaDeContenido(NONCE));
    expect(d.encabezadosDeRespuesta["X-Robots-Tag"]).toBe("noindex");
  });

  it.each(["APP", "LANDING"] as const)(
    "la misma ruta en una superficie %s sigue private, no-store",
    (s) => {
      expect(cache(RUTA, s)).toBe("private, no-store");
    },
  );

  it.each([
    ["la carta misma", "/aGD6JLL9SFT82W9bSN1byw"],
    ["un producto", "/aGD6JLL9SFT82W9bSN1byw/flan-ab12cd34"],
    ["la carpeta del logo", "/aGD6JLL9SFT82W9bSN1byw/logo"],
    ["la carpeta con barra", "/aGD6JLL9SFT82W9bSN1byw/logo/"],
    ["otra extensión", "/aGD6JLL9SFT82W9bSN1byw/logo/1700000000.png"],
    ["sin extensión", "/aGD6JLL9SFT82W9bSN1byw/logo/1700000000"],
    ["versión con letras", "/aGD6JLL9SFT82W9bSN1byw/logo/17a.webp"],
    ["versión vacía", "/aGD6JLL9SFT82W9bSN1byw/logo/.webp"],
    ["versión larguísima", "/aGD6JLL9SFT82W9bSN1byw/logo/1234567890123.webp"],
    ["un tramo de más", "/aGD6JLL9SFT82W9bSN1byw/logo/1700000000.webp/x"],
    ["barra final", `${RUTA}/`],
    ["otro nombre de carpeta", "/aGD6JLL9SFT82W9bSN1byw/logos/1700000000.webp"],
    ["Logo en mayúscula", "/aGD6JLL9SFT82W9bSN1byw/Logo/1700000000.webp"],
    ["sin código", "/logo/1700000000.webp"],
    ["código con escape", "/a%2fb/logo/1700000000.webp"],
    ["código con punto", "/a.b/logo/1700000000.webp"],
    ["código de 65", `/${"a".repeat(65)}/logo/1700000000.webp`],
    ["una ruta que lo contiene", `/x${RUTA}`],
    ["la raíz", "/"],
  ])("%s en la carta sigue private, no-store", (_n, ruta) => {
    expect(cache(ruta, "CARTA")).toBe("private, no-store");
  });

  it("esRutaDelLogoDeLaCarta: acepta los topes (código de 64, versión de 12)", () => {
    expect(esRutaDelLogoDeLaCarta(`/${"a".repeat(64)}/logo/${"9".repeat(12)}.webp`)).toBe(true);
    expect(esRutaDelLogoDeLaCarta("/a_-Z9/logo/1.webp")).toBe(true);
    expect(esRutaDelLogoDeLaCarta("/a/logo/1.webp\n")).toBe(false);
    expect(esRutaDelLogoDeLaCarta("/a_-Z9/icono/1.webp")).toBe(true);
    expect(esRutaDelLogoDeLaCarta("/a/icono/1.png")).toBe(false);
    expect(esRutaDelLogoDeLaCarta("/a/ICONO/1.webp")).toBe(false);
  });

  it("un host que no se resuelve o una ruta interna no reciben la excepción", () => {
    for (const r of [HOST_DESCONOCIDO, HOST_NO_DISPONIBLE]) {
      expect(decidir(RUTA, r).encabezadosDeRespuesta["Cache-Control"]).toBe("private, no-store");
    }
    expect(
      decidir("/s/carta/aGD6JLL9SFT82W9bSN1byw/logo/1.webp", resuelta("CARTA"))
        .encabezadosDeRespuesta["Cache-Control"],
    ).toBe("private, no-store");
  });
});

describe("constantes de la puerta", () => {
  it("son las esperadas", () => {
    expect(PREFIJO_DE_ENCABEZADO_INTERNO).toBe("x-pd-");
    expect(ENCABEZADO_DE_NONCE).toBe("x-pd-nonce");
    expect(RUTA_NEUTRA).toBe("/s/neutra");
    expect(SUPERFICIES_SERVIBLES).toEqual(["APP", "LANDING", "CARTA", "SITIO"]);
    expect(RUTA_INTERNA_DE).toEqual({
      APP: "/s/app",
      LANDING: "/s/landing",
      CARTA: "/s/carta",
      SITIO: "/s/sitio",
    });
    expect(Object.isFrozen(RUTA_INTERNA_DE)).toBe(true);
    expect(HOST_DESCONOCIDO).toEqual({ tipo: "DESCONOCIDO" });
    expect(HOST_NO_DISPONIBLE).toEqual({ tipo: "NO_DISPONIBLE" });
    expect(Object.isFrozen(HOST_DESCONOCIDO)).toBe(true);
    expect(Object.isFrozen(HOST_NO_DISPONIBLE)).toBe(true);
  });
});

describe("hostDelPedido", () => {
  it("es la cabecera host, tal cual llegó", () => {
    expect(hostDelPedido(new Headers({ host: "App.Ejemplo.com:8443" }))).toBe(
      "App.Ejemplo.com:8443",
    );
  });

  it("sin host es vacío", () => {
    expect(hostDelPedido(new Headers())).toBe("");
  });

  it("X-Forwarded-Host y los demás no cuentan, ni con host", () => {
    const encabezados = new Headers([
      ["host", "a.com"],
      ["x-forwarded-host", "b.com"],
      ["forwarded", "host=c.com"],
      ["x-original-host", "d.com"],
      ["x-pd-host", "e.com"],
    ] as [string, string][]);
    expect(hostDelPedido(encabezados)).toBe("a.com");
  });

  it("sin host pero con X-Forwarded-Host sigue siendo vacío", () => {
    expect(hostDelPedido(new Headers({ "x-forwarded-host": "b.com" }))).toBe("");
  });
});

describe("sinEncabezadosInternos", () => {
  it("descarta todo x-pd-*, sin importar mayúsculas, y conserva el resto", () => {
    const entrantes = new Headers([
      ["X-PD-Marca", "otra"],
      ["x-pd-superficie", "app"],
      ["x-pd-", "vacio"],
      ["host", "ejemplo.com"],
      ["accept", "text/html"],
      ["x-zhx", "no es interno"],
      ["x-otro-pd-marca", "tampoco"],
      ["cookie", "a=1"],
      ["cookie", "b=2"],
    ]);
    const limpios = sinEncabezadosInternos(entrantes);
    expect([...limpios.keys()].sort()).toEqual([
      "accept",
      "cookie",
      "host",
      "x-otro-pd-marca",
      "x-zhx",
    ]);
    expect(limpios.get("host")).toBe("ejemplo.com");
  });

  it("no modifica el original ni devuelve la misma instancia", () => {
    const entrantes = new Headers([["x-pd-marca", "otra"]]);
    const limpios = sinEncabezadosInternos(entrantes);
    expect(limpios).not.toBe(entrantes);
    expect(entrantes.get("x-pd-marca")).toBe("otra");
    expect(limpios.has("x-pd-marca")).toBe(false);
  });
});

describe("decidirPuerta: a dónde va cada host", () => {
  it.each(SUPERFICIES_SERVIBLES)("%s se reescribe a su prefijo interno sin estado propio", (s) => {
    const d = decidir("/", resuelta(s));
    expect(d.accion).toBe("REESCRIBIR");
    expect(d.rutaInterna).toBe(RUTA_INTERNA_DE[s]);
    expect(d.estado).toBeNull();
    expect(d.superficie).toBe(s);
  });

  it("conserva la ruta debajo del prefijo", () => {
    expect(decidir("/panel/ventas", resuelta("APP")).rutaInterna).toBe("/s/app/panel/ventas");
    expect(decidir("/menu", resuelta("LANDING")).rutaInterna).toBe("/s/landing/menu");
    expect(decidir("/mesa/4", resuelta("CARTA")).rutaInterna).toBe("/s/carta/mesa/4");
    expect(decidir("/favicon.ico", resuelta("APP")).rutaInterna).toBe("/s/app/favicon.ico");
  });

  // Next resuelve el `redirect()` de una acción con un pedido interno a `localhost:<puerto>` (host que la puerta no conoce) y, si la respuesta es un flujo RSC, se la da al navegador como
  // si fuera la pantalla a la que vuelve la acción: «Guardar» terminaba en «No encontrado» (caso real, mesas del salón, 17/11/2026). Por eso un host que no se resuelve se rechaza con un
  // 404 plano, sin reescribir a ninguna página (que con el encabezado de RSC saldría como RSC). Cierra igual que antes: no abre ningún host ni ruta.
  it.each([
    ["sin encabezado de RSC", {}],
    ["con el encabezado de RSC", { rsc: "1" }],
    ["con RSC y de prefetch", { rsc: "1", "next-router-prefetch": "1" }],
  ])("host desconocido (%s): 404 plano, sin reescribir a ninguna página", (_cual, encabezados) => {
    for (const ruta of ["/", "/panel", "/salon/mesas", "/api/auth/signin", "/s/app", "/s/neutra"]) {
      const d = decidir(ruta, HOST_DESCONOCIDO, encabezados);
      expect(d.accion, ruta).toBe("RESPONDER");
      expect(d.rutaInterna, ruta).toBeNull();
      expect(d.estado, ruta).toBe(404);
      expect(d.superficie, ruta).toBe("NEUTRA");
    }
  });

  it("la base caída sigue siendo la neutra con 503 (no es un host desconocido)", () => {
    const d = decidir("/panel", HOST_NO_DISPONIBLE, { rsc: "1" });
    expect(d.accion).toBe("REESCRIBIR");
    expect(d.rutaInterna).toBe("/s/neutra");
    expect(d.estado).toBe(503);
  });

  it("un host conocido con una ruta que no existe sigue siendo la neutra con 404", () => {
    const d = decidir("/s/app", resuelta("APP"));
    expect(d.accion).toBe("REESCRIBIR");
    expect(d.rutaInterna).toBe("/s/neutra");
    expect(d.estado).toBe(404);
  });

  it("la base caída: la neutra con 503 (no se confunde con desconocido ni cae en una marca)", () => {
    const d = decidir("/", HOST_NO_DISPONIBLE);
    expect(d.rutaInterna).toBe("/s/neutra");
    expect(d.estado).toBe(503);
    expect(d.superficie).toBe("NEUTRA");
  });

  it("la base caída con una URL interna o una API sigue siendo 503 neutra", () => {
    expect(decidir("/s/app", HOST_NO_DISPONIBLE).estado).toBe(503);
    expect(decidir("/api/auth/x", HOST_NO_DISPONIBLE).estado).toBe(503);
  });
});

describe("decidirPuerta: nadie entra por una URL interna", () => {
  it.each([
    "/s",
    "/s/",
    "/s/app",
    "/s/app/panel",
    "/s/neutra",
    "/s/landing",
    "/S/app",
    "/S",
    "/%73/app",
    "/%53/app",
    "/%73",
    "/s/%2e%2e/app",
  ])("%s en un host bueno es la neutra", (ruta) => {
    for (const s of SUPERFICIES_SERVIBLES) {
      const d = decidir(ruta, resuelta(s));
      expect(d.rutaInterna, `${s} ${ruta}`).toBe("/s/neutra");
      expect(d.estado).toBe(404);
      expect(d.superficie).toBe("NEUTRA");
    }
  });

  it.each(["/sitio", "/s.txt", "/sala/uno", "/panel/s/app", "/ss/app"])(
    "%s (empieza con s pero no es /s) sí se sirve",
    (ruta) => {
      expect(decidir(ruta, resuelta("LANDING")).rutaInterna).toBe(`/s/landing${ruta}`);
    },
  );
});

describe("decidirPuerta: rutas raras no se anteponen a un prefijo", () => {
  it.each([
    "panel",
    "",
    "//evil.com",
    "/a//b",
    "/a\\b",
    "/a/../b",
    "/a/./b",
    "/a/%2e%2e/b",
    "/a/%2E%2e/b",
    "/%2e/a",
    "/a/..",
    "/a/.",
    "/a%00b",
    "/a%0ab",
    "/a%1fb",
    "/a%7fb",
    "/a%zz",
    "/a%",
    "/\u0001",
  ])("%j es la neutra", (ruta) => {
    const d = decidir(ruta, resuelta("APP"));
    expect(d.rutaInterna).toBe("/s/neutra");
    expect(d.estado).toBe(404);
  });

  it.each(["/a.b", "/a..b", "/.well-known/x", "/..a", "/a/b.c", "/%41", "/ñ", "/a%20b", "/a%7e"])(
    "%j es una ruta normal",
    (ruta) => {
      expect(decidir(ruta, resuelta("APP")).rutaInterna).toBe(`/s/app${ruta}`);
    },
  );
});

describe("decidirPuerta: vectores de redirección y de subida de nivel van a la neutra", () => {
  it.each([
    "//evil.com",
    "///",
    "/.//evil",
    "/\\evil.com",
    "/%2f%2fevil.com",
    "/%5cevil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "/a%00b",
    "/%252f%252fevil.com",
    "https:evil.com",
    "javascript:alert(1)",
    "/／evil.com",
    "/∕evil.com",
    "/⁄evil.com",
    "/․․/x",
    "/‮evil.com",
    "/@evil.com",
    "/a@evil.com",
    "/a?x=1",
    "/a#x",
    "/a b",
    "/a:b",
  ])("%j es la neutra en todas las superficies servibles", (ruta) => {
    for (const s of SUPERFICIES_SERVIBLES) {
      const d = decidir(ruta, resuelta(s));
      expect(d.rutaInterna, `${s} ${ruta}`).toBe("/s/neutra");
      expect(d.estado).toBe(404);
    }
  });
});

describe("decidirPuerta: /api solo en un host APP", () => {
  it.each(["/api", "/api/auth/signin", "/api/auth/callback/google", "/api/salud/detalle"])(
    "%s en APP sigue su camino, con noindex",
    (ruta) => {
      const d = decidir(ruta, resuelta("APP"));
      expect(d.accion).toBe("SEGUIR");
      expect(d.rutaInterna).toBeNull();
      expect(d.estado).toBeNull();
      expect(d.superficie).toBe("APP");
      expect(d.encabezadosDeRespuesta["X-Robots-Tag"]).toBe("noindex");
    },
  );

  it.each(["LANDING", "CARTA"] as const)("/api/auth en %s es la neutra", (s) => {
    for (const ruta of ["/api", "/api/auth/signin", "/api/trabajos", "/api/trabajos/cron/x"]) {
      const d = decidir(ruta, resuelta(s));
      expect(d.accion).toBe("REESCRIBIR");
      expect(d.rutaInterna).toBe("/s/neutra");
      expect(d.estado).toBe(404);
    }
  });

  it("/api en un host desconocido se rechaza con el 404 plano", () => {
    const d = decidir("/api/auth/signin", HOST_DESCONOCIDO);
    expect(d.accion).toBe("RESPONDER");
    expect(d.rutaInterna).toBeNull();
  });

  it.each(["/apix", "/API/auth", "/apis/x", "/%61pi/auth"])(
    "%s no es /api: se reescribe debajo del prefijo",
    (ruta) => {
      const d = decidir(ruta, resuelta("APP"));
      expect(d.accion).toBe("REESCRIBIR");
      expect(d.rutaInterna).toBe(`/s/app${ruta}`);
    },
  );
});

describe("rutas de sistema: el cron, la salud, el correo recibido y el reporte de CSP responden en cualquier host", () => {
  const DE_SISTEMA = [
    "/api/trabajos/cron",
    "/api/salud",
    RUTA_DEL_CORREO_RECIBIDO,
    RUTA_DEL_REPORTE_DE_CSP,
  ];

  it("la lista es cerrada y exacta: exactamente estas cuatro, congelada", () => {
    expect([...RUTAS_DE_SISTEMA]).toEqual(DE_SISTEMA);
    expect(Object.isFrozen(RUTAS_DE_SISTEMA)).toBe(true);
  });

  it.each([
    ...DE_SISTEMA,
    "/api/trabajos",
    "/api/trabajos/cron/",
    "/api/trabajos/cron/x",
    "/api/trabajos/cronx",
    "/api/salud/",
    "/api/salud/x",
    "/api/saludx",
    "/API/salud",
    "/Api/Trabajos/Cron",
    "/api/%73alud",
    "/api//salud",
    "/api/../api/salud",
    "/api/salud%2f",
    "/api/salud ",
    " /api/salud",
    "/api/seguridad",
    "/api/seguridad/reporte-csp/",
    "/api/seguridad/reporte-csp/x",
    "/api/seguridad/reporte-cspx",
    "/API/seguridad/reporte-csp",
    "/",
    "",
  ])("esRutaDeSistema(%j)", (ruta) => {
    expect(esRutaDeSistema(ruta)).toBe(DE_SISTEMA.includes(ruta));
  });

  const TODAS: readonly [string, EstadoDeLaResolucion][] = [
    ["host desconocido", HOST_DESCONOCIDO],
    ["base de marcas caída", HOST_NO_DISPONIBLE],
    ["APP", resuelta("APP")],
    ["LANDING", resuelta("LANDING")],
    ["CARTA", resuelta("CARTA")],
  ];

  it.each(DE_SISTEMA)("%s sigue su camino sin importar el host ni la marca", (ruta) => {
    for (const [cual, resolucion] of TODAS) {
      for (const produccion of [true, false]) {
        const d = decidir(ruta, resolucion, {}, produccion);
        expect(d.accion, cual).toBe("SEGUIR");
        expect(d.rutaInterna, cual).toBeNull();
        expect(d.estado, cual).toBeNull();
        expect(d.superficie, cual).toBe("SISTEMA");
      }
    }
  });

  it.each(DE_SISTEMA)(
    "%s: sin cookies, noindex siempre (aun en producción) y sin caché",
    (ruta) => {
      for (const [cual, resolucion] of TODAS) {
        const c = decidir(ruta, resolucion, {}, true).encabezadosDeRespuesta;
        expect(c["X-Robots-Tag"], cual).toBe("noindex");
        expect(c["Cache-Control"], cual).toBe("private, no-store");
        expect(c["Strict-Transport-Security"], cual).toBe("max-age=31536000");
        expect(
          Object.keys(c).map((n) => n.toLowerCase()),
          cual,
        ).not.toContain("set-cookie");
      }
    },
  );

  it.each(DE_SISTEMA)("%s: tampoco deja pasar un x-pd-* del cliente", (ruta) => {
    const d = decidir(ruta, HOST_DESCONOCIDO, [
      ["x-pd-marca", "otra"],
      ["authorization", "Bearer x"],
    ]);
    expect(d.encabezadosDePedido.get("x-pd-marca")).toBeNull();
    expect(d.encabezadosDePedido.get("x-pd-nonce")).toBe(NONCE);
    expect(d.encabezadosDePedido.get("authorization")).toBe("Bearer x");
  });

  it("lo parecido, en un host que no es APP, sigue siendo la neutra (no se abre otro /api)", () => {
    for (const ruta of ["/api/trabajos/cron/", "/api/salud/x", "/api/saludx", "/api/otra"]) {
      for (const [cual, resolucion] of TODAS.filter(
        ([, r]) => r.tipo !== "RESUELTA" || r.puerta.superficie !== "APP",
      )) {
        const d = decidir(ruta, resolucion);
        // Host desconocido: el 404 plano que contesta la puerta; base caída o host de otra superficie: la neutra.
        expect(d.rutaInterna, `${cual} ${ruta}`).toBe(
          resolucion.tipo === "DESCONOCIDO" ? null : "/s/neutra",
        );
        expect(d.superficie).toBe("NEUTRA");
      }
    }
  });
});

describe("decidirPuerta: encabezados del pedido que sigue", () => {
  it("borra todo x-pd-* del cliente y conserva el resto, en cualquier camino", () => {
    const entrantes = [
      ["host", "a.test"],
      ["x-pd-marca", "otra"],
      ["X-PD-Superficie", "APP"],
      ["x-pd-nonce", "inventado"],
      ["accept", "text/html"],
      ["cookie", "a=1"],
    ] as [string, string][];
    for (const [ruta, resolucion] of [
      ["/", resuelta("LANDING")],
      ["/api/x", resuelta("APP")],
      ["/", HOST_DESCONOCIDO],
      ["/s/app", resuelta("APP")],
    ] as const) {
      const d = decidir(ruta, resolucion, entrantes);
      expect(d.encabezadosDePedido.get("x-pd-marca")).toBeNull();
      expect(d.encabezadosDePedido.get("x-pd-superficie")).toBeNull();
      expect(d.encabezadosDePedido.get("x-pd-nonce")).toBe(NONCE);
      expect(d.encabezadosDePedido.get("accept")).toBe("text/html");
      expect(d.encabezadosDePedido.get("cookie")).toBe("a=1");
      expect(d.encabezadosDePedido.get("host")).toBe("a.test");
    }
  });

  it("pone el nonce y la CSP de este pedido (Next marca sus scripts con ella)", () => {
    const d = decidir("/", resuelta("APP"), { "content-security-policy": "default-src *" });
    expect(d.encabezadosDePedido.get("x-pd-nonce")).toBe(NONCE);
    const csp = d.encabezadosDePedido.get("content-security-policy");
    expect(csp).toContain(`'nonce-${NONCE}'`);
    expect(csp).not.toContain("*");
    expect(csp).toBe(d.encabezadosDeRespuesta["Content-Security-Policy"]);
  });

  it("no modifica los encabezados que recibe", () => {
    const entrantes = new Headers([["x-pd-marca", "otra"]]);
    decidirPuerta({
      encabezados: entrantes,
      ruta: "/",
      resolucion: resuelta("APP"),
      produccion: true,
      nonce: NONCE,
    });
    expect(entrantes.get("x-pd-marca")).toBe("otra");
    expect(entrantes.has("x-pd-nonce")).toBe(false);
  });
});

describe("decidirPuerta: cabeceras de respuesta por superficie", () => {
  it.each([
    ["APP", true, true],
    ["APP", false, true],
    ["LANDING", true, false],
    ["LANDING", false, true],
    ["CARTA", true, true],
    ["CARTA", false, true],
  ] as const)("%s con produccion=%s: noindex=%s", (s, produccion, noindex) => {
    const d = decidir("/", resuelta(s), {}, produccion);
    expect(d.encabezadosDeRespuesta["X-Robots-Tag"] === "noindex").toBe(noindex);
  });

  const cartaDe = (tipo: "MARCA" | "EMPRESA"): EstadoDeLaResolucion => ({
    tipo: "RESUELTA",
    puerta: {
      host: "carta.x.test",
      superficie: "CARTA",
      marcaId: "m1",
      duenio: tipo === "MARCA" ? { tipo } : { tipo, empresaId: "e1" },
      marca: { nombre: "Marca", tema: {}, hostDeApp: null },
    },
  });
  const robots = (ruta: string, tipo: "MARCA" | "EMPRESA", produccion: boolean) =>
    decidir(ruta, cartaDe(tipo), {}, produccion).encabezadosDeRespuesta["X-Robots-Tag"];

  it.each(["MARCA", "EMPRESA"] as const)(
    "la raíz de un host de carta con dueño %s, fuera de producción, lleva noindex",
    (tipo) => {
      expect(robots("/", tipo, false)).toBe("noindex");
    },
  );

  it("DEC-CAT-069: la raíz del host compartido lleva noindex en producción; la del dominio propio queda sin cabecera (decide la meta de la página)", () => {
    expect(robots("/", "MARCA", true)).toBe("noindex");
    expect(robots("/", "EMPRESA", true)).toBeUndefined();
  });

  it("DEC-CAT-050: en el dominio propio (dueño EMPRESA) y en producción, la carta y el portal van sin noindex", () => {
    expect(robots("/CODIGOdeVEINTIDOSletras", "EMPRESA", true)).toBeUndefined();
    expect(robots("/los-miches", "EMPRESA", true)).toBeUndefined();
    expect(robots("/portal/CODIGOdelPORTAL", "EMPRESA", true)).toBeUndefined();
  });

  const deMarcaDeUnaEmpresa: EstadoDeLaResolucion = {
    tipo: "RESUELTA",
    puerta: {
      host: "carta.cliente.test",
      superficie: "CARTA",
      marcaId: "m1",
      duenio: { tipo: "MARCA", empresaUnica: "e1" },
      marca: { nombre: "Marca", tema: {}, hostDeApp: null },
    },
  };

  it("DEC-CAT-051: el dominio de una marca de cliente con una sola empresa, en producción, deja la carta y el portal sin noindex", () => {
    const robotsDe = (ruta: string, produccion: boolean) =>
      decidir(ruta, deMarcaDeUnaEmpresa, {}, produccion).encabezadosDeRespuesta["X-Robots-Tag"];
    expect(robotsDe("/CODIGOdeVEINTIDOSletras", true)).toBeUndefined();
    expect(robotsDe("/portal/CODIGOdelPORTAL", true)).toBeUndefined();
    // Violaciones inyectadas: fuera de producción, el producto y la raíz siguen cerrados.
    expect(robotsDe("/CODIGOdeVEINTIDOSletras", false)).toBe("noindex");
    expect(robotsDe("/CODIGOdeVEINTIDOSletras/milanesa-1a2b3c4d", true)).toBe("noindex");
    expect(robotsDe("/", false)).toBe("noindex");
  });

  it("duenioParaIndexar: la empresa, la marca de una empresa y la marca (sin dato, cerrada)", () => {
    expect(duenioParaIndexar({ tipo: "EMPRESA", empresaId: "e1" })).toBe("EMPRESA");
    expect(duenioParaIndexar({ tipo: "MARCA", empresaUnica: "e1" })).toBe("MARCA_DE_UNA_EMPRESA");
    expect(duenioParaIndexar({ tipo: "MARCA" })).toBe("MARCA");
  });

  it("esHostDedicado (DEC-CAT-069): la empresa y la marca de una empresa; la marca sin dato o con varias, compartida", () => {
    expect(esHostDedicado({ tipo: "EMPRESA", empresaId: "e1" })).toBe(true);
    expect(esHostDedicado({ tipo: "MARCA", empresaUnica: "e1" })).toBe(true);
    expect(esHostDedicado({ tipo: "MARCA" })).toBe(false);
  });

  it("violación inyectada: el host compartido, fuera de producción y el producto siguen con noindex", () => {
    for (const ruta of ["/CODIGOdeVEINTIDOSletras", "/portal/CODIGOdelPORTAL"]) {
      expect(robots(ruta, "MARCA", true), `compartido ${ruta}`).toBe("noindex");
      expect(robots(ruta, "EMPRESA", false), `fuera de producción ${ruta}`).toBe("noindex");
      expect(robots(ruta, "MARCA", false), `compartido fuera de producción ${ruta}`).toBe(
        "noindex",
      );
    }
    expect(robots("/CODIGOdeVEINTIDOSletras/milanesa-1a2b3c4d", "EMPRESA", true)).toBe("noindex");
    expect(robots("/los-miches/milanesa-1a2b3c4d", "EMPRESA", true)).toBe("noindex");
  });

  it("la neutra es noindex aun en producción, y toda respuesta trae las cabeceras de seguridad", () => {
    for (const d of [
      decidir("/", HOST_DESCONOCIDO, {}, true),
      decidir("/", HOST_NO_DISPONIBLE, {}, true),
      decidir("/s/app", resuelta("LANDING"), {}, true),
    ]) {
      expect(d.encabezadosDeRespuesta["X-Robots-Tag"]).toBe("noindex");
      expect(d.encabezadosDeRespuesta["Content-Security-Policy"]).toContain(`'nonce-${NONCE}'`);
      expect(d.encabezadosDeRespuesta["Cache-Control"]).toBe("private, no-store");
    }
  });

  it("una ruta interna pedida a la landing en producción responde como neutra, no como landing", () => {
    expect(decidir("/s/x", resuelta("LANDING"), {}, true).superficie).toBe("NEUTRA");
  });
});
