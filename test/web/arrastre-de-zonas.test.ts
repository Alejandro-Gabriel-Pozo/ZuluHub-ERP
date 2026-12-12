import { describe, expect, it } from "vitest";
import type { FilaDeSucursal } from "../../apps/web/ui/plantillas/portal/modelo-de-sucursales-del-portal";
import {
  ALTO_POR_DEFECTO,
  ANCHO_POR_DEFECTO,
  cajaDeLaZona,
  cajaPorDefecto,
  conCajasPorDefecto,
  cambiarTamanoA,
  camposDeLaCaja,
  conFlecha,
  moverA,
  textoDelPorcentaje,
  TAMANO_MINIMO,
  type CajaDeZona,
} from "../../apps/web/ui/plantillas/portal/arrastre-de-zonas";

/**
 * Las cuentas de mover y redimensionar una zona del portal sobre la vista previa: en % de la imagen, nunca fuera de ella, mínimo 5 %, un decimal. Puras. El servidor valida igual al guardar
 * (`test/integracion/portal-web.test.ts`): esto es solo comodidad de la pantalla.
 */
const CAJA: CajaDeZona = { x: 10, y: 20, ancho: 30, alto: 40 };

describe("moverA", () => {
  it("mueve la esquina superior izquierda sin cambiar el tamaño y redondea a un decimal", () => {
    expect(moverA(CAJA, 12.34, 25.06)).toEqual({ x: 12.3, y: 25.1, ancho: 30, alto: 40 });
  });
  it("no sale de la imagen por ningún borde: izquierda + ancho y arriba + alto no pasan de 100", () => {
    expect(moverA(CAJA, -5, -1)).toMatchObject({ x: 0, y: 0 });
    expect(moverA(CAJA, 90, 90)).toMatchObject({ x: 70, y: 60 });
    // Justo en el borde: entra; un poco más, no.
    expect(moverA(CAJA, 70, 60)).toMatchObject({ x: 70, y: 60 });
    expect(moverA(CAJA, 70.1, 60.1)).toMatchObject({ x: 70, y: 60 });
  });
});

describe("cambiarTamanoA", () => {
  it("cambia ancho y alto sin mover la esquina y redondea a un decimal", () => {
    expect(cambiarTamanoA(CAJA, 20.04, 15.06)).toEqual({ x: 10, y: 20, ancho: 20, alto: 15.1 });
  });
  it("mide al menos el mínimo y no pasa del borde de la imagen", () => {
    expect(TAMANO_MINIMO).toBe(5);
    expect(cambiarTamanoA(CAJA, 0, -10)).toMatchObject({ ancho: 5, alto: 5 });
    expect(cambiarTamanoA(CAJA, 4.9, 5.1)).toMatchObject({ ancho: 5, alto: 5.1 });
    expect(cambiarTamanoA(CAJA, 500, 500)).toMatchObject({ ancho: 90, alto: 80 });
  });
});

describe("conFlecha", () => {
  it("una flecha mueve de a 1 % y con paso grande de a 5 %", () => {
    expect(conFlecha(CAJA, 1, 0, 1, false)).toMatchObject({ x: 11, y: 20 });
    expect(conFlecha(CAJA, 0, -1, 5, false)).toMatchObject({ x: 10, y: 15 });
    expect(conFlecha(CAJA, -1, 1, 1, false)).toMatchObject({ x: 9, y: 21 });
  });
  it("con Alt cambia el tamaño y deja la esquina donde estaba", () => {
    expect(conFlecha(CAJA, 1, 0, 1, true)).toEqual({ x: 10, y: 20, ancho: 31, alto: 40 });
    expect(conFlecha(CAJA, 0, -1, 5, true)).toEqual({ x: 10, y: 20, ancho: 30, alto: 35 });
  });
  it("en el borde se queda: no sale de la imagen ni baja del mínimo", () => {
    expect(conFlecha({ x: 0, y: 0, ancho: 5, alto: 5 }, -1, -1, 5, false)).toMatchObject({
      x: 0,
      y: 0,
    });
    expect(conFlecha({ x: 0, y: 0, ancho: 5, alto: 5 }, -1, -1, 5, true)).toMatchObject({
      ancho: 5,
      alto: 5,
    });
    expect(conFlecha({ x: 70, y: 60, ancho: 30, alto: 40 }, 1, 1, 5, false)).toMatchObject({
      x: 70,
      y: 60,
    });
    expect(conFlecha({ x: 70, y: 60, ancho: 30, alto: 40 }, 1, 1, 5, true)).toMatchObject({
      ancho: 30,
      alto: 40,
    });
  });
});

describe("el texto de los campos", () => {
  it("el porcentaje se escribe con coma y sin ceros de más", () => {
    expect(textoDelPorcentaje(10.5)).toBe("10,5");
    expect(textoDelPorcentaje(40)).toBe("40");
    expect(camposDeLaCaja({ x: 10.5, y: 0, ancho: 30, alto: 40.1 })).toEqual({
      zonaX: "10,5",
      zonaY: "0",
      zonaAncho: "30",
      zonaAlto: "40,1",
    });
  });
  it("lo que dibuja la vista previa (con punto) vuelve a ser número; lo que no es número no es zona", () => {
    const z = { sucursalId: "s", nombre: "n", pisada: false } as const;
    expect(
      cajaDeLaZona({ ...z, izquierda: "10.50", arriba: "20.00", ancho: "30.25", alto: "40.00" }),
    ).toEqual({ x: 10.5, y: 20, ancho: 30.25, alto: 40 });
    expect(
      cajaDeLaZona({ ...z, izquierda: "x", arriba: "20", ancho: "30", alto: "40" }),
    ).toBeNull();
  });
});

const GRILLA: readonly (readonly [number, number])[] = [
  [3, 3],
  [34, 3],
  [65, 3],
  [3, 27],
  [34, 27],
  [65, 27],
  [3, 51],
  [34, 51],
  [65, 51],
  [3, 75],
  [34, 75],
  [65, 75],
];
const lugar = (i: number): CajaDeZona => ({
  x: GRILLA[i]?.[0] ?? -1,
  y: GRILLA[i]?.[1] ?? -1,
  ancho: ANCHO_POR_DEFECTO,
  alto: ALTO_POR_DEFECTO,
});

describe("cajaPorDefecto", () => {
  it("mide 30 % × 22 % y empieza arriba a la izquierda", () => {
    expect([ANCHO_POR_DEFECTO, ALTO_POR_DEFECTO]).toEqual([30, 22]);
    expect(cajaPorDefecto([])).toEqual({ x: 3, y: 3, ancho: 30, alto: 22 });
  });
  it("sigue la grilla de 3 columnas × 4 filas en orden y cabe entera en la imagen", () => {
    const puestas: CajaDeZona[] = [];
    for (let i = 0; i < 12; i++) {
      const caja = cajaPorDefecto(puestas);
      expect(caja).toEqual(lugar(i));
      expect(caja.x + caja.ancho).toBeLessThanOrEqual(100);
      expect(caja.y + caja.alto).toBeLessThanOrEqual(100);
      puestas.push(caja);
    }
  });
  it("salta los lugares que pisa otra zona, aunque esté en cualquier parte, y deja pasar a las que solo se tocan", () => {
    // Una zona grande tapa los dos primeros lugares de arriba (hasta x = 60): el primero libre es el tercero.
    expect(cajaPorDefecto([{ x: 0, y: 0, ancho: 60, alto: 20 }])).toEqual(lugar(2));
    // Una zona que solo toca el borde del primer lugar (x = 33) no lo ocupa.
    expect(cajaPorDefecto([{ x: 33, y: 3, ancho: 1, alto: 22 }])).toEqual(lugar(0));
    // Una que lo pisa un poco (x = 32,9) sí.
    expect(cajaPorDefecto([{ x: 32.9, y: 3, ancho: 1, alto: 22 }])).toEqual(lugar(1));
  });
  it("con la grilla llena toma el lugar que sigue en vuelta (se pisan y solo se marcan)", () => {
    const llena = Array.from({ length: 12 }, (_, i) => lugar(i));
    expect(cajaPorDefecto(llena)).toEqual(lugar(0));
    expect(cajaPorDefecto([...llena, lugar(0)])).toEqual(lugar(1));
    expect(cajaPorDefecto([...llena, lugar(0), lugar(1)])).toEqual(lugar(2));
  });
});

const fila = (id: string, zona: [string, string, string, string] | null, enLinea = true) =>
  ({
    sucursalId: id,
    nombre: id,
    enLinea,
    tarjetaVisible: true,
    tarjetaNombre: "",
    tarjetaTelefono: "",
    tarjetaFoto: "",
    zonaId: zona === null ? null : `z-${id}`,
    zonaVisible: true,
    zonaX: zona?.[0] ?? "",
    zonaY: zona?.[1] ?? "",
    zonaAncho: zona?.[2] ?? "",
    zonaAlto: zona?.[3] ?? "",
    subir: "",
    bajar: "",
  }) satisfies FilaDeSucursal;
const cajaDe = (f: FilaDeSucursal | undefined) =>
  f === undefined
    ? null
    : cajaDeLaZona({
        sucursalId: f.sucursalId,
        nombre: f.nombre,
        izquierda: f.zonaX.replace(",", "."),
        arriba: f.zonaY.replace(",", "."),
        ancho: f.zonaAncho.replace(",", "."),
        alto: f.zonaAlto.replace(",", "."),
        pisada: false,
      });

describe("conCajasPorDefecto", () => {
  it("le da su caja a cada sucursal en línea sin zona, una tras otra sin pisarse, y no toca a las que ya tienen", () => {
    const filas = [
      fila("a", ["6", "8", "30", "24"]),
      fila("b", null),
      fila("c", null),
      fila("d", null),
    ];
    const r = conCajasPorDefecto(filas);
    expect(r[0]).toBe(filas[0]);
    const cajas = r.map(cajaDe);
    expect(cajas[1]).toEqual({ x: 65, y: 3, ancho: 30, alto: 22 });
    expect(cajas[2]).toEqual({ x: 65, y: 27, ancho: 30, alto: 22 });
    expect(cajas[3]).toEqual({ x: 3, y: 51, ancho: 30, alto: 22 });
    // Las zonas escritas con coma ocupan lugar igual que las guardadas.
    const coma = conCajasPorDefecto([fila("a", ["6,5", "8", "30", "24"]), fila("b", null)]);
    expect(cajaDe(coma[1])).toEqual({ x: 65, y: 3, ancho: 30, alto: 22 });
  });
  it("es determinista: la misma lista da siempre las mismas cajas, y escribirlas no las mueve", () => {
    const filas = [fila("a", null), fila("b", null), fila("c", null)];
    const una = conCajasPorDefecto(filas);
    expect(conCajasPorDefecto(filas)).toEqual(una);
    expect(conCajasPorDefecto(una)).toEqual(una);
  });
  it("una sucursal fuera de línea, o con algo escrito, no recibe caja (y la fuera de línea no ocupa lugar)", () => {
    const parcial = fila("p", null);
    const r = conCajasPorDefecto([
      fila("fuera", ["3", "3", "30", "22"], false),
      fila("sin", null, false),
      { ...parcial, zonaX: "10" },
      fila("nueva", null),
    ]);
    expect(r[1]).toMatchObject({ zonaX: "", zonaY: "", zonaAncho: "", zonaAlto: "" });
    expect(r[2]).toMatchObject({ zonaX: "10", zonaY: "" });
    // La zona de la sucursal fuera de línea no cuenta: el primer lugar está libre.
    expect(cajaDe(r[3])).toEqual({ x: 3, y: 3, ancho: 30, alto: 22 });
  });
  it("una zona oculta o ya guardada conserva su lugar; con 13 sucursales sin zona las últimas se pisan pero todas tienen caja", () => {
    const oculta = { ...fila("o", ["3", "3", "30", "22"]), zonaVisible: false };
    const r = conCajasPorDefecto([oculta, fila("n", null)]);
    expect(r[0]).toBe(oculta);
    expect(cajaDe(r[1])).toEqual({ x: 34, y: 3, ancho: 30, alto: 22 });
    const trece = conCajasPorDefecto(Array.from({ length: 13 }, (_, i) => fila(`s${i}`, null)));
    expect(trece.map(cajaDe)).toEqual([
      ...Array.from({ length: 12 }, (_, i) => lugar(i)),
      lugar(0),
    ]);
  });
});
