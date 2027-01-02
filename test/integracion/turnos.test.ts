import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";

/**
 * Turnos (0421) con una base real y los roles reales: dos turnos del mismo profesional no se superponen, repetir no duplica, cancelar libera, cada persona toca su agenda y nada cruza de empresa.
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

describe.skipIf(base === null)("turnos", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let operador: Awaited<ReturnType<typeof sumarPersonaDeReservas>>;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno, REGLAS);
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

  /** Un servicio de 30 minutos que atienden esos profesionales (y solo esos). */
  const servicioCon = async (profesionales: readonly string[], minutos = 30, mundo = m) => {
    const id = randomUUID();
    const creado = await casos.crearServicioDeTurno(mundo.ctx(), {
      id,
      sucursalId: mundo.sucursal,
      nombre: `Corte ${id.slice(0, 8)}`,
      duracionMinutos: minutos,
    });
    if (!creado.ok) throw new Error(JSON.stringify(creado.error));
    for (const [i, recursoId] of profesionales.entries()) {
      const r = await casos.asignarProfesionalAlServicio(mundo.ctx(), {
        servicioId: id,
        recursoId,
        orden: i + 1,
        activo: true,
      });
      if (!r.ok) throw new Error(JSON.stringify(r.error));
    }
    return id;
  };
  /** El servicio de cada duración de un profesional se carga una vez. */
  const servicios = new Map<string, Promise<string>>();
  const servicioDe = (recursoId: string, minutos: number, mundo = m) => {
    const clave = `${recursoId}:${minutos}`;
    const ya = servicios.get(clave) ?? servicioCon([recursoId], minutos, mundo);
    servicios.set(clave, ya);
    return ya;
  };
  const minutos = (desde: string, hasta: string) => {
    const m2 = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
    return Math.max(1, m2(hasta) - m2(desde));
  };

  /** Un profesional (todavía no hay caso de uso que lo cargue: se siembra sin disparadores). */
  const profesional = async (mundo = m, persona: string | null = null): Promise<string> => {
    const id = randomUUID();
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into recurso (id, empresa_id, sucursal_id, modelo, nombre, activo_desde, creado_por, dado_de_alta_en)
       values ($1, $2, $3, 'FRANJA', $4, current_date - 1, $5, now())`,
      [id, mundo.empresa, mundo.sucursal, `Pro ${id.slice(0, 8)}`, randomUUID()],
    );
    await dueno.query(
      `insert into recurso_de_agenda (recurso_id, empresa_id, sucursal_id, clase, persona_id, creado_por, dado_de_alta_en)
       values ($1, $2, $3, 'PROFESIONAL', $4, $5, now())`,
      [id, mundo.empresa, mundo.sucursal, persona, randomUUID()],
    );
    await dueno.query("reset session_replication_role");
    return id;
  };
  /** Un turno de ese profesional de `horaDesde` a `horaHasta` (el servicio que dura eso). */
  const turno = async (
    recursoId: string,
    horaDesde: string,
    horaHasta: string,
    extra: Partial<Parameters<typeof casos.crearTurno>[1]> = {},
    ctx: () => ContextoOperativo = m.ctx,
    mundo = m,
  ) =>
    casos.crearTurno(ctx(), {
      id: randomUUID(),
      servicioId: await servicioDe(recursoId, minutos(horaDesde, horaHasta), mundo),
      recursoId,
      fecha: dia(3),
      horaDesde,
      cliente: "Ana Pérez",
      ...extra,
    });
  const codigo = (r: { ok: true } | { ok: false; error: unknown }) => (r.ok ? null : r.error);
  const contar = async (sql: string, p: unknown[]) =>
    Number((await dueno.query<{ n: string }>(sql, p)).rows[0]?.n);
  const ocupaciones = (recurso: string) =>
    contar("select count(*) as n from ocupacion_de_franja where recurso_id = $1 and vigente", [
      recurso,
    ]);
  const auditorias = (accion: string, entidad: string) =>
    contar("select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2", [
      accion,
      entidad,
    ]);

  it("dar un turno dos veces con el mismo id (a la vez o después) deja uno solo, una ocupación y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const pro = await profesional();
    const id = randomUUID();
    const pedir = (hasta = "10:30") => turno(pro, "10:00", hasta, { id });
    const dos = await Promise.all([pedir(), pedir()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaExistia : r.error)).sort()).toEqual([false, true]);
    const otraVez = await pedir();
    expect(otraVez.ok && otraVez.valor.yaExistia).toBe(true);
    expect(codigo(await pedir("11:00"))).toBe("CLAVE_REUTILIZADA");
    expect(await ocupaciones(pro)).toBe(1);
    expect(await auditorias("TURNO_CREADO", id)).toBe(1);
  });

  it("el mismo turno a la vez, 40 veces: siempre uno lo da y el otro lo ve dado", async () => {
    const pro = await profesional();
    for (let i = 0; i < 40; i++) {
      const id = randomUUID();
      const hora = `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 === 0 ? "00" : "30"}`;
      const hasta = `${hora.slice(0, 3)}${String(Number(hora.slice(3)) + 29).padStart(2, "0")}`;
      const pedir = () => turno(pro, hora, hasta, { id, fecha: dia(5) });
      const r = await Promise.all([pedir(), pedir()]);
      expect([i, r.map((x) => (x.ok ? String(x.valor.yaExistia) : x.error)).sort()]).toEqual([
        i,
        ["false", "true"],
      ]);
    }
  });

  it("dos turnos que se pisan a la vez: entra uno; el que empieza cuando termina otro, entra", async () => {
    const pro = await profesional();
    const r = await Promise.all([turno(pro, "10:00", "11:00"), turno(pro, "10:30", "11:30")]);
    expect(r.map(codigo).sort()).toEqual(["RECURSO_OCUPADO", null]);
    expect(codigo(await turno(pro, "11:30", "12:00"))).toBeNull();
    // Otro profesional, a la misma hora, sí.
    expect(codigo(await turno(await profesional(), "10:00", "11:00"))).toBeNull();
  });

  it("cancelar dos veces (a la vez o después): una cancela y la otra ve que ya estaba, sin escribir ni auditar de nuevo", async () => {
    const pro = await profesional();
    const id = randomUUID();
    await turno(pro, "14:00", "15:00", { id });
    const cancelar = () => casos.cancelarTurno(m.ctx(), { turnoId: id, motivo: "No puede" });
    const dos = await Promise.all([cancelar(), cancelar()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    const otraVez = await cancelar();
    expect(otraVez.ok && otraVez.valor.yaEstaba).toBe(true);
    expect(await ocupaciones(pro)).toBe(0);
    expect(await auditorias("TURNO_CANCELADO", id)).toBe(1);
    expect(codigo(await turno(pro, "14:00", "15:00"))).toBeNull();
  });

  it("cancelar y dar otro en el mismo horario a la vez: nunca quedan dos vigentes", async () => {
    for (let i = 0; i < 6; i++) {
      const pro = await profesional();
      const id = randomUUID();
      await turno(pro, "16:00", "17:00", { id });
      const [c, n] = await Promise.all([
        casos.cancelarTurno(m.ctx(), { turnoId: id }),
        turno(pro, "16:00", "17:00"),
      ]);
      expect(codigo(c)).toBeNull();
      expect([null, "RECURSO_OCUPADO"]).toContain(codigo(n));
      expect(await ocupaciones(pro)).toBe(n.ok ? 1 : 0);
    }
  });

  it("una retenida vencida no frena: se libera en la misma transacción, aun con dos pedidos a la vez", async () => {
    // 20 vueltas; en las pares el «ahora» va 1 h atrás del de la base, como lo deja el reloj de la corrida cerca de la medianoche.
    for (let i = 0; i < 20; i++) {
      const ahora = new Date(ahoraDeLaCorrida().getTime() - (i % 2 === 0 ? 3_600_000 : 0));
      const ctx = () => m.ctx(ahora);
      const pro = await profesional();
      const id = randomUUID();
      await turno(pro, "18:00", "19:00", { id }, ctx);
      // La retenida se fabrica a mano (ningún caso de uso las crea todavía) y vence respecto del «ahora» de los pedidos, no del `now()` de la base.
      await dueno.query("set session_replication_role = replica");
      await dueno.query("update ocupacion_de_franja set vence_en = $2 where turno_id = $1", [
        id,
        new Date(ahora.getTime() - 60_000),
      ]);
      await dueno.query("reset session_replication_role");
      const r = await Promise.all([
        turno(pro, "18:00", "19:00", {}, ctx),
        turno(pro, "18:30", "19:30", {}, ctx),
      ]);
      expect(r.map(codigo).sort()).toEqual(["RECURSO_OCUPADO", null]);
      // El vencido y el que entró: el rechazado no dejó turno.
      expect(await contar("select count(*) as n from turno where recurso_id = $1", [pro])).toBe(2);
      expect(await ocupaciones(pro)).toBe(1);
      expect(
        await contar(
          "select count(*) as n from ocupacion_de_franja where turno_id = $1 and motivo_de_liberacion = 'VENCIDA'",
          [id],
        ),
      ).toBe(1);
    }
  });

  it("mover un turno cancela el anterior y da el nuevo en un paso; repetido (a la vez o después) no duplica; si no entra, el anterior queda como estaba", async () => {
    const pro = await profesional();
    const anterior = randomUUID();
    await turno(pro, "13:00", "13:30", { id: anterior });
    const servicioId = await servicioDe(pro, 30);
    const pedido = (turnoId: string, horaDesde: string, id = randomUUID()) => ({
      turnoId,
      id,
      servicioId,
      recursoId: pro,
      fecha: dia(3),
      horaDesde,
      cliente: "Ana Pérez",
    });
    const estado = async (id: string) =>
      (await dueno.query<{ estado: string }>("select estado from turno where id = $1", [id]))
        .rows[0]?.estado;
    // Quince minutos más tarde con el mismo profesional: no choca consigo mismo. Dos veces a la vez: uno solo.
    const corrido = pedido(anterior, "13:15");
    const dos = await Promise.all([
      casos.moverTurno(m.ctx(), corrido),
      casos.moverTurno(m.ctx(), corrido),
    ]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    const repetido = await casos.moverTurno(m.ctx(), corrido);
    expect(repetido.ok && repetido.valor.yaEstaba).toBe(true);
    expect(await estado(anterior)).toBe("CANCELADO");
    expect(await ocupaciones(pro)).toBe(1);
    expect(await auditorias("TURNO_CANCELADO", anterior)).toBe(1);
    expect(await auditorias("TURNO_CREADO", corrido.id)).toBe(1);
    expect(codigo(await casos.moverTurno(m.ctx(), pedido(anterior, "15:00")))).toBe(
      "TURNO_CANCELADO",
    );
    // La hora nueva está ocupada: no se cancela nada.
    await turno(pro, "14:00", "14:30");
    expect(codigo(await casos.moverTurno(m.ctx(), pedido(corrido.id, "14:00")))).toBe(
      "RECURSO_OCUPADO",
    );
    expect(await estado(corrido.id)).toBe("RESERVADO");
    expect(await ocupaciones(pro)).toBe(2);
    expect(await auditorias("TURNO_CANCELADO", corrido.id)).toBe(0);
    // Alguien toma la hora nueva en ese momento: entra uno solo, y si no es el movido, el anterior sigue.
    let actual: string = corrido.id;
    for (let i = 0; i < 8; i++) {
      const hora = `${String(15 + i).padStart(2, "0")}:00`;
      const mover = pedido(actual, hora);
      const [movido, otroTurno] = await Promise.all([
        casos.moverTurno(m.ctx(), mover),
        turno(pro, hora, `${hora.slice(0, 2)}:30`),
      ]);
      expect([movido.ok, otroTurno.ok].filter(Boolean)).toHaveLength(1);
      if (movido.ok) actual = mover.id;
      else expect(await estado(actual)).toBe("RESERVADO");
    }
    // Dos personas mueven dos turnos distintos a la misma hora libre: entra uno y el otro queda donde estaba.
    const segundo = randomUUID();
    await turno(pro, "11:00", "11:30", { id: segundo });
    const [primero, otroMovido] = await Promise.all([
      casos.moverTurno(m.ctx(), pedido(actual, "23:00")),
      casos.moverTurno(m.ctx(), pedido(segundo, "23:00")),
    ]);
    expect([primero.ok, otroMovido.ok].filter(Boolean)).toHaveLength(1);
    expect(await estado(primero.ok ? segundo : actual)).toBe("RESERVADO");
    if (primero.ok) actual = primero.valor.turno.id;
    expect(codigo(await casos.moverTurno(otra.ctx(), pedido(actual, "23:00")))).not.toBeNull();
    expect(await estado(actual)).toBe("RESERVADO");
  });

  it("«no vino»: libera la franja, deja rastro, no se repite y contra una cancelación gana uno solo", async () => {
    const pro = await profesional();
    const id = randomUUID();
    await turno(pro, "07:00", "07:30", { id });
    const marcar = (ahora: Date) => casos.marcarTurnoAusente(m.ctx(ahora), { turnoId: id });
    expect(codigo(await marcar(new Date()))).toBe("TURNO_NO_EMPEZO");
    // Después de la hora del turno.
    const despues = new Date(`${dia(3)}T12:00:00-03:00`);
    const dos = await Promise.all([marcar(despues), marcar(despues)]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    expect(await ocupaciones(pro)).toBe(0);
    expect(await auditorias("TURNO_AUSENTE", id)).toBe(1);
    expect(codigo(await casos.cancelarTurno(m.ctx(despues), { turnoId: id }))).toBe(
      "TURNO_MARCADO_AUSENTE",
    );
    for (let i = 0; i < 6; i++) {
      const otro = await profesional();
      const t = randomUUID();
      await turno(otro, "07:00", "07:30", { id: t });
      const [c, a] = await Promise.all([
        casos.cancelarTurno(m.ctx(despues), { turnoId: t }),
        casos.marcarTurnoAusente(m.ctx(despues), { turnoId: t }),
      ]);
      expect([codigo(c), codigo(a)]).toEqual(
        c.ok ? [null, "TURNO_CANCELADO"] : ["TURNO_MARCADO_AUSENTE", null],
      );
      expect(await ocupaciones(otro)).toBe(0);
    }
  });

  it("cada persona toca su agenda; la ajena pide «ver todas las agendas»", async () => {
    const propio = await profesional(m, operador().personaId);
    const ajeno = await profesional();
    expect(codigo(await turno(propio, "09:00", "09:30", {}, operador))).toBeNull();
    expect(codigo(await turno(ajeno, "09:00", "09:30", {}, operador))).toMatch(/SIN_PERMISO/);
    const id = randomUUID();
    await turno(ajeno, "09:00", "09:30", { id });
    expect(codigo(await casos.cancelarTurno(operador(), { turnoId: id }))).toMatch(/SIN_PERMISO/);
  });

  it("entre empresas no se ve ni se toca nada", async () => {
    const pro = await profesional();
    const id = randomUUID();
    await turno(pro, "20:00", "20:30", { id });
    expect(codigo(await turno(pro, "21:00", "21:30", {}, otra.ctx))).toBe("SERVICIO_NO_ENCONTRADO");
    expect(codigo(await casos.cancelarTurno(otra.ctx(), { turnoId: id }))).toBe(
      "TURNO_NO_ENCONTRADO",
    );
    const suyo = await profesional(otra);
    expect(codigo(await turno(suyo, "21:00", "21:30", { id }, otra.ctx, otra))).toBe(
      "CLAVE_REUTILIZADA",
    );
  });

  it("lo que no tiene forma de turno no entra", async () => {
    const pro = await profesional();
    const malos = [
      turno(pro, "10:00", "11:00", { fecha: dia(-1) }),
      turno(pro, "10:00", "11:00", { horaDesde: "25:00" }),
      turno(pro, "10:00", "11:00", { cliente: "" }),
      turno(pro, "10:00", "11:00", { servicioId: randomUUID() }),
    ];
    expect((await Promise.all(malos)).map(codigo)).toEqual([
      "FECHA_EN_EL_PASADO",
      "HORA_INVALIDA",
      "TITULAR_INVALIDO",
      "SERVICIO_NO_ENCONTRADO",
    ]);
    expect(await ocupaciones(pro)).toBe(0);
  });
});
