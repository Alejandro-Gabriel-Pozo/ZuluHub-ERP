import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { huellaDeControles } from "../../src/modulos/cierre/publico";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  FECHA,
  aporteFalso,
  armarCierre,
  control,
  crearJornada,
  crearMundoDeCierre,
  type Mundo,
} from "./cierre-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { personaConRolPropio } from "./roles-propios-apoyo";

/**
 * El detalle del cierre del día (a qué ticket o cuenta lleva cada control) pide el permiso del área, en los TRES lados que lo devuelven: la consulta de controles, el intento de cerrar y los
 * impedimentos de iniciar. Previene: que un rol armado a medida con solo ver y cerrar jornadas lea el detalle de ventas; y que endurecerlo cambie la huella o impida cerrar el día.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const REFERENCIAS = ["ventas.ticket:t-1", "ventas.ticket:t-2"];
const CONTROL = control("ventas.anulaciones", "INFORMA", 2, "a", REFERENCIAS);
const IMPEDIMENTO = control("ventas.cuentas_abiertas", "BLOQUEA", 1, "b", ["ventas.cuenta:c-1"]);

describe.skipIf(base === null)("cierre del día: el detalle pide el permiso de su área", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base, 6);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const armar = async () => {
    const m: Mundo = await crearMundoDeCierre(entorno, dueno, {
      plan: ["cierre", "ventas"],
    });
    await crearJornada(dueno, m);
    const ventas = aporteFalso("ventas", [CONTROL]);
    const cierre = armarCierre(entorno, [ventas]);
    const rolPropio = async (acciones: readonly string[]) =>
      personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones,
        ahora: ahoraDeLaCorrida(),
      });
    const entrada = { sucursalId: m.sucursal, fechaDeNegocio: FECHA };
    return { m, ventas, cierre, rolPropio, entrada };
  };
  const SIN_VENTAS = ["jornadas.ver", "jornadas.iniciar_auditoria", "jornadas.cerrar"];
  const referenciasDe = (r: unknown) =>
    (r as { valor: { controles: { referencias: string[] }[] } }).valor.controles.map(
      (c) => c.referencias,
    );

  it("consulta: sin ventas.ver se ve cantidad y severidad pero no las referencias, y la huella es la misma que ve el gerente", async () => {
    const { m, cierre, rolPropio, entrada } = await armar();
    const sinVentas = await rolPropio(SIN_VENTAS);
    await cierre.casos.iniciarAuditoria(m.ctx(), entrada);
    const delGerente = await cierre.consultas.controlesDeLaJornada(m.ctx(), entrada);
    const delRol = await cierre.consultas.controlesDeLaJornada(sinVentas, entrada);
    expect(referenciasDe(delGerente)).toEqual([REFERENCIAS]);
    expect(delRol).toMatchObject({
      ok: true,
      valor: {
        huella: huellaDeControles([CONTROL]),
        controles: [{ cantidad: 2, severidad: "INFORMA", referencias: [] }],
      },
    });
    expect(delGerente).toMatchObject({ valor: { huella: huellaDeControles([CONTROL]) } });
  });

  it("consulta: con ventas.ver el rol propio sí recibe las referencias", async () => {
    const { m, cierre, rolPropio, entrada } = await armar();
    const conVentas = await rolPropio([...SIN_VENTAS, "ventas.ver"]);
    await cierre.casos.iniciarAuditoria(m.ctx(), entrada);
    expect(referenciasDe(await cierre.consultas.controlesDeLaJornada(conVentas, entrada))).toEqual([
      REFERENCIAS,
    ]);
  });

  it("los tres roles fijos reciben las referencias como antes", async () => {
    for (const rol of ["GERENTE", "ADMINISTRADOR", "OPERADOR"] as const) {
      const m = await crearMundoDeCierre(entorno, dueno, {
        rol,
        asignarALaSucursal: true,
        plan: ["cierre", "ventas"],
      });
      await crearJornada(dueno, m);
      const cierre = armarCierre(entorno, [aporteFalso("ventas", [CONTROL])]);
      const entrada = { sucursalId: m.sucursal, fechaDeNegocio: FECHA };
      await cierre.casos.iniciarAuditoria(m.ctx(), entrada);
      const r = await cierre.consultas.controlesDeLaJornada(m.ctx(), entrada);
      expect(referenciasDe(r), rol).toEqual([REFERENCIAS]);
    }
  });

  it("iniciar con impedimentos: sin ventas.ver llega la cantidad sin referencias", async () => {
    const { cierre, ventas, rolPropio, entrada, m } = await armar();
    ventas.impedimentosActuales = [IMPEDIMENTO];
    const sinVentas = await rolPropio(SIN_VENTAS);
    expect(await cierre.casos.iniciarAuditoria(sinVentas, entrada)).toMatchObject({
      ok: false,
      error: {
        codigo: "JORNADA_CON_IMPEDIMENTOS",
        impedimentos: [{ cantidad: 1, referencias: [] }],
      },
    });
    expect(await cierre.casos.iniciarAuditoria(m.ctx(), entrada)).toMatchObject({
      error: { impedimentos: [{ referencias: ["ventas.cuenta:c-1"] }] },
    });
  });

  it("cerrar: con una huella vieja devuelve los controles sin referencias, y con la buena cierra igual", async () => {
    const { cierre, rolPropio, entrada } = await armar();
    const sinVentas = await rolPropio(SIN_VENTAS);
    await cierre.casos.iniciarAuditoria(sinVentas, entrada);
    const cerrar = (huellaVista: string) =>
      cierre.casos.cerrarJornada(sinVentas, {
        ...entrada,
        huellaVista,
        reconocimientos: [],
        observacion: null,
      });
    expect(await cerrar(huellaDeControles([]))).toMatchObject({
      ok: false,
      error: { codigo: "CONTROLES_CAMBIARON", controles: [{ cantidad: 2, referencias: [] }] },
    });
    const cerrado = await cerrar(huellaDeControles([CONTROL]));
    expect(cerrado).toMatchObject({ ok: true, valor: { yaEstabaCerrada: false } });
    expect(referenciasDe(cerrado)).toEqual([[]]);
  });
});
