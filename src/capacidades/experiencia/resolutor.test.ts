import { describe, expect, it } from "vitest";
import { err, ok } from "../../primitivas/resultado/resultado";
import type { DuenioDeLaPuerta, MarcaPublica, SuperficieServible } from "./puerta";
import {
  TAMANO_DE_LA_CACHE,
  VIDA_MAXIMA_DE_LA_CACHE_EN_MS,
  crearResolutorDePuerta,
  type ConsultaDeHost,
  type LecturaDeMarca,
} from "./resolutor";

const marca = (nombre: string): MarcaPublica => ({ nombre, tema: {}, hostDeApp: null });
const MARCAS: Record<string, MarcaPublica> = { mA: marca("Marca A"), mB: marca("Marca B") };
const DE_LA_MARCA: DuenioDeLaPuerta = { tipo: "MARCA" };
/** Hosts dedicados: cada uno de una empresa distinta de la misma marca `mA` (H-DOM-1). */
const DUENIOS: Record<string, DuenioDeLaPuerta> = {
  "carta.e1.test": { tipo: "EMPRESA", empresaId: "e1" },
  "carta.e2.test": { tipo: "EMPRESA", empresaId: "e2" },
};
const HOSTS: Record<string, [SuperficieServible, string]> = {
  "carta.e1.test": ["CARTA", "mA"],
  "carta.e2.test": ["CARTA", "mA"],
  "app.a.test": ["APP", "mA"],
  "a.test": ["LANDING", "mA"],
  "carta.a.test": ["CARTA", "mA"],
  "app.b.test": ["APP", "mB"],
  "sinmarca.test": ["APP", "mX"],
};

function armar(opciones: { vidaEnMs?: number; tamano?: number } = {}) {
  const reloj = { ms: 1_000 };
  const consultas: string[] = [];
  const lecturas: string[] = [];
  const contextos: string[] = [];
  const control = { falla: null as null | "err" | "lanza", marcaFalla: false };
  const consultarHost: ConsultaDeHost = (host, superficie) => {
    consultas.push(`${host}|${superficie}`);
    if (control.falla === "lanza") return Promise.reject(new Error("boom"));
    if (control.falla === "err") return Promise.resolve(err({ tipo: "Inesperado" }));
    const fila = HOSTS[host];
    return Promise.resolve(
      ok(
        fila !== undefined && fila[0] === superficie
          ? { marcaId: fila[1], duenio: DUENIOS[host] ?? DE_LA_MARCA }
          : null,
      ),
    );
  };
  const leerMarca: LecturaDeMarca = (id, host, superficie) => {
    lecturas.push(id);
    contextos.push(`${host}|${superficie}`);
    if (control.marcaFalla) return Promise.reject(new Error("boom"));
    return Promise.resolve(MARCAS[id] ?? null);
  };
  const fallos: string[] = [];
  const resolver = crearResolutorDePuerta({
    alFallar: (motivo) => fallos.push(motivo),
    consultarHost,
    leerMarca,
    normalizarHost: (crudo) => {
      const h = crudo.toLowerCase().replace(/:\d+$/, "");
      return /^[a-z0-9.-]+$/.test(h) && h !== "" ? h : null;
    },
    ahora: () => reloj.ms,
    ...opciones,
  });
  return { resolver, reloj, consultas, lecturas, contextos, control, fallos };
}

describe("crearResolutorDePuerta: resolución", () => {
  it("cada host da su superficie y su marca", async () => {
    const { resolver } = armar();
    for (const [host, superficie, id] of [
      ["app.a.test", "APP", "mA"],
      ["a.test", "LANDING", "mA"],
      ["carta.a.test", "CARTA", "mA"],
      ["app.b.test", "APP", "mB"],
    ] as const) {
      const r = await resolver(host);
      expect(r).toEqual({
        tipo: "RESUELTA",
        puerta: { host, superficie, marcaId: id, duenio: { tipo: "MARCA" }, marca: MARCAS[id] },
      });
    }
  });

  it("la lectura de la marca recibe el host normalizado y la superficie que lo sirve", async () => {
    const { resolver, contextos } = armar();
    await resolver("CARTA.A.TEST:443");
    await resolver("app.b.test");
    expect(contextos).toEqual(["carta.a.test|CARTA", "app.b.test|APP"]);
  });

  it("normaliza antes de resolver: mayúsculas y puerto dan el mismo host", async () => {
    const { resolver } = armar();
    const r = await resolver("APP.A.TEST:443");
    expect(r.tipo === "RESUELTA" && r.puerta.host).toBe("app.a.test");
  });

  it("un host desconocido es DESCONOCIDO y se preguntó por las cuatro superficies, en orden", async () => {
    const { resolver, consultas, lecturas } = armar();
    expect(await resolver("otro.test")).toEqual({ tipo: "DESCONOCIDO" });
    expect(consultas).toEqual([
      "otro.test|APP",
      "otro.test|LANDING",
      "otro.test|CARTA",
      "otro.test|SITIO",
    ]);
    expect(lecturas).toEqual([]);
  });

  it("corta en la primera superficie que lo sirve", async () => {
    const { resolver, consultas } = armar();
    await resolver("a.test");
    expect(consultas).toEqual(["a.test|APP", "a.test|LANDING"]);
  });

  it("un host cuya marca no se puede leer es DESCONOCIDO (sin versión que servir)", async () => {
    const { resolver } = armar();
    expect(await resolver("sinmarca.test")).toEqual({ tipo: "DESCONOCIDO" });
  });

  it("un host inválido es DESCONOCIDO sin consultar nada", async () => {
    const { resolver, consultas } = armar();
    for (const h of ["", "a b", "a_b.test", "[::1]"]) {
      expect(await resolver(h)).toEqual({ tipo: "DESCONOCIDO" });
    }
    expect(consultas).toEqual([]);
  });
});

describe("crearResolutorDePuerta: fallos", () => {
  it("un error devuelto por la base es NO_DISPONIBLE, no desconocido", async () => {
    const { resolver, control } = armar();
    control.falla = "err";
    expect(await resolver("app.a.test")).toEqual({ tipo: "NO_DISPONIBLE" });
  });

  it("una excepción de la consulta o de la lectura es NO_DISPONIBLE", async () => {
    const { resolver, control } = armar();
    control.falla = "lanza";
    expect(await resolver("app.a.test")).toEqual({ tipo: "NO_DISPONIBLE" });
    control.falla = null;
    control.marcaFalla = true;
    expect(await resolver("app.a.test")).toEqual({ tipo: "NO_DISPONIBLE" });
  });

  it("avisa el motivo del fallo, y solo el motivo", async () => {
    const { resolver, control, fallos } = armar();
    await resolver("app.a.test");
    expect(fallos).toEqual([]);
    control.falla = "err";
    await resolver("app.b.test");
    expect(fallos).toEqual(["BASE"]);
    control.falla = "lanza";
    await resolver("a.test");
    expect(fallos).toEqual(["BASE", "EXCEPCION"]);
    control.falla = null;
    control.marcaFalla = true;
    await resolver("carta.a.test");
    expect(fallos).toEqual(["BASE", "EXCEPCION", "EXCEPCION"]);
  });

  it("un host inválido o desconocido no es un fallo", async () => {
    const { resolver, fallos } = armar();
    await resolver("");
    await resolver("otro.test");
    expect(fallos).toEqual([]);
  });

  it("un fallo no se guarda: al volver la base, resuelve", async () => {
    const { resolver, control } = armar();
    control.falla = "err";
    expect((await resolver("app.a.test")).tipo).toBe("NO_DISPONIBLE");
    control.falla = null;
    expect((await resolver("app.a.test")).tipo).toBe("RESUELTA");
  });

  it("un fallo en medio de las superficies no sigue de largo a «desconocido»", async () => {
    const { resolver, control } = armar();
    control.falla = "err";
    expect(await resolver("carta.a.test")).toEqual({ tipo: "NO_DISPONIBLE" });
  });
});

describe("crearResolutorDePuerta: caché", () => {
  it("las constantes", () => {
    expect(VIDA_MAXIMA_DE_LA_CACHE_EN_MS).toBe(60_000);
    expect(TAMANO_DE_LA_CACHE).toBe(500);
  });

  it("repetir un host dentro de la vida no consulta de nuevo", async () => {
    const { resolver, consultas, lecturas, reloj } = armar();
    const primero = await resolver("app.a.test");
    reloj.ms += 59_999;
    expect(await resolver("app.a.test")).toBe(primero);
    expect(consultas).toEqual(["app.a.test|APP"]);
    expect(lecturas).toEqual(["mA"]);
  });

  it("a los 60 s justos vuelve a consultar (un dominio retirado deja de servirse)", async () => {
    const { resolver, consultas, reloj } = armar();
    await resolver("app.a.test");
    reloj.ms += 60_000;
    await resolver("app.a.test");
    expect(consultas).toEqual(["app.a.test|APP", "app.a.test|APP"]);
  });

  it("la vida pedida se respeta si es menor, y nunca pasa de 60 s", async () => {
    const corta = armar({ vidaEnMs: 1_000 });
    await corta.resolver("app.a.test");
    corta.reloj.ms += 1_000;
    await corta.resolver("app.a.test");
    expect(corta.consultas).toHaveLength(2);

    const larga = armar({ vidaEnMs: 3_600_000 });
    await larga.resolver("app.a.test");
    larga.reloj.ms += 60_000;
    await larga.resolver("app.a.test");
    expect(larga.consultas).toHaveLength(2);
  });

  it("también se guarda el «desconocido»", async () => {
    const { resolver, consultas } = armar();
    await resolver("otro.test");
    await resolver("otro.test");
    expect(consultas).toHaveLength(4);
  });

  it("no se mezcla nada entre hosts: cada uno conserva su marca, aunque estén en caché", async () => {
    const { resolver } = armar();
    const a1 = await resolver("app.a.test");
    const b1 = await resolver("app.b.test");
    const a2 = await resolver("app.a.test");
    const b2 = await resolver("app.b.test");
    const ids = [a1, b1, a2, b2].map((r) => (r.tipo === "RESUELTA" ? r.puerta.marcaId : null));
    expect(ids).toEqual(["mA", "mB", "mA", "mB"]);
    expect(await resolver("otro.test")).toEqual({ tipo: "DESCONOCIDO" });
  });

  it("los mayúsculas y el puerto comparten entrada de caché", async () => {
    const { resolver, consultas } = armar();
    await resolver("app.a.test");
    await resolver("APP.A.TEST:8443");
    expect(consultas).toEqual(["app.a.test|APP"]);
  });

  it("tamaño acotado: al llenarse sale el más viejo", async () => {
    const { resolver, consultas } = armar({ tamano: 2 });
    await resolver("app.a.test");
    await resolver("app.b.test");
    await resolver("a.test");
    const antes = consultas.length;
    await resolver("app.b.test");
    await resolver("a.test");
    expect(consultas).toHaveLength(antes);
    await resolver("app.a.test");
    expect(consultas.length).toBeGreaterThan(antes);
  });

  it("refrescar una entrada vencida no agranda la caché ni expulsa de más", async () => {
    const { resolver, consultas, reloj } = armar({ tamano: 2 });
    await resolver("app.a.test");
    await resolver("app.b.test");
    reloj.ms += 60_000;
    await resolver("app.a.test");
    const antes = consultas.length;
    await resolver("app.a.test");
    expect(consultas).toHaveLength(antes);
    // `app.b.test` venció: se vuelve a consultar, y con ello `app.a.test` (refrescado) sigue vigente.
    await resolver("app.b.test");
    expect(consultas.length).toBeGreaterThan(antes);
  });

  it("refrescar una entrada la pasa al final: no queda expuesta a salir primero", async () => {
    const { resolver, consultas, reloj } = armar({ tamano: 3 });
    await resolver("app.a.test"); // Z
    await resolver("app.b.test"); // B
    await resolver("a.test"); // C
    reloj.ms += 60_000; // las tres vencieron
    await resolver("app.b.test"); // refresca B: el orden pasa a Z, C, B
    await resolver("carta.a.test"); // llena: sale Z
    await resolver("sinmarca.test"); // llena: sale C (si B hubiera quedado primero, saldría B, recién refrescada)
    const antes = consultas.length;
    await resolver("app.b.test");
    expect(consultas).toHaveLength(antes);
  });

  it("un tamaño de 1 guarda solo el último", async () => {
    const { resolver, consultas } = armar({ tamano: 1 });
    await resolver("app.a.test");
    await resolver("app.b.test");
    await resolver("app.b.test");
    expect(consultas).toEqual(["app.a.test|APP", "app.b.test|APP"]);
    await resolver("app.a.test");
    expect(consultas).toHaveLength(3);
  });
});

describe("crearResolutorDePuerta: dueño del host (H-DOM-1)", () => {
  it("el dueño viaja con la puerta: marca en el host compartido, empresa en el dedicado", async () => {
    const { resolver } = armar();
    const compartido = await resolver("carta.a.test");
    const e1 = await resolver("carta.e1.test");
    expect(compartido.tipo === "RESUELTA" && compartido.puerta.duenio).toEqual({ tipo: "MARCA" });
    expect(e1.tipo === "RESUELTA" && e1.puerta.duenio).toEqual({
      tipo: "EMPRESA",
      empresaId: "e1",
    });
  });

  it("la caché no mezcla dueños entre hosts de la misma marca (ni en la segunda lectura)", async () => {
    const { resolver, consultas } = armar();
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      const e1 = await resolver("carta.e1.test");
      const e2 = await resolver("carta.e2.test");
      const compartido = await resolver("carta.a.test");
      expect(e1.tipo === "RESUELTA" && e1.puerta.duenio).toEqual({
        tipo: "EMPRESA",
        empresaId: "e1",
      });
      expect(e2.tipo === "RESUELTA" && e2.puerta.duenio).toEqual({
        tipo: "EMPRESA",
        empresaId: "e2",
      });
      expect(compartido.tipo === "RESUELTA" && compartido.puerta.duenio).toEqual({ tipo: "MARCA" });
    }
    // La segunda vuelta salió de la caché: no hubo consultas nuevas.
    const primeras = consultas.length;
    await resolver("carta.e1.test");
    expect(consultas.length).toBe(primeras);
  });
});
