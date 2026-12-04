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

/**
 * Compras CP-2a-2, «anular una retención» (anularRetencionDePago) y «completar los datos del certificado» (completarDatosDeRetencion): con la base real. Anular: espejo de la retención sin anular el pago, la deuda de la factura
 * sube, no se borra nada, I6 (anular dos veces deja un solo espejo), un saldo ya aplicado frena. Completar: versiones (la vigente es la última), idempotencia (I7), motivo solo si se pisa, dos a la vez (gana uno), nunca
 * cambia el tipo ni el importe. Autorización, alcance y aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: las retenciones de un pago", () => {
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
  const enParalelo = async <T>(trabajos: readonly (() => Promise<T>)[]): Promise<T[]> => {
    c.armarBarrera(trabajos.length);
    try {
      return await Promise.all(trabajos.map((t) => t()));
    } finally {
      c.soltarBarrera();
    }
  };
  const idDeRetencion = async (pagoId: string, numero = 1): Promise<string> =>
    (
      await c.filas<{ id: string }>(
        "select id from retencion_de_pago where pago_id = $1 and numero = $2 and anula_a is null",
        [pagoId, numero],
      )
    )[0]?.id as string;
  /** Un pago de 10.000 transferidos y una retención de 2.100 que cancelan la factura de 12.100. */
  const pagoConRetencion = async (m: MundoDePagos, datos: Record<string, unknown> = {}) => {
    const f = await gastoDe(c, m, "10000.00", "12100.00");
    const r = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "10000.00" }],
          imputaciones: [{ comprobanteId: f, importe: "12100.00" }],
          retenciones: [retencion({ importe: "2100.00", ...datos })],
        }) as never,
      ),
    );
    return { f, pagoId: r.pagoId, retencionId: await idDeRetencion(r.pagoId) };
  };
  const anularRet = (
    m: MundoDePagos,
    retencionId: string,
    quien = m.e.gerente,
    motivo = "Certificado mal emitido",
    clave = nuevoId(),
  ) => c.casos.anularRetencionDePago(quien, { clave, retencionId, motivo });
  const completar = (
    m: MundoDePagos,
    retencionId: string,
    versionVista: number,
    campos: Record<string, unknown>,
    opciones: Readonly<{ clave?: string; quien?: typeof m.e.gerente }> = {},
  ) =>
    c.casos.completarDatosDeRetencion(opciones.quien ?? m.e.gerente, {
      clave: opciones.clave ?? nuevoId(),
      retencionId,
      versionVista,
      ...campos,
    });
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const versiones = (retencionId: string) =>
    l.cuantos("dato_de_retencion", "retencion_id = $1", [retencionId]);

  it("anular una retención deja su espejo sin anular el pago: la deuda de la factura sube por esa retención y nada se borra", async () => {
    const m = await armarMundo(c);
    const { f, pagoId, retencionId } = await pagoConRetencion(m);
    expect(await l.pendiente(f)).toBe("0.00");
    expect(valorDe(await anularRet(m, retencionId))).toEqual({ anulada: true, yaExistia: false });
    expect(await l.pendiente(f)).toBe("2100.00");
    expect(await l.saldo(m)).toBe("2100.00");
    expect(await l.cuantos("pago_a_proveedor", "id = $1 and anula_a is null", [pagoId])).toBe(1);
    expect(await l.cuantos("pago_a_proveedor", "anula_a = $1", [pagoId])).toBe(0);
    expect(await l.cuantos("retencion_de_pago", "pago_id = $1", [pagoId])).toBe(2);
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [retencionId])).toBe(1);
    expect(
      (await l.asientosDelPago(pagoId)).map((a) => [a.orden, a.naturaleza, a.importe]),
    ).toEqual([
      [1, "ORIGINAL", "-10000.00"],
      [11, "ORIGINAL", "-2100.00"],
      [11, "ANULACION", "2100.00"],
    ]);
    expect(await auditorias(m, "RETENCION_ANULADA")).toBe(1);
    // La factura vuelve a deberse y un pago normal la cubre.
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "2100.00" }],
          imputaciones: [{ comprobanteId: f, importe: "2100.00" }],
        }) as never,
      ),
    );
    expect(await l.pendiente(f)).toBe("0.00");
  });

  it("I6: anular dos veces la misma retención (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, RETENCION_YA_ANULADA; la misma clave sobre otra retención, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const { f, retencionId } = await pagoConRetencion(m);
    const clave = nuevoId();
    expect(
      valorDe(await anularRet(m, retencionId, m.e.gerente, "Certificado mal emitido", clave)),
    ).toEqual({ anulada: true, yaExistia: false });
    // El mismo pedido otra vez, con el estado ya cambiado: devuelve lo hecho.
    expect(
      valorDe(await anularRet(m, retencionId, m.e.gerente, "Certificado mal emitido", clave)),
    ).toEqual({ anulada: true, yaExistia: true });
    expect(codigo(await anularRet(m, retencionId))).toBe("RETENCION_YA_ANULADA");
    const otra = await pagoConRetencion(m);
    expect(
      codigo(await anularRet(m, otra.retencionId, m.e.gerente, "Certificado mal emitido", clave)),
    ).toBe("CLAVE_REUTILIZADA");
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [retencionId])).toBe(1);
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [otra.retencionId])).toBe(0);
    expect(await auditorias(m, "RETENCION_ANULADA")).toBe(1);
    expect(await l.pendiente(f)).toBe("2100.00");
  });

  it("CONCURRENCIA: dos anulaciones de la misma retención a la vez dejan una sola; la otra recibe RETENCION_YA_ANULADA y ninguna agota los reintentos", async () => {
    const m = await armarMundo(c);
    const { f, retencionId } = await pagoConRetencion(m);
    const rs = await enParalelo([() => anularRet(m, retencionId), () => anularRet(m, retencionId)]);
    for (const r of rs) expect(codigo(r)).not.toBe("ConcurrenciaAgotada");
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok).map(codigo)).toEqual(["RETENCION_YA_ANULADA"]);
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [retencionId])).toBe(1);
    expect(await l.pendiente(f)).toBe("2100.00");
  });

  it("anular una retención de un anticipo cuyo saldo ya se aplicó frena con ANTICIPO_APLICADO y no cambia nada; anular el pago entero después de anular la retención deja un solo espejo por asiento", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00");
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      retenciones: [retencion({ importe: "100.00" })],
    });
    void _i;
    const a = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    const retencionId = await idDeRetencion(a.pagoId);
    // 1.000 de crédito + 100 de la retención: se aplican 1.050, así que la retención ya se usó en parte.
    valorDe(
      await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        comprobanteId: f,
        importe: "1050.00",
      }),
    );
    expect(codigo(await anularRet(m, retencionId))).toBe("ANTICIPO_APLICADO");
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [retencionId])).toBe(0);
    expect(await auditorias(m, "RETENCION_ANULADA")).toBe(0);
    // Con la aplicación deshecha se puede.
    valorDe(
      await c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        comprobanteId: f,
        motivo: "Se aplicó mal",
      }),
    );
    valorDe(await anularRet(m, retencionId));
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        motivo: "Error",
      }),
    );
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [retencionId])).toBe(1);
    expect(await l.saldo(m)).toBe("12100.00");
  });

  it("anular una retención de un pago anulado o una que no existe se rechaza sin escribir", async () => {
    const m = await armarMundo(c);
    const { pagoId, retencionId } = await pagoConRetencion(m);
    expect(codigo(await anularRet(m, nuevoId()))).toBe("RETENCION_NO_ENCONTRADA");
    expect(codigo(await anularRet(m, "no-es-un-id"))).toBe("RETENCION_NO_ENCONTRADA");
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, { clave: nuevoId(), pagoId, motivo: "Error" }),
    );
    expect(codigo(await anularRet(m, retencionId))).toBe("PAGO_YA_ANULADO");
    expect(codigo(await anularRet(m, retencionId, m.e.gerente, " "))).toBe("MOTIVO_REQUERIDO");
  });

  it("AUTORIZACIÓN, ALCANCE Y AISLAMIENTO: el operador no anula; quien no alcanza la sucursal de la factura tampoco; otra empresa no ve la retención", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const r = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "10000.00" }],
          imputaciones: [{ comprobanteId: f, importe: "12100.00" }],
          retenciones: [retencion({ importe: "2100.00" })],
        }) as never,
      ),
    );
    const retencionId = await idDeRetencion(r.pagoId);
    expect(codigo(await anularRet(m, retencionId, m.e.operador))).toBe("SIN_PERMISO");
    expect(codigo(await anularRet(otra, retencionId, otra.e.gerente))).toBe(
      "RETENCION_NO_ENCONTRADA",
    );
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigo(await anularRet(m, retencionId, m.e.administrador))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(persona);
    }
    expect(await l.cuantos("retencion_de_pago", "anula_a = $1", [retencionId])).toBe(0);
    expect(await l.pendiente(f)).toBe("0.00");
  });

  it("completar los datos: lo que faltaba entra sin motivo como versión 1 y la fila original no cambia; el tipo y el importe nunca se tocan", async () => {
    const m = await armarMundo(c);
    const { retencionId } = await pagoConRetencion(m);
    const r = valorDe(
      await completar(m, retencionId, 0, {
        numeroDeCertificado: "0001-00000099",
        fechaDelCertificado: "2026-10-11",
        regimen: "Ganancias 078",
        base: "21000.00",
        alicuota: "10.00",
      }),
    );
    expect(r).toEqual({ version: 1, yaExistia: false, yaEstaba: false });
    expect(await versiones(retencionId)).toBe(1);
    expect(
      await c.filas(
        "select tipo, importe::text as importe, numero_de_certificado from retencion_de_pago where id = $1",
        [retencionId],
      ),
    ).toEqual([{ tipo: "GANANCIAS", importe: "2100.00", numero_de_certificado: null }]);
    expect(await auditorias(m, "RETENCION_DATOS_COMPLETADOS")).toBe(1);
    // Sin ningún dato nuevo no hay versión nueva.
    expect(
      valorDe(await completar(m, retencionId, 1, { numeroDeCertificado: "0001-00000099" })),
    ).toEqual({ version: 1, yaExistia: false, yaEstaba: true });
    expect(await versiones(retencionId)).toBe(1);
    // El importe y el tipo no son campos de este caso: un pedido que los trae no los cambia.
    valorDe(await completar(m, retencionId, 1, { referencia: "Expediente 12", importe: "1.00" }));
    expect(
      (
        await c.filas<{ importe: string }>(
          "select importe::text as importe from retencion_de_pago where id = $1",
          [retencionId],
        )
      )[0]?.importe,
    ).toBe("2100.00");
  });

  it("pisar un dato ya informado pide motivo (MOTIVO_REQUERIDO) y con motivo agrega una versión; quien vio una versión vieja recibe DATOS_DE_RETENCION_CAMBIARON", async () => {
    const m = await armarMundo(c);
    const { retencionId } = await pagoConRetencion(m, { numeroDeCertificado: "0001-00000007" });
    expect(
      codigo(await completar(m, retencionId, 0, { numeroDeCertificado: "0001-00000008" })),
    ).toBe("MOTIVO_REQUERIDO");
    expect(await versiones(retencionId)).toBe(0);
    valorDe(
      await completar(m, retencionId, 0, {
        numeroDeCertificado: "0001-00000008",
        motivo: "Estaba mal tipeado",
      }),
    );
    expect(await versiones(retencionId)).toBe(1);
    // Quien todavía veía la versión 0 no pisa a ciegas.
    expect(
      codigo(
        await completar(m, retencionId, 0, { regimen: "Ganancias 078", motivo: "Otro cambio" }),
      ),
    ).toBe("DATOS_DE_RETENCION_CAMBIARON");
    valorDe(await completar(m, retencionId, 1, { regimen: "Ganancias 078" }));
    expect(await versiones(retencionId)).toBe(2);
  });

  it("la BASE ya cargada también pide motivo para cambiarla (define el importe retenido); escrita de otra forma pero igual (1000 y 1000.00) no cambia nada", async () => {
    const m = await armarMundo(c);
    const { retencionId } = await pagoConRetencion(m, { base: "1000.00" });
    expect(codigo(await completar(m, retencionId, 0, { base: "2000.00" }))).toBe(
      "MOTIVO_REQUERIDO",
    );
    expect(await versiones(retencionId)).toBe(0);
    expect(valorDe(await completar(m, retencionId, 0, { base: "1000" }))).toEqual({
      version: 0,
      yaExistia: false,
      yaEstaba: true,
    });
    expect(await versiones(retencionId)).toBe(0);
    valorDe(await completar(m, retencionId, 0, { base: "2000.00", motivo: "La base estaba mal" }));
    expect(
      (
        await c.filas<{ base: string; motivo: string }>(
          "select base::text as base, motivo from dato_de_retencion where retencion_id = $1",
          [retencionId],
        )
      )[0],
    ).toEqual({ base: "2000.00", motivo: "La base estaba mal" });
    // Completar una base que faltaba no pide motivo.
    const sinBase = await pagoConRetencion(m);
    valorDe(await completar(m, sinBase.retencionId, 0, { base: "500.00" }));
  });

  it("I7: completar los datos dos veces (misma clave) deja una sola versión y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const { retencionId } = await pagoConRetencion(m);
    const clave = nuevoId();
    expect(valorDe(await completar(m, retencionId, 0, { regimen: "IVA 10" }, { clave }))).toEqual({
      version: 1,
      yaExistia: false,
      yaEstaba: false,
    });
    expect(valorDe(await completar(m, retencionId, 0, { regimen: "IVA 10" }, { clave }))).toEqual({
      version: 1,
      yaExistia: true,
      yaEstaba: false,
    });
    expect(await versiones(retencionId)).toBe(1);
    expect(await auditorias(m, "RETENCION_DATOS_COMPLETADOS")).toBe(1);
    expect(codigo(await completar(m, retencionId, 0, { regimen: "IVA 21" }, { clave }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(await versiones(retencionId)).toBe(1);
  });

  it("CONCURRENCIA: dos personas completan la misma versión a la vez con datos distintos: gana una y la otra recibe DATOS_DE_RETENCION_CAMBIARON", async () => {
    const m = await armarMundo(c);
    const { retencionId } = await pagoConRetencion(m);
    const rs = await enParalelo([
      () => completar(m, retencionId, 0, { regimen: "Ganancias 078" }),
      () =>
        completar(m, retencionId, 0, { regimen: "Ganancias 094" }, { quien: m.e.administrador }),
    ]);
    for (const r of rs) expect(codigo(r)).not.toBe("ConcurrenciaAgotada");
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok).map(codigo)).toEqual(["DATOS_DE_RETENCION_CAMBIARON"]);
    expect(await versiones(retencionId)).toBe(1);
    expect(await auditorias(m, "RETENCION_DATOS_COMPLETADOS")).toBe(1);
  });

  it("completar rechaza fecha futura o inválida, importes mal formados, retención anulada o de otra empresa y al operador", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const { retencionId } = await pagoConRetencion(m);
    expect(codigo(await completar(m, retencionId, 0, { fechaDelCertificado: "2099-01-01" }))).toBe(
      "FECHA_INVALIDA",
    );
    expect(codigo(await completar(m, retencionId, 0, { fechaDelCertificado: "ayer" }))).toBe(
      "FECHA_INVALIDA",
    );
    expect(codigo(await completar(m, retencionId, 0, { alicuota: "100.01" }))).toBe(
      "RETENCION_INVALIDA",
    );
    expect(codigo(await completar(m, retencionId, 0, { base: "-1.00" }))).toBe(
      "RETENCION_INVALIDA",
    );
    expect(codigo(await completar(m, retencionId, -1, { regimen: "x" }))).toBe(
      "RETENCION_INVALIDA",
    );
    expect(
      codigo(await completar(m, retencionId, 0, { regimen: "x" }, { quien: m.e.operador })),
    ).toBe("SIN_PERMISO");
    expect(
      codigo(await completar(otra, retencionId, 0, { regimen: "x" }, { quien: otra.e.gerente })),
    ).toBe("RETENCION_NO_ENCONTRADA");
    expect(await versiones(retencionId)).toBe(0);
    valorDe(await anularRet(m, retencionId));
    expect(codigo(await completar(m, retencionId, 0, { regimen: "x" }))).toBe(
      "RETENCION_YA_ANULADA",
    );
  });
});
