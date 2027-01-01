import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { FICHA_DE_COBRAR_DEUDA } from "../../src/capacidades/pantallas/ficha-de-cobrar-deuda";
import { RUTA_DE_LA_CUENTA_CORRIENTE } from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_COMPENSAR } from "../../src/capacidades/pantallas/ficha-de-compensar";
import { FICHA_DE_SALDO_INICIAL } from "../../src/capacidades/pantallas/ficha-de-saldo-inicial";
import { FICHA_DE_CUENTA_CORRIENTE } from "../../src/capacidades/pantallas/ficha-de-cuenta-corriente";
import { FICHA_DE_DETALLE_DE_UN_COMPROBANTE } from "../../src/capacidades/pantallas/ficha-de-detalle-de-comprobante";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de la cuenta corriente (listado y ficha del cliente) no se desfasa: sus archivos existen, cada texto propio está en el catálogo con usos y fuente, los reutilizados existen, el acceso es el de la fila del
 * menú y todo texto `cuenta_corriente.*` que cita el código de la pantalla está declarado. Previene: un texto o una ruta que nadie declaró.
 */
const ficha = FICHA_DE_CUENTA_CORRIENTE;
const claves = (texto: string): string[] => [
  ...new Set(texto.match(/"cuenta_corriente\.[a-z_.]+"/g)?.map((c) => c.slice(1, -1)) ?? []),
];

describe("ficha de las pantallas de la cuenta corriente", () => {
  it("sus archivos existen y sus rutas son las de las páginas", () => {
    for (const archivo of ficha.archivos)
      expect(() => readFileSync(archivo), archivo).not.toThrow();
    expect(ficha.rutas[0]).toBe(RUTA_DE_LA_CUENTA_CORRIENTE);
    expect(ficha.rutas[1]).toBe(`${RUTA_DE_LA_CUENTA_CORRIENTE}/[parteId]`);
  });

  it("cada texto propio está en el catálogo con usos y fuente, y los reutilizados existen", () => {
    expect(Object.keys(ficha.textos)).toContain(ficha.titulo);
    for (const [clave, t] of Object.entries(ficha.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/DEC-CCL-0(0[45689]|1[69]|27|61|71)/);
    }
    for (const clave of ficha.reutilizados)
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
  });

  it("todo texto del catálogo `cuenta_corriente.*` está declarado en la ficha y viceversa", () => {
    const delCatalogo = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("cuenta_corriente."),
    );
    // Los de «Compensar cuentas», «Cobrar deuda» y el bloque del detalle del comprobante viven en sus propias fichas.
    const declarados = {
      ...ficha.textos,
      ...FICHA_DE_COMPENSAR.textos,
      ...FICHA_DE_SALDO_INICIAL.textos,
      ...FICHA_DE_COBRAR_DEUDA.textos,
      ...Object.fromEntries(
        Object.entries(FICHA_DE_DETALLE_DE_UN_COMPROBANTE.textos).filter(([c]) =>
          c.startsWith("cuenta_corriente."),
        ),
      ),
    };
    expect(Object.keys(declarados).sort()).toEqual(delCatalogo.sort());
  });

  it("el código de la pantalla solo cita textos declarados", () => {
    const citados = ficha.archivos
      .filter((a) => a.includes("plantillas/cuenta-corriente/") || a.includes("page.tsx"))
      .flatMap((a) => claves(readFileSync(a, "utf8")));
    const suyos = [...Object.keys(ficha.textos), ...Object.keys(FICHA_DE_SALDO_INICIAL.textos)];
    for (const c of citados) expect(suyos, c).toContain(c);
  });

  it("el acceso existe en el módulo y es el de la fila del menú", () => {
    expect(Object.keys(CATALOGO_DE_MODULOS.cuenta_corriente.acciones)).toContain(ficha.acceso);
    const fila = FILAS_DEL_MENU.find(
      (f) => f.tipo === "pantalla" && f.clave === "cuenta-corriente",
    );
    expect(fila).toMatchObject({
      accion: ficha.acceso,
      modulo: "cuenta_corriente",
      href: RUTA_DE_LA_CUENTA_CORRIENTE,
      etiqueta: "cuenta_corriente.menu.entrada",
    });
  });
});

describe("ficha de «Cobrar deuda»", () => {
  const deuda = FICHA_DE_COBRAR_DEUDA;

  it("sus archivos existen, sus textos están en el catálogo y solo cita declarados", () => {
    for (const archivo of deuda.archivos)
      expect(() => readFileSync(archivo), archivo).not.toThrow();
    for (const [clave, t] of Object.entries(deuda.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.fuente.donde).toMatch(/DEC-CCL-0(3[245]|5[23])/);
    }
    const conocidos = Object.keys({ ...ficha.textos, ...deuda.textos });
    const citados = deuda.archivos
      .filter((a) => a.includes("plantillas/cuenta-corriente/") || a.includes("page.tsx"))
      .flatMap((a) => claves(readFileSync(a, "utf8")));
    for (const c of citados) expect(conocidos, c).toContain(c);
  });

  it("el acceso es el de la fila del menú", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.tipo === "pantalla" && f.clave === "cobrar-deuda");
    expect(fila).toMatchObject({
      accion: deuda.acceso,
      modulo: "cuenta_corriente",
      href: deuda.rutas[0],
      etiqueta: deuda.titulo,
    });
  });
});
