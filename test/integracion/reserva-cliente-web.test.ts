import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  cancelarLaHabitacion,
  registrarLaEntrada,
  verLaReserva,
  type ReservaParaLaPantalla,
} from "../../src/composicion/reserva-web";
import { registrarLaSalida } from "../../src/composicion/salida-de-la-reserva-web";
import type { DependenciasDeReservasWeb } from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { armarReservador, dato, telefonoUnico, type Titular } from "./reserva-cliente-web-apoyo";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";

/**
 * Lo que la ficha «Reserva» suma con DEC-RES-048, con una base real y los roles reales: el aviso «Este huésped ya se alojó antes» calculado en el servidor con los datos del titular (documento, teléfono o
 * correo coinciden con los de otra estadía de la empresa que ya se alojó), SIN contar las otras habitaciones de la MISMA reserva, solo de la misma empresa y sin el permiso de la consulta (`estadias.crear`)
 * o ante cualquier fallo no sale (nunca bloquea); `conCliente` por habitación; y la acción web que vincula la reserva con el cliente (solo los dos ids, el genérico ante lo que no es de la sucursal).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("ficha de la reserva: aviso del huésped y cliente", () => {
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

  const reservar = (
    cantidad: number,
    titular: Titular,
    mundo: MundoDeReservas = a,
    sucursal: string = mundo.sucursal,
  ) => reservador(cantidad, titular, mundo, sucursal);
  const ver = (
    reservaId: string,
    ctx: ContextoOperativo = a.ctx(),
    sucursal: string = a.sucursal,
  ): Promise<Respuesta<ReservaParaLaPantalla>> => verLaReserva(d, ctx, sucursal, reservaId);
  const yaSeAlojo = async (reservaId: string, ctx?: ContextoOperativo) =>
    dato(await ver(reservaId, ctx)).huesped.yaSeAlojo;
  const alojar = async (estadiaId: string, mundo: MundoDeReservas = a) =>
    dato(await registrarLaEntrada(d, mundo.ctx(), mundo.sucursal, { estadiaId }));

  it("AVISO: el teléfono del titular coincide con una estadía que ya se alojó en otra reserva (EN_CASA y FINALIZADA)", async () => {
    const telefono = telefonoUnico();
    const previa = await reservar(1, { titular: "Pérez, Ana", telefono });
    const nueva = await reservar(1, { titular: "García, Luis", telefono });
    expect(await yaSeAlojo(nueva.reservaId)).toBe(false);
    await alojar(previa.estadiaIds[0] as string);
    expect(await yaSeAlojo(nueva.reservaId)).toBe(true);
    dato(
      await registrarLaSalida(d, a.ctx(), a.sucursal, {
        estadiaId: previa.estadiaIds[0] as string,
      }),
    );
    expect(await yaSeAlojo(nueva.reservaId)).toBe(true);
  });

  it("AVISO: el documento y el correo también alcanzan por sí solos; el nombre nunca", async () => {
    const previa = await reservar(1, {
      titular: "Rodríguez, Marta",
      documentoTipo: "DNI",
      documentoNumero: "28123456",
      email: "marta.r@correo.com",
    });
    await alojar(previa.estadiaIds[0] as string);
    const porDocumento = await reservar(1, {
      titular: "Otro Nombre",
      documentoTipo: "DNI",
      documentoNumero: "28123456",
    });
    const porCorreo = await reservar(1, { titular: "Otro Nombre", email: "marta.r@correo.com" });
    const soloElNombre = await reservar(1, { titular: "Rodríguez, Marta" });
    expect(await yaSeAlojo(porDocumento.reservaId)).toBe(true);
    expect(await yaSeAlojo(porCorreo.reservaId)).toBe(true);
    expect(await yaSeAlojo(soloElNombre.reservaId)).toBe(false);
  });

  it("AVISO: sin coincidencia, o con una estadía que todavía no se alojó (confirmada) o ya se canceló, no sale", async () => {
    const telefono = telefonoUnico();
    const confirmada = await reservar(1, { telefono });
    const cancelada = await reservar(1, { telefono });
    dato(
      await cancelarLaHabitacion(d, a.ctx(), a.sucursal, {
        estadiaId: cancelada.estadiaIds[0] as string,
        motivo: "No viaja",
      }),
    );
    const nueva = await reservar(1, { telefono });
    expect(await yaSeAlojo(nueva.reservaId)).toBe(false);
    expect(await yaSeAlojo(confirmada.reservaId)).toBe(false);
    expect(await yaSeAlojo((await reservar(1, { telefono: telefonoUnico() })).reservaId)).toBe(
      false,
    );
  });

  it("EXCLUYE LA PROPIA RESERVA: otra habitación de la MISMA reserva ya en la casa NO dispara el aviso", async () => {
    const telefono = telefonoUnico();
    const misma = await reservar(3, { telefono, titular: "Pérez, Ana" });
    await alojar(misma.estadiaIds[0] as string);
    await alojar(misma.estadiaIds[1] as string);
    expect(await yaSeAlojo(misma.reservaId)).toBe(false);
    // Con otra reserva del mismo teléfono ya en la casa, sí.
    const otra = await reservar(1, { telefono, titular: "Pérez, Ana" });
    await alojar(otra.estadiaIds[0] as string);
    expect(await yaSeAlojo(misma.reservaId)).toBe(true);
    expect(await yaSeAlojo(otra.reservaId)).toBe(true);
  });

  it("AISLAMIENTO: una estadía de OTRA empresa con el mismo teléfono no cuenta (ni la de otra sucursal de la misma empresa sí deja de contar)", async () => {
    const telefono = telefonoUnico();
    const ajena = await reservar(1, { telefono }, b);
    await alojar(ajena.estadiaIds[0] as string, b);
    const propia1 = await reservar(1, { telefono });
    expect(await yaSeAlojo(propia1.reservaId)).toBe(false);
    // La de otra sucursal de la MISMA empresa sí cuenta: la búsqueda es de toda la empresa (DEC-RES-045).
    const enNorte = await reservar(1, { telefono }, a, norte);
    dato(
      await registrarLaEntrada(d, a.ctx(), norte, { estadiaId: enNorte.estadiaIds[0] as string }),
    );
    expect(await yaSeAlojo(propia1.reservaId)).toBe(true);
  });

  it("PERMISO: sin «crear estadías» (el permiso de la consulta) la ficha se ve y el aviso simplemente no sale; con él, sí", async () => {
    const telefono = telefonoUnico();
    const previa = await reservar(1, { telefono });
    await alojar(previa.estadiaIds[0] as string);
    const nueva = await reservar(1, { telefono });
    const conAcciones = (acciones: string[]) =>
      personaConRolPropio(dueno, {
        empresa: a.empresa,
        sucursal: a.sucursal,
        acciones,
        ahora: ahoraDeLaCorrida(),
      });
    const soloVer = await conAcciones(["estadias.ver"]);
    const vista = dato(await ver(nueva.reservaId, soloVer));
    expect(vista.id).toBe(nueva.reservaId);
    expect(vista.huesped.yaSeAlojo).toBe(false);
    const conCrear = await conAcciones(["estadias.ver", "estadias.crear"]);
    expect(await yaSeAlojo(nueva.reservaId, conCrear)).toBe(true);
  });
});
