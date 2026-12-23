import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { cuitUnico } from "./entorno";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { numeroUnico } from "./unicos";

/**
 * La factura que llega después de la compra (N1/N2, «Recibida sin facturar»; DEC-COM-212), con una base real: registra el comprobante contra los mismos renglones recibidos, su conciliación atajo y su cargo, sin tocar stock ni costo;
 * repetir no duplica; dos personas a la vez (y anular la compra a la vez) dejan un estado válido; una sola factura por compra; la compra anulada no la admite; permisos, alcance y aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("compras: cargar la factura de una compra ya recibida", () => {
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

  /** Una empresa que compra «con factura», con una compra de 2 kg a $1000 todavía sin facturar. `nivelAlComprar`: con cuál nivel se registró la compra. */
  const armar = async (nivelAlComprar: "COMPRA_SIMPLE" | "CON_COMPROBANTE" = "CON_COMPROBANTE") => {
    const e: EscenarioDeCompras = await c.escenario();
    const configurar = (nivel: "CON_COMPROBANTE", versionEsperada: number) =>
      c.casos.configurarCompras(e.gerente, { nivel, versionEsperada });
    if (nivelAlComprar === "CON_COMPROBANTE") valorDe(await configurar("CON_COMPROBANTE", 1));
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const compra = valorDe(
      await c.casos.registrarCompra(e.operador, {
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
      }),
    );
    if (nivelAlComprar === "COMPRA_SIMPLE") valorDe(await configurar("CON_COMPROBANTE", 1));
    const cuit = cuitUnico();
    const contenido = (extra: { cantidad?: string; precioNeto?: string; numero?: number } = {}) => {
      const precioNeto = extra.precioNeto ?? "1";
      const cantidad = extra.cantidad ?? "2000";
      return {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: extra.numero ?? numeroUnico(),
        fecha: "2026-10-10",
        cuitDelProveedor: cuit,
        totalSegunFactura: (Number(cantidad) * Number(precioNeto) * 1.21).toFixed(2),
        lineas: [{ renglon: 1, cantidadFacturada: cantidad, precioNeto, alicuota: "21" }],
      };
    };
    return { e, deposito, producto, proveedor, recepcionId: compra.recepcionId, contenido };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const pedido = (m: M, extra: Parameters<M["contenido"]>[0] = {}) => ({
    clave: nuevoId(),
    recepcionId: m.recepcionId,
    factura: m.contenido(extra),
  });
  const cargar = (m: M, p = pedido(m), quien = m.e.gerente) =>
    c.casos.cargarLaFacturaDeLaCompra(quien, p);
  const facturas = (m: M) =>
    c.contar(
      "select count(*) as n from comprobante_de_proveedor where empresa_id = $1 and clase = 'FACTURA' and estado = 'REGISTRADO'",
      [m.e.empresa],
    );
  const saldo = async (m: M) =>
    (
      await c.filas<{ s: string }>(
        "select saldo::text as s from saldo_de_parte where parte_id = $1 and sentido = 'A_PAGAR'",
        [m.proveedor],
      )
    )[0]?.s ?? "0.00";
  const cargos = (m: M) =>
    c.contar(
      "select count(*) as n from asiento_de_saldo where empresa_id = $1 and origen_tipo = 'compras.factura'",
      [m.e.empresa],
    );
  const auditorias = (m: M) =>
    c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'FACTURA_REGISTRADA'",
      [m.e.empresa],
    );
  /** Lo que la compra dejó en stock, costo y ofertas: la factura no lo cambia. */
  const huellaDeStock = async (m: M) => ({
    existencia: await c.existencia(m.deposito, m.producto),
    movimientos: await c.contar(
      "select count(*) as n from movimiento_de_stock where empresa_id = $1",
      [m.e.empresa],
    ),
    recepcion: await c.filas("select estado, version from recepcion where id = $1", [
      m.recepcionId,
    ]),
    lineas: await c.filas(
      "select numero, cantidad_en_stock::text as c, costo_por_unidad_de_stock::text as k from linea_de_recepcion where recepcion_id = $1 order by numero",
      [m.recepcionId],
    ),
    ofertas: await c.filas(
      "select ultimo_precio::text as p, ultimo_costo_por_unidad_de_stock::text as k from oferta_de_proveedor where empresa_id = $1",
      [m.e.empresa],
    ),
  });

  it("registra la factura con su conciliación y su cargo, sin tocar stock, costo ni ofertas, aunque el precio sea otro", async () => {
    const m = await armar();
    const antes = await huellaDeStock(m);
    const r = valorDe(await cargar(m, pedido(m, { precioNeto: "1.5" })));
    expect(r).toMatchObject({ yaExistia: false });
    expect(await huellaDeStock(m)).toEqual(antes);
    expect(await facturas(m)).toBe(1);
    expect(await saldo(m)).toBe("3630.00");
    expect(await cargos(m)).toBe(1);
    expect(await auditorias(m)).toBe(1);
    const asignado = await c.filas<{ t: string }>(
      "select sum(cantidad)::text as t from asignacion_de_conciliacion where comprobante_id = $1",
      [r.comprobanteId],
    );
    expect(asignado[0]?.t).toBe("2000.0000");
  });

  it("una factura por más cantidad que la recibida se acepta: se concilia lo recibido y la deuda es el total (DEC-COM-212)", async () => {
    const m = await armar();
    const antes = await huellaDeStock(m);
    const r = valorDe(await cargar(m, pedido(m, { cantidad: "2500" })));
    expect(await huellaDeStock(m)).toEqual(antes);
    expect(await saldo(m)).toBe("3025.00");
    const asignado = await c.filas<{ t: string }>(
      "select sum(cantidad)::text as t from asignacion_de_conciliacion where comprobante_id = $1",
      [r.comprobanteId],
    );
    expect(asignado[0]?.t).toBe("2000.0000");
  });

  it("una compra hecha antes de pasar a «con factura» también admite su factura, y después se puede cambiar", async () => {
    const m = await armar("COMPRA_SIMPLE");
    const r = valorDe(await cargar(m));
    const cambio = await c.casos.cambiarElComprobanteDeLaCompra(m.e.gerente, {
      clave: nuevoId(),
      recepcionId: m.recepcionId,
      facturaVigenteVistaId: r.comprobanteId,
      motivo: "Otra factura",
      factura: m.contenido({ precioNeto: "2" }),
    });
    expect(cambio.ok).toBe(true);
    expect(await facturas(m)).toBe(1);
    expect(await saldo(m)).toBe("4840.00");
  });

  it("I1: cargar la factura dos veces con la misma clave (también a la vez) deja una sola factura, un solo cargo y una sola auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armar();
    const p = pedido(m);
    const primera = valorDe(await cargar(m, p));
    expect(valorDe(await cargar(m, p))).toMatchObject({
      comprobanteId: primera.comprobanteId,
      yaExistia: true,
    });
    expect(codigo(await cargar(m, { ...p, factura: m.contenido({ precioNeto: "2" }) }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    const n = await armar();
    const mismo = pedido(n);
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([cargar(n, mismo), cargar(n, mismo)]);
    } finally {
      c.soltarBarrera();
    }
    expect(resultados.some((r) => r.ok)).toBe(true);
    expect(new Set(resultados.flatMap((r) => (r.ok ? [r.valor.comprobanteId] : []))).size).toBe(1);
    for (const x of [m, n]) {
      expect(await facturas(x)).toBe(1);
      expect(await cargos(x)).toBe(1);
      expect(await auditorias(x)).toBe(1);
      expect(await saldo(x)).toBe("2420.00");
    }
  });

  it("dos facturas distintas a la vez sobre la misma compra: queda una sola, con un solo cargo", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          cargar(m, pedido(m)),
          cargar(m, pedido(m), m.e.administrador),
        ]);
      } finally {
        c.soltarBarrera();
      }
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(codigo(resultados.find((r) => !r.ok) as Parameters<typeof codigoDe>[0])).toBe(
        "COMPROBANTE_YA_REGISTRADO",
      );
      expect(await facturas(m)).toBe(1);
      expect(await cargos(m)).toBe(1);
      expect(await saldo(m)).toBe("2420.00");
    }
  });

  it("cargar la factura y anular la compra a la vez: nunca queda una compra anulada con factura y deuda", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      c.armarBarrera(2);
      try {
        await Promise.all([
          cargar(m),
          c.casos.anularCompra(m.e.gerente, {
            recepcionId: m.recepcionId,
            motivo: "Se canceló",
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const estado = (
        await c.filas<{ estado: string }>("select estado from recepcion where id = $1", [
          m.recepcionId,
        ])
      )[0]?.estado;
      if (estado === "ANULADA") {
        expect(await facturas(m)).toBe(0);
        expect(await saldo(m)).toBe("0.00");
      } else {
        expect(await facturas(m)).toBe(1);
        expect(await saldo(m)).toBe("2420.00");
      }
    }
  });

  it("los avisos (DEC-COM-212): más cantidad y otro precio; neta o con IVA no avisa; solo sí/no, sin escribir; otra sucursal, otra empresa o la compra anulada no ven nada", async () => {
    const m = await armar();
    const avisos = async (
      cambio: Partial<{ cantidadFacturada: string; precioNeto: string }> = {},
      quien = m.e.operador,
    ) =>
      valorDe(
        await c.consultas.avisosAlCargarLaFactura(quien, {
          recepcionId: m.recepcionId,
          lineas: [
            {
              renglon: 1,
              cantidadFacturada: "2000",
              precioNeto: "1",
              alicuota: "21",
              ...cambio,
            },
          ],
        }),
      );
    const antes = await auditorias(m);
    expect(await avisos()).toEqual({ masCantidad: false, otroPrecio: false });
    // La compra cargó $ 2000: contra un neto de 2000 / 1,21 es «con IVA incluido».
    expect(await avisos({ precioNeto: "0.826446" })).toEqual({
      masCantidad: false,
      otroPrecio: false,
    });
    expect(await avisos({ cantidadFacturada: "2001", precioNeto: "1.5" })).toEqual({
      masCantidad: true,
      otroPrecio: true,
    });
    const otra = await armar();
    expect(await avisos({ precioNeto: "9" }, otra.e.gerente)).toBeNull();
    const lejano = await c.operadorEn(m.e, m.e.otraSucursal);
    expect(await avisos({ precioNeto: "9" }, lejano)).toBeNull();
    expect(await auditorias(m)).toBe(antes);
    expect(await facturas(m)).toBe(0);
    valorDe(
      await c.casos.anularCompra(m.e.gerente, {
        recepcionId: m.recepcionId,
        motivo: "error",
        versionEsperada: 1,
      }),
    );
    expect(await avisos({ precioNeto: "9" }, m.e.gerente)).toBeNull();
  });

  it("una compra anulada no admite factura", async () => {
    const m = await armar();
    valorDe(
      await c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Error" }),
    );
    expect(codigo(await cargar(m))).toBe("RECEPCION_YA_ANULADA");
    expect(await facturas(m)).toBe(0);
  });

  it("si falla el libro no queda nada a medias", async () => {
    const m = await armar();
    c.inyectarFalla("libro");
    try {
      await expect(cargar(m)).rejects.toThrow(/falla inyectada/);
    } finally {
      c.inyectarFalla(null);
    }
    expect(await facturas(m)).toBe(0);
    expect(await auditorias(m)).toBe(0);
    expect(await saldo(m)).toBe("0.00");
  });

  it("el empleado la puede cargar; otra sucursal y otra empresa no", async () => {
    const m = await armar();
    const ajena = await armar();
    expect(codigo(await cargar(ajena, pedido(m), ajena.e.gerente))).toBe("RECEPCION_NO_ENCONTRADA");
    c.alcances.set(m.e.administrador.personaId as string, [m.e.otraSucursal]);
    try {
      expect(codigo(await cargar(m, pedido(m), m.e.administrador))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(m.e.administrador.personaId as string);
    }
    expect(await facturas(m)).toBe(0);
    expect((await cargar(m, pedido(m), m.e.operador)).ok).toBe(true);
  });
});
