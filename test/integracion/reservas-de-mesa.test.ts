import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { liberarFranjasEnTx } from "../../src/modulos/reservas/publico";
import { DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS } from "../../src/modulos/reservas/dominio/reservas-de-mesa";
import { ok } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";

/**
 * Reserva de mesa (0430, 0431) con una base real y los roles reales: dos reservas de la misma mesa no se superponen, repetir no duplica, cancelar libera, deshacer no pisa a otro, todo cambio deja auditoría,
 * nada cruza de empresa y el alta de recursos que abre 0431 solo deja dar de alta mesas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe.skipIf(base === null)("reservas de mesa", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let operador: Awaited<ReturnType<typeof sumarPersonaDeReservas>>;
  let numero = 0;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const plan = { plan: ["ventas", "comandas", "salon", "reservas"] as const };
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

  /** Una mesa del salón (se siembra sin disparadores: las casillas del plano no importan acá). */
  const mesa = async (mundo = m, sillas = 4, activa = true): Promise<string> => {
    const id = randomUUID();
    numero += 1;
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into mesa (id, empresa_id, sucursal_id, numero, forma, tamano, columna, fila, activa, creada_por, creada_en, sillas)
       values ($1,$2,$3,$4,'REDONDA','CHICA',1,1,$5,$6,now(),$7)`,
      [id, mundo.empresa, mundo.sucursal, numero, activa, mundo.persona, sillas],
    );
    await dueno.query("reset session_replication_role");
    return id;
  };
  const alta = (mesaId: string, cambios: object = {}) => ({
    id: randomUUID(),
    mesaId,
    fecha: dia(3),
    hora: "21:00",
    comensales: 2,
    titular: "Ana Pérez",
    ...cambios,
  });
  const reservar = async (mesaId: string, cambios: object = {}) => {
    const r = await casos.crearReservaDeMesa(m.ctx(), alta(mesaId, cambios));
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.reserva;
  };
  const error = (r: { ok: boolean; error?: unknown }) => (r.ok ? null : r.error);
  const contar = async (reservaId: string) =>
    (
      await dueno.query<{ h: number; o: number; v: number; a: number }>(
        `select (select count(*)::int from reserva_de_mesa_estado where reserva_de_mesa_id = $1) as h,
                (select count(*)::int from ocupacion_de_franja where reserva_de_mesa_id = $1) as o,
                (select count(*)::int from ocupacion_de_franja where reserva_de_mesa_id = $1 and vigente) as v,
                (select count(*)::int from auditoria_empresa where entidad_id = $1::text) as a`,
        [reservaId],
      )
    ).rows[0];
  const auditoria = async (entidadId: string, accion: string) =>
    (
      await dueno.query<{ antes: unknown; despues: unknown; actor_persona_id: string }>(
        "select antes, despues, actor_persona_id from auditoria_empresa where entidad_id = $1 and accion = $2",
        [entidadId, accion],
      )
    ).rows;

  it("dos reservas a la vez de la misma mesa y horario: una sola entra y la otra no deja nada", async () => {
    const id = await mesa();
    const pedidos = [alta(id), alta(id, { titular: "Beto" })];
    const r = await Promise.all(pedidos.map((p) => casos.crearReservaDeMesa(m.ctx(), p)));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.map(error).filter((e) => e !== null)).toEqual(["RECURSO_OCUPADO"]);
    const perdedora = pedidos[r.findIndex((x) => !x.ok)]?.id as string;
    expect(await contar(perdedora)).toEqual({ h: 0, o: 0, v: 0, a: 0 });
    // Apenas termina la primera (90 minutos), la mesa se puede volver a reservar.
    const ganadora = r.find((x) => x.ok);
    if (!ganadora?.ok) throw new Error("nadie ganó");
    const { fin, inicio } = ganadora.valor.reserva;
    expect((fin.getTime() - inicio.getTime()) / 60_000).toBe(90);
  });

  it("dos primeras reservas a la vez de una mesa, en horarios distintos, entran las dos y la mesa se habilita una vez", async () => {
    const id = await mesa();
    const r = await Promise.all(
      ["12:00", "21:00"].map((hora) => casos.crearReservaDeMesa(m.ctx(), alta(id, { hora }))),
    );
    expect(r.map(error)).toEqual([null, null]);
    expect(await auditoria(id, "MESA_HABILITADA_PARA_RESERVAS")).toHaveLength(1);
  });

  it("el mismo alta dos veces (a la vez o después) deja una reserva, un historial y una ocupación; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const pedido = alta(await mesa());
    const a = await Promise.all([1, 2].map(() => casos.crearReservaDeMesa(m.ctx(), pedido)));
    const b = await casos.crearReservaDeMesa(m.ctx(), pedido);
    expect([...a, b].map((r) => r.ok)).toEqual([true, true, true]);
    expect(await contar(pedido.id)).toEqual({ h: 1, o: 1, v: 1, a: 1 });
    expect(await auditoria(pedido.mesaId, "MESA_HABILITADA_PARA_RESERVAS")).toHaveLength(1);
    const distinto = await casos.crearReservaDeMesa(m.ctx(), { ...pedido, titular: "Otra" });
    expect(error(distinto)).toBe("CLAVE_REUTILIZADA");
  });

  it("cancelar libera la mesa; repetirlo, a la vez o después, no escribe de nuevo", async () => {
    const id = await mesa();
    const r = await reservar(id);
    const pedido = { reservaId: r.id, version: r.version, motivo: "Avisó" };
    const a = await Promise.all([1, 2].map(() => casos.cancelarReservaDeMesa(m.ctx(), pedido)));
    expect(a.map((x) => (x.ok ? x.valor.yaEstaba : x.error)).sort()).toEqual([false, true]);
    expect(await contar(r.id)).toEqual({ h: 2, o: 1, v: 0, a: 2 });
    await reservar(id);
  });

  it("«no vino» libera la mesa y repetirlo no escribe de nuevo", async () => {
    const r = await reservar(await mesa());
    const pedido = { reservaId: r.id, version: r.version };
    // Antes de la hora no se puede decir que no vino.
    expect(error(await casos.marcarNoVinoReservaDeMesa(m.ctx(), pedido))).toBe(
      "RESERVA_DE_MESA_TODAVIA_NO_EMPEZO",
    );
    const primero = await casos.marcarNoVinoReservaDeMesa(m.ctx(r.inicio), pedido);
    const segundo = await casos.marcarNoVinoReservaDeMesa(m.ctx(r.inicio), pedido);
    expect([primero.ok && primero.valor.yaEstaba, segundo.ok && segundo.valor.yaEstaba]).toEqual([
      false,
      true,
    ]);
    expect(await contar(r.id)).toEqual({ h: 2, o: 1, v: 0, a: 2 });
  });

  it("deshacer dos veces a la vez recupera una sola vez; contra una reserva nueva de la misma mesa gana una sola", async () => {
    const id = await mesa();
    const r = await reservar(id);
    const cancelada = await casos.cancelarReservaDeMesa(m.ctx(), {
      reservaId: r.id,
      version: r.version,
    });
    if (!cancelada.ok) throw new Error(cancelada.error as string);
    const pedido = { reservaId: r.id, version: cancelada.valor.reserva.version };
    const dos = await Promise.all([1, 2].map(() => casos.deshacerReservaDeMesa(m.ctx(), pedido)));
    expect(dos.map((x) => (x.ok ? x.valor.yaEstaba : x.error)).sort()).toEqual([false, true]);
    expect(await contar(r.id)).toEqual({ h: 3, o: 2, v: 1, a: 3 });

    for (let intento = 0; intento < 3; intento += 1) {
      const otraMesa = await mesa();
      const vieja = await reservar(otraMesa);
      const baja = await casos.cancelarReservaDeMesa(m.ctx(), {
        reservaId: vieja.id,
        version: vieja.version,
      });
      if (!baja.ok) throw new Error(baja.error as string);
      const carrera = await Promise.all([
        casos.deshacerReservaDeMesa(m.ctx(), {
          reservaId: vieja.id,
          version: baja.valor.reserva.version,
        }),
        casos.crearReservaDeMesa(m.ctx(), alta(otraMesa, { titular: "Nueva" })),
      ]);
      expect(carrera.map(error).filter((e) => e !== null)).toEqual(["RECURSO_OCUPADO"]);
    }
  });

  it("deshacer pide el permiso de cancelar: quien solo cancela puede volver atrás y quien solo reserva no deshace", async () => {
    const solo = (accion: string) =>
      personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: [accion],
        ahora: m.ctx().ahora,
      });
    const cancela = await solo("salon.cancelar_reserva_de_mesa");
    const reserva = await solo("salon.reservar_mesa");
    const r = await reservar(await mesa());
    const baja = await casos.cancelarReservaDeMesa(cancela, {
      reservaId: r.id,
      version: r.version,
    });
    if (!baja.ok) throw new Error(baja.error as string);
    const pedido = { reservaId: r.id, version: baja.valor.reserva.version };
    expect(error(await casos.deshacerReservaDeMesa(reserva, pedido))).toBe("SIN_PERMISO");
    expect(error(await casos.deshacerReservaDeMesa(cancela, pedido))).toBeNull();
  });

  it("un deshacer viejo no pisa una cancelación posterior", async () => {
    const r = await reservar(await mesa());
    const c1 = await casos.cancelarReservaDeMesa(m.ctx(), { reservaId: r.id, version: r.version });
    if (!c1.ok) throw new Error(c1.error as string);
    const viejo = { reservaId: r.id, version: c1.valor.reserva.version };
    const d = await casos.deshacerReservaDeMesa(m.ctx(), viejo);
    if (!d.ok) throw new Error(d.error as string);
    await casos.cancelarReservaDeMesa(m.ctx(), {
      reservaId: r.id,
      version: d.valor.reserva.version,
    });
    expect(error(await casos.deshacerReservaDeMesa(m.ctx(), viejo))).toBe("VERSION_DESACTUALIZADA");
  });

  it("editar cambia mesa y horario con antes y después en la auditoría; repetirlo no escribe y una versión vieja no pisa", async () => {
    const [a, b] = [await mesa(), await mesa()];
    const r = await reservar(a);
    const cambio = {
      reservaId: r.id,
      version: r.version,
      mesaId: b,
      fecha: dia(3),
      hora: "22:15",
      comensales: 6,
      titular: "Ana P.",
      telefono: "11 5555-0000",
    };
    const e = await casos.editarReservaDeMesa(m.ctx(), cambio);
    expect(e.ok && e.valor.avisos).toEqual(["SUPERA_LAS_SILLAS"]);
    const otraVez = await casos.editarReservaDeMesa(m.ctx(), cambio);
    expect(otraVez.ok && otraVez.valor.yaEstaba).toBe(true);
    const [fila, ...mas] = await auditoria(r.id, "RESERVA_DE_MESA_EDITADA");
    expect(mas).toEqual([]);
    expect(fila?.actor_persona_id).toBe(m.persona);
    expect(fila?.antes).toMatchObject({
      mesaId: a,
      comensales: 2,
      titular: "Ana Pérez",
      telefono: null,
    });
    expect(fila?.despues).toMatchObject({ mesaId: b, comensales: 6, titular: "Ana P." });
    const vieja = await casos.editarReservaDeMesa(m.ctx(), { ...cambio, titular: "Pisar" });
    expect(error(vieja)).toBe("VERSION_DESACTUALIZADA");
    // La mesa anterior quedó libre.
    await reservar(a);
  });

  it("editar hacia un lugar ocupado no cambia nada", async () => {
    const [a, b] = [await mesa(), await mesa()];
    await reservar(b);
    const r = await reservar(a);
    const e = await casos.editarReservaDeMesa(m.ctx(), {
      reservaId: r.id,
      version: r.version,
      mesaId: b,
      fecha: dia(3),
      hora: "21:00",
      comensales: 2,
      titular: "Ana Pérez",
    });
    expect(error(e)).toBe("RECURSO_OCUPADO");
    expect(await contar(r.id)).toEqual({ h: 1, o: 1, v: 1, a: 1 });
  });

  it("configurar deja auditoría con antes y después; repetirlo no escribe y dos a la vez no se pisan", async () => {
    const pedido = {
      sucursalId: m.sucursal,
      duracionMinutos: 120,
      topeDeComensales: 3,
      version: null,
    };
    const primero = await casos.configurarReservasDeMesa(m.ctx(), pedido);
    const repetido = await casos.configurarReservasDeMesa(m.ctx(), pedido);
    expect([primero.ok && primero.valor.yaEstaba, repetido.ok && repetido.valor.yaEstaba]).toEqual([
      false,
      true,
    ]);
    if (!primero.ok) throw new Error("no configuró");
    const version = primero.valor.configuracion.version;
    const dos = await Promise.all(
      [60, 180].map((duracionMinutos) =>
        casos.configurarReservasDeMesa(m.ctx(), { ...pedido, duracionMinutos, version }),
      ),
    );
    expect(dos.map(error).filter((e) => e !== null)).toEqual(["VERSION_DESACTUALIZADA"]);
    const filas = await auditoria(m.sucursal, "RESERVAS_DE_MESA_CONFIGURADAS");
    expect(filas).toHaveLength(2);
    // El tope AVISA y deja seguir.
    const r = await casos.crearReservaDeMesa(
      m.ctx(),
      alta(await mesa(), { fecha: dia(9), comensales: 4 }),
    );
    expect(r.ok && [r.valor.avisos, r.valor.comensalesEnElHorario]).toEqual([
      ["SUPERA_EL_TOPE"],
      4,
    ]);
  });

  it("una reserva sin comensales entra, y el DEFAULT de la base dura lo mismo que la constante de la aplicación", async () => {
    const r = await reservar(await mesa(), { comensales: null, fecha: dia(10) });
    expect(r.comensales).toBeNull();
    const { rows } = await dueno.query<{ d: string }>(
      `select column_default as d from information_schema.columns
        where table_name = 'configuracion_de_reserva_de_mesa' and column_name = 'duracion_minutos'`,
    );
    expect(Number.parseInt(rows[0]?.d ?? "", 10)).toBe(DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS);
  });

  it("permisos y aislamiento: un operador reserva pero no configura y otra empresa no ve ni toca la mesa ni la reserva", async () => {
    const id = await mesa();
    const delOperador = await casos.crearReservaDeMesa(operador(), alta(id));
    if (!delOperador.ok) throw new Error(delOperador.error as string);
    const r = delOperador.valor.reserva;
    const configurar = await casos.configurarReservasDeMesa(operador(), {
      sucursalId: m.sucursal,
      duracionMinutos: 60,
      topeDeComensales: null,
      version: null,
    });
    expect(error(configurar)).toBe("SIN_PERMISO");
    expect(error(await casos.crearReservaDeMesa(otra.ctx(), alta(id)))).toBe("MESA_NO_ENCONTRADA");
    expect(
      error(await casos.cancelarReservaDeMesa(otra.ctx(), { reservaId: r.id, version: r.version })),
    ).toBe("RESERVA_DE_MESA_NO_ENCONTRADA");
    expect(await contar(r.id)).toEqual({ h: 1, o: 1, v: 1, a: 1 });
    const inactiva = await mesa(m, 4, false);
    expect(error(await casos.crearReservaDeMesa(m.ctx(), alta(inactiva)))).toBe("MESA_INACTIVA");
  });

  // El «no vino» de turnos todavía no tiene caso de uso acá (llega con el PR 2 de B+E): los turnos se liberan a mano.
  it("liberar deja el motivo de cada dueño: turno cancelado (por omisión), turno ausente y mesa cancelada", async () => {
    /** Un turno con su ocupación, sembrado sin disparadores: acá se prueba solo la liberación. */
    const turno = async (hora: string) => {
      const ids = { turno: randomUUID(), recurso: randomUUID() };
      await dueno.query("set session_replication_role = replica");
      await dueno.query(
        `insert into turno (id, empresa_id, sucursal_id, recurso_id, servicio_id, inicio, fin, cliente, creado_por, dado_de_alta_en)
         values ($1,$2,$3,$4,gen_random_uuid(),$5::timestamptz,$5::timestamptz + interval '30 minutes','Ana',$6,now())`,
        [ids.turno, m.empresa, m.sucursal, ids.recurso, `${dia(20)} ${hora}+00`, m.persona],
      );
      await dueno.query(
        `insert into ocupacion_de_franja (empresa_id, sucursal_id, recurso_id, turno_id, tramo, tipo, creada_en)
         select empresa_id, sucursal_id, recurso_id, id, tstzrange(inicio, fin, '[)'), 'TURNO', now() from turno where id = $1`,
        [ids.turno],
      );
      await dueno.query("reset session_replication_role");
      return ids.turno;
    };
    const liberar = async (turnoId: string, estado: "CANCELADO" | "AUSENTE") => {
      const r = await entorno.ejecutar({ contexto: m.ctx() }, async (tx) => {
        await (
          estado === "AUSENTE"
            ? sql`UPDATE turno SET estado = 'AUSENTE', ausente_por = ${m.persona}, ausente_en = now() WHERE id = ${turnoId}`
            : sql`UPDATE turno SET estado = 'CANCELADO', cancelado_por = ${m.persona}, cancelado_en = now() WHERE id = ${turnoId}`
        ).execute(tx.db);
        const dueno2 = { tipo: "TURNO", turnoId } as const;
        return ok(
          estado === "AUSENTE"
            ? await liberarFranjasEnTx(tx, m.empresa, dueno2, new Date(), "TURNO_AUSENTE")
            : await liberarFranjasEnTx(tx, m.empresa, dueno2, new Date()),
        );
      });
      expect(r).toEqual({ ok: true, valor: 1 });
    };
    const [cancelado, ausente] = [await turno("10:00"), await turno("12:00")];
    await liberar(cancelado, "CANCELADO");
    await liberar(ausente, "AUSENTE");
    const reserva = await reservar(await mesa());
    await casos.cancelarReservaDeMesa(m.ctx(), { reservaId: reserva.id, version: reserva.version });
    const { rows } = await dueno.query<{ motivo: string }>(
      `select motivo_de_liberacion as motivo from ocupacion_de_franja
        where coalesce(turno_id, reserva_de_mesa_id) = any($1::uuid[]) order by 1`,
      [[cancelado, ausente, reserva.id]],
    );
    expect(rows.map((f) => f.motivo)).toEqual([
      "MESA_CANCELADA",
      "TURNO_AUSENTE",
      "TURNO_CANCELADO",
    ]);
  });

  /** Lo que 0431 abrió (`GRANT INSERT (modelo)`), probado con el rol real de la aplicación. */
  it.each([
    ["un modelo que no existe", "OTRO", "recurso_modelo_ck", null],
    ["una habitación sin su tipo", "NOCHE", "recurso_con_tipo", null],
    ["un recurso por franja sin decir qué es", "FRANJA", "recurso_con_clase", null],
    ["una mesa sin decir cuál", "FRANJA", "recurso_de_agenda_clase_ck", "MESA"],
  ])("la aplicación no puede dar de alta %s", async (_que, modelo, restriccion, clase) => {
    const id = randomUUID();
    // La transacción de la aplicación, con su rol y su contexto firmado: lo mismo que usa un caso de uso.
    const intento = () =>
      entorno.ejecutar({ contexto: m.ctx() }, async (tx) => {
        await sql`
          INSERT INTO recurso (id, empresa_id, sucursal_id, modelo, nombre, activo_desde, creado_por, dado_de_alta_en)
          VALUES (${id}, ${m.empresa}, ${m.sucursal}, ${modelo}, ${id}, current_date, ${m.persona}, now())
        `.execute(tx.db);
        if (clase !== null) {
          await sql`
            INSERT INTO recurso_de_agenda (recurso_id, empresa_id, sucursal_id, clase, creado_por, dado_de_alta_en)
            VALUES (${id}, ${m.empresa}, ${m.sucursal}, ${clase}, ${m.persona}, now())
          `.execute(tx.db);
        }
        return ok(null);
      });
    const r = await intento();
    expect(r.ok).toBe(false);
    expect(r.ok ? null : r.error).toMatchObject({ restriccion });
    const { rows } = await dueno.query("select 1 from recurso where id = $1", [id]);
    expect(rows).toEqual([]);
  });
});
