import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { productoDeBase } from "./catalogo-apoyo";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
  salirIgual,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Deshacer la entrada, la salida, el «no vino» y la cancelación (0315; acta A-112 punto 5) con una base real y los roles reales: lo propio de la jornada sin movimientos lo deshace quien lo
 * hizo; lo demás, gerencia con motivo. No borra: anota. La habitación se retoma con la misma exclusión de siempre y la cuenta queda coherente con cargos inversos.
 * Previene: un deshacer doble, dos personas deshaciendo a la vez, una habitación vendida dos veces, un estado que vuelve atrás sin registro y un cargo perdido o duplicado.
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

describe.skipIf(base === null)("reservas: deshacer", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let alojamiento: string;
  let cliente: string;
  let operador: Awaited<ReturnType<typeof sumarPersonaDeReservas>>;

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
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    cliente = await crearParte(dueno, m);
    operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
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
  const enDias = (dias: number): Date => new Date(ahoraDeLaCorrida().getTime() + dias * DIA_EN_MS);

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
  /** Una estadía de hoy a dentro de cuatro días, a 100 la noche, con cliente. */
  const reservar = async (hab?: string) => {
    const habitacionId = hab ?? (await habitacion());
    const e = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId,
        entrada: dia(0),
        salida: dia(4),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
        precio: { id: id(), productoId: alojamiento, total: "400" },
      }),
    ).estadia;
    valor(await casos.vincularEstadiaConCliente(m.ctx(), { estadiaId: e.id, parteId: cliente }));
    return { id: e.id, habitacionId };
  };
  const version = async (estadiaId: string): Promise<number> =>
    valor(await consultas.verEstadia(m.ctx(), { estadiaId })).estadia.version;
  const estadoDe = async (estadiaId: string) =>
    valor(await consultas.verEstadia(m.ctx(), { estadiaId })).estadia;
  const deshacer = async (
    contexto: ReturnType<MundoDeReservas["ctx"]>,
    estadiaId: string,
    motivo = "",
    clave = id(),
    versionEsperada?: number,
  ) =>
    casos.deshacerCambioDeEstadia(contexto, {
      id: clave,
      estadiaId,
      versionEsperada: versionEsperada ?? (await version(estadiaId)),
      motivo,
    });
  const anotados = async (estadiaId: string): Promise<number> =>
    (await dueno.query("select id from deshacer_de_estadia where estadia_id = $1", [estadiaId]))
      .rows.length;
  const noches = async (estadiaId: string): Promise<string> =>
    (
      await dueno.query<{ t: string }>(
        "select range_agg(noches)::text as t from ocupacion_de_agenda where estadia_id = $1 and vigente",
        [estadiaId],
      )
    ).rows[0]?.t ?? "";
  const todas = `{[${dia(0)},${dia(4)})}`;
  const precio = async (estadiaId: string) => {
    const { rows } = await dueno.query<{ n: string; total: string; marcadas: string }>(
      `select count(*)::text as n, coalesce(sum(importe), 0)::text as total,
              count(*) filter (where no_dormida_por_pacto_id is not null)::text as marcadas
         from renglon_pactado where estadia_id = $1 and estado = 'VIGENTE'`,
      [estadiaId],
    );
    return rows[0];
  };
  const saldo = async (estadiaId: string): Promise<string> =>
    (
      await dueno.query<{ s: string }>(
        "select coalesce(sum(importe), 0)::text as s from cargo_de_folio where estadia_id = $1",
        [estadiaId],
      )
    ).rows[0]?.s as string;

  describe("la entrada", () => {
    it("quien la registró la deshace en el día; doble clic en deshacer: una sola anotación, la segunda es yaEstaba", async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      const clave = id();
      const vista = await version(e.id);
      const [a, b] = await Promise.all([
        deshacer(operador(), e.id, "", clave, vista),
        deshacer(operador(), e.id, "", clave, vista),
      ]);
      expect([valor(a).yaEstaba, valor(b).yaEstaba].sort()).toEqual([false, true]);
      expect((await estadoDe(e.id)).estado).toBe("CONFIRMADA");
      expect(await anotados(e.id)).toBe(1);
      expect(await noches(e.id)).toBe(todas);
      const { rows } = await dueno.query(
        "select 1 from auditoria_empresa where accion = 'ESTADIA_ENTRADA_DESHECHA' and entidad_id = $1",
        [e.id],
      );
      expect(rows).toHaveLength(1);
      // Se puede volver a registrar y a deshacer: es otra acción.
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      valor(await deshacer(operador(), e.id));
      expect(await anotados(e.id)).toBe(2);
    });

    it("dos personas a la vez: una deshace y la otra ve que ya cambió", async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      const vista = await version(e.id);
      const r = await Promise.all([
        deshacer(operador(), e.id, "", id(), vista),
        deshacer(m.ctx(), e.id, "Error de carga", id(), vista),
      ]);
      expect(r.map((x) => error(x)).filter((x) => x !== null)).toEqual(["VERSION_DESACTUALIZADA"]);
      expect(await anotados(e.id)).toBe(1);
    });

    it("lo ajeno o de otra jornada lo deshace gerencia y con motivo", async () => {
      const ajena = await reservar();
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: ajena.id }));
      expect(error(await deshacer(operador(), ajena.id, "Error"))).toBe("DESHACER_CON_PERMISO");
      const propiaDeAyer = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: propiaDeAyer.id }));
      expect(error(await deshacer(operador(enDias(1)), propiaDeAyer.id, "Error"))).toBe(
        "DESHACER_CON_PERMISO",
      );
      expect(error(await deshacer(m.ctx(enDias(1)), propiaDeAyer.id))).toBe("MOTIVO_INVALIDO");
      valor(await deshacer(m.ctx(enDias(1)), propiaDeAyer.id, "Se registró la equivocada"));
      expect(await anotados(ajena.id)).toBe(0);
    });

    it("con noches ya pasadas a la cuenta: hace falta gerencia, y los cargos quedan invertidos, no borrados", async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      valor(await casos.abrirCuentaDeLaEstadia(m.ctx(), { id: id(), estadiaId: e.id }));
      const { rows } = await dueno.query<{ id: string }>(
        "select id from renglon_pactado where estadia_id = $1 and estado = 'VIGENTE' and noche = $2",
        [e.id, dia(0)],
      );
      valor(
        await casos.pasarNochesALaCuenta(operador(enDias(1)), {
          id: id(),
          estadiaId: e.id,
          renglonIds: [rows[0]?.id as string],
        }),
      );
      expect(await saldo(e.id)).toBe("100.00");
      expect(error(await deshacer(operador(), e.id, "Error"))).toBe("DESHACER_CON_PERMISO");
      valor(await deshacer(m.ctx(), e.id, "No había llegado"));
      expect(await saldo(e.id)).toBe("0.00");
      expect(await precio(e.id)).toEqual({ n: "4", total: "400.00", marcadas: "0" });
      const cargos = await dueno.query("select id from cargo_de_folio where estadia_id = $1", [
        e.id,
      ]);
      expect(cargos.rows).toHaveLength(2);
    });
  });

  describe("la salida anticipada", () => {
    it("vuelve a la salida prevista, retoma las noches y les saca la marca de no dormidas, sin cambiar el total", async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      valor(await salirIgual(casos, operador(), e.id));
      expect(await noches(e.id)).toBe(`{[${dia(0)},${dia(1)})}`);
      expect((await precio(e.id))?.marcadas).toBe("3");
      valor(await deshacer(operador(), e.id));
      expect(await estadoDe(e.id)).toMatchObject({
        estado: "EN_CASA",
        salida: dia(4),
        habitacionId: e.habitacionId,
      });
      expect(await noches(e.id)).toBe(todas);
      expect(await precio(e.id)).toEqual({ n: "4", total: "400.00", marcadas: "0" });
    });

    it("si la habitación ya se vendió, no se deshace y no queda nada a medias", async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      valor(await salirIgual(casos, operador(), e.id));
      valor(
        await casos.crearEstadia(m.ctx(), {
          id: id(),
          habitacionId: e.habitacionId,
          entrada: dia(2),
          salida: dia(3),
          titular: "Beto Díaz",
          adultos: 1,
          menores: 0,
        }),
      );
      expect(error(await deshacer(operador(), e.id))).toBe("RECURSO_OCUPADO");
      expect((await estadoDe(e.id)).estado).toBe("FINALIZADA");
      expect(await anotados(e.id)).toBe(0);
      expect((await precio(e.id))?.marcadas).toBe("3");
    });
  });

  describe("la salida, con la habitación bloqueada a esta hora", () => {
    const conSalida = async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(operador(), { estadiaId: e.id }));
      valor(await salirIgual(casos, operador(), e.id));
      return e;
    };
    /** Todo el día de hoy: en curso ahora, y sin ninguna noche. */
    const bloquearHoy = (habitacionId: string) =>
      casos.crearBloqueo(m.ctx(), {
        id: id(),
        habitacionId,
        desde: dia(0),
        hasta: dia(0),
        horaDesde: "00:00",
        horaHasta: "23:59",
        motivo: "Arreglo",
      });

    it("no se deshace: el huésped no vuelve a quedar «en casa»; levantado el bloqueo, sí", async () => {
      const e = await conSalida();
      const bloqueo = valor(await bloquearHoy(e.habitacionId)).bloqueo;
      expect(error(await deshacer(operador(), e.id))).toBe("HABITACION_BLOQUEADA");
      expect((await estadoDe(e.id)).estado).toBe("FINALIZADA");
      expect(await anotados(e.id)).toBe(0);
      valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: bloqueo.id }));
      valor(await deshacer(operador(), e.id));
      expect((await estadoDe(e.id)).estado).toBe("EN_CASA");
    });

    it("deshacer y bloquear a la vez: nunca quedan las dos cosas sin que alguien lo haya aceptado", async () => {
      for (let i = 0; i < 12; i++) {
        const e = await conSalida();
        const vista = await version(e.id);
        const desfase = (i % 6) * 5 - 12;
        const tras = async <T>(ms: number, f: () => Promise<T>) => {
          await new Promise((listo) => setTimeout(listo, ms));
          return f();
        };
        const [vuelta, bloqueo] = await Promise.all([
          tras(Math.max(0, desfase), () => deshacer(operador(), e.id, "", id(), vista)),
          tras(Math.max(0, -desfase), () => bloquearHoy(e.habitacionId)),
        ]);
        expect([vuelta.ok, bloqueo.ok].filter(Boolean)).toHaveLength(1);
        expect(vuelta.ok ? bloqueo.ok : vuelta.error).toBe(
          vuelta.ok ? false : "HABITACION_BLOQUEADA",
        );
        expect((await estadoDe(e.id)).estado).toBe(vuelta.ok ? "EN_CASA" : "FINALIZADA");
      }
    });
  });

  describe("cancelación y «no vino»", () => {
    it("deshacer la cancelación retoma las noches y el precio", async () => {
      const e = await reservar();
      valor(await casos.cancelarEstadia(operador(), { estadiaId: e.id, motivo: "Se equivocó" }));
      expect(await precio(e.id)).toMatchObject({ n: "0" });
      valor(await deshacer(operador(), e.id));
      expect(await estadoDe(e.id)).toMatchObject({ estado: "CONFIRMADA", salida: dia(4) });
      expect(await noches(e.id)).toBe(todas);
      expect(await precio(e.id)).toEqual({ n: "4", total: "400.00", marcadas: "0" });
    });

    it("cancelada y la habitación vendida a otro: no se deshace", async () => {
      const e = await reservar();
      valor(await casos.cancelarEstadia(operador(), { estadiaId: e.id, motivo: "No viaja" }));
      await reservar(e.habitacionId);
      expect(error(await deshacer(operador(), e.id))).toBe("RECURSO_OCUPADO");
      expect((await estadoDe(e.id)).estado).toBe("CANCELADA");
    });

    it("cancelada y la habitación bloqueada después: dice que está bloqueada; levantado el bloqueo, se deshace", async () => {
      const e = await reservar();
      valor(await casos.cancelarEstadia(operador(), { estadiaId: e.id, motivo: "No viaja" }));
      const bloqueo = valor(
        await casos.crearBloqueo(m.ctx(), {
          id: id(),
          habitacionId: e.habitacionId,
          desde: dia(1),
          hasta: dia(2),
          motivo: "Pintura",
        }),
      ).bloqueo;
      expect(error(await deshacer(operador(), e.id))).toBe("HABITACION_BLOQUEADA");
      expect((await estadoDe(e.id)).estado).toBe("CANCELADA");
      valor(await casos.levantarBloqueo(m.ctx(), { bloqueoId: bloqueo.id }));
      valor(await deshacer(operador(), e.id));
    });

    it("deshacer y vender la misma habitación a la vez: gana una sola", async () => {
      const e = await reservar();
      valor(await casos.cancelarEstadia(operador(), { estadiaId: e.id, motivo: "No viaja" }));
      const vista = await version(e.id);
      const [vuelta, venta] = await Promise.all([
        deshacer(operador(), e.id, "", id(), vista),
        casos.crearEstadia(m.ctx(), {
          id: id(),
          habitacionId: e.habitacionId,
          entrada: dia(1),
          salida: dia(2),
          titular: "Beto Díaz",
          adultos: 1,
          menores: 0,
        }),
      ]);
      expect([vuelta.ok, venta.ok].filter(Boolean)).toHaveLength(1);
    });

    it("deshacer el «no vino»", async () => {
      const e = await reservar();
      valor(await casos.marcarNoShow(operador(enDias(1)), { estadiaId: e.id }));
      valor(await deshacer(operador(enDias(1)), e.id));
      expect((await estadoDe(e.id)).estado).toBe("CONFIRMADA");
      expect(await noches(e.id)).toBe(todas);
      expect(await precio(e.id)).toEqual({ n: "4", total: "400.00", marcadas: "0" });
    });

    it("una confirmada no tiene qué deshacer", async () => {
      const e = await reservar();
      expect(error(await deshacer(m.ctx(), e.id))).toBe("TRANSICION_NO_PERMITIDA");
    });
  });

  describe("la base, salteando el código", () => {
    it("un estado no vuelve atrás sin su registro, ni hay registro sin efecto, ni se toca lo anotado", async () => {
      const e = await reservar();
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
      await expect(
        dueno.query(
          "update estadia set estado = 'CONFIRMADA', entrada_registrada_por = null, entrada_registrada_en = null where id = $1",
          [e.id],
        ),
      ).rejects.toMatchObject({ constraint: "estadia_transicion" });
      // Como la persona que lo hizo, para llegar a la regla diferida: el registro solo, sin la vuelta atrás.
      await dueno.query("begin");
      await dueno.query("select set_config('app.persona_id', $1, true)", [m.persona]);
      const soloElRegistro = async () => {
        await dueno.query(
          `insert into deshacer_de_estadia (id, empresa_id, sucursal_id, estadia_id, accion, accion_hecha_por, accion_hecha_en, huella, hecho_por, hecho_en)
           select uuidv7(), empresa_id, sucursal_id, id, 'ENTRADA', entrada_registrada_por, entrada_registrada_en, repeat('a', 64), $2, now() from estadia where id = $1`,
          [e.id, m.persona],
        );
        await dueno.query("commit");
      };
      await expect(soloElRegistro()).rejects.toMatchObject({ code: "23514" });
      await dueno.query("rollback");
      valor(await deshacer(m.ctx(), e.id));
      for (const sentencia of [
        "update deshacer_de_estadia set motivo = 'x' where estadia_id = $1",
        "delete from deshacer_de_estadia where estadia_id = $1",
      ]) {
        await expect(dueno.query(sentencia, [e.id])).rejects.toThrow();
      }
    });

    it("la reversión de 0315 frena con registros y sin ellos revierte y vuelve a aplicar", async () => {
      const leer = (f: string) =>
        readFile(new URL(`../../migraciones/${f}`, import.meta.url), "utf8");
      const reversion = await leer("reversiones/0315_revertir_deshacer_de_estadia.sql");
      for (let intento = 0; intento < 2; intento++) {
        await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
      }
      expect((await dueno.query("select 1 from deshacer_de_estadia limit 1")).rowCount).toBe(1);
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        await c.query(reversion);
        await c.query(reversion);
        expect(
          (await c.query("select to_regclass('public.deshacer_de_estadia') as t")).rows,
        ).toEqual([{ t: null }]);
        await c.query(await leer("0315_deshacer_de_estadia.sql"));
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
