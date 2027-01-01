import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../vocabulario/catalogo";
import { CODIGOS_PUBLICOS, errorDeCodigo } from "./respuesta";
import { CLAVES_DE_ERRORES_DE_CAJA, PARAMETROS_DE_CAJA } from "./respuesta-de-caja";

/**
 * Los códigos de la configuración de caja: cada uno con SU texto del catálogo (aprobado en la maqueta `medios.html`, 09/11/2026) y mostrado como un
 * aviso. Previene: que un código de caja salga con el texto de otro o sin texto.
 */
describe("códigos públicos de la configuración de caja", () => {
  it("son exactamente estos, con su texto exacto", () => {
    expect(CLAVES_DE_ERRORES_DE_CAJA).toEqual({
      CAJA_MEDIO_REPETIDO: "caja.error.medio_repetido",
      CAJA_CUENTA_REPETIDA: "caja.error.cuenta_repetida",
      CAJA_CAJA_REPETIDA: "caja.error.caja_repetida",
      CAJA_IDENTIFICADOR_INVALIDO: "caja.error.identificador_invalido",
      CAJA_ACCION_NO_PERMITIDA: "caja.error.accion_no_permitida",
      CAJA_SERVICIO_ABIERTO: "caja.error.servicio_abierto",
      CAJA_FALTA_EXPLICAR_LA_DIFERENCIA: "caja.error.falta_explicar_la_diferencia",
      CAJA_SIN_EFECTIVO_SUFICIENTE: "caja.error.sin_efectivo_suficiente",
      CAJA_SE_ANULA_EN_COMPRAS: "caja.error.se_anula_en_compras",
      CAJA_FUERTE_SIN_SALDO_SUFICIENTE: "caja.fuerte.error.sin_saldo",
      CAJA_FUERTE_SALDO_CAMBIO: "caja.fuerte.error.saldo_cambio",
      CAJA_DEVOLUCION_REQUIERE_NOTA_DE_CREDITO: "caja.error.devolucion_requiere_nota_de_credito",
      CAJA_DEVOLUCION_SUPERA_EL_TOPE: "caja.error.devolucion_supera_el_tope",
      CAJA_DEVOLUCION_SUPERA_LO_COBRADO: "caja.error.devolucion_supera_lo_cobrado",
      CAJA_EFECTIVO_NEGATIVO_AVISA: "caja.error.efectivo_negativo_avisa",
      CAJA_EFECTIVO_NEGATIVO_A_CIEGAS: "caja.error.efectivo_negativo_a_ciegas",
      CAJA_FALTA_CONFIRMAR_EL_CONTEO: "caja.error.sin_conteo_declarado",
      CAJA_CONTEO_CAMBIO: "caja.error.conteo_cambio",
      CAJA_INGRESO_SIN_IDENTIFICAR: "caja.salida.sin_identificar",
    });
    // Texto literal del dueño (28/12/2026, DEC-CAJ-151).
    expect(CATALOGO_DE_TEXTOS["caja.error.devolucion_supera_el_tope"].porDefecto).toBe(
      "Se puede devolver hasta {importe}. De este ticket se cobraron {cobrado}, ya se devolvieron {devuelto} y {afavor} quedaron a favor del cliente.",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.devolucion_requiere_nota_de_credito"].porDefecto).toBe(
      "Primero hay que emitir la nota de crédito.",
    );
    // Motivo corregible (DEC-PAN-122): el texto aprobado por el dueño el 05/12/2026.
    expect(CATALOGO_DE_TEXTOS["caja.error.servicio_abierto"].porDefecto).toBe(
      "Hay servicios abiertos. Cobralos o cerralos antes de cerrar la caja.",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.cuenta_repetida"].porDefecto).toBe(
      "Ya existe una cuenta con ese nombre",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.caja_repetida"].porDefecto).toBe(
      "Ya existe una caja con ese nombre",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.identificador_invalido"].porDefecto).toBe(
      "Identificador no válido",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.medio_repetido"].porDefecto).toBe(
      "Ya existe un medio con ese nombre",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.accion_no_permitida"].porDefecto).toBe(
      "Esta acción no está permitida",
    );
    expect(CATALOGO_DE_TEXTOS["caja.error.sin_efectivo_suficiente"].porDefecto).toBe(
      "No hay efectivo suficiente en la caja para esta salida.",
    );
  });

  it.each(Object.entries(CLAVES_DE_ERRORES_DE_CAJA))(
    "%s está en la tabla pública, como aviso de estado 422 y con su clave",
    (codigo, clave) => {
      expect(CODIGOS_PUBLICOS[codigo as keyof typeof CLAVES_DE_ERRORES_DE_CAJA]).toEqual({
        clave,
        presentacion: "AVISO",
        estadoHttp: 422,
      });
      const c = codigo as keyof typeof CLAVES_DE_ERRORES_DE_CAJA;
      // Un código que exige parámetros sin ellos cierra con el genérico (por diseño); el resto sale tal cual.
      if (Object.hasOwn(PARAMETROS_DE_CAJA, c)) {
        expect(errorDeCodigo(c)).toMatchObject({ codigo: "CATALOGO_ACCION_NO_PERMITIDA" });
      } else {
        expect(errorDeCodigo(c)).toEqual({ codigo, clave, presentacion: "AVISO" });
      }
    },
  );
});

describe("los parámetros que exige cada texto de caja", () => {
  it("son exactamente estos: uno de más o de menos cambia qué se muestra", () => {
    expect(PARAMETROS_DE_CAJA).toStrictEqual({
      CAJA_DEVOLUCION_SUPERA_EL_TOPE: ["importe", "cobrado", "devuelto", "afavor"],
      CAJA_EFECTIVO_NEGATIVO_AVISA: ["saldo"],
    });
  });
});
