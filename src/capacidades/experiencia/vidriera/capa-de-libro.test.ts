import { describe, expect, it } from "vitest";
import {
  MS_MAXIMOS_PARA_MONTAR_EL_LIBRO,
  PORCENTAJE_MINIMO_DEL_PULGAR,
  PX_DE_TOLERANCIA_DEL_INDICADOR,
  indicadorDeHoja,
  msConLaListaALaVista,
  PAGINA_INDICE,
  PAGINA_PORTADA,
  numeroDeSeccion,
  paginaDeLaSeccion,
  paginaDelAncla,
  paginaVecina,
  paginaVisible,
  puedeMontarseElLibro,
  type EntornoDelLibro,
} from "./capa-de-libro";

const BUENO: EntornoDelLibro = {
  msConLaListaALaVista: 800,
  ahorroDeDatos: false,
  tipoDeRed: "4g",
  movimientoReducido: false,
};

describe("puedeMontarseElLibro", () => {
  it("monta con buena red, sin ahorro de datos y sin movimiento reducido", () => {
    expect(puedeMontarseElLibro(BUENO)).toBe(true);
  });
  it("monta cuando el navegador no informa el tipo de red", () => {
    expect(puedeMontarseElLibro({ ...BUENO, tipoDeRed: null })).toBe(true);
  });
  it("el límite de tiempo es inclusivo: 2,5 s entra y un milisegundo más no", () => {
    expect(
      puedeMontarseElLibro({ ...BUENO, msConLaListaALaVista: MS_MAXIMOS_PARA_MONTAR_EL_LIBRO }),
    ).toBe(true);
    expect(
      puedeMontarseElLibro({ ...BUENO, msConLaListaALaVista: MS_MAXIMOS_PARA_MONTAR_EL_LIBRO + 1 }),
    ).toBe(false);
  });
  it("un tiempo que no se pudo medir no monta", () => {
    expect(puedeMontarseElLibro({ ...BUENO, msConLaListaALaVista: Number.NaN })).toBe(false);
    expect(puedeMontarseElLibro({ ...BUENO, msConLaListaALaVista: Number.POSITIVE_INFINITY })).toBe(
      false,
    );
  });
  it("no monta con ahorro de datos", () => {
    expect(puedeMontarseElLibro({ ...BUENO, ahorroDeDatos: true })).toBe(false);
  });
  it("no monta con movimiento reducido", () => {
    expect(puedeMontarseElLibro({ ...BUENO, movimientoReducido: true })).toBe(false);
  });
  it("no monta con 2g ni slow-2g, y sí con 3g", () => {
    expect(puedeMontarseElLibro({ ...BUENO, tipoDeRed: "2g" })).toBe(false);
    expect(puedeMontarseElLibro({ ...BUENO, tipoDeRed: "slow-2g" })).toBe(false);
    expect(puedeMontarseElLibro({ ...BUENO, tipoDeRed: "3g" })).toBe(true);
  });
});

describe("msConLaListaALaVista", () => {
  it("con primera pintura registrada cuenta desde ella", () => {
    expect(msConLaListaALaVista(4800, 1200, true)).toBe(3600);
    expect(msConLaListaALaVista(1900, 1200, true)).toBe(700);
    // Con pintura registrada, que el navegador diga medirla o no ya no cambia nada.
    expect(msConLaListaALaVista(1900, 1200, false)).toBe(700);
  });
  it("sin primera pintura todavía pero con un navegador que la mide: la Lista no estuvo a la vista, cuenta 0", () => {
    expect(msConLaListaALaVista(4800, null, true)).toBe(0);
    expect(msConLaListaALaVista(1900, Number.NaN, true)).toBe(0);
    expect(msConLaListaALaVista(1900, -5, true)).toBe(0);
  });
  it("sin primera pintura y con un navegador que no la mide: desde el inicio de la navegación, como antes", () => {
    expect(msConLaListaALaVista(1900, null, false)).toBe(1900);
    expect(msConLaListaALaVista(1900, Number.NaN, false)).toBe(1900);
    expect(msConLaListaALaVista(1900, -5, false)).toBe(1900);
  });
  it("nunca da negativo ni oculta un reloj que no se pudo leer", () => {
    expect(msConLaListaALaVista(100, 300, true)).toBe(0);
    expect(Number.isNaN(msConLaListaALaVista(Number.NaN, 300, true))).toBe(true);
    expect(Number.isNaN(msConLaListaALaVista(Number.NaN, null, true))).toBe(true);
    expect(Number.isNaN(msConLaListaALaVista(Number.NaN, null, false))).toBe(true);
  });
});

describe("el Libro según el entorno medido (dueño, 02/12/2026 y 03/12/2026)", () => {
  // ahora = performance.now() al hidratar; pintura = primera pintura (null: todavía no registrada); mide = el navegador sabe medir la pintura; lo demás, lo que informa el navegador.
  const entorno = (
    ahora: number,
    pintura: number | null,
    mide = true,
    resto: Partial<EntornoDelLibro> = {},
  ): EntornoDelLibro => ({
    ...BUENO,
    msConLaListaALaVista: msConLaListaALaVista(ahora, pintura, mide),
    ...resto,
  });

  it("rápido: pintó a 0,6 s e hidrató a 1,7 s → Libro", () => {
    expect(puedeMontarseElLibro(entorno(1700, 600))).toBe(true);
  });
  it("servidor en frío, pintó rápido: llegó a 4,8 s pero pintó a 3,0 s → Libro", () => {
    expect(puedeMontarseElLibro(entorno(4800, 3000))).toBe(true);
  });
  it("servidor en frío e hidratación ANTES de la primera pintura (navegador que la mide): llegó a 4,8 s, sin pintura registrada → Libro", () => {
    expect(puedeMontarseElLibro(entorno(4800, null, true))).toBe(true);
  });
  it("navegador que NO mide la pintura: sin pintura y 4,8 s desde el inicio → Lista (ante la duda)", () => {
    expect(puedeMontarseElLibro(entorno(4800, null, false))).toBe(false);
  });
  it("navegador que NO mide la pintura pero llegó rápido (1,7 s) → Libro, como antes", () => {
    expect(puedeMontarseElLibro(entorno(1700, null, false))).toBe(true);
  });
  it("lento de verdad (pintura TARDÍA): pintó a 0,8 s y la hidratación llegó a 5 s → Lista", () => {
    expect(puedeMontarseElLibro(entorno(5000, 800))).toBe(false);
  });
  it("ahorro de datos → Lista aunque sea rápido, y aunque todavía no haya pintura", () => {
    expect(puedeMontarseElLibro(entorno(1700, 600, true, { ahorroDeDatos: true }))).toBe(false);
    expect(puedeMontarseElLibro(entorno(1700, null, true, { ahorroDeDatos: true }))).toBe(false);
  });
  it("movimiento reducido → Lista aunque sea rápido, y aunque todavía no haya pintura", () => {
    expect(puedeMontarseElLibro(entorno(1700, 600, true, { movimientoReducido: true }))).toBe(
      false,
    );
    expect(puedeMontarseElLibro(entorno(1700, null, true, { movimientoReducido: true }))).toBe(
      false,
    );
  });
  it("2g y slow-2g → Lista aunque sea rápido, y aunque todavía no haya pintura", () => {
    expect(puedeMontarseElLibro(entorno(1700, 600, true, { tipoDeRed: "2g" }))).toBe(false);
    expect(puedeMontarseElLibro(entorno(1700, null, true, { tipoDeRed: "slow-2g" }))).toBe(false);
  });
});

describe("paginas", () => {
  it("la portada es la 0, el índice la 1 y las secciones siguen", () => {
    expect(PAGINA_PORTADA).toBe(0);
    expect(PAGINA_INDICE).toBe(1);
    expect(paginaDeLaSeccion(0)).toBe(2);
    expect(paginaDeLaSeccion(3)).toBe(5);
  });
  it("el contador no aparece en la portada ni en el índice y cuenta desde 1", () => {
    expect(numeroDeSeccion(0)).toBeNull();
    expect(numeroDeSeccion(1)).toBeNull();
    expect(numeroDeSeccion(2)).toBe(1);
    expect(numeroDeSeccion(5)).toBe(4);
  });
  it("paginaVisible redondea a la página más cercana y se acota", () => {
    expect(paginaVisible(0, 400, 5)).toBe(0);
    expect(paginaVisible(199, 400, 5)).toBe(0);
    expect(paginaVisible(200, 400, 5)).toBe(1);
    expect(paginaVisible(1600, 400, 5)).toBe(4);
    expect(paginaVisible(99999, 400, 5)).toBe(4);
    expect(paginaVisible(-50, 400, 5)).toBe(0);
  });
  it("paginaVisible con medidas inservibles vuelve a la portada", () => {
    expect(paginaVisible(400, 0, 5)).toBe(0);
    expect(paginaVisible(400, Number.NaN, 5)).toBe(0);
    expect(paginaVisible(Number.NaN, 400, 5)).toBe(0);
    expect(paginaVisible(400, 400, 0)).toBe(0);
  });
  it("paginaDelAncla lleva a la sección con ese slug, con o sin «#»", () => {
    const ids = ["entradas", "pastas", "postres"];
    expect(paginaDelAncla("#pastas", ids)).toBe(3);
    expect(paginaDelAncla("postres", ids)).toBe(4);
    expect(paginaDelAncla("#no-existe", ids)).toBeNull();
    expect(paginaDelAncla("", ids)).toBeNull();
    expect(paginaDelAncla("#%E0%A4%A", ids)).toBeNull();
    expect(paginaDelAncla("#caf%C3%A9", ["café"])).toBe(2);
  });
  it("paginaVecina no se sale de los extremos", () => {
    expect(paginaVecina(0, -1, 4)).toBe(0);
    expect(paginaVecina(0, 1, 4)).toBe(1);
    expect(paginaVecina(3, 1, 4)).toBe(3);
    expect(paginaVecina(3, -1, 4)).toBe(2);
  });
});

describe("indicadorDeHoja (riel y degradé de «hay más»)", () => {
  const medir = (alturaTotal: number, alturaVisible: number, desplazamiento: number) =>
    indicadorDeHoja({ alturaTotal, alturaVisible, desplazamiento });

  it("una hoja que entra entera en pantalla no tiene riel ni degradé", () => {
    expect(medir(500, 500, 0)).toMatchObject({ hayRiel: false, hayMasAbajo: false });
    expect(medir(400, 500, 0)).toMatchObject({ hayRiel: false, hayMasAbajo: false });
  });

  it("hasta 8 px de sobra cuenta como redondeo del navegador: sin indicador; con 9 px, sí", () => {
    expect(PX_DE_TOLERANCIA_DEL_INDICADOR).toBe(8);
    expect(medir(508, 500, 0).hayRiel).toBe(false);
    expect(medir(509, 500, 0).hayRiel).toBe(true);
  });

  it("arriba de todo: riel con el pulgar al inicio y degradé; el pulgar es proporcional a lo que se ve", () => {
    const i = medir(1000, 500, 0);
    expect(i).toEqual({ hayRiel: true, hayMasAbajo: true, pulgarInicio: 0, pulgarAlto: 50 });
  });

  it("a mitad de camino el pulgar está a mitad de su recorrido y sigue habiendo más abajo", () => {
    const i = medir(1000, 500, 250);
    expect(i.hayMasAbajo).toBe(true);
    expect(i.pulgarInicio).toBe(25);
    expect(i.pulgarAlto).toBe(50);
  });

  it("al llegar al final el degradé se va, el riel queda y el pulgar toca el fondo", () => {
    const i = medir(1000, 500, 500);
    expect(i).toEqual({ hayRiel: true, hayMasAbajo: false, pulgarInicio: 50, pulgarAlto: 50 });
  });

  it("a 8 px o menos del final ya no hay más por recorrer; a 9 px, sí", () => {
    expect(medir(1000, 500, 492).hayMasAbajo).toBe(false);
    expect(medir(1000, 500, 491).hayMasAbajo).toBe(true);
  });

  it("una hoja larguísima no deja el pulgar más chico que el mínimo", () => {
    const i = medir(100_000, 500, 0);
    expect(i.pulgarAlto).toBe(PORCENTAJE_MINIMO_DEL_PULGAR);
    expect(medir(100_000, 500, 99_500).pulgarInicio).toBeCloseTo(
      100 - PORCENTAJE_MINIMO_DEL_PULGAR,
      9,
    );
  });

  it("un desplazamiento mayor que el recorrido (rebote del navegador) no saca el pulgar del riel", () => {
    const i = medir(1000, 500, 900);
    expect(i.pulgarInicio + i.pulgarAlto).toBeLessThanOrEqual(100);
  });

  it.each([
    [Number.NaN, 500, 0],
    [1000, Number.NaN, 0],
    [1000, 500, Number.NaN],
    [Number.POSITIVE_INFINITY, 500, 0],
    [-1, 500, 0],
    [1000, -5, 0],
    [1000, 500, -3],
    [1000, 0, 0],
  ])("una medida que no se pudo leer (%s, %s, %s) deja todo sin indicador", (a, b, c) => {
    expect(medir(a, b, c)).toEqual({
      hayRiel: false,
      hayMasAbajo: false,
      pulgarInicio: 0,
      pulgarAlto: 100,
    });
  });

  it("para cualquier hoja el pulgar queda dentro del riel y mide lo que corresponde o el mínimo", () => {
    for (let total = 520; total <= 6000; total += 137) {
      for (let desp = 0; desp <= total - 500; desp += 91) {
        const i = medir(total, 500, desp);
        expect(i.pulgarInicio).toBeGreaterThanOrEqual(0);
        expect(i.pulgarInicio + i.pulgarAlto).toBeLessThanOrEqual(100 + 1e-9);
        expect(i.pulgarAlto).toBeGreaterThanOrEqual(PORCENTAJE_MINIMO_DEL_PULGAR);
      }
    }
  });
});
