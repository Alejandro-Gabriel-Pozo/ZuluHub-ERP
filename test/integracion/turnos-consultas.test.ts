import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { quitarVerTodasAlOperador } from "./turnos-apoyo";

/**
 * Lo que leen las pantallas de Turnos, con una base real y los roles reales: cada uno ve lo suyo, nada cruza de empresa y no salen datos de más.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const REGLAS = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    turnos: { ...CATALOGO_DE_MODULOS.turnos, estado: "disponible" as const },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("lecturas de turnos", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let operador: Awaited<ReturnType<typeof sumarPersonaDeReservas>>;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    casos = armarCasosDeReservas(entorno, REGLAS);
    consultas = armarConsultasDeReservas(entorno, REGLAS);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const plan = { plan: ["reservas", "turnos"] as const };
    m = await crearMundoDeReservas(entornoBase, dueno, plan);
    otra = await crearMundoDeReservas(entornoBase, dueno, plan);
    operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor;
  };
  const codigo = (r: { ok: true } | { ok: false; error: unknown }) => (r.ok ? null : r.error);

  const profesional = async (personaId: string | null = null) => {
    const id = randomUUID();
    valor(
      await casos.crearProfesional(m.ctx(), {
        id,
        sucursalId: m.sucursal,
        nombre: `Pro ${id.slice(0, 8)}`,
        personaId,
      }),
    );
    return id;
  };
  const servicio = async (profesionales: readonly string[]) => {
    const id = randomUUID();
    valor(
      await casos.crearServicioDeTurno(m.ctx(), {
        id,
        sucursalId: m.sucursal,
        nombre: `Corte ${id.slice(0, 8)}`,
        duracionMinutos: 30,
      }),
    );
    for (const [i, recursoId] of profesionales.entries()) {
      valor(
        await casos.asignarProfesionalAlServicio(m.ctx(), {
          servicioId: id,
          recursoId,
          orden: i + 1,
          activo: true,
        }),
      );
    }
    return id;
  };
  const turno = async (servicioId: string, recursoId: string, fecha: string, horaDesde: string) => {
    const id = randomUUID();
    valor(
      await casos.crearTurno(m.ctx(), {
        id,
        servicioId,
        recursoId,
        fecha,
        horaDesde,
        cliente: "Ana Pérez",
      }),
    );
    return id;
  };

  it("la agenda del día trae los turnos en orden; sin ver todas las agendas, solo la propia; sin ser profesional lo dice", async () => {
    await quitarVerTodasAlOperador(dueno);
    const mio = await profesional(operador().personaId);
    const ajeno = await profesional();
    const s = await servicio([mio, ajeno]);
    const tarde = await turno(s, ajeno, dia(5), "18:00");
    const temprano = await turno(s, mio, dia(5), "09:00");
    await turno(s, mio, dia(6), "09:00");
    const pedir = (ctx = m.ctx) =>
      consultas.agendaDelDia(ctx(), { sucursalId: m.sucursal, fecha: dia(5) });
    const todas = valor(await pedir());
    expect(todas.turnos.map((t) => t.id)).toEqual([temprano, tarde]);
    expect([todas.veTodas, todas.esProfesional]).toEqual([true, false]);
    const propia_ = valor(await pedir(operador));
    expect(propia_.turnos.map((t) => t.id)).toEqual([temprano]);
    expect([propia_.veTodas, propia_.esProfesional]).toEqual([false, true]);
    // Otra empresa pidiendo esta sucursal no ve nada: todo se filtra por la empresa del contexto.
    expect(valor(await pedir(otra.ctx)).turnos).toEqual([]);
  });

  it("servicios, profesionales con sus bajas y los turnos que quedan desde la fecha de baja", async () => {
    const pro = await profesional();
    const s = await servicio([pro]);
    const antes = await turno(s, pro, dia(7), "09:00");
    const despues = await turno(s, pro, dia(9), "09:00");
    const pendientes = async (extra: Record<string, string>) =>
      valor(await consultas.turnosPendientes(m.ctx(), extra)).map((t) => t.id);
    expect(await pendientes({ recursoId: pro })).toEqual([antes, despues]);
    expect(await pendientes({ recursoId: pro, bajaDesde: dia(8) })).toEqual([despues]);
    expect(await pendientes({ servicioId: s })).toEqual([antes, despues]);
    const baja = valor(
      await casos.cambiarProfesional(m.ctx(), {
        recursoId: pro,
        versionEsperada: 1,
        nombre: "De baja",
        bajaDesde: dia(8),
        personaId: null,
      }),
    );
    expect(baja.turnosPendientes).toBe(1);
    const lista = valor(
      await consultas.profesionalesDeLaSucursal(m.ctx(), { sucursalId: m.sucursal }),
    );
    expect(lista.find((p) => p.id === pro)?.bajaDesde).toBe(dia(8));
    const servicios = valor(
      await consultas.serviciosDeLaSucursal(m.ctx(), { sucursalId: m.sucursal }),
    );
    expect(servicios.find((x) => x.id === s)?.quienes).toEqual([
      { recursoId: pro, orden: 1, activo: true },
    ]);
    expect(
      codigo(await consultas.profesionalesDeLaSucursal(operador(), { sucursalId: m.sucursal })),
    ).toBe("SIN_PERMISO");
    expect(codigo(await consultas.turnosPendientes(operador(), { recursoId: pro }))).toBe(
      "SIN_PERMISO",
    );
    expect(valor(await consultas.turnosPendientes(otra.ctx(), { recursoId: pro }))).toEqual([]);
  });

  it("la próxima hora libre es el final del turno que la ocupa", async () => {
    const pro = await profesional();
    const s = await servicio([pro]);
    await turno(s, pro, dia(10), "09:00");
    await turno(s, pro, dia(10), "09:30");
    const pedir = (horaDesde: string) =>
      consultas.proximaHoraLibre(m.ctx(), { servicioId: s, fecha: dia(10), horaDesde });
    expect(valor(await pedir("09:00"))).toBe("10:00");
    expect(valor(await pedir("11:15"))).toBe("11:15");
  });

  it("los usuarios para vincular son los vigentes de la empresa, solo con id y nombre, y piden configurar turnos", async () => {
    const baja = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    await dueno.query("update membresia set activo = false where persona_id = $1", [
      baja().personaId,
    ]);
    const lista = valor(await consultas.usuariosParaProfesional(m.ctx()));
    const ids = lista.map((u) => u.personaId);
    expect(ids).toContain(operador().personaId);
    expect(ids).not.toContain(baja().personaId);
    expect(ids).not.toContain(otra.persona);
    expect(new Set(lista.flatMap((u) => Object.keys(u)))).toEqual(new Set(["personaId", "nombre"]));
    expect(codigo(await consultas.usuariosParaProfesional(operador()))).toBe("SIN_PERMISO");
  });
});
