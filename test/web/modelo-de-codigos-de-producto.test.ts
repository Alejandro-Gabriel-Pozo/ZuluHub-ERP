import { describe, expect, it } from "vitest";
import {
  RUTA_DE_LOS_CODIGOS,
  aplicarLosResultados,
  armarElEnlaceDeLosCodigos,
  armarLosCodigos,
  filasParaEnviar,
  mensajeDeLaFila,
  type ResultadoDeCodigo,
} from "../../apps/web/ui/plantillas/catalogo/modelo-de-codigos-de-producto";
import { LARGO_MAXIMO_DEL_CODIGO_DE_PRODUCTO } from "../../src/primitivas/texto/codigo-de-producto";

/**
 * El modelo de «Códigos de producto»: los textos, el enlace (nace cerrado), qué filas se mandan (solo las escritas, sin espacios de los costados), el mensaje de cada resultado y qué queda en pantalla
 * después de «Guardar». Cada rama tiene su caso con la salida exacta porque este archivo está en un grupo de mutación.
 */
const codigos = armarLosCodigos();
const productos = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("armarLosCodigos", () => {
  it("usa los textos aprobados y el largo de la primitiva del código", () => {
    expect(codigos.titulo).toBe("Códigos de producto");
    expect(codigos.textos).toEqual({
      codigo: "Código interno",
      guardar: "Guardar",
      sinResultados: "Sin resultados",
      yaTenia: "Ya tenía código",
      repetido: "Ya existe un producto con ese código",
      generico: "Esta acción no está permitida",
    });
    expect(codigos.largoMaximo).toBe(LARGO_MAXIMO_DEL_CODIGO_DE_PRODUCTO);
  });
});

describe("armarElEnlaceDeLosCodigos (nace cerrado)", () => {
  it("solo con exactamente `true` se dibuja", () => {
    expect(armarElEnlaceDeLosCodigos(true)).toEqual({
      href: RUTA_DE_LOS_CODIGOS,
      texto: "Códigos de producto",
    });
    expect(RUTA_DE_LOS_CODIGOS).toBe("/catalogo/productos/codigos");
    for (const no of [false, undefined, null, 1, "true"]) {
      expect(armarElEnlaceDeLosCodigos(no as boolean | undefined), String(no)).toBeNull();
    }
  });
});

describe("filasParaEnviar", () => {
  it("manda solo las filas con algo escrito, en el orden de la pantalla y sin los espacios de los costados", () => {
    expect(filasParaEnviar(productos, { c: " C-3 ", a: "A-1", b: "" })).toEqual([
      { productoId: "a", codigo: "A-1" },
      { productoId: "c", codigo: "C-3" },
    ]);
  });
  it("una fila de solo espacios, o sin valor, no se manda; no se corrige nada del medio", () => {
    expect(filasParaEnviar(productos, { a: "   ", b: "B 2" })).toEqual([
      { productoId: "b", codigo: "B 2" },
    ]);
    expect(filasParaEnviar(productos, {})).toEqual([]);
  });
  it("ignora valores de productos que ya no están en la lista", () => {
    expect(filasParaEnviar([{ id: "a" }], { a: "A", z: "Z" })).toEqual([
      { productoId: "a", codigo: "A" },
    ]);
  });
});

describe("mensajeDeLaFila", () => {
  it("guardado no tiene mensaje; ya tenía y repetido, su texto; inválido y no encontrado, el genérico", () => {
    const t = codigos.textos;
    const mensajes: Record<ResultadoDeCodigo, string | null> = {
      GUARDADO: null,
      YA_TENIA: t.yaTenia,
      REPETIDO: t.repetido,
      INVALIDO: t.generico,
      NO_ENCONTRADO: t.generico,
    };
    for (const [resultado, esperado] of Object.entries(mensajes)) {
      expect(mensajeDeLaFila(resultado as ResultadoDeCodigo, t), resultado).toBe(esperado);
    }
  });
});

describe("aplicarLosResultados", () => {
  const enviadas = [
    { productoId: "a", codigo: "A" },
    { productoId: "b", codigo: "B" },
    { productoId: "c", codigo: "C" },
  ];
  it("borra lo escrito de las guardadas y deja las demás con lo escrito y su motivo", () => {
    const r = aplicarLosResultados({ a: "A", b: "B", c: "C", d: "D" }, enviadas, [
      "GUARDADO",
      "REPETIDO",
      "YA_TENIA",
    ]);
    expect(r.valores).toEqual({ b: "B", c: "C", d: "D" });
    expect(r.motivos).toEqual({ b: "REPETIDO", c: "YA_TENIA" });
  });
  it("no toca lo que no se mandó y no inventa motivos si faltan resultados", () => {
    const r = aplicarLosResultados({ a: "A", z: "Z" }, enviadas, ["GUARDADO"]);
    expect(r.valores).toEqual({ z: "Z" });
    expect(r.motivos).toEqual({});
  });
  it("no muta lo que recibe", () => {
    const valores = { a: "A" };
    aplicarLosResultados(valores, [enviadas[0] as (typeof enviadas)[number]], ["GUARDADO"]);
    expect(valores).toEqual({ a: "A" });
  });
});
