import { describe, expect, it } from "vitest";
import { CODIGOS_PUBLICOS } from "../capacidades/experiencia/respuesta";
import type { CodigoFiscal } from "../capacidades/experiencia/respuesta-fiscal";
import { CATALOGO_DE_TEXTOS } from "../capacidades/vocabulario/catalogo";
import { err, ok } from "../primitivas/resultado/resultado";
import { FISCAL_POR_CAUSA_DE_ARCA } from "./errores-fiscales-de-arca";
import {
  CODIGOS_DE_CONFIGURACION_SIN_TEXTO,
  FISCAL_POR_ERROR_CON_CODIGO,
  FISCAL_POR_ERROR_DE_TEXTO,
  aRespuestaFiscal,
  traducirErrorFiscal,
  traducirMensajeDeArca,
} from "./errores-fiscales";

/**
 * El traductor de los errores del facturador (ADR-016). Lo que más importa: (1) todo error de negocio de fiscal sale
 * con un código público que tiene su texto, (2) nada interno llega a la pantalla (ni el nombre de una restricción, ni un
 * SQLSTATE, ni el texto crudo de ARCA) y (3) el motivo del guard (`SIN_PERMISO`) pasa tal cual. Que no quede un error
 * del módulo sin traducir lo exige el compilador (las tablas son `Record` sobre la unión de errores).
 */

/** Los códigos públicos de una tabla: sin los defectos (`null`) ni los que todavía no tienen texto aprobado. */
const conCodigoPublico = (valores: readonly (string | null)[]): CodigoFiscal[] =>
  valores.filter((c): c is CodigoFiscal => c !== null && c !== "SIN_TEXTO_APROBADO");

const registrados: string[] = [];
const dependencias = {
  registrar: (detalle: string) => registrados.push(detalle),
  azar: () => new Uint8Array([1, 2, 3, 4]),
};

describe("las tablas de traducción", () => {
  it("cada error de negocio traducido apunta a un código público fiscal con su texto en el catálogo", () => {
    const codigos = [
      ...conCodigoPublico(Object.values(FISCAL_POR_ERROR_DE_TEXTO)),
      ...Object.values(FISCAL_POR_ERROR_CON_CODIGO),
    ];
    expect(codigos.length).toBeGreaterThan(40);
    for (const codigo of codigos) {
      expect(codigo).toMatch(/^FISCAL_[A-Z_]+$/);
      expect(CODIGOS_PUBLICOS[codigo].presentacion).toBe("AVISO");
      expect(Object.hasOwn(CATALOGO_DE_TEXTOS, CODIGOS_PUBLICOS[codigo].clave)).toBe(true);
    }
  });

  it("los únicos defectos (sin código público) son los que vienen de una restricción de la base, de un pedido armado a mano o de la clave guardada que no se descifra", () => {
    const defectos = Object.entries(FISCAL_POR_ERROR_DE_TEXTO)
      .filter(([, codigo]) => codigo === null)
      .map(([error]) => error)
      .sort();
    expect(defectos).toEqual([
      // El modelo de impresión: un CAE sin 14 dígitos (no hay QR posible) es un dato que la persona no puede corregir.
      "CAE_INVALIDO",
      // Certificados: la clave guardada no se descifra (clave maestra equivocada o fila alterada); la persona no puede corregirlo.
      "CLAVE_ILEGIBLE",
      // El listado de un cliente: el cliente viene del enlace de su ficha; un id mal formado es un pedido armado a mano.
      "CLIENTE_INVALIDO",
      "COMPROBANTE_ALTA_INVALIDA",
      "COMPROBANTE_ASOCIADO_INVALIDO",
      // El modelo de impresión: pedir uno que no está autorizado es un pedido armado a mano (la pantalla solo ofrece imprimir los autorizados).
      "COMPROBANTE_NO_AUTORIZADO",
      // Configuración fiscal: la base no repite el número de versión, y una sucursal ajena es un pedido armado a mano (sin oráculo).
      "NUMERO_DE_VERSION_INVALIDO",
      "SUCURSAL_DE_OTRA_EMPRESA",
      // El tope de consumidor final: sin una versión vigente (la 0153 siembra la 1 y nada se borra) es la base rota; la persona no puede corregirlo.
      "TOPE_DE_CONSUMIDOR_FINAL_NO_DISPONIBLE",
      // El modelo de impresión: una versión de representación que este código no sabe dibujar (lista cerrada, `modelo-de-impresion.ts`).
      "VERSION_DE_REPRESENTACION_DESCONOCIDA",
    ]);
  });

  it("todo código fiscal público lo usa algún error (ninguno queda sin camino)", () => {
    const usados = new Set<string>([
      ...conCodigoPublico(Object.values(FISCAL_POR_ERROR_DE_TEXTO)),
      ...Object.values(FISCAL_POR_ERROR_CON_CODIGO),
      ...conCodigoPublico(Object.values(FISCAL_POR_CAUSA_DE_ARCA)),
    ]);
    // Los que arma la entrada de la web y no el módulo (`entradas-de-facturacion.ts`).
    const delBorde = new Set(["FISCAL_DATOS_INVALIDOS", "FISCAL_CONFIGURACION_DATOS_INVALIDOS"]);
    // Lo arma la pantalla de facturar la estadía (`factura-de-estadia-web.ts`); lo comprueba `facturacion-factura-de-estadia.test.ts`.
    usados.add("FISCAL_SENA_EN_TRAMITE");
    // Lo arma la pantalla de facturar la seña (`factura-de-sena-web.ts`); también lo comprueba esa prueba de integración.
    usados.add("FISCAL_SENA_SUPERA_LO_PENDIENTE");
    usados.add("FISCAL_SENA_DE_RESERVA_CANCELADA");
    usados.add("FISCAL_SENA_CON_DEVOLUCIONES");
    // El tope de las notas elige el código según haya o no algo en trámite (`errores-fiscales-de-notas.ts`).
    usados.add("FISCAL_NOTA_EN_TRAMITE");
    for (const codigo of Object.keys(CODIGOS_PUBLICOS).filter((c) => c.startsWith("FISCAL_"))) {
      expect(usados.has(codigo) || delBorde.has(codigo), codigo).toBe(true);
    }
  });
});

describe("el receptor de una factura: qué campo marcar (Q21)", () => {
  it("cada error del receptor trae el campo que hay que corregir", () => {
    expect(traducirErrorFiscal({ codigo: "RECEPTOR_INVALIDO", campo: "domicilio" })).toEqual({
      codigo: "FISCAL_RECEPTOR_INVALIDO",
      campo: "receptor.domicilio",
    });
    expect(traducirErrorFiscal({ codigo: "RECEPTOR_INVALIDO_PARA_A" })).toEqual({
      codigo: "FISCAL_RECEPTOR_INVALIDO_PARA_A",
      campo: "receptor.documento",
    });
    expect(traducirErrorFiscal({ codigo: "RECEPTOR_IGUAL_AL_EMISOR" })).toEqual({
      codigo: "FISCAL_RECEPTOR_IGUAL_AL_EMISOR",
      campo: "receptor.documento",
    });
    expect(traducirErrorFiscal({ codigo: "RECEPTOR_NO_CATEGORIZADO_NO_SOPORTADO" })).toEqual({
      codigo: "FISCAL_RECEPTOR_NO_CATEGORIZADO",
      campo: "receptor.condicionIva",
    });
  });
});

describe("la configuración fiscal (D-43)", () => {
  it("los errores de datos salen como «Revisá los datos marcados» (D-67) con el campo del formulario, y NO como los datos de las facturas", () => {
    const campos: Record<string, string> = {
      RAZON_SOCIAL_INVALIDA: "razonSocial",
      CONDICION_IVA_INVALIDA: "condicionIva",
      INICIO_DE_ACTIVIDADES_INVALIDO: "inicioActividades",
      CALLE_INVALIDA: "domicilio.calle",
      NUMERO_INVALIDO: "domicilio.numero",
      PISO_INVALIDO: "domicilio.piso",
      DEPARTAMENTO_INVALIDO: "domicilio.departamento",
      LOCALIDAD_INVALIDA: "domicilio.localidad",
      PROVINCIA_INVALIDA: "domicilio.provincia",
      CODIGO_POSTAL_INVALIDO: "domicilio.codigoPostal",
      PUNTO_DE_VENTA_NUMERO_INVALIDO: "numero",
      VIGENCIA_RETROACTIVA: "vigenteDesde",
      INSTANTE_INVALIDO: "vigenteDesde",
    };
    for (const [error, campo] of Object.entries(campos)) {
      expect(traducirErrorFiscal(error), error).toEqual({
        codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
        campo,
      });
    }
    expect(CATALOGO_DE_TEXTOS["error.fiscal_configuracion_datos_invalidos"].porDefecto).toBe(
      "Revisá los datos marcados.",
    );
    // El texto de las facturas no cambia.
    expect(CATALOGO_DE_TEXTOS["error.fiscal_datos_invalidos"].porDefecto).toMatch(
      /^Revisá los datos del comprobante/,
    );
  });

  it("faltan datos obligatorios: apunta al primer campo que falta, con los nombres del formulario", () => {
    const faltan = (faltantes: string[]) =>
      traducirErrorFiscal({ codigo: "DATOS_FISCALES_INCOMPLETOS", faltantes });
    expect(faltan(["razonSocial", "inicioActividades"])).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "razonSocial",
    });
    expect(faltan(["condicionIva"])).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "condicionIva",
    });
    expect(faltan(["domicilioFiscalId", "inicioActividades"])).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "domicilio",
    });
    expect(faltan(["inicioActividades"])).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "inicioActividades",
    });
    expect(faltan(["ingresosBrutos"])).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "ingresosBrutos",
    });
    // Sin faltantes (no pasa: el dominio siempre informa uno): el código sin campo.
    expect(faltan([])).toEqual({ codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS" });
  });

  it("D-115/D-116: errores de Ingresos Brutos al guardar marcan su campo; emitir sin declararlo sale con el texto ya aprobado de «faltan los datos fiscales»", () => {
    expect(traducirErrorFiscal("IIBB_NUMERO_INVALIDO")).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "iibbNumero",
    });
    expect(traducirErrorFiscal("IIBB_CONDICION_INVALIDA")).toEqual({
      codigo: "FISCAL_CONFIGURACION_DATOS_INVALIDOS",
      campo: "iibbCondicion",
    });
    expect(traducirErrorFiscal("INGRESOS_BRUTOS_SIN_DECLARAR")).toEqual({
      codigo: "FISCAL_SIN_DATOS_FISCALES",
    });
    expect(CATALOGO_DE_TEXTOS["error.fiscal_sin_datos_fiscales"].porDefecto).toBe(
      "Faltan los datos fiscales confirmados de la empresa.",
    );
  });

  it("D-77: pasar a producción un punto de venta que ARCA no habilita sale con su código y su texto aprobado (DEC-0741)", () => {
    const casos = [
      ["PUNTO_DE_VENTA_NO_HABILITADO_EN_ARCA", "FISCAL_PUNTO_DE_VENTA_NO_HABILITADO_EN_ARCA"],
      ["SIN_PUNTOS_DE_VENTA_EN_ARCA", "FISCAL_ARCA_SIN_PUNTOS_DE_VENTA"],
      ["PUNTO_DE_VENTA_BLOQUEADO_EN_ARCA", "FISCAL_PUNTO_DE_VENTA_BLOQUEADO_EN_ARCA"],
      ["PUNTO_DE_VENTA_DADO_DE_BAJA_EN_ARCA", "FISCAL_PUNTO_DE_VENTA_DADO_DE_BAJA_EN_ARCA"],
      ["PUNTO_DE_VENTA_SOLO_CAEA_EN_ARCA", "FISCAL_PUNTO_DE_VENTA_SOLO_CAEA_EN_ARCA"],
    ] as const;
    for (const [error, codigo] of casos) {
      expect(traducirErrorFiscal(error), error).toEqual({ codigo });
      const r = aRespuestaFiscal(err(error), dependencias, () => null);
      expect(r, error).toMatchObject({ ok: false, error: { codigo } });
      // Sale con su código público y no como un error inesperado.
      expect(r, error).not.toMatchObject({ error: { codigo: "ERROR_INTERNO" } });
    }
  });

  it("los textos aprobados el 18/11/2026 (DEC-0741), tal cual, con su uso y su fuente", () => {
    const textos = {
      "error.fiscal_punto_de_venta_no_habilitado_en_arca":
        "ARCA no tiene este punto de venta para facturar por web services. Dalo de alta en ARCA con este número, o corregí el número.",
      "error.fiscal_arca_sin_puntos_de_venta":
        "Este CUIT no tiene ningún punto de venta para facturar por web services en ARCA. Dalo de alta en ARCA y volvé a intentar.",
      "error.fiscal_punto_de_venta_bloqueado_en_arca":
        "Este punto de venta está bloqueado en ARCA. Regularizalo en ARCA y volvé a intentar.",
      "error.fiscal_punto_de_venta_dado_de_baja_en_arca":
        "Este punto de venta está dado de baja en ARCA. Dalo de alta de nuevo en ARCA o usá otro número.",
      "error.fiscal_punto_de_venta_solo_caea_en_arca":
        "Este punto de venta es solo para CAEA en ARCA. Para facturar necesitás uno de CAE: dalo de alta en ARCA.",
      "error.fiscal_arca_cuit_no_representada":
        "El certificado cargado no corresponde al CUIT de este emisor. Revisá el CUIT o cargá el certificado de ese CUIT.",
      "error.fiscal_arca_certificado_vencido":
        "El certificado de ARCA está vencido. Generá uno nuevo en ARCA y cargalo.",
      "error.fiscal_arca_problema_del_sistema":
        "El sistema no pudo comunicarse con ARCA por un problema propio, no de tu cuenta en ARCA. Avisá a soporte.",
    } as const;
    for (const [clave, texto] of Object.entries(textos)) {
      const definicion = CATALOGO_DE_TEXTOS[clave as keyof typeof textos];
      expect(definicion.porDefecto, clave).toBe(texto);
      expect(definicion.fuente, clave).toEqual({ decision: "DEC-0741" });
      expect(definicion.usos, clave).toEqual([
        {
          como: "FUNCION",
          archivo: "src/composicion/errores-fiscales.ts",
          nombre: "traducirErrorFiscal",
        },
      ]);
    }
    // El texto del rechazo 10005 de una factura no cambia.
    expect(CATALOGO_DE_TEXTOS["fiscal.arca.punto_de_venta_no_habilitado"].porDefecto).toBe(
      "El punto de venta no está habilitado en ARCA para facturar con web service.",
    );
    // T7 está aprobado como texto pero NO se conecta en este cambio: la clave no existe.
    expect(Object.keys(CATALOGO_DE_TEXTOS)).not.toContain(
      "error.fiscal_arca_certificado_no_reconocido",
    );
  });

  it("reusa lo ya aprobado: motivo obligatorio, identificador mal armado y versión desactualizada", () => {
    expect(traducirErrorFiscal("MOTIVO_OBLIGATORIO")).toEqual({
      codigo: "FISCAL_MOTIVO_INVALIDO",
      campo: "motivo",
    });
    expect(traducirErrorFiscal("ID_INVALIDO")).toEqual({ codigo: "FISCAL_PEDIDO_SIN_IDENTIFICAR" });
    expect(traducirErrorFiscal("VERSION_DESACTUALIZADA")).toEqual({
      codigo: "FISCAL_VERSION_DESACTUALIZADA",
    });
  });

  it("los códigos sin texto aprobado son estos: salen sin cambios (inesperado con referencia) hasta que el dueño los apruebe", () => {
    expect([...CODIGOS_DE_CONFIGURACION_SIN_TEXTO].sort()).toEqual(
      [
        // Datos fiscales y puntos de venta.
        "DATOS_FISCALES_NO_ENCONTRADOS",
        "DOMICILIO_NO_ENCONTRADO",
        "EMISOR_NO_ENCONTRADO",
        "ID_EN_USO",
        // El certificado de ARCA: generar el pedido y cargar el certificado.
        "ALIAS_INVALIDO",
        "CADENA_NO_CONFIABLE",
        "CERTIFICADO_ILEGIBLE",
        "CERTIFICADO_NO_ENCONTRADO",
        "CERTIFICADO_VENCIDO",
        "CERTIFICADO_YA_CARGADO",
        "CUIT_INVALIDO",
        "NO_CORRESPONDE_AL_TITULAR",
        "NO_CORRESPONDE_A_LA_CLAVE",
        "ORGANIZACION_INVALIDA",
        "PEDIDO_NO_PENDIENTE",
      ].sort(),
    );
    for (const error of CODIGOS_DE_CONFIGURACION_SIN_TEXTO) {
      expect(traducirErrorFiscal(error), error).toBe(error);
      const respuesta = aRespuestaFiscal(err(error), dependencias, () => null);
      expect(respuesta, error).toMatchObject({
        ok: false,
        error: { codigo: "ERROR_INTERNO", referencia: expect.stringMatching(/^PD-/) as string },
      });
    }
  });
});

describe("textos de puntos de venta (D-66) y borrador viejo (D-68)", () => {
  it.each([
    ["PUNTO_DE_VENTA_DUPLICADO", "Ya existe un punto de venta con ese número.", "numero"],
    [
      "PUNTO_DE_VENTA_NUMERO_INMUTABLE",
      "Este punto de venta ya emitió comprobantes: el número no se puede cambiar.",
      "numero",
    ],
    ["PUNTO_DE_VENTA_SIN_DOMICILIO", "Para activarlo, cargá un domicilio.", "domicilio"],
  ])(
    "%s sale con su código, el texto aprobado y el campo %s, sin referencia",
    (error, texto, campo) => {
      registrados.length = 0;
      expect(traducirErrorFiscal(error)).toEqual({ codigo: `FISCAL_${error}`, campo });
      const r = aRespuestaFiscal(err(error), dependencias, () => 0);
      expect(r).toMatchObject({
        ok: false,
        error: { codigo: `FISCAL_${error}`, presentacion: "AVISO", campo },
      });
      expect(r.ok ? "" : CATALOGO_DE_TEXTOS[r.error.clave].porDefecto).toBe(texto);
      expect(registrados).toEqual([]);
    },
  );

  it("D-68: YA_HAY_BORRADOR y VERSION_CONFIRMADA_INMUTABLE (pantalla con datos viejos) se dicen como versión desactualizada, sin texto nuevo", () => {
    for (const error of ["YA_HAY_BORRADOR", "VERSION_CONFIRMADA_INMUTABLE"]) {
      expect(traducirErrorFiscal(error), error).toEqual(
        traducirErrorFiscal("VERSION_DESACTUALIZADA"),
      );
      expect(traducirErrorFiscal(error), error).toEqual({
        codigo: "FISCAL_VERSION_DESACTUALIZADA",
      });
    }
  });
});

describe("traducirErrorFiscal", () => {
  it("un error de texto pasa a su código", () => {
    expect(traducirErrorFiscal("SIN_CERTIFICADO_VIGENTE")).toEqual({
      codigo: "FISCAL_SIN_CERTIFICADO",
    });
  });

  it("los motivos del facturador llevan el campo `motivo`", () => {
    expect(traducirErrorFiscal("MOTIVO_DE_DESCARTE_INVALIDO")).toEqual({
      codigo: "FISCAL_MOTIVO_INVALIDO",
      campo: "motivo",
    });
    expect(traducirErrorFiscal({ codigo: "MOTIVO_INVALIDO" })).toEqual({
      codigo: "FISCAL_MOTIVO_INVALIDO",
      campo: "motivo",
    });
  });

  it("un renglón se señala con su posición base uno y el campo", () => {
    expect(
      traducirErrorFiscal({ codigo: "RENGLON_INVALIDO", posicion: 2, campo: "cantidad" }),
    ).toEqual({ codigo: "FISCAL_RENGLON_INVALIDO", campo: "renglon3.cantidad" });
    expect(traducirErrorFiscal({ codigo: "FALTA_ALICUOTA", posicion: 0 })).toEqual({
      codigo: "FISCAL_FALTA_ALICUOTA",
      campo: "renglon1.alicuota",
    });
    expect(traducirErrorFiscal({ codigo: "ALICUOTA_EN_LETRA_C", posicion: 4 })).toEqual({
      codigo: "FISCAL_ALICUOTA_EN_LETRA_C",
      campo: "renglon5.alicuota",
    });
  });

  it("un campo del receptor se señala como `receptor.<campo>`", () => {
    expect(traducirErrorFiscal({ codigo: "RECEPTOR_INVALIDO", campo: "documento" })).toEqual({
      codigo: "FISCAL_RECEPTOR_INVALIDO",
      campo: "receptor.documento",
    });
  });

  it("un criterio inválido del listado apunta al filtro", () => {
    expect(traducirErrorFiscal("CLAVE_DE_PAGINA_INVALIDA")).toEqual({
      codigo: "FISCAL_FILTRO_INVALIDO",
      campo: "despuesDe",
    });
  });

  it("un comprobante «de otra empresa» se dice igual que uno que no existe", () => {
    expect(traducirErrorFiscal({ codigo: "ASOCIADO_DE_OTRA_EMPRESA" })).toEqual(
      traducirErrorFiscal("COMPROBANTE_NO_ENCONTRADO"),
    );
  });

  it("el resultado de ARCA al resincronizar (SERVICIO_NO_DISPONIBLE...) se traduce y su detalle no viaja", () => {
    const traducido = traducirErrorFiscal({
      codigo: "SERVICIO_NO_DISPONIBLE",
      detalle: "no se pudieron obtener las credenciales del emisor",
    });
    expect(traducido).toEqual({ codigo: "FISCAL_ARCA_NO_DISPONIBLE" });
  });

  it.each([
    ["el motivo del guard", "SIN_PERMISO"],
    ["la empresa que no opera", { codigo: "EMPRESA_NO_OPERA", motivo: "EMPRESA_SUSPENDIDA" }],
    ["un error de persistencia", { tipo: "Unicidad", restriccion: "comprobante_origen_uk" }],
    ["un defecto del módulo", "COMPROBANTE_ALTA_INVALIDA"],
    ["un texto que nadie conoce", "ALGO_QUE_NO_EXISTE"],
    ["un nombre del prototipo", "constructor"],
    ["algo que no es un error", 42],
    ["nada", null],
  ])("%s pasa sin cambios", (_caso, error) => {
    expect(traducirErrorFiscal(error)).toBe(error);
  });
});

describe("aRespuestaFiscal", () => {
  it("el éxito sale presentado por quien llama", () => {
    expect(aRespuestaFiscal(ok({ id: "x", interno: "y" }), dependencias, (v) => v.id)).toEqual({
      ok: true,
      dato: "x",
    });
  });

  it("un error de negocio sale con su código y su texto, sin referencia ni registro", () => {
    registrados.length = 0;
    const r = aRespuestaFiscal(err("SERIE_BLOQUEADA"), dependencias, () => 0);
    expect(r).toEqual({
      ok: false,
      error: {
        codigo: "FISCAL_SERIE_BLOQUEADA",
        clave: "error.fiscal_serie_bloqueada",
        presentacion: "AVISO",
      },
    });
    expect(registrados).toEqual([]);
  });

  it("SIN_PERMISO sale como motivo del guard (la pantalla oculta la acción por su código)", () => {
    const r = aRespuestaFiscal(err("SIN_PERMISO"), dependencias, () => 0);
    expect(r).toMatchObject({
      ok: false,
      error: { codigo: "SIN_PERMISO", presentacion: "POR_QUE_NO_PUEDO" },
    });
  });

  it.each([
    ["una restricción de la base", { tipo: "Unicidad", restriccion: "comprobante_origen_uk" }],
    ["un SQLSTATE", { tipo: "Inesperado", sqlstate: "40001", mensaje: "could not serialize" }],
    ["un defecto del módulo", "COMPROBANTE_ALTA_INVALIDA"],
    ["una excepción", new Error("connection to postgres://usuario:clave@host/base failed")],
  ])("%s sale como error inesperado con referencia y SIN detalle", (_caso, error) => {
    registrados.length = 0;
    const r = aRespuestaFiscal(err(error), dependencias, () => 0);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.codigo).toBe("ERROR_INTERNO");
    expect(r.error.referencia).toMatch(/^PD-/);
    const salida = JSON.stringify(r);
    for (const interno of [
      "comprobante_origen_uk",
      "40001",
      "serialize",
      "COMPROBANTE_ALTA",
      "postgres://",
      "clave@",
    ]) {
      expect(salida).not.toContain(interno);
    }
    // El detalle sí queda en el registro del servidor, con la misma referencia.
    expect(registrados).toHaveLength(1);
    expect(registrados[0]).toContain(r.error.referencia);
  });
});

describe("traducirMensajeDeArca: lo que ARCA contestó, sin su texto crudo", () => {
  const CRUDO = "Texto crudo de ARCA con el CUIT 20111111112 y la ruta /ws/internos";

  it("un código que el módulo conoce sale con su texto propio", () => {
    expect(traducirMensajeDeArca({ clase: "ERROR", codigo: 10013, texto: CRUDO })).toEqual({
      clase: "ERROR",
      codigo: 10013,
      clave: "fiscal.arca.receptor_para_a",
    });
    expect(traducirMensajeDeArca({ clase: "OBSERVACION", codigo: 10237, texto: CRUDO })).toEqual({
      clase: "OBSERVACION",
      codigo: 10237,
      clave: "fiscal.arca.nota_mayor_que_el_comprobante",
    });
  });

  it.each([
    [600, "fiscal.arca.autorizacion"],
    [601, "fiscal.arca.autorizacion"],
    [500, "fiscal.arca.problema_interno"],
    [502, "fiscal.arca.problema_interno"],
    [602, "fiscal.arca.sin_datos"],
    [10016, "fiscal.arca.fuera_de_secuencia"],
  ] as const)("el código %i se dice por su categoría", (codigo, clave) => {
    expect(traducirMensajeDeArca({ clase: "ERROR", codigo, texto: CRUDO })).toEqual({
      clase: "ERROR",
      codigo,
      clave,
    });
  });

  it.each([
    ["ERROR", "fiscal.arca.error_generico"],
    ["OBSERVACION", "fiscal.arca.observacion_generica"],
    ["EVENTO", "fiscal.arca.evento_generico"],
  ] as const)(
    "un código desconocido (%s) sale con el texto general y el código como marcador",
    (clase, clave) => {
      expect(traducirMensajeDeArca({ clase, codigo: 99999, texto: CRUDO })).toEqual({
        clase,
        codigo: 99999,
        clave,
        marcadores: { codigo: "99999" },
      });
    },
  );

  it("el texto crudo no sale nunca, y todo texto devuelto existe en el catálogo", () => {
    for (const codigo of [500, 600, 602, 10013, 10016, 10237, 10242, 99999]) {
      for (const clase of ["ERROR", "OBSERVACION", "EVENTO"] as const) {
        const salida = traducirMensajeDeArca({ clase, codigo, texto: CRUDO });
        expect(JSON.stringify(salida)).not.toContain("CUIT");
        expect(JSON.stringify(salida)).not.toContain("/ws/internos");
        expect(Object.hasOwn(CATALOGO_DE_TEXTOS, salida.clave)).toBe(true);
      }
    }
  });
});

describe("la causa de un error de ARCA elige el texto; el código sigue siendo el de siempre", () => {
  const error = (codigo: string, causa?: unknown) => ({
    codigo,
    detalle: "el detalle no viaja",
    ...(causa === undefined ? {} : { causa }),
  });

  it.each([
    ["CUIT_NO_REPRESENTADA", "FISCAL_ARCA_CUIT_NO_REPRESENTADA"],
    ["CERTIFICADO_VENCIDO", "FISCAL_ARCA_CERTIFICADO_VENCIDO"],
    ["PROBLEMA_DEL_SISTEMA", "FISCAL_ARCA_PROBLEMA_DEL_SISTEMA"],
  ] as const)(
    "la causa %s sale como %s, con cualquiera de los códigos de ARCA",
    (causa, esperado) => {
      for (const codigo of [
        "SERVICIO_NO_DISPONIBLE",
        "SIN_CREDENCIAL",
        "AUTORIZACION_DEL_SERVICIO_FALTANTE",
      ]) {
        expect(traducirErrorFiscal(error(codigo, causa)), `${codigo} ${causa}`).toEqual({
          codigo: esperado,
        });
      }
    },
  );

  it("las dos causas sin texto aprobado o sin conectar dan EXACTAMENTE lo mismo que sin causa", () => {
    for (const causa of ["CERTIFICADO_NO_RECONOCIDO", "PUNTO_DE_VENTA_NO_HABILITADO"]) {
      for (const codigo of [
        "SERVICIO_NO_DISPONIBLE",
        "SIN_CREDENCIAL",
        "AUTORIZACION_DEL_SERVICIO_FALTANTE",
      ]) {
        expect(traducirErrorFiscal(error(codigo, causa)), `${codigo} ${causa}`).toEqual(
          traducirErrorFiscal(error(codigo)),
        );
      }
    }
    expect(traducirErrorFiscal(error("SIN_CREDENCIAL", "CERTIFICADO_NO_RECONOCIDO"))).toEqual({
      codigo: "FISCAL_ARCA_CERTIFICADO_NO_SIRVE",
    });
    expect(
      traducirErrorFiscal(error("SERVICIO_NO_DISPONIBLE", "PUNTO_DE_VENTA_NO_HABILITADO")),
    ).toEqual({
      codigo: "FISCAL_ARCA_NO_DISPONIBLE",
    });
  });

  it("una causa desconocida o mal formada se ignora: sale el texto del código", () => {
    for (const causa of [
      "OTRA",
      "",
      42,
      null,
      {},
      ["CERTIFICADO_VENCIDO"],
      "__proto__",
      "toString",
      "constructor",
    ]) {
      expect(
        traducirErrorFiscal(error("SERVICIO_NO_DISPONIBLE", causa)),
        JSON.stringify(causa),
      ).toEqual({
        codigo: "FISCAL_ARCA_NO_DISPONIBLE",
      });
    }
  });

  it("sin causa, cada código sale como siempre", () => {
    expect(traducirErrorFiscal(error("SERVICIO_NO_DISPONIBLE"))).toEqual({
      codigo: "FISCAL_ARCA_NO_DISPONIBLE",
    });
    expect(traducirErrorFiscal(error("SIN_CREDENCIAL"))).toEqual({
      codigo: "FISCAL_ARCA_CERTIFICADO_NO_SIRVE",
    });
    expect(traducirErrorFiscal(error("AUTORIZACION_DEL_SERVICIO_FALTANTE"))).toEqual({
      codigo: "FISCAL_ARCA_SERVICIO_NO_AUTORIZADO",
    });
    expect(traducirErrorFiscal(error("ACCESO_YA_EMITIDO"))).toEqual({
      codigo: "FISCAL_ARCA_ACCESO_EN_CURSO",
    });
  });

  it("un error que no es de ARCA no cambia por traer una causa, y la causa no hace aparecer un código desconocido", () => {
    expect(traducirErrorFiscal(error("CODIGO_QUE_NO_EXISTE", "CERTIFICADO_VENCIDO"))).toEqual(
      error("CODIGO_QUE_NO_EXISTE", "CERTIFICADO_VENCIDO"),
    );
  });

  it("de punta a punta: sale con el código público, el aviso y sin el detalle", () => {
    const r = aRespuestaFiscal(
      err(error("SIN_CREDENCIAL", "CERTIFICADO_VENCIDO")),
      dependencias,
      () => null,
    );
    expect(r).toEqual({
      ok: false,
      error: {
        codigo: "FISCAL_ARCA_CERTIFICADO_VENCIDO",
        clave: "error.fiscal_arca_certificado_vencido",
        presentacion: "AVISO",
      },
    });
  });
});

describe("el tope de las notas de crédito", () => {
  const traducir = (enTramite: string | null) =>
    traducirErrorFiscal({ codigo: "NOTA_SUPERA_LO_FACTURADO", enTramite, falta: "600.00" });

  it("con algo en trámite dice cuánto; sin nada en trámite, cuánto falta acreditar", () => {
    expect(traducir("50.00")).toEqual({
      codigo: "FISCAL_NOTA_EN_TRAMITE",
      parametros: { importe: "50.00" },
    });
    expect(traducir(null)).toEqual({
      codigo: "FISCAL_NOTA_SUPERA_LO_FACTURADO",
      parametros: { importe: "600.00" },
    });
  });
});
