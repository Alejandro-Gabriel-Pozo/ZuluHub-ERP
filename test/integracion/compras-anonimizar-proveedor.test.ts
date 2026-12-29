import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { digitoVerificadorDeBloque } from "../../src/primitivas/banco/cbu";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * Anonimizar un proveedor (dueño, 26/12/2026, 3e: «Si hay facturas o pagos pendientes, no se anonimiza»). El saldo neto no alcanza: una factura impaga y un anticipo sin aplicar del mismo monto dan cero.
 */

const base = inject("baseDePruebas");
/** Un CBU inventado con sus dos verificadores bien calculados. */
const CBU = `0070001${String(digitoVerificadorDeBloque("0070001"))}0000000000001${String(digitoVerificadorDeBloque("0000000000001"))}`;
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("compras: anonimizar un proveedor", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const anonimizar = (m: MundoDePagos) =>
    c.clientes.anonimizarParte(m.e.gerente, {
      parteId: m.proveedor,
      motivo: "PEDIDO_DEL_TITULAR",
    });
  const anticipo = async (
    m: MundoDePagos,
    importe: string,
    extra: Record<string, unknown> = {},
  ): Promise<string> =>
    valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe }],
        ...extra,
      } as never),
    ).pagoId;
  const impedimentos = async (m: MundoDePagos) => {
    const r = await anonimizar(m);
    return r.ok ? null : (r.error as { impedimentos?: unknown }).impedimentos;
  };

  it("una factura impaga y un anticipo sin aplicar del mismo monto dan saldo cero y aun así impiden; aplicado el anticipo, anonimiza", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pagoId = await anticipo(m, "12100.00", { sucursalIds: [m.e.sucursal] });
    expect(await impedimentos(m)).toEqual([
      { modulo: "saldos_de_partes", motivo: "OPERACIONES_PENDIENTES" },
    ]);
    valorDe(
      await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave: nuevoId(),
        pagoId,
        comprobanteId: factura,
        importe: "12100.00",
      }),
    );
    expect(valorDe(await anonimizar(m))).toEqual({ yaEstabaAnonimizada: false });
    expect(valorDe(await anonimizar(m))).toEqual({ yaEstabaAnonimizada: true });
  });

  it("dos ajustes de saldo que se compensan no son facturas ni pagos pendientes", async () => {
    const m = await armarMundo(c);
    for (const direccion of ["DEBEMOS_MAS", "DEBEMOS_MENOS"]) {
      valorDe(
        await c.casos.ajustarSaldoDeProveedor(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          direccion: direccion as never,
          importe: "500.00",
          motivo: "Prueba",
        }),
      );
    }
    expect(valorDe(await anonimizar(m))).toEqual({ yaEstabaAnonimizada: false });
  });

  /** Un proveedor con correo en la ficha y un CBU cargado, sin nada pendiente. */
  const conCuenta = async () => {
    const m = await armarMundo(c);
    await c.filas("update parte set email = $2 where id = $1", [
      m.proveedor,
      "ventas@proveedor.test",
    ]);
    const { cuentaId } = valorDe(
      await c.casos.cargarCuentaBancaria(m.e.gerente, {
        proveedorId: m.proveedor,
        versionVista: 0,
        titular: "Proveedor de Prueba SA",
        cuitDelTitular: "30-50000000-3",
        banco: "Banco de Prueba",
        cbu: CBU,
      }),
    );
    return { m, cuentaId };
  };
  const confirmar = (m: MundoDePagos, cuentaId: string) =>
    c.casos.confirmarCuentaBancaria(m.e.gerente, {
      proveedorId: m.proveedor,
      cuentaId,
      medio: "EMAIL",
      contacto: "ventas@proveedor.test",
      como: "TELEFONO",
      atendio: "Marta",
      habladoEl: "2026-10-01",
      origenDelContacto: "FACTURA",
    });
  const confirmacionPorSql = (m: MundoDePagos, cuentaId: string) =>
    c.filas(
      `insert into confirmacion_de_cuenta (empresa_id, cuenta_id, medio, contacto, como, atendio, hablado_el, confirmado_por)
       select empresa_id, id, 'EMAIL', 'a@b.test', 'TELEFONO', 'Marta', '2026-10-01', cargado_por from cuenta_bancaria_del_proveedor where id = $1 and empresa_id = $2`,
      [cuentaId, m.e.empresa],
    );

  it("0284: anonimizado el proveedor, la base rechaza cargar, confirmar y marcar; el CBU cargado se conserva y el de otra empresa sigue operando", async () => {
    const { m, cuentaId } = await conCuenta();
    const otro = await conCuenta();
    valorDe(await anonimizar(m));
    const rechazo = { constraint: "cuenta_parte_anonimizada" };
    await expect(confirmacionPorSql(m, cuentaId)).rejects.toMatchObject(rechazo);
    await expect(
      c.filas(
        `insert into problema_de_cuenta (empresa_id, cuenta_id, avisado_por, detalle, registrado_por)
         select empresa_id, id, 'Juan', 'No anda', cargado_por from cuenta_bancaria_del_proveedor where id = $1`,
        [cuentaId],
      ),
    ).rejects.toMatchObject(rechazo);
    await expect(
      c.filas(
        `insert into cuenta_bancaria_del_proveedor (empresa_id, proveedor_id, version, titular, cuit_titular, banco, cbu, cargado_por)
         select empresa_id, proveedor_id, 2, titular, cuit_titular, banco, cbu, cargado_por from cuenta_bancaria_del_proveedor where id = $1`,
        [cuentaId],
      ),
    ).rejects.toMatchObject(rechazo);
    expect(codigoDe(await confirmar(m, cuentaId))).toBe("PROVEEDOR_NO_ENCONTRADO");
    expect(
      await c.filas("select 1 from cuenta_bancaria_del_proveedor where proveedor_id = $1", [
        m.proveedor,
      ]),
    ).toHaveLength(1);
    expect(codigoDe(await confirmar(otro.m, otro.cuentaId))).toBe("ok");
  });

  it("anonimizar y confirmar a la vez: o entra antes la confirmación, o se rechaza; nunca queda una posterior", async () => {
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const { m, cuentaId } = await conCuenta();
      const [baja, alta] = await Promise.all([anonimizar(m), confirmar(m, cuentaId)]);
      expect(baja.ok).toBe(true);
      expect(["ok", "PROVEEDOR_NO_ENCONTRADO"]).toContain(codigoDe(alta));
      const despues = await c.filas(
        `select 1 from confirmacion_de_cuenta k join parte p on p.id = $2 and p.empresa_id = k.empresa_id
          where k.cuenta_id = $1 and k.confirmado_en > p.anonimizada_en`,
        [cuentaId, m.proveedor],
      );
      expect(despues).toEqual([]);
    }
  });

  it("0284: la reversión saca la regla sin tocar datos, se puede repetir y volver a aplicar", async () => {
    const leer = (...partes: string[]) =>
      readFile(new URL(`../../migraciones/${partes.join("/")}`, import.meta.url), "utf8");
    const disparadores = () =>
      c.contar(
        "select count(*) as n from pg_trigger where tgname like '\\_0\\_parte\\_anonimizada\\_%' and tgfoid = 'cuenta_de_parte_anonimizada_rechaza_alta'::regproc",
        [],
      );
    expect(await disparadores()).toBe(3);
    const reversion = await leer("reversiones", "0284_revertir_cuenta_de_parte_anonimizada.sql");
    await c.filas(reversion);
    await c.filas(reversion);
    expect(
      await c.filas(
        "select 1 from pg_proc where proname = 'cuenta_de_parte_anonimizada_rechaza_alta'",
      ),
    ).toEqual([]);
    await c.filas(await leer("0284_cuenta_de_parte_anonimizada.sql"));
    expect(await disparadores()).toBe(3);
  });

  it("el CBU conservado no sale en un pedido nuevo, ni anulando después el pago de una factura vieja", async () => {
    const { m } = await conCuenta();
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.test",
      }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pago = valorDe(
      await c.casos.declararPago(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: factura,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    valorDe(await anonimizar(m));
    const pedir = () =>
      c.casos.enviarPedidoDePago(m.e.gerente, {
        clave: nuevoId().replaceAll("-", ""),
        facturas: [{ comprobanteId: factura, importe: "100.00" }],
      });
    expect(codigoDe(await pedir())).toBe("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
    // El libro no admite asientos de una parte anonimizada: el pago no se anula y la factura no vuelve a quedar pendiente.
    const anulado = await c.casos.anularPago(m.e.gerente, {
      pagoId: (pago as { pagoId: string }).pagoId,
      motivo: "Prueba",
    } as never);
    expect(anulado.ok).toBe(false);
    expect(codigoDe(await pedir())).toBe("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
    expect(
      await c.filas("select 1 from pedido_de_pago where empresa_id = $1", [m.e.empresa]),
    ).toEqual([]);
  });
});
