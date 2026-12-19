import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { DependenciasDeReservas } from "../../src/modulos/reservas/casos-de-uso/contrato";
import { crearConsultasDeArmados } from "../../src/modulos/reservas/consultas/armados";
import { crearConsultasDeBloqueos } from "../../src/modulos/reservas/consultas/bloqueos";
import { crearConsultasDeEstadias } from "../../src/modulos/reservas/consultas/estadias";
import { crearConsultasDeReservas } from "../../src/modulos/reservas/consultas/listas";
import { sucursalId } from "../../src/primitivas/identificadores/marca";

/**
 * Contrato del alcance de sucursales en las consultas de Reservas (auditoría de invariantes del 18/12/2026, P9; sin refactor; primer módulo de los filtros de alcance). Cada
 * consulta que lista por sucursal escribió su propia copia de «qué sucursales le paso al repositorio»: `alcance === "TODAS" ? null : alcance.map(String)` y, si pidieron una,
 * `exigirSucursal` y `[sucursal]`. Esta prueba fija que las siete dicen lo mismo: `TODAS` sin filtro → `null` (todas); una lista → esa lista; una lista VACÍA → una lista
 * vacía (NO `null`: un operador sin sucursales no ve nada, jamás todo); una sucursal pedida dentro del alcance → solo esa; fuera del alcance → `SUCURSAL_FUERA_DE_ALCANCE`
 * sin tocar los datos; un id mal formado → `IDENTIFICADOR_INVALIDO` sin abrir la transacción.
 * Previene: que una copia trate la lista vacía como «todas» (el operador sin sucursales vería las de toda la empresa) o deje pasar una sucursal ajena. No unifica nada.
 */
/**
 * Reservas hoy está «en desarrollo» y el guard real no deja pasar a nadie (nace cerrado). Para probar la regla de alcance que va a regir cuando se abra, esta prueba
 * usa las MISMAS reglas con el módulo marcado como disponible: no cambia nada del código real.
 */
const REGLAS_CON_RESERVAS_ABIERTO = {
  ...REGLAS_DE_EMPRESA,
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" },
  },
} as unknown as typeof REGLAS_DE_EMPRESA;

const A = sucursalId("00000000-0000-4000-8000-0000000000a1");
const B = sucursalId("00000000-0000-4000-8000-0000000000a2");
const C = sucursalId("00000000-0000-4000-8000-0000000000a3");
const CONTEXTO = {
  empresaId: "00000000-0000-4000-8000-0000000000e1",
  personaId: "00000000-0000-4000-8000-0000000000b1",
  ahora: new Date("2026-12-18T15:00:00Z"),
} as unknown as ContextoOperativo;

type Llamada = { repo: string; metodo: string; args: readonly unknown[] };

/** Un repositorio que anota cada llamada y devuelve una lista vacía. */
function repositorio(nombre: string, llamadas: Llamada[]) {
  return new Proxy(
    {},
    {
      get:
        (_: object, metodo: string) =>
        (...args: unknown[]) => {
          llamadas.push({ repo: nombre, metodo, args });
          return Promise.resolve([]);
        },
    },
  );
}

function armar(alcance: AlcanceDeSucursales) {
  const llamadas: Llamada[] = [];
  let transacciones = 0;
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: ["reservas"],
          modulosHabilitados: ["reservas"],
        }),
      sucursalesDelActor: () => Promise.resolve(alcance),
    },
    empresas: { obtener: () => Promise.resolve({ tenantId: "t1", estado: "ACTIVE" }) },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    estadias: repositorio("estadias", llamadas),
    bloqueos: repositorio("bloqueos", llamadas),
    armados: repositorio("armados", llamadas),
    tiposDeHabitacion: repositorio("tiposDeHabitacion", llamadas),
    habitaciones: repositorio("habitaciones", llamadas),
  };
  const dependencias = {
    reglas: REGLAS_CON_RESERVAS_ABIERTO,
    transacciones: {
      ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => {
        transacciones += 1;
        return trabajo(tx);
      },
    },
  } as unknown as DependenciasDeReservas;
  return { dependencias, llamadas, abiertas: () => transacciones };
}

type Consulta = Readonly<{
  nombre: string;
  /** El repositorio y el método que reciben las sucursales (en la posición 1). */
  repo: string;
  metodo: string;
  correr: (d: DependenciasDeReservas, sucursalId?: string) => Promise<unknown>;
}>;

const CONSULTAS: readonly Consulta[] = [
  {
    nombre: "listarEstadias",
    repo: "estadias",
    metodo: "listar",
    correr: (d, s) => crearConsultasDeEstadias(d).listarEstadias(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "listarBloqueos",
    repo: "bloqueos",
    metodo: "listar",
    correr: (d, s) => crearConsultasDeBloqueos(d).listarBloqueos(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "armadosDeLasHabitaciones",
    repo: "armados",
    metodo: "armadosDeLasHabitaciones",
    correr: (d, s) =>
      crearConsultasDeArmados(d).armadosDeLasHabitaciones(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "listarTiposDeHabitacion",
    repo: "tiposDeHabitacion",
    metodo: "listar",
    correr: (d, s) =>
      crearConsultasDeReservas(d).listarTiposDeHabitacion(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "listarHabitaciones",
    repo: "habitaciones",
    metodo: "listar",
    correr: (d, s) => crearConsultasDeReservas(d).listarHabitaciones(CONTEXTO, { sucursalId: s }),
  },
];

const sucursalesPasadas = (llamadas: readonly Llamada[], c: Consulta) =>
  llamadas.filter((l) => l.repo === c.repo && l.metodo === c.metodo).map((l) => l.args[1]);

describe.each(CONSULTAS)("$nombre: las sucursales que se le pasan al repositorio", (c) => {
  it("alcance TODAS y sin filtro → null (todas)", async () => {
    const { dependencias, llamadas } = armar("TODAS");
    await c.correr(dependencias);
    expect(sucursalesPasadas(llamadas, c)).toEqual([null]);
  });

  it("alcance con dos sucursales y sin filtro → exactamente esas dos", async () => {
    const { dependencias, llamadas } = armar([A, B]);
    await c.correr(dependencias);
    expect(sucursalesPasadas(llamadas, c)).toEqual([[A, B]]);
  });

  it("alcance VACÍO y sin filtro → lista vacía, nunca null (no ve nada, jamás todo)", async () => {
    const { dependencias, llamadas } = armar([]);
    await c.correr(dependencias);
    const pasadas = sucursalesPasadas(llamadas, c);
    expect(pasadas).toEqual([[]]);
    expect(pasadas[0]).not.toBeNull();
  });

  it("una sucursal pedida y dentro del alcance → solo esa", async () => {
    const { dependencias, llamadas } = armar([A, B]);
    await c.correr(dependencias, B);
    expect(sucursalesPasadas(llamadas, c)).toEqual([[B]]);
  });

  it("alcance TODAS y una sucursal pedida → solo esa", async () => {
    const { dependencias, llamadas } = armar("TODAS");
    await c.correr(dependencias, C);
    expect(sucursalesPasadas(llamadas, c)).toEqual([[C]]);
  });

  it("una sucursal pedida fuera del alcance → SUCURSAL_FUERA_DE_ALCANCE y no se lee ningún dato", async () => {
    const { dependencias, llamadas } = armar([A]);
    expect(await c.correr(dependencias, B)).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect(llamadas).toEqual([]);
  });

  it("alcance vacío y una sucursal pedida → SUCURSAL_FUERA_DE_ALCANCE y no se lee ningún dato", async () => {
    const { dependencias, llamadas } = armar([]);
    expect(await c.correr(dependencias, A)).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect(llamadas).toEqual([]);
  });

  it("un id que no es un uuid → IDENTIFICADOR_INVALIDO sin abrir la transacción", async () => {
    const { dependencias, abiertas } = armar("TODAS");
    expect(await c.correr(dependencias, "no-es-un-uuid")).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(abiertas()).toBe(0);
  });
});

describe("verEstadia: una estadía de otra sucursal no se ve", () => {
  const ESTADIA = "00000000-0000-4000-8000-0000000000d1";
  function conEstadiaEn(alcance: AlcanceDeSucursales, sucursalDeLaEstadia: string) {
    const { dependencias, llamadas } = armar(alcance);
    const original = dependencias.transacciones.ejecutar.bind(dependencias.transacciones) as (
      o: unknown,
      t: (x: unknown) => unknown,
    ) => unknown;
    (dependencias.transacciones as unknown as { ejecutar: unknown }).ejecutar = (
      o: unknown,
      trabajo: (x: unknown) => unknown,
    ) =>
      original(o, (tx: unknown) => {
        (tx as { estadias: unknown }).estadias = {
          deLaListaPorId: () => {
            llamadas.push({ repo: "estadias", metodo: "deLaListaPorId", args: [] });
            return Promise.resolve({ id: ESTADIA, sucursalId: sucursalDeLaEstadia });
          },
          ocupacionesVigentes: () => {
            llamadas.push({ repo: "estadias", metodo: "ocupacionesVigentes", args: [] });
            return Promise.resolve([]);
          },
        };
        return trabajo(tx);
      });
    return { dependencias, llamadas };
  }

  it("fuera del alcance → SUCURSAL_FUERA_DE_ALCANCE y no se leen los tramos", async () => {
    const { dependencias, llamadas } = conEstadiaEn([A], B);
    expect(
      await crearConsultasDeEstadias(dependencias).verEstadia(CONTEXTO, { estadiaId: ESTADIA }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(llamadas.map((l) => l.metodo)).toEqual(["deLaListaPorId"]);
  });

  it("alcance vacío → SUCURSAL_FUERA_DE_ALCANCE", async () => {
    const { dependencias } = conEstadiaEn([], A);
    expect(
      await crearConsultasDeEstadias(dependencias).verEstadia(CONTEXTO, { estadiaId: ESTADIA }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
  });

  it("dentro del alcance, y con TODAS, se ve con sus tramos", async () => {
    for (const alcance of [[B], "TODAS"] as const) {
      const { dependencias, llamadas } = conEstadiaEn(alcance, B);
      const r = await crearConsultasDeEstadias(dependencias).verEstadia(CONTEXTO, {
        estadiaId: ESTADIA,
      });
      expect(r).toMatchObject({ ok: true });
      expect(llamadas.map((l) => l.metodo)).toEqual(["deLaListaPorId", "ocupacionesVigentes"]);
    }
  });
});
