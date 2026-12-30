import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import {
  crearManejadorDeAvisarCambio,
  crearManejadorDeEnviarPedidoDePago,
  crearRepasoDeFacturasCambiadas,
} from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresaId } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Aplicar un anticipo a una factura que está en un pedido de pago (DEC-COM-259; 0282), por los casos de uso reales sobre la base real: la pregunta, la idempotencia, dos actores a la vez y el repaso de avisos.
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

describe.skipIf(base === null)("compras: aplicar un anticipo a una factura pedida", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  const contar = (m: MundoDePagos, tabla: string) =>
    c.contar(`select count(*) as n from ${tabla} where empresa_id = $1`, [m.e.empresa]);

  /** Un anticipo de 1.000, una factura de 12.100 pedida (y enviada) por 12.000: aplicar 400 deja menos de lo pedido. */
  const armar = async () => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.test",
      }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const { imputaciones: _i, ...adelanto } = pagoACuenta(m, {});
    void _i;
    const anticipo = valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, adelanto as never),
    ).pagoId;
    const pedidoId =
      valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: factura, importe: "12000.00" }],
        }),
      ).pedidos[0]?.pedidoId ?? "";
    await crearManejadorDeEnviarPedidoDePago({
      transacciones: c.entorno,
      correo: crearCorreoFalso(),
      libroDeProveedores: crearLibroDeProveedores(),
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.hotel.test",
      maximoDeIntentos: 5,
    })(
      {
        id: nuevoId(),
        tipo: "enviar_pedido_de_pago",
        empresaId: comoEmpresaId(m.e.empresa),
        datos: { pedidoId },
        intentos: 1,
      },
      new Date(),
    );
    const aplicar = (
      importe: string,
      esElPago?: boolean,
      clave: string = nuevoId(),
      pedido = pedidoId,
    ) =>
      c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave,
        pagoId: anticipo,
        comprobanteId: factura,
        importe,
        ...(esElPago === undefined ? {} : { delPedido: [{ pedidoId: pedido, esElPago }] }),
      });
    const repasar = async () =>
      valorDe(
        await crearRepasoDeFacturasCambiadas({
          transacciones: c.entorno,
          libroDeProveedores: crearLibroDeProveedores(),
        })({
          tipo: "OPERATIVO",
          empresaId: comoEmpresaId(m.e.empresa),
          personaId: null,
          marcaDeEntrada: null,
          ahora: new Date(),
        }),
      ).avisos;
    return { m, factura, anticipo, pedidoId, aplicar, repasar };
  };

  it("sin la respuesta, o con la de otro pedido, no queda nada aplicado ni contestado", async () => {
    const { m, aplicar } = await armar();
    expect(codigo(await aplicar("400.00"))).toBe("ANTICIPO_EL_PEDIDO_CAMBIO");
    expect(codigo(await aplicar("400.00", false, nuevoId(), nuevoId()))).toBe(
      "ANTICIPO_EL_PEDIDO_CAMBIO",
    );
    expect(await contar(m, "respuesta_de_aplicacion_sobre_pedido")).toBe(0);
    // El anticipo sigue entero: se puede aplicar completo.
    expect(codigo(await aplicar("1000.00", true))).toBe("ok");
  });

  it("el mismo envío dos veces (también a la vez) aplica y contesta UNA vez; la misma clave con otra respuesta es CLAVE_REUTILIZADA", async () => {
    const { m, aplicar, repasar } = await armar();
    const clave = nuevoId();
    const dos = await Promise.all([
      aplicar("400.00", false, clave),
      aplicar("400.00", false, clave),
    ]);
    expect(dos.map(codigo)).toEqual(["ok", "ok"]);
    expect(dos.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
    expect(await contar(m, "respuesta_de_aplicacion_sobre_pedido")).toBe(1);
    expect(codigo(await aplicar("400.00", true, clave))).toBe("CLAVE_REUTILIZADA");
    expect(codigo(await aplicar("400.00", undefined, clave))).toBe("CLAVE_REUTILIZADA");
    // «No es el pago del pedido»: el repaso avisa una sola vez.
    expect(await repasar()).toBe(1);
    expect(await repasar()).toBe(0);
  });

  it("«no» le llega a Administración: el aviso sale por correo, una sola vez, con lo que queda por pagar", async () => {
    const { m, aplicar, repasar } = await armar();
    valorDe(await aplicar("400.00", false));
    expect(await repasar()).toBe(1);
    const [aviso] = await c.filas<{ id: string }>(
      "select id from aviso_de_cambio where empresa_id = $1",
      [m.e.empresa],
    );
    const correo = crearCorreoFalso();
    const avisar = crearManejadorDeAvisarCambio({
      transacciones: c.entorno,
      correo,
      dominioDeRespuestas: "respuestas.hotel.test",
      maximoDeIntentos: 5,
    });
    const trabajo = {
      id: nuevoId(),
      tipo: "avisar_cambio_de_factura",
      empresaId: comoEmpresaId(m.e.empresa),
      datos: { avisoId: aviso?.id },
      intentos: 1,
    } as unknown as Parameters<typeof avisar>[0];
    expect(await avisar(trabajo, new Date())).toEqual({ tipo: "HECHO" });
    await avisar(trabajo, new Date());
    expect(correo.enviados()).toHaveLength(1);
    expect(correo.enviados()[0]?.mensaje.texto).toContain("$ 11.700,00");
  });

  it("«sí» no avisa; «no» deshecho antes del repaso tampoco", async () => {
    const si = await armar();
    valorDe(await si.aplicar("400.00", true));
    expect(await si.repasar()).toBe(0);
    const no = await armar();
    valorDe(await no.aplicar("400.00", false));
    valorDe(
      await c.casos.deshacerAplicacionDeAnticipo(no.m.e.gerente, {
        clave: nuevoId(),
        pagoId: no.anticipo,
        comprobanteId: no.factura,
        motivo: "Se aplicó a la factura equivocada",
      }),
    );
    expect(await no.repasar()).toBe(0);
  });

  it("dos aplicaciones a la vez del mismo anticipo no pasan de lo que tiene", async () => {
    const { m, aplicar } = await armar();
    const dos = await Promise.all([aplicar("700.00", false), aplicar("700.00", false)]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(await contar(m, "respuesta_de_aplicacion_sobre_pedido")).toBe(1);
  });

  it("aplicar y deshacer a la vez: termina coherente y sin respuestas de más", async () => {
    const { m, factura, anticipo, aplicar } = await armar();
    valorDe(await aplicar("400.00", false));
    const [deshecho, aplicado] = await Promise.all([
      c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
        clave: nuevoId(),
        pagoId: anticipo,
        comprobanteId: factura,
        motivo: "Se aplicó a la factura equivocada",
      }),
      aplicar("600.00", false),
    ]);
    expect([codigo(deshecho), codigo(aplicado)]).toEqual(["ok", "ok"]);
    expect(await contar(m, "respuesta_de_aplicacion_sobre_pedido")).toBe(2);
  });

  it("un pedido anulado ya no se pregunta: se aplica sin respuesta y contestarlo es «el pedido cambió»", async () => {
    const { m, pedidoId, aplicar } = await armar();
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, {
        pedidoId,
        motivo: "Se pidió de más",
      }),
    );
    expect(codigo(await aplicar("400.00", false))).toBe("ANTICIPO_EL_PEDIDO_CAMBIO");
    expect(codigo(await aplicar("400.00"))).toBe("ok");
    expect(await contar(m, "respuesta_de_aplicacion_sobre_pedido")).toBe(0);
  });

  it("REVERSIÓN de 0282: con una respuesta registrada frena (55000) y no cambia nada; vacía, quita la tabla y se puede volver a aplicar", async () => {
    const leer = (ruta: string) =>
      readFile(join(import.meta.dirname, "../../migraciones", ruta), "utf8");
    const revertir = await leer(
      "reversiones/0282_revertir_respuesta_de_aplicacion_sobre_pedido.sql",
    );
    const { aplicar, m } = await armar();
    valorDe(await aplicar("400.00", false));
    await expect(c.dueno.query(revertir)).rejects.toMatchObject({ code: "55000" });
    expect(await contar(m, "respuesta_de_aplicacion_sobre_pedido")).toBe(1);
    // En una base propia sin respuestas: sale y vuelve.
    const limpia = await montarCompras(base as NonNullable<typeof base>);
    try {
      await limpia.dueno.query(revertir);
      await expect(limpia.dueno.query(revertir)).rejects.toMatchObject({ code: "55000" });
      await limpia.dueno.query(await leer("0282_respuesta_de_aplicacion_sobre_pedido.sql"));
      await limpia.dueno.query(revertir);
    } finally {
      await limpia.cerrar();
    }
  });
});
