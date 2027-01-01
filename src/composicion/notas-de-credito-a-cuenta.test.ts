import { describe, expect, it } from "vitest";
import { empresaId } from "../primitivas/identificadores/marca";
import {
  NOTAS_POR_EMPRESA_Y_PASADA,
  NOTAS_POR_PAGINA,
  PAGINAS_MAXIMAS_POR_PASADA,
  barrerLasNotasDeUnaEmpresa,
  claveDelTrabajoDeNota,
  type TxDelBarridoDeNotas,
} from "./notas-de-credito-a-cuenta";

const EMPRESA = empresaId("11111111-1111-4111-8111-111111111111");
const AHORA = new Date("2026-12-18T15:00:00.000Z");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/**
 * El barrido de las notas de crédito con la lectura paginada de verdad (cursor) y la cola falsa: las notas son 1..N de la más vieja a la más nueva. `marcadas` ya tienen marca; `yaEncoladas` tienen su trabajo (por
 * ejemplo FALLIDO) y la cola responde `YA_ENCOLADO`. Previene: que las notas viejas tapen a las nuevas (inanición del barrido).
 */
function armar(opciones: {
  total: number;
  marcadas?: ReadonlySet<number>;
  yaEncoladas?: ReadonlySet<number>;
  /** Estado de la marca de la factura que corrigen (`null`: sin marca). */
  facturaCargada?: boolean;
}) {
  const marcadas = opciones.marcadas ?? new Set<number>();
  const yaEncoladas = opciones.yaEncoladas ?? new Set<number>();
  const encoladas: string[] = [];
  const paginasPedidas: Array<string | null> = [];
  const tx = {
    facturasCargadas: {
      deLaFactura: () =>
        Promise.resolve(opciones.facturaCargada === true ? { resultado: "CARGADA" } : null),
    },
    lecturasDeNotasDeCredito: {
      deLaNota: () => Promise.resolve({ asociadoId: "factura" }),
      autorizadasDesde: (_e: unknown, _d: unknown, limite: number, despuesDe: string | null) => {
        paginasPedidas.push(despuesDe);
        const desde = despuesDe === null ? 1 : Number(despuesDe) + 1;
        const pagina = [];
        for (let n = desde; n <= opciones.total && pagina.length < limite; n += 1) {
          pagina.push({ id: id(n), cursor: String(n) });
        }
        return Promise.resolve(pagina);
      },
    },
    notasAplicadas: {
      yaMarcadas: (_e: unknown, ids: readonly string[]) =>
        Promise.resolve(new Set(ids.filter((i) => marcadas.has(Number(i.slice(-12)))))),
    },
    trabajos: {
      conPrefijo: (_e: unknown, clave: string) =>
        Promise.resolve([{ claveDeIdempotencia: clave, estado: "HECHO" }]),
      encolar: (t: { claveDeIdempotencia: string; datos: Record<string, string> }) => {
        const n = Number((t.datos["comprobanteId"] ?? "").slice(-12));
        if (yaEncoladas.has(n) && !t.claveDeIdempotencia.endsWith(":2026-12-18")) {
          return Promise.resolve("YA_ENCOLADO" as const);
        }
        encoladas.push(t.claveDeIdempotencia);
        return Promise.resolve("ENCOLADO" as const);
      },
    },
  } as unknown as TxDelBarridoDeNotas;
  return { tx, encoladas, paginasPedidas };
}

describe("barrerLasNotasDeUnaEmpresa", () => {
  it("101 notas viejas ya marcadas y una nueva sin marca: la nueva se encola (no hay inanición)", async () => {
    const todas = new Set(Array.from({ length: 101 }, (_, i) => i + 1));
    const { tx, encoladas, paginasPedidas } = armar({ total: 102, marcadas: todas });
    expect(await barrerLasNotasDeUnaEmpresa(tx, EMPRESA, AHORA)).toBe(1);
    expect(encoladas).toEqual([claveDelTrabajoDeNota(id(102))]);
    expect(paginasPedidas.length).toBe(2);
  });

  it("notas viejas FALLIDAS sin marca (su trabajo ya existe) no bloquean a las que vienen después", async () => {
    const fallidas = new Set(Array.from({ length: 150 }, (_, i) => i + 1));
    const { tx, encoladas } = armar({ total: 151, yaEncoladas: fallidas });
    expect(await barrerLasNotasDeUnaEmpresa(tx, EMPRESA, AHORA)).toBe(1);
    expect(encoladas).toEqual([claveDelTrabajoDeNota(id(151))]);
  });

  it("encola como mucho NOTAS_POR_EMPRESA_Y_PASADA nuevas por pasada, las más viejas primero", async () => {
    const { tx, encoladas } = armar({ total: NOTAS_POR_PAGINA * 2 });
    expect(await barrerLasNotasDeUnaEmpresa(tx, EMPRESA, AHORA)).toBe(NOTAS_POR_EMPRESA_Y_PASADA);
    expect(encoladas[0]).toBe(claveDelTrabajoDeNota(id(1)));
    expect(encoladas).toHaveLength(NOTAS_POR_EMPRESA_Y_PASADA);
  });

  it("no recorre más páginas que el tope aunque todas estén marcadas, y sin notas no encola nada", async () => {
    const total = NOTAS_POR_PAGINA * (PAGINAS_MAXIMAS_POR_PASADA + 5);
    const todas = new Set(Array.from({ length: total }, (_, i) => i + 1));
    const grande = armar({ total, marcadas: todas });
    expect(await barrerLasNotasDeUnaEmpresa(grande.tx, EMPRESA, AHORA)).toBe(0);
    expect(grande.paginasPedidas).toHaveLength(PAGINAS_MAXIMAS_POR_PASADA);
    const vacia = armar({ total: 0 });
    expect(await barrerLasNotasDeUnaEmpresa(vacia.tx, EMPRESA, AHORA)).toBe(0);
    expect(vacia.paginasPedidas).toHaveLength(1);
  });

  it("una página incompleta termina el recorrido sin pedir otra", async () => {
    const { tx, paginasPedidas } = armar({ total: 3 });
    expect(await barrerLasNotasDeUnaEmpresa(tx, EMPRESA, AHORA)).toBe(3);
    expect(paginasPedidas).toHaveLength(1);
  });

  it.each([
    ["ya cargada: se reintenta con la fecha de Argentina", true, 1],
    ["sin cargar: sigue esperando", false, 0],
  ] as const)("nota sin marca cuyo trabajo ya corrió, factura %s", async (_n, cargada, cuantas) => {
    const { tx, encoladas } = armar({
      total: 1,
      yaEncoladas: new Set([1]),
      facturaCargada: cargada,
    });
    expect(await barrerLasNotasDeUnaEmpresa(tx, EMPRESA, AHORA)).toBe(cuantas);
    expect(encoladas).toEqual(cargada ? [`${claveDelTrabajoDeNota(id(1))}:2026-12-18`] : []);
  });
});
