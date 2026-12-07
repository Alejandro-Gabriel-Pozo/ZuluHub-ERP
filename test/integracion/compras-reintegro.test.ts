import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { crearCasosDeUsoDeCompras } from "../../src/modulos/compras/publico";
import { numeroUnico } from "./unicos";

/**
 * Compras CP-4a, «reintegro del proveedor» (registrarReintegroDeProveedor y anularReintegro): con la base real, los casos de uso reales y el libro real. Dinero (el saldo a favor baja y el del proveedor sube lo reintegrado, sin
 * pasar de lo abierto), qué crédito se reintegra (anticipo, excedente, nota de crédito) y cuál no (retención, lo ya aplicado, ajuste manual), idempotencia (I1, I2), dos actores a la vez (dos reintegros que juntos pasan el
 * crédito; reintegro contra aplicación; dos anulaciones), atomicidad, aislamiento entre empresas, autorización, alcance y quién/cuándo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: reintegro del proveedor", () => {
  let c: MontajeDeCompras;
  let l: ReturnType<typeof lecturas>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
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

  /** Un anticipo (transferido, sin factura); por defecto de 1.000 y «sin sucursal». */
  const anticipo = async (
    m: MundoDePagos,
    extra: Record<string, unknown> = {},
  ): Promise<string> => {
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, extra);
    void _i;
    return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never)).pagoId;
  };
  const delPago = (pagoId: string, importe: string, orden = 1) => ({
    tipo: "PAGO_A_CUENTA",
    id: pagoId,
    orden,
    importe,
  });
  /** Un reintegro por transferencia del total de los créditos; todo se puede cambiar con `extra`. */
  const reintegrar = (
    m: MundoDePagos,
    creditos: readonly Record<string, unknown>[],
    opciones: Readonly<{
      quien?: typeof m.e.gerente;
      extra?: Record<string, unknown>;
      casos?: typeof c.casos;
    }> = {},
  ) => {
    const total = creditos
      .reduce((suma, x) => suma + Math.round(Number(x["importe"]) * 100), 0)
      .toString()
      .padStart(3, "0");
    const importe = `${total.slice(0, -2)}.${total.slice(-2)}`;
    return (opciones.casos ?? c.casos).registrarReintegroDeProveedor(
      opciones.quien ?? m.e.gerente,
      {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fecha: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe }],
        creditos,
        motivo: "El proveedor devolvió el anticipo",
        ...opciones.extra,
      } as never,
    );
  };
  const anular = (
    m: MundoDePagos,
    reintegroId: string,
    opciones: Readonly<{
      clave?: string;
      motivo?: string;
      quien?: typeof m.e.gerente;
      casos?: typeof c.casos;
    }> = {},
  ) =>
    (opciones.casos ?? c.casos).anularReintegro(opciones.quien ?? m.e.gerente, {
      clave: opciones.clave ?? nuevoId(),
      reintegroId,
      motivo: opciones.motivo ?? "Se cargó mal",
    });
  /** Lo que le queda abierto a un crédito (tope menos imputado). */
  const abierto = async (pagoId: string, orden = 1): Promise<string> =>
    (
      await c.filas<{ p: string }>(
        `select (s.tope - s.importe_imputado)::text as p
           from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
          where a.origen_tipo = 'compras.pago_a_proveedor' and a.origen_id = $1 and a.origen_orden = $2 and a.naturaleza = 'ORIGINAL'`,
        [pagoId, orden],
      )
    )[0]?.p ?? "-";
  const cabeceras = (m: MundoDePagos) =>
    c.contar(
      "select count(*) as n from reintegro_de_proveedor where empresa_id = $1 and anula_a is null",
      [m.e.empresa],
    );
  const espejos = (m: MundoDePagos) =>
    c.contar(
      "select count(*) as n from reintegro_de_proveedor where empresa_id = $1 and anula_a is not null",
      [m.e.empresa],
    );
  const medios = (reintegroId: string) =>
    c.filas<{ medio: string; importe: string }>(
      "select medio, importe::text as importe from medio_de_reintegro where reintegro_id = $1 order by numero",
      [reintegroId],
    );
  /** Los asientos del reintegro: clase, naturaleza, importe e imputado. */
  const asientos = (reintegroId: string) =>
    c.filas<{ clase: string; naturaleza: string; importe: string; imputado: string }>(
      `select a.clase, a.naturaleza, a.importe::text as importe, coalesce(s.importe_imputado, 0)::text as imputado
         from asiento_de_saldo a left join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
        where a.origen_tipo = 'compras.reintegro' and a.origen_id = $1 order by a.naturaleza desc`,
      [reintegroId],
    );
  const imputaciones = (reintegroId: string) =>
    c.contar(
      `select count(*) as n from imputacion_de_saldo i join asiento_de_saldo a on a.id = i.saldado_id and a.empresa_id = i.empresa_id
        where a.origen_tipo = 'compras.reintegro' and a.origen_id = $1`,
      [reintegroId],
    );
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const enParalelo = async <T>(trabajos: readonly (() => Promise<T>)[]): Promise<T[]> => {
    c.armarBarrera(trabajos.length);
    try {
      return await Promise.all(trabajos.map((t) => t()));
    } finally {
      c.soltarBarrera();
    }
  };

  it("DINERO: reintegrar 300 de un anticipo de 1.000 deja 700 abiertos, sube el saldo del proveedor 300 y guarda quién, cuándo, el medio y el motivo", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    expect(await l.saldo(m)).toBe("-1000.00");
    const r = valorDe(await reintegrar(m, [delPago(a, "300.00")]));
    expect(r.yaExistia).toBe(false);
    expect(await abierto(a)).toBe("700.00");
    expect(await l.saldo(m)).toBe("-700.00");
    expect(await asientos(r.reintegroId)).toEqual([
      {
        clase: "REINTEGRO_DE_PROVEEDOR",
        naturaleza: "ORIGINAL",
        importe: "300.00",
        imputado: "300.00",
      },
    ]);
    expect(await medios(r.reintegroId)).toEqual([{ medio: "TRANSFERENCIA", importe: "300.00" }]);
    const [cabecera] = await c.filas<{
      importe: string;
      fecha: string;
      motivo: string;
      por: string;
      en: Date;
    }>(
      "select importe::text, fecha_de_cobro::text as fecha, motivo, registrado_por as por, registrado_en as en from reintegro_de_proveedor where id = $1",
      [r.reintegroId],
    );
    expect(cabecera).toMatchObject({
      importe: "300.00",
      fecha: "2026-10-11",
      motivo: "El proveedor devolvió el anticipo",
      por: m.e.personaDelGerente,
    });
    expect(cabecera?.en).toBeInstanceOf(Date);
    const auditoria = await c.auditoria(m.e.empresa, "REINTEGRO_DE_PROVEEDOR_REGISTRADO");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]?.actor_persona_id).toBe(m.e.personaDelGerente);
  });

  it("DINERO: con varios medios y dos créditos del mismo pago (lo pagado a favor y el excedente), todo suma y cada crédito baja lo suyo", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "100.00", "121.00");
    // Un pago de 500 contra una factura de 121: 121 paga la factura y 379 quedan como excedente a favor (orden 2).
    const p = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
          imputaciones: [{ comprobanteId: f, importe: "121.00" }],
        }) as never,
      ),
    );
    expect(p.excedente).toBe("379.00");
    const a = await anticipo(m, { medios: [{ medio: "QR", importe: "1000.00" }] });
    const r = valorDe(
      await reintegrar(m, [delPago(p.pagoId, "379.00", 2), delPago(a, "21.00")], {
        extra: {
          medios: [
            { medio: "TRANSFERENCIA", importe: "300.00" },
            { medio: "QR", importe: "100.00" },
          ],
        },
      }),
    );
    expect(await abierto(p.pagoId, 2)).toBe("0.00");
    expect(await abierto(a)).toBe("979.00");
    expect(await medios(r.reintegroId)).toEqual([
      { medio: "TRANSFERENCIA", importe: "300.00" },
      { medio: "QR", importe: "100.00" },
    ]);
    expect(await imputaciones(r.reintegroId)).toBe(2);
    expect((await asientos(r.reintegroId))[0]?.importe).toBe("400.00");
  });

  it("DINERO: no se reintegra más que lo abierto del crédito (ni un centavo más), y con el crédito agotado no queda nada", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    expect(codigo(await reintegrar(m, [delPago(a, "1000.01")]))).toBe(
      "APLICACION_EXCEDE_LO_DISPONIBLE",
    );
    expect(await cabeceras(m)).toBe(0);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(0);
    valorDe(await reintegrar(m, [delPago(a, "1000.00")]));
    expect(await abierto(a)).toBe("0.00");
    expect(await l.saldo(m)).toBe("0.00");
    expect(codigo(await reintegrar(m, [delPago(a, "0.01")]))).toBe(
      "APLICACION_EXCEDE_LO_DISPONIBLE",
    );
    expect(await cabeceras(m)).toBe(1);
  });

  it("DINERO: lo ya aplicado a una factura no se reintegra, y el saldo del proveedor es siempre el del libro", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    valorDe(
      await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a,
        comprobanteId: f,
        importe: "900.00",
      }),
    );
    expect(await abierto(a)).toBe("100.00");
    expect(codigo(await reintegrar(m, [delPago(a, "100.01")]))).toBe(
      "APLICACION_EXCEDE_LO_DISPONIBLE",
    );
    const antes = await l.saldo(m);
    valorDe(await reintegrar(m, [delPago(a, "100.00")]));
    // Lo reintegrado SUMA a lo que se le debe al proveedor: «debemos» sube lo mismo que bajó el saldo a favor.
    expect(Number(await l.saldo(m))).toBeCloseTo(Number(antes) + 100, 2);
  });

  it("QUÉ SE REINTEGRA: una retención, lo que pagó facturas y lo que no existe o es de otro origen se rechazan, sin escribir nada", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "100.00", "121.00");
    const a = await anticipo(m, { retenciones: [retencion({ importe: "100.00" })] });
    // La retención (orden 11) no es plata que devuelva el proveedor.
    expect(codigo(await reintegrar(m, [delPago(a, "100.00", 11)]))).toBe("CREDITO_NO_REINTEGRABLE");
    // Un pago a cuenta que pagó una factura: su asiento 1 es lo PAGADO, no un saldo a favor.
    const p = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "121.00" }],
          imputaciones: [{ comprobanteId: f, importe: "121.00" }],
        }) as never,
      ),
    );
    expect(codigo(await reintegrar(m, [delPago(p.pagoId, "121.00", 1)]))).toBe(
      "CREDITO_NO_REINTEGRABLE",
    );
    // Un crédito que no existe (orden sin asiento, id desconocido).
    expect(codigo(await reintegrar(m, [delPago(a, "10.00", 2)]))).toBe("CREDITO_NO_ENCONTRADO");
    expect(codigo(await reintegrar(m, [delPago(nuevoId(), "10.00")]))).toBe(
      "CREDITO_NO_ENCONTRADO",
    );
    expect(await cabeceras(m)).toBe(0);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(0);
    expect(await abierto(a, 11)).toBe("100.00");
  });

  it("QUÉ SE REINTEGRA: un ajuste manual a favor no se reintegra (no es plata puesta por la empresa), se pida como se pida", async () => {
    const m = await armarMundo(c);
    const ajuste = valorDe(
      await c.casos.ajustarSaldoDeProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        direccion: "DEBEMOS_MENOS",
        importe: "500.00",
        motivo: "Bonificación acordada",
      }),
    ).ajusteId;
    expect(await l.saldo(m)).toBe("-500.00");
    for (const tipo of ["PAGO_A_CUENTA", "NOTA_DE_CREDITO"]) {
      expect(
        codigo(
          await reintegrar(m, [{ tipo, id: ajuste, orden: 1, importe: "100.00" }], {
            extra: { medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }] },
          }),
        ),
      ).toBe("CREDITO_NO_ENCONTRADO");
    }
    expect(await cabeceras(m)).toBe(0);
    expect(await l.saldo(m)).toBe("-500.00");
  });

  it("QUÉ SE REINTEGRA: una nota de crédito sin aplicar (cargada después del pago) se reintegra, y anular el reintegro la devuelve", async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
    const harina = (await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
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
            { productoId: harina, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" },
          ],
          totalSegunFactura: "1210.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    ).comprobanteId;
    valorDe(
      await c.casos.declararPago(e.gerente, {
        clave: nuevoId(),
        comprobanteId: factura,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    const nota = valorDe(
      await c.casos.registrarNotaDeCredito(e.gerente, {
        clave: nuevoId(),
        proveedorId: proveedor,
        facturaId: factura,
        nota: {
          tipo: "NOTA_CREDITO_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-11-10",
          importes: [{ alicuota: "0", neto: "605.00" }],
          totalSegunNota: "605.00",
        },
      }),
    ).comprobanteId;
    const m: MundoDePagos = { e, proveedor, rubro: "", cuit: "" };
    expect(await l.saldo(m)).toBe("-605.00");
    const credito = { tipo: "NOTA_DE_CREDITO", id: nota, orden: 1, importe: "605.00" };
    const r = valorDe(await reintegrar(m, [credito]));
    expect(await l.saldo(m)).toBe("0.00");
    expect(codigo(await reintegrar(m, [{ ...credito, importe: "0.01" }]))).toBe(
      "APLICACION_EXCEDE_LO_DISPONIBLE",
    );
    valorDe(await anular(m, r.reintegroId));
    expect(await l.saldo(m)).toBe("-605.00");
    // Y el crédito vuelve a estar disponible para reintegrar.
    valorDe(await reintegrar(m, [credito]));
    expect(await l.saldo(m)).toBe("0.00");
  });

  it("LA ENTRADA SE VALIDA: moneda, efectivo, fecha futura, motivo, sumas y créditos mal formados se rechazan antes de escribir", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const uno = [delPago(a, "100.00")];
    expect(codigo(await reintegrar(m, uno, { extra: { moneda: "USD" } }))).toBe(
      "MONEDA_NO_SOPORTADA",
    );
    // El efectivo entra a una caja (CP-4b): sin caja en el pedido no se registra, ni solo ni mezclado.
    for (const medios of [
      [{ medio: "EFECTIVO", importe: "100.00" }],
      [
        { medio: "EFECTIVO", importe: "40.00" },
        { medio: "TRANSFERENCIA", importe: "60.00" },
      ],
    ]) {
      expect(codigo(await reintegrar(m, uno, { extra: { medios } }))).toBe(
        "SALIDA_DE_CAJA_INVALIDA",
      );
    }
    expect(codigo(await reintegrar(m, uno, { extra: { fecha: "2099-01-01" } }))).toBe(
      "FECHA_INVALIDA",
    );
    for (const motivo of ["", "   ", undefined]) {
      expect(codigo(await reintegrar(m, uno, { extra: { motivo } }))).toBe("MOTIVO_REQUERIDO");
    }
    // Los medios suman otra cosa que los créditos.
    expect(
      codigo(
        await reintegrar(m, uno, {
          extra: { medios: [{ medio: "TRANSFERENCIA", importe: "99.99" }] },
        }),
      ),
    ).toBe("REINTEGRO_INVALIDO");
    expect(
      codigo(
        await reintegrar(m, [], {
          extra: { creditos: [], medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }] },
        }),
      ),
    ).toBe("REINTEGRO_INVALIDO");
    expect(
      codigo(await reintegrar(m, uno, { extra: { creditos: [{ ...uno[0], orden: 0 }] } })),
    ).toBe("REINTEGRO_INVALIDO");
    expect(codigo(await reintegrar(m, uno, { extra: { clave: "no-es-un-uuid" } }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(codigo(await reintegrar(m, uno, { extra: { proveedorId: "no-es-un-uuid" } }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(await cabeceras(m)).toBe(0);
    expect(await abierto(a)).toBe("1000.00");
  });

  it("I1: el mismo reintegro dos veces (misma clave) deja un reintegro, un asiento, sus imputaciones y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const clave = nuevoId();
    const pedido = { extra: { clave } };
    const primero = valorDe(await reintegrar(m, [delPago(a, "300.00")], pedido));
    const segundo = valorDe(await reintegrar(m, [delPago(a, "300.00")], pedido));
    expect(primero.yaExistia).toBe(false);
    expect(segundo).toEqual({ reintegroId: primero.reintegroId, yaExistia: true });
    expect(await cabeceras(m)).toBe(1);
    expect(await asientos(primero.reintegroId)).toHaveLength(1);
    expect(await imputaciones(primero.reintegroId)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
    expect(await abierto(a)).toBe("700.00");
    // Con otro contenido (otro importe, otro motivo, otro medio, otro crédito) la clave no vale.
    expect(codigo(await reintegrar(m, [delPago(a, "301.00")], pedido))).toBe("CLAVE_REUTILIZADA");
    expect(
      codigo(await reintegrar(m, [delPago(a, "300.00")], { extra: { clave, motivo: "Otro" } })),
    ).toBe("CLAVE_REUTILIZADA");
    expect(
      codigo(
        await reintegrar(m, [delPago(a, "300.00")], {
          extra: { clave, medios: [{ medio: "QR", importe: "300.00" }] },
        }),
      ),
    ).toBe("CLAVE_REUTILIZADA");
    // Repetir devuelve lo hecho aunque el estado de hoy ya no deje hacerlo (el crédito se agotó).
    valorDe(await reintegrar(m, [delPago(a, "700.00")]));
    expect(await abierto(a)).toBe("0.00");
    expect(valorDe(await reintegrar(m, [delPago(a, "300.00")], pedido)).yaExistia).toBe(true);
    expect(await cabeceras(m)).toBe(2);
  });

  it("I1 (reintento a la vez): el mismo pedido enviado dos veces al mismo tiempo se registra una sola vez", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const pedido = { extra: { clave: nuevoId() } };
    const rs = await enParalelo([
      () => reintegrar(m, [delPago(a, "400.00")], pedido),
      () => reintegrar(m, [delPago(a, "400.00")], pedido),
    ]);
    const hechos = rs.map((r) => valorDe(r));
    expect(new Set(hechos.map((h) => h.reintegroId)).size).toBe(1);
    expect(hechos.filter((h) => !h.yaExistia)).toHaveLength(1);
    expect(await cabeceras(m)).toBe(1);
    expect(await abierto(a)).toBe("600.00");
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
  });

  it("I2: anular dos veces el mismo reintegro (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, REINTEGRO_YA_ANULADO; con la misma clave y otro motivo, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const r = valorDe(await reintegrar(m, [delPago(a, "300.00")]));
    expect(await abierto(a)).toBe("700.00");
    const clave = nuevoId();
    expect(valorDe(await anular(m, r.reintegroId, { clave }))).toEqual({
      anulado: true,
      yaExistia: false,
    });
    // El crédito vuelve a estar disponible, el saldo del proveedor vuelve y nada se borró.
    expect(await abierto(a)).toBe("1000.00");
    expect(await l.saldo(m)).toBe("-1000.00");
    expect(await espejos(m)).toBe(1);
    expect(await cabeceras(m)).toBe(1);
    expect((await asientos(r.reintegroId)).map((x) => [x.naturaleza, x.importe])).toEqual([
      ["ORIGINAL", "300.00"],
      ["ANULACION", "-300.00"],
    ]);
    const [espejo] = await c.filas<{ motivo: string; por: string }>(
      "select motivo_de_anulacion as motivo, registrado_por as por from reintegro_de_proveedor where anula_a = $1",
      [r.reintegroId],
    );
    expect(espejo).toEqual({ motivo: "Se cargó mal", por: m.e.personaDelGerente });
    expect(valorDe(await anular(m, r.reintegroId, { clave }))).toEqual({
      anulado: true,
      yaExistia: true,
    });
    expect(await espejos(m)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_ANULADO")).toBe(1);
    expect(codigo(await anular(m, r.reintegroId))).toBe("REINTEGRO_YA_ANULADO");
    expect(codigo(await anular(m, r.reintegroId, { clave, motivo: "Otro motivo" }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(await espejos(m)).toBe(1);
    // Anular no es reintegrar de nuevo: el mismo pedido de registrar, repetido, devuelve lo hecho.
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
  });

  it("anular: motivo obligatorio, un reintegro que no existe o que es una fila espejo no se anula, y se puede reintegrar de nuevo lo anulado", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const r = valorDe(await reintegrar(m, [delPago(a, "1000.00")]));
    for (const motivo of ["", "   "]) {
      expect(codigo(await anular(m, r.reintegroId, { motivo }))).toBe("MOTIVO_REQUERIDO");
    }
    expect(codigo(await anular(m, nuevoId()))).toBe("REINTEGRO_NO_ENCONTRADO");
    expect(codigo(await anular(m, "no-es-un-uuid"))).toBe("REINTEGRO_NO_ENCONTRADO");
    expect(codigo(await anular(m, r.reintegroId, { clave: "no-es-un-uuid" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
    expect(await espejos(m)).toBe(0);
    valorDe(await anular(m, r.reintegroId));
    const [{ id: espejo }] = (await c.filas<{ id: string }>(
      "select id from reintegro_de_proveedor where anula_a = $1",
      [r.reintegroId],
    )) as [{ id: string }];
    expect(codigo(await anular(m, espejo))).toBe("REINTEGRO_NO_ENCONTRADO");
    valorDe(await reintegrar(m, [delPago(a, "1000.00")]));
    expect(await abierto(a)).toBe("0.00");
  });

  it("CONCURRENCIA: dos reintegros de 600 de un anticipo de 1.000 a la vez: gana uno, el otro no deja nada y el crédito nunca baja de cero", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const rs = await enParalelo([
      () => reintegrar(m, [delPago(a, "600.00")]),
      () => reintegrar(m, [delPago(a, "600.00")]),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok).map(codigo)).toEqual(["APLICACION_EXCEDE_LO_DISPONIBLE"]);
    expect(await abierto(a)).toBe("400.00");
    expect(await cabeceras(m)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
    expect(await l.saldo(m)).toBe("-400.00");
  });

  it("CONCURRENCIA: reintegrar 800 contra aplicar 800 del mismo anticipo de 1.000 a la vez se serializan: nunca se usa más de una vez", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    const rs = await enParalelo<Parameters<typeof codigo>[0]>([
      () => reintegrar(m, [delPago(a, "800.00")]),
      () =>
        c.casos.aplicarAnticipoAFactura(m.e.gerente, {
          clave: nuevoId(),
          pagoId: a,
          comprobanteId: f,
          importe: "800.00",
        }),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await abierto(a)).toBe("200.00");
  });

  it("CONCURRENCIA: dos reintegros que cruzan los mismos dos créditos en el mismo orden no se traban y juntos no pasan lo abierto", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const b = await anticipo(m);
    const rs = await enParalelo([
      () => reintegrar(m, [delPago(a, "600.00"), delPago(b, "600.00")]),
      () => reintegrar(m, [delPago(b, "600.00"), delPago(a, "600.00")]),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await abierto(a)).toBe("400.00");
    expect(await abierto(b)).toBe("400.00");
    expect(await cabeceras(m)).toBe(1);
  });

  it("CONCURRENCIA: anular el mismo reintegro dos veces a la vez (con claves distintas) deja un solo espejo", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const r = valorDe(await reintegrar(m, [delPago(a, "300.00")]));
    const rs = await enParalelo([() => anular(m, r.reintegroId), () => anular(m, r.reintegroId)]);
    expect(rs.filter((x) => x.ok)).toHaveLength(1);
    expect(rs.filter((x) => !x.ok).map(codigo)).toEqual(["REINTEGRO_YA_ANULADO"]);
    expect(await espejos(m)).toBe(1);
    expect(await abierto(a)).toBe("1000.00");
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_ANULADO")).toBe(1);
  });

  it("ATOMICIDAD: si el libro falla después de asentar el reintegro (o su espejo), no queda cabecera, asiento, imputación ni auditoría; el mismo pedido, ya sin la falla, anda", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const real = c.dependencias.libroDeReintegros;
    const roto = crearCasosDeUsoDeCompras({
      ...c.dependencias,
      libroDeReintegros: {
        ...real,
        registrarReintegro: async (...p) => {
          await real.registrarReintegro(...p);
          throw new Error("falla inyectada en el libro");
        },
        anularReintegro: async (...p) => {
          await real.anularReintegro(...p);
          throw new Error("falla inyectada en el libro");
        },
      },
    });
    const extra = { clave: nuevoId() };
    await expect(reintegrar(m, [delPago(a, "300.00")], { casos: roto, extra })).rejects.toThrow(
      "falla inyectada",
    );
    expect(await cabeceras(m)).toBe(0);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(0);
    expect(await abierto(a)).toBe("1000.00");
    expect(await l.saldo(m)).toBe("-1000.00");
    const r = valorDe(await reintegrar(m, [delPago(a, "300.00")], { extra }));
    expect(r.yaExistia).toBe(false);
    await expect(anular(m, r.reintegroId, { casos: roto })).rejects.toThrow("falla inyectada");
    expect(await espejos(m)).toBe(0);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_ANULADO")).toBe(0);
    expect(await abierto(a)).toBe("700.00");
    expect((await asientos(r.reintegroId)).map((x) => x.naturaleza)).toEqual(["ORIGINAL"]);
  });

  it("ATOMICIDAD: si falla el segundo crédito de un reintegro, el primero tampoco queda imputado", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const b = await anticipo(m);
    // El segundo crédito no alcanza: el primero ya se había imputado dentro de la misma transacción.
    expect(
      codigo(
        await reintegrar(
          m,
          [delPago(a, "500.00"), delPago(b, "1000.01")].sort(() => 0),
        ),
      ),
    ).toBe("APLICACION_EXCEDE_LO_DISPONIBLE");
    expect(await abierto(a)).toBe("1000.00");
    expect(await abierto(b)).toBe("1000.00");
    expect(await cabeceras(m)).toBe(0);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(0);
  });

  it("AUTORIZACIÓN: el operador no reintegra ni anula (se rechaza antes de leer nada) y un proveedor que no existe no se reintegra", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    expect(codigo(await reintegrar(m, [delPago(a, "100.00")], { quien: m.e.operador }))).toBe(
      "SIN_PERMISO",
    );
    const r = valorDe(await reintegrar(m, [delPago(a, "100.00")]));
    expect(codigo(await anular(m, r.reintegroId, { quien: m.e.operador }))).toBe("SIN_PERMISO");
    // El administrador sí.
    valorDe(await reintegrar(m, [delPago(a, "50.00")], { quien: m.e.administrador }));
    valorDe(await anular(m, r.reintegroId, { quien: m.e.administrador }));
    expect(
      codigo(await reintegrar(m, [delPago(a, "10.00")], { extra: { proveedorId: nuevoId() } })),
    ).toBe("PROVEEDOR_NO_ENCONTRADO");
    expect(await abierto(a)).toBe("950.00");
  });

  it("AISLAMIENTO: el anticipo y el reintegro de una empresa no se tocan desde otra", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const a = await anticipo(m);
    const mio = valorDe(await reintegrar(m, [delPago(a, "100.00")]));
    // La otra empresa pide reintegrar el anticipo ajeno (con su propio proveedor y con el de la primera).
    expect(codigo(await reintegrar(otra, [delPago(a, "100.00")]))).toBe("CREDITO_NO_ENCONTRADO");
    expect(
      codigo(
        await reintegrar(otra, [delPago(a, "100.00")], { extra: { proveedorId: m.proveedor } }),
      ),
    ).toBe("PROVEEDOR_NO_ENCONTRADO");
    expect(codigo(await anular(otra, mio.reintegroId))).toBe("REINTEGRO_NO_ENCONTRADO");
    // Y la misma clave en otra empresa es otro reintegro.
    const b = await anticipo(otra);
    const clave = nuevoId();
    const propio = valorDe(await reintegrar(m, [delPago(a, "10.00")], { extra: { clave } }));
    const ajeno = valorDe(await reintegrar(otra, [delPago(b, "10.00")], { extra: { clave } }));
    expect([propio.yaExistia, ajeno.yaExistia]).toEqual([false, false]);
    expect(ajeno.reintegroId).not.toBe(propio.reintegroId);
    expect(await abierto(a)).toBe("890.00");
    expect(await abierto(b)).toBe("990.00");
    expect(await cabeceras(otra)).toBe(1);
  });

  it("ALCANCE: un crédito «sin sucursal» solo lo reintegra (y lo anula) quien alcanza TODAS; uno de una sucursal, quien la alcanza", async () => {
    const m = await armarMundo(c);
    const sinSucursal = await anticipo(m);
    const deCasaCentral = await anticipo(m, { sucursalIds: [m.e.sucursal] });
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      const quien = m.e.administrador;
      expect(codigo(await reintegrar(m, [delPago(sinSucursal, "50.00")], { quien }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      const propio = valorDe(await reintegrar(m, [delPago(deCasaCentral, "50.00")], { quien }));
      valorDe(await anular(m, propio.reintegroId, { quien }));
    } finally {
      c.alcances.delete(persona);
    }
    // Quien alcanza solo OTRA sucursal tampoco toca el de casa central.
    c.alcances.set(persona, [m.e.otraSucursal]);
    try {
      expect(
        codigo(
          await reintegrar(m, [delPago(deCasaCentral, "50.00")], { quien: m.e.administrador }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    } finally {
      c.alcances.delete(persona);
    }
    // Lo que se rechazó por alcance no dejó nada: se deshizo entero.
    expect(await abierto(sinSucursal)).toBe("1000.00");
    expect(await abierto(deCasaCentral)).toBe("1000.00");
    expect(await cabeceras(m)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
    // Repetir un reintegro sin alcance sobre lo que tocó no devuelve nada de lo hecho.
    const clave = nuevoId();
    const hecho = valorDe(
      await reintegrar(m, [delPago(sinSucursal, "20.00")], { extra: { clave } }),
    );
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(
        codigo(
          await reintegrar(m, [delPago(sinSucursal, "20.00")], {
            quien: m.e.administrador,
            extra: { clave },
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(codigo(await anular(m, hecho.reintegroId, { quien: m.e.administrador }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(persona);
    }
  });

  it("EL REPARTO POR SUCURSAL: el reintegro hereda el de su crédito y el saldo por sucursal sube lo mismo que bajó el saldo a favor", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m, { sucursalIds: [m.e.sucursal, m.e.otraSucursal] });
    const porSucursal = () =>
      c.filas<{ sucursal: string | null; saldo: string }>(
        `select d.sucursal_id as sucursal, sum(d.importe)::text as saldo
           from distribucion_de_asiento d join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id
          where a.parte_id = $1 and a.sentido = 'A_PAGAR' group by d.sucursal_id order by 1`,
        [m.proveedor],
      );
    const antes = await porSucursal();
    expect(antes.map((x) => x.saldo).sort()).toEqual(["-500.00", "-500.00"]);
    const r = valorDe(await reintegrar(m, [delPago(a, "400.00")]));
    const despues = await porSucursal();
    expect(despues.map((x) => x.saldo).sort()).toEqual(["-300.00", "-300.00"]);
    expect(await l.saldo(m)).toBe("-600.00");
    valorDe(await anular(m, r.reintegroId));
    expect((await porSucursal()).map((x) => x.saldo).sort()).toEqual(["-500.00", "-500.00"]);
    expect(await l.saldo(m)).toBe("-1000.00");
  });

  it("anular el pago a cuenta de un anticipo ya reintegrado se frena (hay una aplicación posterior) hasta anular el reintegro", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const r = valorDe(await reintegrar(m, [delPago(a, "300.00")]));
    expect(
      codigo(
        await c.casos.anularPagoACuenta(m.e.gerente, {
          clave: nuevoId(),
          pagoId: a,
          motivo: "Error",
        }),
      ),
    ).toBe("ANTICIPO_APLICADO");
    valorDe(await anular(m, r.reintegroId));
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a,
        motivo: "Error",
      }),
    );
    expect(await l.saldo(m)).toBe("0.00");
  });
});
