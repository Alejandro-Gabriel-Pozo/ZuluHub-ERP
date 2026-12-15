import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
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
  type TxDeReservasDePrueba,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La disponibilidad de Reservas («qué habitaciones hay libres por noche y por tipo») con una base real y los roles reales: el guard primero, la sucursal obligatoria y en el alcance, el
 * rango (noche de salida excluida, tope de 62), el bloqueo que cubre parte del rango, la habitación dada de baja o que todavía no empezó, el cambio de tipo, el aislamiento entre empresas,
 * que leer no escribe nada, y la lectura de UNA sola foto aunque otro actor bloquee a mitad de la lectura.
 * Previene: vender una habitación bloqueada, contar una habitación dada de baja, mostrar datos de otra empresa o una grilla que mezcla dos instantes (libre y bloqueada a la vez).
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

describe.skipIf(base === null)("reservas: disponibilidad", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let sucursalNorte: string;
  /** Un trabajo que corre justo antes de leer las ocupaciones (para meter un cambio de otro actor a mitad de la lectura). */
  const enMitadDeLaLectura: { trabajo: (() => Promise<void>) | null } = { trabajo: null };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8, (tx): TxDeReservasDePrueba => ({
      ...tx,
      disponibilidad: {
        ...tx.disponibilidad,
        ocupaciones: async (...argumentos) => {
          const trabajo = enMitadDeLaLectura.trabajo;
          enMitadDeLaLectura.trabajo = null;
          if (trabajo !== null) await trabajo();
          return tx.disponibilidad.ocupaciones(...argumentos);
        },
      },
    }));
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    sucursalNorte = (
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

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number(((await dueno.query<{ n: string }>(texto, parametros)).rows[0] as { n: string }).n);
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  const tipo = async (mundo: MundoDeReservas = m, sucursal = mundo.sucursal): Promise<string> =>
    valor(
      await casos.crearTipoDeHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
  const habitacion = async (
    tipoId: string,
    mundo: MundoDeReservas = m,
    sucursal = mundo.sucursal,
  ) =>
    valor(
      await casos.crearHabitacion(mundo.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Hab"),
        tipoId,
      }),
    ).habitacion;
  const bloquear = (hab: string, desde: string, hasta: string, mundo: MundoDeReservas = m) =>
    casos.crearBloqueo(mundo.ctx(), {
      id: id(),
      habitacionId: hab,
      desde,
      hasta,
      motivo: "Pintura",
    });
  const mirar = (
    desde: string,
    hasta: string,
    parcial: Partial<Parameters<typeof consultas.disponibilidad>[1]> = {},
    mundo: MundoDeReservas = m,
  ) =>
    consultas.disponibilidad(mundo.ctx(), {
      sucursalId: mundo.sucursal,
      desde,
      hasta,
      ...parcial,
    });
  const cupoDe = (
    r: Awaited<ReturnType<typeof mirar>>,
    tipoId: string,
  ): readonly number[] | undefined =>
    valor(r)
      .tipos.find((t) => t.tipo.id === tipoId)
      ?.porNoche.map((c) => c.libres);

  describe("el guard primero y el alcance", () => {
    it("el operador mira (habitaciones.ver); sin el módulo no mira nada", async () => {
      const t = await tipo();
      await habitacion(t);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const r = valor(
        await consultas.disponibilidad(operador(), {
          sucursalId: m.sucursal,
          desde: dia(1),
          hasta: dia(3),
        }),
      );
      expect(r.tipos.map((x) => x.tipo.id)).toContain(t);
      const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
      expect(error(await mirar(dia(1), dia(3), {}, sinModulo))).not.toBeNull();
    });

    it("sin sucursal, con una que no es un id o una que no es de su alcance: se rechaza (nunca «todas»)", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const sinSucursal = (await consultas.disponibilidad(m.ctx(), {
        desde: dia(1),
        hasta: dia(3),
      } as never)) as Resultado<unknown, string>;
      expect(error(sinSucursal)).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await mirar(dia(1), dia(3), { sucursalId: "no-es-un-id" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      expect(
        error(
          await consultas.disponibilidad(operador(), {
            sucursalId: sucursalNorte,
            desde: dia(1),
            hasta: dia(3),
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    });
  });

  describe("el rango", () => {
    it("rechaza lo que no es una fecha, el rango vacío o al revés y más de 62 noches; 62 entra", async () => {
      expect(error(await mirar("2027-02-30", dia(3)))).toBe("FECHA_INVALIDA");
      expect(error(await mirar(dia(1), "mañana"))).toBe("FECHA_INVALIDA");
      expect(error(await mirar(dia(3), dia(3)))).toBe("RANGO_DE_NOCHES_INVALIDO");
      expect(error(await mirar(dia(5), dia(3)))).toBe("RANGO_DE_NOCHES_INVALIDO");
      expect(error(await mirar(dia(0), dia(63)))).toBe("RANGO_DE_NOCHES_INVALIDO");
      expect(valor(await mirar(dia(0), dia(62))).noches).toHaveLength(62);
    });

    it("la noche de salida no cuenta: [desde, hasta)", async () => {
      const r = valor(await mirar(dia(2), dia(5)));
      expect(r.noches).toEqual([dia(2), dia(3), dia(4)]);
    });
  });

  describe("el cupo por tipo y por noche", () => {
    it("un bloqueo que cubre parte del rango saca esa habitación esas noches; la noche de salida del bloqueo vuelve a estar libre", async () => {
      const t = await tipo();
      const h1 = await habitacion(t);
      await habitacion(t);
      await habitacion(t);
      valor(await bloquear(h1.id, dia(5), dia(8)));
      const r = await mirar(dia(4), dia(10));
      // Noches: 4 (libre), 5, 6, 7 (bloqueada), 8, 9 (libre otra vez).
      expect(cupoDe(r, t)).toEqual([3, 2, 2, 2, 3, 3]);
      const tipoConCupo = valor(r).tipos.find((x) => x.tipo.id === t);
      expect(tipoConCupo?.porNoche.map((c) => c.bloqueadas)).toEqual([0, 1, 1, 1, 0, 0]);
      expect(tipoConCupo?.porNoche.map((c) => c.total)).toEqual([3, 3, 3, 3, 3, 3]);
      expect(tipoConCupo?.porNoche.map((c) => c.habilitadas)).toEqual([3, 2, 2, 2, 3, 3]);
      expect(tipoConCupo?.porNoche.map((c) => c.ocupadas)).toEqual([0, 0, 0, 0, 0, 0]);
      expect(tipoConCupo?.porNoche.map((c) => c.ocupacionPorcentaje)).toEqual([0, 0, 0, 0, 0, 0]);
      expect(valor(r).habitaciones).toBeNull();
    });

    it("un bloqueo levantado antes de empezar libera todas sus noches", async () => {
      const t = await tipo();
      const h = await habitacion(t);
      const b = valor(await bloquear(h.id, dia(5), dia(8))).bloqueo;
      expect(cupoDe(await mirar(dia(5), dia(8)), t)).toEqual([0, 0, 0]);
      valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id }));
      expect(cupoDe(await mirar(dia(5), dia(8)), t)).toEqual([1, 1, 1]);
    });

    it("una habitación dada de baja deja de contar desde su día de baja", async () => {
      const t = await tipo();
      await habitacion(t);
      const h2 = await habitacion(t);
      valor(
        await casos.darDeBajaHabitacion(m.ctx(), {
          habitacionId: h2.id,
          versionEsperada: h2.version,
          desde: dia(6),
        }),
      );
      expect(cupoDe(await mirar(dia(4), dia(9)), t)).toEqual([2, 2, 1, 1, 1]);
    });

    it("una habitación que empezó hoy no cuenta las noches anteriores", async () => {
      const t = await tipo();
      await habitacion(t);
      const r = await mirar(dia(-2), dia(2));
      expect(cupoDe(r, t)).toEqual([0, 0, 1, 1]);
      // Un tipo sin ninguna habitación en el rango no figura; con alguna noche sí.
      expect(valor(await mirar(dia(-5), dia(-3))).tipos.map((x) => x.tipo.id)).not.toContain(t);
    });

    it("una habitación que cambia de tipo cuenta para cada tipo en sus noches", async () => {
      const t1 = await tipo();
      const t2 = await tipo();
      const h = await habitacion(t1);
      valor(
        await casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId: t2,
          vigenteDesde: dia(3),
        }),
      );
      const r = await mirar(dia(1), dia(5));
      expect(
        valor(r)
          .tipos.find((x) => x.tipo.id === t1)
          ?.porNoche.map((c) => c.total),
      ).toEqual([1, 1, 0, 0]);
      expect(
        valor(r)
          .tipos.find((x) => x.tipo.id === t2)
          ?.porNoche.map((c) => c.total),
      ).toEqual([0, 0, 1, 1]);
    });
  });

  describe("las habitaciones de un tipo", () => {
    it("con un tipo pedido: solo ese tipo y cada habitación noche por noche (libre o bloqueada), por nombre", async () => {
      const t = await tipo();
      const otroTipo = await tipo();
      const h1 = await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("A-hab"),
        tipoId: t,
      });
      const h2 = await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("B-hab"),
        tipoId: t,
      });
      await habitacion(otroTipo);
      valor(await bloquear(valor(h2).habitacion.id, dia(2), dia(4)));
      const r = valor(await mirar(dia(1), dia(5), { tipoId: t }));
      expect(r.tipos.map((x) => x.tipo.id)).toEqual([t]);
      expect(r.habitaciones?.map((x) => x.id)).toEqual([
        valor(h1).habitacion.id,
        valor(h2).habitacion.id,
      ]);
      expect(r.habitaciones?.[0]?.porNoche).toEqual(["LIBRE", "LIBRE", "LIBRE", "LIBRE"]);
      expect(r.habitaciones?.[1]?.porNoche).toEqual(["LIBRE", "BLOQUEADA", "BLOQUEADA", "LIBRE"]);
    });

    it("una habitación que es de otro tipo en algunas noches figura solo en las del tipo pedido (las otras, null)", async () => {
      const t1 = await tipo();
      const t2 = await tipo();
      const h = await habitacion(t1);
      valor(
        await casos.moverHabitacionDeTipo(m.ctx(), {
          id: id(),
          habitacionId: h.id,
          tipoId: t2,
          vigenteDesde: dia(3),
        }),
      );
      const r1 = valor(await mirar(dia(1), dia(5), { tipoId: t1 }));
      expect(r1.habitaciones?.[0]?.porNoche).toEqual(["LIBRE", "LIBRE", null, null]);
      const r2 = valor(await mirar(dia(1), dia(5), { tipoId: t2 }));
      expect(r2.habitaciones?.[0]?.porNoche).toEqual([null, null, "LIBRE", "LIBRE"]);
    });

    it("un tipo que no existe, que no es un id o que es de otra sucursal o de otra empresa se rechaza", async () => {
      const deNorte = await tipo(m, sucursalNorte);
      const deOtra = await tipo(otra);
      expect(error(await mirar(dia(1), dia(3), { tipoId: id() }))).toBe("TIPO_NO_ENCONTRADO");
      expect(error(await mirar(dia(1), dia(3), { tipoId: "no-es-un-id" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      expect(error(await mirar(dia(1), dia(3), { tipoId: deNorte }))).toBe("TIPO_NO_ENCONTRADO");
      expect(error(await mirar(dia(1), dia(3), { tipoId: deOtra }))).toBe("TIPO_NO_ENCONTRADO");
    });
  });

  describe("aislamiento", () => {
    it("lo de otra sucursal y lo de otra empresa no aparece, ni pidiendo su sucursal", async () => {
      const mio = await tipo();
      await habitacion(mio);
      const deNorte = await tipo(m, sucursalNorte);
      await habitacion(deNorte, m, sucursalNorte);
      const ajeno = await tipo(otra);
      const hAjena = await habitacion(ajeno, otra);
      valor(await bloquear(hAjena.id, dia(2), dia(4), otra));
      const r = valor(await mirar(dia(1), dia(5)));
      const ids = r.tipos.map((x) => x.tipo.id);
      expect(ids).toContain(mio);
      expect(ids).not.toContain(deNorte);
      expect(ids).not.toContain(ajeno);
      // Pedir la sucursal de otra empresa con mi contexto no devuelve nada suyo.
      const intruso = valor(await mirar(dia(1), dia(5), { sucursalId: otra.sucursal }));
      expect(intruso.tipos).toEqual([]);
      // Y la otra empresa ve solo lo suyo, con su bloqueo.
      const lasuya = valor(await mirar(dia(1), dia(5), {}, otra));
      expect(lasuya.tipos.map((x) => x.tipo.id)).toEqual([ajeno]);
      expect(lasuya.tipos[0]?.porNoche.map((c) => c.libres)).toEqual([1, 0, 0, 1]);
    });
  });

  describe("idempotencia y una sola foto", () => {
    it("mirar dos veces da lo mismo y no escribe nada (ni ocupaciones ni auditoría)", async () => {
      const t = await tipo();
      const h = await habitacion(t);
      valor(await bloquear(h.id, dia(3), dia(5)));
      const cuentas = async () =>
        [
          await contar("select count(*) as n from ocupacion_de_agenda where empresa_id = $1", [
            m.empresa,
          ]),
          await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
            m.empresa,
          ]),
        ] as const;
      const antes = await cuentas();
      const a = await mirar(dia(1), dia(7), { tipoId: t });
      const b = await mirar(dia(1), dia(7), { tipoId: t });
      expect(b).toEqual(a);
      expect(await cuentas()).toEqual(antes);
    });

    it("un bloqueo cargado por otro actor a mitad de la lectura no se ve a medias: la lectura es una sola foto", async () => {
      const t = await tipo();
      const h = await habitacion(t);
      let cargado: Resultado<unknown, unknown> | null = null;
      enMitadDeLaLectura.trabajo = async () => {
        cargado = await bloquear(h.id, dia(2), dia(4));
      };
      const durante = await mirar(dia(1), dia(5), { tipoId: t });
      expect(cargado).not.toBeNull();
      expect(valor(cargado as unknown as Resultado<unknown, unknown>)).toBeDefined();
      // La lectura que ya estaba en marcha vio el instante anterior al bloqueo: todo libre, coherente entre el cupo y la habitación.
      expect(cupoDe(durante, t)).toEqual([1, 1, 1, 1]);
      expect(valor(durante).habitaciones?.[0]?.porNoche).toEqual([
        "LIBRE",
        "LIBRE",
        "LIBRE",
        "LIBRE",
      ]);
      // La siguiente lectura ya ve el bloqueo.
      expect(cupoDe(await mirar(dia(1), dia(5), { tipoId: t }), t)).toEqual([1, 0, 0, 1]);
    });

    it("con bloqueos y levantamientos a la vez, cada lectura es coherente: el cupo y la lista de habitaciones coinciden y el total no cambia", async () => {
      const t = await tipo();
      const habs = [await habitacion(t), await habitacion(t), await habitacion(t)];
      const escritores = habs.map(async (h) => {
        const b = valor(await bloquear(h.id, dia(2), dia(6))).bloqueo;
        return casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id });
      });
      const lectores = Array.from({ length: 12 }, () => mirar(dia(1), dia(7), { tipoId: t }));
      const lecturas = await Promise.all(lectores);
      await Promise.all(escritores);
      for (const lectura of lecturas) {
        const r = valor(lectura);
        const cupos = r.tipos[0]?.porNoche ?? [];
        expect(cupos.map((c) => c.total)).toEqual([3, 3, 3, 3, 3, 3]);
        cupos.forEach((c, i) => {
          const habitaciones = r.habitaciones ?? [];
          expect(habitaciones.filter((x) => x.porNoche[i] === "LIBRE")).toHaveLength(c.libres);
          expect(habitaciones.filter((x) => x.porNoche[i] === "BLOQUEADA")).toHaveLength(
            c.bloqueadas,
          );
        });
      }
    });
  });
});
