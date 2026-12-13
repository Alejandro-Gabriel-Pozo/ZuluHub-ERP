import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "../vocabulario/catalogo";
import { CODIGOS_PUBLICOS, errorDeCodigo } from "./respuesta";
import { CLAVES_DE_ERRORES_DE_CATALOGO, PARAMETROS_DE_CATALOGO } from "./respuesta-de-catalogo";

/**
 * Los códigos de la ficha de datos de un producto: cada uno con SU texto del catálogo (fila «Errores» de «Textos nuevos» de `productos.html`, 09/11/2026) y mostrado como un
 * aviso. Previene: que un código del catálogo salga con el texto de otro o sin texto.
 */
describe("códigos públicos de la ficha de un producto", () => {
  it("son exactamente estos, con su texto exacto", () => {
    expect(CLAVES_DE_ERRORES_DE_CATALOGO).toEqual({
      CATALOGO_NOMBRE_REPETIDO: "catalogo.error.nombre_repetido",
      CATALOGO_CODIGO_REPETIDO: "catalogo.error.codigo_repetido",
      CATALOGO_NOMBRE_DE_DIRECCION_EN_USO: "catalogo.error.nombre_de_direccion_en_uso",
      CATALOGO_SECCION_REPETIDA: "catalogo.error.seccion_repetida",
      CATALOGO_FAMILIA_REPETIDA: "catalogo.error.familia_repetida",
      CATALOGO_NOMBRE_EN_FAMILIA_REPETIDO: "catalogo.familia.nombre_en_la_familia_repetido",
      CATALOGO_CODIGO_DE_BARRAS_INVALIDO: "catalogo.error.codigo_de_barras_invalido",
      CATALOGO_ELEGI_LA_ALICUOTA: "catalogo.error.elegi_la_alicuota",
      CATALOGO_FALTA_EL_NOMBRE: "catalogo.error.falta_el_nombre",
      CATALOGO_PRECIO_INVALIDO: "catalogo.error.precio_invalido",
      CATALOGO_PRECIO_DESACTUALIZADO: "catalogo.precio.vigente_ahora",
      CATALOGO_PRIMERO_DESACTIVA: "catalogo.error.primero_desactiva",
      CATALOGO_INCLUIDA_CON_RECARGO: "catalogo.error.incluida_con_recargo",
      CATALOGO_CONSUMO_REPETIDO: "catalogo.error.insumo_ya_cargado",
      CATALOGO_CANTIDAD_INVALIDA: "catalogo.error.cantidad_mayor_que_cero",
      CATALOGO_SEGUNDA_VARIANTE: "catalogo.error.una_sola_variante",
      CATALOGO_DESCRIPCION_LARGA: "catalogo.error.descripcion_larga",
      CATALOGO_OPCIONES_DESACTUALIZADAS: "catalogo.error.otra_persona_cambio_las_opciones",
      CATALOGO_ACCION_NO_PERMITIDA: "catalogo.error.accion_no_permitida",
      CATALOGO_FOTO_NO_SE_GUARDO: "catalogo.error.foto_no_se_guardo",
      CATALOGO_PRODUCTO_CON_EXISTENCIA: "catalogo.error.primero_existencia_en_cero",
      CATALOGO_PRODUCTO_CON_CONTEO_ABIERTO: "catalogo.error.conteo_abierto_con_el_producto",
    });
    // La foto, caso de uso aparte (DEC-CAT-044): si falla DESPUÉS de que la ficha ya guardó, este texto (no el genérico) deja claro que lo demás sí se guardó (DEC-CAT-045).
    expect(CATALOGO_DE_TEXTOS["catalogo.error.foto_no_se_guardo"].porDefecto).toBe(
      "Guardamos los demás datos, pero no la foto. Volvé a intentar.",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.primero_existencia_en_cero"].porDefecto).toBe(
      "Primero dejá la existencia en 0.",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.conteo_abierto_con_el_producto"].porDefecto).toBe(
      "Hay un conteo abierto con este producto.",
    );
    // Opciones, ficha de la opción (DEC-CAT-024): textos aprobados por el dueño el 02/12/2026 (maqueta «Opciones del administrador» v3).
    expect(CATALOGO_DE_TEXTOS["catalogo.error.descripcion_larga"].porDefecto).toBe(
      "La descripción admite hasta 120 caracteres",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.otra_persona_cambio_las_opciones"].porDefecto).toBe(
      "Otra persona cambió las opciones. Volvé a abrir el grupo.",
    );
    // Dirección elegida de la carta (DEC-CAT-017): texto aprobado por el dueño el 02/12/2026.
    expect(CATALOGO_DE_TEXTOS["catalogo.error.nombre_de_direccion_en_uso"].porDefecto).toBe(
      "Ese nombre ya está en uso",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.nombre_repetido"].porDefecto).toBe(
      "Ya existe un producto con ese nombre",
    );
    // productos-secciones.html:333 (`sec.duplicada`), aprobado por el dueño el 12/11/2026 (pedido del orquestador del 15/11/2026).
    expect(CATALOGO_DE_TEXTOS["catalogo.error.seccion_repetida"].porDefecto).toBe(
      "Ya existe una sección con ese nombre",
    );
    // Familias de productos (DEC-CAT-010): la misma frase que la de las secciones, con «familia».
    expect(CATALOGO_DE_TEXTOS["catalogo.error.familia_repetida"].porDefecto).toBe(
      "Ya existe una familia con ese nombre",
    );
    // Nombre dentro de la familia (FAM-1): aceptado por delegación (fila 173, 10/12/2026).
    expect(CATALOGO_DE_TEXTOS["catalogo.familia.nombre_en_la_familia_repetido"].porDefecto).toBe(
      "Ya hay un producto con ese nombre en esta familia",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.codigo_repetido"].porDefecto).toBe(
      "Ya existe un producto con ese código",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.codigo_de_barras_invalido"].porDefecto).toBe(
      "El código de barras debe tener de 8 a 14 dígitos",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.elegi_la_alicuota"].porDefecto).toBe(
      "Elegí la alícuota",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.falta_el_nombre"].porDefecto).toBe("Falta el nombre");
    expect(CATALOGO_DE_TEXTOS["catalogo.error.precio_invalido"].porDefecto).toBe(
      "Escribí un precio válido",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.precio.vigente_ahora"].porDefecto).toBe(
      "El precio vigente ahora es $ {importe}. Revisalo y volvé a intentar.",
    );
    // Clasificación comercial (A14): aprobado por el dueño el 12/11/2026 (DDD, línea 92).
    expect(CATALOGO_DE_TEXTOS["catalogo.error.primero_desactiva"].porDefecto).toBe(
      "Primero desactivá lo que tiene adentro.",
    );
    expect(CATALOGO_DE_TEXTOS["catalogo.error.accion_no_permitida"].porDefecto).toBe(
      "Esta acción no está permitida",
    );
  });

  it("toda clave es `catalogo.error.*`, salvo la del precio vigente (`catalogo.precio.vigente_ahora`) y la del nombre repetido dentro de la familia, que son las únicas otras", () => {
    for (const [codigo, clave] of Object.entries(CLAVES_DE_ERRORES_DE_CATALOGO)) {
      if (codigo === "CATALOGO_PRECIO_DESACTUALIZADO") {
        expect(clave).toBe("catalogo.precio.vigente_ahora");
      } else if (codigo === "CATALOGO_NOMBRE_EN_FAMILIA_REPETIDO") {
        expect(clave).toBe("catalogo.familia.nombre_en_la_familia_repetido");
      } else {
        expect(clave.startsWith("catalogo.error.")).toBe(true);
      }
    }
  });

  it.each(
    Object.entries(CLAVES_DE_ERRORES_DE_CATALOGO).filter(
      ([codigo]) => codigo !== "CATALOGO_PRECIO_DESACTUALIZADO",
    ),
  )("%s está en la tabla pública, como aviso de estado 422 y con su clave", (codigo, clave) => {
    expect(CODIGOS_PUBLICOS[codigo as keyof typeof CLAVES_DE_ERRORES_DE_CATALOGO]).toEqual({
      clave,
      presentacion: "AVISO",
      estadoHttp: 422,
    });
    expect(errorDeCodigo(codigo as keyof typeof CLAVES_DE_ERRORES_DE_CATALOGO)).toEqual({
      codigo,
      clave,
      presentacion: "AVISO",
    });
  });

  it("el código que exige parámetros está en la tabla pública, pero sin ellos `errorDeCodigo` cierra con el genérico", () => {
    expect(CODIGOS_PUBLICOS.CATALOGO_PRECIO_DESACTUALIZADO).toEqual({
      clave: "catalogo.precio.vigente_ahora",
      presentacion: "AVISO",
      estadoHttp: 422,
    });
    expect(errorDeCodigo("CATALOGO_PRECIO_DESACTUALIZADO")).toEqual(
      errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
    );
  });

  it("los parámetros que cada código declara son exactamente los marcadores de su texto (y solo hay para los que tienen marcadores)", () => {
    for (const [codigo, clave] of Object.entries(CLAVES_DE_ERRORES_DE_CATALOGO)) {
      const texto: { porDefecto: string; marcadores?: readonly string[] } =
        CATALOGO_DE_TEXTOS[clave];
      const declarados = PARAMETROS_DE_CATALOGO[codigo as keyof typeof PARAMETROS_DE_CATALOGO];
      expect(declarados ?? []).toEqual(texto.marcadores ?? []);
    }
  });
});
