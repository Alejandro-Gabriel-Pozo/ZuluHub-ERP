import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { motivoDeRechazo } from "./compras-devoluciones-apoyo";
import { codigoDe, esConcurrenciaAgotada } from "./concurrencia-apoyo";
import { nivelDeBase } from "./stock-apoyo";

/**
 * Compras: una compra con devoluciones vigentes no se anula y lo recibido de una línea no baja de lo devuelto (DEC-COM-190, migración 0194). Compra de 10 kg y devolución de 5 kg con origen en
 * la compra: anular la compra se rechaza y nombra la devolución (sin escribir nada); anulando antes la devolución, la compra se anula y el stock queda en 0 (no en −5); corregir lo recibido a
 * menos de lo devuelto se rechaza; repetir lo hecho no escribe; y anular la compra y devolver a la vez deja una sola ganadora, nunca una compra anulada con una devolución vigente.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: anular o corregir una compra con devoluciones", () => {
  let c: MontajeDeCompras;
  let motivo: string;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    motivo = await motivoDeRechazo(c.dueno);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /**
   * Una empresa con 10 kg de harina (10000 g) recibidos en un depósito normal y la compra confirmada. `SIMPLE`: una compra de un solo paso (la que anula `anularCompra`); `SEPARADA`: una recepción
   * separada (la que corrige `corregirLoRecibido`). En los dos casos la empresa pasa después a tres vías, que es donde se devuelve al proveedor con origen en la compra.
   */
  const armar = async (modo: "SIMPLE" | "SEPARADA" = "SIMPLE") => {
    const e: EscenarioDeCompras = await c.escenario();
    await nivelDeBase(c.dueno, e.empresa, "PERMITIR");
    const harina = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    const deposito = await c.deposito(e);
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
    if (modo === "SIMPLE") {
      recepcionId = valorDe(
        await c.casos.registrarCompra(e.operador, {
          clave: nuevoId(),
          sucursalId: e.sucursal,
          proveedorId: proveedor,
          depositoId: deposito,
          renglones,
        }),
      ).recepcionId;
      valorDe(
        await c.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }),
      );
    } else {
      valorDe(
        await c.casos.configurarCompras(e.gerente, {
          nivel: "RECEPCION_SEPARADA",
          versionEsperada: 1,
        }),
      );
      recepcionId = valorDe(
        await c.casos.registrarRecepcion(e.operador, {
          clave: nuevoId(),
          sucursalId: e.sucursal,
          proveedorId: proveedor,
          renglones,
        }),
      ).recepcionId;
      valorDe(await c.casos.confirmarRecepcion(e.gerente, { recepcionId, depositoId: deposito }));
      valorDe(
        await c.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 2 }),
      );
    }
    return { e, harina, proveedor, deposito, recepcionId };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const devolucion = (m: M, gramos: string) => ({
    clave: nuevoId(),
    sucursalId: m.e.sucursal,
    proveedorId: m.proveedor,
    depositoId: m.deposito,
    motivoId: motivo,
    lineas: [
      {
        productoId: m.harina.producto,
        cantidad: gramos,
        recepcionId: m.recepcionId,
        lineaDeRecepcion: 1,
      },
    ],
  });
  const devolver = (m: M, gramos: string) =>
    c.casos.devolverAlProveedor(m.e.gerente, devolucion(m, gramos));
  const anularLaCompra = (m: M) =>
    c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Se canceló" });
  const corregir = (m: M, cantidad: string, extra: Record<string, unknown> = {}) =>
    c.casos.corregirLoRecibido(m.e.gerente, {
      clave: nuevoId(),
      recepcionId: m.recepcionId,
      linea: 1,
      correccionesVistas: 0,
      cantidad,
      causa: "ERROR_DE_CARGA",
      ...extra,
    });
  const existencia = (m: M) => c.existencia(m.deposito, m.harina.articulo);
  const estado = async (m: M) =>
    (
      await c.dueno.query<{ estado: string }>("select estado from recepcion where id = $1", [
        m.recepcionId,
      ])
    ).rows[0]?.estado;
  const movimientos = async (m: M) =>
    Number(
      (
        await c.dueno.query<{ n: string }>(
          "select count(*) as n from movimiento_de_stock where empresa_id = $1",
          [m.e.empresa],
        )
      ).rows[0]?.n,
    );
  const devolucionesVigentesDeLaCompra = async (m: M) =>
    Number(
      (
        await c.dueno.query<{ n: string }>(
          `select count(*) as n from linea_de_devolucion l join devolucion_a_proveedor d on d.id = l.devolucion_id
            where l.recepcion_id = $1 and d.estado = 'CONFIRMADA'`,
          [m.recepcionId],
        )
      ).rows[0]?.n,
    );

  it("compra de 10 y devolución de 5: anular la compra se rechaza con el número de la devolución y no escribe nada", async () => {
    const m = await armar();
    const d = valorDe(await devolver(m, "5000"));
    const antes = await movimientos(m);
    const r = await anularLaCompra(m);
    expect(r).toEqual({
      ok: false,
      error: { error: "COMPRA_CON_DEVOLUCIONES", devoluciones: [d.numero] },
    });
    expect(await estado(m)).toBe("CONFIRMADA");
    expect(await existencia(m)).toBe("5000.0000");
    expect(await movimientos(m)).toBe(antes);
    expect(await c.auditoria(m.e.empresa, "COMPRA_ANULADA")).toHaveLength(0);
  });

  it("con varias devoluciones vigentes las nombra a todas, de menor a mayor y sin repetir", async () => {
    const m = await armar();
    const a = valorDe(await devolver(m, "1000"));
    const b = valorDe(await devolver(m, "2000"));
    expect(await anularLaCompra(m)).toEqual({
      ok: false,
      error: { error: "COMPRA_CON_DEVOLUCIONES", devoluciones: [a.numero, b.numero] },
    });
  });

  it("anulando antes la devolución, la compra se anula y el stock queda en 0 (no en −5)", async () => {
    const m = await armar();
    const d = valorDe(await devolver(m, "5000"));
    expect(codigoDe(await anularLaCompra(m))).toBe("otro");
    valorDe(
      await c.casos.anularDevolucion(m.e.gerente, {
        devolucionId: d.devolucionId,
        motivo: "Error",
      }),
    );
    expect(await existencia(m)).toBe("10000.0000");
    valorDe(await anularLaCompra(m));
    expect(await estado(m)).toBe("ANULADA");
    expect(await existencia(m)).toBe("0.0000");
  });

  it("repetir la anulación es RECEPCION_YA_ANULADA y no escribe nada, también con una devolución anulada en su historia", async () => {
    const m = await armar();
    const d = valorDe(await devolver(m, "5000"));
    valorDe(
      await c.casos.anularDevolucion(m.e.gerente, {
        devolucionId: d.devolucionId,
        motivo: "Error",
      }),
    );
    valorDe(await anularLaCompra(m));
    const antes = await movimientos(m);
    expect(codigoDe(await anularLaCompra(m))).toBe("RECEPCION_YA_ANULADA");
    expect(await movimientos(m)).toBe(antes);
    expect(await c.auditoria(m.e.empresa, "COMPRA_ANULADA")).toHaveLength(1);
  });

  it("una compra sin devoluciones se anula como siempre, y la devolución de otra compra no la frena", async () => {
    const m = await armar();
    const otra = await armar();
    valorDe(await devolver(otra, "1000"));
    valorDe(await anularLaCompra(m));
    expect(await estado(m)).toBe("ANULADA");
    expect(await existencia(m)).toBe("0.0000");
  });

  it("corregir lo recibido a menos de lo devuelto se rechaza y no escribe; a lo devuelto o más, pasa", async () => {
    const m = await armar("SEPARADA");
    valorDe(await devolver(m, "5000"));
    const antes = await movimientos(m);
    expect(codigoDe(await corregir(m, "4999"))).toBe("CORRECCION_BAJO_LO_DEVUELTO");
    expect(await movimientos(m)).toBe(antes);
    expect(
      await c.contar(
        "select count(*) as n from correccion_de_lo_recibido where recepcion_id = $1",
        [m.recepcionId],
      ),
    ).toBe(0);
    const hecha = valorDe(await corregir(m, "5000"));
    expect(hecha).toMatchObject({ cantidadNueva: "5000.0000", yaExistia: false });
    expect(await existencia(m)).toBe("0.0000");
  });

  it("anulada la devolución, lo recibido se puede corregir por debajo de lo que se había devuelto", async () => {
    const m = await armar("SEPARADA");
    const d = valorDe(await devolver(m, "5000"));
    expect(codigoDe(await corregir(m, "4000"))).toBe("CORRECCION_BAJO_LO_DEVUELTO");
    valorDe(
      await c.casos.anularDevolucion(m.e.gerente, {
        devolucionId: d.devolucionId,
        motivo: "Error",
      }),
    );
    valorDe(await corregir(m, "4000"));
    expect(await existencia(m)).toBe("4000.0000");
  });

  it("repetir la corrección con la misma clave devuelve lo hecho sin escribir, aunque después se haya devuelto lo recibido", async () => {
    const m = await armar("SEPARADA");
    const clave = nuevoId();
    const primera = valorDe(await corregir(m, "8000", { clave }));
    valorDe(await devolver(m, "8000"));
    const antes = await movimientos(m);
    const segunda = valorDe(await corregir(m, "8000", { clave }));
    expect(segunda).toMatchObject({ numero: primera.numero, yaExistia: true });
    expect(await movimientos(m)).toBe(antes);
  });

  it("anular la compra y devolver a la vez: gana una sola y nunca queda una compra anulada con una devolución vigente", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([anularLaCompra(m), devolver(m, "5000")]);
      } finally {
        c.soltarBarrera();
      }
      const [anulacion, devuelta] = rs;
      // Quien pierde ve un rechazo (o el agotamiento del reintento, que repetido con la misma clave es seguro), nunca un estado a medias.
      const gano = (anulacion.ok ? 1 : 0) + (devuelta.ok ? 1 : 0);
      expect(gano).toBe(1);
      if (anulacion.ok) {
        expect(
          codigoDe(devuelta) === "DEVOLUCION_DE_RECEPCION_NO_CONFIRMADA" ||
            (!devuelta.ok && esConcurrenciaAgotada(devuelta.error)),
        ).toBe(true);
        expect(await estado(m)).toBe("ANULADA");
        expect(await existencia(m)).toBe("0.0000");
      } else {
        expect(
          (!anulacion.ok &&
            typeof anulacion.error === "object" &&
            "error" in anulacion.error &&
            anulacion.error.error === "COMPRA_CON_DEVOLUCIONES") ||
            (!anulacion.ok && esConcurrenciaAgotada(anulacion.error)),
        ).toBe(true);
        expect(await estado(m)).toBe("CONFIRMADA");
        expect(await existencia(m)).toBe("5000.0000");
      }
      expect((await estado(m)) === "ANULADA" ? await devolucionesVigentesDeLaCompra(m) : 0).toBe(0);
    }
  });

  it("corregir lo recibido a la baja y devolver a la vez: lo devuelto nunca supera lo recibido", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar("SEPARADA");
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([corregir(m, "4000"), devolver(m, "5000")]);
      } finally {
        c.soltarBarrera();
      }
      expect(rs.filter((x) => x.ok)).toHaveLength(1);
      const recibido = await c.dueno.query<{ recibida: string }>(
        "select cantidad_recibida::text as recibida from saldo_de_linea_de_recepcion where recepcion_id = $1",
        [m.recepcionId],
      );
      const devuelto = await c.dueno.query<{ devuelto: string }>(
        `select coalesce(sum(l.cantidad), 0)::text as devuelto from linea_de_devolucion l join devolucion_a_proveedor d on d.id = l.devolucion_id
          where l.recepcion_id = $1 and d.estado = 'CONFIRMADA'`,
        [m.recepcionId],
      );
      expect(Number(devuelto.rows[0]?.devuelto)).toBeLessThanOrEqual(
        Number(recibido.rows[0]?.recibida),
      );
    }
  });
});
