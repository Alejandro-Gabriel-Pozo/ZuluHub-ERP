import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { crearManejadorDeEnviarPedidoDePago } from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresaId } from "../../src/primitivas/identificadores/marca";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import {
  cerrarElPedidoDePago,
  fichaDelPedidoDePago,
  listarLosPedidosDePago,
} from "../../src/composicion/pedidos-de-pago-web";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { numeroUnico } from "./unicos";
import { armarMundo, gastoDe, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * «Pedidos de pago» por la composición web y con base real: lo que muestran la lista y el detalle, que cerrar dos veces (también dos personas a la vez) deja UN cierre y UNA auditoría, y que ni quien no tiene permiso
 * ni otra empresa ven o cierran.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("pedidos de pago: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base !== null) c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const dependencias = () => ({
    casosDeUso: () => c.casos,
    consultas: () => c.consultas,
    respuesta: { registrar: () => undefined },
  });
  const conPedido = async (importe = "100.00") => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedidoId =
      valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: factura, importe }],
        }),
      ).pedidos[0]?.pedidoId ?? "";
    return { m, factura, pedidoId };
  };
  const cierres = (m: MundoDePagos) =>
    c.contar("select count(*) as n from cierre_de_pedido where empresa_id = $1", [m.e.empresa]);

  it("la lista y el detalle muestran el pedido, sin secretos", async () => {
    const { m, factura, pedidoId } = await conPedido();
    const lista = await listarLosPedidosDePago(dependencias(), m.e.gerente);
    if (!lista.ok) throw new Error(JSON.stringify(lista.error));
    expect(lista.dato).toMatchObject([
      { pedidoId, total: "100.00", correo: "EN_COLA", anulado: false, cerrado: false },
    ]);
    expect(lista.dato[0]?.etiqueta).toMatch(/^PP-\d{6}$/);
    expect(lista.dato[0]?.proveedor).not.toBeNull();
    const ficha = await fichaDelPedidoDePago(dependencias(), m.e.gerente, pedidoId);
    if (!ficha.ok) throw new Error(JSON.stringify(ficha.error));
    expect(ficha.dato).toMatchObject({
      pedidoId,
      nota: null,
      motivoDeAnulacion: null,
      envios: [],
      facturas: [{ comprobanteId: factura, importe: "100.00" }],
    });
    expect(Object.keys(ficha.dato).sort()).toEqual([
      "actualizable",
      "anulado",
      "avisos",
      "cerrado",
      "correo",
      "envios",
      "etiqueta",
      "facturas",
      "faltanLosDatos",
      "motivoDeAnulacion",
      "nota",
      "numeroDeEnvio",
      "pagadas",
      "paraResolver",
      "pedidoId",
      "proveedor",
      "proveedorId",
      "registradoEn",
      "total",
    ]);
  });

  it("el detalle dice lo pagado y lo pendiente con la deuda de hoy; un pago repetido no suma dos veces y el pedido anulado no dice nada", async () => {
    const { m, factura, pedidoId } = await conPedido();
    const ficha = async () => {
      const r = await fichaDelPedidoDePago(dependencias(), m.e.gerente, pedidoId);
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return r.dato;
    };
    expect((await ficha()).facturas[0]?.pago).toEqual({ pagado: "0.00", pendiente: "100.00" });
    expect((await ficha()).pagadas).toEqual({ n: 0, de: 1 });
    // La factura debe 12.100 y se pidieron 100: recién baja lo pendiente del pedido cuando se debe menos que eso.
    const pago = pagoACuenta(m, {
      medios: [{ medio: "TRANSFERENCIA", importe: "12040.00" }],
      imputaciones: [{ comprobanteId: factura, importe: "12040.00" }],
      delPedido: [{ pedidoId, esElPago: true }],
    }) as never;
    const dos = await Promise.all([
      c.casos.declararPagoACuenta(m.e.gerente, pago),
      c.casos.declararPagoACuenta(m.e.gerente, pago),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect((await ficha()).facturas[0]?.pago).toEqual({ pagado: "40.00", pendiente: "60.00" });
    expect((await ficha()).pagadas).toEqual({ n: 0, de: 1 });
    valorDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Se rehace" }));
    expect((await ficha()).facturas[0]?.pago).toBeNull();
    expect((await ficha()).pagadas).toBeNull();
  });

  it.each([["la nota entra antes del pago"], ["el pago entra antes que la nota"]])(
    "con nota de crédito y «Declarar pago» no dice que se pagó más de lo pagado: %s",
    async (orden) => {
      const { m, factura, pedidoId } = await conPedido("12100.00");
      const proveedorId = (
        await c.dueno.query(
          "select proveedor_id as p from comprobante_de_proveedor where id = $1",
          [factura],
        )
      ).rows[0] as { p: string };
      const nota = async () =>
        valorDe(
          await c.casos.registrarNotaDeCredito(m.e.gerente, {
            clave: nuevoId(),
            proveedorId: proveedorId.p,
            facturaId: factura,
            nota: {
              tipo: "NOTA_CREDITO_A",
              puntoDeVenta: 5,
              numero: numeroUnico(),
              fecha: "2026-11-10",
              importes: [{ alicuota: "0", neto: "1210.00" }],
              totalSegunNota: "1210.00",
            },
          }),
        );
      const pago = async () =>
        valorDe(
          await c.casos.declararPago(m.e.gerente, {
            clave: nuevoId(),
            comprobanteId: factura,
            fechaDePago: "2026-10-11",
            medio: "TRANSFERENCIA",
            delPedido: { pedidoId, esElPago: true },
          }),
        );
      if (orden.startsWith("la nota")) {
        await nota();
        await pago();
      } else {
        await pago();
        await nota();
      }
      const r = await fichaDelPedidoDePago(dependencias(), m.e.gerente, pedidoId);
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      expect(r.dato.facturas[0]?.pago).toBeNull();
      expect(r.dato.pagadas).toBeNull();
    },
  );

  it("un correo que no salió dice su causa (la que guardó el envío real); otra empresa no la ve", async () => {
    const { m, pedidoId } = await conPedido();
    const correo = {
      ...crearCorreoFalso(),
      enviar: () =>
        Promise.resolve({ tipo: "FALLO", definitivo: true, motivo: "rechazado" } as const),
    };
    await crearManejadorDeEnviarPedidoDePago({
      transacciones: c.entorno,
      correo,
      libroDeProveedores: crearLibroDeProveedores(),
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.ejemplo.test",
      maximoDeIntentos: 5,
    })(
      {
        id: nuevoId(),
        empresaId: comoEmpresaId(m.e.empresa),
        tipo: "enviar_pedido_de_pago",
        datos: { pedidoId },
        intentos: 1,
      },
      new Date("2026-12-23T15:00:00.000Z"),
    );
    const ficha = await fichaDelPedidoDePago(dependencias(), m.e.gerente, pedidoId);
    expect(ficha.ok && ficha.dato.envios.map((e) => [e.enviado, e.causa])).toEqual([
      [false, "PROVEEDOR_DE_CORREO"],
    ]);
    const otra = await armarMundo(c);
    expect((await fichaDelPedidoDePago(dependencias(), otra.e.gerente, pedidoId)).ok).toBe(false);
  });

  it("doble toque y dos personas a la vez: un cierre, una auditoría, y repetir no es un error", async () => {
    const { m, pedidoId } = await conPedido();
    const dos = await Promise.all([
      cerrarElPedidoDePago(dependencias(), m.e.gerente, { pedidoId }),
      cerrarElPedidoDePago(dependencias(), m.e.administrador, { pedidoId }),
    ]);
    expect(dos.map((r) => (r.ok ? r.dato.yaEstaba : null)).sort()).toEqual([false, true]);
    expect(await cerrarElPedidoDePago(dependencias(), m.e.gerente, { pedidoId })).toEqual({
      ok: true,
      dato: { yaEstaba: true },
    });
    expect(await cierres(m)).toBe(1);
    expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_CERRADO")).toHaveLength(1);
    const ficha = await fichaDelPedidoDePago(dependencias(), m.e.gerente, pedidoId);
    expect(ficha.ok && ficha.dato.cerrado).toBe(true);
  });

  it("el empleado, otra empresa, un id roto o un campo de más no ven ni cierran", async () => {
    const { m, pedidoId } = await conPedido();
    const otra = await armarMundo(c);
    expect((await listarLosPedidosDePago(dependencias(), m.e.operador)).ok).toBe(false);
    const ajena = await listarLosPedidosDePago(dependencias(), otra.e.gerente);
    expect(ajena.ok ? ajena.dato : null).toEqual([]);
    for (const quien of [m.e.operador, otra.e.gerente]) {
      expect((await fichaDelPedidoDePago(dependencias(), quien, pedidoId)).ok).toBe(false);
    }
    for (const [quien, crudo] of [
      [m.e.operador, { pedidoId }],
      [otra.e.gerente, { pedidoId }],
      [m.e.gerente, { pedidoId: "no-es-un-id" }],
      [m.e.gerente, { pedidoId, empresaId: otra.e.empresa }],
    ] as const) {
      expect((await cerrarElPedidoDePago(dependencias(), quien, crudo)).ok).toBe(false);
    }
    expect(await cierres(m)).toBe(0);
  });
});
