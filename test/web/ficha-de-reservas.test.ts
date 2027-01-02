import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_ARMADOS, FICHA_DE_CAMAS } from "../../src/capacidades/pantallas/ficha-de-armados";
import { FICHA_DE_CALENDARIO } from "../../src/capacidades/pantallas/ficha-de-calendario";
import { FICHA_DE_CARGAR_RESERVA } from "../../src/capacidades/pantallas/ficha-de-cargar-reserva";
import { FICHA_DE_RESERVA } from "../../src/capacidades/pantallas/ficha-de-reserva";
import {
  FICHA_DE_BLOQUEOS,
  FICHA_DE_HABITACIONES,
  FICHA_DE_TIPOS_DE_HABITACION,
} from "../../src/capacidades/pantallas/ficha-de-reservas";
import { FICHA_DE_COBRO_DE_ESTADIA } from "../../src/capacidades/pantallas/ficha-de-cobro-de-estadia";
import { FICHA_DE_CUENTA_DE_ESTADIA } from "../../src/capacidades/pantallas/ficha-de-cuenta-de-estadia";
import { FICHA_DE_CORTESIAS } from "../../src/capacidades/pantallas/ficha-de-cortesias";
import { FICHA_DE_POLITICA_DE_CANCELACION } from "../../src/capacidades/pantallas/ficha-de-politica-de-cancelacion";
import { FICHA_DE_CUENTAS_ABIERTAS } from "../../src/capacidades/pantallas/ficha-de-cuentas-abiertas";
import { FICHA_DE_SIN_PRECIO } from "../../src/capacidades/pantallas/ficha-de-sin-precio";
import { FICHA_DE_GRUPOS_DE_SUCURSALES } from "../../src/capacidades/pantallas/ficha-de-grupos-de-sucursales";
import { FICHA_DE_TARIFAS } from "../../src/capacidades/pantallas/ficha-de-tarifas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { TEXTOS_DE_RESERVAS } from "../../src/capacidades/vocabulario/catalogo-reservas";

/**
 * Las fichas de «Tipos de habitación», «Habitaciones», «Bloqueos», «Armados», «Camas», «Calendario» y «Cargar reserva» no se desfasan de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente del dueño, sus acciones están
 * declaradas en el módulo `reservas` y la fila del menú coincide (acceso, rótulo y ruta). Además, toda clave `reservas.` del catálogo la cita alguna de las fichas (su uso es `DE_FICHA`).
 * Previene: un botón con una acción que no existe, un texto sin fuente o sin consumidor, o una ruta que se mueve sin que la ficha lo note.
 */
const FICHAS = [
  ["tipos-de-habitacion", FICHA_DE_TIPOS_DE_HABITACION],
  ["habitaciones", FICHA_DE_HABITACIONES],
  ["bloqueos", FICHA_DE_BLOQUEOS],
  ["armados", FICHA_DE_ARMADOS],
  ["camas", FICHA_DE_CAMAS],
  ["calendario", FICHA_DE_CALENDARIO],
  ["cargar-reserva", FICHA_DE_CARGAR_RESERVA],
  ["tarifas", FICHA_DE_TARIFAS],
  ["cortesias", FICHA_DE_CORTESIAS],
  ["sin-precio", FICHA_DE_SIN_PRECIO],
  ["politica-de-cancelacion", FICHA_DE_POLITICA_DE_CANCELACION],
] as const;

describe.each(FICHAS)("ficha de la pantalla «%s»", (claveDeFila, ficha) => {
  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto que usa está declarado con usos y fuente del dueño, y cada clave existe", () => {
    const claves = [ficha.titulo, ...ficha.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(ficha.textos)).toContain(clave);
    const entradas: readonly (readonly [
      string,
      Readonly<{ usos: readonly string[]; fuente: Readonly<{ decidio: string; donde: string }> }>,
    ])[] = Object.entries(ficha.textos);
    for (const [clave, t] of entradas) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.decidio).not.toMatch(/orquestador/i);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("sus acciones existen en el módulo reservas y el acceso es el de la fila del menú", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.reservas.acciones);
    expect(acciones).toContain(ficha.acceso);
    for (const b of ficha.botones) if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    const fila = FILAS_DEL_MENU.find((f) => f.tipo === "pantalla" && f.clave === claveDeFila);
    expect(fila).toMatchObject({
      accion: ficha.acceso,
      etiqueta: ficha.titulo,
      href: ficha.rutas[0],
      modulo: "reservas",
    });
  });
});

// «Reserva» no tiene fila de menú: se llega desde «Ver reserva» en la ventana del Calendario (DEC-RES-046). Se comprueba todo lo demás igual.
describe("ficha de la pantalla «reserva»", () => {
  const ficha = FICHA_DE_RESERVA;

  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto que usa está declarado con usos y fuente del dueño, y cada clave existe", () => {
    const claves = [ficha.titulo, ...ficha.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(ficha.textos)).toContain(clave);
    const entradas: readonly (readonly [
      string,
      Readonly<{ usos: readonly string[]; fuente: Readonly<{ decidio: string; donde: string }> }>,
    ])[] = Object.entries(ficha.textos);
    for (const [clave, t] of entradas) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.decidio).not.toMatch(/orquestador/i);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("sus acciones existen en el módulo reservas, cada botón envía la acción de su permiso y no hay fila de menú", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.reservas.acciones);
    expect(acciones).toContain(ficha.acceso);
    for (const b of ficha.botones) if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    // DEC-RES-049: «Editar», «Cambiar producto» y «Vincular cliente» envían `estadias.editar` (como «Crear cliente…»); «Reprogramar», `estadias.reprogramar`.
    // El precio de una noche: «Editar» y «Quitar» ajustan; «Copiar» y «Poner precio» pactan.
    expect(ficha.botones.map((b) => ("envia" in b.hace ? b.hace.envia : null)).sort()).toEqual([
      "estadias.ajustar_precio",
      "estadias.ajustar_precio",
      "estadias.cancelar",
      "estadias.dar_cortesia",
      "estadias.deshacer",
      "estadias.editar",
      "estadias.editar",
      "estadias.editar",
      "estadias.editar",
      "estadias.marcar_no_show",
      "estadias.pactar_precio",
      "estadias.pactar_precio",
      "estadias.registrar_entrada",
      "estadias.registrar_salida",
      "estadias.reprogramar",
    ]);
    const hrefs: string[] = FILAS_DEL_MENU.flatMap((f) => (f.tipo === "pantalla" ? [f.href] : []));
    expect(hrefs).not.toContain(ficha.rutas[0]);
  });
});

describe("textos de Reservas", () => {
  it("toda clave reservas. del catálogo la cita alguna de las fichas", () => {
    const citadas = new Set(
      [
        ...FICHAS.map(([, f]) => f),
        FICHA_DE_RESERVA,
        FICHA_DE_CUENTA_DE_ESTADIA,
        FICHA_DE_COBRO_DE_ESTADIA,
        FICHA_DE_CUENTAS_ABIERTAS,
        FICHA_DE_GRUPOS_DE_SUCURSALES,
      ].flatMap((f) => Object.keys(f.textos)),
    );
    expect(Object.keys(TEXTOS_DE_RESERVAS).filter((c) => !citadas.has(c))).toEqual([]);
  });
});
