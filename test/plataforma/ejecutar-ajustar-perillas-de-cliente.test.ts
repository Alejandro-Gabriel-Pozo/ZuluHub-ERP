import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ajustarPerillasDeCliente,
  leerArchivoDePerillas,
  type EntradaDeAjustePerillas,
} from "../../scripts/ejecutar-ajustar-perillas-de-cliente";
import type { EstadoDePerillas } from "../../src/adaptadores/postgres/estado-de-perillas";
import { CATALOGO_DE_PERILLAS } from "../../src/capacidades/planes/perillas";

/** Ajustar las perillas de un cliente con todo inyectado: el archivo contra el catálogo real, `ver` sin escribir, `aplicar` solo de lo que falta, repetir no cambia nada y las cerraduras. */

const leerJson = (nombre: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, "../../scripts/clientes", nombre), "utf8"));
const PERILLAS = leerJson("hdn-perillas.json");
const PLAN = leerJson("hdn.json") as {
  plan: { perillas: Record<string, { encendida?: boolean }> };
};
const ENCENDIDAS = Object.entries(PLAN.plan.perillas)
  .filter(([, v]) => v.encendida === true)
  .map(([k]) => k);
const ADMIN = "admin.perillas@ejemplo.test";
const CADENA = "postgres://dueno-centinela:clave-dueno-centinela@host-centinela.test/base";
const TENANT = "55555555-5555-4555-8555-555555555555";
const AHORA = new Date("2026-11-30T15:00:00Z");
const VACIO: EstadoDePerillas = { tenants: [TENANT], ajustes: [], administradores: [ADMIN] };

describe("el archivo de perillas se revisa contra el catálogo real", () => {
  const leer = (crudo: unknown, plan: readonly string[] = ENCENDIDAS) =>
    leerArchivoDePerillas(crudo, plan);
  const problemas = (crudo: unknown) => {
    const r = leer(crudo);
    return r.ok ? "" : r.problemas.join("\n");
  };

  it("el archivo real de hdn es válido y cada interruptor existe, es interruptor y no es facturar_antes_de_cobrar", () => {
    const r = leer(PERILLAS);
    expect(r.ok).toBe(true);
    if (r.ok) {
      for (const p of r.archivo.interruptores) {
        expect((CATALOGO_DE_PERILLAS as Record<string, { tipo: string }>)[p]?.tipo).toBe(
          "INTERRUPTOR",
        );
      }
      expect(r.archivo.interruptores).not.toContain("facturar_antes_de_cobrar");
      expect(r.archivo.limites).toEqual({ cajas_por_sucursal: "ILIMITADO" });
      // Cada una después de su requerida.
      const o = r.archivo.interruptores;
      expect(o.indexOf("recepcion_separada")).toBeLessThan(o.indexOf("conciliacion_de_tres_vias"));
    }
  });

  it.each([
    [
      "clave inexistente",
      { interruptores: ["no_existe"], limites: {} },
      "no existe en el catálogo",
    ],
    [
      "un límite en interruptores",
      { interruptores: ["cajas_por_sucursal"], limites: {} },
      "no es un interruptor",
    ],
    [
      "un interruptor en límites",
      { interruptores: [], limites: { salon: "1" } },
      "no es un límite",
    ],
    [
      "facturar antes de cobrar",
      { interruptores: ["facturar_antes_de_cobrar"], limites: {} },
      "no se enciende nunca",
    ],
    ["repetida", { interruptores: ["salon", "salon"], limites: {} }, "repetida"],
    [
      "límite mal escrito",
      { interruptores: [], limites: { cajas_por_sucursal: "mucho" } },
      "entero o ILIMITADO",
    ],
    [
      "campo que sobra",
      { interruptores: [], limites: {}, extra: 1 },
      "extra: no se esperaba este campo",
    ],
    [
      "requerida que no queda encendida",
      { interruptores: ["conciliacion_de_tres_vias"], limites: {} },
      "requiere",
    ],
  ])("rechaza: %s", (_n, crudo, texto) => {
    expect(problemas(crudo)).toContain(texto);
  });
});

function armar(
  opciones: {
    modo?: "ver" | "aplicar";
    ambiente?: string | undefined;
    estado?: EstadoDePerillas | "falla";
    entorno?: Record<string, string | undefined>;
    codigo?: number;
  } = {},
) {
  const salida: string[] = [];
  const errores: string[] = [];
  const casos: Array<{ caso: string; json: Record<string, unknown> }> = [];
  const entrada: EntradaDeAjustePerillas = {
    ambiente: "ambiente" in opciones ? opciones.ambiente : "cliente-hdn",
    modo: "modo" in opciones ? opciones.modo : "aplicar",
    entorno: {
      PEDERNAL_DB_MIGRACIONES: CADENA,
      PEDERNAL_DB_PLATAFORMA:
        "postgres://plat-centinela:clave-plat-centinela@host-centinela.test/base",
      PEDERNAL_CLAVE_CONTEXTO: "1:secreto-contexto-centinela",
      PEDERNAL_HOST_DE_LA_BASE: "host-centinela.test",
      ...opciones.entorno,
    },
    leerEstado: () =>
      opciones.estado === "falla"
        ? Promise.reject(new Error(`falló ${CADENA}`))
        : Promise.resolve(opciones.estado ?? VACIO),
    leerDatosDelCliente: () => ({ perillas: PERILLAS, encendidasEnElPlan: ENCENDIDAS }),
    ejecutarCaso: (caso, json) => {
      casos.push({ caso, json: json as Record<string, unknown> });
      return Promise.resolve({ codigo: opciones.codigo ?? 0, datos: new Map() });
    },
    ahora: () => AHORA,
    info: (l) => salida.push(l),
    error: (l) => errores.push(l),
    comando: () => undefined,
  };
  return { entrada, casos, salida, errores, texto: () => [...salida, ...errores].join("\n") };
}

describe("ajustar las perillas de un cliente", () => {
  it("`ver` muestra lo que falta y NO ejecuta ningún caso (no exige las variables de plataforma)", async () => {
    const t = armar({
      modo: "ver",
      entorno: { PEDERNAL_DB_PLATAFORMA: undefined, PEDERNAL_CLAVE_CONTEXTO: undefined },
    });
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(0);
    expect(t.casos).toEqual([]);
    expect(t.texto()).toContain("falta ajustar");
    expect(t.texto()).toContain("faltan 12 de 12");
  });

  it("`aplicar` ajusta TODAS las que faltan, una vez, con la clave de la perilla y del valor, desde ahora y sin programadas", async () => {
    const t = armar();
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(0);
    expect(t.casos).toHaveLength(12);
    expect(new Set(t.casos.map((c) => c.json["claveDeIdempotencia"])).size).toBe(12);
    for (const c of t.casos) {
      expect(c.caso).toBe("ajustarPerilla");
      expect(c.json).toMatchObject({
        tenantId: TENANT,
        empresaId: null,
        vigenteDesde: AHORA,
        numeroEsperado: null,
        reemplazaProgramada: false,
      });
      expect(c.json["claveDeIdempotencia"]).toMatch(/^perilla-v1-hdn-[A-Za-z0-9-]+$/);
    }
    const por = (p: string) => t.casos.find((c) => c.json["perilla"] === p)?.json["valor"];
    expect(por("salon")).toEqual({ tipo: "INTERRUPTOR", encendida: true });
    expect(por("cajas_por_sucursal")).toEqual({ tipo: "LIMITE", limite: "ILIMITADO" });
    expect(t.casos.some((c) => c.json["perilla"] === "facturar_antes_de_cobrar")).toBe(false);
  });

  it("repetir cuando ya están ajustadas no cambia nada (todas se saltean)", async () => {
    const leido = leerArchivoDePerillas(PERILLAS, ENCENDIDAS);
    if (!leido.ok) throw new Error("el archivo de hdn no es válido");
    const ajustes = [
      ...leido.archivo.interruptores.map((perilla, i) => ({
        perilla,
        numero: i + 1,
        valor: "1",
        vigenteDesde: new Date("2026-11-30T14:00:00Z"),
      })),
      {
        perilla: "cajas_por_sucursal",
        numero: 1,
        valor: "ILIMITADO",
        vigenteDesde: new Date("2026-11-30T14:00:00Z"),
      },
    ];
    const t = armar({ estado: { ...VACIO, ajustes } });
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(0);
    expect(t.casos).toEqual([]);
    expect(t.texto()).toContain("ya estaban 12");
  });

  it("si la última decisión de una perilla fue otra, la corrige con el número visto (espera optimista)", async () => {
    const t = armar({
      estado: {
        ...VACIO,
        ajustes: [
          {
            perilla: "salon",
            numero: 3,
            valor: "0",
            vigenteDesde: new Date("2026-11-30T14:00:00Z"),
          },
        ],
      },
    });
    await ajustarPerillasDeCliente(t.entrada);
    const salon = t.casos.find((c) => c.json["perilla"] === "salon");
    expect(salon?.json["numeroEsperado"]).toBe(3);
    expect(String(salon?.json["claveDeIdempotencia"])).toContain("desde-3");
  });

  it("un ajuste PROGRAMADO pendiente corta antes de aplicar nada", async () => {
    const t = armar({
      estado: {
        ...VACIO,
        ajustes: [
          {
            perilla: "salon",
            numero: 1,
            valor: "0",
            vigenteDesde: new Date("2026-12-31T00:00:00Z"),
          },
        ],
      },
    });
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(1);
    expect(t.casos).toEqual([]);
  });

  it("si un ajuste se rechaza, se detiene y dice que repetir es seguro", async () => {
    const t = armar({ codigo: 1 });
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(1);
    expect(t.casos).toHaveLength(1);
    expect(t.texto()).toContain("repetir el flujo es seguro");
  });

  it.each([
    ["ambiente fuera de la lista", { ambiente: "preview" }],
    ["sin modo", { modo: undefined as unknown as "ver" }],
    [
      "cadena de otra base",
      { entorno: { PEDERNAL_DB_MIGRACIONES: "postgres://u:p@otro.test/db" } },
    ],
    ["host en la query", { entorno: { PEDERNAL_DB_MIGRACIONES: `${CADENA}?host=otro.test` } }],
    ["sin host declarado", { entorno: { PEDERNAL_HOST_DE_LA_BASE: undefined } }],
    ["aplicar sin clave de contexto", { entorno: { PEDERNAL_CLAVE_CONTEXTO: undefined } }],
  ])("cierra ante la duda: %s (no ejecuta nada)", async (_n, cambios) => {
    const t = armar(cambios);
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(2);
    expect(t.casos).toEqual([]);
  });

  it.each([
    ["dos tenants", { ...VACIO, tenants: [TENANT, "66666666-6666-4666-8666-666666666666"] }],
    ["ningún tenant", { ...VACIO, tenants: [] }],
    ["sin administrador", { ...VACIO, administradores: [] }],
    ["falla la lectura", "falla" as const],
  ])("no aplica nada si el estado no cierra: %s", async (_n, estado) => {
    const t = armar({ estado });
    expect(await ajustarPerillasDeCliente(t.entrada)).toBe(1);
    expect(t.casos).toEqual([]);
  });

  it("nada sensible sale en lo que se imprime", async () => {
    for (const opciones of [
      {},
      { modo: "ver" as const },
      { estado: "falla" as const },
      { codigo: 1 },
    ]) {
      const t = armar(opciones);
      await ajustarPerillasDeCliente(t.entrada);
      for (const p of [
        ADMIN,
        "clave-dueno-centinela",
        "clave-plat-centinela",
        "secreto-contexto-centinela",
      ]) {
        expect(t.texto()).not.toContain(p);
      }
    }
  });
});
