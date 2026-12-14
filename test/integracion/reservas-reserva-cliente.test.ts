import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import { personaId } from "../../src/primitivas/identificadores/marca";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { comoEmpresa, crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearPersonaDeBase } from "./fixtures-identidad";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import { ANONIMIZAR_PARTE, crearParte } from "./reservas-estadia-cliente-apoyo";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Vincular con un cliente TODAS las estadías de una reserva (`vincularReservaConCliente`; DEC-RES-048) con una base real y los roles reales: todo o nada (una estadía con OTRO cliente y no se vincula
 * ninguna), las que ya tienen ESE cliente se saltean, repetir no escribe ni audita, una constancia por estadía vinculada (solo ids), el guard primero, el aislamiento entre empresas y el alcance de
 * sucursales, una parte ajena o anonimizada rechazada y la concurrencia con DOS actores a la vez. Previene: una reserva con la mitad de sus habitaciones vinculadas, dos clientes en una reserva y un vínculo
 * con un cliente de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("reservas: cliente de la reserva", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let norte: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await dueno.query<T>(texto, p)).rows;
  const partesDe = async (reservaId: string) =>
    (
      await filas<{ parte_id: string | null }>(
        "select parte_id from estadia where reserva_id = $1 order by id",
        [reservaId],
      )
    ).map((f) => f.parte_id);
  const fotoDe = async (reservaId: string) =>
    JSON.stringify(
      await filas("select * from estadia where reserva_id = $1 order by id", [reservaId]),
    );
  const auditoriasDe = async (reservaId: string) =>
    Number(
      (
        await filas<{ n: string }>(
          `select count(*) as n from auditoria_empresa a join estadia e on e.id::text = a.entidad_id
            where e.reserva_id = $1 and a.accion = 'ESTADIA_VINCULADA_CON_CLIENTE'`,
          [reservaId],
        )
      )[0]?.n,
    );
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  const habitacion = async (mundo: MundoDeReservas = m, sucursal = mundo.sucursal) => {
    const t = valor(
      await casos.crearTipoDeHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: t,
      }),
    ).habitacion.id;
  };
  /** Una reserva de `cantidad` habitaciones (todas con los datos del mismo titular). */
  const reserva = async (cantidad = 3, mundo: MundoDeReservas = m, sucursal = mundo.sucursal) => {
    const habitaciones = [];
    for (let i = 0; i < cantidad; i += 1) {
      habitaciones.push({
        id: id(),
        habitacionId: await habitacion(mundo, sucursal),
        entrada: dia(5),
        salida: dia(8),
        titular: "Pérez, Ana",
        telefono: "+54 299 123-4567",
        adultos: 2,
        menores: 0,
      });
    }
    const r = valor(await casos.crearReserva(mundo.ctx(), { id: id(), habitaciones }));
    return { reservaId: r.reserva.id, estadiaIds: r.estadias.map((e) => e.id) };
  };
  const vincular = (reservaId: string, parteId: string, mundo: MundoDeReservas = m) =>
    casos.vincularReservaConCliente(mundo.ctx(), { reservaId, parteId });

  it("vincula todas las habitaciones de la reserva, con una constancia por estadía y solo identificadores", async () => {
    const r = await reserva(3);
    const parte = await crearParte(dueno, m);
    expect(valor(await vincular(r.reservaId, parte))).toEqual({
      reservaId: r.reservaId,
      vinculadas: 3,
      yaEstaba: false,
    });
    expect(await partesDe(r.reservaId)).toEqual([parte, parte, parte]);
    expect(await auditoriasDe(r.reservaId)).toBe(3);
    const constancias = await filas<{
      antes: unknown;
      despues: unknown;
      actor_persona_id: string;
    }>(
      "select antes, despues, actor_persona_id from auditoria_empresa where entidad_id = any($1) and accion = 'ESTADIA_VINCULADA_CON_CLIENTE'",
      [r.estadiaIds],
    );
    for (const c of constancias) {
      expect(c.actor_persona_id).toBe(m.persona);
      expect(c.antes).toEqual({ parteId: null });
      expect(c.despues).toEqual({ parteId: parte, sucursalId: m.sucursal });
    }
    // El vínculo no toca los datos de las estadías.
    const [datos] = await filas<{ titular: string }>("select titular from estadia where id = $1", [
      r.estadiaIds[0],
    ]);
    expect(datos?.titular).toBe("Pérez, Ana");
  });

  it("repetir el vínculo de la reserva devuelve yaEstaba sin escribir ni auditar de nuevo", async () => {
    const r = await reserva(2);
    const parte = await crearParte(dueno, m);
    valor(await vincular(r.reservaId, parte));
    const antes = await fotoDe(r.reservaId);
    expect(valor(await vincular(r.reservaId, parte.toUpperCase()))).toEqual({
      reservaId: r.reservaId,
      vinculadas: 0,
      yaEstaba: true,
    });
    expect(valor(await vincular(r.reservaId, parte)).yaEstaba).toBe(true);
    expect(await fotoDe(r.reservaId)).toBe(antes);
    expect(await auditoriasDe(r.reservaId)).toBe(2);
  });

  it("las habitaciones que ya tienen ESE cliente se saltean: solo se vinculan (y auditan) las que faltan", async () => {
    const r = await reserva(3);
    const parte = await crearParte(dueno, m);
    valor(
      await casos.vincularEstadiaConCliente(m.ctx(), {
        estadiaId: r.estadiaIds[0] as string,
        parteId: parte,
      }),
    );
    expect(valor(await vincular(r.reservaId, parte))).toMatchObject({
      vinculadas: 2,
      yaEstaba: false,
    });
    expect(await partesDe(r.reservaId)).toEqual([parte, parte, parte]);
    expect(await auditoriasDe(r.reservaId)).toBe(3);
  });

  it("TODO O NADA: si una habitación tiene OTRO cliente, ESTADIA_CON_OTRO_CLIENTE y no se vincula ninguna", async () => {
    const r = await reserva(3);
    const uno = await crearParte(dueno, m);
    const otro = await crearParte(dueno, m);
    const ajusticiada = r.estadiaIds[1] as string;
    valor(await casos.vincularEstadiaConCliente(m.ctx(), { estadiaId: ajusticiada, parteId: uno }));
    const antes = await fotoDe(r.reservaId);
    const auditoriasAntes = await auditoriasDe(r.reservaId);
    expect(error(await vincular(r.reservaId, otro))).toBe("ESTADIA_CON_OTRO_CLIENTE");
    expect(await fotoDe(r.reservaId)).toBe(antes);
    expect((await partesDe(r.reservaId)).filter((p) => p === otro)).toEqual([]);
    expect(await auditoriasDe(r.reservaId)).toBe(auditoriasAntes);
  });

  it("una parte de otra empresa o inexistente es PARTE_NO_ENCONTRADA, igual para las dos, y no se vincula ninguna", async () => {
    const r = await reserva(2);
    const ajena = await crearParte(dueno, otra);
    expect(error(await vincular(r.reservaId, ajena))).toBe("PARTE_NO_ENCONTRADA");
    expect(error(await vincular(r.reservaId, id()))).toBe("PARTE_NO_ENCONTRADA");
    expect(await partesDe(r.reservaId)).toEqual([null, null]);
    expect(await auditoriasDe(r.reservaId)).toBe(0);
  });

  it("una parte anonimizada es PARTE_NO_ENCONTRADA: ninguna habitación se ata a un cliente sin datos", async () => {
    const r = await reserva(2);
    const anonimizada = await crearParte(dueno, m);
    await dueno.query(ANONIMIZAR_PARTE, [anonimizada]);
    expect(error(await vincular(r.reservaId, anonimizada))).toBe("PARTE_NO_ENCONTRADA");
    expect(await partesDe(r.reservaId)).toEqual([null, null]);
    expect(await auditoriasDe(r.reservaId)).toBe(0);
  });

  it("identificadores inválidos; una reserva de otra empresa o inexistente: RESERVA_NO_ENCONTRADA sin filtrar nada", async () => {
    const r = await reserva(1);
    const parte = await crearParte(dueno, m);
    const parteDeOtra = await crearParte(dueno, otra);
    expect(error(await vincular("x", parte))).toBe("IDENTIFICADOR_INVALIDO");
    expect(error(await vincular(r.reservaId, "x"))).toBe("IDENTIFICADOR_INVALIDO");
    expect(error(await vincular(id(), parte))).toBe("RESERVA_NO_ENCONTRADA");
    expect(error(await vincular(r.reservaId, parteDeOtra, otra))).toBe("RESERVA_NO_ENCONTRADA");
    expect(error(await vincular(r.reservaId, parte, otra))).toBe("RESERVA_NO_ENCONTRADA");
    expect(await partesDe(r.reservaId)).toEqual([null]);
  });

  it("una reserva de una sucursal fuera del alcance de quien la pide no se vincula; un operador de esa sucursal sí", async () => {
    const r = await reserva(2, m, norte);
    const parte = await crearParte(dueno, m);
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(
      error(
        await casos.vincularReservaConCliente(operador(), {
          reservaId: r.reservaId,
          parteId: parte,
        }),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(await partesDe(r.reservaId)).toEqual([null, null]);
    const propio = await sumarPersonaDeReservas(dueno, m, "OPERADOR", norte);
    expect(
      valor(
        await casos.vincularReservaConCliente(propio(), { reservaId: r.reservaId, parteId: parte }),
      ).vinculadas,
    ).toBe(2);
  });

  it("sin permiso (persona sin rol en la empresa) o con el módulo en desarrollo se rechaza con el motivo del guard y no cambia nada", async () => {
    const r = await reserva(2);
    const parte = await crearParte(dueno, m);
    const sinRol = await crearPersonaDeBase(dueno);
    const contextoSinRol = {
      ...comoEmpresa(m.empresa, personaId(sinRol.id)),
      ahora: ahoraDeLaCorrida(),
    };
    expect(
      error(
        await casos.vincularReservaConCliente(contextoSinRol, {
          reservaId: r.reservaId,
          parteId: parte,
        }),
      ),
    ).toBe("MODULO_NO_ACTIVO");
    const enDesarrollo = armarCasosDeReservas(entorno, REGLAS_DE_EMPRESA);
    expect(
      error(
        await enDesarrollo.vincularReservaConCliente(m.ctx(), {
          reservaId: r.reservaId,
          parteId: parte,
        }),
      ),
    ).toBe("MODULO_EN_DESARROLLO");
    expect(await partesDe(r.reservaId)).toEqual([null, null]);
    expect(await auditoriasDe(r.reservaId)).toBe(0);
  });

  it("CONCURRENCIA: dos vínculos de la misma reserva con partes distintas a la vez: gana uno, el otro recibe el error, una sola parte y una constancia por estadía", async () => {
    for (let ronda = 0; ronda < 3; ronda += 1) {
      const r = await reserva(3);
      const a = await crearParte(dueno, m);
      const b = await crearParte(dueno, m);
      const [x, y] = await Promise.all([vincular(r.reservaId, a), vincular(r.reservaId, b)]);
      expect([x, y].filter((q) => q.ok)).toHaveLength(1);
      expect([x, y].filter((q) => !q.ok).map(error)).toEqual(["ESTADIA_CON_OTRO_CLIENTE"]);
      const ganadora = x.ok ? a : b;
      expect(await partesDe(r.reservaId)).toEqual([ganadora, ganadora, ganadora]);
      expect(await auditoriasDe(r.reservaId)).toBe(3);
    }
  });

  it("CONCURRENCIA: dos vínculos con la MISMA parte a la vez: uno escribe y el otro es yaEstaba, una constancia por estadía", async () => {
    const r = await reserva(3);
    const parte = await crearParte(dueno, m);
    const [x, y] = await Promise.all([vincular(r.reservaId, parte), vincular(r.reservaId, parte)]);
    expect([valor(x).yaEstaba, valor(y).yaEstaba].sort()).toEqual([false, true]);
    expect(await partesDe(r.reservaId)).toEqual([parte, parte, parte]);
    expect(await auditoriasDe(r.reservaId)).toBe(3);
  });

  it("CONCURRENCIA: vincular la reserva y una de sus estadías a la vez con partes distintas no deja la reserva con dos clientes", async () => {
    const r = await reserva(3);
    const a = await crearParte(dueno, m);
    const b = await crearParte(dueno, m);
    await Promise.all([
      vincular(r.reservaId, a),
      casos.vincularEstadiaConCliente(m.ctx(), {
        estadiaId: r.estadiaIds[2] as string,
        parteId: b,
      }),
    ]);
    // O ganó la reserva (todas con `a`; la estadía suelta recibió el error) o ganó la suelta (la reserva fue todo o nada y no escribió ninguna): nunca dos clientes en la reserva.
    const final = await partesDe(r.reservaId);
    const ganoLaReserva = final.every((p) => p === a);
    const ganoLaSuelta =
      final.filter((p) => p === b).length === 1 && final.filter((p) => p === null).length === 2;
    expect(ganoLaReserva || ganoLaSuelta).toBe(true);
  });
});
