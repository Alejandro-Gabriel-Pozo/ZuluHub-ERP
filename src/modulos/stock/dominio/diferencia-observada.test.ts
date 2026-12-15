import { describe, expect, it } from "vitest";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  calcularDiferenciaObservada,
  compararConElAnterior,
  ordenarPorValorDelFaltante,
  PARAMETROS_DE_DIFERENCIA_OBSERVADA,
  type PeriodoLeido,
  type RecetaDelPeriodo,
} from "./diferencia-observada";

/**
 * Pruebas de CÁLCULO de la diferencia observada (brief PR-STK-OBS §7 bis): los escenarios aprobados por el dueño el 08/12/2026, uno a uno, con los
 * números de la tabla. Base común: carne molida en gramos, hamburguesa de 200 g, inicial 10.000 g, compras 40.000 g, 150 vendidas (T = 30.000 g),
 * costo $ 9.000 por kg (9 por gramo). Las de CONSULTA (Postgres real) están en `test/integracion/stock-diferencia-observada*.test.ts`.
 */

function fecha(texto: string): FechaCivil {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new Error(texto);
  return r.valor;
}

const HAMBURGUESA_V1: RecetaDelPeriodo = {
  composicionId: "c-v1",
  productoId: "p-hamburguesa",
  cantidad: "200.0000",
  unidadId: "GRAMO",
};

type Datos = Readonly<{
  dias?: number;
  inicial?: string;
  compras?: string;
  traspasos?: string;
  produccion?: string;
  consumo?: string;
  ajustes?: string;
  contada: string;
  costo?: string | null;
  recetas?: readonly RecetaDelPeriodo[];
  consumoSinReceta?: boolean;
  /** Lo que el conteo de cierre vio; por defecto, el balance del libro. */
  aLaHora?: string;
}>;

/** Encadena períodos desde el 01/11/2026: cada uno empieza donde terminó el anterior. */
function periodos(...datos: Datos[]): PeriodoLeido[] {
  let dia = 0;
  return datos.map((d) => {
    const duracion = d.dias ?? 7;
    const desde = new Date(Date.UTC(2026, 10, 1 + dia, 13));
    const hasta = new Date(Date.UTC(2026, 10, 1 + dia + duracion, 13));
    const fechaDesde = fecha(desde.toISOString().slice(0, 10));
    const fechaHasta = fecha(hasta.toISOString().slice(0, 10));
    dia += duracion;
    const inicial = d.inicial ?? "10000.0000";
    const compras = d.compras ?? "40000.0000";
    const traspasos = d.traspasos ?? "0.0000";
    const produccion = d.produccion ?? "0.0000";
    const consumo = d.consumo ?? "-30000.0000";
    const ajustes = d.ajustes ?? "0.0000";
    const balance = [inicial, compras, traspasos, produccion, consumo, ajustes]
      .map((t) => BigInt(t.replace(".", "")))
      .reduce((a, b) => a + b, 0n);
    return {
      desde,
      hasta,
      fechaDesde,
      fechaHasta,
      existenciaInicial: inicial,
      comprasNetas: compras,
      traspasosNetos: traspasos,
      produccionNeta: produccion,
      consumoNeto: consumo,
      ajustesManualesNetos: ajustes,
      existenciaALaHora: d.aLaHora ?? conCuatroDecimales(balance),
      contadaFinal: d.contada,
      costoUnitario: d.costo === undefined ? "9.000000" : d.costo,
      recetas: d.recetas ?? [HAMBURGUESA_V1],
      consumoSinReceta: d.consumoSinReceta ?? false,
    };
  });
}

/** Unidades de 4 decimales a texto, solo para armar el dato de entrada (el cálculo usa su propia conversión). */
function conCuatroDecimales(u: bigint): string {
  const signo = u < 0n ? "-" : "";
  const a = (u < 0n ? -u : u).toString().padStart(5, "0");
  return `${signo}${a.slice(0, -4)}.${a.slice(-4)}`;
}

const veces = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

describe("diferencia observada: cálculo puro (escenarios aprobados, 08/12/2026)", () => {
  it("escenario 1: dado un libro que cierra, cuando el conteo final da 20.000 g, entonces el faltante es un cero medido (0 g, 0,0 %, $ 0,00) y no entra al ranking", () => {
    const fila = calcularDiferenciaObservada(periodos({ contada: "20000.0000" }));
    const [p] = fila.periodos;
    expect(p?.faltante).toBe("0.0000");
    expect(p?.porcentaje).toBe("0.0");
    expect(p?.valor).toBe("0.00");
    expect(p?.existenciaTeoricaFinal).toBe("20000.0000");
    expect(p?.libroCambioDespuesDelConteo).toBe(false);
    const ranking = ordenarPorValorDelFaltante([
      {
        nombreClave: "carne",
        articuloId: "a",
        depositoId: "d",
        ultimo: { faltante: p?.faltante ?? "", valor: p?.valor ?? null },
      },
    ]);
    expect(ranking.posiciones.size).toBe(0);
    expect(ranking.orden).toEqual([0]);
  });

  it("escenario 2: dado cinco períodos con 2.000 g de faltante, cuando se calcula, entonces cada uno da 6,7 % y $ 18.000,00, el factor 1,0667 y la receta real 213,3333 g al lado de los 200 g", () => {
    const fila = calcularDiferenciaObservada(periodos(...veces(5, { contada: "18000.0000" })));
    for (const p of fila.periodos) {
      expect(p.faltante).toBe("2000.0000");
      expect(p.porcentaje).toBe("6.7");
      expect(p.valor).toBe("18000.00");
    }
    expect(fila.factorObservado).toBe("1.0667");
    expect(fila.recetaReal).toEqual({
      cantidad: "213.3333",
      declarada: "200.0000",
      unidadId: "GRAMO",
    });
    expect(fila.tendencia?.sentido).toBe("ESTABLE");
  });

  it("escenario 3: dado porciones de 230 g, cuando el contado final es 15.500 g, entonces falta 4.500 g (15,0 %) y la respuesta no trae ningún campo de causa", () => {
    const fila = calcularDiferenciaObservada(periodos(...veces(3, { contada: "15500.0000" })));
    for (const p of fila.periodos) {
      expect(p.faltante).toBe("4500.0000");
      expect(p.porcentaje).toBe("15.0");
    }
    const claves = [...Object.keys(fila), ...Object.keys(fila.periodos[0] ?? {})];
    expect(claves.filter((c) => /causa|motivo|merma|robo/i.test(c))).toEqual([]);
  });

  it("escenario 4: dado faltantes de 1.000, 2.000 y 4.000 g, cuando se compara cada período con el anterior, entonces 3,3 → 6,7 → 13,3 % suben +3,3 y +6,7 puntos calculados sobre los exactos", () => {
    const fila = calcularDiferenciaObservada(
      periodos({ contada: "19000.0000" }, { contada: "18000.0000" }, { contada: "16000.0000" }),
    );
    expect(fila.periodos.map((p) => p.porcentaje)).toEqual(["3.3", "6.7", "13.3"]);
    expect(fila.periodos[0]?.comparacion).toBeNull();
    expect(fila.periodos[1]?.comparacion).toEqual({
      sentido: "SUBE",
      puntos: "3.3",
      diferenciaPorDia: "142.9",
    });
    expect(fila.periodos[2]?.comparacion).toEqual({
      sentido: "SUBE",
      puntos: "6.7",
      diferenciaPorDia: "285.7",
    });
    expect(fila.tendencia?.sentido).toBe("SUBE");
  });

  it("escenario 5: dado faltantes 0 / 3.000 / 0, cuando se calcula, entonces solo el del medio lleva «un solo período con diferencia» y muestra 3.000 g y 10,0 %", () => {
    const fila = calcularDiferenciaObservada(
      periodos({ contada: "20000.0000" }, { contada: "17000.0000" }, { contada: "20000.0000" }),
    );
    expect(fila.periodos.map((p) => p.unicoConDiferencia)).toEqual([false, true, false]);
    expect(fila.periodos[1]?.faltante).toBe("3000.0000");
    expect(fila.periodos[1]?.porcentaje).toBe("10.0");
  });

  it("escenario 5 (límite): dado dos períodos con diferencia, cuando se calcula, entonces ninguno lleva la leyenda; y con un solo período tampoco", () => {
    const dos = calcularDiferenciaObservada(
      periodos({ contada: "19000.0000" }, { contada: "17000.0000" }, { contada: "20000.0000" }),
    );
    expect(dos.periodos.some((p) => p.unicoConDiferencia)).toBe(false);
    const uno = calcularDiferenciaObservada(periodos({ contada: "19000.0000" }));
    expect(uno.periodos[0]?.unicoConDiferencia).toBe(false);
  });

  it("escenario 6 (parte pura): dado ningún período, cuando se calcula, entonces todo viene vacío, ni cero", () => {
    expect(calcularDiferenciaObservada([])).toEqual({
      periodos: [],
      tendencia: null,
      factorObservado: null,
      recetaReal: null,
    });
  });

  it("escenario 7: dado 1 período, entonces faltante y porcentaje sin tendencia; con 2, tendencia sin receta real; con 4, todavía sin receta real", () => {
    const uno = calcularDiferenciaObservada(periodos({ contada: "18000.0000" }));
    expect(uno.periodos[0]?.porcentaje).toBe("6.7");
    expect(uno.tendencia).toBeNull();
    expect(uno.periodos[0]?.comparacion).toBeNull();
    const dos = calcularDiferenciaObservada(periodos(...veces(2, { contada: "18000.0000" })));
    expect(dos.tendencia).not.toBeNull();
    expect(dos.recetaReal).toBeNull();
    expect(dos.factorObservado).toBeNull();
    const cuatro = calcularDiferenciaObservada(periodos(...veces(4, { contada: "18000.0000" })));
    expect(cuatro.recetaReal).toBeNull();
    expect(PARAMETROS_DE_DIFERENCIA_OBSERVADA.periodosParaRecetaReal).toBe(5);
    expect(PARAMETROS_DE_DIFERENCIA_OBSERVADA.periodosParaTendencia).toBe(2);
  });

  it("escenario 8: dado una receta que cambió a mitad del período (T = 28.500 g), cuando el contado final es 20.000 g, entonces falta 1.500 g (5,3 %), se marca el cambio y no hay receta real", () => {
    const v2: RecetaDelPeriodo = { ...HAMBURGUESA_V1, composicionId: "c-v2", cantidad: "180.0000" };
    const datos = { consumo: "-28500.0000", contada: "20000.0000", recetas: [HAMBURGUESA_V1, v2] };
    const fila = calcularDiferenciaObservada(periodos(...veces(5, datos)));
    expect(fila.periodos[0]?.existenciaTeoricaFinal).toBe("21500.0000");
    expect(fila.periodos[0]?.faltante).toBe("1500.0000");
    expect(fila.periodos[0]?.porcentaje).toBe("5.3");
    expect(fila.periodos[0]?.recetaCambio).toBe(true);
    expect(fila.recetaReal).toBeNull();
    expect(fila.factorObservado).toBeNull();
  });

  it("escenario 9 (parte pura): las ventas sin receta vienen siempre vacías (no calculables), nunca cero", () => {
    const fila = calcularDiferenciaObservada(periodos({ contada: "20000.0000" }));
    expect(fila.periodos[0]?.ventasSinReceta).toBeNull();
  });

  it("escenario 14: dado un contado final de 21.000 g, entonces sobró 1.000 g (−3,3 %), se lista y no entra al ranking de faltantes", () => {
    const fila = calcularDiferenciaObservada(periodos({ contada: "21000.0000" }));
    const p = fila.periodos[0];
    expect(p?.faltante).toBe("-1000.0000");
    expect(p?.porcentaje).toBe("-3.3");
    expect(p?.valor).toBe("-9000.00");
    const ranking = ordenarPorValorDelFaltante([
      {
        nombreClave: "carne",
        articuloId: "a",
        depositoId: "d",
        ultimo: { faltante: p?.faltante ?? "", valor: p?.valor ?? null },
      },
    ]);
    expect(ranking.posiciones.size).toBe(0);
    expect(ranking.orden).toEqual([0]);
  });

  it("escenario 15: dado carne con $ 18.000 de faltante y harina con $ 6.000, cuando se ordena, entonces primero la carne aunque a la harina le falten más gramos", () => {
    const carne = calcularDiferenciaObservada(periodos({ contada: "18000.0000" })).periodos[0];
    const harina = calcularDiferenciaObservada(
      periodos({ contada: "15000.0000", costo: "1.200000" }),
    ).periodos[0];
    expect(carne?.valor).toBe("18000.00");
    expect(harina?.faltante).toBe("5000.0000");
    expect(harina?.valor).toBe("6000.00");
    const ranking = ordenarPorValorDelFaltante([
      {
        nombreClave: "harina",
        articuloId: "h",
        depositoId: "d",
        ultimo: { faltante: harina?.faltante ?? "", valor: harina?.valor ?? null },
      },
      { nombreClave: "arroz", articuloId: "x", depositoId: "d", ultimo: null },
      {
        nombreClave: "carne",
        articuloId: "c",
        depositoId: "d",
        ultimo: { faltante: carne?.faltante ?? "", valor: carne?.valor ?? null },
      },
    ]);
    expect(ranking.orden).toEqual([2, 0, 1]);
    expect(ranking.posiciones.get(2)).toBe(1);
    expect(ranking.posiciones.get(0)).toBe(2);
    expect(ranking.posiciones.has(1)).toBe(false);
  });

  it("escenario 16: dado intervalos de 7, 7 y 21 días con el mismo ritmo, entonces los tres dan 6,7 % y 285,7 g por día, el de 21 días se marca distinto y la tendencia queda estable", () => {
    const fila = calcularDiferenciaObservada(
      periodos(
        { dias: 7, contada: "18000.0000" },
        { dias: 7, contada: "18000.0000" },
        { dias: 21, compras: "100000.0000", consumo: "-90000.0000", contada: "14000.0000" },
      ),
    );
    expect(fila.periodos.map((p) => p.duracionDias)).toEqual([7, 7, 21]);
    expect(fila.periodos.map((p) => p.porcentaje)).toEqual(["6.7", "6.7", "6.7"]);
    expect(fila.periodos.map((p) => p.faltantePorDia)).toEqual(["285.7", "285.7", "285.7"]);
    expect(fila.periodos.map((p) => p.intervaloDistinto)).toEqual([false, false, true]);
    expect(fila.periodos[2]?.faltante).toBe("6000.0000");
    expect(fila.periodos[2]?.comparacion).toEqual({
      sentido: "ESTABLE",
      puntos: null,
      diferenciaPorDia: null,
    });
    expect(fila.tendencia?.sentido).toBe("ESTABLE");
  });

  it("escenario 16 (tolerancia): dado intervalos de 7 y 8 días, entonces no se marca distinto; de 7 y 9, sí", () => {
    const ocho = calcularDiferenciaObservada(
      periodos({ dias: 7, contada: "20000.0000" }, { dias: 8, contada: "20000.0000" }),
    );
    expect(ocho.periodos[1]?.intervaloDistinto).toBe(false);
    const nueve = calcularDiferenciaObservada(
      periodos({ dias: 7, contada: "20000.0000" }, { dias: 9, contada: "20000.0000" }),
    );
    expect(nueve.periodos[1]?.intervaloDistinto).toBe(true);
    const seis = calcularDiferenciaObservada(
      periodos({ dias: 7, contada: "20000.0000" }, { dias: 5, contada: "20000.0000" }),
    );
    expect(seis.periodos[1]?.intervaloDistinto).toBe(true);
  });

  it("escenario 17: dado un traspaso de 5.000 g de Centro a Norte, entonces las dos cierran en 0 y cada una muestra su traspaso aparte, sin tocar compras ni consumo", () => {
    const centro = calcularDiferenciaObservada(
      periodos({ traspasos: "-5000.0000", contada: "15000.0000" }),
    ).periodos[0];
    const norte = calcularDiferenciaObservada(
      periodos({
        inicial: "2000.0000",
        compras: "0.0000",
        consumo: "-4000.0000",
        traspasos: "5000.0000",
        contada: "3000.0000",
      }),
    ).periodos[0];
    expect(centro?.faltante).toBe("0.0000");
    expect(centro?.porcentaje).toBe("0.0");
    expect(centro?.traspasosNetos).toBe("-5000.0000");
    expect(centro?.comprasNetas).toBe("40000.0000");
    expect(centro?.consumoTeorico).toBe("30000.0000");
    expect(norte?.faltante).toBe("0.0000");
    expect(norte?.traspasosNetos).toBe("5000.0000");
    expect(norte?.comprasNetas).toBe("0.0000");
    expect(norte?.consumoTeorico).toBe("4000.0000");
  });

  it("escenario 18: dado la Cámara sin consumo y 1.000 g de faltante, entonces el porcentaje queda vacío con «sin consumo para comparar» y el valor se muestra", () => {
    const camara = calcularDiferenciaObservada(
      periodos({
        inicial: "20000.0000",
        compras: "40000.0000",
        traspasos: "-6000.0000",
        consumo: "0.0000",
        contada: "53000.0000",
        recetas: [],
      }),
    ).periodos[0];
    expect(camara?.existenciaTeoricaFinal).toBe("54000.0000");
    expect(camara?.faltante).toBe("1000.0000");
    expect(camara?.porcentaje).toBeNull();
    expect(camara?.sinConsumoParaComparar).toBe(true);
    expect(camara?.valor).toBe("9000.00");
    const cocina = calcularDiferenciaObservada(
      periodos({
        inicial: "4000.0000",
        compras: "0.0000",
        traspasos: "6000.0000",
        consumo: "-8000.0000",
        contada: "2000.0000",
      }),
    ).periodos[0];
    expect(cocina?.faltante).toBe("0.0000");
    expect(cocina?.traspasosNetos).toBe("6000.0000");
    expect(cocina?.sinConsumoParaComparar).toBe(false);
  });
});

describe("diferencia observada: bordes del cálculo", () => {
  it("dado 4 decimales, cuando falta 0,0001, entonces se informa exacto y el valor redondea una sola vez con la política vigente", () => {
    const p = calcularDiferenciaObservada(
      periodos({
        inicial: "0.0000",
        compras: "1.0000",
        consumo: "-0.5000",
        contada: "0.4999",
        costo: "50.000000",
      }),
    ).periodos[0];
    expect(p?.faltante).toBe("0.0001");
    // 0,0001 × 50 = 0,005 → 0,01 (la mitad se aleja del cero).
    expect(p?.valor).toBe("0.01");
    expect(p?.porcentaje).toBe("0.0");
  });

  it("dado un sobrante cuyo valor cae en la mitad, entonces redondea simétrico (−0,005 → −0,01)", () => {
    const p = calcularDiferenciaObservada(
      periodos({
        inicial: "0.0000",
        compras: "1.0000",
        consumo: "-0.5000",
        contada: "0.5001",
        costo: "50.000000",
      }),
    ).periodos[0];
    expect(p?.faltante).toBe("-0.0001");
    expect(p?.valor).toBe("-0.01");
  });

  it("dado un ajuste sin costo, cuando hay faltante, entonces el valor viene vacío; si el faltante es cero, vale $ 0,00", () => {
    const sinCosto = calcularDiferenciaObservada(periodos({ contada: "18000.0000", costo: null }))
      .periodos[0];
    expect(sinCosto?.valor).toBeNull();
    const cero = calcularDiferenciaObservada(periodos({ contada: "20000.0000", costo: null }))
      .periodos[0];
    expect(cero?.valor).toBe("0.00");
  });

  it("dado dos conteos en la misma fecha de negocio, entonces no hay faltante por día (sin dividir por cero)", () => {
    const p = calcularDiferenciaObservada(periodos({ dias: 0, contada: "18000.0000" })).periodos[0];
    expect(p?.duracionDias).toBe(0);
    expect(p?.faltantePorDia).toBeNull();
  });

  it("dado un movimiento cargado con hora anterior al conteo de cierre, entonces el período se marca y el faltante sigue siendo el que vio el conteo", () => {
    const p = calcularDiferenciaObservada(
      periodos({ aLaHora: "20500.0000", contada: "20000.0000" }),
    ).periodos[0];
    expect(p?.libroCambioDespuesDelConteo).toBe(true);
    expect(p?.existenciaTeoricaFinal).toBe("20500.0000");
    expect(p?.faltante).toBe("500.0000");
  });

  it("dado producción y ajustes manuales en el período, entonces entran al balance sin cambiar el faltante del conteo (escenario 10c)", () => {
    const p = calcularDiferenciaObservada(
      periodos({ ajustes: "-2000.0000", contada: "18000.0000" }),
    ).periodos[0];
    expect(p?.ajustesManualesNetos).toBe("-2000.0000");
    expect(p?.faltante).toBe("0.0000");
    expect(p?.libroCambioDespuesDelConteo).toBe(false);
    const conProduccion = calcularDiferenciaObservada(
      periodos({ produccion: "500.0000", contada: "20500.0000" }),
    ).periodos[0];
    expect(conProduccion?.produccionNeta).toBe("500.0000");
    expect(conProduccion?.faltante).toBe("0.0000");
  });

  it("dado un ingrediente en dos recetas o con consumo sin receta, entonces se marca «afecta a varias recetas» y no hay receta real", () => {
    const papas: RecetaDelPeriodo = {
      composicionId: "c-papas",
      productoId: "p-papas",
      cantidad: "50.0000",
      unidadId: "GRAMO",
    };
    const dos = calcularDiferenciaObservada(
      periodos(...veces(5, { contada: "18000.0000", recetas: [HAMBURGUESA_V1, papas] })),
    );
    expect(dos.periodos[0]?.afectaVariasRecetas).toBe(true);
    expect(dos.periodos[0]?.recetaCambio).toBe(false);
    expect(dos.recetaReal).toBeNull();
    const sinReceta = calcularDiferenciaObservada(
      periodos(...veces(5, { contada: "18000.0000", consumoSinReceta: true })),
    );
    expect(sinReceta.periodos[0]?.afectaVariasRecetas).toBe(true);
    expect(sinReceta.recetaReal).toBeNull();
    const soloProduccion = calcularDiferenciaObservada(
      periodos({ contada: "18000.0000", recetas: [], consumoSinReceta: true }),
    );
    expect(soloProduccion.periodos[0]?.afectaVariasRecetas).toBe(false);
  });

  it("dado cinco períodos con una receta donde el ingrediente no tiene cantidad directa, entonces no hay receta real", () => {
    const indirecta: RecetaDelPeriodo = { ...HAMBURGUESA_V1, cantidad: null, unidadId: null };
    const fila = calcularDiferenciaObservada(
      periodos(...veces(5, { contada: "18000.0000", recetas: [indirecta] })),
    );
    expect(fila.recetaReal).toBeNull();
    expect(fila.factorObservado).toBeNull();
    expect(fila.periodos[0]?.porcentaje).toBe("6.7");
  });

  it("dado cinco períodos sin receta (solo producción), entonces no hay receta real", () => {
    const fila = calcularDiferenciaObservada(
      periodos(...veces(5, { contada: "18000.0000", recetas: [] })),
    );
    expect(fila.recetaReal).toBeNull();
  });

  it("dado seis períodos, cuando se calcula la receta real, entonces usa solo los últimos cinco", () => {
    const fila = calcularDiferenciaObservada(
      periodos({ contada: "10000.0000" }, ...veces(5, { contada: "18000.0000" })),
    );
    expect(fila.factorObservado).toBe("1.0667");
  });

  it("dado cinco períodos con consumo total cero, entonces no hay factor (sin dividir por cero)", () => {
    const fila = calcularDiferenciaObservada(
      periodos(...veces(5, { consumo: "0.0000", contada: "50000.0000" })),
    );
    expect(fila.factorObservado).toBeNull();
    expect(fila.recetaReal).toBeNull();
  });

  it("dado el último período de cinco con otra versión de receta, entonces no hay receta real", () => {
    const v2: RecetaDelPeriodo = { ...HAMBURGUESA_V1, composicionId: "c-v2" };
    const fila = calcularDiferenciaObservada(
      periodos(...veces(4, { contada: "18000.0000" }), { contada: "18000.0000", recetas: [v2] }),
    );
    expect(fila.recetaReal).toBeNull();
  });
});

describe("diferencia observada: comparación con el período anterior", () => {
  it("dado el porcentaje igual al redondeo y el faltante por día distinto, entonces el sentido sale del faltante por día", () => {
    // 2.000/30.000 en 7 días y 2.000/30.000 en 14 días: mismo %, la mitad por día.
    const c = compararConElAnterior(
      { faltante: 20000000n, consumo: 300000000n, dias: 7 },
      { faltante: 20000000n, consumo: 300000000n, dias: 14 },
    );
    expect(c).toEqual({ sentido: "BAJA", puntos: "0.0", diferenciaPorDia: "-142.9" });
  });

  it("dado que baja el porcentaje, entonces BAJA con puntos negativos", () => {
    const c = compararConElAnterior(
      { faltante: 40000000n, consumo: 300000000n, dias: 7 },
      { faltante: 10000000n, consumo: 300000000n, dias: 7 },
    );
    expect(c).toEqual({ sentido: "BAJA", puntos: "-10.0", diferenciaPorDia: "-428.6" });
  });

  it("dado que un período no tiene consumo, entonces compara por día y no da puntos", () => {
    const c = compararConElAnterior(
      { faltante: 10000000n, consumo: 0n, dias: 7 },
      { faltante: 20000000n, consumo: 300000000n, dias: 7 },
    );
    expect(c).toEqual({ sentido: "SUBE", puntos: null, diferenciaPorDia: "142.9" });
  });

  it("dado que no hay ni porcentaje ni días en los dos, entonces no hay comparación", () => {
    expect(
      compararConElAnterior(
        { faltante: 1n, consumo: 0n, dias: 0 },
        { faltante: 2n, consumo: 0n, dias: 7 },
      ),
    ).toBeNull();
  });

  it("dado el mismo porcentaje y sin días comparables, entonces es estable", () => {
    expect(
      compararConElAnterior(
        { faltante: 20000000n, consumo: 300000000n, dias: 0 },
        { faltante: 20000000n, consumo: 300000000n, dias: 7 },
      ),
    ).toEqual({ sentido: "ESTABLE", puntos: null, diferenciaPorDia: null });
  });
});

describe("diferencia observada: comparación, bordes de cada lado", () => {
  const conTodo = { faltante: 20000000n, consumo: 300000000n, dias: 7 };

  it("dado que el anterior tiene consumo y el actual no, entonces compara por día y no da puntos", () => {
    expect(compararConElAnterior(conTodo, { faltante: 40000000n, consumo: 0n, dias: 7 })).toEqual({
      sentido: "SUBE",
      puntos: null,
      diferenciaPorDia: "285.7",
    });
  });

  it("dado que el actual tiene días y el anterior no, entonces compara solo por porcentaje", () => {
    expect(
      compararConElAnterior(
        { faltante: 20000000n, consumo: 300000000n, dias: 0 },
        { faltante: 40000000n, consumo: 300000000n, dias: 7 },
      ),
    ).toEqual({ sentido: "SUBE", puntos: "6.7", diferenciaPorDia: null });
    expect(
      compararConElAnterior(conTodo, { faltante: 40000000n, consumo: 300000000n, dias: 0 }),
    ).toEqual({ sentido: "SUBE", puntos: "6.7", diferenciaPorDia: null });
  });

  it("dado el porcentaje distinto y el faltante por día igual, entonces el sentido sale del porcentaje", () => {
    // 2.000/30.000 en 7 días y 2.000/60.000 en 7 días: mismo por día, la mitad del porcentaje.
    expect(
      compararConElAnterior(conTodo, { faltante: 20000000n, consumo: 600000000n, dias: 7 }),
    ).toEqual({ sentido: "BAJA", puntos: "-3.3", diferenciaPorDia: "0.0" });
  });

  it("dado que sube el porcentaje mientras baja el faltante por día, entonces manda el porcentaje: SUBE", () => {
    // 2.000/30.000 en 7 días y 3.000/30.000 en 21 días.
    expect(
      compararConElAnterior(conTodo, { faltante: 30000000n, consumo: 300000000n, dias: 21 }),
    ).toEqual({ sentido: "SUBE", puntos: "3.3", diferenciaPorDia: "-142.9" });
  });

  it("dado que no hay porcentaje en ninguno y el por día baja, entonces BAJA sin puntos", () => {
    expect(
      compararConElAnterior(
        { faltante: 20000000n, consumo: 0n, dias: 7 },
        { faltante: 10000000n, consumo: 0n, dias: 7 },
      ),
    ).toEqual({ sentido: "BAJA", puntos: null, diferenciaPorDia: "-142.9" });
  });
});

describe("diferencia observada: marcas y receta real, bordes", () => {
  it("dado dos productos y solo uno con dos versiones, entonces la receta cambió", () => {
    const papas: RecetaDelPeriodo = {
      composicionId: "c-papas",
      productoId: "p-papas",
      cantidad: "50.0000",
      unidadId: "GRAMO",
    };
    const v2: RecetaDelPeriodo = { ...HAMBURGUESA_V1, composicionId: "c-v2" };
    const [conCambio] = calcularDiferenciaObservada(
      periodos({ contada: "18000.0000", recetas: [papas, HAMBURGUESA_V1, v2] }),
    ).periodos;
    expect(conCambio?.recetaCambio).toBe(true);
    const [sinCambio] = calcularDiferenciaObservada(
      periodos({ contada: "18000.0000", recetas: [papas, HAMBURGUESA_V1] }),
    ).periodos;
    expect(sinCambio?.recetaCambio).toBe(false);
  });

  it("dado un producto con una versión, entonces no afecta a varias recetas ni cambió; con consumo sin receta, sí afecta a varias", () => {
    const [una] = calcularDiferenciaObservada(periodos({ contada: "18000.0000" })).periodos;
    expect(una?.afectaVariasRecetas).toBe(false);
    expect(una?.recetaCambio).toBe(false);
    expect(una?.libroCambioDespuesDelConteo).toBe(false);
    expect(una?.unicoConDiferencia).toBe(false);
  });

  it("dado seis períodos donde el primero tiene otra receta y menos faltante, entonces la receta real usa solo los últimos cinco", () => {
    const v0: RecetaDelPeriodo = { ...HAMBURGUESA_V1, composicionId: "c-v0" };
    const fila = calcularDiferenciaObservada(
      periodos(
        { contada: "20000.0000", consumo: "-10000.0000", compras: "20000.0000", recetas: [v0] },
        ...veces(5, { contada: "18000.0000" }),
      ),
    );
    expect(fila.factorObservado).toBe("1.0667");
    expect(fila.recetaReal).toEqual({
      cantidad: "213.3333",
      declarada: "200.0000",
      unidadId: "GRAMO",
    });
  });

  it("dado cinco períodos con la cantidad declarada vacía o la unidad vacía, entonces no hay receta real", () => {
    const sinCantidad: RecetaDelPeriodo = { ...HAMBURGUESA_V1, cantidad: null };
    const sinUnidad: RecetaDelPeriodo = { ...HAMBURGUESA_V1, unidadId: null };
    for (const receta of [sinCantidad, sinUnidad]) {
      const fila = calcularDiferenciaObservada(
        periodos(...veces(5, { contada: "18000.0000", recetas: [receta] })),
      );
      expect(fila.recetaReal).toBeNull();
      expect(fila.factorObservado).toBeNull();
    }
  });

  it("dado dos períodos y uno solo con diferencia, entonces ese lleva «un solo período con diferencia» y el otro no", () => {
    const fila = calcularDiferenciaObservada(
      periodos({ contada: "20000.0000" }, { contada: "18000.0000" }),
    );
    expect(fila.periodos.map((p) => p.unicoConDiferencia)).toEqual([false, true]);
  });

  it("dado un traspaso o producción que el conteo vio, entonces el libro no cambió después del conteo", () => {
    const fila = calcularDiferenciaObservada(
      periodos(
        { traspasos: "-5000.0000", contada: "15000.0000" },
        { produccion: "500.0000", contada: "20500.0000" },
        { ajustes: "-100.0000", contada: "19900.0000" },
        { compras: "40000.0000", contada: "20000.0000" },
      ),
    );
    expect(fila.periodos.map((p) => p.libroCambioDespuesDelConteo)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(fila.periodos.map((p) => p.faltante)).toEqual(["0.0000", "0.0000", "0.0000", "0.0000"]);
  });
});

describe("diferencia observada: ranking por valor del faltante, desempates", () => {
  const fila = (
    nombreClave: string,
    articuloId: string,
    depositoId: string,
    ultimo: { faltante: string; valor: string | null } | null,
  ) => ({ nombreClave, articuloId, depositoId, ultimo });

  it("dado tres valores distintos, cuando se ordena, entonces de mayor a menor con posiciones 1, 2 y 3", () => {
    const r = ordenarPorValorDelFaltante([
      fila("b", "b", "d", { faltante: "1.0000", valor: "100.00" }),
      fila("c", "c", "d", { faltante: "1.0000", valor: "300.00" }),
      fila("a", "a", "d", { faltante: "1.0000", valor: "200.00" }),
    ]);
    expect(r.orden).toEqual([1, 2, 0]);
    expect([...r.posiciones.entries()]).toEqual([
      [1, 1],
      [2, 2],
      [0, 3],
    ]);
  });

  it("dado el mismo valor, cuando se ordena, entonces desempata por nombre, después por artículo y después por depósito", () => {
    const r = ordenarPorValorDelFaltante([
      fila("zanahoria", "a", "d", { faltante: "1.0000", valor: "50.00" }),
      fila("ajo", "b", "d2", { faltante: "1.0000", valor: "50.00" }),
      fila("ajo", "b", "d1", { faltante: "1.0000", valor: "50.00" }),
      fila("ajo", "a", "d9", { faltante: "1.0000", valor: "50.00" }),
    ]);
    expect(r.orden).toEqual([3, 2, 1, 0]);
  });

  it("dado un sobrante, un faltante sin valor, un cero y sin períodos, entonces ninguno entra al ranking y van después, por nombre", () => {
    const r = ordenarPorValorDelFaltante([
      fila("rúcula", "r", "d", { faltante: "-1.0000", valor: "-90.00" }),
      fila("pan", "p", "d", { faltante: "1.0000", valor: null }),
      fila("queso", "q", "d", { faltante: "1.0000", valor: "10.00" }),
      fila("ajo", "a", "d", { faltante: "0.0000", valor: "0.00" }),
      fila("miel", "m", "d", null),
    ]);
    expect(r.orden).toEqual([2, 3, 4, 1, 0]);
    expect([...r.posiciones.entries()]).toEqual([[2, 1]]);
  });

  it("dado un texto mal formado, entonces se lanza: es un defecto de la lectura, no un dato", () => {
    expect(() =>
      ordenarPorValorDelFaltante([fila("a", "a", "d", { faltante: "uno", valor: "1.00" })]),
    ).toThrow(/diferencia observada/);
    expect(() =>
      ordenarPorValorDelFaltante([fila("a", "a", "d", { faltante: "1.0000", valor: "uno" })]),
    ).toThrow(/valor/);
  });
});
