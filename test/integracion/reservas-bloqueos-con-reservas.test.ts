import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Bloquear una habitación que tiene reservas (0314; acta A-112 punto 11) con una base real y los roles reales: se acepta explícitamente, no cancela ni mueve nada, la reserva queda «Para
 * resolver» y sale al reubicarla, cancelarla o levantar el bloqueo. Con DOS actores a la vez y doble clic, y la base probada salteando el código.
 * Previene: dos reservas en la misma habitación y noche, una noche bloqueada vendida de nuevo, una marca sin bloqueo que la cubra y dos bloqueos por un doble clic.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const DIA_EN_MS = 86_400_000;
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("reservas: bloquear con reservas", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const dentroDe = (dias: number) => () =>
    m.ctx(new Date(ahoraDeLaCorrida().getTime() + dias * DIA_EN_MS));

  const habitacion = async (): Promise<string> => {
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
  };
  const reservar = (hab: string, desde: number, hasta: number) =>
    casos.crearEstadia(m.ctx(), {
      id: id(),
      habitacionId: hab,
      entrada: dia(desde),
      salida: dia(hasta),
      titular: "Ana Pérez",
      adultos: 2,
      menores: 0,
    });
  /** Las reservas abiertas hoy en la habitación: lo que la ventana mostraría. */
  const lasDe = async (hab: string): Promise<string[]> =>
    (
      await dueno.query<{ id: string }>(
        "select id from estadia where recurso_id = $1 and estado in ('CONFIRMADA', 'EN_CASA')",
        [hab],
      )
    ).rows.map((f) => f.id);
  const bloquear = async (
    hab: string,
    desde: number,
    hasta: number,
    aceptaReservas = true,
    clave = id(),
  ) =>
    casos.crearBloqueo(m.ctx(), {
      id: clave,
      habitacionId: hab,
      desde: dia(desde),
      hasta: dia(hasta),
      motivo: "Pintura",
      reservasAceptadas: aceptaReservas ? await lasDe(hab) : [],
    });
  /** Los tramos vigentes de la estadía: `[desde,hasta) marcado`. */
  const tramos = async (estadiaId: string): Promise<string[]> =>
    (
      await dueno.query<{ t: string }>(
        `select noches::text || case when bajo_bloqueo_id is null then '' else ' marcado' end as t
           from ocupacion_de_agenda where estadia_id = $1 and vigente order by lower(noches)`,
        [estadiaId],
      )
    ).rows.map((f) => f.t);
  const rango = (desde: number, hasta: number): string => `[${dia(desde)},${dia(hasta)})`;
  const paraResolver = async (estadiaId: string) =>
    valor(await consultas.listarParaResolver(m.ctx(), { sucursalId: m.sucursal })).find(
      (f) => f.estadiaId === estadiaId,
    );
  /** La invariante: dos estadías nunca comparten habitación y noche, y todo lo marcado está cubierto por un bloqueo vigente de su habitación. */
  const invariantes = async (hab: string): Promise<void> => {
    const { rows } = await dueno.query<{ dobles: string; sueltas: string }>(
      `select
        (select count(*) from ocupacion_de_agenda a join ocupacion_de_agenda b on a.id < b.id and a.recurso_id = b.recurso_id and a.noches && b.noches
          where a.recurso_id = $1 and a.vigente and b.vigente and a.estadia_id is not null and b.estadia_id is not null) as dobles,
        (select count(*) from ocupacion_de_agenda o join bloqueo x on x.id = o.bajo_bloqueo_id
          where o.recurso_id = $1 and o.vigente and not daterange(x.desde, coalesce(x.levantado_desde, x.hasta)) @> o.noches) as sueltas`,
      [hab],
    );
    expect(rows[0]).toEqual({ dobles: "0", sueltas: "0" });
  };

  describe("bloquear sobre una reserva", () => {
    it("sin aceptarlo no se bloquea y nada cambia; aceptándolo, la reserva queda igual, partida y «Para resolver»", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 10)).estadia;
      expect(error(await bloquear(hab, 6, 8, false))).toBe("RECURSO_OCUPADO");
      expect(await tramos(e.id)).toEqual([rango(5, 10)]);
      valor(await bloquear(hab, 6, 8));
      expect(await tramos(e.id)).toEqual([rango(5, 6), `${rango(6, 8)} marcado`, rango(8, 10)]);
      const ficha = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id }));
      expect(ficha.estadia).toMatchObject({
        estado: "CONFIRMADA",
        entrada: dia(5),
        salida: dia(10),
        habitacionId: hab,
      });
      expect(ficha.tramos).toEqual([{ habitacionId: hab, desde: dia(5), hasta: dia(10) }]);
      expect(await paraResolver(e.id)).toMatchObject({
        titular: "Ana Pérez",
        desde: dia(6),
        hasta: dia(8),
      });
      // Ni la noche bloqueada ni las de alrededor se vuelven a vender.
      for (const [d, h] of [
        [6, 7],
        [5, 6],
        [8, 9],
      ] as const) {
        expect(error(await reservar(hab, d, h))).toBe("RECURSO_OCUPADO");
      }
      await invariantes(hab);
    });

    it("doble clic en «Bloquear igual»: un solo bloqueo y la reserva partida una sola vez", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 8)).estadia;
      const clave = id();
      const [a, b] = await Promise.all([
        bloquear(hab, 5, 8, true, clave),
        bloquear(hab, 5, 8, true, clave),
      ]);
      expect([valor(a).yaExistia, valor(b).yaExistia].sort()).toEqual([false, true]);
      expect(valor(await bloquear(hab, 5, 8, true, clave)).yaExistia).toBe(true);
      expect(await tramos(e.id)).toEqual([`${rango(5, 8)} marcado`]);
      const { rows } = await dueno.query("select id from bloqueo where recurso_id = $1", [hab]);
      expect(rows).toHaveLength(1);
      await invariantes(hab);
    });

    it("bloquear contra reservar la misma noche a la vez: nunca quedan las dos cosas sin marca ni dos reservas", async () => {
      for (const acepta of [true, false]) {
        const hab = await habitacion();
        const [b, r] = await Promise.all([bloquear(hab, 5, 8, acepta), reservar(hab, 6, 7)]);
        expect(b.ok || r.ok).toBe(true);
        if (b.ok && r.ok)
          expect(await tramos(r.valor.estadia.id)).toEqual([`${rango(6, 7)} marcado`]);
        for (const x of [b, r]) if (!x.ok) expect(x.error).toBe("RECURSO_OCUPADO");
        await invariantes(hab);
      }
    });

    it("bloquear contra cancelar la misma reserva a la vez: sin estado a medias, y sin aceptarlo solo entra si la cancelación ganó", async () => {
      for (const acepta of [true, false]) {
        const hab = await habitacion();
        const e = valor(await reservar(hab, 5, 8)).estadia;
        const [b, c] = await Promise.all([
          bloquear(hab, 5, 8, acepta),
          casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "No viene" }),
        ]);
        expect(c.ok).toBe(true);
        if (acepta) expect(b.ok).toBe(true);
        if (!b.ok) expect(b.error).toBe("RECURSO_OCUPADO");
        expect(await tramos(e.id)).toEqual([]);
        expect(await paraResolver(e.id)).toBeUndefined();
        await invariantes(hab);
      }
    });

    it("bloquear contra mudar de habitación la misma reserva a la vez: queda en la nueva y sin marca, o no se bloqueó", async () => {
      for (const acepta of [true, false]) {
        const [hab, libre] = [await habitacion(), await habitacion()];
        const e = valor(await reservar(hab, 5, 8)).estadia;
        const vista = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
        const [b, mudanza] = await Promise.all([
          bloquear(hab, 5, 8, acepta),
          casos.reprogramarEstadia(m.ctx(), {
            estadiaId: e.id,
            versionEsperada: vista.version,
            habitacionId: libre,
            entrada: dia(5),
            salida: dia(8),
          }),
        ]);
        expect(mudanza.ok).toBe(true);
        if (acepta) expect(b.ok).toBe(true);
        if (!b.ok) expect(b.error).toBe("RECURSO_OCUPADO");
        expect(await tramos(e.id)).toEqual([rango(5, 8)]);
        expect(await paraResolver(e.id)).toBeUndefined();
        await invariantes(hab);
      }
    });

    it("dos bloqueos a la vez sobre la misma reserva: entra uno", async () => {
      const hab = await habitacion();
      valor(await reservar(hab, 5, 10));
      const [a, b] = await Promise.all([bloquear(hab, 6, 9), bloquear(hab, 8, 10)]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      await invariantes(hab);
    });
  });

  describe("lo que se acepta es lo que se vio", () => {
    it("si entró otra reserva mientras la ventana estaba abierta, no bloquea y avisa que cambiaron", async () => {
      const hab = await habitacion();
      const vista = valor(await reservar(hab, 5, 7)).estadia;
      const otra = valor(await reservar(hab, 7, 9)).estadia;
      const pedido = (reservasAceptadas: string[]) =>
        casos.crearBloqueo(m.ctx(), {
          id: id(),
          habitacionId: hab,
          desde: dia(5),
          hasta: dia(9),
          motivo: "Pintura",
          reservasAceptadas,
        });
      expect(error(await pedido([vista.id]))).toBe("RESERVAS_CAMBIARON");
      expect(await tramos(vista.id)).toEqual([rango(5, 7)]);
      expect(await tramos(otra.id)).toEqual([rango(7, 9)]);
      // Que sobre una que ya no está no molesta.
      valor(await pedido([vista.id, otra.id, id()]));
      await invariantes(hab);
    });
  });

  describe("salir de «Para resolver»", () => {
    it("levantar el bloqueo une las noches de nuevo; levantarlo dos veces no cambia nada", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 10)).estadia;
      const b = valor(await bloquear(hab, 6, 8)).bloqueo;
      valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id }));
      expect(valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id })).yaEstaba).toBe(true);
      expect(await tramos(e.id)).toEqual([rango(5, 6), rango(6, 8), rango(8, 10)]);
      expect(await paraResolver(e.id)).toBeUndefined();
      const { rows } = await dueno.query<{ accion: string }>(
        "select accion from auditoria_empresa where entidad_id = $1 and accion like 'ESTADIA%BLOQUEO%' order by accion",
        [e.id],
      );
      expect(rows.map((f) => f.accion)).toEqual([
        "ESTADIA_BAJO_BLOQUEO",
        "ESTADIA_BLOQUEO_RETIRADO",
      ]);
      expect(error(await reservar(hab, 6, 7))).toBe("RECURSO_OCUPADO");
      await invariantes(hab);
    });

    it("levantar un bloqueo en curso deja marcadas solo las noches ya pasadas", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 10)).estadia;
      const b = valor(await bloquear(hab, 5, 10)).bloqueo;
      valor(await casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id }));
      expect(await tramos(e.id)).toEqual([`${rango(5, 7)} marcado`, rango(7, 10)]);
      await invariantes(hab);
    });

    it("reubicarla a otra habitación la saca; acortarla en la misma conserva la marca; estirarla sobre noches bloqueadas se rechaza", async () => {
      const [hab, libre] = [await habitacion(), await habitacion()];
      const e = valor(await reservar(hab, 5, 8)).estadia;
      valor(await bloquear(hab, 5, 12));
      const mover = async (habitacionId: string, salida: number) =>
        casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia
            .version,
          habitacionId,
          entrada: dia(5),
          salida: dia(salida),
        });
      expect(error(await mover(hab, 9))).toBe("RECURSO_OCUPADO");
      valor(await mover(hab, 7));
      expect(await tramos(e.id)).toEqual([`${rango(5, 7)} marcado`]);
      valor(await mover(libre, 7));
      expect(await tramos(e.id)).toEqual([rango(5, 7)]);
      expect(await paraResolver(e.id)).toBeUndefined();
      await invariantes(hab);
    });

    it("cancelarla la saca de la lista", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 8)).estadia;
      valor(await bloquear(hab, 5, 8));
      valor(await casos.cancelarEstadia(m.ctx(), { estadiaId: e.id, motivo: "No viene" }));
      expect(await paraResolver(e.id)).toBeUndefined();
      expect(await tramos(e.id)).toEqual([]);
    });

    it("al registrar la entrada se avisa lo bloqueado desde hoy hasta la salida, recortado; un bloqueo ya levantado no", async () => {
      const casosDeBloqueo = [
        { bloquea: [0, 2] as const, se_ve: [0, 2] as const, que: "empieza hoy" },
        { bloquea: [2, 3] as const, se_ve: [2, 3] as const, que: "a mitad de la estadía" },
        { bloquea: [2, 9] as const, se_ve: [2, 4] as const, que: "sigue después de la salida" },
      ];
      for (const c of casosDeBloqueo) {
        const hab = await habitacion();
        const creada = valor(
          await casos.crearReserva(m.ctx(), {
            id: id(),
            habitaciones: [
              {
                id: id(),
                habitacionId: hab,
                entrada: dia(0),
                salida: dia(4),
                titular: "Ana Pérez",
                adultos: 2,
                menores: 0,
              },
            ],
          }),
        );
        const b = valor(await bloquear(hab, c.bloquea[0], c.bloquea[1])).bloqueo;
        const ver = async () =>
          valor(await consultas.verReserva(m.ctx(), { reservaId: creada.reserva.id }))
            .habitaciones[0]?.bloqueosAlEntrar;
        expect(await ver(), c.que).toEqual([
          { desde: dia(c.se_ve[0]), hasta: dia(c.se_ve[1]), motivo: "Pintura" },
        ]);
        valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id }));
        expect(await ver(), c.que).toEqual([]);
      }
    });

    it("quien no puede ver los bloqueos recibe las noches sin el motivo", async () => {
      const hab = await habitacion();
      const creada = valor(
        await casos.crearReserva(m.ctx(), {
          id: id(),
          habitaciones: [
            {
              id: id(),
              habitacionId: hab,
              entrada: dia(0),
              salida: dia(2),
              titular: "Ana Pérez",
              adultos: 2,
              menores: 0,
            },
          ],
        }),
      );
      valor(await bloquear(hab, 0, 2));
      const sinVerBloqueos = await personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: ["estadias.ver", "estadias.registrar_entrada"],
        ahora: m.ctx().ahora,
      });
      const ficha = valor(
        await consultas.verReserva(sinVerBloqueos, { reservaId: creada.reserva.id }),
      );
      expect(ficha.habitaciones[0]?.bloqueosAlEntrar).toEqual([
        { desde: dia(0), hasta: dia(2), motivo: "" },
      ]);
    });

    it("entra igual, sale antes y después se levanta el bloqueo: la estadía cerrada se desmarca sola", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 0, 4)).estadia;
      const b = valor(await bloquear(hab, 0, 4)).bloqueo;
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
      valor(await casos.registrarSalida(m.ctx(), { estadiaId: e.id }));
      expect(await tramos(e.id)).toEqual([`${rango(0, 1)} marcado`]);
      valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id }));
      expect(await tramos(e.id)).toEqual([rango(0, 1)]);
      await invariantes(hab);
    });

    it("levantar contra reprogramar a la vez: quedan coherentes", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 8)).estadia;
      const b = valor(await bloquear(hab, 5, 8)).bloqueo;
      const version = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia
        .version;
      const [l, r] = await Promise.all([
        casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id }),
        casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: version,
          habitacionId: hab,
          entrada: dia(5),
          salida: dia(9),
        }),
      ]);
      expect([l.ok, r.ok]).toEqual([true, true]);
      expect((await tramos(e.id)).join()).not.toContain("marcado");
      await invariantes(hab);
    });
  });

  describe("la base, salteando el código", () => {
    const enTransaccion = async (sentencias: () => Promise<unknown>): Promise<string> => {
      await dueno.query("begin");
      try {
        await sentencias();
        await dueno.query("commit");
        return "CONFIRMADO";
      } catch (e) {
        await dueno.query("rollback");
        return (e as { constraint?: string }).constraint ?? "sin restricción";
      }
    };
    const marcar = (
      estadiaId: string,
      hab: string,
      bloqueoId: string,
      desde: number,
      hasta: number,
    ) =>
      dueno.query(
        `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, estadia_id, bajo_bloqueo_id, creada_en)
         values ($1, $2, $3, daterange($4, $5), $6, $7, now())`,
        [m.empresa, m.sucursal, hab, dia(desde), dia(hasta), estadiaId, bloqueoId],
      );

    it("no se vende una noche bloqueada marcándola", async () => {
      const [hab, otraHab] = [await habitacion(), await habitacion()];
      const b = valor(await bloquear(hab, 5, 8)).bloqueo;
      const e = valor(await reservar(otraHab, 5, 8)).estadia;
      expect(await enTransaccion(() => marcar(e.id, hab, b.id, 5, 8))).toBe(
        "ocupacion_bajo_bloqueo_sin_noche_previa",
      );
    });

    it("dos reservas marcadas no comparten habitación y noche, y un bloqueo no lleva marca", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 8)).estadia;
      const b = valor(await bloquear(hab, 5, 8)).bloqueo;
      const otra = valor(await reservar(await habitacion(), 5, 8)).estadia;
      // La marcada de otra estadía sobre las mismas noches: la frena la segunda exclusión (se apaga el control de «ya la tenía» para llegar a ella).
      await dueno.query("alter table ocupacion_de_agenda disable trigger ocupacion_alta");
      try {
        expect(await enTransaccion(() => marcar(otra.id, hab, b.id, 6, 7))).toBe(
          "ocupacion_bajo_bloqueo_sin_superposicion",
        );
        expect(
          await enTransaccion(() =>
            dueno.query(
              `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, bajo_bloqueo_id, creada_en)
               values ($1, $2, $3, daterange($4, $5), $6, $6, now())`,
              [m.empresa, m.sucursal, hab, dia(20), dia(21), b.id],
            ),
          ),
        ).toBe("ocupacion_bajo_bloqueo_de_estadia_ck");
      } finally {
        await dueno.query("alter table ocupacion_de_agenda enable trigger ocupacion_alta");
      }
      expect(await tramos(e.id)).toEqual([`${rango(5, 8)} marcado`]);
      await invariantes(hab);
    });

    it("no se levanta un bloqueo sin desmarcar, ni queda una marca fuera de sus noches", async () => {
      const hab = await habitacion();
      valor(await reservar(hab, 5, 10));
      const b = valor(await bloquear(hab, 6, 8)).bloqueo;
      const resultado = await enTransaccion(async () => {
        // Se apaga el control de «quién levanta» (la base de prueba no firma contexto) para dejar solo la verificación de las marcas.
        await dueno.query("alter table bloqueo disable trigger bloqueo_cambio");
        await dueno.query(
          `update ocupacion_de_agenda set vigente = false, liberada_en = now(), motivo_de_liberacion = 'BLOQUEO_LEVANTADO' where bloqueo_id = $1 and vigente`,
          [b.id],
        );
        await dueno.query(
          `update bloqueo set levantado_desde = desde, levantado_por = creado_por, levantado_en = now() where id = $1`,
          [b.id],
        );
      });
      expect(resultado).toBe("ocupacion_bajo_bloqueo_cubierta");
      await invariantes(hab);
    });

    it("una marca que excede el bloqueo se rechaza al confirmar", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 10)).estadia;
      const b = valor(await bloquear(hab, 6, 8)).bloqueo;
      const resultado = await enTransaccion(async () => {
        const ahora = new Date().toISOString();
        await dueno.query(
          `update ocupacion_de_agenda set vigente = false, liberada_en = $2, motivo_de_liberacion = 'BLOQUEO_CARGADO' where estadia_id = $1 and vigente`,
          [e.id, ahora],
        );
        await dueno.query(
          `insert into ocupacion_de_agenda (empresa_id, sucursal_id, recurso_id, noches, estadia_id, bajo_bloqueo_id, creada_en)
           values ($1, $2, $3, daterange($4, $5), $6, $7, $8)`,
          [m.empresa, m.sucursal, hab, dia(5), dia(10), e.id, b.id, ahora],
        );
      });
      expect(resultado).toBe("ocupacion_bajo_bloqueo_cubierta");
      await invariantes(hab);
    });
  });

  describe("la reversión de 0314", () => {
    const sql = async (archivo: string) =>
      readFile(new URL(`../../migraciones/${archivo}`, import.meta.url), "utf8");

    it("frena si algo quedó marcado; sin nada marcado, sale y se vuelve a aplicar", async () => {
      const reversion = await sql("reversiones/0314_revertir_bloqueo_con_reservas.sql");
      const aplicar = async (d: pg.Client, texto: string) => {
        await d.query("begin");
        try {
          await d.query(texto);
          await d.query("commit");
        } catch (e) {
          await d.query("rollback");
          throw e;
        }
      };
      const hab = await habitacion();
      valor(await reservar(hab, 30, 33));
      valor(await bloquear(hab, 30, 33));
      await expect(aplicar(dueno, reversion)).rejects.toThrow(/no se revierte/);
      const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
      const d = new pg.Client({ connectionString: limpia.base.dueno });
      await d.connect();
      try {
        await aplicar(d, reversion);
        await expect(aplicar(d, reversion)).rejects.toThrow(/no está aplicada/);
        await aplicar(d, await sql("0314_bloqueo_con_reservas.sql"));
      } finally {
        await d.end();
        await limpia.destruir();
      }
    });
  });
});
