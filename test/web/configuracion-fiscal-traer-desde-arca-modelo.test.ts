import { describe, expect, it } from "vitest";
import {
  armarTraerDesdeArca,
  type PuntosDeArcaParaTraerParaLaPantalla,
} from "../../apps/web/ui/plantillas/configuracion-fiscal/modelo-de-traer-desde-arca";

/**
 * El modelo de «Traer desde ARCA» (DEC-FIS-050): del filtro del servidor, lo que se ve. No decide nada: el servidor ya filtró y ordenó; acá solo se elige el
 * texto aprobado y se arma el pie. Sin certificado o sin ARCA sale el mensaje aprobado del motivo y, si se arregla con el certificado, «Cargar certificado».
 */

const consultado = (paraTraer: number[], yaEstan: number[] = []) =>
  armarTraerDesdeArca({ estado: "CONSULTADO", paraTraer, yaEstan });

describe("traer desde ARCA: lo consultado", () => {
  it("una fila por número, con el número de cinco dígitos y el texto aprobado de la lista", () => {
    const a = consultado([1, 4], [2, 3]);
    expect(a.titulo).toBe("Traer desde ARCA");
    expect(a.filas).toEqual([
      { numero: 1, texto: "00001" },
      { numero: 4, texto: "00004" },
    ]);
    expect(a.textoDeDisponibles).toBe(
      "ARCA tiene estos puntos de venta para facturar por web services:",
    );
    expect(a.vacio).toBeNull();
    expect(a.sinConsultar).toBeNull();
  });

  it("el pie dice cuáles ya están y que el que se agrega queda en pruebas y sin domicilio", () => {
    const a = consultado([1], [2, 3]);
    expect(a.yaEstan).toBe("Ya están en Pedernal: 00002, 00003 (no se listan).");
    expect(a.quedaEnPruebas).toBe(
      "El que se agrega queda en Pruebas, sin domicilio: para activarlo hace falta cargarlo.",
    );
  });

  it("sin ninguno cargado, «Ya están…» no sale (y el aviso de pruebas sí)", () => {
    const a = consultado([1]);
    expect(a.yaEstan).toBeNull();
    expect(a.quedaEnPruebas).not.toBeNull();
  });

  it("sin nada para traer: el texto del vacío y el aviso de «Factura en línea»", () => {
    const a = consultado([], [2]);
    expect(a.filas).toEqual([]);
    expect(a.vacio?.mensaje).toBe(
      "ARCA no tiene otros puntos de venta para facturar por web services.",
    );
    expect(a.vacio?.avisoEnLinea).toContain("Factura en línea");
  });
});

describe("traer desde ARCA: cuando no se pudo preguntar", () => {
  const sin = (
    motivo: Extract<PuntosDeArcaParaTraerParaLaPantalla, { estado: "SIN_CONSULTAR" }>["motivo"],
  ) => armarTraerDesdeArca({ estado: "SIN_CONSULTAR", motivo });

  it.each([
    ["CERTIFICADO_FALTANTE", "Falta cargar", true],
    ["CERTIFICADO_VENCIDO", "El certificado de ARCA está vencido.", true],
    [
      "CERTIFICADO_NO_SIRVE",
      "El certificado de ARCA de este punto de venta no se pudo usar.",
      true,
    ],
    ["CUIT_NO_REPRESENTADA", "no corresponde al CUIT de este emisor", false],
    ["SERVICIO_NO_AUTORIZADO", "no está autorizado en ARCA para facturar", false],
    ["ARCA_NO_RESPONDE", "ARCA no está disponible en este momento.", false],
  ] as const)(
    "%s: el mensaje aprobado y «Cargar certificado» solo si se arregla con el certificado",
    (motivo, texto, ofrece) => {
      const a = sin(motivo);
      expect(a.sinConsultar?.mensaje).toContain(texto);
      expect(a.sinConsultar?.ofreceCargarCertificado).toBe(ofrece);
      expect(a.filas).toEqual([]);
      expect(a.vacio).toBeNull();
      expect(a.yaEstan).toBeNull();
      expect(a.quedaEnPruebas).toBeNull();
    },
  );
});
