import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * El crédito fiscal de las notas del proveedor (COM-03, decisión del dueño del 05/12/2026, NV contador): la nota de crédito y la de débito A de una empresa responsable inscripto guardan el IVA como crédito
 * (positivo; el signo lo pone el Libro IVA); B y C, y una empresa que no es inscripta, guardan cero aunque el pedido diga otra cosa. Se carga por el caso de uso real (no por SQL): repetirla no duplica el crédito,
 * dos a la vez no se pisan, sin permiso no se escribe, otra empresa no se ve y las demás escrituras (saldos, libro de saldos) son las mismas que con una nota sin crédito.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("compras: crédito fiscal de las notas del proveedor", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) {
      c.fijarCondicionDeIva("RESPONSABLE_INSCRIPTO");
      await c.cerrar();
    }
  });

  /** Una empresa con un proveedor, su punto de venta 5 y una factura A de 12100,00 (10000 neto + IVA 21 %). */
  const armar = async () => {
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
            { productoId: harina, cantidadFacturada: "10000", precioNeto: "1", alicuota: "21" },
          ],
          totalSegunFactura: "12100.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    ).comprobanteId;
    return { e, proveedor, factura };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** El papel de una nota A con IVA 21 % sobre un neto (pesos enteros). */
  const notaA = (tipo: string, neto: number, fecha = "2026-10-20") => ({
    tipo,
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha,
    importes: [{ alicuota: "21", neto: `${neto}.00` }],
    totalSegunNota: `${neto * 1.21}.00`,
  });
  const cargarNC = (m: M, nota: unknown = notaA("NOTA_CREDITO_A", 1000), clave = nuevoId()) =>
    c.casos.registrarNotaDeCredito(m.e.gerente, {
      clave,
      proveedorId: m.proveedor,
      facturaId: m.factura,
      nota,
    });
  const cargarND = (m: M, nota: unknown = notaA("NOTA_DEBITO_A", 500), clave = nuevoId()) =>
    c.casos.registrarNotaDeDebito(m.e.gerente, {
      clave,
      proveedorId: m.proveedor,
      facturaId: m.factura,
      nota,
    });

  const guardado = async (id: string) =>
    (
      await c.filas<{ iva: string; credito: string; total: string }>(
        "select iva::text as iva, credito_fiscal_computable::text as credito, total_calculado::text as total from comprobante_de_proveedor where id = $1",
        [id],
      )
    )[0];
  const auditado = async (id: string) =>
    (
      await c.filas<{ credito: string | null; n: string }>(
        "select despues->>'creditoFiscalComputable' as credito, count(*) over () as n from auditoria_empresa where entidad = 'comprobante_de_proveedor' and entidad_id = $1",
        [id],
      )
    )[0];
  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);

  it("una nota de crédito A y una de débito A de una empresa inscripta guardan el IVA como crédito, positivo, y lo dejan en la auditoría", async () => {
    const m = await armar();
    const nc = valorDe(await cargarNC(m));
    const nd = valorDe(await cargarND(m));
    expect(await guardado(nc.comprobanteId)).toEqual({
      iva: "210.00",
      credito: "210.00",
      total: "1210.00",
    });
    expect(await guardado(nd.comprobanteId)).toEqual({
      iva: "105.00",
      credito: "105.00",
      total: "605.00",
    });
    expect(await auditado(nc.comprobanteId)).toEqual({ credito: "210.00", n: "1" });
    expect(await auditado(nd.comprobanteId)).toEqual({ credito: "105.00", n: "1" });
  });

  it("con varias alícuotas el crédito es la suma de los IVA de la nota", async () => {
    const m = await armar();
    const r = valorDe(
      await cargarNC(m, {
        tipo: "NOTA_CREDITO_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-20",
        importes: [
          { alicuota: "21", neto: "1000.00" },
          { alicuota: "10.5", neto: "200.00" },
        ],
        totalSegunNota: "1231.00",
      }),
    );
    expect(await guardado(r.comprobanteId)).toEqual({
      iva: "231.00",
      credito: "231.00",
      total: "1431.00",
    });
  });

  it("una nota B o C no discrimina IVA: crédito cero", async () => {
    const m = await armar();
    for (const [tipo, cargar] of [
      ["NOTA_CREDITO_B", cargarNC],
      ["NOTA_CREDITO_C", cargarNC],
      ["NOTA_DEBITO_B", cargarND],
      ["NOTA_DEBITO_C", cargarND],
    ] as const) {
      const r = await cargar(m, {
        tipo,
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-20",
        importes: [{ alicuota: null, neto: "100.00" }],
        totalSegunNota: "100.00",
      });
      const id = valorDe(r).comprobanteId;
      expect((await guardado(id))?.credito, tipo).toBe("0.00");
    }
  });

  it("el servidor decide: una empresa que no es inscripta guarda crédito cero, con el IVA igual discriminado", async () => {
    const m = await armar();
    c.fijarCondicionDeIva("MONOTRIBUTO");
    try {
      const nc = valorDe(await cargarNC(m));
      const nd = valorDe(await cargarND(m));
      expect(await guardado(nc.comprobanteId)).toMatchObject({ iva: "210.00", credito: "0.00" });
      expect(await guardado(nd.comprobanteId)).toMatchObject({ iva: "105.00", credito: "0.00" });
    } finally {
      c.fijarCondicionDeIva("RESPONSABLE_INSCRIPTO");
    }
  });

  it("el Libro IVA: la nota de crédito resta y la de débito suma, por alícuota y en el crédito, y el crédito cierra con el IVA", async () => {
    const m = await armar();
    valorDe(await cargarNC(m, notaA("NOTA_CREDITO_A", 1000)));
    valorDe(await cargarND(m, notaA("NOTA_DEBITO_A", 500)));
    const libro = valorDe(
      await c.consultas.libroIvaCompras(m.e.gerente, { desde: "2026-10-01", hasta: "2026-10-31" }),
    );
    // La factura (+2100), la nota de crédito (−210) y la de débito (+105).
    expect(libro.totales.iva).toBe("1995.00");
    expect(libro.totales.creditoFiscalComputable).toBe("1995.00");
    expect(libro.totales.porAlicuota).toEqual([
      { alicuota: "21", neto: "9500.00", iva: "1995.00" },
    ]);
    const delasNotas = libro.filas.filter((f) => f.comprobanteId !== m.factura);
    expect(delasNotas.map((f) => f.creditoFiscalComputable).sort()).toEqual(["-210.00", "105.00"]);
  });

  it("la anulación de una nota de crédito deja su crédito inverso en el mes de la anulación y el original no cambia", async () => {
    const m = await armar();
    const nc = valorDe(await cargarNC(m));
    const antes = valorDe(
      await c.consultas.libroIvaCompras(m.e.gerente, { desde: "2026-10-01", hasta: "2026-10-31" }),
    );
    valorDe(
      await c.casos.anularNotaDeCredito(m.e.gerente, {
        comprobanteId: nc.comprobanteId,
        motivo: "Se cargó mal",
      }),
    );
    const filasDe = (l: typeof antes) =>
      l.filas.filter((f) => f.comprobanteId === nc.comprobanteId);
    const despues = valorDe(
      await c.consultas.libroIvaCompras(m.e.gerente, { desde: "2026-10-01", hasta: "2026-12-31" }),
    );
    const original = filasDe(despues).find((f) => f.tipoDeFila === "COMPROBANTE");
    const anulacion = filasDe(despues).find((f) => f.tipoDeFila === "ANULACION");
    expect(original?.creditoFiscalComputable).toBe("-210.00");
    expect(anulacion?.creditoFiscalComputable).toBe("210.00");
    expect(filasDe(antes).map((f) => f.creditoFiscalComputable)).toEqual(["-210.00"]);
  });

  it("idempotencia: la misma nota dos veces con la misma clave deja UNA fila, UN crédito y UNA auditoría", async () => {
    const m = await armar();
    const clave = nuevoId();
    const nota = notaA("NOTA_CREDITO_A", 1000);
    const a = valorDe(await cargarNC(m, nota, clave));
    const b = valorDe(await cargarNC(m, nota, clave));
    expect(a.yaExistia).toBe(false);
    expect(b).toEqual({ comprobanteId: a.comprobanteId, yaExistia: true });
    const filas = await c.filas<{ n: string; credito: string }>(
      "select count(*)::text as n, sum(credito_fiscal_computable)::text as credito from comprobante_de_proveedor where empresa_id = $1 and clase = 'NOTA_DE_CREDITO'",
      [m.e.empresa],
    );
    expect(filas[0]).toEqual({ n: "1", credito: "210.00" });
    expect(await auditado(a.comprobanteId)).toEqual({ credito: "210.00", n: "1" });
  });

  it("concurrencia: la misma nota a la vez (misma clave) deja UNA fila con UN crédito", async () => {
    const m = await armar();
    const pedido = {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId: m.factura,
      nota: notaA("NOTA_CREDITO_A", 1000),
    };
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        c.casos.registrarNotaDeCredito(m.e.gerente, pedido),
        c.casos.registrarNotaDeCredito(m.e.administrador, pedido),
      ]);
    } finally {
      c.soltarBarrera();
    }
    const ids = new Set(resultados.flatMap((r) => (r.ok ? [r.valor.comprobanteId] : [])));
    expect(ids.size).toBe(1);
    const filas = await c.filas<{ n: string; credito: string }>(
      "select count(*)::text as n, sum(credito_fiscal_computable)::text as credito from comprobante_de_proveedor where empresa_id = $1 and clase = 'NOTA_DE_CREDITO'",
      [m.e.empresa],
    );
    expect(filas[0]).toEqual({ n: "1", credito: "210.00" });
  });

  it("concurrencia: dos notas distintas a la vez del mismo proveedor se guardan, cada una con su crédito, sin pisarse", async () => {
    const m = await armar();
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        cargarNC(m, notaA("NOTA_CREDITO_A", 1000)),
        cargarNC(m, notaA("NOTA_CREDITO_A", 2000)),
      ]);
    } finally {
      c.soltarBarrera();
    }
    const [r1, r2] = resultados;
    const a = valorDe(r1 as NonNullable<typeof r1>);
    const b = valorDe(r2 as NonNullable<typeof r2>);
    expect(a.comprobanteId).not.toBe(b.comprobanteId);
    expect((await guardado(a.comprobanteId))?.credito).toBe("210.00");
    expect((await guardado(b.comprobanteId))?.credito).toBe("420.00");
  });

  it("autorización y aislamiento: sin el permiso no se escribe nada y el libro de otra empresa no ve la nota", async () => {
    const m = await armar();
    const rechazada = await c.casos.registrarNotaDeCredito(m.e.operador, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      facturaId: m.factura,
      nota: notaA("NOTA_CREDITO_A", 1000),
    });
    expect(rechazada.ok).toBe(false);
    expect(codigo(rechazada)).toBe("SIN_PERMISO");
    const cuenta = await c.filas<{ n: string }>(
      "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and clase = 'NOTA_DE_CREDITO'",
      [m.e.empresa],
    );
    expect(cuenta[0]?.n).toBe("0");

    valorDe(await cargarNC(m));
    const otra = await c.escenario();
    const libroDeOtra = valorDe(
      await c.consultas.libroIvaCompras(otra.gerente, { desde: "2026-10-01", hasta: "2026-10-31" }),
    );
    expect(libroDeOtra.filas).toEqual([]);
  });

  it("las demás escrituras no cambian: una nota A con crédito escribe en las mismas tablas y la misma cantidad de filas que una B sin crédito, y los saldos son los del total", async () => {
    /** Filas por tabla (de las que tienen empresa) de una empresa, para comparar lo que escribe una carga. */
    const huella = async (empresa: string) => {
      const tablas = await c.filas<{ t: string }>(
        "select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'empresa_id' order by 1",
      );
      const salida: Record<string, number> = {};
      for (const { t } of tablas) {
        const [fila] = await c.filas<{ n: string }>(
          `select count(*)::text as n from "${t}" where empresa_id = $1`,
          [empresa],
        );
        salida[t] = Number(fila?.n);
      }
      return salida;
    };
    const diferencia = (antes: Record<string, number>, despues: Record<string, number>) =>
      Object.fromEntries(
        Object.keys(despues)
          .map((t) => [t, (despues[t] ?? 0) - (antes[t] ?? 0)] as const)
          .filter(([, n]) => n !== 0),
      );
    const saldoDe = async (m: M) =>
      (
        await c.filas<{ s: string }>(
          "select saldo::text as s from saldo_de_parte where parte_id = $1 and sentido = 'A_PAGAR'",
          [m.proveedor],
        )
      )[0]?.s;
    const conA = await armar();
    const conB = await armar();
    const antesA = await huella(conA.e.empresa);
    const antesB = await huella(conB.e.empresa);
    valorDe(await cargarNC(conA, notaA("NOTA_CREDITO_A", 1000)));
    valorDe(
      await cargarNC(conB, {
        tipo: "NOTA_CREDITO_B",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-20",
        importes: [{ alicuota: null, neto: "1210.00" }],
        totalSegunNota: "1210.00",
      }),
    );
    const cambioA = diferencia(antesA, await huella(conA.e.empresa));
    const cambioB = diferencia(antesB, await huella(conB.e.empresa));
    // La A escribe además sus importes por alícuota; fuera de eso, las mismas tablas con las mismas filas.
    const { importe_por_alicuota: importes, ...restoA } = cambioA;
    expect(importes).toBe(1);
    expect(restoA).toEqual(cambioB);
    // Mismo total de la nota (1210,00): mismo saldo con la factura de 12100,00.
    expect(await saldoDe(conA)).toBe("10890.00");
    expect(await saldoDe(conB)).toBe("10890.00");
  });
});
