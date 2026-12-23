import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Reservas from "../../apps/web/servidor/reservas";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * `apps/web/servidor/reservas.ts`: la sucursal la fija el SERVIDOR (la efectiva del dispositivo) y del formulario del navegador solo se toman los campos de cada acción. Sin sucursal (`efectiva`
 * vacía) no se asume «todas»: cierra con el genérico y no llama al caso de uso. Con éxito vuelve a pedir las dos pantallas y deja el formulario sin error (no redirige). La composición es la real
 * (`src/composicion/reservas-web.ts`); las consultas y los casos de uso son falsos (con la base real se prueban en `test/integracion/reservas-web.test.ts`).
 * Previene: crear o tocar un tipo o una habitación en una sucursal que la persona no eligió, o en «todas», porque lo dijo el navegador o porque no había ninguna elegida.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted(
  (): {
    efectiva: string;
    llamadas: Record<string, unknown>[];
    listas: Record<string, unknown>[];
    revalidadas: string[];
  } => ({ efectiva: "", llamadas: [], listas: [], revalidadas: [] }),
);
vi.mock("next/cache", () => ({
  revalidatePath: (ruta: string) => {
    mundo.revalidadas.push(ruta);
  },
}));
const CONTEXTO = { empresaId: "empresa-de-la-sesion", ahora: new Date("2026-12-11T15:00:00Z") };
const SUCURSAL = "33333333-3333-4333-8333-333333333333";
const TIPO = "11111111-1111-4111-8111-111111111111";
const HABITACION = "22222222-2222-4222-8222-222222222222";
const CLAVE = "55555555-5555-4555-8555-555555555555";
const OTRA = "44444444-4444-4444-8444-444444444444";
const tipo = {
  id: TIPO,
  sucursalId: SUCURSAL,
  nombre: "Doble",
  encuadre: "HOSPEDAJE",
  activa: true,
  version: 1,
};
const habitacion = {
  id: HABITACION,
  sucursalId: SUCURSAL,
  nombre: "101",
  horaEntrada: "14:00",
  horaSalida: "10:00",
  activoDesde: "2026-12-01",
  inactivoDesde: null,
  version: 1,
};
const caso =
  (nombre: string, valor: unknown) => (_c: unknown, entrada: Record<string, unknown>) => {
    mundo.llamadas.push({ caso: nombre, ...entrada });
    return Promise.resolve({ ok: true, valor });
  };
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    casosDeUsoDeReservas: () => ({
      crearTipoDeHabitacion: caso("crearTipo", { tipo, capacidad: {}, yaExistia: false }),
      editarTipoDeHabitacion: caso("editarTipo", { tipo, yaEstaba: false }),
      cambiarCapacidadDelTipo: caso("cambiarCapacidad", {
        capacidad: { tipoId: TIPO },
        yaExistia: false,
      }),
      desactivarTipoDeHabitacion: caso("desactivarTipo", { tipo, yaEstaba: false }),
      reactivarTipoDeHabitacion: caso("reactivarTipo", { tipo, yaEstaba: false }),
      crearHabitacion: caso("crearHabitacion", { habitacion, tipo: {}, yaExistia: false }),
      editarHabitacion: caso("editarHabitacion", { habitacion, yaEstaba: false }),
      moverHabitacionDeTipo: caso("moverHabitacion", {
        tipo: { habitacionId: HABITACION },
        yaExistia: false,
      }),
      darDeBajaHabitacion: caso("darDeBaja", { habitacion, yaEstaba: false }),
      reactivarHabitacion: caso("reactivarHabitacion", { habitacion, yaEstaba: false }),
    }),
    consultasDeReservas: () => ({
      listarTiposDeEmpresa: () => Promise.resolve({ ok: true, valor: [] }),
      listarTiposDeHabitacion: (_c: unknown, entrada: Record<string, unknown>) => {
        mundo.listas.push({ lista: "tipos", ...entrada });
        return Promise.resolve({
          ok: true,
          valor: [{ tipo, capacidad: null, proximaCapacidad: null, habitaciones: 0 }],
        });
      },
      listarHabitaciones: (_c: unknown, entrada: Record<string, unknown>) => {
        mundo.listas.push({ lista: "habitaciones", ...entrada });
        return Promise.resolve({
          ok: true,
          valor: [{ habitacion, tipo: null, proximoTipo: null }],
        });
      },
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {
    respuesta: { registrar: () => undefined, azar: () => new Uint8Array(4) },
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer(CONTEXTO),
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegida: null, efectiva: mundo.efectiva } }),
}));

const RUTA = "../../apps/web/servidor/reservas";
const cargar = () => import(/* @vite-ignore */ RUTA) as Promise<typeof Reservas>;
const formulario = (campos: Record<string, string>) => {
  const datos = new FormData();
  for (const [k, v] of Object.entries({
    ...campos,
    sucursalId: OTRA,
    empresaId: OTRA,
    versionEsperada: "99",
  }))
    datos.set(k, v);
  return datos;
};
const CAPACIDAD = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "0",
  maximoCunas: "1",
};
const CAPACIDAD_LEIDA = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 0,
  maximoCunas: 1,
};
const GENERICO = { error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };
const RUTAS = ["/reservas/tipos-de-habitacion", "/reservas/habitaciones"];

beforeEach(() => {
  mundo.efectiva = SUCURSAL;
  mundo.llamadas = [];
  mundo.listas = [];
  mundo.revalidadas = [];
});

describe("servidor de reservas: listas", () => {
  it("las listas piden la sucursal del servidor, con los desactivados y las dadas de baja", async () => {
    const { cargarLosTiposDeHabitacion, cargarLasHabitaciones } = await cargar();
    expect(await cargarLosTiposDeHabitacion(CONTEXTO as never)).toMatchObject({
      ok: true,
      dato: { hoy: "2026-12-11" },
    });
    expect(await cargarLasHabitaciones(CONTEXTO as never)).toMatchObject({ ok: true });
    expect(mundo.listas).toEqual([
      { lista: "tipos", sucursalId: SUCURSAL, incluirInactivos: true },
      { lista: "habitaciones", sucursalId: SUCURSAL, incluirDadasDeBaja: true },
      { lista: "tipos", sucursalId: SUCURSAL, incluirInactivos: true },
    ]);
  });

  it("la clave de creación es nueva en cada apertura de la página", async () => {
    const { nuevaClaveDeReservas } = await cargar();
    expect(nuevaClaveDeReservas()).not.toBe(nuevaClaveDeReservas());
  });
});

describe("servidor de reservas: acciones", () => {
  it("dar de alta un tipo: la sucursal del servidor y la clave de la página; la sucursal, la empresa y la versión del formulario se descartan; no redirige", async () => {
    const { darDeAltaElTipo } = await cargar();
    expect(
      await darDeAltaElTipo(
        CLAVE,
        formulario({ nombre: "Doble", encuadre: "HOSPEDAJE", ...CAPACIDAD }),
      ),
    ).toEqual({
      error: null,
    });
    expect(mundo.llamadas).toEqual([
      {
        caso: "crearTipo",
        id: CLAVE,
        sucursalId: SUCURSAL,
        nombre: "Doble",
        encuadre: "HOSPEDAJE",
        capacidad: CAPACIDAD_LEIDA,
      },
    ]);
    expect(mundo.revalidadas).toEqual(RUTAS);
  });

  it("cada acción manda solo sus campos, con lo ligado por la página", async () => {
    const s = await cargar();
    await s.guardarElTipo(TIPO, 4, formulario({ nombre: "Suite", encuadre: "LOCACION" }));
    await s.cambiarLaCapacidadDelTipo(
      CLAVE,
      TIPO,
      formulario({ vigenteDesde: "2026-12-20", ...CAPACIDAD }),
    );
    await s.cambiarElEstadoDelTipo(TIPO, 4, false);
    await s.cambiarElEstadoDelTipo(TIPO, 5, true);
    await s.darDeAltaLaHabitacion(
      CLAVE,
      formulario({ nombre: "101", tipoId: TIPO, horaEntrada: "14:00", horaSalida: "10:00" }),
    );
    await s.guardarLaHabitacion(
      HABITACION,
      2,
      formulario({ nombre: "102", horaEntrada: "13:00", horaSalida: "09:00" }),
    );
    await s.cambiarElTipoDeLaHabitacion(
      CLAVE,
      HABITACION,
      formulario({ tipoId: TIPO, vigenteDesde: "2026-12-20" }),
    );
    await s.darDeBajaLaHabitacionDeReservas(HABITACION, 2, formulario({ desde: "2026-12-31" }));
    await s.reactivarLaHabitacionDeReservas(HABITACION, 3);
    expect(mundo.llamadas).toEqual([
      {
        caso: "editarTipo",
        tipoId: TIPO,
        versionEsperada: 4,
        nombre: "Suite",
        encuadre: "LOCACION",
      },
      {
        caso: "cambiarCapacidad",
        id: CLAVE,
        tipoId: TIPO,
        vigenteDesde: "2026-12-20",
        capacidad: CAPACIDAD_LEIDA,
      },
      { caso: "desactivarTipo", tipoId: TIPO, versionEsperada: 4 },
      { caso: "reactivarTipo", tipoId: TIPO, versionEsperada: 5 },
      {
        caso: "crearHabitacion",
        id: CLAVE,
        sucursalId: SUCURSAL,
        nombre: "101",
        tipoId: TIPO,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      },
      {
        caso: "editarHabitacion",
        habitacionId: HABITACION,
        versionEsperada: 2,
        nombre: "102",
        horaEntrada: "13:00",
        horaSalida: "09:00",
      },
      {
        caso: "moverHabitacion",
        id: CLAVE,
        habitacionId: HABITACION,
        tipoId: TIPO,
        vigenteDesde: "2026-12-20",
      },
      { caso: "darDeBaja", habitacionId: HABITACION, versionEsperada: 2, desde: "2026-12-31" },
      { caso: "reactivarHabitacion", habitacionId: HABITACION, versionEsperada: 3 },
    ]);
  });

  it("sin sucursal efectiva no se asume «todas»: el genérico, ninguna llamada y nada que revalidar", async () => {
    mundo.efectiva = "";
    const s = await cargar();
    expect(await s.cargarLosTiposDeHabitacion(CONTEXTO as never)).toEqual({
      ok: false,
      ...GENERICO,
    });
    expect(await s.cargarLasHabitaciones(CONTEXTO as never)).toEqual({ ok: false, ...GENERICO });
    expect(
      await s.darDeAltaElTipo(
        CLAVE,
        formulario({ nombre: "Doble", encuadre: "HOSPEDAJE", ...CAPACIDAD }),
      ),
    ).toEqual(GENERICO);
    expect(await s.cambiarElEstadoDelTipo(TIPO, 1, false)).toEqual(GENERICO);
    expect(await s.reactivarLaHabitacionDeReservas(HABITACION, 1)).toEqual(GENERICO);
    expect(mundo.llamadas).toEqual([]);
    expect(mundo.listas).toEqual([]);
    expect(mundo.revalidadas).toEqual([]);
  });

  it("un tipo o una habitación que no está en la lista de la sucursal es el genérico y no llama al caso de uso", async () => {
    const s = await cargar();
    expect(
      await s.guardarElTipo(OTRA, 1, formulario({ nombre: "Suite", encuadre: "LOCACION" })),
    ).toEqual(GENERICO);
    expect(await s.reactivarLaHabitacionDeReservas(OTRA, 1)).toEqual(GENERICO);
    expect(
      await s.darDeAltaLaHabitacion(
        CLAVE,
        formulario({ nombre: "101", tipoId: OTRA, horaEntrada: "14:00", horaSalida: "10:00" }),
      ),
    ).toEqual(GENERICO);
    expect(mundo.llamadas).toEqual([]);
    expect(mundo.revalidadas).toEqual([]);
  });

  it("una capacidad sin forma de número sale con su texto propio", async () => {
    const { darDeAltaElTipo } = await cargar();
    expect(
      await darDeAltaElTipo(
        CLAVE,
        formulario({ nombre: "Doble", encuadre: "HOSPEDAJE", ...CAPACIDAD, plazas: "" }),
      ),
    ).toEqual({ error: errorDeCodigo("RESERVAS_CAPACIDAD_INVALIDA") });
    expect(mundo.llamadas).toEqual([]);
  });
});
