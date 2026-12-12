import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../propiedades/configuracion";
import { medidasDelSalon } from "../../src/composicion/mesas-web";
import {
  agregar,
  alargar,
  analizar,
  armarElEditor,
  cambiosParaGuardar,
  firmaDelPlano,
  girar,
  hayCambios,
  mover,
  numeroLibre,
  quitar,
  renumerar,
  sePuedeGirar,
  type EstadoDelEditor,
  type PlanoParaElEditor,
} from "../../apps/web/ui/plantillas/salon/modelo-del-editor";
import { OPCIONES, type Opcion } from "../../apps/web/ui/plantillas/salon/opciones-del-editor";

/**
 * El modelo del editor «Armar el salón»: lo nuevo lleva su id, lo guardado su versión, nada sale de la cuadrícula de 14 × 9, las mesas no se giran ni cambian de tamaño, la mesa con cuenta abierta no se toca, lo que se pisa o se
 * repite se marca, y el pedido de guardado trae solo lo que cambió. Previene: un pedido que repite lo que no cambió, un editor que deja salir una figura del salón y una mesa con cuenta abierta que se mueve.
 */
const medidas = medidasDelSalon();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const opcion = (id: string): Opcion => OPCIONES.find((o) => o.id === id) as Opcion;

const PLANO: PlanoParaElEditor = {
  mesas: [
    {
      id: ID(1),
      numero: 1,
      forma: "REDONDA",
      tamano: "CHICA",
      columna: 1,
      fila: 1,
      version: 3,
      estado: "LIBRE",
      conCuenta: false,
    },
    {
      id: ID(2),
      numero: 2,
      forma: "CUADRADA",
      tamano: "CHICA",
      columna: 5,
      fila: 1,
      version: 1,
      estado: "OCUPADA",
      conCuenta: true,
    },
    {
      id: ID(3),
      numero: 3,
      forma: "REDONDA",
      tamano: "ENORME",
      columna: 9,
      fila: 1,
      version: 1,
      estado: "LIBRE",
      conCuenta: false,
    },
  ],
  figuras: [{ id: ID(10), tipo: "BARRA", columna: 1, fila: 8, ancho: 5, alto: 2, version: 2 }],
};
const base = (): EstadoDelEditor => armarElEditor(PLANO, medidas);

describe("armarElEditor", () => {
  it("dibuja lo guardado con las medidas del servidor; una mesa que las medidas no conocen no se dibuja ni se toca", () => {
    const e = base();
    expect(e.elementos.map((x) => [x.clave, x.clase, x.ancho, x.alto])).toEqual([
      [ID(10), "FIGURA", 5, 2],
      [ID(1), "MESA", 2, 2],
      [ID(2), "MESA", 2, 2],
    ]);
    expect(e.quitados).toEqual([]);
    expect(hayCambios(e, e)).toBe(false);
  });
});

describe("agregar", () => {
  it("pone la figura en el primer lugar libre, con su id; la mesa toma el menor número libre; una mesa nueva sin versión", () => {
    const r = agregar(base(), opcion("MESA_LARGA"), medidas, ID(99));
    const nueva = r?.estado.elementos.find((x) => x.clave === ID(99));
    expect(nueva).toMatchObject({
      clase: "MESA",
      tipo: "LARGA",
      tamano: "MEDIANA",
      ancho: 4,
      alto: 2,
      numero: 4,
      version: null,
    });
    expect(
      nueva &&
        base().elementos.some(
          (x) =>
            x.columna < nueva.columna + nueva.ancho &&
            nueva.columna < x.columna + x.ancho &&
            x.fila < nueva.fila + nueva.alto &&
            nueva.fila < x.fila + x.alto,
        ),
    ).toBe(false);
  });

  it("sin lugar no agrega nada", () => {
    let e = base();
    for (let i = 0; i < 100; i++) {
      const r = agregar(e, opcion("PARED"), medidas, ID(100 + i));
      if (r === null) {
        expect(i).toBeGreaterThan(5);
        return;
      }
      e = r.estado;
    }
    expect.unreachable("el plano no se llena");
  });

  it("el menor número libre salta los usados", () => {
    // La mesa 3 no se dibuja (tamaño que las medidas no conocen) pero su número sigue siendo suyo.
    expect(numeroLibre(base().elementos, base().reservados)).toBe(4);
    expect(base().reservados).toEqual([3]);
    expect(analizar(renumerar(base(), ID(1), 3)).repetidos.has(ID(1))).toBe(true);
  });
});

describe("mover, girar, alargar, renumerar y quitar", () => {
  it("mover no saca nada de la cuadrícula (propiedad)", () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -50, max: 50 }), (c, f) => {
        const e = mover(base(), ID(10), c, f, medidas).elementos.find((x) => x.clave === ID(10));
        expect(e).toBeDefined();
        if (!e) return;
        expect(e.columna).toBeGreaterThanOrEqual(1);
        expect(e.fila).toBeGreaterThanOrEqual(1);
        expect(e.columna + e.ancho - 1).toBeLessThanOrEqual(medidas.columnas);
        expect(e.fila + e.alto - 1).toBeLessThanOrEqual(medidas.filas);
      }),
    );
  });

  it("la mesa con cuenta abierta no se mueve, no se renumera, no se quita", () => {
    const e = base();
    expect(mover(e, ID(2), 10, 5, medidas)).toEqual(e);
    expect(renumerar(e, ID(2), 50)).toEqual(e);
    expect(quitar(e, ID(2))).toEqual(e);
  });

  it("girar intercambia ancho y alto de las figuras no cuadradas; las mesas no giran; cuatro giros vuelven al origen", () => {
    const e = base();
    const girada = girar(e, ID(10), medidas).elementos.find((x) => x.clave === ID(10));
    expect([girada?.ancho, girada?.alto]).toEqual([2, 5]);
    const dosVeces = girar(girar(e, ID(10), medidas), ID(10), medidas).elementos.find(
      (x) => x.clave === ID(10),
    );
    expect([dosVeces?.ancho, dosVeces?.alto]).toEqual([5, 2]);
    expect(sePuedeGirar(e.elementos.find((x) => x.clave === ID(1)) as never)).toBe(false);
    expect(girar(e, ID(1), medidas)).toEqual(e);
  });

  it("alargar y acortar solo la barra y la pared, dentro de su mínimo, su máximo y la cuadrícula", () => {
    let e = base();
    e = alargar(e, ID(10), 1, medidas);
    expect(e.elementos.find((x) => x.clave === ID(10))?.ancho).toBe(6);
    for (let i = 0; i < 20; i++) e = alargar(e, ID(10), -1, medidas);
    expect(e.elementos.find((x) => x.clave === ID(10))?.ancho).toBe(2);
    for (let i = 0; i < 20; i++) e = alargar(e, ID(10), 1, medidas);
    expect(e.elementos.find((x) => x.clave === ID(10))?.ancho).toBe(12);
    expect(alargar(base(), ID(1), 1, medidas)).toEqual(base());
  });

  it("renumerar acepta de 1 a 99 enteros y nada más", () => {
    for (const n of [0, 100, 1.5, Number.NaN, -3])
      expect(renumerar(base(), ID(1), n)).toEqual(base());
    expect(renumerar(base(), ID(1), 99).elementos.find((x) => x.clave === ID(1))?.numero).toBe(99);
  });

  it("quitar lo guardado lo anota con su versión; quitar lo nuevo no anota nada", () => {
    expect(quitar(base(), ID(1)).quitados).toEqual([{ clase: "MESA", id: ID(1), version: 3 }]);
    const r = agregar(base(), opcion("COLUMNA"), medidas, ID(77));
    expect(r && quitar(r.estado, ID(77)).quitados).toEqual([]);
  });
});

describe("analizar", () => {
  it("marca lo que se pisa y los números repetidos", () => {
    let e = mover(base(), ID(1), 1, 8, medidas); // la mesa 1 sobre la barra
    expect([...analizar(e).superpuestos].sort()).toEqual([ID(1), ID(10)].sort());
    e = renumerar(mover(base(), ID(1), 1, 3, medidas), ID(1), 2);
    expect([...analizar(e).repetidos].sort()).toEqual([ID(1), ID(2)].sort());
    expect(analizar(base()).superpuestos.size).toBe(0);
  });
});

describe("cambiosParaGuardar", () => {
  it("sin tocar nada no hay nada que mandar", () => {
    expect(cambiosParaGuardar(base(), base())).toEqual([]);
  });

  it("manda lo nuevo con su id, lo cambiado con su versión y lo quitado con la suya; lo que no cambió no viaja", () => {
    let e = base();
    e = mover(e, ID(1), 1, 4, medidas);
    e = quitar(e, ID(10));
    const nueva = agregar(e, opcion("MESA_REDONDA"), medidas, ID(50));
    const bar = agregar(nueva?.estado ?? e, opcion("BARRA"), medidas, ID(51));
    const cambios = cambiosParaGuardar(base(), bar?.estado ?? e);
    expect(cambios).toEqual([
      { accion: "CAMBIAR_MESA", mesaId: ID(1), versionEsperada: 3, numero: 1, columna: 1, fila: 4 },
      {
        accion: "CREAR_MESA",
        mesaId: ID(50),
        numero: 4,
        forma: "REDONDA",
        tamano: "CHICA",
        columna: expect.any(Number) as number,
        fila: expect.any(Number) as number,
      },
      {
        accion: "CREAR",
        figuraId: ID(51),
        tipo: "BARRA",
        columna: expect.any(Number) as number,
        fila: expect.any(Number) as number,
        ancho: 5,
        alto: 2,
      },
      { accion: "QUITAR", figuraId: ID(10), versionEsperada: 2 },
    ]);
  });

  it("la firma del plano cambia con las versiones", () => {
    const otra = {
      ...PLANO,
      figuras: [{ ...(PLANO.figuras[0] as (typeof PLANO.figuras)[number]), version: 3 }],
    };
    expect(firmaDelPlano(otra)).not.toBe(firmaDelPlano(PLANO));
  });
});
