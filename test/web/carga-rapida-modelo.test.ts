import { describe, expect, it } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import {
  aplicarLosResultados,
  armarElEnlaceDeCargaRapida,
  armarLaCargaRapida,
  filaEnBlanco,
  filasParaEnviar,
  pedidoDeLaFila,
  RUTA_DE_LA_CARGA_RAPIDA,
  type FilaDeLaCarga,
} from "../../apps/web/ui/plantillas/catalogo/modelo-de-carga-rapida";

/**
 * La carga rápida de productos (DEC-PRO-013), el modelo puro: las filas sin nombre no se mandan, cada fila viaja con SOLO sus cuatro claves, lo que contesta el servidor se aplica fila por fila
 * (la guardada sale, la que falló queda con su error, la sin controlar se queda con el aviso), nada se da por guardado sin respuesta, y el enlace nace cerrado.
 */
const OPCIONES = { claseInicial: "MATERIA_PRIMA", unidadInicial: "UNIDAD" };
const fila = (clave: string, cambio: Partial<FilaDeLaCarga> = {}): FilaDeLaCarga => ({
  ...filaEnBlanco(clave, `clave-${clave}`, OPCIONES),
  nombre: `Producto ${clave}`,
  ...cambio,
});
const ERROR = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

describe("armarLaCargaRapida", () => {
  it("el título y los textos son los del catálogo, y las opciones las del alta rápida", () => {
    const c = armarLaCargaRapida();
    expect(c.titulo).toBe("Carga rápida");
    expect(c.textos).toEqual({
      queEs: "¿Qué es?",
      nombre: "Nombre",
      unidad: "Unidad",
      agregar: "Agregar",
      guardar: "Guardar",
      quitar: "Quitar",
      sinControlDeStock: "Se creó sin controlar el stock",
    });
    expect(c.opciones.clases.map((o) => o.etiqueta)).toEqual([
      "Materia prima",
      "Elaborado",
      "Reventa",
    ]);
    expect(c.opciones).toMatchObject({ claseInicial: "MATERIA_PRIMA", unidadInicial: "UNIDAD" });
  });
});

describe("armarElEnlaceDeCargaRapida", () => {
  it("solo con permiso, y todo lo que no sea exactamente true nace cerrado", () => {
    expect(armarElEnlaceDeCargaRapida(true)).toEqual({
      href: RUTA_DE_LA_CARGA_RAPIDA,
      texto: "Carga rápida",
    });
    expect(RUTA_DE_LA_CARGA_RAPIDA).toBe("/catalogo/productos/carga-rapida");
    for (const dudoso of [false, undefined, null as unknown as boolean, 1 as unknown as boolean]) {
      expect(armarElEnlaceDeCargaRapida(dudoso)).toBeNull();
    }
  });
});

describe("una fila en blanco y lo que se manda", () => {
  it("arranca con la clase y la unidad de partida, sin nombre y sin error", () => {
    expect(filaEnBlanco("f0", "k0", OPCIONES)).toEqual({
      clave: "f0",
      claveDeCreacion: "k0",
      clase: "MATERIA_PRIMA",
      nombre: "",
      unidad: "UNIDAD",
      error: null,
      sinControlar: false,
    });
  });

  it("solo se mandan las filas con nombre (en blanco o solo espacios no)", () => {
    const filas = [fila("a"), fila("b", { nombre: "" }), fila("c", { nombre: "   " }), fila("d")];
    expect(filasParaEnviar(filas).map((f) => f.clave)).toEqual(["a", "d"]);
  });

  it("cada fila viaja con SOLO cuatro claves: la clave de creación, la clase, la unidad y el nombre", () => {
    const p = pedidoDeLaFila(fila("a", { clase: "REVENTA", unidad: "LITRO", nombre: "Gaseosa" }));
    expect(p).toEqual({
      claveDeCreacion: "clave-a",
      claseDeUso: "REVENTA",
      unidadBaseId: "LITRO",
      nombre: "Gaseosa",
    });
    expect(Object.keys(p)).toHaveLength(4);
  });
});

describe("aplicarLosResultados", () => {
  const ok = { error: null, producto: { sinControlar: false } } as const;
  const sinControl = { error: null, producto: { sinControlar: true } } as const;

  it("la fila guardada sale; la que falló queda con su error; la sin controlar queda con el aviso; la que no se mandó no cambia", () => {
    const filas = [fila("a"), fila("b"), fila("c"), fila("d", { nombre: "" })];
    const enviadas = filasParaEnviar(filas);
    const r = aplicarLosResultados(filas, enviadas, [ok, { error: ERROR }, sinControl]);
    expect(r.map((f) => f.clave)).toEqual(["b", "c", "d"]);
    expect(r[0]).toMatchObject({ error: ERROR, sinControlar: false, nombre: "Producto b" });
    expect(r[1]).toMatchObject({ error: null, sinControlar: true });
    expect(r[2]).toEqual(filas[3]);
  });

  it("conserva lo escrito y la clave de creación de las filas que quedan (reintentar no duplica)", () => {
    const filas = [fila("a", { nombre: "Harina" })];
    const r = aplicarLosResultados(filas, filas, [{ error: ERROR }]);
    expect(r[0]).toMatchObject({ nombre: "Harina", claveDeCreacion: "clave-a" });
  });

  it("un error anterior se limpia cuando la fila ahora se guarda sin control pendiente", () => {
    const filas = [fila("a", { error: ERROR, sinControlar: true })];
    expect(aplicarLosResultados(filas, filas, [ok])).toEqual([]);
    const con = aplicarLosResultados(filas, filas, [sinControl]);
    expect(con[0]).toMatchObject({ error: null, sinControlar: true });
  });

  it("si el servidor contestó de menos, la fila sin respuesta queda con el genérico (nada se da por guardado sin respuesta)", () => {
    const filas = [fila("a"), fila("b")];
    const r = aplicarLosResultados(filas, filas, [ok]);
    expect(r.map((f) => f.clave)).toEqual(["b"]);
    expect(r[0]?.error).toEqual(ERROR);
  });

  it("sin filas enviadas no cambia nada", () => {
    const filas = [fila("a", { nombre: "" })];
    expect(aplicarLosResultados(filas, [], [])).toEqual(filas);
  });
});
