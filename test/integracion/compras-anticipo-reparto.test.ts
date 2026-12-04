import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras CP-2a-3, el reparto del anticipo entre sucursales (cambia DEC-COM-041): igual que el de un gasto, porcentaje a mano que suma 100, con el sobrante de centavos a la primera sucursal (la de id menor); sin porcentajes
 * sigue valiendo partes iguales. Se rechazan los que no suman 100, los repetidos, los mal formados, «sin sucursal» combinada con sucursales, una sucursal fuera del alcance y la que no existe. Entra a la huella solo si viene.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: el reparto a mano del anticipo", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string => codigoDe(r);
  const anticipo = (m: MundoDePagos, extra: Record<string, unknown>, importe = "1000.00") => {
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      medios: [{ medio: "TRANSFERENCIA", importe }],
      ...extra,
    });
    void _i;
    return c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never);
  };
  /** El saldo a favor por sucursal, en positivo, ordenado por sucursal. */
  const porSucursal = async (m: MundoDePagos): Promise<Record<string, string>> => {
    const filas = await c.filas<{ s: string | null; saldo: string }>(
      "select sucursal_id as s, (-saldo)::text as saldo from saldo_de_parte_por_centro_de_costo where parte_id = $1",
      [m.proveedor],
    );
    return Object.fromEntries(filas.map((f) => [f.s ?? "sin", f.saldo]));
  };
  /** La sucursal de id menor: la primera del orden fijo, la que se queda con el sobrante. */
  const primera = (m: MundoDePagos): string =>
    String(m.e.sucursal) < String(m.e.otraSucursal)
      ? String(m.e.sucursal)
      : String(m.e.otraSucursal);
  const segunda = (m: MundoDePagos): string =>
    primera(m) === String(m.e.sucursal) ? String(m.e.otraSucursal) : String(m.e.sucursal);

  it("con porcentajes a mano el saldo a favor se reparte 60 / 40 por sucursal", async () => {
    const m = await armarMundo(c);
    valorDe(
      await anticipo(m, {
        porcentajes: [
          { sucursalId: m.e.sucursal, porcentaje: "60" },
          { sucursalId: m.e.otraSucursal, porcentaje: "40.00" },
        ],
      }),
    );
    expect(await porSucursal(m)).toEqual({
      [String(m.e.sucursal)]: "600.00",
      [String(m.e.otraSucursal)]: "400.00",
    });
  });

  it("el sobrante de centavos va a la primera sucursal (id menor): 1.000,01 al 50 / 50 deja 500,01 y 500,00", async () => {
    const m = await armarMundo(c);
    valorDe(
      await anticipo(
        m,
        {
          porcentajes: [
            { sucursalId: m.e.sucursal, porcentaje: "50" },
            { sucursalId: m.e.otraSucursal, porcentaje: "50" },
          ],
        },
        "1000.01",
      ),
    );
    expect(await porSucursal(m)).toEqual({ [primera(m)]: "500.01", [segunda(m)]: "500.00" });
  });

  it("sin porcentajes sigue valiendo partes iguales (compatibilidad), y «sin sucursal» al 100 % queda sin sucursal", async () => {
    const m = await armarMundo(c);
    valorDe(await anticipo(m, { sucursalIds: [m.e.sucursal, m.e.otraSucursal] }));
    expect(await porSucursal(m)).toEqual({
      [String(m.e.sucursal)]: "500.00",
      [String(m.e.otraSucursal)]: "500.00",
    });
    const sin = await armarMundo(c);
    valorDe(await anticipo(sin, { porcentajes: [{ sucursalId: null, porcentaje: "100" }] }));
    expect(await porSucursal(sin)).toEqual({ sin: "1000.00" });
  });

  it("rechaza lo que no suma 100, los repetidos, los mal formados, «sin sucursal» combinada, porcentajes con sucursalIds y una sucursal que no existe; no escribe nada", async () => {
    const m = await armarMundo(c);
    const s = String(m.e.sucursal);
    const o = String(m.e.otraSucursal);
    const casos: [Record<string, unknown>[], string, Record<string, unknown>?][] = [
      [
        [
          { sucursalId: s, porcentaje: "60" },
          { sucursalId: o, porcentaje: "30" },
        ],
        "IMPUTACION_DE_PAGO_INVALIDA",
      ],
      [
        [
          { sucursalId: s, porcentaje: "50" },
          { sucursalId: s, porcentaje: "50" },
        ],
        "IMPUTACION_DE_PAGO_INVALIDA",
      ],
      [[{ sucursalId: s, porcentaje: "100.001" }], "IMPUTACION_DE_PAGO_INVALIDA"],
      [[{ sucursalId: s, porcentaje: "0" }], "IMPUTACION_DE_PAGO_INVALIDA"],
      [[{ sucursalId: s, porcentaje: "abc" }], "IMPUTACION_DE_PAGO_INVALIDA"],
      [[{ sucursalId: "no-es-un-id", porcentaje: "100" }], "IMPUTACION_DE_PAGO_INVALIDA"],
      [
        [
          { sucursalId: null, porcentaje: "50" },
          { sucursalId: s, porcentaje: "50" },
        ],
        "IMPUTACION_DE_PAGO_INVALIDA",
      ],
      [[], "IMPUTACION_DE_PAGO_INVALIDA"],
      [[{ sucursalId: s, porcentaje: "100" }], "IMPUTACION_DE_PAGO_INVALIDA", { sucursalIds: [s] }],
      [[{ sucursalId: nuevoId(), porcentaje: "100" }], "SUCURSAL_NO_ENCONTRADA"],
    ];
    for (const [porcentajes, esperado, extra] of casos) {
      expect(codigo(await anticipo(m, { porcentajes, ...extra }))).toBe(esperado);
    }
    expect(
      await c.contar("select count(*) as n from pago_a_proveedor where empresa_id = $1", [
        m.e.empresa,
      ]),
    ).toBe(0);
  });

  it("ALCANCE: quien no alcanza una de las sucursales del reparto no puede registrar el anticipo", async () => {
    const m = await armarMundo(c);
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      porcentajes: [
        { sucursalId: m.e.sucursal, porcentaje: "50" },
        { sucursalId: m.e.otraSucursal, porcentaje: "50" },
      ],
    });
    void _i;
    try {
      expect(
        codigo(await c.casos.registrarAnticipoAProveedor(m.e.administrador, pedido as never)),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      // Dentro de su alcance, sí.
      const propio = {
        ...pedido,
        clave: nuevoId(),
        porcentajes: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      };
      valorDe(await c.casos.registrarAnticipoAProveedor(m.e.administrador, propio as never));
    } finally {
      c.alcances.delete(persona);
    }
  });

  it("IDEMPOTENCIA: el mismo pedido con porcentajes dos veces deja un anticipo; con otros porcentajes o sin ellos, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      porcentajes: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    void _i;
    const primero = valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never),
    );
    const otra = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    expect(otra).toMatchObject({ pagoId: primero.pagoId, yaExistia: true });
    // Los mismos porcentajes escritos distinto (60.00) son el mismo pedido.
    const igual = {
      ...pedido,
      porcentajes: [
        { sucursalId: m.e.otraSucursal, porcentaje: "40.00" },
        { sucursalId: m.e.sucursal, porcentaje: "60.00" },
      ],
    };
    expect(
      valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, igual as never)),
    ).toMatchObject({
      yaExistia: true,
    });
    const distinto = {
      ...pedido,
      porcentajes: [
        { sucursalId: m.e.sucursal, porcentaje: "70" },
        { sucursalId: m.e.otraSucursal, porcentaje: "30" },
      ],
    };
    expect(codigo(await c.casos.registrarAnticipoAProveedor(m.e.gerente, distinto as never))).toBe(
      "CLAVE_REUTILIZADA",
    );
    const sinPorcentajes = {
      ...pedido,
      porcentajes: undefined,
      sucursalIds: [m.e.sucursal, m.e.otraSucursal],
    };
    expect(
      codigo(await c.casos.registrarAnticipoAProveedor(m.e.gerente, sinPorcentajes as never)),
    ).toBe("CLAVE_REUTILIZADA");
  });
});
