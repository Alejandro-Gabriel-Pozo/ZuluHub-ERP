import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { verLaReserva } from "../../src/composicion/reserva-web";
import { vincularLaReservaConElCliente } from "../../src/composicion/reserva-cliente-web";
import type { DependenciasDeReservasWeb } from "../../src/composicion/reservas-web";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import {
  armarReservador,
  codigo,
  dato,
  telefonoUnico,
  type Titular,
} from "./reserva-cliente-web-apoyo";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";

/**
 * Vincular la reserva con el cliente desde la ficha «Reserva» (`vincularLaReservaConElCliente`; DEC-RES-048) con una base real y los roles reales: `conCliente` y el id del cliente por habitación (sus datos no salen), nada del
 * navegador más que los dos ids (lo mal formado, inexistente, de otra sucursal o de otra empresa sale como el genérico y no vincula), una parte ajena o una reserva con otro cliente, y el permiso de editar
 * estadías. Previene: vincular una reserva ajena, con un cliente ajeno o sin permiso.
 */

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("ficha de la reserva: vincular con el cliente", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeReservasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let reservador: ReturnType<typeof armarReservador>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    const casos = armarCasosDeReservas(entorno);
    const consultas = armarConsultasDeReservas(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    reservador = armarReservador(d);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    a = await crearMundoDeReservas(entornoBase, dueno);
    b = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [a.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const partesDe = async (reservaId: string) =>
    (
      await dueno.query<{ parte_id: string | null }>(
        "select parte_id from estadia where reserva_id = $1 order by id",
        [reservaId],
      )
    ).rows.map((f) => f.parte_id);

  const reservar = (
    cantidad: number,
    titular: Titular,
    mundo: MundoDeReservas = a,
    sucursal: string = mundo.sucursal,
  ) => reservador(cantidad, titular, mundo, sucursal);
  const ver = (reservaId: string) => verLaReserva(d, a.ctx(), a.sucursal, reservaId);

  it("CLIENTE: `conCliente` marca las habitaciones vinculadas y la lectura trae el id del cliente de cada una (para nombrarlo; DEC-RES-049), nunca sus datos", async () => {
    const r = await reservar(2, { telefono: telefonoUnico() });
    const antes = dato(await ver(r.reservaId));
    expect(antes.habitaciones.map((h) => h.conCliente)).toEqual([false, false]);
    const parte = await crearParte(dueno, a);
    expect(
      dato(
        await vincularLaReservaConElCliente(d, a.ctx(), a.sucursal, {
          reservaId: r.reservaId,
          parteId: parte,
        }),
      ),
    ).toEqual({
      reservaId: r.reservaId,
      yaEstaba: false,
    });
    const despues = dato(await ver(r.reservaId));
    expect(despues.habitaciones.map((h) => h.conCliente)).toEqual([true, true]);
    expect(despues.habitaciones.map((h) => h.parteId)).toEqual([parte, parte]);
    expect(
      dato(
        await vincularLaReservaConElCliente(d, a.ctx(), a.sucursal, {
          reservaId: r.reservaId,
          parteId: parte,
        }),
      ).yaEstaba,
    ).toBe(true);
  });

  it("VINCULAR (web): nada viene del navegador más que los dos ids; lo mal formado, inexistente, de otra sucursal o de otra empresa sale como el genérico y no vincula", async () => {
    const r = await reservar(2, { telefono: telefonoUnico() });
    const deNorte = await reservar(1, { telefono: telefonoUnico() }, a, norte);
    const ajena = await reservar(1, { telefono: telefonoUnico() }, b);
    const parte = await crearParte(dueno, a);
    const vincular = (crudo: unknown, sucursal = a.sucursal, ctx = a.ctx()) =>
      vincularLaReservaConElCliente(d, ctx, sucursal, crudo);
    for (const crudo of [
      {},
      { reservaId: r.reservaId },
      { parteId: parte },
      { reservaId: "no-es-un-id", parteId: parte },
      { reservaId: r.reservaId, parteId: "../../x" },
      { reservaId: randomUUID(), parteId: parte },
      { reservaId: deNorte.reservaId, parteId: parte },
      { reservaId: ajena.reservaId, parteId: parte },
    ]) {
      const hecho = await vincular(crudo);
      expect(hecho.ok, JSON.stringify(crudo)).toBe(false);
      expect(codigo(hecho)).toBe(GENERICO);
    }
    // Sin sucursal de trabajo cierra.
    expect(codigo(await vincular({ reservaId: r.reservaId, parteId: parte }, ""))).toBe(GENERICO);
    expect(await partesDe(r.reservaId)).toEqual([null, null]);
    expect(await partesDe(deNorte.reservaId)).toEqual([null]);
    expect(await partesDe(ajena.reservaId)).toEqual([null]);
    // Una clave de más (la empresa) no se lee: la empresa es la de la sesión, así que el vínculo es el de siempre.
    expect(
      dato(await vincular({ reservaId: r.reservaId, parteId: parte, empresaId: b.empresa }))
        .yaEstaba,
    ).toBe(false);
    expect(await partesDe(r.reservaId)).toEqual([parte, parte]);
  });

  it("VINCULAR (web): una parte de otra empresa, o una reserva con otro cliente, sale como el genérico y no cambia nada; sin «editar estadías» tampoco", async () => {
    const r = await reservar(2, { telefono: telefonoUnico() });
    const deOtra = await crearParte(dueno, b);
    expect(
      codigo(
        await vincularLaReservaConElCliente(d, a.ctx(), a.sucursal, {
          reservaId: r.reservaId,
          parteId: deOtra,
        }),
      ),
    ).toBe(GENERICO);
    const una = await crearParte(dueno, a);
    const otra = await crearParte(dueno, a);
    dato(
      await vincularLaReservaConElCliente(d, a.ctx(), a.sucursal, {
        reservaId: r.reservaId,
        parteId: una,
      }),
    );
    expect(
      codigo(
        await vincularLaReservaConElCliente(d, a.ctx(), a.sucursal, {
          reservaId: r.reservaId,
          parteId: otra,
        }),
      ),
    ).toBe(GENERICO);
    expect(await partesDe(r.reservaId)).toEqual([una, una]);
    const sinEditar = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    const libre = await reservar(1, { telefono: telefonoUnico() });
    const hecho = await vincularLaReservaConElCliente(d, sinEditar, a.sucursal, {
      reservaId: libre.reservaId,
      parteId: una,
    });
    expect(hecho.ok).toBe(false);
    expect(await partesDe(libre.reservaId)).toEqual([null]);
  });
});
