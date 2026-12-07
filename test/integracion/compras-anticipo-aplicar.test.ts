import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { crearCasosDeUsoDeCompras } from "../../src/modulos/compras/publico";

/**
 * Compras CP-2a-2, «aplicar un anticipo a una factura» (aplicarAnticipoAFactura) y «deshacer la aplicación» (deshacerAplicacionDeAnticipo): con la base real, los casos de uso reales y el libro real. Idempotencia (I4, I5), dinero (lo
 * aplicado baja la deuda de la factura y sube el saldo del proveedor, sin pasar de lo que el anticipo tiene abierto ni de lo pendiente), dos actores a la vez (d: el mismo anticipo contra dos facturas; e: anular el pago contra
 * aplicar su anticipo), atomicidad, aislamiento entre empresas, autorización y alcance.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: aplicar un anticipo a una factura", () => {
  let c: MontajeDeCompras;
  let l: ReturnType<typeof lecturas>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  /** Un anticipo de 1.000 (transferido), con retenciones si se piden; sin facturas. */
  const anticipo = async (
    m: MundoDePagos,
    extra: Record<string, unknown> = {},
  ): Promise<string> => {
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, extra);
    void _i;
    return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never)).pagoId;
  };
  const aplicar = (
    m: MundoDePagos,
    pagoId: string,
    comprobanteId: string,
    importe: string,
    opciones: Readonly<{ clave?: string; quien?: typeof m.e.gerente }> = {},
  ) =>
    c.casos.aplicarAnticipoAFactura(opciones.quien ?? m.e.gerente, {
      clave: opciones.clave ?? nuevoId(),
      pagoId,
      comprobanteId,
      importe,
    });
  const deshacer = (
    m: MundoDePagos,
    pagoId: string,
    comprobanteId: string,
    opciones: Readonly<{ clave?: string; importe?: string; quien?: typeof m.e.gerente }> = {},
  ) =>
    c.casos.deshacerAplicacionDeAnticipo(opciones.quien ?? m.e.gerente, {
      clave: opciones.clave ?? nuevoId(),
      pagoId,
      comprobanteId,
      ...(opciones.importe === undefined ? {} : { importe: opciones.importe }),
      motivo: "Se aplicó a la factura equivocada",
    });
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const imputadoContra = (comprobanteId: string) =>
    c
      .filas<{ n: string }>(
        `select coalesce(sum(i.importe), 0)::numeric(18,2)::text as n
         from imputacion_de_saldo i join asiento_de_saldo a on a.id = i.saldado_id and a.empresa_id = i.empresa_id
        where a.origen_id = $1 and a.origen_tipo in ('compras.factura', 'compras.nota') and i.saldante_id in
              (select id from asiento_de_saldo where origen_tipo = 'compras.pago_a_proveedor')`,
        [comprobanteId],
      )
      .then((r) => r[0]?.n ?? "0.00");
  const enParalelo = async <T>(trabajos: readonly (() => Promise<T>)[]): Promise<T[]> => {
    c.armarBarrera(trabajos.length);
    try {
      return await Promise.all(trabajos.map((t) => t()));
    } finally {
      c.soltarBarrera();
    }
  };

  it("DINERO: aplicar 400 de un anticipo de 1.000 baja la deuda de la factura a 810 y el saldo a favor queda en 600; el saldo del proveedor es el mismo de antes más lo aplicado", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const saldoAntes = await l.saldo(m);
    expect(saldoAntes).toBe("210.00");
    expect(valorDe(await aplicar(m, a, f, "400.00"))).toEqual({ yaExistia: false });
    expect(await l.pendiente(f)).toBe("810.00");
    expect(await l.saldo(m)).toBe("210.00");
    // El crédito del anticipo tiene 400 imputados y la factura 400 de anticipo.
    expect((await l.asientosDelPago(a)).map((x) => [x.orden, x.imputado])).toEqual([[1, "400.00"]]);
    expect(await imputadoContra(f)).toBe("400.00");
    expect(await auditorias(m, "ANTICIPO_APLICADO_A_FACTURA")).toBe(1);
  });

  it("DINERO: aplica primero el crédito y después las retenciones abiertas del anticipo; nunca más de lo que el pago tiene abierto", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m, { retenciones: [retencion({ importe: "100.00" })] });
    // 1.000 de crédito + 100 de retención = 1.100 abiertos.
    valorDe(await aplicar(m, a, f, "1050.00"));
    expect((await l.asientosDelPago(a)).map((x) => [x.orden, x.imputado])).toEqual([
      [1, "1000.00"],
      [11, "50.00"],
    ]);
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    expect(codigo(await aplicar(m, a, g, "100.00"))).toBe("APLICACION_EXCEDE_LO_DISPONIBLE");
    valorDe(await aplicar(m, a, g, "50.00"));
    expect(await imputadoContra(g)).toBe("50.00");
  });

  it("DINERO: no se aplica más que lo pendiente de la factura ni un importe inválido", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "100.00", "121.00");
    const a = await anticipo(m);
    expect(codigo(await aplicar(m, a, f, "121.01"))).toBe("APLICACION_EXCEDE_LO_DISPONIBLE");
    for (const malo of ["0.00", "-5.00", "abc", "10.123"]) {
      expect(codigo(await aplicar(m, a, f, malo))).toBe("IMPORTE_DE_APLICACION_INVALIDO");
    }
    expect(await l.pendiente(f)).toBe("121.00");
    expect(await imputadoContra(f)).toBe("0.00");
    valorDe(await aplicar(m, a, f, "121.00"));
    expect(await l.pendiente(f)).toBe("0.00");
  });

  it("I4: aplicar el mismo anticipo dos veces (misma clave) deja una sola aplicación y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const clave = nuevoId();
    expect(valorDe(await aplicar(m, a, f, "300.00", { clave }))).toEqual({ yaExistia: false });
    expect(valorDe(await aplicar(m, a, f, "300.00", { clave }))).toEqual({ yaExistia: true });
    expect(await imputadoContra(f)).toBe("300.00");
    expect(await auditorias(m, "ANTICIPO_APLICADO_A_FACTURA")).toBe(1);
    expect(codigo(await aplicar(m, a, f, "301.00", { clave }))).toBe("CLAVE_REUTILIZADA");
    expect(codigo(await aplicar(m, a, g, "300.00", { clave }))).toBe("CLAVE_REUTILIZADA");
    expect(await imputadoContra(f)).toBe("300.00");
    expect(await imputadoContra(g)).toBe("0.00");
  });

  it("I4 (reintento a la vez): el mismo pedido enviado dos veces al mismo tiempo se aplica una sola vez", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const clave = nuevoId();
    const rs = await enParalelo([
      () => aplicar(m, a, f, "500.00", { clave }),
      () => aplicar(m, a, f, "500.00", { clave }),
    ]);
    for (const r of rs) expect(codigo(r)).not.toBe("ConcurrenciaAgotada");
    expect(rs.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    expect(await imputadoContra(f)).toBe("500.00");
    expect(await auditorias(m, "ANTICIPO_APLICADO_A_FACTURA")).toBe(1);
  });

  it("I5: deshacer la misma aplicación dos veces (misma clave) deshace una sola vez y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    valorDe(await aplicar(m, a, f, "700.00"));
    expect(await l.pendiente(f)).toBe("510.00");
    const clave = nuevoId();
    expect(valorDe(await deshacer(m, a, f, { clave, importe: "200.00" }))).toEqual({
      yaExistia: false,
    });
    expect(valorDe(await deshacer(m, a, f, { clave, importe: "200.00" }))).toEqual({
      yaExistia: true,
    });
    expect(await imputadoContra(f)).toBe("500.00");
    expect(await l.pendiente(f)).toBe("710.00");
    expect(await auditorias(m, "APLICACION_DE_ANTICIPO_DESHECHA")).toBe(1);
    expect(codigo(await deshacer(m, a, f, { clave, importe: "201.00" }))).toBe("CLAVE_REUTILIZADA");
    // Sin importe deshace todo lo que queda aplicado; más de lo aplicado, no.
    expect(codigo(await deshacer(m, a, f, { importe: "500.01" }))).toBe(
      "APLICACION_EXCEDE_LO_DISPONIBLE",
    );
    valorDe(await deshacer(m, a, f));
    expect(await imputadoContra(f)).toBe("0.00");
    expect(await l.pendiente(f)).toBe("1210.00");
    // Sin motivo no se deshace.
    expect(
      codigo(
        await c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
          clave: nuevoId(),
          pagoId: a,
          comprobanteId: f,
          motivo: "  ",
        }),
      ),
    ).toBe("MOTIVO_REQUERIDO");
  });

  it("deshacer la aplicación no toca lo que el pago imputó al pagarse, y con la aplicación deshecha el anticipo se puede anular", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    valorDe(await aplicar(m, a, f, "400.00"));
    expect(
      codigo(
        await c.casos.anularPagoACuenta(m.e.gerente, {
          clave: nuevoId(),
          pagoId: a,
          motivo: "Error",
        }),
      ),
    ).toBe("ANTICIPO_APLICADO");
    valorDe(await deshacer(m, a, f));
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a,
        motivo: "Error",
      }),
    );
    expect(await l.saldo(m)).toBe("1210.00");
  });

  it("ATOMICIDAD: si falla el libro después de imputar (o de deshacer), no queda aplicación a medias ni auditoría", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const real = c.dependencias.libroDeProveedores;
    const roto = crearCasosDeUsoDeCompras({
      ...c.dependencias,
      libroDeProveedores: {
        ...real,
        aplicarAnticipo: async (...p) => {
          await real.aplicarAnticipo(...p);
          throw new Error("falla inyectada en el libro");
        },
        deshacerAplicacion: async (...p) => {
          await real.deshacerAplicacion(...p);
          throw new Error("falla inyectada en el libro");
        },
      },
    });
    const pedido = { clave: nuevoId(), pagoId: a, comprobanteId: f, importe: "400.00" };
    await expect(roto.aplicarAnticipoAFactura(m.e.gerente, pedido)).rejects.toThrow(
      "falla inyectada",
    );
    expect(await imputadoContra(f)).toBe("0.00");
    expect(await auditorias(m, "ANTICIPO_APLICADO_A_FACTURA")).toBe(0);
    // El mismo pedido, ya sin la falla, anda.
    valorDe(await c.casos.aplicarAnticipoAFactura(m.e.gerente, pedido));
    expect(await imputadoContra(f)).toBe("400.00");
    await expect(
      roto.deshacerAplicacionDeAnticipo(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a,
        comprobanteId: f,
        motivo: "Prueba",
      }),
    ).rejects.toThrow("falla inyectada");
    expect(await imputadoContra(f)).toBe("400.00");
    expect(await auditorias(m, "APLICACION_DE_ANTICIPO_DESHECHA")).toBe(0);
  });

  it("CONCURRENCIA (d): aplicar el mismo anticipo de 1.000 a dos facturas a la vez (800 y 800) nunca aplica más de 1.000", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const rs = await enParalelo([
      () => aplicar(m, a, f, "800.00"),
      () => aplicar(m, a, g, "800.00"),
    ]);
    for (const r of rs) expect(codigo(r)).not.toBe("ConcurrenciaAgotada");
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok).map(codigo)).toEqual(["APLICACION_EXCEDE_LO_DISPONIBLE"]);
    const total = Number(await imputadoContra(f)) + Number(await imputadoContra(g));
    expect(total).toBe(800);
    expect((await l.asientosDelPago(a)).map((x) => x.imputado)).toEqual(["800.00"]);
  });

  it("CONCURRENCIA (e): anular el pago contra aplicar su anticipo se serializan: o queda anulado sin aplicación, o aplicado y sin anular", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const resultados = await enParalelo<Parameters<typeof codigo>[0]>([
      () =>
        c.casos.anularPagoACuenta(m.e.gerente, { clave: nuevoId(), pagoId: a, motivo: "Error" }),
      () => aplicar(m, a, f, "400.00"),
    ]);
    for (const r of resultados) expect(codigo(r)).not.toBe("ConcurrenciaAgotada");
    const espejos = await l.cuantos("pago_a_proveedor", "anula_a = $1", [a]);
    const aplicaciones = await imputadoContra(f);
    expect(
      (espejos === 1 && aplicaciones === "0.00") || (espejos === 0 && aplicaciones === "400.00"),
    ).toBe(true);
  });

  it("AISLAMIENTO: el anticipo de una empresa no se aplica ni se deshace desde otra", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const f = await gastoDe(c, otra, "1000.00", "1210.00");
    const a = await anticipo(m);
    for (const r of [await aplicar(otra, a, f, "100.00"), await deshacer(otra, a, f)]) {
      expect(r.ok).toBe(false);
    }
    expect(await imputadoContra(f)).toBe("0.00");
    expect(await l.asientosDelPago(a)).toHaveLength(1);
    expect((await l.asientosDelPago(a))[0]?.imputado).toBe("0.00");
  });

  it("AUTORIZACIÓN Y ALCANCE: el operador no aplica ni deshace; quien no alcanza todas las sucursales no toca un anticipo sin sucursal", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    expect(codigo(await aplicar(m, a, f, "100.00", { quien: m.e.operador }))).toBe("SIN_PERMISO");
    valorDe(await aplicar(m, a, f, "100.00"));
    expect(codigo(await deshacer(m, a, f, { quien: m.e.operador }))).toBe("SIN_PERMISO");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigo(await aplicar(m, a, f, "50.00", { quien: m.e.administrador }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(codigo(await deshacer(m, a, f, { quien: m.e.administrador }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(persona);
    }
    expect(await imputadoContra(f)).toBe("100.00");
  });
});
