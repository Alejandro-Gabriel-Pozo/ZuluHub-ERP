import { describe, expect, it } from "vitest";
import {
  cajaDeLaZona,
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
