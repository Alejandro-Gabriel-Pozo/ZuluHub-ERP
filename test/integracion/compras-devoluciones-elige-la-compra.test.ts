import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  comprasParaDevolver,
  devolverAlProveedor,
  type DependenciasDeDevolucionesAlProveedorWeb,
} from "../../src/composicion/devoluciones-al-proveedor-web";
import { crearConsultasDeStock } from "../../src/modulos/stock/publico";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { motivoDeRechazo } from "./compras-devoluciones-apoyo";
import { nivelDeBase } from "./stock-apoyo";

/**
 * Devolver al proveedor eligiendo de qué compra viene (DEC-COM-191), con una base real y por la composición web: la consulta de las compras con algo por devolver (confirmadas, del proveedor, de la
 * sucursal de trabajo), la devolución con origen (queda vinculada y descuenta stock), el tope de lo recibido, dos devoluciones a la vez de la misma compra (entra una sola), la repetición con la
 * misma clave (una devolución y una salida), el aislamiento entre empresas, sucursales y proveedores, la autorización en el servidor y que la compra con devolución vinculada no se anula (DEC-COM-190).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const esGenerico = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
const sinPermiso = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });

describe.skipIf(base === null)("devolver eligiendo de qué compra viene", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeDevolucionesAlProveedorWeb;
  let motivo: string;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    motivo = await motivoDeRechazo(c.dueno);
    d = {
      consultas: () => c.consultas,
      consultasDeStock: () => crearConsultasDeStock({ transacciones: c.entorno, reglas: c.reglas }),
      casosDeUso: () => c.casos,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con 10 kg de harina (10000 g) recibidos en un depósito normal y la compra confirmada; después, en tres vías (donde se devuelve). `SIMPLE`: una compra de un solo paso (la que anula `anularCompra`). */
  const armar = async (modo: "SIMPLE" | "SEPARADA" | "SIN_TRES_VIAS" = "SEPARADA") => {
    const x: EscenarioDeCompras = await c.escenario();
    await nivelDeBase(c.dueno, x.empresa, "PERMITIR");
    const harina = await c.articulo(x, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(x.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    const deposito = await c.deposito(x);
    const renglones = [
      {
        productoId: harina.producto,
        unidadDeCompraId: "KILOGRAMO",
        cantidad: "10",
        precioPor: "UNIDAD" as const,
        unidadDePrecioId: "KILOGRAMO",
        precio: "1000",
      },
    ];
    let recepcionId: string;
    if (modo !== "SEPARADA") {
      recepcionId = valorDe(
        await c.casos.registrarCompra(x.operador, {
          clave: nuevoId(),
          sucursalId: x.sucursal,
          proveedorId: proveedor,
          depositoId: deposito,
          renglones,
        }),
      ).recepcionId;
      if (modo === "SIMPLE") {
        valorDe(
          await c.casos.configurarCompras(x.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }),
        );
      }
    } else {
      valorDe(
        await c.casos.configurarCompras(x.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }),
      );
      recepcionId = valorDe(
        await c.casos.registrarRecepcion(x.operador, {
          clave: nuevoId(),
          sucursalId: x.sucursal,
          proveedorId: proveedor,
          renglones,
        }),
      ).recepcionId;
      valorDe(await c.casos.confirmarRecepcion(x.gerente, { recepcionId, depositoId: deposito }));
    }
    return { x, harina, proveedor, deposito, recepcionId };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const pedido = (m: M, gramos: string, origen: Record<string, unknown> | null = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    depositoId: m.deposito,
    motivoId: motivo,
    lineas: [
      {
        productoId: m.harina.producto,
        cantidad: gramos,
        ...(origen === null ? {} : { recepcionId: m.recepcionId, lineaDeRecepcion: 1, ...origen }),
      },
    ],
  });
  const devolver = (m: M, crudo: unknown, quien = m.x.gerente, sucursal = m.x.sucursal) =>
    devolverAlProveedor(d, quien, sucursal, crudo);
  const compras = (m: M, quien = m.x.gerente, sucursal = m.x.sucursal, proveedorId = m.proveedor) =>
    comprasParaDevolver(d, quien, sucursal, { proveedorId });
  const existencia = (m: M) => c.existencia(m.deposito, m.harina.articulo);
  const vigentes = async (m: M) =>
    (
      await c.dueno.query<{ n: string }>(
        `select coalesce(sum(l.cantidad), 0)::text as n from linea_de_devolucion l join devolucion_a_proveedor d on d.id = l.devolucion_id
          where l.recepcion_id = $1 and d.estado = 'CONFIRMADA'`,
        [m.recepcionId],
      )
    ).rows[0]?.n;
  const devoluciones = async (m: M) =>
    c.contar("select count(*) as n from devolucion_a_proveedor where proveedor_id = $1", [
      m.proveedor,
    ]);
  const salidas = async (m: M) =>
    c.contar(
      "select count(*) as n from movimiento_de_stock where empresa_id = $1 and origen_tipo = 'DEVOLUCION_A_PROVEEDOR'",
      [m.x.empresa],
    );

  it("la consulta ofrece las líneas de las compras confirmadas del proveedor con lo recibido, y una devuelta entera deja de ofrecerse", async () => {
    const m = await armar();
    const r = await compras(m);
    expect(r).toMatchObject({
      ok: true,
      dato: {
        lineas: [
          {
            recepcionId: m.recepcionId,
            linea: 1,
            productoId: m.harina.producto,
            recibido: "10000.0000",
          },
        ],
      },
    });
    expect(r).toMatchObject({ ok: true, dato: { compraObligatoria: false } });
    expect(Object.keys(r.ok ? (r.dato.lineas[0] ?? {}) : {}).sort()).toEqual([
      "compraNumero",
      "fechaNegocio",
      "linea",
      "productoId",
      "recepcionId",
      "recibido",
    ]);
    expect(await devolver(m, pedido(m, "6000"))).toMatchObject({ ok: true });
    // Devuelta una parte sigue ofreciéndose (el tope lo impone el servidor al guardar).
    expect(await compras(m)).toMatchObject({ ok: true, dato: { lineas: [{ linea: 1 }] } });
    expect(await devolver(m, pedido(m, "4000"))).toMatchObject({ ok: true });
    expect(await compras(m)).toMatchObject({ ok: true, dato: { lineas: [] } });
  });

  it("devolver con compra elegida vincula la línea, descuenta el stock y audita", async () => {
    const m = await armar();
    const r = await devolver(m, pedido(m, "6000"));
    expect(r).toMatchObject({ ok: true, dato: { yaExistia: false } });
    expect(await existencia(m)).toBe("4000.0000");
    expect(await vigentes(m)).toBe("6000.0000");
    const vinculo = await c.dueno.query(
      "select recepcion_id, linea_de_recepcion from linea_de_devolucion where recepcion_id = $1",
      [m.recepcionId],
    );
    expect(vinculo.rows).toEqual([{ recepcion_id: m.recepcionId, linea_de_recepcion: 1 }]);
    expect(await c.auditoria(m.x.empresa, "DEVOLUCION_REGISTRADA")).toHaveLength(1);
  });

  it("sin compra elegida («Sin elegir») sale como antes: sin vínculo", async () => {
    const m = await armar();
    expect(await devolver(m, pedido(m, "1000", null))).toMatchObject({ ok: true });
    expect(await vigentes(m)).toBe("0");
    expect(await existencia(m)).toBe("9000.0000");
  });

  it("el tope es lo recibido: 6000 y después 5000 de la misma compra, la segunda se rechaza y no escribe nada", async () => {
    const m = await armar();
    expect(await devolver(m, pedido(m, "6000"))).toMatchObject({ ok: true });
    esGenerico(await devolver(m, pedido(m, "5000")));
    expect(await existencia(m)).toBe("4000.0000");
    expect(await devoluciones(m)).toBe(1);
    expect(await salidas(m)).toBe(1);
    expect(await vigentes(m)).toBe("6000.0000");
  });

  it("dos devoluciones a la vez de la misma compra que juntas pasan lo recibido: entra una sola", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([
          devolver(m, pedido(m, "6000")),
          devolver(m, pedido(m, "6000"), m.x.administrador),
        ]);
      } finally {
        c.soltarBarrera();
      }
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      esGenerico(rs.find((r) => !r.ok));
      expect(await vigentes(m)).toBe("6000.0000");
      expect(await existencia(m)).toBe("4000.0000");
      expect(await devoluciones(m)).toBe(1);
      expect(await salidas(m)).toBe(1);
    }
  });

  it("repetir el envío con la misma clave deja UNA devolución y UNA salida, también a la vez", async () => {
    const m = await armar();
    const p = pedido(m, "3000");
    const primera = await devolver(m, p);
    const segunda = await devolver(m, p);
    expect(segunda).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(
      primera.ok && segunda.ok && primera.dato.devolucionId === segunda.dato.devolucionId,
    ).toBe(true);
    const otra = await armar();
    const q = pedido(otra, "3000");
    const rs = await Promise.all(Array.from({ length: 4 }, () => devolver(otra, q)));
    for (const r of rs) expect(r.ok).toBe(true);
    expect(await devoluciones(otra)).toBe(1);
    expect(await salidas(otra)).toBe(1);
    expect(await vigentes(otra)).toBe("3000.0000");
    expect(await devoluciones(m)).toBe(1);
    // La misma clave con otro origen es otro contenido: se rechaza.
    esGenerico(await devolver(m, { ...p, lineas: [{ ...p.lineas[0], lineaDeRecepcion: 2 }] }));
  });

  it("aislamiento: una compra de otra empresa o de otro proveedor no se ofrece ni se acepta de origen, y nada se escribe", async () => {
    const m = await armar();
    const ajena = await armar();
    const otroProveedor = await c.proveedor(m.x.operador, {
      condicionIva: "RESPONSABLE_INSCRIPTO",
    });
    // La consulta no mezcla: con un proveedor sin compras, o con el de otra empresa, no hay nada.
    expect(await compras(m, m.x.gerente, m.x.sucursal, otroProveedor)).toMatchObject({
      ok: true,
      dato: { lineas: [] },
    });
    expect(await compras(m, m.x.gerente, m.x.sucursal, ajena.proveedor)).toMatchObject({
      ok: true,
      dato: { lineas: [] },
    });
    // Ni una compra de otra empresa ni la de otro proveedor sirven de origen.
    esGenerico(await devolver(m, pedido(m, "100", { recepcionId: ajena.recepcionId })));
    esGenerico(await devolver(m, { ...pedido(m, "100"), proveedorId: otroProveedor }));
    expect(await devoluciones(m)).toBe(0);
    expect(await salidas(m)).toBe(0);
    expect(await existencia(m)).toBe("10000.0000");
  });

  it("la sucursal la pone el servidor: las compras de otra sucursal no se ofrecen y el origen de otra sucursal se rechaza", async () => {
    const m = await armar();
    expect(await compras(m, m.x.gerente, m.x.otraSucursal)).toMatchObject({
      ok: true,
      dato: { lineas: [] },
    });
    esGenerico(await devolver(m, pedido(m, "100"), m.x.gerente, m.x.otraSucursal));
    expect(await devoluciones(m)).toBe(0);
  });

  it("autorización: sin permiso de devolver, ni la consulta ni el guardado pasan (lo decide el servidor)", async () => {
    const m = await armar();
    sinPermiso(await compras(m, m.x.operador));
    sinPermiso(await devolver(m, pedido(m, "100"), m.x.operador));
    expect(await devoluciones(m)).toBe(0);
  });

  it("el pedido es estricto: un origen a medias o un campo de más es el genérico", async () => {
    const m = await armar();
    esGenerico(await devolver(m, pedido(m, "100", { lineaDeRecepcion: null })));
    esGenerico(await devolver(m, pedido(m, "100", { empresaId: m.x.empresa })));
    esGenerico(await devolver(m, pedido(m, "100", { lineaDeRecepcion: 0 })));
    expect(await devoluciones(m)).toBe(0);
  });

  it("con la devolución vinculada desde la pantalla, la compra no se anula hasta anular la devolución (DEC-COM-190)", async () => {
    const m = await armar("SIMPLE");
    const r = await devolver(m, pedido(m, "5000"));
    expect(r).toMatchObject({ ok: true, dato: { numero: 1 } });
    expect(
      await c.casos.anularCompra(m.x.gerente, { recepcionId: m.recepcionId, motivo: "Se canceló" }),
    ).toEqual({ ok: false, error: { error: "COMPRA_CON_DEVOLUCIONES", devoluciones: [1] } });
    valorDe(
      await c.casos.anularDevolucion(m.x.gerente, {
        devolucionId: r.ok ? r.dato.devolucionId : "",
        motivo: "Error",
      }),
    );
    valorDe(
      await c.casos.anularCompra(m.x.gerente, { recepcionId: m.recepcionId, motivo: "Se canceló" }),
    );
    expect(Number(await existencia(m))).toBe(0);
  });

  // Compras de un paso (N1, el nivel inicial, sin recepción separada): DEC-COM-211.
  describe("sin recepción separada", () => {
    it("devuelve eligiendo la compra: baja el stock, vincula la línea y audita; la consulta avisa que la compra es obligatoria", async () => {
      const m = await armar("SIN_TRES_VIAS");
      expect(await compras(m)).toMatchObject({
        ok: true,
        dato: { compraObligatoria: true, lineas: [{ recepcionId: m.recepcionId }] },
      });
      expect(await devolver(m, pedido(m, "6000"))).toMatchObject({ ok: true });
      expect(await existencia(m)).toBe("4000.0000");
      expect(await vigentes(m)).toBe("6000.0000");
      expect(await c.auditoria(m.x.empresa, "DEVOLUCION_REGISTRADA")).toHaveLength(1);
    });

    it("sin elegir la compra se rechaza y no escribe nada", async () => {
      const m = await armar("SIN_TRES_VIAS");
      esGenerico(await devolver(m, pedido(m, "1000", null)));
      expect(await devoluciones(m)).toBe(0);
      expect(await salidas(m)).toBe(0);
      expect(await existencia(m)).toBe("10000.0000");
    });

    it("dos a la vez que juntas pasan lo comprado: entra una sola; y la repetición no duplica", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const m = await armar("SIN_TRES_VIAS");
        c.armarBarrera(2);
        let rs;
        try {
          rs = await Promise.all([
            devolver(m, pedido(m, "6000")),
            devolver(m, pedido(m, "6000"), m.x.administrador),
          ]);
        } finally {
          c.soltarBarrera();
        }
        expect(rs.filter((r) => r.ok)).toHaveLength(1);
        expect(await vigentes(m)).toBe("6000.0000");
        expect(await salidas(m)).toBe(1);
      }
      const m = await armar("SIN_TRES_VIAS");
      const p = pedido(m, "3000");
      const dosVeces = await Promise.all([devolver(m, p), devolver(m, p)]);
      for (const r of dosVeces) expect(r.ok).toBe(true);
      expect(await devolver(m, p)).toMatchObject({ ok: true, dato: { yaExistia: true } });
      expect(await devoluciones(m)).toBe(1);
      expect(await salidas(m)).toBe(1);
    });

    it("una compra de otra sucursal no sirve de origen, ni una de otra empresa, y el empleado no devuelve", async () => {
      const m = await armar("SIN_TRES_VIAS");
      const ajena = await armar("SIN_TRES_VIAS");
      esGenerico(await devolver(m, pedido(m, "100", { recepcionId: ajena.recepcionId })));
      const otroDeposito = await c.deposito(m.x, { sucursal: m.x.otraSucursal });
      esGenerico(
        await devolver(
          m,
          { ...pedido(m, "100"), depositoId: otroDeposito },
          m.x.gerente,
          m.x.otraSucursal,
        ),
      );
      sinPermiso(await devolver(m, pedido(m, "100"), m.x.operador));
      expect(await devoluciones(m)).toBe(0);
      expect(await salidas(m)).toBe(0);
    });

    it("la compra con devolución vigente no se anula hasta anular la devolución", async () => {
      const m = await armar("SIN_TRES_VIAS");
      const r = await devolver(m, pedido(m, "5000"));
      expect(
        await c.casos.anularCompra(m.x.gerente, {
          recepcionId: m.recepcionId,
          motivo: "Se canceló",
        }),
      ).toEqual({ ok: false, error: { error: "COMPRA_CON_DEVOLUCIONES", devoluciones: [1] } });
      valorDe(
        await c.casos.anularDevolucion(m.x.gerente, {
          devolucionId: r.ok ? r.dato.devolucionId : "",
          motivo: "Error",
        }),
      );
      expect(await existencia(m)).toBe("10000.0000");
    });
  });
});
