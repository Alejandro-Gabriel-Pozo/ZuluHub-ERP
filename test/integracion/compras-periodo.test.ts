import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { hoyEnArgentina } from "../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { AHORA_DE_PRUEBA, cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * PERIODO-1: el «Período» (mes de IVA) de la factura de mercadería y de las notas. Se escribe en el mismo alta del comprobante (primer día del mes), sin período queda nulo (= el mes de la fecha), el servidor valida que
 * no sea anterior al mes de la fecha ni posterior al mes actual de Argentina, entra a la huella solo si se informó (otra clave con otro período es otro pedido; la misma clave y el mismo contenido devuelve lo hecho), y dos
 * cargas a la vez de la misma factura dejan un solo comprobante. Contra la base real. Las fechas salen del «hoy» de Argentina del reloj fijo de las pruebas: no dependen del día en que corre.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

/** `AAAA-MM` del mes actual de Argentina (el reloj de las pruebas, `AHORA_DE_PRUEBA`) desplazado `desfase` meses (negativo = antes). */
const mes = (desfase: number): string => {
  const hoy = hoyEnArgentina(AHORA_DE_PRUEBA);
  if (!hoy.ok) throw new Error("no se pudo calcular el hoy de Argentina");
  const [anio, mesActual] = hoy.valor.slice(0, 7).split("-").map(Number) as [number, number];
  return new Date(Date.UTC(anio, mesActual - 1 + desfase, 1)).toISOString().slice(0, 7);
};
/** La fecha de las facturas de la prueba: el día 10 de hace dos meses. */
const FECHA = `${mes(-2)}-10`;

describe.skipIf(base === null)("compras: período de la factura y de las notas", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);

  /** Una empresa en N4 con un proveedor con el punto de venta 5 declarado; la factura se carga sola (N3) con el período que se le pase. */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
    const harina = (await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const cuit = cuitUnico();
    const contenido = (extra: Record<string, unknown> = {}) => ({
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: FECHA,
      lineas: [{ productoId: harina, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" }],
      totalSegunFactura: "1210.00",
      cuitDelProveedor: cuit,
      ...extra,
    });
    return { e, proveedor, contenido };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const registrar = (m: M, factura: Record<string, unknown>, clave = nuevoId()) =>
    c.casos.registrarFactura(m.e.operador, { clave, proveedorId: m.proveedor, factura });
  const periodoDe = async (id: string) =>
    (
      await c.filas<{ periodo: string | null }>(
        "select periodo::text as periodo from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0]?.periodo;
  const comprobantes = (m: M) =>
    c.contar("select count(*) as n from comprobante_de_proveedor where empresa_id = $1", [
      m.e.empresa,
    ]);

  it("guarda el período elegido como el primer día del mes, y sin período queda nulo (el mes de la fecha)", async () => {
    const m = await armar();
    const conPeriodo = valorDe(await registrar(m, m.contenido({ periodo: mes(0) })));
    const sinPeriodo = valorDe(await registrar(m, m.contenido()));
    const vacio = valorDe(await registrar(m, m.contenido({ periodo: "" })));
    expect(await periodoDe(conPeriodo.comprobanteId)).toBe(`${mes(0)}-01`);
    expect(await periodoDe(sinPeriodo.comprobanteId)).toBeNull();
    expect(await periodoDe(vacio.comprobanteId)).toBeNull();
  });

  it("acepta desde el mes de la fecha hasta el mes actual, ambos inclusive", async () => {
    const m = await armar();
    for (const desfase of [-2, -1, 0]) {
      const r = valorDe(await registrar(m, m.contenido({ periodo: mes(desfase) })));
      expect(await periodoDe(r.comprobanteId)).toBe(`${mes(desfase)}-01`);
    }
  });

  it("rechaza un período anterior al mes de la fecha, uno futuro y los mal formados, sin escribir nada", async () => {
    const m = await armar();
    const antes = await comprobantes(m);
    for (const periodo of [mes(-3), mes(1), "2026-13", `${mes(0)}-01`, "diciembre", 202612]) {
      expect(codigo(await registrar(m, m.contenido({ periodo })))).toBe("PERIODO_INVALIDO");
    }
    expect(await comprobantes(m)).toBe(antes);
  });

  it("idempotencia: la misma clave y el mismo contenido devuelve lo hecho; la misma clave con otro período es CLAVE_REUTILIZADA", async () => {
    const m = await armar();
    const clave = nuevoId();
    const sinPeriodo = m.contenido();
    const factura = { ...sinPeriodo, periodo: mes(0) };
    const primera = valorDe(await registrar(m, factura, clave));
    expect(primera.yaExistia).toBe(false);
    expect(valorDe(await registrar(m, factura, clave))).toMatchObject({
      comprobanteId: primera.comprobanteId,
      yaExistia: true,
    });
    expect(codigo(await registrar(m, { ...factura, periodo: mes(-1) }, clave))).toBe(
      "CLAVE_REUTILIZADA",
    );
    // sin período es otro pedido que con período
    expect(codigo(await registrar(m, sinPeriodo, clave))).toBe("CLAVE_REUTILIZADA");
    expect(await comprobantes(m)).toBe(1);
  });

  it("la misma factura con otra clave y otro período es COMPROBANTE_YA_REGISTRADO: el período no la distingue", async () => {
    const m = await armar();
    const factura = m.contenido({ periodo: mes(0) });
    const primera = valorDe(await registrar(m, factura));
    const otra = await registrar(m, { ...factura, periodo: mes(-1) });
    expect(codigo(otra)).toBe("COMPROBANTE_YA_REGISTRADO");
    expect(await periodoDe(primera.comprobanteId)).toBe(`${mes(0)}-01`);
    expect(await comprobantes(m)).toBe(1);
  });

  it("concurrencia: la misma factura cargada a la vez con distinto período deja un solo comprobante", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      const factura = m.contenido();
      const resultados = await Promise.all(
        [mes(0), mes(-1), mes(-2), mes(0)].map((periodo) => registrar(m, { ...factura, periodo })),
      );
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      for (const r of resultados.filter((x) => !x.ok)) {
        expect(codigo(r)).toBe("COMPROBANTE_YA_REGISTRADO");
      }
      expect(await comprobantes(m)).toBe(1);
    }
  });

  it("la nota de crédito y la de débito guardan el período y validan la misma ventana", async () => {
    const m = await armar();
    const factura = valorDe(await registrar(m, m.contenido())).comprobanteId;
    const nota = (tipo: string, extra: Record<string, unknown> = {}) => ({
      tipo,
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: `${mes(-1)}-10`,
      importes: [{ alicuota: "0", neto: "100.00" }],
      totalSegunNota: "100.00",
      ...extra,
    });
    const credito = valorDe(
      await c.casos.registrarNotaDeCredito(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        facturaId: factura,
        nota: nota("NOTA_CREDITO_A", { periodo: mes(0) }),
      }),
    );
    const debito = valorDe(
      await c.casos.registrarNotaDeDebito(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        facturaId: factura,
        nota: nota("NOTA_DEBITO_A"),
      }),
    );
    expect(await periodoDe(credito.comprobanteId)).toBe(`${mes(0)}-01`);
    expect(await periodoDe(debito.comprobanteId)).toBeNull();
    for (const periodo of [mes(-2), mes(1)]) {
      expect(
        codigo(
          await c.casos.registrarNotaDeCredito(m.e.gerente, {
            clave: nuevoId(),
            proveedorId: m.proveedor,
            facturaId: factura,
            nota: nota("NOTA_CREDITO_A", { periodo }),
          }),
        ),
      ).toBe("PERIODO_INVALIDO");
    }
  });

  it("el reemplazo de una factura guarda el período de la nueva y no toca el de la anulada", async () => {
    const m = await armar();
    const original = valorDe(await registrar(m, m.contenido({ periodo: mes(-1) }))).comprobanteId;
    const nueva = valorDe(
      await c.casos.reemplazarFactura(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: original,
        motivo: "El proveedor mandó otra factura",
        factura: m.contenido({ periodo: mes(0) }),
      }),
    );
    expect(await periodoDe(nueva.comprobanteId)).toBe(`${mes(0)}-01`);
    expect(await periodoDe(original)).toBe(`${mes(-1)}-01`);
    const rechazada = await c.casos.reemplazarFactura(m.e.gerente, {
      clave: nuevoId(),
      comprobanteId: nueva.comprobanteId,
      motivo: "Otra vez",
      factura: m.contenido({ periodo: mes(1) }),
    });
    expect(codigo(rechazada)).toBe("PERIODO_INVALIDO");
    expect(await periodoDe(nueva.comprobanteId)).toBe(`${mes(0)}-01`);
  });
});

describe.skipIf(base === null)("compras: período de la factura de la compra (N2)", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);

  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(
      await c.casos.configurarCompras(e.gerente, { nivel: "CON_COMPROBANTE", versionEsperada: 1 }),
    );
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const cuit = cuitUnico();
    const contenido = (extra: Record<string, unknown> = {}) => ({
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: FECHA,
      cuitDelProveedor: cuit,
      totalSegunFactura: "2420.00",
      lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
      ...extra,
    });
    const pedidoDe = (factura: Record<string, unknown>, clave = nuevoId()) => ({
      clave,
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
      factura,
    });
    return { e, contenido, pedidoDe };
  };
  const periodoDe = async (id: string) =>
    (
      await c.filas<{ periodo: string | null }>(
        "select periodo::text as periodo from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0]?.periodo;

  it("comprar con factura guarda el período; uno fuera de la ventana se rechaza sin dejar la compra a medias", async () => {
    const m = await armar();
    const clave = nuevoId();
    const pedido = m.pedidoDe(m.contenido({ periodo: mes(0) }), clave);
    const compra = valorDe(await c.casos.registrarCompraConFactura(m.e.operador, pedido));
    expect(await periodoDe(compra.comprobanteId as string)).toBe(`${mes(0)}-01`);
    // el mismo pedido otra vez devuelve lo hecho
    expect(valorDe(await c.casos.registrarCompraConFactura(m.e.operador, pedido))).toMatchObject({
      comprobanteId: compra.comprobanteId,
      yaExistia: true,
    });

    const antes = await c.contar("select count(*) as n from recepcion where empresa_id = $1", [
      m.e.empresa,
    ]);
    const rechazada = await c.casos.registrarCompraConFactura(
      m.e.operador,
      m.pedidoDe(m.contenido({ periodo: mes(1) })),
    );
    expect(codigo(rechazada)).toBe("PERIODO_INVALIDO");
    expect(
      await c.contar("select count(*) as n from recepcion where empresa_id = $1", [m.e.empresa]),
    ).toBe(antes);
  });

  it("cambiar el comprobante de la compra guarda el período de la factura nueva", async () => {
    const m = await armar();
    const compra = valorDe(
      await c.casos.registrarCompraConFactura(m.e.operador, m.pedidoDe(m.contenido())),
    );
    const cambio = valorDe(
      await c.casos.cambiarElComprobanteDeLaCompra(m.e.gerente, {
        clave: nuevoId(),
        recepcionId: compra.recepcionId,
        facturaVigenteVistaId: compra.comprobanteId as string,
        motivo: "El proveedor mandó otra factura",
        factura: m.contenido({ periodo: mes(0) }),
      }),
    );
    expect(await periodoDe(cambio.comprobanteId)).toBe(`${mes(0)}-01`);
    const rechazado = await c.casos.cambiarElComprobanteDeLaCompra(m.e.gerente, {
      clave: nuevoId(),
      recepcionId: compra.recepcionId,
      facturaVigenteVistaId: cambio.comprobanteId,
      motivo: "Otra vez",
      factura: m.contenido({ periodo: mes(-3) }),
    });
    expect(codigo(rechazado)).toBe("PERIODO_INVALIDO");
  });
});
