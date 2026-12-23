import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { libroIvaComprasDentro } from "../../src/modulos/compras/casos-de-uso/lectura-del-libro-iva";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { claveDeCompra, huellaAlAzar } from "./compras-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * El Libro IVA Compras (PR-LIVA-1) contra la base real: qué comprobantes entran y en qué mes, la regla de que un mes ya presentado no cambia cuando algo se anula después (la anulación es una fila nueva en el mes
 * en que se anula), los bordes de mes en hora de Argentina, la paridad con los comprobantes leídos aparte, el aislamiento por empresa, los permisos y el alcance (se rechaza antes de leer), los límites y que leer es
 * repetible y no escribe nada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

type Cargado = Readonly<{
  clase?: "FACTURA" | "NOTA_DE_DEBITO" | "NOTA_DE_CREDITO" | "SIN_COMPROBANTE";
  tipo?: string | null;
  fecha?: string | null;
  periodo?: string | null;
  /** Pesos enteros: el IVA sale de la alícuota 21 (0 si no hay alícuota). */
  neto?: number;
  alicuota?: "21" | null;
  creditoFiscal?: "iva" | "cero";
  percepcion?: number;
}>;

describe.skipIf(base === null)("compras: Libro IVA Compras", () => {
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

  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 4 }));
    const producto = (await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    return { e, proveedor, producto, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** Un comprobante con sus importes por alícuota y su percepción, por SQL del dueño (lo que se prueba es la lectura). La nota de crédito NO: se carga por el caso de uso real, con el crédito que guarda de verdad (COM-03). */
  const cargar = async (m: M, o: Cargado = {}): Promise<string> => {
    const id = randomUUID();
    const clase = o.clase ?? "FACTURA";
    const sin = clase === "SIN_COMPROBANTE";
    const tipo = sin ? null : (o.tipo ?? "FACTURA_A");
    const neto = o.neto ?? 1000;
    const alicuota = o.alicuota === undefined ? "21" : o.alicuota;
    const iva = alicuota === null ? 0 : (neto * 21) / 100;
    const percepcion = o.percepcion ?? 0;
    const total = neto + iva + percepcion;
    const credito = o.creditoFiscal === "cero" ? 0 : iva;
    if (clase === "NOTA_DE_CREDITO") {
      // La factura que corrige también entra por el caso de uso real (con su asiento en el libro de saldos): de septiembre, fuera del libro de octubre y noviembre.
      const factura = valorDe(
        await c.casos.registrarFactura(m.e.operador, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          factura: {
            tipo: "FACTURA_A",
            puntoDeVenta: 4,
            numero: numeroUnico(),
            fecha: "2026-09-01",
            lineas: [
              {
                productoId: m.producto,
                cantidadFacturada: "10000",
                precioNeto: "1",
                alicuota: "21",
              },
            ],
            totalSegunFactura: "12100.00",
            cuitDelProveedor: m.cuit,
          },
        }),
      ).comprobanteId;
      return valorDe(
        await c.casos.registrarNotaDeCredito(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          facturaId: factura,
          nota: {
            tipo: o.tipo ?? "NOTA_CREDITO_A",
            puntoDeVenta: 4,
            numero: numeroUnico(),
            fecha: o.fecha === undefined || o.fecha === null ? "2026-10-10" : o.fecha,
            ...(o.periodo === undefined || o.periodo === null ? {} : { periodo: o.periodo }),
            importes: [{ alicuota: "21", neto: `${neto}.00` }],
            totalSegunNota: `${neto + iva}.00`,
          },
        }),
      ).comprobanteId;
    }
    await c.dueno.query("begin");
    try {
      await c.dueno.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, comprobante_asociado_id, tipo, punto_de_venta, numero, fecha_del_comprobante, periodo, neto_gravado, no_gravado, exento,
           iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, 0, $12, $13, $14, $15, $15, $16, 'Proveedor Sur', 'CON_COMPROBANTE', $17, $18, $19)`,
        [
          id,
          m.e.empresa,
          m.proveedor,
          clase,
          null,
          tipo,
          sin ? null : 4,
          sin ? null : numeroUnico(),
          sin ? null : o.fecha === undefined ? "2026-10-10" : o.fecha,
          o.periodo ?? null,
          neto,
          iva,
          percepcion,
          credito,
          total,
          sin ? null : cuitUnico(),
          claveDeCompra(),
          huellaAlAzar(),
          m.e.personaDelGerente,
        ],
      );
      if (alicuota !== null) {
        await c.dueno.query(
          "insert into importe_por_alicuota (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, $2, $3, $4, $5)",
          [m.e.empresa, id, alicuota, neto, iva],
        );
      }
      if (percepcion > 0) {
        await c.dueno.query(
          "insert into tributo_de_comprobante (empresa_id, comprobante_id, numero, tipo, importe) values ($1, $2, 1, 'PERCEPCION_SIN_CLASIFICAR', $3)",
          [m.e.empresa, id, percepcion],
        );
      }
      await c.dueno.query("commit");
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
    return id;
  };

  /** Anula por SQL del dueño en el instante que se le pase (la prueba fija el mes de la anulación). */
  const anular = (m: M, id: string, en: string) =>
    c.dueno.query(
      `update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $1, anulado_en = $2::timestamptz, motivo_de_anulacion = 'Error de carga' where id = $3 and empresa_id = $4`,
      [m.e.personaDelGerente, en, id, m.e.empresa],
    );

  const libro = (
    m: M,
    desde = "2026-10-01",
    hasta = "2026-10-31",
    quien: ContextoOperativo = m.e.gerente,
  ) => c.consultas.libroIvaCompras(quien, { desde, hasta });

  const filasDelLibro = (l: Awaited<ReturnType<typeof libro>>) =>
    valorDe(l).filas.map((f) => `${f.comprobanteId}:${f.tipoDeFila}`);

  it("base real: factura A y C, nota de débito, nota de crédito, gasto, anulado el mismo mes y SIN_COMPROBANTE ⇒ solo lo que corresponde, con sus importes y sus totales", async () => {
    const m = await armar();
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(m.e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    valorDe(await c.casos.agregarPuntoDeVenta(m.e.gerente, { parteId: m.proveedor, numero: 5 }));
    const a1 = await cargar(m, { fecha: "2026-10-10" });
    const a2 = await cargar(m, {
      tipo: "FACTURA_C",
      fecha: "2026-10-12",
      neto: 500,
      alicuota: null,
      creditoFiscal: "cero",
    });
    const a3 = await cargar(m, {
      clase: "NOTA_DE_DEBITO",
      tipo: "NOTA_DEBITO_A",
      fecha: "2026-10-14",
      neto: 100,
      percepcion: 10,
    });
    const a4 = await cargar(m, {
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_A",
      fecha: "2026-10-20",
      neto: 100,
    });
    const gasto = valorDe(
      await c.casos.registrarGasto(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-08-20",
          periodo: "2026-10",
          renglones: [{ rubroId: rubro, neto: "10000", alicuota: "21" }],
          totalSegunFactura: "12100.00",
          cuitDelProveedor: m.cuit,
          imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
        },
      }),
    ).comprobanteId;
    const a7 = await cargar(m, { fecha: "2026-10-18" });
    await anular(m, a7, "2026-10-19T15:00:00Z");
    const sinComprobante = await cargar(m, { clase: "SIN_COMPROBANTE", fecha: null });
    const deNoviembre = await cargar(m, { fecha: "2026-11-02" });
    // Otra empresa con una factura de octubre: no aparece.
    const otra = await armar();
    const deOtra = await cargar(otra, { fecha: "2026-10-10" });

    const l = valorDe(await libro(m));
    const claves = l.filas.map((f) => `${f.comprobanteId}:${f.tipoDeFila}`);
    expect(new Set(claves)).toEqual(
      new Set([
        `${a1}:COMPROBANTE`,
        `${a2}:COMPROBANTE`,
        `${a3}:COMPROBANTE`,
        `${a4}:COMPROBANTE`,
        `${gasto}:COMPROBANTE`,
        `${a7}:COMPROBANTE`,
        `${a7}:ANULACION`,
      ]),
    );
    expect(claves).toHaveLength(7);
    expect(claves).not.toContain(`${sinComprobante}:COMPROBANTE`);
    expect(claves).not.toContain(`${deNoviembre}:COMPROBANTE`);
    expect(claves).not.toContain(`${deOtra}:COMPROBANTE`);
    const porId = (id: string, tipo = "COMPROBANTE") =>
      l.filas.find((f) => f.comprobanteId === id && f.tipoDeFila === tipo);
    // La nota de crédito en negativo; la anulación con el signo contrario; el gasto con su naturaleza y su período (la fecha es de agosto).
    expect(porId(a4)).toMatchObject({
      total: "-121.00",
      iva: "-21.00",
      creditoFiscalComputable: "-21.00",
    });
    expect(porId(a7, "ANULACION")).toMatchObject({
      total: "-1210.00",
      anuladoEl: "2026-10-19",
      motivoDeAnulacion: "Error de carga",
    });
    expect(porId(gasto)).toMatchObject({ naturaleza: "GASTO", mes: "2026-10", iva: "2100.00" });
    // Factura C: crédito fiscal computable cero, sin alícuotas; factura A: igual a su IVA. Todas con punto de venta y número.
    expect(porId(a2)).toMatchObject({
      creditoFiscalComputable: "0.00",
      porAlicuota: [],
      codigoDeArca: 11,
    });
    expect(porId(a1)).toMatchObject({
      creditoFiscalComputable: "210.00",
      iva: "210.00",
      codigoDeArca: 1,
    });
    expect(l.filas.every((f) => f.puntoDeVenta !== null && f.numero !== null)).toBe(true);
    // Percepción: la cargada sin clasificar va en la columna «Otro tributo» (DEC-COM-221) y las columnas cierran con el total del comprobante.
    expect(porId(a3)?.tributos).toEqual([{ tipo: "OTRO_TRIBUTO", importe: "10.00" }]);
    for (const f of l.filas) {
      const suma = [f.netoGravado, f.noGravado, f.exento, f.iva, f.tributosTotal]
        .map((t) => BigInt(t.replace(".", "")))
        .reduce((a, b) => a + b, 0n);
      expect(suma).toBe(BigInt(f.total.replace(".", "")));
    }
    expect(l.alicuotas).toEqual(["21"]);
    expect(l.totales).toMatchObject({
      iva: "2310.00",
      creditoFiscalComputable: "2310.00",
      total: "13820.00",
    });
  });

  it("el período manda sobre la fecha: un comprobante de septiembre con período octubre figura en octubre y no en septiembre", async () => {
    const m = await armar();
    const id = await cargar(m, { fecha: "2026-09-20", periodo: "2026-10-01" });
    expect(filasDelLibro(await libro(m))).toEqual([`${id}:COMPROBANTE`]);
    expect(filasDelLibro(await libro(m, "2026-09-01", "2026-09-30"))).toEqual([]);
  });

  it("mes presentado intacto: un comprobante de octubre anulado en noviembre deja octubre igual y suma una fila de anulación en noviembre", async () => {
    const m = await armar();
    const id = await cargar(m, { fecha: "2026-10-10" });
    const antes = valorDe(await libro(m));
    await anular(m, id, "2026-11-10T15:00:00Z");
    const despues = valorDe(await libro(m));
    expect(despues).toEqual(antes);
    expect(despues.filas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE"]);
    const noviembre = valorDe(await libro(m, "2026-11-01", "2026-11-30"));
    expect(noviembre.filas).toHaveLength(1);
    expect(noviembre.filas[0]).toMatchObject({
      comprobanteId: id,
      tipoDeFila: "ANULACION",
      mes: "2026-11",
      total: "-1210.00",
      iva: "-210.00",
      motivoDeAnulacion: "Error de carga",
    });
    // Los dos meses juntos: la fila original y su anulación; el total del rango da cero.
    const juntos = valorDe(await libro(m, "2026-10-01", "2026-11-30"));
    expect(juntos.filas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE", "ANULACION"]);
    expect(juntos.totales).toMatchObject({ total: "0.00", iva: "0.00" });
  });

  it("anulado el mismo mes: las dos filas y el neto del mes da cero; un reemplazo deja la anulación del viejo en su mes y el nuevo en el suyo", async () => {
    const m = await armar();
    const viejo = await cargar(m, { fecha: "2026-10-05" });
    await anular(m, viejo, "2026-10-25T15:00:00Z");
    const mismoMes = valorDe(await libro(m));
    expect(mismoMes.filas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE", "ANULACION"]);
    expect(mismoMes.totales).toMatchObject({ total: "0.00", iva: "0.00", netoGravado: "0.00" });
    const nuevo = await cargar(m, { fecha: "2026-11-03" });
    const nov = await libro(m, "2026-11-01", "2026-11-30");
    expect(filasDelLibro(nov)).toEqual([`${nuevo}:COMPROBANTE`]);
  });

  it("bordes de mes en hora de Argentina: anulado a las 23:30 del 30/11 es de noviembre y a las 00:30 del 01/12 es de diciembre", async () => {
    const m = await armar();
    const a = await cargar(m, { fecha: "2026-10-05" });
    const b = await cargar(m, { fecha: "2026-10-06" });
    await anular(m, a, "2026-12-01T02:30:00Z");
    await anular(m, b, "2026-12-01T03:30:00Z");
    expect(filasDelLibro(await libro(m, "2026-11-01", "2026-11-30"))).toEqual([`${a}:ANULACION`]);
    expect(filasDelLibro(await libro(m, "2026-12-01", "2026-12-31"))).toEqual([`${b}:ANULACION`]);
  });

  it("paridad: el IVA del libro de un rango es el IVA de los comprobantes del rango leídos aparte más el inverso de las anulaciones del rango; ningún comprobante se cuenta dos veces", async () => {
    const m = await armar();
    await cargar(m, { fecha: "2026-10-05" });
    await cargar(m, { fecha: "2026-10-06", neto: 333 });
    await cargar(m, {
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_A",
      fecha: "2026-11-06",
      neto: 200,
    });
    const anulada = await cargar(m, { fecha: "2026-10-07", neto: 100 });
    await anular(m, anulada, "2026-11-12T15:00:00Z");
    const enNoviembre = await cargar(m, { fecha: "2026-11-09", neto: 700 });
    await anular(m, enNoviembre, "2026-11-20T15:00:00Z");
    const l = valorDe(await libro(m, "2026-10-01", "2026-11-30"));
    const leido = await c.filas<{ iva: string; filas: string }>(
      `select (
           coalesce(sum(case when clase = 'NOTA_DE_CREDITO' then -iva else iva end) filter (where date_trunc('month', coalesce(periodo, fecha_del_comprobante)) between '2026-10-01' and '2026-11-01'), 0)
         + coalesce(sum(case when clase = 'NOTA_DE_CREDITO' then iva else -iva end) filter (where estado = 'ANULADO' and date_trunc('month', anulado_en at time zone 'America/Argentina/Buenos_Aires') between '2026-10-01' and '2026-11-01'), 0)
         )::text as iva,
         (count(*) filter (where date_trunc('month', coalesce(periodo, fecha_del_comprobante)) between '2026-10-01' and '2026-11-01')
          + count(*) filter (where estado = 'ANULADO' and date_trunc('month', anulado_en at time zone 'America/Argentina/Buenos_Aires') between '2026-10-01' and '2026-11-01'))::text as filas
         from comprobante_de_proveedor where empresa_id = $1 and clase <> 'SIN_COMPROBANTE'`,
      [m.e.empresa],
    );
    // Las dos notas de la prueba (la de crédito y su factura de base de septiembre) también cuentan: ya están en `leido`.
    expect(Number(l.totales.iva)).toBe(Number(leido[0]?.iva));
    expect(l.filas).toHaveLength(Number(leido[0]?.filas));
    expect(new Set(l.filas.map((f) => `${f.comprobanteId}:${f.tipoDeFila}`)).size).toBe(
      l.filas.length,
    );
  });

  it("aislamiento: el libro de una empresa no trae nada de otra", async () => {
    const a = await armar();
    const b = await armar();
    const deA = await cargar(a, { fecha: "2026-10-10" });
    const deB = await cargar(b, { fecha: "2026-10-10" });
    expect(filasDelLibro(await libro(a))).toEqual([`${deA}:COMPROBANTE`]);
    expect(filasDelLibro(await libro(b))).toEqual([`${deB}:COMPROBANTE`]);
  });

  it("permisos y alcance: el operador no ve nada; gerente y administrador sí; con una sola sucursal o ninguna, se rechaza antes de leer", async () => {
    const m = await armar();
    await cargar(m, { fecha: "2026-10-10" });
    expect(codigoDe(await libro(m, undefined, undefined, m.e.operador))).toBe("SIN_PERMISO");
    expect((await libro(m, undefined, undefined, m.e.gerente)).ok).toBe(true);
    expect((await libro(m, undefined, undefined, m.e.administrador)).ok).toBe(true);
    c.alcances.set(m.e.gerente.personaId as string, [m.e.sucursal]);
    try {
      expect(codigoDe(await libro(m))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      c.alcances.set(m.e.gerente.personaId as string, []);
      expect(codigoDe(await libro(m))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    } finally {
      c.alcances.delete(m.e.gerente.personaId as string);
    }
  });

  it("límites: más de 12 meses o fechas inválidas ⇒ PERIODO_INVALIDO; por encima del tope de filas ⇒ error tipado, sin truncar en silencio", async () => {
    const m = await armar();
    expect(codigoDe(await libro(m, "2026-01-01", "2027-01-31"))).toBe("PERIODO_INVALIDO");
    expect(codigoDe(await libro(m, "2026-10-31", "2026-10-01"))).toBe("PERIODO_INVALIDO");
    expect(codigoDe(await libro(m, "2026-13-01", "2026-12-01"))).toBe("PERIODO_INVALIDO");
    expect((await libro(m, "2026-01-01", "2026-12-31")).ok).toBe(true);
    await cargar(m, { fecha: "2026-10-01" });
    await cargar(m, { fecha: "2026-10-02" });
    await cargar(m, { fecha: "2026-10-03" });
    const conTope = (tope: number) =>
      c.dependencias.transacciones.ejecutar(
        { contexto: m.e.gerente, aislamiento: "read committed", soloLectura: true },
        (tx) =>
          libroIvaComprasDentro(
            tx,
            m.e.gerente,
            { desde: "2026-10-01", hasta: "2026-10-31" },
            tope,
          ),
      );
    expect(codigoDe(await conTope(2))).toBe("LIBRO_DEMASIADO_GRANDE");
    expect(valorDe(await conTope(3)).filas).toHaveLength(3);
  });

  it("I6: leer dos veces el mismo libro da lo mismo y no cambia ninguna tabla de compras", async () => {
    const m = await armar();
    const id = await cargar(m, { fecha: "2026-10-10" });
    await anular(m, id, "2026-10-12T15:00:00Z");
    await cargar(m, { fecha: "2026-10-11" });
    const tablas = async () => ({
      comprobantes: await c.contar(
        "select count(*) as n from comprobante_de_proveedor where empresa_id = $1",
        [m.e.empresa],
      ),
      alicuotas: await c.contar(
        "select count(*) as n from importe_por_alicuota where empresa_id = $1",
        [m.e.empresa],
      ),
      auditorias: await c.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1",
        [m.e.empresa],
      ),
    });
    const antes = await tablas();
    const uno = valorDe(await libro(m));
    const dos = valorDe(await libro(m));
    expect(dos).toEqual(uno);
    expect(await tablas()).toEqual(antes);
  });

  it("concurrencia: leer el libro mientras se anula un comprobante nunca deja una fila de anulación sin su comprobante ni cuenta dos veces", async () => {
    const m = await armar();
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push(await cargar(m, { fecha: "2026-10-10", neto: 100 + i }));
    const lecturas = Promise.all(
      Array.from({ length: 8 }, () => libro(m, "2026-10-01", "2026-11-30")),
    );
    const anulaciones = Promise.all(ids.map((id) => anular(m, id, "2026-11-05T15:00:00Z")));
    const [resultados] = await Promise.all([lecturas, anulaciones]);
    for (const r of resultados) {
      const l = valorDe(r);
      const claves = l.filas.map((f) => `${f.comprobanteId}:${f.tipoDeFila}`);
      expect(new Set(claves).size).toBe(claves.length);
      expect(claves.filter((k) => k.endsWith(":COMPROBANTE"))).toHaveLength(6);
      for (const k of claves.filter((x) => x.endsWith(":ANULACION"))) {
        expect(claves).toContain(k.replace(":ANULACION", ":COMPROBANTE"));
      }
    }
    expect(valorDe(await libro(m, "2026-10-01", "2026-11-30")).totales.total).toBe("0.00");
  });
});
