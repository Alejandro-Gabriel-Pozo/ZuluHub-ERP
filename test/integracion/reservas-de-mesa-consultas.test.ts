import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";

/** Lo que leen las pantallas de reserva de mesa, con la base real: la agenda por jornada, las mesas libres, la próxima reserva y lo que no puede ver quien no corresponde. */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("reservas de mesa: consultas", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let numero = 0;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const plan = { plan: ["ventas", "comandas", "salon", "reservas"] as const };
    m = await crearMundoDeReservas(entornoBase, dueno, plan);
    otra = await crearMundoDeReservas(entornoBase, dueno, plan);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const mesa = async (): Promise<string> => {
    const id = randomUUID();
    numero += 1;
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into mesa (id, empresa_id, sucursal_id, numero, forma, tamano, columna, fila, activa, creada_por, creada_en, sillas)
       values ($1,$2,$3,$4,'REDONDA','CHICA',1,1,true,$5,now(),4)`,
      [id, m.empresa, m.sucursal, numero, m.persona],
    );
    await dueno.query("reset session_replication_role");
    return id;
  };
  const reservar = async (mesaId: string, fecha: string, hora: string, cambios: object = {}) => {
    const r = await casos.crearReservaDeMesa(m.ctx(), {
      id: randomUUID(),
      mesaId,
      fecha,
      hora,
      comensales: 3,
      titular: "Ana Pérez",
      telefono: "11 5555-0000",
      ...cambios,
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.reserva;
  };
  const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor;
  };

  it("la agenda ordena por hora, suma los comensales cargados y deja en su día lo que pasa la medianoche según el corte", async () => {
    const [a, b] = [await mesa(), await mesa()];
    await reservar(a, dia(4), "23:30");
    await reservar(b, dia(4), "13:00", { comensales: null });
    const agenda = valor(
      await consultas.agendaDeMesas(m.ctx(), { sucursalId: m.sucursal, fecha: dia(4) }),
    );
    expect(agenda.reservas.map((r) => [r.mesaId, r.terminaAlDiaSiguiente])).toEqual([
      [b, false],
      [a, true],
    ]);
    expect([agenda.comensales, agenda.sinCargar]).toEqual([3, 1]);
    expect(agenda.reservas[0]?.telefono).toBe("11 5555-0000");
    const otroDia = valor(
      await consultas.agendaDeMesas(m.ctx(), { sucursalId: m.sucursal, fecha: dia(5) }),
    );
    expect(otroDia.reservas).toEqual([]);
  });

  it("quien solo ve las mesas mira la agenda sin teléfono y no puede cargar; otra empresa no ve nada", async () => {
    const id = await mesa();
    await reservar(id, dia(6), "21:00");
    const mozo = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones: ["mesas.ver"],
      ahora: m.ctx().ahora,
    });
    const agenda = valor(
      await consultas.agendaDeMesas(mozo, { sucursalId: m.sucursal, fecha: dia(6) }),
    );
    expect(agenda.reservas.map((r) => r.telefono)).toEqual([null]);
    const libres = await consultas.mesasDeUnHorario(mozo, {
      sucursalId: m.sucursal,
      fecha: dia(6),
      hora: "21:00",
    });
    expect(libres.ok ? null : libres.error).toBe("SIN_PERMISO");
    // Con la sucursal de otra empresa no se ve ni una fila: todo filtra por la empresa de quien mira.
    const ajena = valor(
      await consultas.agendaDeMesas(otra.ctx(), { sucursalId: m.sucursal, fecha: dia(6) }),
    );
    expect(ajena.reservas).toEqual([]);
    const proxima = await consultas.reservaProximaDeLaMesa(otra.ctx(), { mesaId: id });
    expect(proxima.ok ? null : proxima.error).toBe("MESA_NO_ENCONTRADA");
  });

  it("las mesas de un horario marcan las ocupadas; la que se edita no se cuenta a sí misma", async () => {
    const [a, b] = [await mesa(), await mesa()];
    const r = await reservar(a, dia(7), "21:00");
    const pedido = { sucursalId: m.sucursal, fecha: dia(7), hora: "22:00" };
    const vistas = valor(await consultas.mesasDeUnHorario(m.ctx(), pedido));
    const ocupada = (mesaId: string, v = vistas) =>
      v.mesas.find((x) => x.mesaId === mesaId)?.ocupada;
    expect([ocupada(a), ocupada(b)]).toEqual([true, false]);
    expect((vistas.fin.getTime() - vistas.inicio.getTime()) / 60_000).toBe(90);
    const editando = valor(
      await consultas.mesasDeUnHorario(m.ctx(), { ...pedido, exceptoReservaId: r.id }),
    );
    expect(ocupada(a, editando)).toBe(false);
  });

  it("la próxima reserva de una mesa aparece desde una duración antes y desaparece al cancelarla", async () => {
    const id = await mesa();
    const r = await reservar(id, dia(8), "21:00");
    const a = (minutosAntes: number) => m.ctx(new Date(r.inicio.getTime() - minutosAntes * 60_000));
    const pedir = async (ctx: ReturnType<typeof a>) =>
      valor(await consultas.reservaProximaDeLaMesa(ctx, { mesaId: id }));
    expect(await pedir(a(91))).toBeNull();
    expect((await pedir(a(90)))?.reservaId).toBe(r.id);
    expect((await pedir(a(-30)))?.titular).toBe("Ana Pérez");
    expect(await pedir(a(-90))).toBeNull();
    valor(await casos.cancelarReservaDeMesa(m.ctx(), { reservaId: r.id, version: r.version }));
    expect(await pedir(a(30))).toBeNull();
  });

  it("la madrugada es de la noche que se mira: con corte a las 6, «00:30» del día D es la madrugada de D+1 y sale en la agenda de D", async () => {
    await dueno.query("update sucursal set hora_de_corte = '06:00' where id = $1", [m.sucursal]);
    try {
      const r = await reservar(await mesa(), dia(12), "00:30");
      const medianoche = new Date(`${dia(13)}T00:30:00-03:00`);
      expect(r.inicio.getTime()).toBe(medianoche.getTime());
      const agenda = valor(
        await consultas.agendaDeMesas(m.ctx(), { sucursalId: m.sucursal, fecha: dia(12) }),
      );
      expect(agenda.reservas.map((x) => x.id)).toEqual([r.id]);
    } finally {
      await dueno.query("update sucursal set hora_de_corte = '00:00' where id = $1", [m.sucursal]);
    }
  });

  it("con dos reservas cerca se muestra la primera y dice que hay otra", async () => {
    const id = await mesa();
    const primera = await reservar(id, dia(13), "20:00", {});
    await reservar(id, dia(13), "21:30");
    const r = valor(
      await consultas.reservaProximaDeLaMesa(m.ctx(new Date(primera.inicio.getTime() + 60_000)), {
        mesaId: id,
      }),
    );
    expect([r?.reservaId, r?.hayOtra]).toEqual([primera.id, true]);
  });

  it("la configuración sin guardar dice 90 minutos y sin tope", async () => {
    expect(
      valor(await consultas.configuracionDeReservasDeMesa(m.ctx(), { sucursalId: m.sucursal })),
    ).toEqual({ duracionMinutos: 90, topeDeComensales: null, version: null });
  });
});
