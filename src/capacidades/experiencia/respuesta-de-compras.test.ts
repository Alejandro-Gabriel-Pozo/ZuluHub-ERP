import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../vocabulario/catalogo";
import { CODIGOS_PUBLICOS, clasificarError, errorDeCodigo } from "./respuesta";
import { CLAVES_DE_ERRORES_DE_COMPRAS, PARAMETROS_DE_COMPRAS } from "./respuesta-de-compras";

/**
 * Los códigos públicos de compras N1 y N2: cada uno con SU texto del catálogo (aprobado en `compra.html` y `orden.html`, 09/11/2026) y mostrado como un aviso. Previene:
 * que un código de compras salga con el texto de otro o sin texto.
 */
describe("códigos públicos de compras", () => {
  it("son exactamente estos, con su texto exacto", () => {
    expect(CLAVES_DE_ERRORES_DE_COMPRAS).toEqual({
      COMPRAS_REMITO_REPETIDO: "compras.error.remito_ya_registrado",
      COMPRAS_FACTURA_REPETIDA: "compras.error.comprobante_ya_registrado",
      COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO: "compras.error.punto_de_venta_no_declarado",
      COMPRAS_CANTIDAD_INVALIDA: "compras.error.cantidad_invalida",
      COMPRAS_PRECIO_INVALIDO: "compras.error.precio_invalido",
      COMPRAS_PROVEEDOR_NO_ENCONTRADO: "compras.error.proveedor_no_encontrado",
      COMPRAS_NOTA_CON_PAGO: "compras.error.nota_con_pago",
      COMPRAS_RUBRO_YA_EXISTE: "compras.rubro.ya_existe",
      COMPRAS_GASTO_IMPUTACION_INVALIDA: "compras.gasto.suma_de_porcentajes",
      COMPRAS_GASTO_IMPUTACION_CAMBIO: "compras.gasto.imputacion_cambio",
      COMPRAS_MOTIVO_DE_CONDICION_REQUERIDO: "compras.error.motivo_de_condicion_requerido",
      COMPRAS_MOTIVO_DE_DIFERENCIA_REQUERIDO: "compras.error.motivo_de_diferencia_requerido",
      COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES:
        "compras.error.fecha_anterior_a_los_datos_fiscales",
      COMPRAS_DATOS_FISCALES_SIN_CARGAR: "compras.error.datos_fiscales_sin_cargar",
      COMPRAS_ACCION_NO_PERMITIDA: "compras.error.sin_permiso",
    });
    const texto = (c: keyof typeof CLAVES_DE_ERRORES_DE_COMPRAS) =>
      CATALOGO_DE_TEXTOS[CLAVES_DE_ERRORES_DE_COMPRAS[c]].porDefecto;
    expect(texto("COMPRAS_REMITO_REPETIDO")).toBe("Ese remito ya está cargado");
    expect(texto("COMPRAS_FACTURA_REPETIDA")).toBe("Esa factura ya está cargada");
    expect(texto("COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO")).toBe("Falta declarar los puntos de venta");
    expect(texto("COMPRAS_CANTIDAD_INVALIDA")).toBe("La cantidad tiene que ser mayor que cero");
    expect(texto("COMPRAS_PRECIO_INVALIDO")).toBe("Escribí un precio válido");
    expect(texto("COMPRAS_NOTA_CON_PAGO")).toBe(
      "Primero anulá el pago: se pagó con esta nota descontada",
    );
    expect(texto("COMPRAS_RUBRO_YA_EXISTE")).toBe("Ya existe un rubro con ese nombre");
    expect(texto("COMPRAS_GASTO_IMPUTACION_INVALIDA")).toBe("Los porcentajes tienen que sumar 100");
    expect(texto("COMPRAS_GASTO_IMPUTACION_CAMBIO")).toBe(
      "La imputación cambió mientras la mirabas; revisá la vigente",
    );
    expect(texto("COMPRAS_PROVEEDOR_NO_ENCONTRADO")).toBe("El proveedor ya no está disponible");
    expect(texto("COMPRAS_ACCION_NO_PERMITIDA")).toBe("Esta acción no está permitida");
    expect(texto("COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES")).toBe(
      "La fecha es anterior al {fecha}, desde cuando rigen los datos fiscales cargados. Cambiá la fecha o pedile a un administrador que cargue los datos de ese período.",
    );
    expect(texto("COMPRAS_DATOS_FISCALES_SIN_CARGAR")).toBe(
      "La empresa todavía no tiene datos fiscales cargados. Pedile a un administrador que los cargue.",
    );
  });

  it.each(Object.entries(CLAVES_DE_ERRORES_DE_COMPRAS))(
    "%s está en la tabla pública, como aviso de estado 422 y con su clave",
    (codigo, clave) => {
      const c = codigo as keyof typeof CLAVES_DE_ERRORES_DE_COMPRAS;
      expect(CODIGOS_PUBLICOS[c]).toEqual({ clave, presentacion: "AVISO", estadoHttp: 422 });
      // Un código que exige parámetros sin ellos cierra con el genérico (por diseño); el resto sale tal cual.
      if (Object.hasOwn(PARAMETROS_DE_COMPRAS, codigo)) {
        expect(errorDeCodigo(c)).toMatchObject({ codigo: "CATALOGO_ACCION_NO_PERMITIDA" });
      } else {
        expect(errorDeCodigo(c)).toEqual({ codigo, clave, presentacion: "AVISO" });
      }
    },
  );

  it("la fecha anterior a los datos fiscales sale con su código y SOLO la fecha declarada, y sin fecha válida cierra con el genérico", () => {
    const codigo = "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES";
    expect(clasificarError({ codigo, parametros: { fecha: "01/03/2026", otro: "x" } })).toEqual({
      tipo: "PUBLICO",
      codigo,
      parametros: { fecha: "01/03/2026" },
    });
    expect(errorDeCodigo(codigo)).toMatchObject({ codigo: "CATALOGO_ACCION_NO_PERMITIDA" });
    expect(clasificarError({ codigo, parametros: { fecha: "mañana" } })).not.toHaveProperty(
      "parametros",
    );
  });
});
