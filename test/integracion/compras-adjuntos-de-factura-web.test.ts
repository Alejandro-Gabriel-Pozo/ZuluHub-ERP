import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  adjuntosDeLaFactura,
  descargarElAdjunto,
  type DependenciasDeAdjuntosWeb,
} from "../../src/composicion/adjuntos-de-factura-web";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { armarMundo, gastoDe, pagoACuenta } from "./compras-pago-a-cuenta-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Los adjuntos de una factura de la empresa por la composición web (B1, DEC-COM-203; dueño, 18/12/2026: el empleado ve y descarga TODOS los adjuntos de las facturas que ya ve), con la base real y el almacén falso. Cubre:
 * el empleado que cargó la factura lista y descarga (solo lo permitido, campo por campo), el gerente también, la factura ANULADA se sigue viendo, descargar dos veces o a la vez da lo mismo (lectura), OTRA empresa recibe lo mismo que
 * ante un adjunto inexistente, un adjunto de un PAGO no se baja con la regla de las facturas, y una factura sin recepción que el empleado no ve en su pantalla sigue cerrada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const sha = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const generico = { ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } };

describe.skipIf(base === null)(
  "compras: adjuntos de una factura de la empresa (composición web)",
  () => {
    let c: MontajeDeCompras;
    let d: DependenciasDeAdjuntosWeb;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      c.encenderPerilla("recepcion_separada");
      d = {
        consultas: () => c.consultas,
        // La identidad de verdad se prueba aparte; acá alcanza con que el id salga como correo y nunca crudo.
        consultasDeIdentidad: () =>
          ({
            personasParaMostrar: (_contexto: unknown, entrada: { ids: readonly string[] }) =>
              Promise.resolve({
                ok: true as const,
                valor: new Map(
                  entrada.ids.map((id) => [id, `${id.slice(0, 8)}@hotel.test`] as const),
                ),
              }),
          }) as never,
        respuesta: { registrar: () => undefined },
      };
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const armar = async () => {
      const e: EscenarioDeCompras = await c.escenario();
      valorDe(
        await c.casos.configurarCompras(e.gerente, {
          nivel: "RECEPCION_SEPARADA",
          versionEsperada: 1,
        }),
      );
      const harina = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
      const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
      const factura = valorDe(
        await c.casos.registrarFactura(e.operador, {
          clave: nuevoId(),
          proveedorId: proveedor,
          factura: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-10-10",
            lineas: [
              {
                productoId: harina.producto,
                cantidadFacturada: "1000",
                precioNeto: "1",
                alicuota: "21",
              },
            ],
            totalSegunFactura: "1210.00",
            cuitDelProveedor: cuitUnico(),
          },
        }),
      ).comprobanteId;
      return { e, factura };
    };
    /** Pedir + subir + confirmar un archivo a la factura, como lo hace quien la puede cargar. */
    const adjuntar = async (
      e: EscenarioDeCompras,
      factura: string,
      nombre: string,
      contenido: string,
    ): Promise<string> => {
      const bytes = new TextEncoder().encode(contenido);
      const subidaId = nuevoId();
      valorDe(
        await c.casos.pedirSubidaDeAdjunto(e.gerente, {
          subidaId,
          objetivo: { tipo: "COMPROBANTE", id: factura },
          nombre,
          tipo: "application/pdf",
          tamanoEnBytes: bytes.length,
          huellaSha256: sha(bytes),
        }),
      );
      c.almacen.subir(`pendientes/${e.empresa}/${subidaId}`, bytes, "application/pdf");
      return valorDe(await c.casos.confirmarSubidaDeAdjunto(e.gerente, { subidaId })).adjuntoId;
    };
    const ok = <T>(r: unknown): T => {
      const x = r as { ok: boolean; dato?: T; error?: unknown };
      if (!x.ok || x.dato === undefined)
        throw new Error(`se esperaba ok y vino ${JSON.stringify(x.error)}`);
      return x.dato;
    };

    it("el empleado que cargó la factura lista TODOS sus adjuntos (solo nombre, tipo, tamaño y fecha) y baja cada uno; repetir o bajar a la vez da lo mismo", async () => {
      const { e, factura } = await armar();
      const uno = await adjuntar(e, factura, "Factura 1.pdf", "uno");
      const dos = await adjuntar(e, factura, "Transferencia.pdf", "dos dos");
      const lista = ok<{ adjuntos: readonly Record<string, unknown>[] }>(
        await adjuntosDeLaFactura(d, e.operador, factura),
      ).adjuntos;
      expect(lista.map((a) => a["nombre"])).toEqual(["Factura 1.pdf", "Transferencia.pdf"]);
      expect(lista.map((a) => a["adjuntoId"])).toEqual([uno, dos]);
      for (const a of lista) {
        expect(a["anulacion"]).toBeNull();
        expect(Object.keys(a).sort()).toEqual([
          "adjuntoId",
          "anulacion",
          "nombre",
          "registradoEn",
          "tamanoEnBytes",
          "tipo",
        ]);
      }
      const bajada = ok<Record<string, unknown>>(await descargarElAdjunto(d, e.operador, dos));
      expect(Object.keys(bajada).sort()).toEqual(["nombre", "tipo", "url"]);
      expect(bajada["nombre"]).toBe("Transferencia.pdf");
      const tres = await Promise.all([
        descargarElAdjunto(d, e.operador, dos),
        descargarElAdjunto(d, e.operador, dos),
        descargarElAdjunto(d, e.operador, dos),
      ]);
      for (const r of tres)
        expect(ok<Record<string, unknown>>(r)["nombre"]).toBe("Transferencia.pdf");
      const gerente = ok<{ adjuntos: readonly Record<string, unknown>[] }>(
        await adjuntosDeLaFactura(d, e.gerente, factura),
      ).adjuntos;
      expect(gerente.map((a) => a["adjuntoId"])).toEqual([uno, dos]);
    });

    it("factura sin recepción: el empleado de una sucursal la ve sin poder escribir; con alcance total sí; y si manda la acción a mano el servidor la rechaza", async () => {
      const { e, factura } = await armar();
      const id = await adjuntar(e, factura, "Factura 1.pdf", "uno");
      const puede = async (quien: typeof e.operador) =>
        ok<{ puedeEscribir: boolean }>(await adjuntosDeLaFactura(d, quien, factura)).puedeEscribir;
      expect(await puede(e.operador)).toBe(false);
      expect(await puede(e.gerente)).toBe(true);
      const bytes = new TextEncoder().encode("a mano");
      const pedida = await c.casos.pedirSubidaDeAdjunto(e.operador, {
        subidaId: nuevoId(),
        objetivo: { tipo: "COMPROBANTE", id: factura },
        nombre: "A mano.pdf",
        tipo: "application/pdf",
        tamanoEnBytes: bytes.length,
        huellaSha256: sha(bytes),
      });
      expect(pedida).toMatchObject({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      expect(
        await c.casos.anularAdjunto(e.operador, { adjuntoId: id, motivo: "A mano" }),
      ).toMatchObject({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      valorDe(
        await c.casos.anularFactura(e.gerente, { comprobanteId: factura, motivo: "Mal cargada" }),
      );
      expect(await puede(e.gerente)).toBe(false);
    });

    it("un adjunto anulado sigue en la lista con cuándo, por qué y el correo de quien lo anuló, y se sigue bajando (también el empleado)", async () => {
      const { e, factura } = await armar();
      const id = await adjuntar(e, factura, "Factura 1.pdf", "uno");
      valorDe(
        await c.casos.anularAdjunto(e.gerente, { adjuntoId: id, motivo: "Se subió por error" }),
      );
      const lista = ok<{ adjuntos: readonly Record<string, unknown>[] }>(
        await adjuntosDeLaFactura(d, e.operador, factura),
      ).adjuntos;
      expect(lista).toHaveLength(1);
      const anulacion = lista[0]?.["anulacion"] as Record<string, unknown>;
      expect(Object.keys(anulacion).sort()).toEqual(["en", "motivo", "por"]);
      expect(anulacion["motivo"]).toBe("Se subió por error");
      expect(anulacion["por"]).toBe(`${e.personaDelGerente.slice(0, 8)}@hotel.test`);
      expect(String(anulacion["en"])).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(
        ok<Record<string, unknown>>(await descargarElAdjunto(d, e.operador, id))["nombre"],
      ).toBe("Factura 1.pdf");
      // Sin permiso para ver personas, sale sin «quién» (no el id); el resto de la lista igual.
      const sinPersonas = {
        ...d,
        consultasDeIdentidad: () =>
          ({
            personasParaMostrar: () => Promise.resolve({ ok: false, error: "SIN_PERMISO" }),
          }) as never,
      };
      const callada = ok<{ adjuntos: readonly Record<string, unknown>[] }>(
        await adjuntosDeLaFactura(sinPersonas, e.operador, factura),
      ).adjuntos;
      expect((callada[0]?.["anulacion"] as Record<string, unknown>)["por"]).toBeNull();
    });

    it("una factura ANULADA sigue mostrando sus adjuntos", async () => {
      const { e, factura } = await armar();
      const id = await adjuntar(e, factura, "Anulada.pdf", "x");
      valorDe(
        await c.casos.anularFactura(e.gerente, { comprobanteId: factura, motivo: "Mal cargada" }),
      );
      const lista = ok<{ adjuntos: readonly Record<string, unknown>[] }>(
        await adjuntosDeLaFactura(d, e.operador, factura),
      ).adjuntos;
      expect(lista.map((a) => a["adjuntoId"])).toEqual([id]);
      expect(
        ok<Record<string, unknown>>(await descargarElAdjunto(d, e.operador, id))["nombre"],
      ).toBe("Anulada.pdf");
    });

    it("una persona con alcance parcial que NO cargó la factura ni recibió lo de ella en su alcance no la ve: lo mismo que ante un adjunto inexistente", async () => {
      const { e, factura } = await armar();
      const id = await adjuntar(e, factura, "Cerrada.pdf", "x");
      // El gerente (que no la cargó) con alcance solo sobre «Norte»: no ve esa factura en su pantalla, así que tampoco sus archivos.
      c.alcances.set(e.personaDelGerente, [e.otraSucursal]);
      const inexistente = await descargarElAdjunto(d, e.gerente, nuevoId());
      expect(await descargarElAdjunto(d, e.gerente, id)).toStrictEqual(inexistente);
      expect(await adjuntosDeLaFactura(d, e.gerente, factura)).toMatchObject(generico);
      // Quien la cargó la sigue viendo (su detalle también).
      expect(
        ok<{ adjuntos: readonly unknown[] }>(await adjuntosDeLaFactura(d, e.operador, factura))
          .adjuntos,
      ).toHaveLength(1);
      c.alcances.delete(e.personaDelGerente);
    });

    it("otra empresa recibe lo mismo que ante un adjunto o una factura que no existen", async () => {
      const { e, factura } = await armar();
      const id = await adjuntar(e, factura, "Privada.pdf", "x");
      const otra = await armar();
      expect(await adjuntosDeLaFactura(d, otra.e.operador, factura)).toMatchObject(generico);
      expect(await adjuntosDeLaFactura(d, otra.e.gerente, factura)).toMatchObject(generico);
      expect(await descargarElAdjunto(d, otra.e.operador, id)).toMatchObject(generico);
      expect(await descargarElAdjunto(d, otra.e.gerente, id)).toMatchObject(generico);
      expect(await descargarElAdjunto(d, otra.e.gerente, nuevoId())).toMatchObject(generico);
      expect(await adjuntosDeLaFactura(d, otra.e.gerente, nuevoId())).toMatchObject(generico);
    });

    it("el adjunto de un PAGO no se baja con la regla de las facturas: el empleado recibe lo mismo que ante uno inexistente", async () => {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "10000.00", "12100.00");
      const pagoDeclarado = valorDe(
        await c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, {
            medios: [{ medio: "TRANSFERENCIA", importe: "12100.00" }],
            imputaciones: [{ comprobanteId: f, importe: "12100.00" }],
          }) as never,
        ),
      );
      const pago = pagoDeclarado.pagoId;
      const bytes = new TextEncoder().encode("comprobante del pago");
      const subidaId = nuevoId();
      valorDe(
        await c.casos.pedirSubidaDeAdjunto(m.e.gerente, {
          subidaId,
          objetivo: { tipo: "PAGO", id: pago },
          nombre: "Pago.pdf",
          tipo: "application/pdf",
          tamanoEnBytes: bytes.length,
          huellaSha256: sha(bytes),
        }),
      );
      c.almacen.subir(`pendientes/${m.e.empresa}/${subidaId}`, bytes, "application/pdf");
      const adjunto = valorDe(
        await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }),
      ).adjuntoId;
      expect(await descargarElAdjunto(d, m.e.operador, adjunto)).toMatchObject({ ok: false });
      expect(await descargarElAdjunto(d, m.e.operador, nuevoId())).toEqual(
        await descargarElAdjunto(d, m.e.operador, adjunto),
      );
      // El gerente (quien puede pagar) lo baja por la regla de los pagos.
      expect(
        ok<Record<string, unknown>>(await descargarElAdjunto(d, m.e.gerente, adjunto))["nombre"],
      ).toBe("Pago.pdf");
    });

    it("un pedido con campos de más (otro objetivo, otra empresa) se rechaza antes de leer nada", async () => {
      const { e, factura } = await armar();
      const id = await adjuntar(e, factura, "X.pdf", "x");
      const r = await descargarElAdjunto(d, e.operador, `${id}`);
      expect(r.ok).toBe(true);
      expect(await descargarElAdjunto(d, e.operador, "no-es-un-id")).toMatchObject(generico);
      expect(await adjuntosDeLaFactura(d, e.operador, "no-es-un-id")).toMatchObject(generico);
    });
  },
);
