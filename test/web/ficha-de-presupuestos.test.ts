import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import {
  FICHA_DE_LA_PLANTILLA_DE_PRESUPUESTO,
  FICHA_DE_PRESUPUESTO,
  FICHA_DE_PRESUPUESTOS,
} from "../../src/capacidades/pantallas/ficha-de-presupuestos";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { TEXTOS_DE_PRESUPUESTOS } from "../../src/capacidades/vocabulario/catalogo-presupuestos";

/**
 * Las fichas de Presupuestos no se desfasan de la realidad: sus archivos existen, sus textos están en el catálogo, sus acciones son del módulo y la fila del menú coincide.
 * Previene: un botón con una acción que no existe, un texto sin consumidor o una ruta que se mueve sin que la ficha lo note.
 */
const FICHAS = [
  ["lista", FICHA_DE_PRESUPUESTOS],
  ["presupuesto", FICHA_DE_PRESUPUESTO],
  ["plantilla", FICHA_DE_LA_PLANTILLA_DE_PRESUPUESTO],
] as const;

describe.each(FICHAS)("ficha de Presupuestos «%s»", (_nombre, ficha) => {
  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente del dueño, y cada clave existe", () => {
    for (const b of ficha.botones) expect(Object.keys(ficha.textos)).toContain(b.texto);
    expect(Object.keys(ficha.textos)).toContain(ficha.titulo);
    const entradas: readonly (readonly [
      string,
      Readonly<{ fuente: Readonly<{ decidio: string; donde: string }> }>,
    ])[] = Object.entries(ficha.textos);
    for (const [clave, t] of entradas) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("sus acciones son del módulo presupuestos", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.presupuestos.acciones);
    expect(acciones).toContain(ficha.acceso);
    for (const b of ficha.botones) if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
  });
});

it("la fila del menú es la de la lista", () => {
  const fila = FILAS_DEL_MENU.find((f) => f.tipo === "pantalla" && f.clave === "presupuestos");
  expect(fila).toMatchObject({
    accion: FICHA_DE_PRESUPUESTOS.acceso,
    etiqueta: FICHA_DE_PRESUPUESTOS.titulo,
    href: FICHA_DE_PRESUPUESTOS.rutas[0],
    modulo: "presupuestos",
  });
});

it("toda clave presupuestos. del catálogo la cita alguna ficha", () => {
  const citadas = new Set(FICHAS.flatMap(([, f]) => Object.keys(f.textos)));
  expect(Object.keys(TEXTOS_DE_PRESUPUESTOS).filter((c) => !citadas.has(c))).toEqual([]);
});
