import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { crearCasosDeUsoDeCompras } from "../../src/modulos/compras/publico";

/**
 * Compras CP-5, el ajuste manual del saldo de un proveedor (ajustarSaldoDeProveedor y anularAjusteDeSaldo): un asiento `AJUSTE_DE_SALDO` (±) con motivo SIEMPRE obligatorio, quién y cuándo, sin caja y sin imputar; se anula con el
 * espejo del libro (una sola vez, la impone la base) y nada se borra ni se edita. I1 e I2 (idempotencia: el doble clic deja uno), reparto por sucursal (la regla del gasto), concurrencia (dos ajustes a la vez suman; ajuste contra
 * pago no se abraza), autorización (el operador y el gerente de una sola sucursal, rechazados), aislamiento entre empresas y atomicidad.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: el ajuste manual del saldo de un proveedor", () => {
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

  const ajustar = (m: MundoDePagos, extra: Record<string, unknown> = {}, quien = m.e.gerente) =>
    c.casos.ajustarSaldoDeProveedor(quien, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      direccion: "DEBEMOS_MAS",
      importe: "1000.00",
      motivo: "Diferencia de inventario con el proveedor",
      ...extra,
    } as never);
  const anular = (
    m: MundoDePagos,
    ajusteId: string,
    extra: Record<string, unknown> = {},
    quien = m.e.gerente,
  ) =>
    c.casos.anularAjusteDeSaldo(quien, {
      clave: nuevoId(),
      ajusteId,
      motivo: "Se cargó por error",
      ...extra,
    });
  const ajustes = (m: MundoDePagos) =>
    l.cuantos(
      "asiento_de_saldo",
      "empresa_id = $1 and clase = 'AJUSTE_DE_SALDO' and naturaleza = 'ORIGINAL'",
      [m.e.empresa],
    );
  const espejos = (m: MundoDePagos) =>
    l.cuantos(
      "asiento_de_saldo",
      "empresa_id = $1 and clase = 'AJUSTE_DE_SALDO' and naturaleza = 'ANULACION'",
      [m.e.empresa],
    );
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const centros = (asientoId: string) =>
    c.filas<{ s: string | null; i: string }>(
      `select d.sucursal_id as s, d.importe::text as i from distribucion_de_asiento d where d.asiento_id = $1 order by d.sucursal_id nulls last`,
      [asientoId],
    );
  const enParalelo = async <T>(trabajos: readonly (() => Promise<T>)[]): Promise<T[]> => {
    c.armarBarrera(trabajos.length);
    try {
      return await Promise.all(trabajos.map((t) => t()));
    } finally {
      c.soltarBarrera();
    }
  };

  it("«Debemos más» suma y «Debemos menos» resta: el asiento lleva el motivo, quién y cuándo; la auditoría lleva el motivo y no el nombre del proveedor; el saldo queda en el libro", async () => {
    const m = await armarMundo(c);
    const mas = valorDe(await ajustar(m, { importe: "1000.00" }));
    expect(mas).toMatchObject({ yaExistia: false });
    expect(await l.saldo(m)).toBe("1000.00");
    valorDe(
      await ajustar(m, { direccion: "DEBEMOS_MENOS", importe: "300.50", motivo: "Bonificación" }),
    );
    expect(await l.saldo(m)).toBe("699.50");
    const [asiento] = await c.filas<{
      clase: string;
      importe: string;
      detalle: string;
      registrado_por: string;
      registrado_en: Date;
      sentido: string;
    }>(
      "select clase, importe::text as importe, detalle, registrado_por, registrado_en, sentido from asiento_de_saldo where id = $1",
      [mas.ajusteId],
    );
    expect(asiento).toMatchObject({
      clase: "AJUSTE_DE_SALDO",
      importe: "1000.00",
      detalle: "Diferencia de inventario con el proveedor",
      registrado_por: m.e.personaDelGerente,
      sentido: "A_PAGAR",
    });
    expect(asiento?.registrado_en).toBeInstanceOf(Date);
    // Sin sucursal elegida queda «sin sucursal»: no se inventa un destino.
    expect(await centros(mas.ajusteId)).toEqual([{ s: null, i: "1000.00" }]);
    const [auditoria] = await c.auditoria(m.e.empresa, "AJUSTE_DE_SALDO_REGISTRADO");
    expect(auditoria).toMatchObject({
      actor_persona_id: m.e.personaDelGerente,
      entidad_id: mas.ajusteId,
      despues: {
        proveedorId: m.proveedor,
        direccion: "DEBEMOS_MAS",
        importe: "1000.00",
        motivo: "Diferencia de inventario con el proveedor",
      },
    });
    expect(JSON.stringify(auditoria?.despues)).not.toContain("nombre");
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(2);
  });

  it("el motivo es SIEMPRE obligatorio y el pedido se valida con lista de permitidos: sin motivo, importe, dirección, moneda o identificadores inválidos no se escribe nada", async () => {
    const m = await armarMundo(c);
    for (const motivo of [undefined, "", "   ", "...", 5, "con <etiqueta>"]) {
      expect(codigoDe(await ajustar(m, { motivo }))).toBe("MOTIVO_REQUERIDO");
    }
    for (const importe of ["0.00", "0", "-5.00", "abc", "", "1e3", "1.005", 10, "1000000000.00"]) {
      expect(codigoDe(await ajustar(m, { importe }))).toBe("AJUSTE_INVALIDO");
    }
    for (const direccion of ["", "MAS", "debemos_mas", undefined, 1]) {
      expect(codigoDe(await ajustar(m, { direccion }))).toBe("AJUSTE_INVALIDO");
    }
    expect(codigoDe(await ajustar(m, { moneda: "USD" }))).toBe("MONEDA_NO_SOPORTADA");
    expect(codigoDe(await ajustar(m, { clave: "no-es-uuid" }))).toBe("IDENTIFICADOR_INVALIDO");
    expect(codigoDe(await ajustar(m, { proveedorId: "no-es-uuid" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(
      codigoDe(await ajustar(m, { reparto: [{ sucursalId: m.e.sucursal, porcentaje: "50" }] })),
    ).toBe("AJUSTE_INVALIDO");
    expect(await ajustes(m)).toBe(0);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(0);
    expect(await l.saldo(m)).toBe("0.00");
  });

  it("I1: el mismo ajuste dos veces (misma clave) deja un asiento y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const pedido = {
      clave: nuevoId(),
      importe: "250.00",
      motivo: "Diferencia de precio",
      reparto: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    };
    const primero = valorDe(await ajustar(m, pedido));
    expect(primero.yaExistia).toBe(false);
    // El doble clic en el mismo instante: uno escribe y el otro devuelve lo hecho.
    const repetidos = await enParalelo([() => ajustar(m, pedido), () => ajustar(m, pedido)]);
    expect(repetidos.map((r) => valorDe(r))).toEqual([
      { ajusteId: primero.ajusteId, yaExistia: true },
      { ajusteId: primero.ajusteId, yaExistia: true },
    ]);
    const otra = valorDe(await ajustar(m, { ...pedido, clave: nuevoId() }));
    expect(otra.yaExistia).toBe(false);
    expect(await ajustes(m)).toBe(2);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(2);
    expect(await l.saldo(m)).toBe("500.00");
    for (const distinto of [
      { importe: "251.00" },
      { motivo: "Otro motivo" },
      { direccion: "DEBEMOS_MENOS" },
      { reparto: undefined },
      { reparto: [{ sucursalId: m.e.sucursal, porcentaje: "100" }] },
      { proveedorId: nuevoId() },
    ]) {
      expect(codigoDe(await ajustar(m, { ...pedido, ...distinto }))).toBe("CLAVE_REUTILIZADA");
    }
    expect(await ajustes(m)).toBe(2);
  });

  it("repetir devuelve lo hecho aunque el proveedor se haya dado de baja después; un pedido nuevo sobre el proveedor dado de baja, no", async () => {
    const m = await armarMundo(c);
    const pedido = { clave: nuevoId() };
    const hecho = valorDe(await ajustar(m, pedido));
    valorDe(await c.clientes.desactivarParte(m.e.gerente, { parteId: m.proveedor }));
    expect(valorDe(await ajustar(m, pedido))).toEqual({
      ajusteId: hecho.ajusteId,
      yaExistia: true,
    });
    expect(codigoDe(await ajustar(m))).toBe("PROVEEDOR_NO_ENCONTRADO");
    expect(await ajustes(m)).toBe(1);
  });

  it("el reparto por sucursal es el del gasto: porcentaje a mano, el sobrante de centavos a la primera y la suma exacta; un reparto que no suma 100 o una sucursal ajena se rechaza sin escribir", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const ordenadas = [String(m.e.sucursal), String(m.e.otraSucursal)].sort();
    const primera = ordenadas[0] ?? "";
    const segunda = ordenadas[1] ?? "";
    const r = valorDe(
      await ajustar(m, {
        importe: "100.01",
        reparto: [
          { sucursalId: segunda, porcentaje: "50" },
          { sucursalId: primera, porcentaje: "50" },
        ],
      }),
    );
    expect(await centros(r.ajusteId)).toEqual([
      { s: primera, i: "50.01" },
      { s: segunda, i: "50.00" },
    ]);
    const menos = valorDe(
      await ajustar(m, {
        direccion: "DEBEMOS_MENOS",
        importe: "100.01",
        reparto: [
          { sucursalId: primera, porcentaje: "50" },
          { sucursalId: segunda, porcentaje: "50" },
        ],
      }),
    );
    expect(await centros(menos.ajusteId)).toEqual([
      { s: primera, i: "-50.01" },
      { s: segunda, i: "-50.00" },
    ]);
    // La suma de lo que se debe por sucursal es exactamente el saldo.
    const desglose = await c.filas<{ t: string }>(
      "select coalesce(sum(saldo), 0)::text as t from saldo_de_parte_por_centro_de_costo where parte_id = $1 and sentido = 'A_PAGAR'",
      [m.proveedor],
    );
    expect(desglose[0]?.t).toBe(await l.saldo(m));
    for (const reparto of [
      [{ sucursalId: primera, porcentaje: "60" }],
      [
        { sucursalId: primera, porcentaje: "50" },
        { sucursalId: primera, porcentaje: "50" },
      ],
      [
        { sucursalId: null, porcentaje: "50" },
        { sucursalId: primera, porcentaje: "50" },
      ],
      [],
    ]) {
      expect(codigoDe(await ajustar(m, { reparto }))).toBe("AJUSTE_INVALIDO");
    }
    expect(
      codigoDe(await ajustar(m, { reparto: [{ sucursalId: otra.e.sucursal, porcentaje: "100" }] })),
    ).toBe("SUCURSAL_NO_ENCONTRADA");
    expect(
      codigoDe(await ajustar(m, { reparto: [{ sucursalId: nuevoId(), porcentaje: "100" }] })),
    ).toBe("SUCURSAL_NO_ENCONTRADA");
    expect(await ajustes(m)).toBe(2);
  });

  it("anular un ajuste: el saldo vuelve al de antes, el ajuste original sigue con quién, cuándo y motivo, y el espejo lleva el motivo de la anulación; nada se borra ni se edita", async () => {
    const m = await armarMundo(c);
    valorDe(await ajustar(m, { importe: "40.00", motivo: "Otro ajuste" }));
    const saldoAntes = await l.saldo(m);
    const ajuste = valorDe(await ajustar(m, { importe: "1000.00" }));
    expect(await l.saldo(m)).toBe("1040.00");
    expect(codigoDe(await anular(m, ajuste.ajusteId, { motivo: undefined }))).toBe(
      "MOTIVO_REQUERIDO",
    );
    expect(codigoDe(await anular(m, ajuste.ajusteId, { motivo: "   " }))).toBe("MOTIVO_REQUERIDO");
    expect(await espejos(m)).toBe(0);
    const anulado = valorDe(await anular(m, ajuste.ajusteId, { motivo: "Se cargó dos veces" }));
    expect(anulado).toEqual({ anulado: true, yaExistia: false });
    expect(await l.saldo(m)).toBe(saldoAntes);
    expect(await espejos(m)).toBe(1);
    const filas = await c.filas<{
      id: string;
      naturaleza: string;
      importe: string;
      detalle: string;
      anula_a: string | null;
      registrado_por: string;
    }>(
      `select id, naturaleza, importe::text as importe, detalle, anula_a, registrado_por from asiento_de_saldo
        where empresa_id = $1 and clase = 'AJUSTE_DE_SALDO' and importe in (1000.00, -1000.00) order by registrado_en, id`,
      [m.e.empresa],
    );
    expect(filas).toEqual([
      {
        id: ajuste.ajusteId,
        naturaleza: "ORIGINAL",
        importe: "1000.00",
        detalle: "Diferencia de inventario con el proveedor",
        anula_a: null,
        registrado_por: m.e.personaDelGerente,
      },
      {
        id: expect.any(String) as string,
        naturaleza: "ANULACION",
        importe: "-1000.00",
        detalle: "Se cargó dos veces",
        anula_a: ajuste.ajusteId,
        registrado_por: m.e.personaDelGerente,
      },
    ]);
    const [auditoria] = await c.auditoria(m.e.empresa, "AJUSTE_DE_SALDO_ANULADO");
    expect(auditoria).toMatchObject({
      entidad_id: ajuste.ajusteId,
      despues: { estado: "ANULADO", proveedorId: m.proveedor, motivo: "Se cargó dos veces" },
    });
    // Nada se borra ni se edita: la base lo impide aun al dueño.
    await expect(
      c.filas("update asiento_de_saldo set detalle = 'cambiado' where id = $1", [ajuste.ajusteId]),
    ).rejects.toThrow();
    await expect(
      c.filas("delete from asiento_de_saldo where id = $1", [ajuste.ajusteId]),
    ).rejects.toThrow();
    expect(await ajustes(m)).toBe(2);
  });

  it("I2: anular dos veces el mismo ajuste (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, AJUSTE_YA_ANULADO; con la misma clave y otro motivo, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const ajuste = valorDe(await ajustar(m));
    const clave = nuevoId();
    const primera = valorDe(await anular(m, ajuste.ajusteId, { clave }));
    expect(primera.yaExistia).toBe(false);
    expect(valorDe(await anular(m, ajuste.ajusteId, { clave }))).toEqual({
      anulado: true,
      yaExistia: true,
    });
    const repetidas = await enParalelo([
      () => anular(m, ajuste.ajusteId, { clave }),
      () => anular(m, ajuste.ajusteId, { clave }),
    ]);
    expect(repetidas.map((r) => valorDe(r).yaExistia)).toEqual([true, true]);
    expect(codigoDe(await anular(m, ajuste.ajusteId))).toBe("AJUSTE_YA_ANULADO");
    expect(codigoDe(await anular(m, ajuste.ajusteId, { clave, motivo: "Otro motivo" }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    const otro = valorDe(await ajustar(m));
    expect(codigoDe(await anular(m, otro.ajusteId, { clave }))).toBe("CLAVE_REUTILIZADA");
    expect(await espejos(m)).toBe(1);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_ANULADO")).toBe(1);
    expect(await l.saldo(m)).toBe("1000.00");
  });

  it("dos anulaciones del mismo ajuste a la vez (claves distintas) dejan UN solo espejo: la base lo impide y la otra recibe AJUSTE_YA_ANULADO", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const ajuste = valorDe(await ajustar(m));
      const rs = await enParalelo([
        () => anular(m, ajuste.ajusteId),
        () => anular(m, ajuste.ajusteId),
      ]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(rs.filter((r) => !r.ok).map((r) => codigoDe(r))).toEqual(["AJUSTE_YA_ANULADO"]);
      expect(await espejos(m)).toBe(1);
      expect(await l.saldo(m)).toBe("0.00");
    }
  });

  it("solo se anula un ajuste de la empresa: una factura, un pago, un asiento ajeno o un id que no existe son AJUSTE_NO_ENCONTRADO y no escriben nada", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const factura = await gastoDe(c, m, "1000.00", "1210.00");
    const pago = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
          imputaciones: [{ comprobanteId: factura, importe: "100.00" }],
        }) as never,
      ),
    );
    const [asientoDeLaFactura] = await c.filas<{ id: string }>(
      "select id from asiento_de_saldo where origen_id = $1 and anula_a is null",
      [factura],
    );
    const [asientoDelPago] = await c.filas<{ id: string }>(
      "select id from asiento_de_saldo where origen_id = $1 and origen_orden = 1",
      [pago.pagoId],
    );
    const ajeno = valorDe(await ajustar(otra));
    for (const id of [
      asientoDeLaFactura?.id ?? "",
      asientoDelPago?.id ?? "",
      ajeno.ajusteId,
      nuevoId(),
      "no-es-uuid",
    ]) {
      expect(codigoDe(await anular(m, id))).toBe("AJUSTE_NO_ENCONTRADO");
    }
    // Un espejo no es un ajuste que se pueda anular.
    const propio = valorDe(await ajustar(m));
    valorDe(await anular(m, propio.ajusteId));
    const [espejo] = await c.filas<{ id: string }>(
      "select id from asiento_de_saldo where anula_a = $1",
      [propio.ajusteId],
    );
    expect(codigoDe(await anular(m, espejo?.id ?? ""))).toBe("AJUSTE_NO_ENCONTRADO");
    expect(await espejos(otra)).toBe(0);
    expect(await ajustes(otra)).toBe(1);
  });

  describe("reintegrar el saldo a favor de un ajuste (dueño, 29/12: A-117 punto 55)", () => {
    const aFavor = async (m: MundoDePagos, importe = "500.00") => {
      const ajuste = valorDe(await ajustar(m, { direccion: "DEBEMOS_MENOS", importe }));
      const [asiento] = await c.filas<{ origen_id: string }>(
        "select origen_id from asiento_de_saldo where id = $1",
        [ajuste.ajusteId],
      );
      return { ajusteId: ajuste.ajusteId, origenId: asiento?.origen_id ?? "" };
    };
    const reintegrar = (
      m: MundoDePagos,
      origenId: string,
      importe: string,
      extra: Record<string, unknown> = {},
    ) =>
      c.casos.registrarReintegroDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe }],
        creditos: [{ tipo: "AJUSTE_DE_SALDO", id: origenId, orden: 1, importe }],
        motivo: "El proveedor devolvió la bonificación",
        ...extra,
      });

    it("se reintegra hasta lo disponible y no más; el ajuste no se anula hasta anular el reintegro", async () => {
      const m = await armarMundo(c);
      const a = await aFavor(m);
      expect(codigoDe(await reintegrar(m, a.origenId, "500.01"))).toBe(
        "APLICACION_EXCEDE_LO_DISPONIBLE",
      );
      const r = valorDe(await reintegrar(m, a.origenId, "300.00"));
      expect(codigoDe(await anular(m, a.ajusteId))).toBe("AJUSTE_CON_REINTEGRO");
      expect(await espejos(m)).toBe(0);
      valorDe(
        await c.casos.anularReintegro(m.e.gerente, {
          clave: nuevoId(),
          reintegroId: r.reintegroId,
          motivo: "Se cargó por error",
        }),
      );
      expect(valorDe(await anular(m, a.ajusteId)).anulado).toBe(true);
    });

    it("un ajuste «Debemos más» no es un saldo a favor", async () => {
      const m = await armarMundo(c);
      const ajuste = valorDe(await ajustar(m));
      const [asiento] = await c.filas<{ origen_id: string }>(
        "select origen_id from asiento_de_saldo where id = $1",
        [ajuste.ajusteId],
      );
      expect(codigoDe(await reintegrar(m, asiento?.origen_id ?? "", "1.00"))).toBe(
        "CREDITO_NO_REINTEGRABLE",
      );
    });

    it("el mismo reintegro dos veces a la vez deja UNO; dos distintos que juntos pasan el saldo, gana uno", async () => {
      const m = await armarMundo(c);
      const a = await aFavor(m);
      const clave = nuevoId();
      const iguales = await enParalelo([
        () => reintegrar(m, a.origenId, "100.00", { clave }),
        () => reintegrar(m, a.origenId, "100.00", { clave }),
      ]);
      expect(new Set(iguales.map((r) => valorDe(r).reintegroId)).size).toBe(1);
      const distintos = await enParalelo([
        () => reintegrar(m, a.origenId, "300.00"),
        () => reintegrar(m, a.origenId, "300.00"),
      ]);
      expect(distintos.filter((r) => r.ok)).toHaveLength(1);
      expect(distintos.filter((r) => !r.ok).map(codigoDe)).toEqual([
        "APLICACION_EXCEDE_LO_DISPONIBLE",
      ]);
    });

    it("anular el ajuste y reintegrarlo a la vez: entra uno solo de los dos", async () => {
      const m = await armarMundo(c);
      const a = await aFavor(m);
      const [anulacion, reintegro] = await enParalelo<{ ok: boolean }>([
        () => anular(m, a.ajusteId),
        () => reintegrar(m, a.origenId, "500.00"),
      ]);
      expect([anulacion?.ok, reintegro?.ok].filter(Boolean)).toHaveLength(1);
      const [vivos] = await c.filas<{ n: number }>(
        `select count(*)::int as n from imputacion_de_saldo i join asiento_de_saldo a on a.id = i.saldado_id
          where i.empresa_id = $1 and a.clase = 'REINTEGRO_DE_PROVEEDOR'`,
        [m.e.empresa],
      );
      expect(vivos?.n).toBe(reintegro?.ok === true ? 1 : 0);
      expect(await espejos(m)).toBe(anulacion?.ok === true ? 1 : 0);
    });
  });

  it("CONCURRENCIA: dos ajustes distintos a la vez sobre el mismo proveedor entran los dos y el saldo es la suma exacta", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const rs = await enParalelo([
        () => ajustar(m, { importe: "100.10" }),
        () => ajustar(m, { direccion: "DEBEMOS_MENOS", importe: "30.05" }),
        () => ajustar(m, { importe: "0.01" }),
      ]);
      for (const r of rs) expect(codigoDe(r)).not.toBe("ConcurrenciaAgotada");
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(await ajustes(m)).toBe(3);
      expect(await l.saldo(m)).toBe("70.06");
    }
  });

  it("CONCURRENCIA: un ajuste contra un pago a cuenta del mismo proveedor a la vez: los dos entran, sin abrazo mortal, y el saldo es la suma exacta", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armarMundo(c);
      const f = await gastoDe(c, m, "1000.00", "1210.00");
      const [a, p] = await enParalelo<{ ok: boolean }>([
        () => ajustar(m, { importe: "500.00" }),
        () =>
          c.casos.declararPagoACuenta(
            m.e.gerente,
            pagoACuenta(m, {
              medios: [{ medio: "TRANSFERENCIA", importe: "1210.00" }],
              imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
            }) as never,
          ),
      ]);
      expect(a?.ok).toBe(true);
      expect(p?.ok).toBe(true);
      expect(await l.saldo(m)).toBe("500.00");
      expect(await l.pendiente(f)).toBe("0.00");
    }
  });

  it("AUTORIZACIÓN: el operador y quien no tiene persona se rechazan antes de leer nada; el gerente de una sola sucursal también; el administrador, que alcanza todas, puede", async () => {
    const m = await armarMundo(c);
    const ajuste = valorDe(await ajustar(m));
    expect(codigoDe(await ajustar(m, {}, m.e.operador))).toBe("SIN_PERMISO");
    expect(codigoDe(await anular(m, ajuste.ajusteId, {}, m.e.operador))).toBe("SIN_PERMISO");
    expect(codigoDe(await ajustar(m, {}, { ...m.e.gerente, personaId: null }))).toBe("SIN_PERMISO");
    // Aun con un proveedor y un ajuste que no existen, el operador recibe lo mismo: no hay oráculo.
    expect(codigoDe(await ajustar(m, { proveedorId: nuevoId() }, m.e.operador))).toBe(
      "SIN_PERMISO",
    );
    expect(codigoDe(await anular(m, nuevoId(), {}, m.e.operador))).toBe("SIN_PERMISO");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigoDe(await ajustar(m, {}, m.e.administrador))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        codigoDe(
          await ajustar(
            m,
            { reparto: [{ sucursalId: m.e.sucursal, porcentaje: "100" }] },
            m.e.administrador,
          ),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(codigoDe(await anular(m, ajuste.ajusteId, {}, m.e.administrador))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(persona);
    }
    expect(await ajustes(m)).toBe(1);
    expect(await espejos(m)).toBe(0);
    expect(valorDe(await ajustar(m, {}, m.e.administrador)).yaExistia).toBe(false);
    expect(valorDe(await anular(m, ajuste.ajusteId, {}, m.e.administrador)).yaExistia).toBe(false);
  });

  it("AISLAMIENTO: un proveedor de otra empresa es «no encontrado» y no se escribe; el ajuste de una empresa no mueve el saldo de otra", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    expect(codigoDe(await ajustar(m, { proveedorId: otra.proveedor }))).toBe(
      "PROVEEDOR_NO_ENCONTRADO",
    );
    expect(codigoDe(await ajustar(m, { proveedorId: nuevoId() }))).toBe("PROVEEDOR_NO_ENCONTRADO");
    valorDe(await ajustar(m));
    expect(await l.saldo(otra)).toBe("0.00");
    expect(await ajustes(otra)).toBe(0);
    // La misma clave en dos empresas no se pisa: cada una guarda lo suyo.
    const clave = nuevoId();
    const propio = valorDe(await ajustar(m, { clave }));
    const ajeno = valorDe(await ajustar(otra, { clave }));
    expect([propio.yaExistia, ajeno.yaExistia]).toEqual([false, false]);
    expect(ajeno.ajusteId).not.toBe(propio.ajusteId);
    expect(await l.saldo(otra)).toBe("1000.00");
  });

  it("ATOMICIDAD: si el libro falla después de asentar el ajuste (o su espejo), no queda asiento ni auditoría a medias; el mismo pedido, ya sin la falla, anda", async () => {
    const m = await armarMundo(c);
    const real = c.dependencias.libroDeProveedores;
    const roto = crearCasosDeUsoDeCompras({
      ...c.dependencias,
      libroDeProveedores: {
        ...real,
        registrarAjusteDeSaldo: async (...p) => {
          const r = await real.registrarAjusteDeSaldo(...p);
          if (p[2].soloRepeticion !== true) throw new Error("falla inyectada en el libro");
          return r;
        },
        anularAjusteDeSaldo: async (...p) => {
          await real.anularAjusteDeSaldo(...p);
          throw new Error("falla inyectada en el libro");
        },
      },
    });
    const pedido = {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      direccion: "DEBEMOS_MAS",
      importe: "10.00",
      motivo: "Ajuste con falla",
    };
    await expect(roto.ajustarSaldoDeProveedor(m.e.gerente, pedido as never)).rejects.toThrow(
      "falla inyectada",
    );
    expect(await ajustes(m)).toBe(0);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(0);
    expect(await l.saldo(m)).toBe("0.00");
    const hecho = valorDe(await c.casos.ajustarSaldoDeProveedor(m.e.gerente, pedido as never));
    expect(hecho.yaExistia).toBe(false);
    await expect(
      roto.anularAjusteDeSaldo(m.e.gerente, {
        clave: nuevoId(),
        ajusteId: hecho.ajusteId,
        motivo: "Anulación con falla",
      }),
    ).rejects.toThrow("falla inyectada");
    expect(await espejos(m)).toBe(0);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_ANULADO")).toBe(0);
    expect(await l.saldo(m)).toBe("10.00");
  });
});
