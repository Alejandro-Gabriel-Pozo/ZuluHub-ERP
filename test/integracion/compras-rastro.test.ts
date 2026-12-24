import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { rastroDeLaFacturaParaLaPantalla } from "../../src/composicion/rastro-de-factura-web";
import { ok } from "../../src/primitivas/resultado/resultado";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearManejadorDeEnviarPedidoDePago } from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresa } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * El rastro de una factura (dueño, 17/12/2026): quién y cuándo hizo cada cosa. Por los casos de uso y la consulta reales sobre la base real. Cubre: la vista completa (gerente) con persona, correo e intentos; la vista del
 * EMPLEADO, que arranca cerrada (sin persona, correo, intentos, destinatario, nota ni token, comprobado con las claves del objeto); el orden del más nuevo al más viejo; el aislamiento entre empresas; y que quien no puede
 * ver la factura no ve su rastro. El empleado se prueba con una compra con recepción en su sucursal (un gasto no lo ve: DEC-COM-177).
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

function leido<T>(r: unknown): T {
  const x = r as { ok: boolean; valor?: T; error?: unknown };
  if (!x.ok) throw new Error(`se esperaba ok y vino ${JSON.stringify(x.error)}`);
  return x.valor as T;
}
/** Lo que sale a la pantalla es una `Respuesta` (`dato`), no un `Resultado` (`valor`). */
function datoDe(r: unknown): { hechos: readonly Record<string, unknown>[] } {
  const x = r as {
    ok: boolean;
    dato?: { hechos: readonly Record<string, unknown>[] };
    error?: unknown;
  };
  if (!x.ok || x.dato === undefined)
    throw new Error(`se esperaba ok y vino ${JSON.stringify(x.error)}`);
  return x.dato;
}
type Rastro = { vista: string; hechos: readonly Record<string, unknown>[] };

describe.skipIf(base === null)("compras: rastro de una factura", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const ahora = new Date("2026-12-17T15:00:00.000Z");
  /** Una factura con destinatario, un pedido ya mandado, su pago declarado y el pedido anulado después. */
  const conHistoria = async () => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedido = valorDe(
      await c.casos.enviarPedidoDePago(m.e.gerente, {
        clave: nuevoId().replaceAll("-", ""),
        nota: "Pagar esta semana",
        facturas: [{ comprobanteId: factura, importe: "100.00" }],
      }),
    ).pedidos[0];
    const pedidoId = pedido?.pedidoId ?? "";
    const correo = crearCorreoFalso();
    const manejador = crearManejadorDeEnviarPedidoDePago({
      libroDeProveedores: crearLibroDeProveedores(),
      transacciones: c.entorno,
      correo,
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.ejemplo.test",
      maximoDeIntentos: 5,
    });
    await manejador(
      {
        id: nuevoId(),
        empresaId: comoEmpresa(m.e.empresa),
        tipo: "enviar_pedido_de_pago",
        datos: { pedidoId },
        intentos: 1,
      },
      ahora,
    );
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Se pidió por error" }),
    );
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: factura,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    return { m, factura, pedidoId };
  };
  const rastro = async (m: MundoDePagos, quien: MundoDePagos["e"]["gerente"], factura: string) =>
    c.consultas.rastroDeLaFactura(quien, { comprobanteId: factura });

  it("el gerente ve todo, del más nuevo al más viejo, con la persona de cada hecho y los intentos de correo", async () => {
    const { m, factura } = await conHistoria();
    const r = leido<Rastro>(await rastro(m, m.e.gerente, factura));
    expect(r.vista).toBe("COMPLETA");
    const tipos = r.hechos.map((h) => h["tipo"]);
    expect(tipos).toEqual([
      "PAGO_DECLARADO",
      "PEDIDO_ANULADO",
      "CORREO_DEL_PEDIDO",
      "PEDIDO_DE_PAGO",
      "FACTURA_CARGADA",
    ]);
    const fechas = r.hechos.map((h) => String(h["cuando"]));
    expect([...fechas].sort().reverse()).toEqual(fechas);
    const pago = r.hechos[0];
    expect(pago?.["persona"]).toBe(m.e.personaDelGerente);
    expect(pago?.["fechaDePago"]).toBe("2026-10-11");
    const correo = r.hechos.find((h) => h["tipo"] === "CORREO_DEL_PEDIDO");
    expect(correo).toMatchObject({
      resultadoDelCorreo: "ENVIADO",
      intentoDelCorreo: 1,
      numeroDelPedido: 1,
    });
    expect(Object.keys(correo ?? {})).not.toContain("persona");
  });

  it("el empleado ve solo el resultado y NINGÚN dato de persona, correo, intentos, destinatario, nota ni token", async () => {
    // Una compra con factura y recepción en la sucursal del empleado (es lo único de Compras que él puede ver: DEC-COM-177 deja los gastos a la administración).
    const e = await c.escenario();
    valorDe(
      await c.casos.configurarCompras(e.gerente, { nivel: "CON_COMPROBANTE", versionEsperada: 1 }),
    );
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const compra = valorDe(
      await c.casos.registrarCompraConFactura(e.operador, {
        clave: nuevoId(),
        sucursalId: e.sucursal,
        proveedorId: proveedor,
        depositoId: deposito,
        renglones: [
          {
            productoId: producto,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "2",
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1000",
          },
        ],
        factura: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-10",
          lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
          totalSegunFactura: "2420.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    );
    const factura = compra.comprobanteId as string;
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    const pedidoId =
      valorDe(
        await c.casos.enviarPedidoDePago(e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          nota: "Pagar esta semana",
          facturas: [{ comprobanteId: factura, importe: "100.00" }],
        }),
      ).pedidos[0]?.pedidoId ?? "";
    const manejador = crearManejadorDeEnviarPedidoDePago({
      libroDeProveedores: crearLibroDeProveedores(),
      transacciones: c.entorno,
      correo: crearCorreoFalso(),
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.ejemplo.test",
      maximoDeIntentos: 5,
    });
    await manejador(
      {
        id: nuevoId(),
        empresaId: comoEmpresa(e.empresa),
        tipo: "enviar_pedido_de_pago",
        datos: { pedidoId },
        intentos: 1,
      },
      ahora,
    );
    valorDe(
      await c.casos.anularPedidoDePago(e.gerente, { pedidoId, motivo: "Se pidió por error" }),
    );
    valorDe(
      await c.casos.declararPago(e.gerente, {
        clave: nuevoId(),
        comprobanteId: factura,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    const r = leido<Rastro>(
      await c.consultas.rastroDeLaFactura(e.operador, { comprobanteId: factura }),
    );
    expect(r.vista).toBe("DEL_EMPLEADO");
    expect(r.hechos.map((h) => h["tipo"])).toEqual([
      "PAGO_DECLARADO",
      "PEDIDO_ANULADO",
      "PEDIDO_DE_PAGO",
    ]);
    const clavesDe = (tipo: string) =>
      Object.keys(r.hechos.find((h) => h["tipo"] === tipo) ?? {}).sort();
    expect(clavesDe("PEDIDO_DE_PAGO")).toEqual(["cuando", "numeroDelPedido", "persona", "tipo"]);
    expect(clavesDe("PEDIDO_ANULADO")).toEqual(["cuando", "numeroDelPedido", "tipo"]);
    expect(clavesDe("PAGO_DECLARADO")).toEqual(["cuando", "fechaDePago", "tipo"]);
    const claves = new Set(r.hechos.flatMap((h) => Object.keys(h)));
    for (const prohibida of [
      "destinatario",
      "nota",
      "token",
      "tokenDeRespuesta",
      "intentoDelCorreo",
      "resultadoDelCorreo",
    ]) {
      expect(claves.has(prohibida), prohibida).toBe(false);
    }
    expect(Object.keys(r).sort()).toEqual(["hechos", "vista"]);
    // El gerente, la misma factura: todo con su persona.
    const completa = leido<Rastro>(
      await c.consultas.rastroDeLaFactura(e.gerente, { comprobanteId: factura }),
    );
    expect(completa.vista).toBe("COMPLETA");
    expect(completa.hechos.length).toBeGreaterThan(r.hechos.length);
  });

  it("otra empresa no ve el rastro (la factura no existe para ella), y un id inválido da el mismo error", async () => {
    const { factura } = await conHistoria();
    const otra = await armarMundo(c);
    expect(codigoDe(await rastro(otra, otra.e.gerente, factura))).not.toBe("ok");
    expect(codigoDe(await rastro(otra, otra.e.gerente, "no-es-un-id"))).not.toBe("ok");
    expect(codigoDe(await rastro(otra, otra.e.gerente, nuevoId()))).not.toBe("ok");
  });

  it("una factura sin historia devuelve la lista vacía", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "1000.00", "1210.00");
    const r = leido<Rastro>(await rastro(m, m.e.gerente, factura));
    expect(r.hechos.map((h) => h["tipo"])).toEqual(["FACTURA_CARGADA"]);
  });

  it("para la pantalla: la persona sale como correo (nunca el identificador); sin permiso de ver personas sale sin «quién»; otra empresa, el genérico", async () => {
    const { m, factura } = await conHistoria();
    const conIdentidad = (ver: boolean) => ({
      consultas: () => c.consultas,
      consultasDeIdentidad: () =>
        ({
          personasParaMostrar: (_contexto: unknown, entrada: { ids: readonly string[] }) =>
            Promise.resolve(
              ver
                ? ok(
                    new Map(entrada.ids.map((id) => [id, `${id.slice(0, 8)}@hotel.test`] as const)),
                  )
                : { ok: false as const, error: "SIN_PERMISO" as const },
            ),
        }) as never,
      respuesta: { registrar: () => undefined },
    });
    const vista = datoDe(
      await rastroDeLaFacturaParaLaPantalla(conIdentidad(true), m.e.gerente, factura),
    );
    expect(vista.hechos.map((h) => h["tipo"])).toEqual([
      "PAGO_DECLARADO",
      "PEDIDO_ANULADO",
      "CORREO_DEL_PEDIDO",
      "PEDIDO_DE_PAGO",
      "FACTURA_CARGADA",
    ]);
    for (const h of vista.hechos.filter((x) => x["tipo"] !== "CORREO_DEL_PEDIDO")) {
      expect(String(h["persona"]), String(h["tipo"])).toMatch(/^[0-9a-f]{8}@hotel\.test$/);
    }
    expect(vista.hechos.find((h) => h["tipo"] === "CORREO_DEL_PEDIDO")?.["persona"]).toBeNull();
    expect(Object.keys(vista.hechos[0] ?? {}).sort()).toEqual([
      "cuando",
      "fechaDePago",
      "numeroDelPedido",
      "pedidoParaAnular",
      "persona",
      "tipo",
    ]);
    const sinPermiso = datoDe(
      await rastroDeLaFacturaParaLaPantalla(conIdentidad(false), m.e.gerente, factura),
    );
    expect(sinPermiso.hechos.length).toBe(vista.hechos.length);
    expect(sinPermiso.hechos.every((h) => h["persona"] === null)).toBe(true);
    const otra = await armarMundo(c);
    const ajena = await rastroDeLaFacturaParaLaPantalla(
      conIdentidad(true),
      otra.e.gerente,
      factura,
    );
    expect(ajena).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
  });
});
