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
import { personaConRolPropio } from "./roles-propios-apoyo";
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

  describe("con hora o sin fin (0367)", () => {
    /** El contexto del día `n` a la hora de pared `hhmm` de Argentina. */
    const alas = (n: number, hhmm: string) => () => m.ctx(new Date(`${dia(n)}T${hhmm}:00-03:00`));
    const porHora = (
      hab: string,
      desde: number,
      horaDesde: string,
      hasta: number,
      horaHasta: string,
      parcial: Partial<Parameters<typeof casos.crearBloqueo>[1]> = {},
    ) => bloquear(hab, { desde: dia(desde), horaDesde, hasta: dia(hasta), horaHasta, ...parcial });
    const sinFin = (hab: string, desde: number, horaDesde?: string, clave = id()) =>
      casos.crearBloqueo(m.ctx(), {
        id: clave,
        habitacionId: hab,
        desde: dia(desde),
        horaDesde,
        sinFin: true,
        motivo: "Obra",
      });
    const reservar = (hab: string, desde: number, hasta: number, ctx = m.ctx) =>
      casos.crearEstadia(ctx(), {
        id: id(),
        habitacionId: hab,
        entrada: dia(desde),
        salida: dia(hasta),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      });
    const enLaLista = async (bloqueoId: string, ctx = m.ctx) =>
      valor(await consultas.listarBloqueos(ctx())).some((f) => f.bloqueo.id === bloqueoId);
    const cuantos = (hab: string) =>
      contar("select count(*) as n from bloqueo where recurso_id = $1", [hab]);

    it("un arreglo de 6 horas no saca ninguna noche, figura en la lista hasta que termina y se levanta mientras dura", async () => {
      const hab = await habitacion();
      const b = valor(await porHora(hab, 2, "10:00", 2, "16:00")).bloqueo;
      expect(b).toMatchObject({ horaDesde: "10:00", horaHasta: "16:00", sinFin: false });
      expect(await ocupaciones(b.id, false)).toEqual([]);
      // La noche se vende igual: la reserva entra sin aceptar nada.
      valor(await reservar(hab, 2, 3));
      expect(await enLaLista(b.id, alas(2, "15:59"))).toBe(true);
      expect(await enLaLista(b.id, alas(2, "16:00"))).toBe(false);
      expect(error(await casos.levantarBloqueo(alas(2, "16:00")(), { bloqueoId: b.id }))).toBe(
        "BLOQUEO_TERMINADO",
      );
      const levantado = valor(await casos.levantarBloqueo(alas(2, "12:00")(), { bloqueoId: b.id }));
      expect(levantado).toMatchObject({ yaEstaba: false, bloqueo: { levantadoDesde: dia(2) } });
      expect(await auditorias(m, "BLOQUEO_LEVANTADO", b.id)).toBe(1);
    });

    it("al cruzar la medianoche saca la noche del día en que empieza", async () => {
      const hab = await habitacion();
      const b = valor(await porHora(hab, 3, "22:00", 4, "04:00")).bloqueo;
      expect(await ocupaciones(b.id)).toEqual([{ noches: `[${dia(3)},${dia(4)})`, vigente: true }]);
      expect(error(await reservar(hab, 3, 4))).toBe("RECURSO_OCUPADO");
      valor(await reservar(hab, 4, 5));
    });

    it("sin fin saca todas las noches hasta que alguien lo levanta", async () => {
      const hab = await habitacion();
      const b = valor(await sinFin(hab, 2, "09:00")).bloqueo;
      expect(b).toMatchObject({ hasta: "2200-12-31", horaDesde: "09:00", sinFin: true });
      expect(await enLaLista(b.id, alas(500, "00:00"))).toBe(true);
      expect(error(await reservar(hab, 400, 402))).toBe("RECURSO_OCUPADO");
      valor(await casos.levantarBloqueo(alas(5, "10:00")(), { bloqueoId: b.id }));
      expect(await ocupaciones(b.id)).toEqual([{ noches: `[${dia(2)},${dia(5)})`, vigente: true }]);
      valor(await reservar(hab, 400, 402));
    });

    it("con reservas en las noches, el sin fin pide aceptarlas como cualquier bloqueo", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 5, 7)).estadia;
      expect(error(await sinFin(hab, 2))).toBe("RECURSO_OCUPADO");
      valor(
        await casos.crearBloqueo(m.ctx(), {
          id: id(),
          habitacionId: hab,
          desde: dia(2),
          sinFin: true,
          motivo: "Obra",
          reservasAceptadas: [e.id],
        }),
      );
      expect(
        valor(await consultas.listarParaResolver(m.ctx(), { sucursalId: m.sucursal })).some(
          (f) => f.estadiaId === e.id,
        ),
      ).toBe(true);
    });

    it("una franja que empieza justo cuando termina otra entra; pisada por un minuto, no", async () => {
      const hab = await habitacion();
      valor(await porHora(hab, 2, "10:00", 2, "16:00"));
      valor(await porHora(hab, 2, "16:00", 2, "18:00"));
      expect(error(await porHora(hab, 2, "15:59", 2, "16:30"))).toBe("RECURSO_OCUPADO");
      expect(error(await sinFin(hab, 2, "17:00"))).toBe("RECURSO_OCUPADO");
      expect(await cuantos(hab)).toBe(2);
    });

    it("rechaza lo que no es una de las tres formas y lo que ya terminó, sin escribir", async () => {
      const hab = await habitacion();
      const ahora = alas(1, "12:00");
      const casosMalos: [string, Partial<Parameters<typeof casos.crearBloqueo>[1]>][] = [
        ["HORA_INVALIDA", { horaDesde: "10:00" }],
        ["HORA_INVALIDA", { horaDesde: "25:00", horaHasta: "26:00" }],
        ["RANGO_DE_NOCHES_INVALIDO", { hasta: dia(2), horaDesde: "16:00", horaHasta: "10:00" }],
        ["RANGO_DE_NOCHES_INVALIDO", { sinFin: true, hasta: dia(9) }],
        [
          "FECHA_EN_EL_PASADO",
          { desde: dia(1), hasta: dia(1), horaDesde: "08:00", horaHasta: "12:00" },
        ],
      ];
      for (const [esperado, parcial] of casosMalos) {
        const r = await casos.crearBloqueo(ahora(), {
          id: id(),
          habitacionId: hab,
          desde: dia(2),
          hasta: parcial.sinFin === true ? undefined : dia(2),
          motivo: "Pintura",
          ...parcial,
        });
        expect(error(r), JSON.stringify(parcial)).toBe(esperado);
      }
      expect(await cuantos(hab)).toBe(0);
    });

    it("repetir el mismo pedido devuelve el ya cargado; el mismo id con otra hora o sin fin es CLAVE_REUTILIZADA", async () => {
      const hab = await habitacion();
      const clave = id();
      const pedido = () => porHora(hab, 2, "10:00", 2, "16:00", { id: clave });
      expect(valor(await pedido()).yaExistia).toBe(false);
      expect(valor(await pedido()).yaExistia).toBe(true);
      expect(error(await porHora(hab, 2, "10:00", 2, "17:00", { id: clave }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(error(await sinFin(hab, 2, "10:00", clave))).toBe("CLAVE_REUTILIZADA");
      expect(await cuantos(hab)).toBe(1);
      expect(await auditorias(m, "BLOQUEO_CREADO", clave)).toBe(1);
    });

    it("dos franjas pisadas a la vez: entra una sola", async () => {
      const hab = await habitacion();
      const [a, b] = await Promise.all([
        porHora(hab, 2, "10:00", 2, "16:00"),
        porHora(hab, 2, "12:00", 2, "18:00"),
      ]);
      expect([error(a), error(b)].sort()).toEqual(["RECURSO_OCUPADO", null]);
      expect(await cuantos(hab)).toBe(1);
    });

    it("sin fin contra una reserva nueva a la vez: queda una sola de las dos", async () => {
      const hab = await habitacion();
      const [bloqueo, reserva] = await Promise.all([sinFin(hab, 2), reservar(hab, 5, 7)]);
      expect([error(bloqueo), error(reserva)].sort()).toEqual(["RECURSO_OCUPADO", null]);
    });

    it("sin fin contra reprogramar a la vez: la reserva no termina en las noches bloqueadas sin haber sido aceptada", async () => {
      const desde = await habitacion();
      const hacia = await habitacion();
      const e = valor(await reservar(desde, 5, 7)).estadia;
      const [bloqueo, cambio] = await Promise.all([
        sinFin(hacia, 2),
        casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: e.version,
          habitacionId: hacia,
          entrada: dia(5),
          salida: dia(7),
        }),
      ]);
      expect([error(bloqueo), error(cambio)].sort()).toEqual(["RECURSO_OCUPADO", null]);
    });

    it("levantar el mismo dos veces a la vez: uno levanta y el otro ve que ya estaba", async () => {
      const hab = await habitacion();
      const b = valor(await porHora(hab, 2, "10:00", 2, "16:00")).bloqueo;
      const levantar = () => casos.levantarBloqueo(alas(2, "12:00")(), { bloqueoId: b.id });
      const dos = await Promise.all([levantar(), levantar()]);
      expect(dos.map((r) => valor(r).yaEstaba).sort()).toEqual([false, true]);
      expect(await auditorias(m, "BLOQUEO_LEVANTADO", b.id)).toBe(1);
    });

    it("mientras dura no se registra la entrada (a las 15:59); al terminar (16:00), sí", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 2, 4)).estadia;
      valor(await porHora(hab, 2, "10:00", 2, "16:00", { reservasAceptadas: [e.id] }));
      const entrar = (hora: string) => casos.registrarEntrada(alas(2, hora)(), { estadiaId: e.id });
      expect(error(await entrar("15:59"))).toBe("HABITACION_BLOQUEADA");
      expect((await filas("select estado from estadia where id = $1", [e.id]))[0]?.["estado"]).toBe(
        "CONFIRMADA",
      );
      expect(valor(await entrar("16:00")).yaEstaba).toBe(false);
    });

    it("bloquear y registrar la entrada a la vez: o entra antes del bloqueo o se la rechaza", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 1, 3)).estadia;
      const ahora = alas(1, "12:00");
      const [bloqueo, entrada] = await Promise.all([
        casos.crearBloqueo(ahora(), {
          id: id(),
          habitacionId: hab,
          desde: dia(1),
          hasta: dia(1),
          horaDesde: "11:00",
          horaHasta: "18:00",
          motivo: "Arreglo",
          reservasAceptadas: [e.id],
        }),
        casos.registrarEntrada(ahora(), { estadiaId: e.id }),
      ]);
      valor(bloqueo);
      expect([null, "HABITACION_BLOQUEADA"]).toContain(error(entrada));
      expect((await filas("select estado from estadia where id = $1", [e.id]))[0]?.["estado"]).toBe(
        entrada.ok ? "EN_CASA" : "CONFIRMADA",
      );
    });

    it("no se muda a un huésped que está adentro a una habitación bloqueada a esa hora", async () => {
      const suya = await habitacion();
      const otraHab = await habitacion();
      const e = valor(await reservar(suya, 1, 4)).estadia;
      const ahora = alas(1, "12:00");
      valor(await casos.registrarEntrada(ahora(), { estadiaId: e.id }));
      valor(
        await casos.crearBloqueo(ahora(), {
          id: id(),
          habitacionId: otraHab,
          desde: dia(1),
          hasta: dia(1),
          horaDesde: "11:00",
          horaHasta: "18:00",
          motivo: "Arreglo",
        }),
      );
      const actual = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
      const mudar = (hora: string) =>
        casos.reprogramarEstadia(alas(1, hora)(), {
          estadiaId: e.id,
          versionEsperada: actual.version,
          habitacionId: otraHab,
          entrada: dia(1),
          salida: dia(4),
        });
      expect(error(await mudar("12:00"))).toBe("HABITACION_BLOQUEADA");
      valor(await mudar("18:00"));
    });

    it("sobre alguien que está o llega en esas horas pide «bloquear igual»; si ya se fue a esa hora, no", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 2, 4)).estadia;
      // Llega a las 14:00: de 10 a 16 la pisa, sin sacarle ninguna noche.
      expect(error(await porHora(hab, 2, "10:00", 2, "16:00"))).toBe("RECURSO_OCUPADO");
      expect(await cuantos(hab)).toBe(0);
      // Antes de que llegue, o después de que se fue (10:00), no hay a quién avisar.
      valor(await porHora(hab, 2, "08:00", 2, "14:00"));
      valor(await porHora(hab, 4, "10:00", 4, "12:00"));
      const b = valor(
        await porHora(hab, 2, "14:00", 2, "16:00", { reservasAceptadas: [e.id] }),
      ).bloqueo;
      // No saca noches: la reserva queda como estaba.
      expect(await ocupaciones(b.id, false)).toEqual([]);
      expect((await filas("select estado from estadia where id = $1", [e.id]))[0]?.["estado"]).toBe(
        "CONFIRMADA",
      );
    });

    it("levantarlo habilita la habitación en el momento: la entrada entra enseguida", async () => {
      const hab = await habitacion();
      const e = valor(await reservar(hab, 1, 3)).estadia;
      const b = valor(
        await porHora(hab, 1, "10:00", 1, "18:00", { reservasAceptadas: [e.id] }),
      ).bloqueo;
      const ahora = alas(1, "12:00");
      expect(error(await casos.registrarEntrada(ahora(), { estadiaId: e.id }))).toBe(
        "HABITACION_BLOQUEADA",
      );
      valor(await casos.levantarBloqueo(ahora(), { bloqueoId: b.id }));
      expect(valor(await casos.registrarEntrada(ahora(), { estadiaId: e.id })).yaEstaba).toBe(
        false,
      );
    });

    it("uno de varios días con hora, levantado a mitad, libera las noches que faltan", async () => {
      const hab = await habitacion();
      const b = valor(await porHora(hab, 2, "10:00", 6, "16:00")).bloqueo;
      valor(await casos.levantarBloqueo(alas(4, "09:00")(), { bloqueoId: b.id }));
      expect(await ocupaciones(b.id)).toEqual([{ noches: `[${dia(2)},${dia(4)})`, vigente: true }]);
      valor(await reservar(hab, 4, 6));
    });

    it("los que terminaron solos se piden aparte y figuran 24 horas: no los levantados, ni los sin fin, ni los de otra empresa o sucursal", async () => {
      const hab = await habitacion();
      const norte = await habitacion(m, sucursalNorte);
      const terminadoSolo = valor(await porHora(hab, 2, "10:00", 2, "16:00")).bloqueo;
      const levantado = valor(await porHora(hab, 2, "16:00", 2, "18:00")).bloqueo;
      const deNorte = valor(await porHora(norte, 2, "10:00", 2, "16:00")).bloqueo;
      const sinFinal = valor(await sinFin(await habitacion(), 2)).bloqueo;
      valor(await casos.levantarBloqueo(alas(2, "17:00")(), { bloqueoId: levantado.id }));
      const estados = async (ctx: () => ReturnType<MundoDeReservas["ctx"]>, sucursalId?: string) =>
        new Map(
          valor(await consultas.listarBloqueos(ctx(), { incluirTerminados: true, sucursalId })).map(
            (f) => [f.bloqueo.id, f.estado],
          ),
        );
      const antes = await estados(alas(2, "15:59"));
      expect(antes.get(terminadoSolo.id)).toBe("VIGENTE");
      const alTerminar = await estados(alas(2, "17:30"));
      expect(alTerminar.get(terminadoSolo.id)).toBe("TERMINADO");
      expect(alTerminar.has(levantado.id)).toBe(false);
      expect(alTerminar.get(sinFinal.id)).toBe("VIGENTE");
      expect((await estados(alas(3, "15:59"))).has(terminadoSolo.id)).toBe(true);
      expect((await estados(alas(3, "16:00"))).has(terminadoSolo.id)).toBe(false);
      // Sin pedirlos, la lista es la de siempre.
      expect(await enLaLista(terminadoSolo.id, alas(2, "17:30"))).toBe(false);
      expect((await estados(alas(2, "17:30"), m.sucursal)).has(deNorte.id)).toBe(false);
      expect((await estados(alas(2, "17:30"), sucursalNorte)).get(deNorte.id)).toBe("TERMINADO");
      expect(
        valor(await consultas.listarBloqueos(otra.ctx(), { incluirTerminados: true })).map(
          (f) => f.bloqueo.id,
        ),
      ).not.toContain(terminadoSolo.id);
      expect(
        error(
          await consultas.listarBloqueos(m.ctx(), {
            incluirTerminados: "si" as unknown as boolean,
          }),
        ),
      ).toBe("FILTRO_INVALIDO");
    });

    describe("lo que se avisa al registrar la entrada", () => {
      const conReserva = async (entrada = 1, salida = 4) => {
        const hab = await habitacion();
        const creada = valor(
          await casos.crearReserva(m.ctx(), {
            id: id(),
            habitaciones: [
              {
                id: id(),
                habitacionId: hab,
                entrada: dia(entrada),
                salida: dia(salida),
                titular: "Ana Pérez",
                adultos: 2,
                menores: 0,
              },
            ],
          }),
        );
        const e = (
          await filas<{ id: string; reserva_id: string }>(
            "select id, reserva_id from estadia where recurso_id = $1",
            [hab],
          )
        )[0] as { id: string; reserva_id: string };
        expect(creada).toBeDefined();
        return { hab, e, reserva: e.reserva_id };
      };
      const avisos = async (reservaId: string, ctx: () => ReturnType<MundoDeReservas["ctx"]>) =>
        valor(await consultas.verReserva(ctx(), { reservaId })).habitaciones[0]?.bloqueosAlEntrar;
      const franja = async (
        hab: string,
        e: string,
        n: number,
        de: string,
        a: string,
        motivo = "Arreglo",
      ) => valor(await porHora(hab, n, de, n, a, { reservasAceptadas: [e], motivo })).bloqueo;

      it("programado, en curso y terminado (24 horas desde su hora de fin), calculado con la hora", async () => {
        const { hab, e, reserva } = await conReserva();
        await franja(hab, e.id, 1, "14:00", "16:00");
        const como = async (n: number, hora: string) =>
          (await avisos(reserva, alas(n, hora)))?.map((b) => b.estado);
        expect(await como(1, "09:00")).toEqual(["PROGRAMADO"]);
        expect(await como(1, "15:59")).toEqual(["EN_CURSO"]);
        expect(await como(1, "16:00")).toEqual(["TERMINADO"]);
        expect(await como(2, "15:59")).toEqual(["TERMINADO"]);
        expect(await como(2, "16:00")).toEqual([]);
        expect(await avisos(reserva, alas(1, "15:00"))).toEqual([
          {
            desde: dia(1),
            hasta: dia(1),
            motivo: "Arreglo",
            horaDesde: "14:00",
            horaHasta: "16:00",
            sinFin: false,
            estado: "EN_CURSO",
          },
        ]);
      });

      it("renovado: con uno en curso no se manda el que terminó", async () => {
        const { hab, e, reserva } = await conReserva();
        await franja(hab, e.id, 1, "14:00", "16:00");
        await franja(hab, e.id, 1, "16:00", "18:00", "Sigue el arreglo");
        const lista = await avisos(reserva, alas(1, "16:30"));
        expect(lista?.map((b) => [b.estado, b.motivo])).toEqual([["EN_CURSO", "Sigue el arreglo"]]);
      });

      it("el levantado antes de su hora no se avisa; el sin fin sigue en curso", async () => {
        const { hab, e, reserva } = await conReserva();
        const b = await franja(hab, e.id, 1, "14:00", "16:00");
        valor(await casos.levantarBloqueo(alas(1, "14:30")(), { bloqueoId: b.id }));
        expect(await avisos(reserva, alas(1, "15:00"))).toEqual([]);
        valor(
          await casos.crearBloqueo(m.ctx(), {
            id: id(),
            habitacionId: hab,
            desde: dia(1),
            horaDesde: "15:00",
            sinFin: true,
            motivo: "Obra",
            reservasAceptadas: [e.id],
          }),
        );
        expect((await avisos(reserva, alas(3, "12:00")))?.map((x) => x.estado)).toEqual([
          "EN_CURSO",
        ]);
      });

      it("sin «bloqueos.ver» el motivo va vacío, y el de otra habitación no se mezcla", async () => {
        const { hab, e, reserva } = await conReserva();
        await franja(hab, e.id, 1, "14:00", "16:00");
        valor(await porHora(await habitacion(), 1, "14:00", 1, "16:00"));
        const sinMotivo = await personaConRolPropio(dueno, {
          empresa: m.empresa,
          sucursal: m.sucursal,
          acciones: ["estadias.ver"],
          ahora: ahoraDeLaCorrida(),
        });
        const ctx = () => ({ ...sinMotivo, ahora: alas(1, "15:00")().ahora });
        const lista = await avisos(reserva, ctx);
        expect(lista?.map((b) => [b.estado, b.motivo])).toEqual([["EN_CURSO", ""]]);
        expect(error(await consultas.verReserva(otra.ctx(), { reservaId: reserva }))).toBe(
          "RESERVA_NO_ENCONTRADA",
        );
      });
    });

    it("otra empresa no lo ve ni lo levanta", async () => {
      const hab = await habitacion();
      const b = valor(await porHora(hab, 2, "10:00", 2, "16:00")).bloqueo;
      expect(await enLaLista(b.id, otra.ctx)).toBe(false);
      expect(error(await casos.levantarBloqueo(otra.ctx(), { bloqueoId: b.id }))).toBe(
        "BLOQUEO_NO_ENCONTRADO",
      );
    });
  });
});
