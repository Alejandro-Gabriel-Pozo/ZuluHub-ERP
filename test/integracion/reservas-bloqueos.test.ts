import { randomUUID } from "node:crypto";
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
  sumarPersonaDeReservas,
  type MundoDeReservas,
  type TxDeReservasDePrueba,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Bloqueos de habitación de Reservas (migración 0172) con una base real y los roles reales: el guard primero (el operador bloquea y no levanta), la validación, la idempotencia (clave y
 * contenido, `YA_ESTABA`), «levantar desde hoy» con las noches ya pasadas que quedan bloqueadas, el choque contra otra ocupación, la auditoría en la misma transacción, el aislamiento entre
 * empresas, el alcance de sucursales y la concurrencia con DOS actores a la vez.
 * Previene: dos cosas en la misma habitación la misma noche, un doble clic que carga dos bloqueos, un bloqueo sin su ocupación (o al revés) si algo falla a mitad, levantar un bloqueo
 * que reescribe lo ya pasado y datos de una empresa que se ven o se cambian desde otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

type Fila = Record<string, unknown>;
const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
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

describe.skipIf(base === null)("reservas: bloqueos", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let sucursalNorte: string;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8, (tx): TxDeReservasDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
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

  const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const auditorias = (mundo: MundoDeReservas, accion: string, entidadId?: string) =>
    contar(
      `select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2
         and ($3::text is null or entidad_id = $3)`,
      [mundo.empresa, accion, entidadId ?? null],
    );
  const ocupaciones = (bloqueoId: string, soloVigentes = true) =>
    filas<{ noches: string; vigente: boolean }>(
      `select noches::text as noches, vigente from ocupacion_de_agenda where bloqueo_id = $1
        ${soloVigentes ? "and vigente" : ""} order by lower(noches), vigente desc`,
      [bloqueoId],
    );
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

  /** Una habitación con su tipo, de la sucursal pedida. */
  const habitacion = async (
    mundo: MundoDeReservas = m,
    sucursal = mundo.sucursal,
  ): Promise<string> => {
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
  const bloquear = (
    hab: string,
    parcial: Partial<Parameters<typeof casos.crearBloqueo>[1]> = {},
    ctx: () => ReturnType<MundoDeReservas["ctx"]> = m.ctx,
  ) =>
    casos.crearBloqueo(ctx(), {
      id: id(),
      habitacionId: hab,
      desde: dia(5),
      hasta: dia(8),
      motivo: "Pintura",
      ...parcial,
    });
  /** El contexto de dentro de `dias` días: para levantar un bloqueo que ya empezó o que ya terminó (la carga no admite noches pasadas). */
  const dentroDe = (dias: number) => () =>
    m.ctx(new Date(ahoraDeLaCorrida().getTime() + dias * DIA_EN_MS));

  describe("el guard primero", () => {
    it("un operador bloquea y ve la lista, pero no levanta (SIN_PERMISO); sin ninguna acción no ve ni bloquea", async () => {
      const hab = await habitacion();
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const b = valor(await bloquear(hab, {}, operador)).bloqueo;
      expect(error(await casos.levantarBloqueo(operador(), { bloqueoId: b.id }))).toBe(
        "SIN_PERMISO",
      );
      expect(valor(await consultas.listarBloqueos(operador())).length).toBeGreaterThan(0);
      expect(await ocupaciones(b.id)).toHaveLength(1);
      // Una empresa sin el módulo en su plan: ni bloquea ni ve.
      const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
      expect(error(await bloquear(hab, {}, sinModulo.ctx))).not.toBeNull();
      expect(error(await consultas.listarBloqueos(sinModulo.ctx()))).not.toBeNull();
    });
  });

  describe("bloquear", () => {
    it("bloquea las noches [desde, hasta): una ocupación vigente con esas noches y una auditoría", async () => {
      const hab = await habitacion();
      const { bloqueo, yaExistia } = valor(
        await bloquear(hab, { desde: dia(5), hasta: dia(8), motivo: "  Arreglo de la ducha " }),
      );
      expect(yaExistia).toBe(false);
      expect(bloqueo).toMatchObject({
        habitacionId: hab,
        desde: dia(5),
        hasta: dia(8),
        motivo: "Arreglo de la ducha",
        levantadoDesde: null,
      });
      expect(await ocupaciones(bloqueo.id)).toEqual([
        { noches: `[${dia(5)},${dia(8)})`, vigente: true },
      ]);
      expect(await auditorias(m, "BLOQUEO_CREADO", bloqueo.id)).toBe(1);
    });

    it("lo que no está en la lista de permitido se rechaza y no escribe nada", async () => {
      const hab = await habitacion();
      const antes = await contar("select count(*) as n from bloqueo where empresa_id = $1", [
        m.empresa,
      ]);
      const casosMalos: [string, Partial<Parameters<typeof casos.crearBloqueo>[1]>][] = [
        ["IDENTIFICADOR_INVALIDO", { id: "no-es-un-id" }],
        ["IDENTIFICADOR_INVALIDO", { habitacionId: "no-es-un-id" }],
        ["MOTIVO_INVALIDO", { motivo: "" }],
        ["MOTIVO_INVALIDO", { motivo: "   " }],
        ["MOTIVO_INVALIDO", { motivo: "x".repeat(201) }],
        ["MOTIVO_INVALIDO", { motivo: "con\nsalto" }],
        ["MOTIVO_INVALIDO", { motivo: "<script>" }],
        ["FECHA_INVALIDA", { desde: "2026-02-30" }],
        ["FECHA_INVALIDA", { hasta: "mañana" }],
        ["RANGO_DE_NOCHES_INVALIDO", { desde: dia(5), hasta: dia(5) }],
        ["RANGO_DE_NOCHES_INVALIDO", { desde: dia(8), hasta: dia(5) }],
        ["RANGO_DE_NOCHES_INVALIDO", { desde: dia(5), hasta: dia(5 + 367) }],
        ["FECHA_EN_EL_PASADO", { desde: dia(-1), hasta: dia(2) }],
      ];
      for (const [esperado, parcial] of casosMalos) {
        expect(error(await bloquear(hab, parcial)), JSON.stringify(parcial)).toBe(esperado);
      }
      expect(
        await contar("select count(*) as n from bloqueo where empresa_id = $1", [m.empresa]),
      ).toBe(antes);
    });

    it("se puede bloquear desde hoy y por 366 noches; la noche de «hasta» queda libre para otro bloqueo", async () => {
      const hab = await habitacion();
      valor(await bloquear(hab, { desde: dia(0), hasta: dia(1) }));
      valor(await bloquear(hab, { desde: dia(1), hasta: dia(367) }));
      expect(error(await bloquear(hab, { desde: dia(367), hasta: dia(368) }))).toBeNull();
    });

    it("bloquear dos veces con el mismo id deja un solo bloqueo, una ocupación y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const hab = await habitacion();
      const pedido = {
        id: id(),
        habitacionId: hab,
        desde: dia(10),
        hasta: dia(12),
        motivo: "Pintura",
      };
      const primero = valor(await casos.crearBloqueo(m.ctx(), pedido));
      const segundo = valor(await casos.crearBloqueo(m.ctx(), pedido));
      expect(primero.yaExistia).toBe(false);
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.bloqueo.id).toBe(pedido.id);
      expect(await contar("select count(*) as n from bloqueo where id = $1", [pedido.id])).toBe(1);
      expect(await ocupaciones(pedido.id, false)).toHaveLength(1);
      expect(await auditorias(m, "BLOQUEO_CREADO", pedido.id)).toBe(1);
      for (const otro of [
        { motivo: "Otro motivo" },
        { hasta: dia(13) },
        { desde: dia(9) },
        { habitacionId: await habitacion() },
      ]) {
        expect(
          error(await casos.crearBloqueo(m.ctx(), { ...pedido, ...otro })),
          JSON.stringify(otro),
        ).toBe("CLAVE_REUTILIZADA");
      }
      expect(await auditorias(m, "BLOQUEO_CREADO", pedido.id)).toBe(1);
    });

    it("dos pedidos a la vez con el mismo id (doble clic) dejan un solo bloqueo y los dos reciben el bloqueo", async () => {
      const hab = await habitacion();
      const pedido = {
        id: id(),
        habitacionId: hab,
        desde: dia(20),
        hasta: dia(22),
        motivo: "Pintura",
      };
      const [a, b] = await Promise.all([
        casos.crearBloqueo(m.ctx(), pedido),
        casos.crearBloqueo(m.ctx(), pedido),
      ]);
      expect(valor(a).bloqueo.id).toBe(pedido.id);
      expect(valor(b).bloqueo.id).toBe(pedido.id);
      expect([valor(a).yaExistia, valor(b).yaExistia].sort()).toEqual([false, true]);
      expect(await ocupaciones(pedido.id, false)).toHaveLength(1);
      expect(await auditorias(m, "BLOQUEO_CREADO", pedido.id)).toBe(1);
    });

    it("una habitación ocupada esas noches no se bloquea (RECURSO_OCUPADO) y no queda nada a medias; la contigua sí", async () => {
      const hab = await habitacion();
      valor(await bloquear(hab, { desde: dia(5), hasta: dia(8) }));
      const antes = await contar("select count(*) as n from bloqueo where recurso_id = $1", [hab]);
      const choques: [string, string][] = [
        [dia(5), dia(8)],
        [dia(7), dia(9)],
        [dia(4), dia(6)],
        [dia(1), dia(30)],
      ];
      for (const [desde, hasta] of choques) {
        const pedido = id();
        expect(error(await bloquear(hab, { id: pedido, desde, hasta })), `${desde} ${hasta}`).toBe(
          "RECURSO_OCUPADO",
        );
        expect(await contar("select count(*) as n from bloqueo where id = $1", [pedido])).toBe(0);
        expect(await auditorias(m, "BLOQUEO_CREADO", pedido)).toBe(0);
      }
      expect(await contar("select count(*) as n from bloqueo where recurso_id = $1", [hab])).toBe(
        antes,
      );
      valor(await bloquear(hab, { desde: dia(8), hasta: dia(9) }));
      valor(await bloquear(hab, { desde: dia(3), hasta: dia(5) }));
    });

    it("dos bloqueos distintos a la vez sobre las mismas noches: entra uno y el otro recibe RECURSO_OCUPADO", async () => {
      const hab = await habitacion();
      const [a, b] = await Promise.all([
        bloquear(hab, { desde: dia(40), hasta: dia(44) }),
        bloquear(hab, { desde: dia(42), hasta: dia(46) }),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["RECURSO_OCUPADO", null].sort());
      expect(
        await contar(
          "select count(*) as n from ocupacion_de_agenda where recurso_id = $1 and vigente",
          [hab],
        ),
      ).toBe(1);
      expect(await contar("select count(*) as n from bloqueo where recurso_id = $1", [hab])).toBe(
        1,
      );
    });

    it("dos habitaciones distintas a la vez no se estorban", async () => {
      const [h1, h2] = [await habitacion(), await habitacion()];
      const [a, b] = await Promise.all([
        bloquear(h1, { desde: dia(40), hasta: dia(44) }),
        bloquear(h2, { desde: dia(40), hasta: dia(44) }),
      ]);
      expect([error(a), error(b)]).toEqual([null, null]);
    });

    it("una habitación dada de baja a esas noches no se bloquea; con la baja más adelante, las noches anteriores sí", async () => {
      const hab = await habitacion();
      const h = (
        await filas<{ version: number }>("select version from recurso where id = $1", [hab])
      )[0];
      valor(
        await casos.darDeBajaHabitacion(m.ctx(), {
          habitacionId: hab,
          versionEsperada: h?.version ?? 0,
          desde: dia(10),
        }),
      );
      expect(error(await bloquear(hab, { desde: dia(10), hasta: dia(12) }))).toBe(
        "HABITACION_DADA_DE_BAJA",
      );
      expect(error(await bloquear(hab, { desde: dia(11), hasta: dia(12) }))).toBe(
        "HABITACION_DADA_DE_BAJA",
      );
      valor(await bloquear(hab, { desde: dia(6), hasta: dia(9) }));
    });

    it("una habitación que no existe, de otra empresa o de una sucursal fuera del alcance no se bloquea", async () => {
      expect(error(await bloquear(id()))).toBe("HABITACION_NO_ENCONTRADA");
      const ajena = await habitacion(otra);
      expect(error(await bloquear(ajena))).toBe("HABITACION_NO_ENCONTRADA");
      expect(await contar("select count(*) as n from bloqueo where recurso_id = $1", [ajena])).toBe(
        0,
      );
      const norte = await habitacion(m, sucursalNorte);
      const operadorDelCentro = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await bloquear(norte, {}, operadorDelCentro))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(await contar("select count(*) as n from bloqueo where recurso_id = $1", [norte])).toBe(
        0,
      );
    });

    it("si falla la auditoría no queda ni el bloqueo ni su ocupación (todo o nada)", async () => {
      const hab = await habitacion();
      fallos.auditoria = true;
      try {
        await expect(bloquear(hab)).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(await contar("select count(*) as n from bloqueo where recurso_id = $1", [hab])).toBe(
        0,
      );
      expect(
        await contar("select count(*) as n from ocupacion_de_agenda where recurso_id = $1", [hab]),
      ).toBe(0);
      valor(await bloquear(hab));
    });
  });

  describe("levantar", () => {
    it("un bloqueo que todavía no empezó se levanta entero: libera la ocupación, anota quién y desde cuándo y deja las mismas noches libres", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab, { desde: dia(5), hasta: dia(8) })).bloqueo;
      const salida = valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: b.id }));
      expect(salida.yaEstaba).toBe(false);
      expect(salida.bloqueo).toMatchObject({ levantadoDesde: dia(5), levantadoPor: m.persona });
      expect(await ocupaciones(b.id)).toEqual([]);
      expect(await ocupaciones(b.id, false)).toEqual([
        { noches: `[${dia(5)},${dia(8)})`, vigente: false },
      ]);
      expect(await auditorias(m, "BLOQUEO_LEVANTADO", b.id)).toBe(1);
      valor(await bloquear(hab, { desde: dia(5), hasta: dia(8) }));
    });

    it("uno en curso se levanta desde hoy: las noches ya pasadas siguen bloqueadas y las que faltan quedan libres", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab, { desde: dia(5), hasta: dia(12) })).bloqueo;
      // Dentro de 7 días el bloqueo está en curso: ya pasaron las noches del 5 y del 6.
      const salida = valor(await casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id }));
      expect(salida.bloqueo.levantadoDesde).toBe(dia(7));
      expect(await ocupaciones(b.id)).toEqual([{ noches: `[${dia(5)},${dia(7)})`, vigente: true }]);
      // Lo que falta (desde ese día en adelante) se puede volver a ocupar.
      valor(await bloquear(hab, { desde: dia(7), hasta: dia(9) }, dentroDe(7)));
      expect(await ocupaciones(b.id, false)).toHaveLength(2);
    });

    it("un bloqueo que ya terminó no tiene qué levantar (BLOQUEO_TERMINADO) y no escribe", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab, { desde: dia(5), hasta: dia(8) })).bloqueo;
      expect(error(await casos.levantarBloqueo(dentroDe(10)(), { bloqueoId: b.id }))).toBe(
        "BLOQUEO_TERMINADO",
      );
      expect(await auditorias(m, "BLOQUEO_LEVANTADO", b.id)).toBe(0);
      expect(
        (await filas("select levantado_desde from bloqueo where id = $1", [b.id]))[0]?.[
          "levantado_desde"
        ],
      ).toBeNull();
      expect(await ocupaciones(b.id)).toHaveLength(1);
    });

    it("levantar un bloqueo dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab, { desde: dia(5), hasta: dia(12) })).bloqueo;
      const primera = valor(await casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id }));
      const segunda = valor(await casos.levantarBloqueo(dentroDe(8)(), { bloqueoId: b.id }));
      expect(primera.yaEstaba).toBe(false);
      expect(segunda.yaEstaba).toBe(true);
      expect(segunda.bloqueo.version).toBe(primera.bloqueo.version);
      expect(segunda.bloqueo.levantadoDesde).toBe(dia(7));
      expect(await ocupaciones(b.id, false)).toHaveLength(2);
      expect(await auditorias(m, "BLOQUEO_LEVANTADO", b.id)).toBe(1);
    });

    it("dos levantamientos a la vez: uno levanta y el otro ve que ya estaba (una sola auditoría, ocupaciones coherentes)", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab, { desde: dia(5), hasta: dia(12) })).bloqueo;
      const [x, y] = await Promise.all([
        casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id }),
        casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id }),
      ]);
      expect([valor(x).yaEstaba, valor(y).yaEstaba].sort()).toEqual([false, true]);
      expect(await auditorias(m, "BLOQUEO_LEVANTADO", b.id)).toBe(1);
      expect(await ocupaciones(b.id)).toEqual([{ noches: `[${dia(5)},${dia(7)})`, vigente: true }]);
    });

    it("lo que no existe, es de otra empresa o está fuera del alcance no se levanta", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab)).bloqueo;
      expect(error(await casos.levantarBloqueo(m.ctx(), { bloqueoId: id() }))).toBe(
        "BLOQUEO_NO_ENCONTRADO",
      );
      expect(error(await casos.levantarBloqueo(m.ctx(), { bloqueoId: "no-es-un-id" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      expect(error(await casos.levantarBloqueo(otra.ctx(), { bloqueoId: b.id }))).toBe(
        "BLOQUEO_NO_ENCONTRADO",
      );
      const norte = await habitacion(m, sucursalNorte);
      const bn = valor(await bloquear(norte)).bloqueo;
      const encargado = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
      expect(error(await casos.levantarBloqueo(encargado(), { bloqueoId: bn.id }))).toBeNull();
      expect(await ocupaciones(b.id)).toHaveLength(1);
    });

    it("si falla la auditoría el bloqueo sigue como estaba (todo o nada)", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab, { desde: dia(5), hasta: dia(12) })).bloqueo;
      fallos.auditoria = true;
      try {
        await expect(casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id })).rejects.toThrow(
          "falla de la auditoría",
        );
      } finally {
        fallos.auditoria = false;
      }
      expect(
        (await filas("select levantado_desde from bloqueo where id = $1", [b.id]))[0]?.[
          "levantado_desde"
        ],
      ).toBeNull();
      expect(await ocupaciones(b.id)).toEqual([
        { noches: `[${dia(5)},${dia(12)})`, vigente: true },
      ]);
      valor(await casos.levantarBloqueo(dentroDe(7)(), { bloqueoId: b.id }));
    });
  });

  describe("la lista", () => {
    it("muestra los vigentes con su habitación, ordenados; los levantados solo si se piden y los que ya terminaron, nunca", async () => {
      const mundo = await crearMundoDeReservas(entornoBase, dueno);
      const hab = await habitacion(mundo);
      const ctx = mundo.ctx;
      const crear = (parcial: Partial<Parameters<typeof casos.crearBloqueo>[1]>) =>
        casos.crearBloqueo(ctx(), {
          id: id(),
          habitacionId: hab,
          desde: dia(5),
          hasta: dia(8),
          motivo: "Pintura",
          ...parcial,
        });
      const tardio = valor(
        await crear({ desde: dia(20), hasta: dia(22), motivo: "Alfombra" }),
      ).bloqueo;
      const temprano = valor(await crear({ desde: dia(5), hasta: dia(8) })).bloqueo;
      const levantado = valor(
        await crear({ desde: dia(10), hasta: dia(12), motivo: "Ducha" }),
      ).bloqueo;
      valor(await casos.levantarBloqueo(ctx(), { bloqueoId: levantado.id }));
      const corto = valor(await crear({ desde: dia(1), hasta: dia(3) })).bloqueo;

      const vigentes = valor(await consultas.listarBloqueos(ctx()));
      expect(vigentes.map((f) => f.bloqueo.id)).toEqual([corto.id, temprano.id, tardio.id]);
      expect(vigentes[1]).toMatchObject({ estado: "VIGENTE", noches: 3 });
      expect(vigentes[1]?.bloqueo.habitacion).toBeTruthy();
      const todos = valor(await consultas.listarBloqueos(ctx(), { incluirLevantados: true }));
      expect(todos.map((f) => [f.bloqueo.id, f.estado])).toEqual([
        [corto.id, "VIGENTE"],
        [temprano.id, "VIGENTE"],
        [levantado.id, "LEVANTADO"],
        [tardio.id, "VIGENTE"],
      ]);
      // Dentro de 5 días el bloqueo corto ya terminó: no figura, ni siquiera pidiendo los levantados.
      const futuro = () => mundo.ctx(new Date(ahoraDeLaCorrida().getTime() + 5 * DIA_EN_MS));
      const despues = valor(await consultas.listarBloqueos(futuro(), { incluirLevantados: true }));
      expect(despues.map((f) => f.bloqueo.id)).toEqual([temprano.id, levantado.id, tardio.id]);
    });

    it("solo ve lo de su empresa y lo de su alcance; un filtro mal formado o una sucursal ajena se rechazan", async () => {
      const hab = await habitacion();
      const b = valor(await bloquear(hab)).bloqueo;
      const deOtra = valor(await consultas.listarBloqueos(otra.ctx(), { incluirLevantados: true }));
      expect(deOtra.map((f) => f.bloqueo.id)).not.toContain(b.id);
      const propios = valor(await consultas.listarBloqueos(m.ctx(), { sucursalId: m.sucursal }));
      expect(propios.map((f) => f.bloqueo.id)).toContain(b.id);
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await consultas.listarBloqueos(operador(), { sucursalId: sucursalNorte }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      const norte = await habitacion(m, sucursalNorte);
      const bn = valor(await bloquear(norte)).bloqueo;
      const delOperador = valor(await consultas.listarBloqueos(operador()));
      expect(delOperador.map((f) => f.bloqueo.id)).toContain(b.id);
      expect(delOperador.map((f) => f.bloqueo.id)).not.toContain(bn.id);
      expect(
        error(
          await consultas.listarBloqueos(m.ctx(), {
            incluirLevantados: "si" as unknown as boolean,
          }),
        ),
      ).toBe("FILTRO_INVALIDO");
      expect(error(await consultas.listarBloqueos(m.ctx(), { sucursalId: "x" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
    });
  });
});
