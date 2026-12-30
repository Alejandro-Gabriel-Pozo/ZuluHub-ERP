import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { habitacionPorNocheEnTx, type Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La lectura de habitación y tipo por noche que usa la factura del alojamiento, con una base real. Previene: facturar una noche vivida con la habitación a la que se mudaron después, una
 * habitación inventada para una noche no dormida y datos de otra empresa o sucursal.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};
const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};

describe.skipIf(base === null)("reservas: habitación y tipo por noche", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 4);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const habitacion = async () => {
    const nombre = nombreUnico("Tipo");
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre,
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    const creada = valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
    return { id: creada, tipo: nombre };
  };

  const leer = (mundo: MundoDeReservas, estadiaId: string, noches: string[], sucursalId?: string) =>
    entorno
      .ejecutar({ contexto: mundo.ctx(), soloLectura: true }, async (tx) => ({
        ok: true as const,
        valor: await habitacionPorNocheEnTx(tx, mundo.ctx(), {
          estadiaId,
          sucursalId: sucursalId ?? mundo.sucursal,
          noches,
        }),
      }))
      .then(valor);

  it("cambio de habitación y salida anticipada: cada noche vivida en la suya, las no dormidas sin habitación", async () => {
    const primera = await habitacion();
    const segunda = await habitacion();
    const e = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: primera.id,
        entrada: dia(0),
        salida: dia(4),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
    valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
    const enDosDias = m.ctx(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));
    const actual = valor(
      await entorno.ejecutar({ contexto: m.ctx(), soloLectura: true }, async (tx) => ({
        ok: true as const,
        valor: await tx.estadias.porId(m.empresa, e.id),
      })),
    );
    valor(
      await casos.reprogramarEstadia(enDosDias, {
        estadiaId: e.id,
        versionEsperada: actual?.version ?? 0,
        habitacionId: segunda.id,
        entrada: dia(0),
        salida: dia(4),
      }),
    );
    const noches = [dia(0), dia(1), dia(2), dia(3), dia(4)];
    const en = (noche: string, h: { id: string; tipo: string } | null) => ({
      noche,
      habitacionId: h?.id ?? null,
      tipoDeLaHabitacion: h?.tipo ?? null,
      // Sin precio cargado no hay tipo vendido.
      tipoVendido: null,
    });
    expect(await leer(m, e.id, noches)).toEqual([
      en(dia(0), primera),
      en(dia(1), primera),
      en(dia(2), segunda),
      en(dia(3), segunda),
      en(dia(4), null),
    ]);
    const enTresDias = m.ctx(new Date(ahoraDeLaCorrida().getTime() + 3 * 86_400_000));
    valor(await casos.registrarSalida(enTresDias, { estadiaId: e.id }));
    expect(await leer(m, e.id, noches)).toEqual([
      en(dia(0), primera),
      en(dia(1), primera),
      en(dia(2), segunda),
      en(dia(3), null),
      en(dia(4), null),
    ]);

    expect(await leer(otra, e.id, noches)).toBeNull();
    expect(await leer(m, e.id, noches, id())).toBeNull();
    expect(await leer(m, id(), noches)).toBeNull();
  });

  it("tipo vendido: se guarda en cada noche nueva también con precio a mano; cambiar de habitación, ajustar o copiar no lo pisan; repetir no duplica y las noches viejas siguen vacías", async () => {
    const single = await habitacion();
    const doble = await habitacion();
    const producto = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    const e = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: single.id,
        entrada: dia(10),
        salida: dia(12),
        titular: "Luz Gómez",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
    const pedido = { id: id(), estadiaId: e.id, productoId: producto, total: "200" };
    const dos = await Promise.all([
      casos.pactarPrecio(m.ctx(), pedido),
      casos.pactarPrecio(m.ctx(), pedido),
    ]);
    for (const r of dos) valor(r);
    const vivos = async () =>
      (
        await dueno.query<{ id: string; noche: string; tipo: string | null }>(
          `select r.id, r.noche::text as noche, c.nombre as tipo from renglon_pactado r
             left join categoria_de_recurso c on c.id = r.tipo_vendido_id
            where r.estadia_id = $1 and r.estado = 'VIGENTE' order by r.noche`,
          [e.id],
        )
      ).rows;
    const tipos = async () => (await vivos()).map((r) => [r.noche, r.tipo]);
    expect(await tipos()).toEqual([
      [dia(10), single.tipo],
      [dia(11), single.tipo],
    ]);

    // Se muda a la doble y se alarga una noche: las vendidas siguen siendo single.
    const version = valor(
      await entorno.ejecutar({ contexto: m.ctx(), soloLectura: true }, async (tx) => ({
        ok: true as const,
        valor: await tx.estadias.porId(m.empresa, e.id),
      })),
    )?.version as number;
    valor(
      await casos.reprogramarEstadia(m.ctx(), {
        estadiaId: e.id,
        versionEsperada: version,
        habitacionId: doble.id,
        entrada: dia(10),
        salida: dia(13),
      }),
    );
    expect(await leer(m, e.id, [dia(10)])).toEqual([
      {
        noche: dia(10),
        habitacionId: doble.id,
        tipoDeLaHabitacion: doble.tipo,
        tipoVendido: single.tipo,
      },
    ]);
    const primera = (await vivos())[0]?.id as string;
    valor(
      await casos.ajustarPrecio(m.ctx(), {
        id: id(),
        estadiaId: e.id,
        cambios: [{ renglonId: primera, importe: "90" }],
        motivo: "Atencion",
      }),
    );
    valor(await casos.copiarPrecioPactado(m.ctx(), { id: id(), estadiaId: e.id, noche: dia(11) }));
    expect(await tipos()).toEqual([
      [dia(10), single.tipo],
      [dia(11), single.tipo],
      [dia(12), single.tipo],
    ]);

    // Una noche anterior a que se guardara (vacía) no se completa sola al ajustarla.
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query(
      "update renglon_pactado set tipo_vendido_id = null where estadia_id = $1 and noche = $2",
      [e.id, dia(11)],
    );
    await dueno.query("commit");
    const vieja = (await vivos())[1]?.id as string;
    valor(
      await casos.ajustarPrecio(m.ctx(), {
        id: id(),
        estadiaId: e.id,
        cambios: [{ renglonId: vieja, importe: "95" }],
        motivo: "Atencion",
      }),
    );
    expect((await tipos())[1]).toEqual([dia(11), null]);
  });
});
