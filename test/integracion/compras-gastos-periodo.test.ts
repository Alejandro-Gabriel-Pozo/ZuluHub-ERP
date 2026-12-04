import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { gastoDeBase } from "./compras-gastos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * PERIODO-1b: la ventana del período («desde el mes de la fecha hasta el mes actual», Argentina; DEC-COM-056) la hace cumplir el SERVIDOR del gasto: un pedido directo al caso de uso, sin pasar por la pantalla, con un período
 * fuera de la ventana se rechaza con `PERIODO_INVALIDO` y NO escribe nada (ni comprobante, ni imputación, ni cargo, ni auditoría). No consume la clave: corregir el período y reenviar con la misma clave crea el gasto una sola vez;
 * dos pedidos a la vez con la misma clave (uno válido y uno inválido) dejan un solo gasto. Con la base real. El «hoy» de las pruebas es el 11/10/2026 (`AHORA_DE_PRUEBA`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: la ventana del período en el servidor del gasto", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    return { e, proveedor, rubro, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** Un gasto de octubre (el mes del «hoy» de las pruebas) con el período que se le pase; sin período, el mes de la fecha. */
  const pedido = (
    m: M,
    extra: Record<string, unknown> = {},
    clave = nuevoId(),
    numero = numeroUnico(),
  ) => ({
    clave,
    proveedorId: m.proveedor,
    gasto: {
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero,
      fecha: "2026-08-20",
      renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
      totalSegunFactura: "12100.00",
      cuitDelProveedor: m.cuit,
      imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      ...extra,
    },
  });
  const registrar = (m: M, p: ReturnType<typeof pedido>, quien: ContextoOperativo = m.e.gerente) =>
    c.casos.registrarGasto(quien, p);

  /** Las filas de todo lo que un gasto escribe, de esta empresa: no tiene que moverse ninguna con un rechazo. */
  const filas = async (m: M) => ({
    comprobantes: await c.contar(
      "select count(*) as n from comprobante_de_proveedor where empresa_id = $1",
      [m.e.empresa],
    ),
    imputaciones: await c.contar(
      "select count(*) as n from imputacion_de_comprobante where empresa_id = $1",
      [m.e.empresa],
    ),
    asientos: await c.contar("select count(*) as n from asiento_de_saldo where empresa_id = $1", [
      m.e.empresa,
    ]),
    distribuciones: await c.contar(
      "select count(*) as n from distribucion_de_asiento where empresa_id = $1",
      [m.e.empresa],
    ),
    auditorias: await c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1",
      [m.e.empresa],
    ),
  });
  const periodoDe = async (id: string) =>
    (
      await c.filas<{ periodo: string | null }>(
        "select periodo::text as periodo from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0]?.periodo;

  it("un pedido directo con un período anterior al mes de la fecha, o posterior al mes actual, es PERIODO_INVALIDO y no escribe nada (todas las filas iguales antes y después)", async () => {
    const m = await armar();
    const antes = await filas(m);
    for (const periodo of ["2026-07", "2020-01", "2026-11", "2031-12", "2027-01"]) {
      expect(codigoDe(await registrar(m, pedido(m, { periodo })))).toBe("PERIODO_INVALIDO");
    }
    expect(await filas(m)).toEqual(antes);
  });

  it("acepta del mes de la fecha hasta el mes actual, ambos inclusive; sin período es el mes de la fecha", async () => {
    const m = await armar();
    for (const [periodo, esperado] of [
      ["2026-08", "2026-08-01"],
      ["2026-09", "2026-09-01"],
      ["2026-10", "2026-10-01"],
    ] as const) {
      const r = valorDe(await registrar(m, pedido(m, { periodo })));
      expect(await periodoDe(r.comprobanteId)).toBe(esperado);
    }
    const sin = valorDe(await registrar(m, pedido(m)));
    expect(await periodoDe(sin.comprobanteId)).toBe("2026-08-01");
  });

  it("idempotencia: el mismo pedido inválido dos veces es el mismo error sin escribir; el válido dos veces es yaExistia; inválido y luego corregido con la MISMA clave crea un solo gasto", async () => {
    const m = await armar();
    const clave = nuevoId();
    const numero = numeroUnico();
    const antes = await filas(m);
    const malo = pedido(m, { periodo: "2027-01" }, clave, numero);
    expect(codigoDe(await registrar(m, malo))).toBe("PERIODO_INVALIDO");
    expect(codigoDe(await registrar(m, malo))).toBe("PERIODO_INVALIDO");
    expect(await filas(m)).toEqual(antes);
    const bueno = pedido(m, { periodo: "2026-10" }, clave, numero);
    const primero = valorDe(await registrar(m, bueno));
    expect(primero.yaExistia).toBe(false);
    expect(valorDe(await registrar(m, bueno))).toMatchObject({
      comprobanteId: primero.comprobanteId,
      yaExistia: true,
    });
    expect((await filas(m)).comprobantes).toBe(antes.comprobantes + 1);
  });

  it("concurrencia: dos pedidos a la vez con la misma clave, uno con el período válido y otro inválido, dejan UN gasto y el inválido se rechaza", async () => {
    const m = await armar();
    const clave = nuevoId();
    const numero = numeroUnico();
    const antes = await filas(m);
    const resultados = await Promise.all([
      registrar(m, pedido(m, { periodo: "2026-10" }, clave, numero)),
      registrar(m, pedido(m, { periodo: "2027-01" }, clave, numero)),
      registrar(m, pedido(m, { periodo: "2026-10" }, clave, numero)),
      registrar(m, pedido(m, { periodo: "2020-01" }, clave, numero)),
    ]);
    expect(resultados.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    for (const r of resultados.filter((x) => !x.ok)) {
      expect(["PERIODO_INVALIDO", "CLAVE_REUTILIZADA"]).toContain(codigoDe(r));
    }
    expect((await filas(m)).comprobantes).toBe(antes.comprobantes + 1);
  });

  it("autorización: sin permiso para registrar gastos el rechazo es el de siempre, aunque el período sea inválido (la ventana no se informa antes del permiso)", async () => {
    const m = await armar();
    const antes = await filas(m);
    expect(await registrar(m, pedido(m, { periodo: "2031-12" }), m.e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await filas(m)).toEqual(antes);
  });

  it("los gastos ya cargados no se tocan: se siguen leyendo con su período, también uno fuera de la ventana de hoy", async () => {
    const m = await armar();
    // un gasto viejo con un período que hoy la ventana no admitiría (lo arma el dueño de la base: no hay camino de la aplicación que lo escriba)
    const viejo = await gastoDeBase(
      c.dueno,
      { empresa: m.e.empresa, persona: m.e.personaDelGerente, sucursal: m.e.sucursal },
      m.proveedor,
      { periodo: "2031-12-01" },
    );
    const ficha = valorDe(await c.consultas.fichaDeGasto(m.e.gerente, { comprobanteId: viejo }));
    expect(ficha?.periodo).toBe("2031-12-01");
  });
});
