import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarExportarExistencias,
  armarExportarMovimientos,
} from "../../src/modulos/stock/casos-de-uso/exportaciones";
import { codigoDe } from "./concurrencia-apoyo";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";

/**
 * La descarga del stock a Excel contra la base real (lo que se lee; el archivo se arma aparte): importes exactos, permisos, aislamiento por empresa y por sucursal, repetición (dos
 * exportaciones iguales dejan dos registros de auditoría y no tocan el stock), concurrencia con una entrada, período y tope.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("stock: exportación a Excel", () => {
  let c: MontajeDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const renglon = (productoId: string, cantidad: string, costoUnitario?: string) => ({
    productoId,
    cantidad,
    unidadId: "UNIDAD",
    ...(costoUnitario === undefined ? {} : { costoUnitario }),
  });

  const entrar = async (
    e: EscenarioDeStock,
    depositoId: string,
    renglones: readonly ReturnType<typeof renglon>[],
    motivo = "COMPRA",
  ) =>
    valorDe(
      await c.casos.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId,
        motivo,
        renglones: [...renglones],
      }),
    );

  /** Un escenario con un depósito en cada sucursal: «con costo» (10 a 125), «sin costo» (4) y, en la otra sucursal, 7 a 10. */
  const armar = async () => {
    const e = await c.escenario();
    const deposito = await c.deposito(e);
    const otro = await c.deposito({ empresa: e.empresa, sucursal: e.otraSucursal });
    const conCosto = await c.articulo(e);
    const sinCosto = await c.articulo(e);
    await entrar(e, deposito, [renglon(conCosto.producto, "10", "125")]);
    await entrar(e, deposito, [renglon(sinCosto.producto, "4")], "OTRA_ENTRADA");
    await entrar(e, otro, [renglon(conCosto.producto, "7", "10")]);
    return { e, deposito, otro, conCosto, sinCosto };
  };

  const hoyDe = async (empresa: string) => {
    const [fila] = await c.filas<{ f: string }>(
      "select max(fecha_negocio)::text as f from renglon_de_movimiento where empresa_id = $1",
      [empresa],
    );
    return fila?.f as string;
  };

  const existencias = (contexto: EscenarioDeStock["gerente"], sucursalId: string) =>
    c.casos.exportarExistenciasDeStock(contexto, { sucursalId });
  const movimientos = (
    contexto: EscenarioDeStock["gerente"],
    sucursalId: string,
    desde: string,
    hasta: string,
  ) => c.casos.exportarMovimientosDeStock(contexto, { sucursalId, desde, hasta });

  it("existencias: solo la sucursal pedida, con el valor exacto y sin cero donde no hay costo", async () => {
    const { e } = await armar();
    const salida = valorDe(await existencias(e.gerente, e.sucursal));
    expect(salida.filas).toHaveLength(2);
    expect(salida.valorTotal).toBe("1250.00");
    const porValor = salida.filas.map((f) => [f.existencia, f.costoUnitario, f.valor]);
    expect(porValor).toContainEqual(["10.0000", "125.000000", "1250.00"]);
    expect(porValor).toContainEqual(["4.0000", null, null]);
    const otra = valorDe(await existencias(e.gerente, e.otraSucursal));
    expect(otra.valorTotal).toBe("70.00");
    expect(otra.filas).toHaveLength(1);
  });

  it("movimientos: solo los de la sucursal y del período, con los extremos incluidos", async () => {
    const { e, deposito, conCosto } = await armar();
    valorDe(
      await c.casos.registrarSalida(e.gerente, {
        clave: nuevoId(),
        depositoId: deposito,
        motivo: "MERMA",
        renglones: [renglon(conCosto.producto, "2")],
      }),
    );
    const hoy = await hoyDe(e.empresa);
    const salida = valorDe(await movimientos(e.gerente, e.sucursal, hoy, hoy));
    expect(salida.movimientos.map((m) => m.cantidad).sort()).toEqual(
      ["-2.0000", "10.0000", "4.0000"].sort(),
    );
    const antes = valorDe(await movimientos(e.gerente, e.sucursal, "2020-01-01", "2020-12-31"));
    expect(antes.movimientos).toEqual([]);
  });

  it("permisos: el operador no exporta; gerente y administrador sí", async () => {
    const { e } = await armar();
    const hoy = await hoyDe(e.empresa);
    expect(codigoDe(await existencias(e.operador, e.sucursal))).toBe("SIN_PERMISO");
    expect(codigoDe(await movimientos(e.operador, e.sucursal, hoy, hoy))).toBe("SIN_PERMISO");
    expect((await existencias(e.administrador, e.sucursal)).ok).toBe(true);
    expect((await movimientos(e.administrador, e.sucursal, hoy, hoy)).ok).toBe(true);
    expect(await c.auditoria(e.empresa, "EXISTENCIAS_DE_STOCK_EXPORTADAS")).toHaveLength(1);
  });

  it("alcance: quien tiene una sola sucursal no baja la otra, ni queda auditado", async () => {
    const { e } = await armar();
    const hoy = await hoyDe(e.empresa);
    expect((await existencias(e.administradorDeUnaSucursal, e.sucursal)).ok).toBe(true);
    expect(codigoDe(await existencias(e.administradorDeUnaSucursal, e.otraSucursal))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(
      codigoDe(await movimientos(e.administradorDeUnaSucursal, e.otraSucursal, hoy, hoy)),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(await c.auditoria(e.empresa, "MOVIMIENTOS_DE_STOCK_EXPORTADOS")).toHaveLength(0);
  });

  it("aislamiento: con la sucursal de otra empresa no sale ningún dato", async () => {
    const a = await armar();
    const b = await armar();
    const hoy = await hoyDe(a.e.empresa);
    expect(valorDe(await existencias(b.e.gerente, a.e.sucursal)).filas).toEqual([]);
    expect(valorDe(await movimientos(b.e.gerente, a.e.sucursal, hoy, hoy)).movimientos).toEqual([]);
  });

  it("período: cada error dice qué corregir y no queda auditado", async () => {
    const { e } = await armar();
    for (const [desde, hasta, codigo] of [
      ["2026-01-01", "2027-01-01", "PERIODO_DE_EXPORTACION_DEMASIADO_LARGO"],
      ["2026-02-01", "2026-01-01", "PERIODO_DE_EXPORTACION_AL_REVES"],
      ["2026-13-01", "2026-13-02", "PERIODO_DE_EXPORTACION_INVALIDO"],
    ] as const) {
      expect(codigoDe(await movimientos(e.gerente, e.sucursal, desde, hasta))).toBe(codigo);
    }
    expect((await movimientos(e.gerente, e.sucursal, "2026-01-01", "2026-12-31")).ok).toBe(true);
    expect(await c.auditoria(e.empresa, "MOVIMIENTOS_DE_STOCK_EXPORTADOS")).toHaveLength(1);
  });

  it("tope: por encima rechaza el pedido entero, sin archivo cortado ni auditoría", async () => {
    const { e } = await armar();
    const hoy = await hoyDe(e.empresa);
    const dependencias = { transacciones: c.entorno as never, reglas: c.reglas };
    expect(
      codigoDe(
        await armarExportarExistencias(dependencias, 1)(e.gerente, { sucursalId: e.sucursal }),
      ),
    ).toBe("EXPORTACION_DE_STOCK_DEMASIADO_GRANDE");
    expect(
      codigoDe(
        await armarExportarMovimientos(dependencias, 1)(e.gerente, {
          sucursalId: e.sucursal,
          desde: hoy,
          hasta: hoy,
        }),
      ),
    ).toBe("EXPORTACION_DE_STOCK_DEMASIADO_GRANDE");
    expect(await c.auditoria(e.empresa, "EXISTENCIAS_DE_STOCK_EXPORTADAS")).toHaveLength(0);
    expect(await c.auditoria(e.empresa, "MOVIMIENTOS_DE_STOCK_EXPORTADOS")).toHaveLength(0);
  });

  const libro = (empresa: string) =>
    c.filas(
      `select (select count(*) from movimiento_de_stock where empresa_id = $1) as movimientos,
              (select sum(existencia)::text from saldo_de_stock where empresa_id = $1) as existencia`,
      [empresa],
    );

  it("I6: exportar dos veces las existencias da las mismas filas, deja dos registros de auditoría sin los datos y no cambia el stock", async () => {
    const { e } = await armar();
    const antes = await libro(e.empresa);
    const [uno, dos] = await Promise.all([
      existencias(e.gerente, e.sucursal),
      existencias(e.gerente, e.sucursal),
    ]);
    expect(valorDe(uno)).toEqual(valorDe(dos));
    const registros = await c.auditoria(e.empresa, "EXISTENCIAS_DE_STOCK_EXPORTADAS");
    expect(registros).toHaveLength(2);
    expect(registros[0]?.["despues"]).toEqual({ sucursal: e.sucursal, filas: 2 });
    expect(await libro(e.empresa)).toEqual(antes);
  });

  it("I6: exportar dos veces los movimientos da las mismas filas, deja dos registros de auditoría sin los datos y no cambia el libro", async () => {
    const { e } = await armar();
    const hoy = await hoyDe(e.empresa);
    const antes = await libro(e.empresa);
    const [uno, dos] = await Promise.all([
      movimientos(e.gerente, e.sucursal, hoy, hoy),
      movimientos(e.gerente, e.sucursal, hoy, hoy),
    ]);
    expect(valorDe(uno)).toEqual(valorDe(dos));
    const registros = await c.auditoria(e.empresa, "MOVIMIENTOS_DE_STOCK_EXPORTADOS");
    expect(registros).toHaveLength(2);
    expect(registros[0]?.["despues"]).toEqual({
      sucursal: e.sucursal,
      desde: hoy,
      hasta: hoy,
      filas: 2,
    });
    expect(await libro(e.empresa)).toEqual(antes);
  });

  it("concurrencia: una entrada a la vez que la descarga no la deja a medias ni se pierde", async () => {
    const { e, deposito, conCosto } = await armar();
    c.armarBarrera(2);
    try {
      const [salida, entrada] = await Promise.all([
        existencias(e.gerente, e.sucursal),
        c.casos.registrarEntrada(e.gerente, {
          clave: nuevoId(),
          depositoId: deposito,
          motivo: "COMPRA",
          renglones: [renglon(conCosto.producto, "10", "125")],
        }),
      ]);
      expect(entrada.ok).toBe(true);
      // La foto es la de antes o la de después, entera: existencia y valor juntos.
      const fila = valorDe(salida).filas.find((f) => f.costoUnitario !== null);
      expect([
        ["10.0000", "1250.00"],
        ["20.0000", "2500.00"],
      ]).toContainEqual([fila?.existencia, fila?.valor]);
    } finally {
      c.soltarBarrera();
    }
    expect(valorDe(await existencias(e.gerente, e.sucursal)).valorTotal).toBe("2500.00");
  });
});
