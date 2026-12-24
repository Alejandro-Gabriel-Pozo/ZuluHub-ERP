import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-3, «Ajustar la imputación de un gasto»: con la base real, los casos de uso reales y el libro real. La prueba del dueño (un gasto de 12.100 al 100 % Casa central se ajusta a 60/40: el informe por
 * sucursal cambia y el cargo, el IVA y la deuda por sucursal NO), I6 (la misma clave dos veces deja un ajuste y una auditoría; otro contenido es CLAVE_REUTILIZADA; un reparto igual al vigente no escribe),
 * concurrencia (dos ajustes a la vez sobre el mismo reparto visto: gana uno y el otro recibe IMPUTACION_CAMBIO; ajustar contra anular: nunca un ajuste sobre un gasto anulado), autorización, aislamiento entre empresas,
 * alcance por imputación vigente y que el ajuste no toca la imputación original (solo inserción) ni el libro. La atomicidad la dan la única transacción del caso de uso y la base (un ajuste sin filas o que no suma
 * 100,00 no se confirma: `compras-ajuste-de-imputacion-migracion.test.ts`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: ajustar la imputación de un gasto", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  type Base = Readonly<{ e: EscenarioDeCompras; proveedor: string; rubro: string; cuit: string }>;
  type M = Base & Readonly<{ gasto: string }>;

  /** Una empresa con proveedor, punto de venta, rubro «Electricidad» y un gasto de 12.100 imputado al 100 % a Casa central. */
  const armar = async (totalSegunFactura = "12100.00"): Promise<M> => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    const m: Base = { e, proveedor, rubro, cuit: cuitUnico() };
    const gasto = valorDe(
      await c.casos.registrarGasto(e.gerente, {
        clave: nuevoId(),
        proveedorId: proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-15",
          vencimientoDePago: "2026-11-15",
          renglones: [{ rubroId: rubro, neto: "10000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura,
          // Fuera del tope ($ 1 con una alícuota) el alta a una sola parte pide el motivo.
          ...(Math.abs(Number(totalSegunFactura) - 12100) > 1
            ? { motivoDeLaDiferencia: "Así vino el papel" }
            : {}),
          cuitDelProveedor: m.cuit,
          imputaciones: [{ sucursalId: e.sucursal, porcentaje: "100" }],
        },
      }),
    ).comprobanteId;
    return { ...m, gasto };
  };

  const sesentaCuarenta = (m: M) => [
    { sucursalId: m.e.sucursal, porcentaje: "60" },
    { sucursalId: m.e.otraSucursal, porcentaje: "40" },
  ];
  const ajustar = (
    m: M,
    imputaciones: unknown = sesentaCuarenta(m),
    extra: Readonly<{
      quien?: ContextoOperativo;
      clave?: string;
      id?: string;
      motivo?: unknown;
      sobreAjuste?: number;
    }> = {},
  ) =>
    c.casos.ajustarImputacionDeGasto(extra.quien ?? m.e.gerente, {
      clave: extra.clave ?? nuevoId(),
      comprobanteId: extra.id ?? m.gasto,
      ajuste: {
        imputaciones,
        motivo: "motivo" in extra ? extra.motivo : "El medidor es compartido",
        sobreAjuste: extra.sobreAjuste ?? 0,
      },
    });

  const ajustes = (m: M) =>
    c.contar("select count(*) as n from ajuste_de_imputacion where comprobante_id = $1", [m.gasto]);
  const auditorias = async (m: M) =>
    (await c.auditoria(m.e.empresa, "GASTO_IMPUTACION_AJUSTADA")).length;
  const asientos = (m: M) =>
    c.contar("select count(*) as n from asiento_de_saldo where origen_id = $1", [m.gasto]);
  const ficha = async (m: M, quien: ContextoOperativo = m.e.gerente) => {
    const f = valorDe(
      await c.consultas.fichaDeGasto(quien, { comprobanteId: m.gasto, conImportes: true }),
    );
    if (f === null) throw new Error("el gasto tenía que existir");
    return f;
  };

  it("la prueba del dueño: 12.100 al 100 % Casa central se ajusta a 60/40 con motivo; la imputación vigente es la nueva, el cargo, el IVA y la deuda por sucursal NO cambian y el historial muestra el original y el ajuste", async () => {
    const m = await armar();
    const antes = await ficha(m);
    expect(antes.ajusteVigente).toBe(0);
    expect(antes.imputaciones).toEqual([
      { sucursalId: m.e.sucursal, porcentaje: "100.00", importe: "12100.00" },
    ]);
    const hecho = valorDe(await ajustar(m));
    expect(hecho).toMatchObject({ numero: 1, yaExistia: false, yaEstaba: false });
    const despues = await ficha(m);
    expect(despues.ajusteVigente).toBe(1);
    expect(
      Object.fromEntries(
        despues.imputaciones.map((i) => [i.sucursalId, [i.porcentaje, i.importe]]),
      ),
    ).toEqual({
      [m.e.sucursal]: ["60.00", "7260.00"],
      [m.e.otraSucursal]: ["40.00", "4840.00"],
    });
    // El cargo, el IVA y los totales siguen igual; la deuda por sucursal sigue con el reparto original (opción A).
    expect(despues.totales).toEqual(antes.totales);
    expect(await asientos(m)).toBe(1);
    const deuda = await c.filas<{ sucursal_id: string | null; importe: string }>(
      `select d.sucursal_id, d.importe::text as importe from distribucion_de_asiento d
         join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id where a.origen_id = $1`,
      [m.gasto],
    );
    expect(deuda).toEqual([{ sucursal_id: m.e.sucursal, importe: "12100.00" }]);
    // La imputación original no se tocó y el historial lo muestra con quién, cuándo y por qué.
    expect(despues.historial).toHaveLength(2);
    expect(despues.historial[0]).toMatchObject({
      numero: 0,
      motivo: null,
      imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100.00" }],
    });
    expect(despues.historial[1]).toMatchObject({
      numero: 1,
      motivo: "El medidor es compartido",
      registradoPor: m.e.personaDelGerente,
    });
    expect(despues.historial[1]?.registradoEn).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const original = await c.filas<{ porcentaje: string }>(
      "select porcentaje::text from imputacion_de_comprobante where comprobante_id = $1",
      [m.gasto],
    );
    expect(original).toEqual([{ porcentaje: "100.00" }]);
    expect([await ajustes(m), await auditorias(m)]).toEqual([1, 1]);
    // Un segundo ajuste (viendo el primero) vuelve a cambiarla.
    valorDe(
      await ajustar(m, [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }], { sobreAjuste: 1 }),
    );
    expect((await ficha(m)).ajusteVigente).toBe(2);
  });

  it("VALIDACIÓN: sin motivo, con porcentajes que suman 99, con una sucursal repetida o de otra empresa, o con un id roto no se guarda nada", async () => {
    const m = await armar();
    const ajena = await armar();
    const codigo = async (r: ReturnType<typeof ajustar>) => {
      const x = await r;
      return x.ok ? "OK" : x.error;
    };
    expect(await codigo(ajustar(m, sesentaCuarenta(m), { motivo: "" }))).toBe("MOTIVO_REQUERIDO");
    expect(await codigo(ajustar(m, sesentaCuarenta(m), { motivo: "   " }))).toBe(
      "MOTIVO_REQUERIDO",
    );
    expect(await codigo(ajustar(m, sesentaCuarenta(m), { motivo: undefined }))).toBe(
      "MOTIVO_REQUERIDO",
    );
    expect(
      await codigo(
        ajustar(m, [
          { sucursalId: m.e.sucursal, porcentaje: "60" },
          { sucursalId: m.e.otraSucursal, porcentaje: "39" },
        ]),
      ),
    ).toBe("IMPUTACION_INVALIDA");
    expect(
      await codigo(
        ajustar(m, [
          { sucursalId: m.e.sucursal, porcentaje: "50" },
          { sucursalId: m.e.sucursal, porcentaje: "50" },
        ]),
      ),
    ).toBe("IMPUTACION_INVALIDA");
    expect(await codigo(ajustar(m, []))).toBe("IMPUTACION_INVALIDA");
    expect(await codigo(ajustar(m, "no-es-una-lista"))).toBe("IMPUTACION_INVALIDA");
    expect(await codigo(ajustar(m, [{ sucursalId: ajena.e.sucursal, porcentaje: "100" }]))).toBe(
      "SUCURSAL_NO_ENCONTRADA",
    );
    expect(await codigo(ajustar(m, sesentaCuarenta(m), { id: "no-es-un-id" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(await codigo(ajustar(m, sesentaCuarenta(m), { clave: "no-es-una-clave" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect([await ajustes(m), await auditorias(m)]).toEqual([0, 0]);
  });

  it("I6: el mismo ajuste dos veces (misma clave) deja un solo ajuste y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA; un reparto igual al vigente no escribe (yaEstaba)", async () => {
    const m = await armar();
    const clave = nuevoId();
    const primero = valorDe(await ajustar(m, sesentaCuarenta(m), { clave }));
    const repetido = valorDe(await ajustar(m, sesentaCuarenta(m), { clave }));
    expect(repetido).toMatchObject({ yaExistia: true, numero: primero.numero });
    expect([await ajustes(m), await auditorias(m)]).toEqual([1, 1]);
    // Otro contenido con la misma clave, o el mismo con otro motivo.
    expect(
      await ajustar(m, [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }], { clave }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await ajustar(m, sesentaCuarenta(m), { clave, motivo: "Otro motivo" })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    // El orden de las filas no cambia el pedido.
    expect(valorDe(await ajustar(m, [...sesentaCuarenta(m)].reverse(), { clave }))).toMatchObject({
      yaExistia: true,
    });
    // Un reparto igual al vigente (con otra clave y viendo el ajuste 1) no escribe nada.
    const igual = valorDe(await ajustar(m, sesentaCuarenta(m), { sobreAjuste: 1 }));
    expect(igual).toMatchObject({ yaEstaba: true, yaExistia: false, numero: 1 });
    expect([await ajustes(m), await auditorias(m)]).toEqual([1, 1]);
    // La misma clave sobre OTRO gasto de la empresa no se reutiliza.
    const otro = valorDe(
      await c.casos.registrarGasto(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-15",
          vencimientoDePago: "2026-11-15",
          renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura: "12100.00",
          cuitDelProveedor: m.cuit,
          imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
        },
      }),
    ).comprobanteId;
    expect(await ajustar(m, sesentaCuarenta(m), { clave, id: otro })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
  });

  it("CONCURRENCIA: dos ajustes distintos a la vez sobre lo mismo que vieron: gana uno y el otro recibe IMPUTACION_CAMBIO; queda un solo ajuste", async () => {
    const m = await armar();
    c.armarBarrera(2);
    try {
      const rs = await Promise.all([
        ajustar(m, sesentaCuarenta(m)),
        ajustar(m, [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }], {
          quien: m.e.administrador,
        }),
      ]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(rs.filter((r) => !r.ok && r.error === "IMPUTACION_CAMBIO")).toHaveLength(1);
    } finally {
      c.soltarBarrera();
    }
    expect([await ajustes(m), await auditorias(m)]).toEqual([1, 1]);
  });

  it("CONCURRENCIA e idempotencia: el MISMO ajuste con la MISMA clave a la vez deja un ajuste y una auditoría", async () => {
    const m = await armar();
    const clave = nuevoId();
    c.armarBarrera(2);
    try {
      const rs = await Promise.all([
        ajustar(m, sesentaCuarenta(m), { clave }),
        ajustar(m, sesentaCuarenta(m), { clave, quien: m.e.administrador }),
      ]);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(rs.filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
    } finally {
      c.soltarBarrera();
    }
    expect([await ajustes(m), await auditorias(m)]).toEqual([1, 1]);
  });

  it("CONCURRENCIA: ajustar y anular a la vez: nunca un ajuste sobre un gasto anulado (gana uno y el otro ve el estado nuevo)", async () => {
    const m = await armar();
    c.armarBarrera(2);
    try {
      const [aj, an] = await Promise.all([
        ajustar(m),
        c.casos.anularGasto(m.e.administrador, { comprobanteId: m.gasto, motivo: "Se cargó mal" }),
      ]);
      expect(an.ok || aj.ok).toBe(true);
      const anulado = (
        await c.filas<{ estado: string }>(
          "select estado from comprobante_de_proveedor where id = $1",
          [m.gasto],
        )
      )[0]?.estado;
      // Si se anuló, el ajuste o llegó antes (queda) o dice COMPROBANTE_ANULADO; si no se anuló, el ajuste quedó.
      if (anulado === "ANULADO" && !aj.ok) expect(aj.error).toBe("COMPROBANTE_ANULADO");
      if (anulado !== "ANULADO") expect(aj.ok).toBe(true);
    } finally {
      c.soltarBarrera();
    }
    // Y después de anulado, no se ajusta.
    const otra = await armar();
    valorDe(
      await c.casos.anularGasto(otra.e.gerente, {
        comprobanteId: otra.gasto,
        motivo: "Se cargó mal",
      }),
    );
    expect(await ajustar(otra)).toEqual({ ok: false, error: "COMPROBANTE_ANULADO" });
    expect(await ajustes(otra)).toBe(0);
  });

  it("ATOMICIDAD: si falla el ajuste después de guardarlo no queda ni la cabecera, ni las filas de imputación, ni la auditoría; la imputación vigente sigue siendo la original y reintentar sin la falla lo guarda", async () => {
    const m = await armar();
    c.inyectarFalla("ajuste");
    try {
      await expect(ajustar(m)).rejects.toThrow(/falla inyectada/);
    } finally {
      c.inyectarFalla(null);
    }
    expect([await ajustes(m), await auditorias(m)]).toEqual([0, 0]);
    expect(
      await c.contar("select count(*) as n from imputacion_de_ajuste where comprobante_id = $1", [
        m.gasto,
      ]),
    ).toBe(0);
    expect((await ficha(m)).ajusteVigente).toBe(0);
    expect(valorDe(await ajustar(m))).toMatchObject({ numero: 1, yaExistia: false });
  });

  const noSeReparte = (importe: string) => ({
    ok: false,
    error: { error: "DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE", importe },
  });

  it("TOPE (DEC-COM-232): con la diferencia fuera del tope no se reparte al ajustar (ni con motivo, ni dos veces a la vez, ni con «sin sucursal») y no se escribe nada; a una sola parte se ajusta, también con la misma clave", async () => {
    const m = await armar("12105.00");
    const clave = nuevoId();
    const rechazados = await Promise.all([
      ajustar(m, sesentaCuarenta(m), { clave }),
      ajustar(m, sesentaCuarenta(m), { clave }),
    ]);
    expect(rechazados).toEqual([noSeReparte("5.00"), noSeReparte("5.00")]);
    expect(
      await ajustar(m, [
        { sucursalId: m.e.sucursal, porcentaje: "50" },
        { sucursalId: null, porcentaje: "50" },
      ]),
    ).toEqual(noSeReparte("5.00"));
    expect([await ajustes(m), await auditorias(m)]).toEqual([0, 0]);
    expect((await ficha(m)).ajusteVigente).toBe(0);
    // El rechazo no consumió la clave: el mismo intento, a una sola parte, entra una vez.
    const unaSola = [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }];
    expect(valorDe(await ajustar(m, unaSola, { clave }))).toMatchObject({ numero: 1 });
    expect(valorDe(await ajustar(m, unaSola, { clave }))).toMatchObject({ yaExistia: true });
    expect([await ajustes(m), await auditorias(m)]).toEqual([1, 1]);
  });

  it("TOPE (DEC-COM-232): en el borde ($ 1,00) se reparte; un centavo más, no", async () => {
    const enElBorde = await armar("12101.00");
    expect(valorDe(await ajustar(enElBorde))).toMatchObject({ numero: 1 });
    const pasado = await armar("12098.99");
    expect(await ajustar(pasado)).toEqual(noSeReparte("1.01"));
  });

  it("AUTORIZACIÓN: el operador no ajusta (SIN_PERMISO); AISLAMIENTO: un gasto de otra empresa es COMPROBANTE_NO_ENCONTRADO; un comprobante que no es un gasto tampoco", async () => {
    const m = await armar();
    const ajeno = await armar();
    expect(await ajustar(m, sesentaCuarenta(m), { quien: m.e.operador })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await ajustar(m, sesentaCuarenta(m), { id: ajeno.gasto })).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    expect(await ajustar(m, sesentaCuarenta(m), { id: randomUUID() })).toEqual({
      ok: false,
      error: "COMPROBANTE_NO_ENCONTRADO",
    });
    expect([await ajustes(m), await ajustes(ajeno), await auditorias(m)]).toEqual([0, 0, 0]);
  });

  it("ALCANCE: quien ajusta alcanza el reparto vigente Y el nuevo; «sin sucursal» exige TODAS; la lista y la ficha siguen la imputación vigente", async () => {
    const m = await armar();
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      // El vigente (100 % Casa central) lo alcanza; el nuevo con Norte, no; con «sin sucursal», tampoco; uno propio, sí.
      expect(await ajustar(m, sesentaCuarenta(m), { quien: m.e.administrador })).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(
        await ajustar(m, [{ sucursalId: null, porcentaje: "100" }], { quien: m.e.administrador }),
      ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      expect(
        valorDe(
          await ajustar(m, [{ sucursalId: m.e.sucursal, porcentaje: "100" }], {
            quien: m.e.administrador,
          }),
        ),
      ).toMatchObject({ yaEstaba: true });
    } finally {
      c.alcances.delete(persona);
    }
    // Con TODAS se reparte con Norte; entonces quien solo alcanza Casa central lo sigue VIENDO (DEC-COM-177: incluye su sucursal) pero ya no lo ajusta.
    valorDe(await ajustar(m));
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(
        valorDe(await c.consultas.listarGastos(m.e.administrador, {})).filas.map(
          (f) => f.comprobanteId,
        ),
      ).toEqual([m.gasto]);
      expect(
        (await c.consultas.fichaDeGasto(m.e.administrador, { comprobanteId: m.gasto })).ok,
      ).toBe(true);
      expect(
        await ajustar(m, [{ sucursalId: m.e.sucursal, porcentaje: "100" }], {
          quien: m.e.administrador,
          sobreAjuste: 1,
        }),
      ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    } finally {
      c.alcances.delete(persona);
    }
    // El historial muestra las versiones que tocan el alcance de quien mira (la original era 100 % Casa central; la vigente, Casa central/Norte): quien solo alcanza Norte ve la vigente y no la original.
    c.alcances.set(persona, [m.e.sucursal, m.e.otraSucursal]);
    try {
      expect((await ficha(m, m.e.administrador)).historial.map((h) => h.numero)).toEqual([0, 1]);
      c.alcances.set(persona, [m.e.otraSucursal]);
      expect((await ficha(m, m.e.administrador)).historial.map((h) => h.numero)).toEqual([1]);
    } finally {
      c.alcances.delete(persona);
    }
    // Y al revés: se ajusta a Norte y quien solo alcanza Norte lo ve.
    valorDe(
      await ajustar(m, [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }], { sobreAjuste: 1 }),
    );
    c.alcances.set(persona, [m.e.otraSucursal]);
    try {
      expect(
        valorDe(await c.consultas.listarGastos(m.e.administrador, {})).filas.map(
          (f) => f.comprobanteId,
        ),
      ).toEqual([m.gasto]);
    } finally {
      c.alcances.delete(persona);
    }
  });
});
