import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { huellaCanonica } from "../../src/adaptadores/postgres/huella-canonica";
import { huellaDeCampos } from "../../src/modulos/caja/dominio/huella";
import "../propiedades/configuracion";

/**
 * Contrato de las dos canonicalizaciones de la huella de idempotencia (auditoría de invariantes del 18/12/2026, P8; sin refactor): la de caja (`huellaDeCampos`: sha256 del JSON
 * de la lista ORDENADA de campos) y la de plataforma (`huellaCanonica`: sha256 de la forma canónica, con las claves de cada objeto ordenadas). La huella guardada en la base decide si un
 * reintento es el mismo pedido o una clave reutilizada: si cambia la canonicalización, TODA huella ya guardada deja de coincidir y un reintento legítimo se rechaza como «clave reutilizada».
 * Por eso se fijan vectores dorados (el sha256 de un texto escrito a mano, sin pasar por la función) y lo que las dos tienen que decir igual.
 * Previene: un cambio «inocente» de la serialización (un espacio, otro orden de claves, otra forma de escribir un número) que invalida las huellas ya guardadas.
 */
const sha256 = (texto: string) => createHash("sha256").update(texto).digest("hex");

describe("huella de caja: vectores dorados", () => {
  it.each([
    [[], "[]"],
    [["a", 1, null], '["a",1,null]'],
    [["100.00", "ARS", "2026-12-18", null, 0], '["100.00","ARS","2026-12-18",null,0]'],
    [['con "comillas" y ñ', "línea\nnueva"], '["con \\"comillas\\" y ñ","línea\\nnueva"]'],
  ] as const)("%j", (campos, textoEsperado) => {
    expect(huellaDeCampos(campos)).toBe(sha256(textoEsperado));
  });

  it("el orden de los campos importa", () => {
    expect(huellaDeCampos(["a", "b"])).not.toBe(huellaDeCampos(["b", "a"]));
  });
});

describe("huella de plataforma: vectores dorados", () => {
  it.each([
    [[], "[]"],
    [{ b: 1, a: [null, "x"] }, '{"a":[null,"x"],"b":1}'],
    [
      { nota: null, lineas: [{ n: 2, id: "1" }], importe: "100.00" },
      '{"importe":"100.00","lineas":[{"id":"1","n":2}],"nota":null}',
    ],
    ["texto", '"texto"'],
    [true, "true"],
    [null, "null"],
  ] as const)("%j", (dato, textoEsperado) => {
    expect(huellaCanonica(dato as never)).toBe(sha256(textoEsperado));
  });

  it("el orden de las claves de un objeto NO importa; el de una lista sí", () => {
    expect(huellaCanonica({ a: 1, b: 2 })).toBe(huellaCanonica({ b: 2, a: 1 }));
    expect(huellaCanonica([1, 2])).not.toBe(huellaCanonica([2, 1]));
  });
});

describe("lo que las dos dicen igual", () => {
  it("una lista de textos, números finitos y null da la MISMA huella en las dos (propiedad)", () => {
    const campo = fc.oneof(
      fc.string(),
      fc.integer(),
      fc.double({ noNaN: true, noDefaultInfinity: true }),
      fc.constant(null),
    );
    fc.assert(
      fc.property(fc.array(campo, { maxLength: 8 }), (campos) => {
        expect(huellaCanonica(campos)).toBe(huellaDeCampos(campos));
      }),
    );
  });

  it("las dos dan sha256 en hexadecimal minúscula de 64 caracteres", () => {
    expect(huellaDeCampos(["x"])).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaCanonica({ x: "y" })).toMatch(/^[0-9a-f]{64}$/);
  });
});
