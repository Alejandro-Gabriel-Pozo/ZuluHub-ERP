import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../propiedades/configuracion";
import { medidasDelSalon } from "../../src/composicion/mesas-web";
import { huellaDeMesa } from "../../src/modulos/salon/dominio/celdas";
import type { FormaDeMesa, TamanoDeMesa } from "../../src/modulos/salon/dominio/mesa";
import {
  GIROS,
  girarLaCasilla,
  giroDeLaLectura,
  type Casilla,
  type Giro,
} from "../../apps/web/ui/plantillas/salon/modelo-de-orientacion";
import { girarElPlano } from "../../apps/web/ui/plantillas/salon/modelo-del-plano";
import {
  armarElMapa,
  type MesaDelMapaDeLaPantalla,
} from "../../apps/web/ui/plantillas/salon/modelo-del-mapa";
import {
  guardarLaOrientacion,
  leerLaOrientacion,
} from "../../apps/web/ui/plantillas/salon/orientacion-guardada";

/**
 * La orientación del plano del salón (etapa 1 del plano vivo): el giro de 90° en 90° sobre la cuadrícula de 14 × 9, el plano que dibuja las mesas del mapa con su estado, y el recuerdo en el dispositivo.
 * Previene: un giro que saca una mesa de la cuadrícula o encima una sobre otra, una orientación guardada adulterada que rompe la pantalla, una mesa que desaparece del salón y un estado inventado («pidió la cuenta»).
 */
const medidas = medidasDelSalon();
const { columnas, filas } = medidas;

/** Una mesa válida cualquiera: su forma, su tamaño y una esquina tal que entra entera en la cuadrícula. */
const casillaEnLaCuadricula = fc
  .record({
    forma: fc.constantFrom<FormaDeMesa>("REDONDA", "CUADRADA", "LARGA"),
    tamano: fc.constantFrom<TamanoDeMesa>("CHICA", "MEDIANA", "GRANDE"),
    x: fc.nat(),
    y: fc.nat(),
  })
  .map(({ forma, tamano, x, y }): Casilla => {
    const { ancho, alto } = huellaDeMesa(forma, tamano);
    return {
      columna: 1 + (x % (columnas - ancho + 1)),
      fila: 1 + (y % (filas - alto + 1)),
      ancho,
      alto,
    };
  });

const cruzan = (a: Casilla, b: Casilla): boolean =>
  a.columna < b.columna + b.ancho &&
  b.columna < a.columna + a.ancho &&
  a.fila < b.fila + b.alto &&
  b.fila < a.fila + a.alto;

const girarVarias = (c: Casilla, veces: number): Casilla => {
  let actual = c;
  let c2 = columnas;
  let f2 = filas;
  for (let i = 0; i < veces; i++) {
    actual = girarLaCasilla(actual, c2, f2, 90);
    [c2, f2] = [f2, c2];
  }
  return actual;
};

describe("giro de una casilla", () => {
  it("cuatro giros de 90° vuelven al origen (round-trip)", () => {
    fc.assert(
      fc.property(casillaEnLaCuadricula, (c) => {
        expect(girarVarias(c, 4)).toEqual(c);
      }),
    );
  });

  it("dos giros de 90° son el de 180° y tres el de 270°", () => {
    fc.assert(
      fc.property(casillaEnLaCuadricula, (c) => {
        expect(girarVarias(c, 2)).toEqual(girarLaCasilla(c, columnas, filas, 180));
        expect(girarVarias(c, 3)).toEqual(girarLaCasilla(c, columnas, filas, 270));
      }),
    );
  });

  it("una mesa dentro de la cuadrícula sigue dentro con cada orientación (también en el borde)", () => {
    fc.assert(
      fc.property(casillaEnLaCuadricula, fc.constantFrom(...GIROS), (c, giro) => {
        const alLado = giro === 90 || giro === 270;
        const C = alLado ? filas : columnas;
        const F = alLado ? columnas : filas;
        const g = girarLaCasilla(c, columnas, filas, giro);
        expect(g.columna).toBeGreaterThanOrEqual(1);
        expect(g.fila).toBeGreaterThanOrEqual(1);
        expect(g.columna + g.ancho - 1).toBeLessThanOrEqual(C);
        expect(g.fila + g.alto - 1).toBeLessThanOrEqual(F);
        expect(g.ancho * g.alto).toBe(c.ancho * c.alto);
      }),
    );
  });

  it("dos mesas que no se pisaban siguen sin pisarse con cada orientación", () => {
    fc.assert(
      fc.property(
        casillaEnLaCuadricula,
        casillaEnLaCuadricula,
        fc.constantFrom(...GIROS),
        (a, b, giro) => {
          fc.pre(!cruzan(a, b));
          expect(
            cruzan(
              girarLaCasilla(a, columnas, filas, giro),
              girarLaCasilla(b, columnas, filas, giro),
            ),
          ).toBe(false);
        },
      ),
    );
  });

  it("casos fijos: la esquina de arriba a la izquierda va a donde se espera en cada orientación", () => {
    const c: Casilla = { columna: 1, fila: 1, ancho: 2, alto: 2 };
    expect(girarLaCasilla(c, 14, 9, 0)).toEqual(c);
    expect(girarLaCasilla(c, 14, 9, 90)).toEqual({ columna: 8, fila: 1, ancho: 2, alto: 2 });
    expect(girarLaCasilla(c, 14, 9, 180)).toEqual({ columna: 13, fila: 8, ancho: 2, alto: 2 });
    expect(girarLaCasilla(c, 14, 9, 270)).toEqual({ columna: 1, fila: 13, ancho: 2, alto: 2 });
    // Una larga (4 × 2) acostada pasa a parada (2 × 4) con 90° y 270°.
    const larga: Casilla = { columna: 1, fila: 7, ancho: 4, alto: 2 };
    expect(girarLaCasilla(larga, 14, 9, 90)).toEqual({ columna: 2, fila: 1, ancho: 2, alto: 4 });
  });
});

describe("giro de la lectura", () => {
  it("solo los cuatro giros de la lista cerrada; todo lo demás (texto, vacío, otro número, NaN, nulo) es 0", () => {
    for (const g of GIROS) expect(giroDeLaLectura(g)).toBe(g);
    for (const crudo of ["90", "", 45, 360, -90, Number.NaN, null, undefined, {}, [90], true]) {
      expect(giroDeLaLectura(crudo)).toBe(0);
    }
  });
});

const mesa = (
  extra: Partial<MesaDelMapaDeLaPantalla> & { numero: number },
): MesaDelMapaDeLaPantalla => ({
  mesaId: `00000000-0000-4000-8000-0000000000${String(extra.numero).padStart(2, "0")}`,
  estado: "LIBRE",
  forma: "REDONDA",
  tamano: "CHICA",
  columna: 1,
  fila: 1,
  ...extra,
});

describe("el plano del salón", () => {
  const mesas = [
    mesa({ numero: 1, columna: 1, fila: 1, estado: "LIBRE" }),
    mesa({ numero: 2, columna: 4, fila: 1, estado: "EN_PEDIDO" }),
    mesa({ numero: 3, columna: 7, fila: 1, estado: "OCUPADA", forma: "LARGA" }),
    mesa({ numero: 4, columna: 13, fila: 8, estado: "UNIDA", unidaAMesa: 3 }),
  ];

  it("dibuja cada mesa en su casilla con su estado, y lo dice con texto para el lector de pantalla", () => {
    const vivo = armarElMapa({}, mesas, null, medidas).plano;
    expect(vivo?.plano.columnas).toBe(14);
    expect(vivo?.plano.filas).toBe(9);
    expect(vivo?.plano.mesas.map((m) => [m.numero, m.estado, m.nombre, m.href])).toEqual(
      mesas.map((m, i) => [
        String(m.numero),
        m.estado,
        ["Mesa 1, Libre", "Mesa 2, En pedido", "Mesa 3, Ocupada", "Mesa 4, Unida a la mesa 3"][i],
        `/salon/cuenta/${m.mesaId}`,
      ]),
    );
  });

  it("no inventa estados: la leyenda tiene solo Libre, En pedido y Ocupada; uno desconocido se dibuja neutro y sin rótulo", () => {
    const vivo = armarElMapa(
      {},
      [mesa({ numero: 9, estado: "PIDIO_LA_CUENTA" })],
      null,
      medidas,
    ).plano;
    expect(vivo?.leyenda.map((l) => l.texto)).toEqual(["Libre", "En pedido", "Ocupada"]);
    expect(vivo?.plano.mesas[0]).toMatchObject({ estado: null, nombre: "Mesa 9" });
  });

  it("las cuatro orientaciones salen en la lista cerrada, con su texto", () => {
    const vivo = armarElMapa({}, mesas, null, medidas).plano;
    expect(vivo?.rotuloDeOrientacion).toBe("Orientación");
    expect(vivo?.orientaciones).toEqual([
      { giro: 0, texto: "Desde abajo" },
      { giro: 90, texto: "Desde la izquierda" },
      { giro: 180, texto: "Desde arriba" },
      { giro: 270, texto: "Desde la derecha" },
    ]);
  });

  it("una mesa que no se puede ubicar no se dibuja en el plano pero NUNCA se pierde: sigue en las tarjetas", () => {
    const raras = [
      mesa({ numero: 1 }),
      mesa({ numero: 2, forma: "OVAL" }),
      mesa({ numero: 3, tamano: "ENORME" }),
      mesa({ numero: 4, columna: 14 }), // la chica mide 2 de ancho: no entra
      mesa({ numero: 5, fila: 9 }),
      mesa({ numero: 6, columna: 0 }),
      mesa({ numero: 7, columna: 1.5 }),
      mesa({ numero: 8, columna: Number.NaN }),
      { mesaId: "sin-posicion", numero: 9, estado: "LIBRE" },
    ];
    const mapa = armarElMapa({}, raras, null, medidas);
    expect(mapa.plano?.plano.mesas.map((m) => m.numero)).toEqual(["1"]);
    expect(mapa.filas.map((f) => f.titulo)).toEqual(raras.map((m) => `Mesa ${String(m.numero)}`));
  });

  it("sin las medidas del salón no hay plano y las tarjetas salen como siempre", () => {
    const mapa = armarElMapa({}, mesas, null);
    expect(mapa.plano).toBeNull();
    expect(mapa.filas).toHaveLength(4);
  });

  it("girar el plano conserva las mesas, sus estados y sus enlaces, y no mueve el número (el texto no gira)", () => {
    const plano = armarElMapa({}, mesas, null, medidas).plano?.plano;
    if (plano === undefined) throw new Error("plano");
    for (const giro of GIROS) {
      const girado = girarElPlano(plano, giro);
      expect(girado.mesas.map((m) => [m.clave, m.numero, m.estado, m.href, m.nombre])).toEqual(
        plano.mesas.map((m) => [m.clave, m.numero, m.estado, m.href, m.nombre]),
      );
      const alLado = giro === 90 || giro === 270;
      expect([girado.columnas, girado.filas]).toEqual(alLado ? [9, 14] : [14, 9]);
      for (const m of girado.mesas) {
        expect(m.izquierda + m.ancho).toBeLessThanOrEqual(100 + 1e-9);
        expect(m.arriba + m.alto).toBeLessThanOrEqual(100 + 1e-9);
      }
    }
  });

  it("girar el plano cuatro veces lo deja como estaba", () => {
    const plano = armarElMapa({}, mesas, null, medidas).plano?.plano;
    if (plano === undefined) throw new Error("plano");
    let actual = plano;
    for (let i = 0; i < 4; i++) actual = girarElPlano(actual, 90);
    expect(actual.columnas).toBe(14);
    expect(actual.mesas.map((m) => m.casilla)).toEqual(plano.mesas.map((m) => m.casilla));
  });
});

describe("la orientación guardada en el dispositivo", () => {
  it("sin almacenamiento (como en Node o en una ventana privada) anda igual: se lee 0 y guardar no rompe", () => {
    expect(leerLaOrientacion()).toBe(0);
    expect(() => {
      guardarLaOrientacion(90 satisfies Giro);
    }).not.toThrow();
  });
});
