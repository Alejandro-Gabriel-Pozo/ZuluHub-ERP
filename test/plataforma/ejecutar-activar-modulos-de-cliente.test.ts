import { describe, expect, it } from "vitest";
import {
  MODULOS_DE_ESTE_FLUJO,
  activarModulosDeCliente,
  primerInstanteDeVigencia,
  revisarLaListaDeModulos,
  type EntradaDeActivarModulos,
  type ModoDeModulos,
} from "../../scripts/ejecutar-activar-modulos-de-cliente";
import type {
  EstadoDeModulos,
  VersionDePlanLeida,
} from "../../src/adaptadores/postgres/estado-de-modulos";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";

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
  return { estado, llamadas, ejecutarCaso };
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
      entorno: ENTORNO,
      leerEstado: () => Promise.resolve(structuredClone(base.estado)),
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

describe("la lista cerrada de módulos se revisa contra el catálogo real", () => {
  it("la lista del flujo es exactamente venta_sin_emision y pasa la revisión", () => {
    expect(MODULOS_DE_ESTE_FLUJO).toEqual(["venta_sin_emision"]);
    expect(revisarLaListaDeModulos(MODULOS_DE_ESTE_FLUJO)).toEqual([]);
    expect(CATALOGO_DE_MODULOS.venta_sin_emision.estado).toBe("disponible");
  });

  it.each([
    ["uno desconocido", ["no_existe"], "no existe en el catálogo"],
    ["uno heredado del prototipo de Object", ["constructor"], "no existe en el catálogo"],
    ["uno obligatorio", ["administracion"], "es obligatorio"],
    ["la lista vacía", [], "vacía"],
    ["uno repetido", [MODULO, MODULO], "repetido"],
  ])("rechaza %s", (_nombre, lista, texto) => {
    expect(revisarLaListaDeModulos(lista).join("\n")).toContain(texto);
  });

  it("rechaza uno que no está disponible (todo nace cerrado)", () => {
    const catalogo = {
      cerrado: { estado: "en_desarrollo", obligatorio: false, requiere: [] },
    };
    expect(revisarLaListaDeModulos(["cerrado"], catalogo).join("\n")).toContain(
      "no está disponible",
    );
  });

  it("un módulo de una lista inyectada que no sirve corta antes de leer la base", async () => {
    const b = baseFalsa();
    const r = correr(b, "aplicar", AHORA, { modulos: ["no_existe"] });
    expect(await r.codigo).toBe(2);
    expect(b.llamadas).toEqual([]);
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
    const { PEDERNAL_CLAVE_CONTEXTO: _quitada, ...sinClave } = ENTORNO;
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
