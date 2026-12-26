import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, inject, it } from "vitest";
import {
  crearManejadorDeEnviarPedidoDePago,
  crearRepasoDeFacturasCambiadas,
} from "../../src/modulos/compras/publico";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { empresaId as comoEmpresaId } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * La reversión de 0281 FRENA con una sola fila en cualquiera de las tablas que borra. El caso que antes pasaba de largo: sin ninguna cuenta cargada, con un aviso a Administración y lo contestado al registrar un pago.
 */
const base = inject("baseDePruebas");
const REVERSION = join("reversiones", "0281_revertir_cuenta_bancaria_y_rebotes.sql");

describe.skipIf(base === null)("reversión de 0281", () => {
  it("con un aviso y una respuesta de pago registrados frena (55000) y no cambia nada", async () => {
    // El montaje ya trae su base propia: la reversión se corre ahí, con su dueño.
    const c = await montarCompras(base as NonNullable<typeof base>);
    const { dueno } = c;
    try {
      const m = await armarMundo(c);
      valorDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
          direccion: "administracion@hotel.test",
        }),
      );
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const pedido = valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: factura, importe: "100.00" }],
        }),
      ).pedidos[0];
      // El pedido tiene que haber salido: el repaso mira solo pedidos enviados.
      const enviar = crearManejadorDeEnviarPedidoDePago({
        transacciones: c.entorno,
        correo: crearCorreoFalso(),
        libroDeProveedores: crearLibroDeProveedores(),
        almacen: c.almacen,
        dominioDeRespuestas: "respuestas.hotel.test",
        maximoDeIntentos: 5,
      });
      await enviar(
        {
          id: nuevoId(),
          tipo: "enviar_pedido_de_pago",
          empresaId: comoEmpresaId(m.e.empresa),
          datos: { pedidoId: pedido?.pedidoId ?? "" },
          intentos: 1,
        } as Parameters<typeof enviar>[0],
        new Date(),
      );
      expect(
        codigoDe(
          await c.casos.declararPago(m.e.gerente, {
            comprobanteId: factura,
            clave: nuevoId(),
            fechaDePago: "2026-10-11",
            medio: "OTRO",
            delPedido: { pedidoId: pedido?.pedidoId ?? "", esElPago: false },
          }),
        ),
      ).toBe("ok");
      const repasar = crearRepasoDeFacturasCambiadas({
        transacciones: c.entorno,
        libroDeProveedores: crearLibroDeProveedores(),
      });
      valorDe(
        await repasar({
          tipo: "OPERATIVO",
          empresaId: comoEmpresaId(m.e.empresa),
          personaId: null,
          marcaDeEntrada: null,
          ahora: new Date(),
        }),
      );
      const foto = async () =>
        (
          await dueno.query<Record<string, string>>(
            `select (select count(*) from aviso_de_cambio) as avisos,
                    (select count(*) from respuesta_de_pago_sobre_pedido) as respuestas,
                    (select count(*) from cuenta_bancaria_del_proveedor) as cuentas,
                    (select count(*) from migracion where nombre like '0281%') as registrada`,
          )
        ).rows[0];
      const antes = await foto();
      expect(antes).toEqual({ avisos: "1", respuestas: "1", cuentas: "0", registrada: "1" });
      const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
      const fallo = await dueno.query(reversion).then(
        () => null,
        (error: unknown) => error as { code?: string; message?: string },
      );
      expect(fallo?.code).toBe("55000");
      expect(fallo?.message).toContain("no se revierte sin decisión del dueño");
      expect(await foto()).toEqual(antes);
    } finally {
      await c.cerrar();
    }
  });
});
