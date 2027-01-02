import { describe, expect, expectTypeOf, it } from "vitest";
import type { EmpresaNoOpera } from "../../contexto/estados";
import type { MotivoDeRechazo } from "../permisos/guard";
import { CATALOGO_DE_TEXTOS, type ClaveDeTexto } from "../vocabulario/catalogo";
import { texto as textoDe } from "../vocabulario/vocabulario";
import { CLAVES_DE_ERRORES_DE_CAJA } from "./respuesta-de-caja";
import { CLAVES_DE_ERRORES_DE_RECETAS } from "./respuesta-de-recetas";
import { CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION } from "./respuesta-de-venta-sin-emision";
import { CLAVES_DE_ERRORES_DE_STOCK } from "./respuesta-de-stock";
import { CLAVES_DE_ERRORES_DE_CATALOGO, PARAMETROS_DE_CATALOGO } from "./respuesta-de-catalogo";
import { CLAVES_DE_ERRORES_DE_PRODUCCION } from "./respuesta-de-produccion";
import { CLAVES_DE_ERRORES_DE_CIERRE } from "./respuesta-de-cierre";
import { CLAVES_DE_ERRORES_DE_CLIENTES } from "./respuesta-de-clientes";
import { CLAVES_DE_ERRORES_DE_USUARIOS } from "./respuesta-de-usuarios";
import { CLAVES_DE_ERRORES_DE_COMPRAS } from "./respuesta-de-compras";
import { CLAVES_DE_ERRORES_DE_RESERVAS } from "./respuesta-de-reservas";
import { CLAVES_DE_ERRORES_DE_SALON } from "./respuesta-de-salon";
import { CLAVES_DE_ERRORES_DE_VENTAS, NOMBRES_DE_PERMISO_PUBLICOS } from "./respuesta-de-ventas";
import {
  CODIGOS_PUBLICOS,
  clasificarError,
  detalleDeFalla,
  errorDeCodigo,
  errorInesperado,
  errorPublicoDe,
  estadoHttpDe,
  type CodigoPublico,
} from "./respuesta";

/**
 * El núcleo puro del traductor único (ADR-016). Lo que más importa: (1) todo código público tiene su texto,
 * (2) lo inesperado no deja pasar NI UNA PALABRA del detalle, (3) lo conocido sale solo con su código.
 */
const codigos = Object.keys(CODIGOS_PUBLICOS) as CodigoPublico[];

describe("CODIGOS_PUBLICOS: contrato exhaustivo", () => {
  it("cada motivo del guard es un código público (el tipo lo exige; esto lo comprueba en ejecución)", () => {
    expectTypeOf<MotivoDeRechazo>().toExtend<CodigoPublico>();
    const motivos: MotivoDeRechazo[] = [
      "MODULO_EN_DESARROLLO",
      "MODULO_NO_ACTIVO",
      "MODULO_EN_SOLO_LECTURA",
      "SIN_CAPACIDAD",
      "SIN_PERMISO",
    ];
    for (const motivo of motivos) {
      expect(CODIGOS_PUBLICOS[motivo].presentacion).toBe("POR_QUE_NO_PUEDO");
      // El texto del motivo es el del guard, en un solo lugar: `motivo.<motivo>`.
      expect(CODIGOS_PUBLICOS[motivo].clave).toBe(`motivo.${motivo.toLowerCase()}`);
    }
  });

  it.each(codigos)("%s tiene un texto en el catálogo", (codigo) => {
    const clave = CODIGOS_PUBLICOS[codigo].clave;
    expect(Object.hasOwn(CATALOGO_DE_TEXTOS, clave)).toBe(true);
  });

  it("los errores de negocio usan `error.<código>` en minúsculas; los inesperados, el texto genérico", () => {
    for (const codigo of codigos) {
      const { clave, presentacion } = CODIGOS_PUBLICOS[codigo];
      // Los códigos de caja, de catálogo, de ventas, de stock, de compras y de clientes viven en el archivo de textos de su módulo, que exige su prefijo a toda clave (`catalogo.test.ts`): `caja.error.<…>`, `catalogo.error.<…>`, `ventas.error.<…>`, `cierre.error.<…>`, `stock.error.<…>`, `compras.error.<…>` y `clientes.error.<…>`; y los de recetas, `receta.error.<…>`; los de usuarios, `usuarios.error.<…>`; los de reservas, `reservas.error.<…>`;
      // El de producción reutiliza el texto ya aprobado de lotes (`lotes.error.sin_permiso`: «Esta acción no está permitida»), sin texto nuevo.
      if (
        presentacion === "AVISO" &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_CAJA, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_CATALOGO, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_PRODUCCION, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_CIERRE, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_COMPRAS, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_CLIENTES, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_USUARIOS, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_SALON, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_RESERVAS, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_VENTAS, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_STOCK, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_RECETAS, codigo) &&
        !Object.hasOwn(CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION, codigo)
      )
        expect(clave).toBe(`error.${codigo.toLowerCase()}`);
    }
    expect(CODIGOS_PUBLICOS.ERROR_INTERNO.clave).toBe("error.inesperado");
    expect(CODIGOS_PUBLICOS.NO_DISPONIBLE.clave).toBe("error.no_disponible");
    expect(CODIGOS_PUBLICOS.SESION_VENCIDA.clave).toBe("error.sesion_vencida");
    expect(CODIGOS_PUBLICOS.EMPRESA_NO_OPERA.clave).toBe("error.empresa_no_opera");
  });

  it("la tabla está congelada y nadie usa dos claves iguales por error en los de negocio", () => {
    expect(Object.isFrozen(CODIGOS_PUBLICOS)).toBe(true);
    const claves = codigos
      .filter((c) => CODIGOS_PUBLICOS[c].presentacion === "AVISO")
      .map((c) => CODIGOS_PUBLICOS[c].clave);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("cada presentación se asigna a lo que corresponde", () => {
    expect(CODIGOS_PUBLICOS.SESION_VENCIDA.presentacion).toBe("SESION");
    expect(CODIGOS_PUBLICOS.ERROR_INTERNO.presentacion).toBe("INESPERADO");
    expect(CODIGOS_PUBLICOS.NO_DISPONIBLE.presentacion).toBe("INESPERADO");
    expect(CODIGOS_PUBLICOS.EMPRESA_NO_OPERA.presentacion).toBe("POR_QUE_NO_PUEDO");
    expect(CODIGOS_PUBLICOS.PERSONA_DE_OTRO_USUARIO.presentacion).toBe("AVISO");
  });

  it("el estado HTTP de cada código", () => {
    expect(estadoHttpDe("ERROR_INTERNO")).toBe(500);
    expect(estadoHttpDe("NO_DISPONIBLE")).toBe(503);
    expect(estadoHttpDe("SESION_VENCIDA")).toBe(401);
    expect(estadoHttpDe("SIN_PERMISO")).toBe(403);
    expect(estadoHttpDe("MODULO_NO_ACTIVO")).toBe(403);
    expect(estadoHttpDe("EMPRESA_NO_OPERA")).toBe(422);
    expect(estadoHttpDe("INVITACION_VENCIDA")).toBe(422);
  });
});

describe("clasificarError", () => {
  it("un código de negocio o un motivo del guard (texto) es público", () => {
    expect(clasificarError("INVITACION_VENCIDA")).toEqual({
      tipo: "PUBLICO",
      codigo: "INVITACION_VENCIDA",
    });
    expect(clasificarError("SIN_PERMISO")).toEqual({ tipo: "PUBLICO", codigo: "SIN_PERMISO" });
  });

  it("un objeto con `codigo` conocido sale solo con el código (los ids y demás datos se descartan)", () => {
    const c = clasificarError({
      codigo: "ROL_DISTINTO_AL_ANTERIOR",
      empresaId: "11111111-1111-4111-8111-111111111111",
    });
    expect(c).toEqual({ tipo: "PUBLICO", codigo: "ROL_DISTINTO_AL_ANTERIOR" });
    expect(JSON.stringify(c)).not.toContain("1111");
  });

  it("el campo solo pasa si tiene forma de campo de formulario", () => {
    for (const campo of ["email", "empresa.cuit", "a_1", "datos.domicilio.calle"]) {
      expect(clasificarError({ codigo: "YA_ES_MIEMBRO", campo })).toEqual({
        tipo: "PUBLICO",
        codigo: "YA_ES_MIEMBRO",
        campo,
      });
    }
    for (const campo of [
      "",
      "Email",
      "1campo",
      "con espacio",
      "campo;drop",
      "a".repeat(65),
      "a.b.c.d.e",
      "a..b",
      42,
      null,
    ]) {
      expect(clasificarError({ codigo: "YA_ES_MIEMBRO", campo })).toStrictEqual({
        tipo: "PUBLICO",
        codigo: "YA_ES_MIEMBRO",
      });
    }
    // 64 caracteres exactos sí; la forma admite hasta cuatro tramos.
    expect(clasificarError({ codigo: "YA_ES_MIEMBRO", campo: "a".repeat(64) })).toHaveProperty(
      "campo",
    );
    expect(clasificarError({ codigo: "YA_ES_MIEMBRO", campo: "a.b.c.d" })).toHaveProperty("campo");
  });

  it("EMPRESA_NO_OPERA lleva el texto de su motivo (`motivo.empresa.<estado>`)", () => {
    const motivos: EmpresaNoOpera["motivo"][] = [
      "EMPRESA_EN_ALTA",
      "EMPRESA_SUSPENDIDA",
      "EMPRESA_CANCELADA",
      "EMPRESA_EN_BAJA",
      "TENANT_SUSPENDIDO",
    ];
    for (const motivo of motivos) {
      const c = clasificarError({ codigo: "EMPRESA_NO_OPERA", empresaId: "x", motivo });
      expect(c).toEqual({
        tipo: "PUBLICO",
        codigo: "EMPRESA_NO_OPERA",
        clave: `motivo.empresa.${motivo.toLowerCase()}`,
      });
      expect(Object.hasOwn(CATALOGO_DE_TEXTOS, (c as { clave: string }).clave)).toBe(true);
    }
  });

  it("EMPRESA_NO_OPERA con un motivo desconocido o sin motivo usa el texto genérico (y no trae una clave vacía)", () => {
    // Un arreglo con el nombre de un motivo se convertiría en ese texto al buscarlo: tampoco vale.
    for (const extra of [
      { motivo: "INVENTADO" },
      { motivo: 3 },
      { motivo: ["EMPRESA_EN_ALTA"] },
      { motivo: { toString: () => "EMPRESA_EN_ALTA" } },
      {},
    ]) {
      expect(clasificarError({ codigo: "EMPRESA_NO_OPERA", ...extra })).toStrictEqual({
        tipo: "PUBLICO",
        codigo: "EMPRESA_NO_OPERA",
      });
    }
    // El motivo de empresa solo vale para EMPRESA_NO_OPERA.
    expect(clasificarError({ codigo: "YA_ES_MIEMBRO", motivo: "EMPRESA_EN_ALTA" })).toStrictEqual({
      tipo: "PUBLICO",
      codigo: "YA_ES_MIEMBRO",
    });
  });

  it("lo que solo se convierte en un código al pasarlo a texto (un arreglo, un objeto con toString) no es un código", () => {
    expect(clasificarError(["SIN_PERMISO"]).tipo).toBe("INESPERADO");
    expect(clasificarError({ toString: () => "SIN_PERMISO" }).tipo).toBe("INESPERADO");
    expect(clasificarError({ codigo: ["SIN_PERMISO"] }).tipo).toBe("INESPERADO");
  });

  it("un motivo con nombre de propiedad heredada no cuenta como conocido", () => {
    expect(clasificarError({ codigo: "EMPRESA_NO_OPERA", motivo: "constructor" })).toEqual({
      tipo: "PUBLICO",
      codigo: "EMPRESA_NO_OPERA",
    });
    for (const raro of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(clasificarError(raro).tipo).toBe("INESPERADO");
      expect(clasificarError({ codigo: raro }).tipo).toBe("INESPERADO");
    }
  });

  it("los errores de persistencia son inesperados y su detalle queda para el registro", () => {
    const base = clasificarError({
      tipo: "Inesperado",
      sqlstate: "08006",
      mensaje: "password failed for pedernal_app",
    });
    expect(base).toEqual({
      tipo: "INESPERADO",
      detalle: "Inesperado 08006 password failed for pedernal_app",
    });
    expect(clasificarError({ tipo: "ConcurrenciaAgotada" })).toEqual({
      tipo: "INESPERADO",
      detalle: "ConcurrenciaAgotada",
    });
    expect(clasificarError({ tipo: "AccesoDenegado" }).tipo).toBe("INESPERADO");
    expect(clasificarError({ tipo: "Unicidad", restriccion: "persona_email_uk" })).toEqual({
      tipo: "INESPERADO",
      detalle: "Unicidad persona_email_uk",
    });
  });

  it("una excepción, un texto desconocido y cualquier otra cosa son inesperados", () => {
    expect(clasificarError(new TypeError("x es undefined"))).toEqual({
      tipo: "INESPERADO",
      detalle: "TypeError: x es undefined",
    });
    expect(clasificarError("TEXTO_QUE_NO_ES_UN_CODIGO")).toEqual({
      tipo: "INESPERADO",
      detalle: "TEXTO_QUE_NO_ES_UN_CODIGO",
    });
    for (const raro of [null, undefined, 42, {}, [], Symbol("x")]) {
      expect(clasificarError(raro).tipo).toBe("INESPERADO");
    }
  });
});

describe("detalleDeFalla", () => {
  it("un Error: nombre y mensaje; un texto: el texto; lo demás, un texto fijo", () => {
    expect(detalleDeFalla(new RangeError("fuera de rango"))).toBe("RangeError: fuera de rango");
    expect(detalleDeFalla("suelto")).toBe("suelto");
    expect(detalleDeFalla(7)).toBe("falla sin descripción");
    expect(detalleDeFalla({ sin: "tipo" })).toBe("falla sin descripción");
  });

  it("un objeto con `tipo` junta el tipo y los campos de texto que traiga, en ese orden", () => {
    expect(
      detalleDeFalla({ tipo: "Check", restriccion: "r", sqlstate: "23514", mensaje: "m" }),
    ).toBe("Check r 23514 m");
    expect(detalleDeFalla({ tipo: "Check", restriccion: null, mensaje: "m" })).toBe("Check m");
    expect(detalleDeFalla({ tipo: 5 })).toBe("falla sin descripción");
  });
});

describe("errorPublicoDe, errorInesperado y errorDeCodigo", () => {
  it("un código conocido sale con su clave y su presentación, sin referencia", () => {
    expect(errorPublicoDe({ tipo: "PUBLICO", codigo: "INVITACION_VENCIDA" })).toStrictEqual({
      codigo: "INVITACION_VENCIDA",
      clave: "error.invitacion_vencida",
      presentacion: "AVISO",
    });
  });

  it("el campo y el texto propio (el de un motivo de empresa) reemplazan a los de la tabla", () => {
    expect(
      errorPublicoDe({
        tipo: "PUBLICO",
        codigo: "EMPRESA_NO_OPERA",
        clave: "motivo.empresa.empresa_en_baja",
        campo: "empresa",
      }),
    ).toEqual({
      codigo: "EMPRESA_NO_OPERA",
      clave: "motivo.empresa.empresa_en_baja",
      presentacion: "POR_QUE_NO_PUEDO",
      campo: "empresa",
    });
  });

  it("lo inesperado sale con el código genérico y la referencia, y nada más", () => {
    expect(errorInesperado("PD-ABCD-0123", false)).toEqual({
      codigo: "ERROR_INTERNO",
      clave: "error.inesperado",
      presentacion: "INESPERADO",
      referencia: "PD-ABCD-0123",
    });
    expect(errorInesperado("PD-ABCD-0123", true)).toEqual({
      codigo: "NO_DISPONIBLE",
      clave: "error.no_disponible",
      presentacion: "INESPERADO",
      referencia: "PD-ABCD-0123",
    });
  });

  it("errorDeCodigo no trae campo ni referencia", () => {
    expect(errorDeCodigo("SIN_PERMISO")).toEqual({
      codigo: "SIN_PERMISO",
      clave: "motivo.sin_permiso",
      presentacion: "POR_QUE_NO_PUEDO",
    });
    expect(errorDeCodigo("SESION_VENCIDA")).toEqual({
      codigo: "SESION_VENCIDA",
      clave: "error.sesion_vencida",
      presentacion: "SESION",
    });
  });
});

describe("las claves de texto de los errores son del catálogo", () => {
  it("el tipo de la clave del error público es una clave del catálogo", () => {
    // En los dos sentidos y sin `any`, que juntos dicen «es exactamente ese tipo». NO usar `toEqualTypeOf` acá: compara por identidad las miles de claves de a pares, llena la caché del compilador
    // (16 millones) y `tsc` falla entero con «Excessive complexity» apenas el catálogo crece.
    const { clave } = errorDeCodigo("SIN_PERMISO");
    expectTypeOf(clave).not.toBeAny();
    expectTypeOf(clave).toExtend<ClaveDeTexto>();
    expectTypeOf<ClaveDeTexto>().toExtend<typeof clave>();
  });

  it("la comparación en dos sentidos rechaza una clave de más y una de menos", () => {
    expectTypeOf<ClaveDeTexto | "clave.que.no.existe">().not.toExtend<ClaveDeTexto>();
    expectTypeOf<ClaveDeTexto>().not.toExtend<Exclude<ClaveDeTexto, "error.sesion_vencida">>();
  });
});

describe("los parámetros públicos de un error (A1, T3: el importe vigente del precio que otra persona cambió)", () => {
  const con = (parametros: unknown, codigo = "CATALOGO_PRECIO_DESACTUALIZADO") =>
    clasificarError({ codigo, campo: "precio", parametros });

  it("pasa el importe declarado por el código, y solo ese", () => {
    expect(con({ importe: "13000.000000", otro: "1", precioId: "x" })).toEqual({
      tipo: "PUBLICO",
      codigo: "CATALOGO_PRECIO_DESACTUALIZADO",
      campo: "precio",
      parametros: { importe: "13000.000000" },
    });
    expect(con({ importe: "0" })).toHaveProperty("parametros", { importe: "0" });
    expect(con({ importe: "1.5" })).toHaveProperty("parametros", { importe: "1.5" });
  });

  describe("la fecha de los datos fiscales (dd/mm/aaaa, armada por el servidor)", () => {
    const fecha = (valor: unknown) =>
      clasificarError({
        codigo: "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES",
        parametros: { fecha: valor },
      });

    it("pasa una fecha real y solo el parámetro declarado", () => {
      expect(fecha("01/01/2026")).toHaveProperty("parametros", { fecha: "01/01/2026" });
      expect(fecha("29/02/2028")).toHaveProperty("parametros", { fecha: "29/02/2028" });
    });

    it("pasa también el borde del calendario: 28/02, 29/02 de un año bisiesto, 30/04, 31/12 y el primer y último día", () => {
      for (const v of ["28/02/2026", "29/02/2028", "30/04/2026", "31/12/2026", "01/01/2026"]) {
        expect(fecha(v)).toHaveProperty("parametros", { fecha: v });
      }
    });

    it.each([
      "2026-01-01",
      "1/1/2026",
      "01/01/26",
      "31/02/2026",
      "29/02/2025",
      "29/02/2027",
      "31/04/2026",
      "00/01/2026",
      "01/00/2026",
      "01/13/2026",
      "01/01/0000",
      "01/01/0001",
      "01/01/0050",
      "x01/01/2026",
      "123/01/2026",
      "01/01/2026 ",
      " 01/01/2026",
      "01/01/2026\n",
      "<b>01/01/2026</b>",
      "",
      20260101,
      null,
      undefined,
      ["01/01/2026"],
      { toString: () => "01/01/2026" },
    ])("descarta %j (no es una fecha real en esa forma)", (valor) => {
      expect(fecha(valor)).not.toHaveProperty("parametros");
    });

    it("un importe no pasa como fecha ni una fecha pasa como importe", () => {
      expect(
        clasificarError({
          codigo: "COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES",
          parametros: { importe: "1.00", fecha: "01/01/2026" },
        }),
      ).toHaveProperty("parametros", { fecha: "01/01/2026" });
      expect(con({ fecha: "01/01/2026" })).not.toHaveProperty("parametros");
    });
  });

  const GENERICO = { tipo: "PUBLICO", codigo: "CATALOGO_ACCION_NO_PERMITIDA" };

  it.each([
    ["texto libre", "Hola"],
    ["con signo", "-5.00"],
    ["con coma", "13000,00"],
    ["con exponente", "1e3"],
    ["con 7 decimales", "1.1234567"],
    ["con 19 enteros", "1".repeat(19)],
    ["fuera del rango de numeric(18,6)", "1".repeat(13)],
    ["vacío", ""],
    ["un número", 13000],
    ["marcado", "<b>1</b>"],
    ["con salto de línea final", "1\n"],
    ["con espacio", " 1"],
    ["con dígitos Unicode", "١٢٣"],
    ["con dígitos de ancho completo", "１２３"],
  ])(
    "un importe %s no pasa: el error CIERRA con el genérico, sin parámetros ni campo",
    (_caso, importe) => {
      expect(con({ importe })).toEqual(GENERICO);
    },
  );

  it("un importe malformado nunca deja el marcador `{importe}` en el texto que sale", () => {
    for (const importe of ["Hola", "1\n", "١٢٣", "-1", "1e3", 5, null, undefined]) {
      const c = con({ importe });
      if (c.tipo !== "PUBLICO") throw new Error("se esperaba un código público");
      const error = errorPublicoDe(c);
      expect(error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
      expect(error).not.toHaveProperty("parametros");
      expect(CATALOGO_DE_TEXTOS[error.clave].porDefecto).not.toContain("{importe}");
    }
  });

  it("sin parámetros, con parámetros que no son un objeto o sin el importe: el genérico", () => {
    expect(con(undefined)).toEqual(GENERICO);
    expect(con("13000.00")).toEqual(GENERICO);
    expect(con(null)).toEqual(GENERICO);
    expect(con({})).toEqual(GENERICO);
  });

  it("el código solo, como texto, también exige sus parámetros: el genérico", () => {
    expect(clasificarError("CATALOGO_PRECIO_DESACTUALIZADO")).toEqual(GENERICO);
    expect(errorDeCodigo("CATALOGO_PRECIO_DESACTUALIZADO").codigo).toBe(
      "CATALOGO_ACCION_NO_PERMITIDA",
    );
  });

  it("un `Clasificado` hecho a mano sin parámetros tampoco arma el código específico", () => {
    const error = errorPublicoDe({ tipo: "PUBLICO", codigo: "CATALOGO_PRECIO_DESACTUALIZADO" });
    expect(error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(error).not.toHaveProperty("campo");
  });

  it("un importe heredado por el prototipo no cuenta: solo valen los parámetros propios", () => {
    const heredado = Object.create({ importe: "13000.00" }) as unknown;
    expect(con(heredado)).toEqual(GENERICO);
  });

  it("un código que no declara parámetros los descarta aunque vengan bien formados", () => {
    expect(con({ importe: "1.00" }, "YA_ES_MIEMBRO")).not.toHaveProperty("parametros");
    expect(con({ importe: "1.00" }, "CATALOGO_PRECIO_INVALIDO")).not.toHaveProperty("parametros");
  });

  it.each(["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf"])(
    "un nombre heredado de Object.prototype (%s) no es un parámetro declarado ni un código público",
    (nombre) => {
      expect(Object.hasOwn(PARAMETROS_DE_CATALOGO, nombre)).toBe(false);
      expect(con({ importe: "1" }, nombre).tipo).toBe("INESPERADO");
      expect(clasificarError(nombre).tipo).toBe("INESPERADO");
    },
  );

  it("el error público lleva los parámetros que clasificó; sin ellos, no trae la clave", () => {
    const c = con({ importe: "13000.00" });
    if (c.tipo !== "PUBLICO") throw new Error("se esperaba un código público");
    expect(errorPublicoDe(c)).toEqual({
      codigo: "CATALOGO_PRECIO_DESACTUALIZADO",
      clave: "catalogo.precio.vigente_ahora",
      presentacion: "AVISO",
      campo: "precio",
      parametros: { importe: "13000.00" },
    });
    const sin = clasificarError("SIN_PERMISO");
    if (sin.tipo !== "PUBLICO") throw new Error("se esperaba un código público");
    expect(errorPublicoDe(sin)).not.toHaveProperty("parametros");
  });
});

describe("ningún texto visible de un código público parece un código ni deja un marcador sin su parámetro (DEC-PAN-122)", () => {
  const PARECE_CODIGO = /\b[A-ZÁÉÍÓÚÑ0-9]{2,}(?:_[A-ZÁÉÍÓÚÑ0-9]+)+\b/;
  it.each(codigos.filter((c) => c !== "EMPRESA_NO_OPERA"))("%s", (codigo) => {
    const { clave } = errorDeCodigo(codigo);
    const visible = textoDe({}, clave);
    expect(visible, clave).not.toMatch(PARECE_CODIGO);
    expect(visible, clave).not.toMatch(/\{[^}]*\}/);
  });

  it("los códigos que llevan parámetros se muestran completos, sin marcador, con el valor", () => {
    const e = errorPublicoDe({
      tipo: "PUBLICO",
      codigo: "SALON_MESA_SUPERPUESTA",
      parametros: { numero: "3" },
    });
    expect(textoDe({}, e.clave, e.parametros)).not.toMatch(/\{[^}]*\}/);
    expect(textoDe({}, e.clave, e.parametros)).toContain("3");
  });
});

describe("la forma de cada parámetro público: lista de permitidos, con sus bordes", () => {
  const conParametros = (codigo: CodigoPublico, parametros: Record<string, unknown>) =>
    clasificarError({ codigo, parametros });
  const generico = { tipo: "PUBLICO", codigo: "CATALOGO_ACCION_NO_PERMITIDA" };
  const pasa = (codigo: CodigoPublico, parametros: Record<string, string>) => {
    expect(conParametros(codigo, parametros), JSON.stringify(parametros)).toStrictEqual({
      tipo: "PUBLICO",
      codigo,
      parametros,
    });
  };
  const cierra = (codigo: CodigoPublico, parametros: Record<string, unknown>) => {
    expect(conParametros(codigo, parametros), JSON.stringify(parametros)).toStrictEqual(generico);
  };

  it("el nombre de un permiso es uno de la lista; cualquier otro texto cierra", () => {
    pasa("VENTAS_SIN_PERMISO_DE_CORTESIA", { permiso: NOMBRES_DE_PERMISO_PUBLICOS[0]! });
    cierra("VENTAS_SIN_PERMISO_DE_CORTESIA", { permiso: "Cualquier cosa" });
    cierra("VENTAS_SIN_PERMISO_DE_CORTESIA", { permiso: "10" });
  });

  it("«desde» y «hasta» son fechas `dd/mm/aaaa`, no importes", () => {
    pasa("STOCK_FECHA_FUERA_DE_RANGO", { desde: "01/01/2027", hasta: "31/01/2027" });
    cierra("STOCK_FECHA_FUERA_DE_RANGO", { desde: "10", hasta: "31/01/2027" });
    cierra("STOCK_FECHA_FUERA_DE_RANGO", { desde: "01/01/2027", hasta: "10" });
  });

  it("el saldo: signo opcional, hasta 12 enteros y 2 decimales, sin ceros de relleno", () => {
    for (const saldo of ["0", "5", "-5", "1.5", "12.34", "123", "-999999999999.99"]) {
      pasa("CAJA_EFECTIVO_NEGATIVO_AVISA", { saldo });
    }
    for (const saldo of [
      "x5",
      "5x",
      "--1",
      "+1",
      "01",
      "a",
      "1a",
      "1.",
      "1.234",
      "1.ab",
      "1000000000000",
      5,
    ]) {
      cierra("CAJA_EFECTIVO_NEGATIVO_AVISA", { saldo });
    }
  });

  it("la cantidad de stock: sin signo, hasta 14 enteros y 4 decimales", () => {
    const fecha = "01/01/2027";
    for (const cantidadDeStock of ["0", "5", "1.5", "123", "1.1234", "12345678901234"]) {
      pasa("STOCK_ENTRADA_PARECIDA_AVISA", { cantidadDeStock, fecha });
    }
    for (const cantidadDeStock of [
      "x5",
      "5x",
      "-1",
      "01",
      "a",
      "1a",
      "1.",
      "1.12345",
      "1.ab",
      "123456789012345",
      5,
    ]) {
      cierra("STOCK_ENTRADA_PARECIDA_AVISA", { cantidadDeStock, fecha });
    }
  });
});
