import { describe, expect, it } from "vitest";
import { NOMBRES_DE_MOVIMIENTO } from "../../src/modulos/caja/nombre-del-movimiento";
import {
  TEXTO_DEL_NOMBRE_DE_MOVIMIENTO,
  rotuloDelMovimiento,
} from "../../apps/web/ui/plantillas/caja/modelo-de-la-caja";

/**
 * La pantalla de la caja y el servidor se ponen de acuerdo en los nombres de los movimientos (PR-CAJ-2, F-06): la tabla de textos de la pantalla tiene EXACTAMENTE los nombres que puede devolver el servidor
 * (`NOMBRES_DE_MOVIMIENTO`), y ninguno se muestra como código. Previene: un nombre nuevo en el servidor sin su texto (saldría vacío) y una clave de texto sobrante o con el código crudo. La UI no importa `src/modulos`: la
 * igualdad de las dos listas la comprueba esta prueba.
 */
describe("los nombres de los movimientos de la caja", () => {
  it("la pantalla tiene un texto para cada nombre del servidor y ninguno de más", () => {
    expect(Object.keys(TEXTO_DEL_NOMBRE_DE_MOVIMIENTO).sort()).toEqual(
      [...NOMBRES_DE_MOVIMIENTO].sort(),
    );
  });

  it("ningún nombre se muestra como su código interno ni vacío", () => {
    for (const nombre of NOMBRES_DE_MOVIMIENTO) {
      const rotulo = rotuloDelMovimiento(nombre);
      expect(rotulo).not.toBe("");
      expect(rotulo).not.toBe(nombre);
      expect(rotulo).not.toMatch(/[A-Z]_[A-Z]/);
    }
  });
});
