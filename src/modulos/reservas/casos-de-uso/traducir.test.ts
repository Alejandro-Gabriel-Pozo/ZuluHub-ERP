import { describe, expect, it } from "vitest";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { ERRORES_DE_RESERVAS_POR_RESTRICCION } from "../persistencia/errores-por-restriccion";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

/**
 * La traducción de una restricción de la base a un error de negocio de Reservas (ADR-004): solo si el caso de uso declara ese error en su contrato; lo demás sale como el
 * `ErrorDePersistencia` que ya es, el MISMO objeto (nunca se traga ni se disfraza). Previene: que una restricción violada llegue a la pantalla como «algo ocurrió» cuando el caso la
 * declaró, o que un error que el caso no declaró se cuele con otro nombre.
 */
const TIPOS_CON_RESTRICCION = ["Unicidad", "Superposicion", "Referencia", "Check"] as const;
const traducibles = Object.entries(ERRORES_DE_RESERVAS_POR_RESTRICCION).filter(
  ([, codigo]) => codigo !== "NO_TRADUCIDA",
);
const noTraducidas = Object.entries(ERRORES_DE_RESERVAS_POR_RESTRICCION).filter(
  ([, codigo]) => codigo === "NO_TRADUCIDA",
);

describe("traducirErrores", () => {
  it("un éxito y un error de negocio pasan sin cambios", () => {
    const exito = ok(3);
    expect(traducirErrores(exito, ["TIPO_YA_EXISTE"])).toBe(exito);
    const negocio = err("NOMBRE_INVALIDO");
    expect(traducirErrores(negocio, ["TIPO_YA_EXISTE"])).toBe(negocio);
    const objeto = err({ codigo: "EMPRESA_NO_OPERA", empresaId: "e" });
    expect(traducirErrores(objeto, ["TIPO_YA_EXISTE"])).toBe(objeto);
    const nulo = err(null);
    expect(traducirErrores(nulo, ["TIPO_YA_EXISTE"])).toBe(nulo);
  });

  it("toda restricción con error de negocio se traduce, con cualquiera de los cuatro tipos, si el caso la admite", () => {
    expect(traducibles.length).toBeGreaterThan(0);
    for (const [restriccion, codigo] of traducibles) {
      for (const tipo of TIPOS_CON_RESTRICCION) {
        const error: ErrorDePersistencia = { tipo, restriccion };
        expect(
          traducirErrores(err(error), ["OTRO" as ErrorDeReservas, codigo as ErrorDeReservas]),
          `${tipo} ${restriccion}`,
        ).toEqual(err(codigo));
      }
    }
  });

  it("si el caso no admite ese error, sale el error de la base tal cual", () => {
    for (const [restriccion] of traducibles) {
      const error = err<ErrorDePersistencia>({ tipo: "Unicidad", restriccion });
      expect(traducirErrores(error, []), restriccion).toBe(error);
      expect(traducirErrores(error, ["NO_TRADUCIDA" as ErrorDeReservas]), restriccion).toBe(error);
    }
  });

  it("una restricción NO_TRADUCIDA, desconocida, sin nombre o del prototipo no se disfraza, aunque el caso admita «NO_TRADUCIDA»", () => {
    expect(noTraducidas.length).toBeGreaterThan(0);
    const admitidos = ["NO_TRADUCIDA", "TIPO_YA_EXISTE"] as ErrorDeReservas[];
    const restricciones = [
      ...noTraducidas.map(([r]) => r),
      "restriccion_que_no_existe",
      null,
      "constructor",
      "toString",
      "__proto__",
    ];
    for (const restriccion of restricciones) {
      const error = err<ErrorDePersistencia>({ tipo: "Check", restriccion });
      expect(traducirErrores(error, admitidos), String(restriccion)).toBe(error);
    }
  });

  it("los errores de la base sin restricción nunca se traducen", () => {
    const [restriccion] = traducibles[0] ?? [];
    const admitidos = traducibles.map(([, c]) => c as ErrorDeReservas);
    for (const error of [
      { tipo: "AccesoDenegado" },
      { tipo: "ConcurrenciaAgotada" },
      { tipo: "Inesperado", sqlstate: "23505", mensaje: String(restriccion) },
      { tipo: "Inesperado", sqlstate: null, mensaje: "x", restriccion },
    ] as ErrorDePersistencia[]) {
      const resultado = err(error);
      expect(traducirErrores(resultado, admitidos), error.tipo).toBe(resultado);
    }
  });
});
