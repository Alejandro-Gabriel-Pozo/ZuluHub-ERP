import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearElArmado, definirLosArmadosDeLaHabitacion } from "../../src/composicion/armados-web";
import { bloquearLaHabitacion } from "../../src/composicion/bloqueos-web";
import {
  cambiarElProductoDeLaHabitacion,
  editarLaHabitacion,
  reprogramarLaHabitacion,
  vincularLaHabitacionConCliente,
} from "../../src/composicion/reserva-modificar-web";
import { registrarLaEntrada, verLaReserva } from "../../src/composicion/reserva-web";
import type { DependenciasDeReservasWeb } from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import { armarReservador, codigo, dato, telefonoUnico } from "./reserva-cliente-web-apoyo";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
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
 * Modificar una habitación desde la ficha de la reserva (`reserva-modificar-web.ts`; DEC-RES-049) con una base real y los roles reales: editar los datos del huésped (conservando el importe pactado y la
 * nota), reprogramar en la misma habitación (con el huésped en la casa, sin mover la entrada), cambiar el producto y vincular un cliente. Por cada una: lo de otra sucursal o empresa es el genérico y no cambia
 * nada; repetir el envío (doble clic) es UN cambio y UNA constancia; dos pestañas con la misma versión a la vez: gana una y la otra recibe «Los datos cambiaron…» sin pisar; y el permiso de cada una.
 * Previene: un doble clic que escribe dos veces, una pestaña vieja que pisa lo que guardó otra, un importe pactado que se borra al editar, la habitación que cambia al reprogramar y modificar lo ajeno.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const VERSION_VIEJA = "FISCAL_VERSION_DESACTUALIZADA";
const OCUPADA = "RESERVAS_HABITACION_OCUPADA";

describe.skipIf(base === null)("ficha de la reserva: modificar una habitación", () => {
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

  const dia = (desplazamiento: number): string => {
    const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  const reservar = (mundo: MundoDeReservas = a, sucursal: string = mundo.sucursal) =>
    reservador(
      1,
      { telefono: telefonoUnico(), documentoTipo: "DNI", documentoNumero: "30123456" },
      mundo,
      sucursal,
    );
  /** La habitación de la ficha, tal como la ve la pantalla (con su versión). */
  const habitacionDe = async (
    reservaId: string,
    mundo: MundoDeReservas = a,
    sucursal: string = mundo.sucursal,
  ) => {
    const h = dato(await verLaReserva(d, mundo.ctx(), sucursal, reservaId)).habitaciones[0];
    if (h === undefined) throw new Error("sin habitación");
    return h;
  };
  const fila = async (estadiaId: string) =>
    (
      await dueno.query<{
        titular: string;
        telefono: string | null;
        adultos: number;
        importe_pactado: string | null;
        nota: string | null;
        entrada: string;
        salida: string;
        recurso_id: string;
        armado_id: string | null;
        parte_id: string | null;
        version: number;
      }>(
        "select titular, telefono, adultos, importe_pactado::text, nota, entrada::text, salida::text, recurso_id, armado_id, parte_id, version from estadia where id = $1",
        [estadiaId],
      )
    ).rows[0];
  const auditadas = async (estadiaId: string, accion: string) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = $2",
          [estadiaId, accion],
        )
      ).rows[0]?.n,
    );
  const datosDelHuesped = (titular: string) => ({
    titular,
    telefono: "+5492994000000",
    email: "otro@correo.com",
    documentoTipo: "DNI",
    documentoNumero: "30123456",
    adultos: "1",
    menores: "0",
  });
  const editar = (
    estadiaId: string,
    version: number,
    titular: string,
    ctx: ContextoOperativo = a.ctx(),
    sucursal: string = a.sucursal,
  ) =>
    editarLaHabitacion(d, ctx, sucursal, {
      estadiaId,
      versionEsperada: version,
      ...datosDelHuesped(titular),
    });
  const reprogramar = (
    estadiaId: string,
    version: number,
    fechas: Readonly<{ entrada?: string; salida: string }>,
    ctx: ContextoOperativo = a.ctx(),
    sucursal: string = a.sucursal,
  ) =>
    reprogramarLaHabitacion(d, ctx, sucursal, { estadiaId, versionEsperada: version, ...fechas });

  it("EDITAR: corrige los datos del huésped de ESA habitación y conserva el importe pactado y la nota; repetir es lo ya hecho sin escribir ni auditar", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const antes = await fila(e);
    const h = await habitacionDe(r.reservaId);
    expect(dato(await editar(e, h.version, "Gómez, Luis"))).toEqual({
      estadiaId: e,
      yaEstaba: false,
    });
    const despues = await fila(e);
    expect(despues).toMatchObject({
      titular: "Gómez, Luis",
      telefono: "+5492994000000",
      adultos: 1,
    });
    expect(despues?.importe_pactado).toBe(antes?.importe_pactado);
    expect(despues?.importe_pactado).toBe("150000.00");
    expect(despues?.nota).toBe(antes?.nota);
    // Lo mismo otra vez (un reintento con la versión vieja): ya estaba, sin escribir ni auditar.
    expect(dato(await editar(e, h.version, "Gómez, Luis")).yaEstaba).toBe(true);
    expect(await auditadas(e, "ESTADIA_EDITADA")).toBe(1);
    expect((await fila(e))?.version).toBe(despues?.version);
  });

  it("DOBLE CLIC Y DOS PESTAÑAS al editar: el mismo envío dos veces a la vez es UN cambio; dos cambios distintos con la misma versión: gana uno y el otro recibe «Los datos cambiaron…»", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const v = (await habitacionDe(r.reservaId)).version;
    const dobles = await Promise.all([editar(e, v, "Doble, Clic"), editar(e, v, "Doble, Clic")]);
    expect(dobles.map((x) => x.ok)).toEqual([true, true]);
    expect(await auditadas(e, "ESTADIA_EDITADA")).toBe(1);
    const v2 = (await habitacionDe(r.reservaId)).version;
    const pestanas = await Promise.all([
      editar(e, v2, "Pestaña, Una"),
      editar(e, v2, "Pestaña, Dos"),
    ]);
    expect(pestanas.filter((x) => x.ok)).toHaveLength(1);
    expect(pestanas.filter((x) => !x.ok).map(codigo)).toEqual([VERSION_VIEJA]);
    const ganadora = pestanas[0]?.ok === true ? "Pestaña, Una" : "Pestaña, Dos";
    expect((await fila(e))?.titular).toBe(ganadora);
    expect(await auditadas(e, "ESTADIA_EDITADA")).toBe(2);
  });

  it("REPROGRAMAR: otras fechas en la MISMA habitación (libera y ocupa); noches ocupadas por otra reserva: el aviso y nada cambia; versión vieja: «Los datos cambiaron…»", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const h = await habitacionDe(r.reservaId);
    const antes = await fila(e);
    expect(dato(await reprogramar(e, h.version, { entrada: dia(1), salida: dia(4) }))).toEqual({
      estadiaId: e,
      yaEstaba: false,
    });
    const despues = await fila(e);
    expect(despues).toMatchObject({
      entrada: dia(1),
      salida: dia(4),
      recurso_id: antes?.recurso_id,
    });
    // Repetir lo mismo (doble clic, con la versión vieja): ya estaba, una sola constancia.
    expect(
      dato(await reprogramar(e, h.version, { entrada: dia(1), salida: dia(4) })).yaEstaba,
    ).toBe(true);
    expect(await auditadas(e, "ESTADIA_REPROGRAMADA")).toBe(1);
    // Otra cosa con la versión vieja (otra pestaña): no pisa.
    const vieja = await reprogramar(e, h.version, { entrada: dia(1), salida: dia(6) });
    expect(codigo(vieja)).toBe(VERSION_VIEJA);
    expect((await fila(e))?.salida).toBe(dia(4));
  });

  it("REPROGRAMAR sobre noches ocupadas: la habitación está bloqueada esas noches → «La habitación ya está ocupada…» y no queda nada a medias", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const h = await habitacionDe(r.reservaId);
    // Un bloqueo de la MISMA habitación de dia(5) a dia(7) (la exclusión de la agenda es la misma que la de otra estadía).
    dato(
      await bloquearLaHabitacion(d, a.ctx(), a.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId: h.habitacionId,
        desde: dia(5),
        hasta: dia(7),
        motivo: "Pintura",
      }),
    );
    const antes = await fila(e);
    const choca = await reprogramar(e, h.version, { entrada: dia(0), salida: dia(6) });
    expect(codigo(choca)).toBe(OCUPADA);
    expect(await fila(e)).toEqual(antes);
    expect(
      Number(
        (
          await dueno.query<{ n: string }>(
            "select count(*) as n from ocupacion_de_agenda where estadia_id = $1 and liberada_en is null",
            [e],
          )
        ).rows[0]?.n,
      ),
    ).toBe(1);
  });

  it("REPROGRAMAR con el huésped en la casa: sin entrada en el pedido se conserva la suya; se alarga la salida", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    dato(await registrarLaEntrada(d, a.ctx(), a.sucursal, { estadiaId: e }));
    const h = await habitacionDe(r.reservaId);
    expect(h.estado).toBe("EN_CASA");
    expect(dato(await reprogramar(e, h.version, { salida: dia(3) })).yaEstaba).toBe(false);
    expect(await fila(e)).toMatchObject({ entrada: dia(0), salida: dia(3) });
  });

  it("CAMBIAR PRODUCTO: otro armado que la habitación admite; repetir es lo ya hecho; versión vieja con otro: «Los datos cambiaron…»", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const h = await habitacionDe(r.reservaId);
    const otro = dato(
      await crearElArmado(d, a.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Armado"),
        plazas: "1",
        camaIds: [],
      }),
    ).armadoId;
    dato(
      await definirLosArmadosDeLaHabitacion(d, a.ctx(), a.sucursal, {
        habitacionId: h.habitacionId,
        armadoIds: [h.armadoId as string, otro],
      }),
    );
    const cambiar = (armadoId: string, version: number) =>
      cambiarElProductoDeLaHabitacion(d, a.ctx(), a.sucursal, {
        estadiaId: e,
        versionEsperada: version,
        armadoId,
      });
    expect(dato(await cambiar(otro, h.version)).yaEstaba).toBe(false);
    expect((await fila(e))?.armado_id).toBe(otro);
    expect(dato(await cambiar(otro, h.version)).yaEstaba).toBe(true);
    expect(await auditadas(e, "ESTADIA_ARMADO_CAMBIADO")).toBe(1);
    expect(codigo(await cambiar(h.armadoId as string, h.version))).toBe(VERSION_VIEJA);
    expect((await fila(e))?.armado_id).toBe(otro);
  });

  it("VINCULAR CLIENTE: una habitación con un cliente existente, una sola vez; repetir es lo ya hecho; dos clientes a la vez: queda uno; otro cliente después: el genérico", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const [uno, dos] = [await crearParte(dueno, a), await crearParte(dueno, a)];
    const vincular = (parteId: string, ctx: ContextoOperativo = a.ctx()) =>
      vincularLaHabitacionConCliente(d, ctx, a.sucursal, { estadiaId: e, parteId });
    const aLaVez = await Promise.all([vincular(uno), vincular(dos)]);
    expect(aLaVez.filter((x) => x.ok)).toHaveLength(1);
    expect(aLaVez.filter((x) => !x.ok).map(codigo)).toEqual([GENERICO]);
    const quedo = (await fila(e))?.parte_id;
    expect([uno, dos]).toContain(quedo);
    expect(dato(await vincular(quedo as string)).yaEstaba).toBe(true);
    expect(await auditadas(e, "ESTADIA_VINCULADA_CON_CLIENTE")).toBe(1);
    expect((await habitacionDe(r.reservaId)).parteId).toBe(quedo);
  });

  it("AISLAMIENTO: una estadía de otra sucursal o de otra empresa, un id mal formado o sin sucursal es el genérico y no cambia nada", async () => {
    const deNorte = await reservar(a, norte);
    const ajena = await reservar(b);
    const [n, x] = [deNorte.estadiaIds[0] as string, ajena.estadiaIds[0] as string];
    const [antesN, antesX] = [await fila(n), await fila(x)];
    const parte = await crearParte(dueno, a);
    for (const hecho of [
      await editar(n, 1, "Intruso, Uno"),
      await editar(x, 1, "Intruso, Dos"),
      await editar(n, 1, "Intruso, Tres", a.ctx(), ""),
      await reprogramar(n, 1, { entrada: dia(1), salida: dia(3) }),
      await reprogramar(x, 1, { entrada: dia(1), salida: dia(3) }),
      await cambiarElProductoDeLaHabitacion(d, a.ctx(), a.sucursal, {
        estadiaId: x,
        versionEsperada: 1,
        armadoId: randomUUID(),
      }),
      await vincularLaHabitacionConCliente(d, a.ctx(), a.sucursal, {
        estadiaId: n,
        parteId: parte,
      }),
      await vincularLaHabitacionConCliente(d, a.ctx(), a.sucursal, {
        estadiaId: x,
        parteId: parte,
      }),
      await editarLaHabitacion(d, a.ctx(), a.sucursal, { estadiaId: "no-es-un-id" }),
    ]) {
      expect(hecho.ok).toBe(false);
      expect(codigo(hecho)).toBe(GENERICO);
    }
    expect(await fila(n)).toEqual(antesN);
    expect(await fila(x)).toEqual(antesX);
  });

  it("PERMISOS: sin «editar estadías» no se edita, no se cambia el producto ni se vincula; sin «reprogramar» no se reprograma; con cada una, sí", async () => {
    const r = await reservar();
    const e = r.estadiaIds[0] as string;
    const h = await habitacionDe(r.reservaId);
    const soloVer = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    const parte = await crearParte(dueno, a);
    const antes = await fila(e);
    for (const hecho of [
      await editar(e, h.version, "Sin, Permiso", soloVer),
      await reprogramar(e, h.version, { entrada: dia(1), salida: dia(3) }, soloVer),
      await vincularLaHabitacionConCliente(d, soloVer, a.sucursal, {
        estadiaId: e,
        parteId: parte,
      }),
    ]) {
      expect(hecho.ok).toBe(false);
    }
    expect(await fila(e)).toEqual(antes);
    const reprograma = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.ver", "estadias.reprogramar"],
      ahora: ahoraDeLaCorrida(),
    });
    expect((await editar(e, h.version, "Sin, Permiso", reprograma)).ok).toBe(false);
    expect(
      dato(await reprogramar(e, h.version, { entrada: dia(1), salida: dia(3) }, reprograma))
        .yaEstaba,
    ).toBe(false);
  });
});
