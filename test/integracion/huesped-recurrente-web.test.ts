import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { huespedYaSeAlojo } from "../../src/composicion/huesped-recurrente-web";
import type { DependenciasDeReservasWeb } from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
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
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El aviso «Este huésped ya se alojó antes» de «Cargar reserva» (`huesped-recurrente-web.ts`; DEC-RES-045) contra una base real y los roles reales: cada señal (documento, teléfono, correo) alcanza sola; el
 * nombre nunca cuenta; solo cuentan las estadías EN_CASA o FINALIZADA de la MISMA empresa (otra empresa, confirmada, cancelada y «no se presentó» no); el documento exige el mismo tipo y número; el teléfono
 * se compara por sus últimos 10 dígitos y con menos de 8 no cuenta; `excluirEstadiaId` deja afuera a la propia; sin el permiso de la pantalla (`estadias.crear`) sale el motivo del guard y ningún dato; y es una
 * lectura pura (repetirla da lo mismo y no escribe nada: ni filas ni auditoría).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

type Estado = "CONFIRMADA" | "EN_CASA" | "FINALIZADA" | "CANCELADA" | "NO_SHOW";
type Huesped = Partial<{
  titular: string;
  telefono: string;
  email: string;
  documentoTipo: string;
  documentoNumero: string;
}>;

describe.skipIf(base === null)("aviso de huésped recurrente", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let d: DependenciasDeReservasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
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

  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);

  const habitacion = async (mundo: MundoDeReservas): Promise<string> => {
    const t = valor(
      await casos.crearTipoDeHabitacion(mundo.ctx(), {
        id: randomUUID(),
        sucursalId: mundo.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(mundo.ctx(), {
        id: randomUUID(),
        sucursalId: mundo.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: t,
      }),
    ).habitacion.id;
  };
  /** Una estadía real de la empresa, llevada por el ciclo hasta el estado pedido. */
  const sembrar = async (
    mundo: MundoDeReservas,
    estado: Estado,
    huesped: Huesped,
  ): Promise<string> => {
    const id = randomUUID();
    valor(
      await casos.crearEstadia(mundo.ctx(), {
        id,
        habitacionId: await habitacion(mundo),
        entrada: dia(0),
        salida: dia(3),
        titular: huesped.titular ?? nombreUnico("Huésped"),
        adultos: 2,
        menores: 0,
        ...(huesped.telefono === undefined ? {} : { telefono: huesped.telefono }),
        ...(huesped.email === undefined ? {} : { email: huesped.email }),
        ...(huesped.documentoTipo === undefined ? {} : { documentoTipo: huesped.documentoTipo }),
        ...(huesped.documentoNumero === undefined
          ? {}
          : { documentoNumero: huesped.documentoNumero }),
      }),
    );
    const pedido = { estadiaId: id };
    if (estado === "EN_CASA" || estado === "FINALIZADA") {
      valor(await casos.registrarEntrada(mundo.ctx(), pedido));
    }
    if (estado === "FINALIZADA") valor(await casos.registrarSalida(mundo.ctx(), pedido));
    if (estado === "CANCELADA") {
      valor(await casos.cancelarEstadia(mundo.ctx(), { ...pedido, motivo: "Prueba" }));
    }
    if (estado === "NO_SHOW") valor(await casos.marcarNoShow(mundo.ctx(), pedido));
    return id;
  };
  const preguntar = async (
    crudo: unknown,
    ctx: ContextoOperativo = a.ctx(),
    sucursalId: string = a.sucursal,
  ): Promise<boolean | string> => {
    const r: Respuesta<Readonly<{ yaSeAlojo: boolean }>> = await huespedYaSeAlojo(
      d,
      ctx,
      sucursalId,
      crudo,
    );
    return r.ok ? r.dato.yaSeAlojo : r.error.codigo;
  };

  it("cada señal alcanza SOLA, sin los otros campos, para una estadía EN_CASA y para una FINALIZADA", async () => {
    const en = await sembrar(a, "EN_CASA", {
      telefono: "+54 9 299 411-0001",
      email: "una@ejemplo.com",
      documentoTipo: "DNI",
      documentoNumero: "30.111.001",
    });
    expect(en).toBeTruthy();
    expect(await preguntar({ telefono: "299 4110001" })).toBe(true);
    expect(await preguntar({ email: "una@ejemplo.com" })).toBe(true);
    expect(await preguntar({ documentoTipo: "DNI", documentoNumero: "30111001" })).toBe(true);

    await sembrar(a, "FINALIZADA", {
      telefono: "299 411-0002",
      email: "dos@ejemplo.com",
      documentoTipo: "DNI",
      documentoNumero: "30111002",
    });
    expect(await preguntar({ telefono: "2994110002" })).toBe(true);
    expect(await preguntar({ email: "dos@ejemplo.com" })).toBe(true);
    expect(await preguntar({ documentoTipo: "DNI", documentoNumero: "30.111.002" })).toBe(true);
  });

  it("no hace falta que estén los tres ni los mismos campos cargados en ambas estadías: alcanza que uno coincida", async () => {
    await sembrar(a, "FINALIZADA", { email: "solo-correo@ejemplo.com" });
    expect(
      await preguntar({
        telefono: "299 4119999",
        email: "Solo-Correo@Ejemplo.com ",
        documentoTipo: "DNI",
        documentoNumero: "30999999",
      }),
    ).toBe(true);
  });

  it("el nombre solo NO cuenta; sin señales o con señales inválidas es «no» (sin error)", async () => {
    await sembrar(a, "FINALIZADA", { titular: "Pérez, Ana Única" });
    expect(await preguntar({ titular: "Pérez, Ana Única" })).toBe(false);
    expect(await preguntar({})).toBe(false);
    expect(
      await preguntar({ email: "sin-arroba", telefono: "123", documentoNumero: "30111001" }),
    ).toBe(false);
  });

  it("solo cuentan EN_CASA y FINALIZADA: CONFIRMADA, CANCELADA y NO_SHOW no", async () => {
    const porEstado: [Estado, string, boolean][] = [
      ["CONFIRMADA", "299 4120001", false],
      ["CANCELADA", "299 4120002", false],
      ["NO_SHOW", "299 4120003", false],
      ["EN_CASA", "299 4120004", true],
      ["FINALIZADA", "299 4120005", true],
    ];
    for (const [estado, telefono, cuenta] of porEstado) {
      await sembrar(a, estado, { telefono });
      expect(await preguntar({ telefono }), estado).toBe(cuenta);
    }
  });

  it("aislamiento: el mismo teléfono, correo o documento en OTRA empresa no cuenta (y la otra empresa lo ve en la suya)", async () => {
    await sembrar(b, "FINALIZADA", {
      telefono: "299 4130001",
      email: "otra@ejemplo.com",
      documentoTipo: "DNI",
      documentoNumero: "30130001",
    });
    expect(await preguntar({ telefono: "299 4130001" })).toBe(false);
    expect(await preguntar({ email: "otra@ejemplo.com" })).toBe(false);
    expect(await preguntar({ documentoTipo: "DNI", documentoNumero: "30130001" })).toBe(false);
    expect(await preguntar({ telefono: "299 4130001" }, b.ctx(), b.sucursal)).toBe(true);
  });

  it("documento: el mismo número con otro tipo no cuenta; el tipo y el número iguales sí", async () => {
    await sembrar(a, "FINALIZADA", { documentoTipo: "DNI", documentoNumero: "30140001" });
    expect(await preguntar({ documentoTipo: "PASAPORTE", documentoNumero: "30140001" })).toBe(
      false,
    );
    expect(await preguntar({ documentoTipo: "DNI", documentoNumero: "30140001" })).toBe(true);
    // Un documento a medias o mal formado no cuenta.
    expect(await preguntar({ documentoNumero: "30140001" })).toBe(false);
    expect(await preguntar({ documentoTipo: "DNI" })).toBe(false);
  });

  it("teléfono: formatos distintos con los mismos últimos 10 dígitos coinciden; con 7 dígitos no cuenta, ni siquiera contra el mismo", async () => {
    await sembrar(a, "FINALIZADA", { telefono: "(0299) 415-0001" });
    for (const formato of [
      "+54 9 299 415-0001",
      "299 4150001",
      "0299-15-4150001".replace("15-", ""),
    ]) {
      expect(await preguntar({ telefono: formato }), formato).toBe(true);
    }
    expect(await preguntar({ telefono: "299 4150002" })).toBe(false);
    await sembrar(a, "FINALIZADA", { telefono: "415-0003" });
    expect(await preguntar({ telefono: "415-0003" })).toBe(false);
    expect(await preguntar({ telefono: "4150003" })).toBe(false);
  });

  it("`excluirEstadiaId` deja afuera a la propia estadía y no a las demás", async () => {
    const propiaId = await sembrar(a, "EN_CASA", { telefono: "299 4160001" });
    const entrada = { sucursalId: a.sucursal, telefono: "299 4160001" };
    expect(valor(await consultas.huespedYaSeAlojo(a.ctx(), entrada))).toEqual({ yaSeAlojo: true });
    expect(
      valor(await consultas.huespedYaSeAlojo(a.ctx(), { ...entrada, excluirEstadiaId: propiaId })),
    ).toEqual({ yaSeAlojo: false });
    await sembrar(a, "FINALIZADA", { telefono: "+54 299 416-0001" });
    expect(
      valor(await consultas.huespedYaSeAlojo(a.ctx(), { ...entrada, excluirEstadiaId: propiaId })),
    ).toEqual({ yaSeAlojo: true });
    expect(
      (await consultas.huespedYaSeAlojo(a.ctx(), { ...entrada, excluirEstadiaId: "no-es-un-id" }))
        .ok,
    ).toBe(false);
  });

  it("la búsqueda es de toda la empresa (otra sucursal también), pero la sucursal pedida tiene que estar en el alcance de quien mira", async () => {
    await sembrar(a, "FINALIZADA", { telefono: "299 4170001" });
    expect(await preguntar({ telefono: "299 4170001" }, a.ctx(), norte)).toBe(true);
    const operador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    expect(await preguntar({ telefono: "299 4170001" }, operador(), a.sucursal)).toBe(true);
    expect(await preguntar({ telefono: "299 4170001" }, operador(), norte)).not.toBe(true);
    expect(typeof (await preguntar({ telefono: "299 4170001" }, operador(), norte))).toBe("string");
  });

  it("sin el permiso de la pantalla (`estadias.crear`), sin sucursal o sin el módulo sale un motivo, nunca un dato; un pedido sin forma es el genérico", async () => {
    await sembrar(a, "FINALIZADA", { telefono: "299 4180001" });
    const sinCrear = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.ver", "habitaciones.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    const sin = await huespedYaSeAlojo(d, sinCrear, a.sucursal, { telefono: "299 4180001" });
    expect(sin.ok).toBe(false);
    expect(JSON.stringify(sin)).not.toContain("yaSeAlojo");
    const conCrear = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["estadias.crear"],
      ahora: ahoraDeLaCorrida(),
    });
    expect(await preguntar({ telefono: "299 4180001" }, conCrear)).toBe(true);

    expect(await preguntar({ telefono: "299 4180001" }, a.ctx(), "")).toBe(
      "CATALOGO_ACCION_NO_PERMITIDA",
    );
    const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
    const r = await huespedYaSeAlojo(d, sinModulo.ctx(), sinModulo.sucursal, {
      telefono: "299 4180001",
    });
    expect(r.ok).toBe(false);
    for (const crudo of [
      { documentoTipo: "LICENCIA", documentoNumero: "1" },
      { telefono: "9".repeat(500) },
      { email: 5 },
      null,
    ]) {
      expect(await preguntar(crudo), JSON.stringify(crudo)).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    }
  });

  it("repetir la consulta da lo mismo y no escribe nada (ni filas ni auditoría ni contadores)", async () => {
    await sembrar(a, "FINALIZADA", { telefono: "299 4190001" });
    const foto = async () => ({
      estadias: await contar("select count(*) as n from estadia where empresa_id = $1", [
        a.empresa,
      ]),
      auditoria: await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        a.empresa,
      ]),
      reservas: await contar("select count(*) as n from reserva where empresa_id = $1", [
        a.empresa,
      ]),
      numeros: await contar(
        "select coalesce(sum(ultimo), 0) as n from contador_de_reserva where empresa_id = $1",
        [a.empresa],
      ),
    });
    const antes = await foto();
    const resultados = [];
    for (let i = 0; i < 3; i++) resultados.push(await preguntar({ telefono: "299 4190001" }));
    expect(resultados).toEqual([true, true, true]);
    expect(await foto()).toEqual(antes);
  });
});
