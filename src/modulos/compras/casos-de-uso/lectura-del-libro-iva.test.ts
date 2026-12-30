import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { ComprobanteParaElLibro } from "../dominio/libro-iva/datos";
import type { TxDeConsultasDeCompras } from "./contrato";
import { libroIvaComprasDentro } from "./lectura-del-libro-iva";

/**
 * La lectura del Libro IVA sin base: el alcance y el período se rechazan sin leer, el tope de filas nunca deja un libro truncado y las tandas se leen todas, en orden y sin repetir. Contra la base real, en
 * `test/integracion/compras-libro-iva.test.ts`.
 */
const TANDA = 500;
const contexto = { empresaId: "empresa" } as ContextoOperativo;
const octubre = { desde: "2026-10-01", hasta: "2026-10-31" };

const comprobante = (n: number, anulado = false): ComprobanteParaElLibro => ({
  id: `c${String(n).padStart(5, "0")}`,
  clase: "FACTURA",
  tipo: "FACTURA_C",
  puntoDeVenta: 4,
  numero: n,
  fechaDelComprobante: "2026-10-15",
  fechaDeNegocio: "2026-10-15",
  periodo: null,
  naturaleza: "MERCADERIA",
  proveedorCuit: null,
  proveedorRazonSocial: "Proveedor SA",
  importesPorAlicuota: [],
  netoGravado: "1.00",
  noGravado: "0.00",
  exento: "0.00",
  iva: "0.00",
  tributos: [],
  tributosTotal: "0.00",
  creditoFiscalComputable: "0.00",
  totalCalculado: "1.00",
  estado: anulado ? "ANULADO" : "REGISTRADO",
  anuladoEn: anulado ? new Date("2026-10-20T15:00:00Z") : null,
  motivoDeAnulacion: anulado ? "x" : null,
  confirmacion: null,
});

/** Una base de mentira: `contar` dice `cuenta` y las lecturas devuelven de a `limite` desde el id siguiente. */
function base(
  datos: readonly ComprobanteParaElLibro[],
  { cuenta = datos.length, alcance = "TODAS" }: { cuenta?: number; alcance?: unknown } = {},
) {
  const lecturas: (string | null)[] = [];
  let contadas = 0;
  const tx = {
    autorizacion: { sucursalesDelActor: () => Promise.resolve(alcance) },
    libroIvaDeCompras: {
      contar: () => {
        contadas += 1;
        return Promise.resolve(cuenta);
      },
      comprobantesDelRango: (
        _empresa: string,
        _rango: unknown,
        despuesDe: string | null,
        limite: number,
      ) => {
        lecturas.push(despuesDe);
        if (lecturas.length > 10) throw new Error("lee sin parar");
        const desde = despuesDe === null ? 0 : datos.findIndex((c) => c.id === despuesDe) + 1;
        return Promise.resolve(datos.slice(desde, desde + limite));
      },
    },
  } as unknown as TxDeConsultasDeCompras;
  return { tx, lecturas, contadas: () => contadas };
}
const muchos = (n: number) => Array.from({ length: n }, (_, i) => comprobante(i + 1));

describe("libroIvaComprasDentro", () => {
  it("sin alcance sobre todas las sucursales se rechaza sin leer nada", async () => {
    const b = base([comprobante(1)], { alcance: ["una"] });
    expect(await libroIvaComprasDentro(b.tx, contexto, octubre)).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect([b.contadas(), b.lecturas.length]).toEqual([0, 0]);
  });

  it.each([
    // Fechas que no existen en un rango que, sin mirarlas, sería válido.
    ["2026-02-30", "2026-10-31"],
    ["2026-10-01", "2026-10-32"],
    ["2026-10-31", "2026-10-01"],
    ["2025-01-01", "2026-10-31"],
  ])("período inválido (%s a %s): se rechaza sin leer", async (desde, hasta) => {
    const b = base([comprobante(1)]);
    expect(await libroIvaComprasDentro(b.tx, contexto, { desde, hasta })).toEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
    expect([b.contadas(), b.lecturas.length]).toEqual([0, 0]);
  });

  it("lee todas las tandas, cada una desde el último id de la anterior, y no pierde ni repite comprobantes", async () => {
    const b = base(muchos(TANDA * 2 + 1));
    const r = await libroIvaComprasDentro(b.tx, contexto, octubre);
    if (!r.ok) throw new Error(r.error);
    expect(b.lecturas).toEqual([null, "c00500", "c01000"]);
    expect(new Set(r.valor.filas.map((f) => f.comprobanteId)).size).toBe(TANDA * 2 + 1);
    expect(r.valor.totales.total).toBe("1001.00");
    expect([r.valor.desde, r.valor.hasta]).toEqual([octubre.desde, octubre.hasta]);
  });

  it("una tanda justa pide una más (vacía) y termina", async () => {
    const b = base(muchos(TANDA));
    const r = await libroIvaComprasDentro(b.tx, contexto, octubre);
    expect(r.ok && r.valor.filas.length).toBe(TANDA);
    expect(b.lecturas).toEqual([null, "c00500"]);
  });

  it("si al leer ya se pasó el tope, no sigue leyendo tandas", async () => {
    const b = base(muchos(TANDA * 3), { cuenta: 1 });
    expect(await libroIvaComprasDentro(b.tx, contexto, octubre, 1)).toEqual({
      ok: false,
      error: "LIBRO_DEMASIADO_GRANDE",
    });
    expect(b.lecturas).toEqual([null]);
  });

  it("el tope vale por lo contado, por lo leído y por las filas que resultan; en el borde entra", async () => {
    const con = async (b: ReturnType<typeof base>, tope: number) =>
      libroIvaComprasDentro(b.tx, contexto, octubre, tope);
    const demasiado = { ok: false, error: "LIBRO_DEMASIADO_GRANDE" };

    const porLaCuenta = base(muchos(2), { cuenta: 3 });
    expect(await con(porLaCuenta, 2)).toEqual(demasiado);
    expect(porLaCuenta.lecturas).toHaveLength(0);
    // Entró una carga después de contar.
    expect(await con(base(muchos(3), { cuenta: 2 }), 2)).toEqual(demasiado);
    // Un comprobante anulado en el período son dos filas.
    expect(await con(base([comprobante(1, true), comprobante(2)]), 2)).toEqual(demasiado);
    expect((await con(base([comprobante(1, true), comprobante(2)]), 3)).ok).toBe(true);
    expect((await con(base(muchos(2)), 2)).ok).toBe(true);
  });
});
