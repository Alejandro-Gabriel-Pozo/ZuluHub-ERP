import { describe, expect, it } from "vitest";
import {
  activarModulosDeCliente,
  leerLaSeleccion,
  listaCerradaDeModulos,
  PERILLAS_QUE_TODO_NO_ENCIENDE,
  perillasParaTodo,
  primerInstanteDeVigencia,
  revisarLaSeleccion,
  type EntradaDeActivarModulos,
  type ModoDeModulos,
} from "../../scripts/ejecutar-activar-modulos-de-cliente";
import type {
  EstadoDeModulos,
  VersionDePlanLeida,
} from "../../src/adaptadores/postgres/estado-de-modulos";
import type { EstadoDePerillas } from "../../src/adaptadores/postgres/estado-de-perillas";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../../src/capacidades/planes/perillas";

/**
 * Activar módulos de un cliente con todo inyectado: la lista cerrada contra el catálogo real, `ver` sin escribir, `aplicar` en dos tiempos (el plan nuevo rige desde el día siguiente), repetir y dos corridas
 * a la vez no duplican nada (la base falsa aplica la clave de idempotencia como la real), nada se pisa y `desactivar` no toca el plan. La prueba contra Postgres real y el rol real está en
 * `test/integracion/activar-modulos-de-cliente.test.ts`.
 */

const CADENA = "postgres://dueno-centinela:clave-dueno-centinela@host-centinela.test/base";
const ENTORNO = {
  PEDERNAL_DB_MIGRACIONES: CADENA,
  PEDERNAL_HOST_DE_LA_BASE: "host-centinela.test",
  PEDERNAL_DB_PLATAFORMA:
    "postgres://plataforma-centinela:clave-plataforma-centinela@host-centinela.test/base",
  PEDERNAL_CLAVE_CONTEXTO: "1:secreto-de-contexto-centinela",
};
const ADMIN = "admin.modulos@ejemplo.test";
const TENANT = "55555555-5555-4555-8555-555555555555";
const EMPRESA = "66666666-6666-4666-8666-666666666666";
const PLAN = "77777777-7777-4777-8777-777777777777";
const V1 = "88888888-8888-4888-8888-888888888888";
const MODULO = "venta_sin_emision";
const PERILLAS = { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } };
// 15:00 UTC = 12:00 en Argentina.
const AHORA = new Date("2026-12-10T15:00:00Z");
const MANANA = new Date("2026-12-11T03:00:00Z");

const version = (parcial: Partial<VersionDePlanLeida>): VersionDePlanLeida => ({
  id: V1,
  planId: PLAN,
  planCodigo: "hdn-completo",
  numero: 1,
  estado: "PUBLICADA",
  version: 1,
  nombreComercial: "Plan Hoteles del Neuquén",
  modulos: ["administracion", "clientes", "salon"],
  perillas: PERILLAS,
  ...parcial,
});

/** Una base falsa que aplica los casos como los reales: la clave de idempotencia repetida con lo mismo devuelve lo guardado y con otra cosa se rechaza. */
function baseFalsa(inicial?: Partial<EstadoDeModulos>) {
  const estado = {
    tenants: [TENANT],
    empresas: [EMPRESA],
    asignaciones: [
      { numero: 1, versionDePlanId: V1, vigenteDesde: new Date("2026-11-27T12:00:00Z") },
    ],
    versiones: [version({})],
    diasDeAnticipacionDeSuba: 1,
    modulos: [] as EstadoDeModulos["modulos"][number][],
    administradores: [ADMIN],
    ...inicial,
  } as { -readonly [K in keyof EstadoDeModulos]: EstadoDeModulos[K] } & {
    modulos: EstadoDeModulos["modulos"][number][];
    asignaciones: EstadoDeModulos["asignaciones"][number][];
    versiones: VersionDePlanLeida[];
  };
  const ajustes: Array<EstadoDePerillas["ajustes"][number]> = [];
  const claves = new Map<string, string>();
  const llamadas: Array<{ caso: string; json: Record<string, unknown> }> = [];
  let siguienteId = 100;
  const ejecutarCaso: EntradaDeActivarModulos["ejecutarCaso"] = (caso, jsonCrudo) => {
    const json = jsonCrudo as Record<string, unknown>;
    llamadas.push({ caso, json });
    const clave = String(json["claveDeIdempotencia"]);
    const huella = JSON.stringify(json);
    const previa = claves.get(clave);
    if (previa !== undefined) {
      // La misma clave con otros datos se rechaza (`CLAVE_REUTILIZADA`); con los mismos devuelve lo guardado sin escribir.
      return Promise.resolve({ codigo: previa === huella ? 0 : 1, datos: new Map() });
    }
    claves.set(clave, huella);
    if (caso === "guardarBorradorDePlan") {
      estado.versiones.push(
        version({
          id: `borrador-${String(siguienteId++)}`,
          numero: null,
          estado: "BORRADOR",
          modulos: json["modulos"] as string[],
          nombreComercial: json["nombreComercial"] as string,
          perillas: json["perillas"] as Record<string, unknown>,
        }),
      );
    } else if (caso === "publicarVersionDePlan") {
      const borrador = estado.versiones.find((v) => v.estado === "BORRADOR");
      if (borrador === undefined) return Promise.resolve({ codigo: 1, datos: new Map() });
      const publicadas = estado.versiones.filter((v) => v.estado === "PUBLICADA");
      estado.versiones[estado.versiones.indexOf(borrador)] = {
        ...borrador,
        id: `v-${String(siguienteId++)}`,
        estado: "PUBLICADA",
        numero: publicadas.length + 1,
      };
    } else if (caso === "asignarPlan") {
      estado.asignaciones.push({
        numero: estado.asignaciones.length + 1,
        versionDePlanId: json["versionDePlanId"] as string,
        vigenteDesde: json["vigenteDesde"] as Date,
      });
    } else if (caso === "ajustarPerilla") {
      const valor = json["valor"] as { tipo: string; encendida?: boolean };
      ajustes.push({
        perilla: json["perilla"] as string,
        numero: ajustes.filter((a) => a.perilla === json["perilla"]).length + 1,
        valor: valor.tipo === "INTERRUPTOR" && valor.encendida === true ? "1" : "0",
        vigenteDesde: json["vigenteDesde"] as Date,
      });
    } else if (caso === "activarModuloDeEmpresa" || caso === "desactivarModuloDeEmpresa") {
      const activo = caso === "activarModuloDeEmpresa";
      const fila = estado.modulos.find((m) => m.modulo === json["modulo"]);
      if (fila === undefined)
        estado.modulos.push({
          empresaId: EMPRESA,
          modulo: json["modulo"] as string,
          activo,
          version: 1,
        });
      else
        estado.modulos[estado.modulos.indexOf(fila)] = {
          ...fila,
          activo,
          version: fila.version + 1,
        };
    }
    return Promise.resolve({ codigo: 0, datos: new Map() });
  };
  return { estado, llamadas, ejecutarCaso, ajustes };
}

function correr(
  base: ReturnType<typeof baseFalsa>,
  modo: ModoDeModulos | undefined,
  ahora: Date = AHORA,
  extra: Partial<EntradaDeActivarModulos> = {},
) {
  const salida: string[] = [];
  return {
    salida,
    codigo: activarModulosDeCliente({
      ambiente: "cliente-hdn",
      modo,
      seleccion: MODULO,
      entorno: ENTORNO,
      leerEstado: () => Promise.resolve(structuredClone(base.estado)),
      leerEstadoDePerillas: () =>
        Promise.resolve({
          tenants: base.estado.tenants,
          ajustes: structuredClone(base.ajustes),
          administradores: base.estado.administradores,
        }),
      ejecutarCaso: base.ejecutarCaso,
      ahora: () => ahora,
      info: (l) => salida.push(l),
      error: (l) => salida.push(`ERR ${l}`),
      comando: () => undefined,
      ...extra,
    }),
  };
}
const casos = (b: ReturnType<typeof baseFalsa>) => b.llamadas.map((l) => l.caso);

describe("la lista cerrada sale del catálogo y la selección se revisa contra ella", () => {
  const catalogo = CATALOGO_DE_MODULOS as unknown as Record<
    string,
    { estado: string; obligatorio: boolean; requiere: readonly string[] }
  >;
  const cerrada = listaCerradaDeModulos();

  it("es exactamente lo disponible y no obligatorio del catálogo vigente (incluye caja y venta_sin_emision)", () => {
    const esperada = Object.keys(catalogo).filter(
      (m) => catalogo[m]?.estado === "disponible" && catalogo[m]?.obligatorio !== true,
    );
    expect([...cerrada].sort()).toEqual(esperada.sort());
    expect(cerrada).toContain(MODULO);
    expect(cerrada).toContain("caja");
    expect(cerrada).not.toContain("administracion");
    expect(cerrada).not.toContain("clientes");
  });

  it("un módulo en desarrollo, si lo hubiera, no está", () => {
    for (const m of Object.keys(catalogo)) {
      if (catalogo[m]?.estado !== "disponible") expect(cerrada).not.toContain(m);
    }
  });

  it.each([
    ["una selección vacía", [], "ningún módulo"],
    ["un módulo desconocido", ["no_existe"], "no está entre los módulos"],
    ["uno heredado del prototipo de Object", ["constructor"], "no está entre los módulos"],
    ["uno obligatorio", ["administracion"], "no está entre los módulos"],
    ["uno repetido", [MODULO, MODULO], "repetido"],
  ])("rechaza %s", (_nombre, seleccion, texto) => {
    expect(revisarLaSeleccion(seleccion, cerrada).join("\n")).toContain(texto);
  });

  it("acepta un subconjunto", () => {
    expect(revisarLaSeleccion([MODULO, "caja"], cerrada)).toEqual([]);
  });

  it("leer la selección: solo claves separadas por comas; lo demás es null (nunca llega a la base)", () => {
    expect(leerLaSeleccion("caja,venta_sin_emision")).toEqual(["caja", "venta_sin_emision"]);
    expect(leerLaSeleccion("")).toEqual([]);
    expect(leerLaSeleccion(undefined)).toEqual([]);
    for (const malo of ["caja venta", "caja;rm -rf", "Caja", "caja,", ",caja", "caja,,x", "$(x)"])
      expect(leerLaSeleccion(malo), malo).toBeNull();
  });

  it("una selección que no sirve corta antes de leer la base (aplicar y desactivar)", async () => {
    for (const modo of ["aplicar", "desactivar"] as const) {
      const b = baseFalsa();
      for (const seleccion of ["", "no_existe", "administracion", "caja;x"]) {
        const r = correr(b, modo, AHORA, { seleccion });
        expect(await r.codigo, `${modo} ${seleccion}`).toBe(2);
      }
      expect(b.llamadas).toEqual([]);
    }
  });
});

describe("el primer instante de vigencia (suba de plan, día civil de Argentina)", () => {
  it("con 1 día de anticipación es la medianoche argentina del día siguiente", () => {
    expect(primerInstanteDeVigencia(AHORA, 1)).toEqual(MANANA);
    // A las 22:30 en Argentina (01:30 UTC del día siguiente) el «hoy» sigue siendo el de Argentina.
    expect(primerInstanteDeVigencia(new Date("2026-12-11T01:30:00Z"), 1)).toEqual(MANANA);
  });
  it("con 0 días no es retroactiva: es el instante actual", () => {
    expect(primerInstanteDeVigencia(AHORA, 0)).toEqual(AHORA);
  });
});

describe("ver no escribe", () => {
  it("no ejecuta ningún caso, no pide las variables de plataforma y cuenta lo que falta", async () => {
    const b = baseFalsa();
    const r = correr(b, "ver", AHORA, {
      entorno: { PEDERNAL_DB_MIGRACIONES: CADENA, PEDERNAL_HOST_DE_LA_BASE: "host-centinela.test" },
    });
    expect(await r.codigo).toBe(0);
    expect(b.llamadas).toEqual([]);
    expect(r.salida.join("\n")).toContain("FUERA del plan");
    expect(r.salida.join("\n")).toContain("No se cambió nada");
  });
});

describe("ver diagnostica toda la lista cerrada (sin escribir ni pedir selección)", () => {
  it("dice, por módulo, si está en el plan vigente, si está activado y el estado: ACTIVO, SOLO LECTURA o NO ACTIVO", async () => {
    const b = baseFalsa({
      versiones: [version({ modulos: ["administracion", "clientes", "catalogo", "stock"] })],
      modulos: [
        { empresaId: EMPRESA, modulo: "catalogo", activo: true, version: 1 },
        { empresaId: EMPRESA, modulo: "caja", activo: true, version: 1 },
        { empresaId: EMPRESA, modulo: "stock", activo: false, version: 2 },
      ],
    });
    const r = correr(b, "ver", AHORA, { seleccion: undefined });
    expect(await r.codigo).toBe(0);
    const texto = r.salida.join("\n");
    expect(texto).toContain(
      "catalogo: en el plan vigente; activado en la empresa; estado: ACTIVO.",
    );
    expect(texto).toContain(
      "caja: FUERA del plan vigente; activado en la empresa; estado: SOLO LECTURA.",
    );
    expect(texto).toContain(
      "stock: en el plan vigente; no activado en la empresa; estado: NO ACTIVO.",
    );
    expect(texto).toContain(
      `${MODULO}: FUERA del plan vigente; no activado en la empresa; estado: NO ACTIVO.`,
    );
    for (const modulo of listaCerradaDeModulos()) expect(texto).toContain(`${modulo}: `);
    expect(texto).not.toContain(ADMIN);
    expect(b.llamadas).toEqual([]);
  });
});

describe("aplicar con una selección de varios módulos", () => {
  it("activa en el orden de `requiere` y el plan nuevo trae todos", async () => {
    const b = baseFalsa();
    const primera = correr(b, "aplicar", AHORA, { seleccion: "ventas,caja,catalogo" });
    expect(await primera.codigo, primera.salida.join("\n")).toBe(0);
    expect(b.llamadas[0]?.json["modulos"]).toEqual([
      "administracion",
      "caja",
      "catalogo",
      "clientes",
      "salon",
      "ventas",
    ]);
    const dia2 = correr(b, "aplicar", new Date("2026-12-11T12:00:00Z"), {
      seleccion: "ventas,caja,catalogo",
    });
    expect(await dia2.codigo, dia2.salida.join("\n")).toBe(0);
    expect(
      b.llamadas.filter((l) => l.caso === "activarModuloDeEmpresa").map((l) => l.json["modulo"]),
    ).toEqual(["catalogo", "caja", "ventas"]);
  });

  it("un módulo que requiere otro que no está en la selección ni activo se rechaza y lo dice, sin escribir", async () => {
    const b = baseFalsa();
    const r = correr(b, "aplicar", AHORA, { seleccion: "comandas" });
    expect(await r.codigo).toBe(1);
    expect(r.salida.join("\n")).toContain("«comandas» requiere «ventas»");
    expect(b.llamadas).toEqual([]);
  });

  it("un módulo activado pero FUERA del plan (solo lectura) pasa a activo con el plan nuevo, sin reactivarlo", async () => {
    const b = baseFalsa({
      modulos: [{ empresaId: EMPRESA, modulo: "caja", activo: true, version: 1 }],
    });
    const primera = correr(b, "aplicar", AHORA, { seleccion: "caja" });
    expect(await primera.codigo, primera.salida.join("\n")).toBe(0);
    expect(casos(b)).toEqual(["guardarBorradorDePlan", "publicarVersionDePlan", "asignarPlan"]);
    const dia2 = correr(b, "aplicar", new Date("2026-12-11T12:00:00Z"), { seleccion: "caja" });
    expect(await dia2.codigo).toBe(0);
    expect(casos(b)).not.toContain("activarModuloDeEmpresa");
  });
});

describe("aplicar, en dos tiempos", () => {
  it("el primer día publica y asigna el plan nuevo (rige mañana) y NO activa; el día siguiente activa; repetir no cambia nada", async () => {
    const b = baseFalsa();
    const primera = correr(b, "aplicar");
    expect(await primera.codigo, primera.salida.join("\n")).toBe(0);
    expect(casos(b)).toEqual(["guardarBorradorDePlan", "publicarVersionDePlan", "asignarPlan"]);
    const borrador = b.llamadas[0]?.json;
    // Módulos actuales ∪ el pedido; nombre y perillas del plan que rige; el borrador nace (versión esperada nula).
    expect(borrador?.["modulos"]).toEqual(["administracion", "clientes", "salon", MODULO]);
    expect(borrador?.["nombreComercial"]).toBe("Plan Hoteles del Neuquén");
    expect(borrador?.["perillas"]).toEqual(PERILLAS);
    expect(borrador?.["versionEsperada"]).toBeNull();
    const asignacion = b.llamadas[2]?.json;
    expect(asignacion?.["vigenteDesde"]).toEqual(MANANA);
    expect(asignacion?.["numeroEsperado"]).toBe(1);
    expect(asignacion?.["reemplazaProgramada"]).toBe(false);
    expect(primera.salida.join("\n")).toContain("Volvé a correr");

    // Mismo día, otra vez: el cambio ya está programado, no hace nada.
    const antes = b.llamadas.length;
    const segunda = correr(b, "aplicar", new Date("2026-12-10T18:00:00Z"));
    expect(await segunda.codigo).toBe(0);
    expect(b.llamadas.length).toBe(antes);
    expect(b.estado.modulos).toEqual([]);

    // El día siguiente el plan nuevo rige: activa el módulo, con clave fija por módulo y estado.
    const tercera = correr(b, "aplicar", new Date("2026-12-11T12:00:00Z"));
    expect(await tercera.codigo, tercera.salida.join("\n")).toBe(0);
    expect(casos(b).slice(antes)).toEqual(["activarModuloDeEmpresa"]);
    expect(b.llamadas.at(-1)?.json["claveDeIdempotencia"]).toBe(
      `activar-modulos-v1-hdn-activar-${MODULO}-desde-0`,
    );
    expect(b.estado.modulos).toEqual([
      { empresaId: EMPRESA, modulo: MODULO, activo: true, version: 1 },
    ]);

    // Repetir no cambia nada (ni vuelve a llamar).
    const total = b.llamadas.length;
    const cuarta = correr(b, "aplicar", new Date("2026-12-11T13:00:00Z"));
    expect(await cuarta.codigo).toBe(0);
    expect(b.llamadas.length).toBe(total);
    expect(cuarta.salida.join("\n")).toContain("ya está activo");
  });

  it("idempotencia: si la corrida se cortó después de guardar el borrador, repetir no lo duplica y publica", async () => {
    const b = baseFalsa();
    const original = b.ejecutarCaso;
    let cortar = true;
    b.ejecutarCaso = async (caso, json, email, s) => {
      if (caso === "publicarVersionDePlan" && cortar) {
        cortar = false;
        return { codigo: 1, datos: new Map() };
      }
      return original(caso, json, email, s);
    };
    expect(await correr(b, "aplicar").codigo).toBe(1);
    expect(b.estado.versiones.filter((v) => v.estado === "BORRADOR")).toHaveLength(1);
    expect(await correr(b, "aplicar").codigo).toBe(0);
    expect(b.estado.versiones.filter((v) => v.numero === 2)).toHaveLength(1);
    expect(b.estado.asignaciones).toHaveLength(2);
    expect(casos(b).filter((c) => c === "guardarBorradorDePlan")).toHaveLength(1);
  });

  it("concurrencia: dos corridas a la vez sobre el mismo estado dejan UN borrador, UNA versión y UNA asignación", async () => {
    const b = baseFalsa();
    const [uno, otro] = await Promise.all([
      correr(b, "aplicar").codigo,
      correr(b, "aplicar").codigo,
    ]);
    expect([uno, otro]).toEqual([0, 0]);
    expect(b.estado.versiones.filter((v) => v.numero === 2)).toHaveLength(1);
    expect(b.estado.asignaciones).toHaveLength(2);
  });

  it("concurrencia en la activación: dos corridas activan el módulo una sola vez", async () => {
    const b = baseFalsa({
      versiones: [version({ modulos: ["administracion", "clientes", "salon", MODULO] })],
    });
    const [uno, otro] = await Promise.all([
      correr(b, "aplicar").codigo,
      correr(b, "aplicar").codigo,
    ]);
    expect([uno, otro]).toEqual([0, 0]);
    expect(b.estado.modulos).toEqual([
      { empresaId: EMPRESA, modulo: MODULO, activo: true, version: 1 },
    ]);
  });

  it("si el plan que rige ya trae el módulo, solo lo activa (sin publicar ni asignar)", async () => {
    const b = baseFalsa({
      versiones: [version({ modulos: ["administracion", "clientes", "salon", MODULO] })],
    });
    expect(await correr(b, "aplicar").codigo).toBe(0);
    expect(casos(b)).toEqual(["activarModuloDeEmpresa"]);
  });

  it("no pisa un borrador DISTINTO del plan: frena sin escribir nada", async () => {
    const b = baseFalsa();
    b.estado.versiones.push(
      version({
        id: "borrador-ajeno",
        numero: null,
        estado: "BORRADOR",
        modulos: ["administracion", "clientes", "compras"],
      }),
    );
    const r = correr(b, "aplicar");
    expect(await r.codigo).toBe(1);
    expect(b.llamadas).toEqual([]);
    expect(r.salida.join("\n")).toContain("no se pisa");
  });

  it("un cambio de plan programado que no incluye el módulo frena todo (no se pisa la decisión de otra persona)", async () => {
    const b = baseFalsa();
    b.estado.versiones.push(
      version({ id: "v-otra", numero: 2, modulos: ["administracion", "clientes"] }),
    );
    b.estado.asignaciones.push({ numero: 2, versionDePlanId: "v-otra", vigenteDesde: MANANA });
    const r = correr(b, "aplicar");
    expect(await r.codigo).toBe(1);
    expect(b.llamadas).toEqual([]);
  });

  it("aislamiento: más de un tenant o de una empresa frena sin escribir", async () => {
    const dosTenants = baseFalsa({ tenants: [TENANT, "99999999-9999-4999-8999-999999999999"] });
    expect(await correr(dosTenants, "aplicar").codigo).toBe(1);
    const dosEmpresas = baseFalsa({ empresas: [EMPRESA, "99999999-9999-4999-8999-999999999999"] });
    expect(await correr(dosEmpresas, "aplicar").codigo).toBe(1);
    expect([...dosTenants.llamadas, ...dosEmpresas.llamadas]).toEqual([]);
  });

  it("sin política de cambio de plan cargada no asigna nada", async () => {
    const b = baseFalsa({ diasDeAnticipacionDeSuba: null });
    expect(await correr(b, "aplicar").codigo).toBe(1);
    expect(casos(b)).not.toContain("asignarPlan");
  });

  it("autorización: sin administrador ADMIN activo no se hace nada", async () => {
    const b = baseFalsa({ administradores: [] });
    expect(await correr(b, "aplicar").codigo).toBe(1);
    expect(b.llamadas).toEqual([]);
  });

  it("se detiene si un caso se rechaza y lo dice", async () => {
    const b = baseFalsa();
    b.ejecutarCaso = () => Promise.resolve({ codigo: 1, datos: new Map() });
    const r = correr(b, "aplicar");
    expect(await r.codigo).toBe(1);
    expect(r.salida.join("\n")).toContain("Se detuvo en");
  });
});

describe("desactivar es el espejo y no toca el plan", () => {
  it("desactiva el módulo activo, con clave por su versión, y repetir no cambia nada; activar de nuevo después usa otra clave", async () => {
    const b = baseFalsa({
      versiones: [version({ modulos: ["administracion", "clientes", "salon", MODULO] })],
      modulos: [{ empresaId: EMPRESA, modulo: MODULO, activo: true, version: 1 }],
    });
    expect(await correr(b, "desactivar").codigo).toBe(0);
    expect(casos(b)).toEqual(["desactivarModuloDeEmpresa"]);
    expect(b.estado.modulos[0]?.activo).toBe(false);
    expect(b.estado.versiones).toHaveLength(1);
    expect(b.estado.asignaciones).toHaveLength(1);
    expect(await correr(b, "desactivar").codigo).toBe(0);
    expect(b.llamadas).toHaveLength(1);
    // Activarlo otra vez NO se confunde con un reintento de la primera activación.
    expect(await correr(b, "aplicar").codigo).toBe(0);
    expect(b.llamadas.at(-1)?.json["claveDeIdempotencia"]).toBe(
      `activar-modulos-v1-hdn-activar-${MODULO}-desde-2`,
    );
    expect(b.estado.modulos[0]?.activo).toBe(true);
  });
});

describe("cerraduras de entrada", () => {
  it.each([
    ["un ambiente fuera de la lista", { ambiente: "produccion" }],
    ["sin ambiente", { ambiente: undefined }],
  ])("%s: no hace nada", async (_n, extra) => {
    const b = baseFalsa();
    expect(await correr(b, "aplicar", AHORA, extra).codigo).toBe(2);
    expect(b.llamadas).toEqual([]);
  });

  it("un modo desconocido no hace nada", async () => {
    const b = baseFalsa();
    expect(await correr(b, undefined).codigo).toBe(2);
  });

  it("el host de la cadena tiene que ser el declarado", async () => {
    const b = baseFalsa();
    const r = correr(b, "aplicar", AHORA, {
      entorno: { ...ENTORNO, PEDERNAL_HOST_DE_LA_BASE: "otro.test" },
    });
    expect(await r.codigo).toBe(2);
    expect(b.llamadas).toEqual([]);
  });

  it("falta una variable de plataforma en aplicar: la nombra y no hace nada", async () => {
    const b = baseFalsa();
    const sinClave: Record<string, string> = { ...ENTORNO };
    delete sinClave["PEDERNAL_CLAVE_CONTEXTO"];
    const r = correr(b, "aplicar", AHORA, { entorno: sinClave });
    expect(await r.codigo).toBe(2);
    expect(r.salida.join("\n")).toContain("PEDERNAL_CLAVE_CONTEXTO");
  });

  it("ninguna línea imprime la cadena, la clave de contexto ni el email del administrador", async () => {
    const b = baseFalsa();
    const r = correr(b, "aplicar");
    await r.codigo;
    const todo = r.salida.join("\n");
    for (const secreto of [
      "clave-dueno-centinela",
      "secreto-de-contexto-centinela",
      "clave-plataforma-centinela",
      ADMIN,
    ]) {
      expect(todo).not.toContain(secreto);
    }
  });

  it("una falla al leer la base no vuelca la cadena", async () => {
    const b = baseFalsa();
    const r = correr(b, "aplicar", AHORA, {
      leerEstado: () => Promise.reject(new Error(`no conecta a ${CADENA}`)),
    });
    expect(await r.codigo).toBe(1);
    expect(r.salida.join("\n")).not.toContain("clave-dueno-centinela");
  });
});

describe("todo: módulos y perillas, siempre completando lo que falta", () => {
  const INTERRUPTORES = Object.entries(CATALOGO_DE_PERILLAS)
    .filter(([, d]) => d.tipo === "INTERRUPTOR")
    .map(([k]) => k);
  const perillasAjustadas = (b: ReturnType<typeof baseFalsa>) =>
    b.llamadas.filter((l) => l.caso === "ajustarPerilla").map((l) => l.json["perilla"]);

  it("la lista de excepciones está vacía (decisión del dueño) y facturar_antes_de_cobrar es un interruptor que entra", () => {
    expect(Object.keys(PERILLAS_QUE_TODO_NO_ENCIENDE)).toEqual([]);
    expect(
      (CATALOGO_DE_PERILLAS as Record<string, { tipo: string }>)["facturar_antes_de_cobrar"]?.tipo,
    ).toBe("INTERRUPTOR");
  });

  it("perillasParaTodo: enciende los interruptores menos las excepciones y lo que el plan ya trae; nunca los límites", () => {
    const r = perillasParaTodo({
      vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true },
      salon: { tipo: "INTERRUPTOR", encendida: false },
      facturar_antes_de_cobrar: { tipo: "INTERRUPTOR", encendida: true },
    });
    expect(r.yaEnElPlan).toEqual(["vidriera_por_qr", "facturar_antes_de_cobrar"]);
    expect(r.enciende).toContain("salon");
    expect(r.enciende).toContain("vidriera_modelo_libro");
    expect(r.enciende).not.toContain("vidriera_por_qr");
    expect(r.enciende).not.toContain("facturar_antes_de_cobrar");
    expect(perillasParaTodo({}).enciende).toContain("facturar_antes_de_cobrar");
    expect(r.afuera).toEqual([]);
    // Una excepción inyectada sí se respeta.
    expect(perillasParaTodo({}, undefined, { salon: "motivo de prueba" }).enciende).not.toContain(
      "salon",
    );
    expect(r.limites).toEqual([
      "empresas_por_tenant",
      "corte_de_cargo_de_facturas",
      "cajas_por_sucursal",
      "roles_propios_por_empresa",
    ]);
    for (const l of r.limites) expect(r.enciende).not.toContain(l);
    // Ni el prototipo de Object ni un plan sin perillas rompen la cuenta.
    expect(perillasParaTodo({}).enciende.length).toBe(INTERRUPTORES.length);
  });

  it("el primer día publica y asigna el plan, y ya enciende las perillas (requiere primero, sin la excepción ni los límites); el segundo día activa los módulos; repetir no cambia nada", async () => {
    const b = baseFalsa();
    const primera = correr(b, "todo", AHORA, { seleccion: undefined });
    expect(await primera.codigo, primera.salida.join("\n")).toBe(0);
    expect(casos(b).slice(0, 3)).toEqual([
      "guardarBorradorDePlan",
      "publicarVersionDePlan",
      "asignarPlan",
    ]);
    // El plan nuevo trae TODOS los módulos de la lista cerrada.
    const modulosDelPlan = b.llamadas[0]?.json["modulos"] as string[];
    for (const m of listaCerradaDeModulos()) expect(modulosDelPlan).toContain(m);
    const perillas = perillasAjustadas(b);
    expect([...perillas].sort()).toEqual(
      INTERRUPTORES.filter((p) => p !== "vidriera_por_qr").sort(),
    );
    expect(perillas.indexOf("vidriera_por_qr")).toBe(-1);
    expect(perillas.indexOf("recepcion_separada")).toBeLessThan(
      perillas.indexOf("conciliacion_de_tres_vias"),
    );
    expect(perillas).toContain("facturar_antes_de_cobrar");
    expect(perillas).not.toContain("cajas_por_sucursal");
    expect(b.estado.modulos).toEqual([]);

    // Mismo día: no cambia nada.
    const antes = b.llamadas.length;
    expect(
      await correr(b, "todo", new Date("2026-12-10T18:00:00Z"), { seleccion: undefined }).codigo,
    ).toBe(0);
    expect(b.llamadas.length).toBe(antes);

    // Al día siguiente: activa los módulos (en el orden de `requiere`) y no vuelve a ajustar ninguna perilla.
    const dia2 = correr(b, "todo", new Date("2026-12-11T12:00:00Z"), { seleccion: undefined });
    expect(await dia2.codigo, dia2.salida.join("\n")).toBe(0);
    const activadas = b.llamadas
      .filter((l) => l.caso === "activarModuloDeEmpresa")
      .map((l) => l.json["modulo"] as string);
    expect([...activadas].sort()).toEqual([...listaCerradaDeModulos()].sort());
    for (const m of activadas)
      for (const requerido of (
        CATALOGO_DE_MODULOS as unknown as Record<string, { requiere: string[] }>
      )[m]?.requiere ?? [])
        if (activadas.includes(requerido))
          expect(activadas.indexOf(requerido)).toBeLessThan(activadas.indexOf(m));
    expect(perillasAjustadas(b)).toEqual(perillas);
    const total = b.llamadas.length;
    expect(
      await correr(b, "todo", new Date("2026-12-11T13:00:00Z"), { seleccion: undefined }).codigo,
    ).toBe(0);
    expect(b.llamadas.length).toBe(total);
  });

  it("concurrencia: dos corridas de todo a la vez no duplican ajustes ni versiones", async () => {
    const b = baseFalsa();
    const [uno, otro] = await Promise.all([
      correr(b, "todo", AHORA, { seleccion: undefined }).codigo,
      correr(b, "todo", AHORA, { seleccion: undefined }).codigo,
    ]);
    expect([uno, otro]).toEqual([0, 0]);
    expect(b.estado.versiones.filter((v) => v.numero === 2)).toHaveLength(1);
    expect(b.estado.asignaciones).toHaveLength(2);
    const porPerilla = new Map<string, number>();
    for (const a of b.ajustes) porPerilla.set(a.perilla, (porPerilla.get(a.perilla) ?? 0) + 1);
    for (const n of porPerilla.values()) expect(n).toBe(1);
  });

  it("si los módulos fallan no toca las perillas", async () => {
    const b = baseFalsa();
    const original = b.ejecutarCaso;
    b.ejecutarCaso = (caso, json, email, s) =>
      caso === "guardarBorradorDePlan"
        ? Promise.resolve({ codigo: 1, datos: new Map() })
        : original(caso, json, email, s);
    expect(await correr(b, "todo", AHORA, { seleccion: undefined }).codigo).toBe(1);
    expect(perillasAjustadas(b)).toEqual([]);
  });

  it("no recibe selección: una selección en todo se rechaza sin hacer nada", async () => {
    const b = baseFalsa();
    expect(await correr(b, "todo", AHORA, { seleccion: MODULO }).codigo).toBe(2);
    expect(b.llamadas).toEqual([]);
  });

  it("ver lista EXACTAMENTE lo que encendería todo y lo que deja afuera, sin datos personales ni escribir", async () => {
    const b = baseFalsa();
    const r = correr(b, "ver", AHORA, { seleccion: undefined });
    expect(await r.codigo).toBe(0);
    const texto = r.salida.join("\n");
    expect(texto).toContain("TODO encendería:");
    for (const m of listaCerradaDeModulos()) expect(texto).toContain(m);
    expect(texto).toContain("Módulos que deja afuera: administracion (obligatorio: está siempre)");
    expect(texto).toContain("facturar_antes_de_cobrar [CAMBIA EL FLUJO DE COBRO]");
    expect(texto).toContain(
      "Perillas de tipo límite (no se tocan): empresas_por_tenant, corte_de_cargo_de_facturas, cajas_por_sucursal, roles_propios_por_empresa",
    );
    expect(texto).toContain("salon: falta ajustar");
    expect(texto).not.toContain(ADMIN);
    expect(b.llamadas).toEqual([]);
  });
});
