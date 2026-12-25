import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { armarConexiones, type Conexiones } from "../../src/composicion/conexiones";
import { armarWeb } from "../../src/composicion/web";
import {
  verLasCortesias,
  type DependenciasDeCortesiasWeb,
} from "../../src/composicion/cortesias-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { productoDeBase } from "./catalogo-apoyo";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * «Cortesías» con la base real: cuenta las noches sin cargo de la sucursal de trabajo por jornada y persona, pide `estadias.dar_cortesia`, no muestra nombres sin `usuarios.ver` y no cruza de
 * empresa ni de sucursal.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const valor = <T, E>(r: { ok: true; valor: T } | { ok: false; error: E }): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const dato = <T>(r: Respuesta<T>): T => {
  if (!r.ok) throw new Error(`se esperaba ok: ${JSON.stringify(r.error)}`);
  return r.dato;
};

describe.skipIf(base === null)("cortesías de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let conexiones: Conexiones;
  let d: DependenciasDeCortesiasWeb;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let ajeno: MundoDeReservas;
  let email: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 4);
    casos = armarCasosDeReservas(entorno);
    const consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const fuente = {
      PEDERNAL_CLAVE_CONTEXTO: `${propia.base.clave.kid}:${propia.base.clave.secreto.toString("hex")}`,
      PEDERNAL_DB_APP: propia.base.app,
    };
    conexiones = armarConexiones({ fuente: () => fuente, registrar: () => undefined });
    const web = armarWeb(conexiones);
    d = {
      consultas: () => consultas,
      identidad: web.consultasDeIdentidad,
      respuesta: { registrar: () => undefined },
    };
    m = await crearMundoDeReservas(entornoBase, dueno);
    ajeno = await crearMundoDeReservas(entornoBase, dueno);
    email = (
      await dueno.query<{ email: string }>("select email from persona where id = $1", [m.persona])
    ).rows[0]?.email as string;

    // Una estadía de dos noches sin cargo, con motivo, dada por el gerente.
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: {
          maximoAdultos: 2,
          maximoMenores: 0,
          plazas: 2,
          plazasEnCamaCompartida: 0,
          maximoCamasExtra: 0,
          maximoCunas: 0,
        },
      }),
    ).tipo.id;
    const habitacion = valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
    const estadia = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: habitacion,
        entrada: dia(5),
        salida: dia(7),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
    const alojamiento = await productoDeBase(dueno, m.empresa, {
      nombre: nombreUnico("Alojamiento"),
    });
    const gratis = {
      id: id(),
      estadiaId: estadia.id,
      productoId: alojamiento,
      total: "0",
      motivoDeCortesia: "Aniversario",
    };
    valor(await casos.pactarPrecio(m.ctx(), gratis));
    valor(await casos.pactarPrecio(m.ctx(), gratis));
  });
  afterAll(async () => {
    await conexiones.transaccionesDeApp().cerrar();
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const ver = (
    ctx: ContextoOperativo = m.ctx(),
    sucursal: string = m.sucursal,
    pedido: { desde?: string; hasta?: string } = { desde: dia(-1), hasta: dia(0) },
  ) => verLasCortesias(d, ctx, sucursal, pedido);

  it("cuenta las noches de la jornada con el nombre de quien las dio, una sola vez aunque se haya repetido", async () => {
    expect(dato(await ver())).toEqual({
      desde: dia(-1),
      hasta: dia(0),
      filas: [{ dia: dia(0), persona: email, noches: 2 }],
    });
  });

  it("sin fechas toma el mes en curso", async () => {
    const v = dato(await ver(m.ctx(), m.sucursal, {}));
    expect(v.desde).toBe(`${dia(0).slice(0, 7)}-01`);
    expect(v.hasta).toBe(dia(0));
    expect(v.filas).toHaveLength(1);
  });

  it("recepción no lo ve; con un rol que da cortesías pero no ve usuarios, las filas salen sin nombre", async () => {
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect((await ver(operador())).ok).toBe(false);
    const delegado = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones: ["estadias.dar_cortesia"],
      ahora: ahoraDeLaCorrida(),
    });
    expect(dato(await ver(delegado)).filas).toEqual([{ dia: dia(0), persona: null, noches: 2 }]);
  });

  it("otra empresa, otra sucursal, sin sucursal y un período mal escrito no muestran nada ajeno", async () => {
    // Con la sucursal de otra empresa no sale ninguna fila ajena.
    expect(dato(await ver(ajeno.ctx())).filas).toEqual([]);
    expect(dato(await ver(ajeno.ctx(), ajeno.sucursal)).filas).toEqual([]);
    const otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Sur') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    expect(dato(await ver(m.ctx(), otraSucursal)).filas).toEqual([]);
    expect((await ver(m.ctx(), "")).ok).toBe(false);
    expect((await ver(m.ctx(), m.sucursal, { desde: "ayer" })).ok).toBe(false);
  });

  it("con las fechas al revés, primero permiso y alcance: sin permiso o con una sucursal ajena no se distingue el período", async () => {
    const alReves = { desde: dia(1), hasta: dia(0) };
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const delegado = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones: ["estadias.dar_cortesia"],
      ahora: ahoraDeLaCorrida(),
    });
    const otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    const consultar = (ctx: ContextoOperativo, sucursalId: string) =>
      d.consultas().cortesiasPorUsuarioYDia(ctx, { sucursalId, ...alReves });
    expect(await consultar(operador(), m.sucursal)).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await consultar(delegado, otraSucursal)).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect(await consultar(delegado, m.sucursal)).toEqual({
      ok: false,
      error: "FECHAS_INVERTIDAS",
    });
    expect((await ver(operador(), m.sucursal, alReves)).ok).toBe(false);
    expect((await ver(delegado, otraSucursal, alReves)).ok).toBe(false);
  });

  it("«Desde» posterior a «Hasta»: vuelve el período pedido, sin filas, para corregirlo (DEC-PAN-138)", async () => {
    expect(dato(await ver(m.ctx(), m.sucursal, { desde: dia(1), hasta: dia(0) }))).toEqual({
      desde: dia(1),
      hasta: dia(0),
      filas: [],
      fechasInvertidas: true,
    });
  });
});
