import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import {
  crearCuentaDelProveedor,
  type DependenciasDeCuentaDelProveedor,
} from "../../src/composicion/cuenta-del-proveedor";

/**
 * Compras CP-4a, la lectura de los saldos a favor que se pueden reintegrar (creditosReintegrablesDelProveedor): ofrece el anticipo y el excedente de un pago con lo que les queda abierto, del más antiguo al más nuevo, y NO
 * ofrece lo que el caso de uso rechazaría (la retención, lo que pagó facturas, un ajuste manual, lo agotado). Solo gerente y administrador con alcance sobre TODAS la leen; otra empresa, «no encontrado».
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: la lectura de saldos a favor reintegrables", () => {
  let c: MontajeDeCompras;
  let lectura: ReturnType<typeof crearCuentaDelProveedor>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    lectura = crearCuentaDelProveedor({
      transacciones: c.entorno as unknown as DependenciasDeCuentaDelProveedor["transacciones"],
      reglas: c.reglas,
    });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const anticipo = async (
    m: MundoDePagos,
    extra: Record<string, unknown> = {},
  ): Promise<string> => {
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, extra);
    void _i;
    return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never)).pagoId;
  };
  const leer = async (m: MundoDePagos) => {
    const lista = valorDe(
      await lectura.creditosReintegrablesDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    if (lista === null) throw new Error("se esperaba la lista del proveedor");
    return lista;
  };

  it("ofrece el anticipo y el excedente de un pago con lo que les queda abierto, y baja cuando se reintegra", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "100.00", "121.00");
    const pago = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
          imputaciones: [{ comprobanteId: f, importe: "121.00" }],
        }) as never,
      ),
    );
    const a = await anticipo(m);
    const lista = await leer(m);
    expect(lista.proveedorId).toBe(m.proveedor);
    // El mismo día, el desempate es fijo pero por id: se compara sin depender del orden entre los dos.
    expect(
      lista.creditos
        .map((x) => [x.tipo, x.id, x.orden, x.importe, x.abierto])
        .sort((x, y) => String(x[2]).localeCompare(String(y[2]))),
    ).toEqual([
      ["PAGO_A_CUENTA", a, 1, "1000.00", "1000.00"],
      ["PAGO_A_CUENTA", pago.pagoId, 2, "379.00", "379.00"],
    ]);
    expect(lista.creditos.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.fecha))).toBe(true);
    valorDe(
      await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "300.00" }],
        creditos: [{ tipo: "PAGO_A_CUENTA", id: a, orden: 1, importe: "300.00" }],
        motivo: "El proveedor devolvió el anticipo",
      } as never),
    );
    expect((await leer(m)).creditos.map((x) => x.abierto).sort()).toEqual(["379.00", "700.00"]);
  });

  it("el estado de cuenta ya trae el id del reintegro como origen de su movimiento (la pantalla lo usa para anular)", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const r = valorDe(
      await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "300.00" }],
        creditos: [{ tipo: "PAGO_A_CUENTA", id: a, orden: 1, importe: "300.00" }],
        motivo: "El proveedor devolvió el anticipo",
      } as never),
    );
    const estado = valorDe(
      await lectura.estadoDeCuentaDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    const fila = estado?.movimientos.find((x) => x.clase === "REINTEGRO_DE_PROVEEDOR");
    expect(fila).toMatchObject({
      origenTipo: "compras.reintegro",
      origenId: r.reintegroId,
      naturaleza: "ORIGINAL",
      importe: "300.00",
    });
  });

  it("NO ofrece la retención, lo que pagó facturas, un ajuste manual a favor ni lo agotado", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "100.00", "121.00");
    await anticipo(m, { retenciones: [retencion({ importe: "100.00" })] });
    // Lo que pagó una factura (su asiento 1) no es un saldo a favor.
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "121.00" }],
          imputaciones: [{ comprobanteId: f, importe: "121.00" }],
        }) as never,
      ),
    );
    valorDe(
      await c.casos.ajustarSaldoDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        direccion: "DEBEMOS_MENOS",
        importe: "500.00",
        motivo: "Bonificación acordada",
      }),
    );
    const agotado = await anticipo(m, { medios: [{ medio: "QR", importe: "50.00" }] });
    valorDe(
      await c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "50.00" }],
        creditos: [{ tipo: "PAGO_A_CUENTA", id: agotado, orden: 1, importe: "50.00" }],
        motivo: "El proveedor devolvió el anticipo",
      } as never),
    );
    // El saldo a favor total es mucho mayor, pero nada de eso es reintegrable.
    expect((await leer(m)).creditos.map((x) => x.id)).toEqual([
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]);
    const solo = (await leer(m)).creditos[0];
    expect(solo).toMatchObject({ tipo: "PAGO_A_CUENTA", orden: 1, abierto: "1000.00" });
  });

  it("sin créditos devuelve una lista vacía, y un proveedor de otra empresa o inexistente es null", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    expect((await leer(m)).creditos).toEqual([]);
    await anticipo(otra);
    expect(
      valorDe(
        await lectura.creditosReintegrablesDelProveedor(m.e.gerente, {
          proveedorId: otra.proveedor,
        }),
      ),
    ).toBeNull();
    expect(
      valorDe(
        await lectura.creditosReintegrablesDelProveedor(m.e.gerente, { proveedorId: nuevoId() }),
      ),
    ).toBeNull();
    expect(
      codigoDe(
        await lectura.creditosReintegrablesDelProveedor(m.e.gerente, {
          proveedorId: "no-es-un-uuid",
        }),
      ),
    ).toBe("IDENTIFICADOR_INVALIDO");
  });

  it("AUTORIZACIÓN Y ALCANCE: el operador y quien no alcanza todas las sucursales se rechazan antes de leer", async () => {
    const m = await armarMundo(c);
    await anticipo(m);
    expect(
      codigoDe(
        await lectura.creditosReintegrablesDelProveedor(m.e.operador, { proveedorId: m.proveedor }),
      ),
    ).toBe("SIN_PERMISO");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(
        codigoDe(
          await lectura.creditosReintegrablesDelProveedor(m.e.administrador, {
            proveedorId: m.proveedor,
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    } finally {
      c.alcances.delete(persona);
    }
    expect(
      valorDe(
        await lectura.creditosReintegrablesDelProveedor(m.e.administrador, {
          proveedorId: m.proveedor,
        }),
      )?.creditos,
    ).toHaveLength(1);
  });
});
