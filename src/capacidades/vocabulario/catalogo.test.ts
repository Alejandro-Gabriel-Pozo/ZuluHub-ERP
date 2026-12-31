import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import { campoConPosibleSecreto, type Dato } from "../../puertos/sin-secretos";
import type { EstadoEfectivo } from "../../contexto/estados";
import type { MotivoDeRechazo } from "../permisos/guard";
import type { RolDeEmpresa } from "../permisos/roles";
import { CLAVES_DE_ERRORES_FISCALES } from "../experiencia/respuesta-fiscal";
import {
  CATALOGO_DE_TEXTOS,
  LARGO_MAXIMO_DE_TEXTO,
  type ClaveDeTexto,
  type DefinicionDeTexto,
} from "./catalogo";

/**
 * El catálogo de textos por defecto (marcas y planes, §B.4 y §D «Vocabulario»). Las reglas de forma son
 * las que después aplica `validarVocabulario` a los reemplazos de una marca y que la base repite como
 * defensa en profundidad: se fijan acá desde el primer texto.
 */

const FORMATO_DE_CLAVE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,5}$/;
const MARCADOR = /\{([A-Za-z][A-Za-z0-9]*)\}/g;
const LARGO_MAXIMO_ABSOLUTO = 200;

const entradas = Object.entries(CATALOGO_DE_TEXTOS) as [ClaveDeTexto, DefinicionDeTexto][];

const marcadoresDe = (texto: string): string[] =>
  [...texto.matchAll(MARCADOR)].map((m) => m[1] ?? "").sort();

describe("el catálogo de textos: forma de cada clave y de cada texto", () => {
  it("no está vacío", () => {
    expect(entradas.length).toBeGreaterThan(0);
  });

  it.each(entradas)(
    "%s: clave bien formada, con prefijo del módulo dueño o transversal",
    (clave) => {
      expect(clave).toMatch(FORMATO_DE_CLAVE);
      expect(clave.length).toBeLessThanOrEqual(80);
    },
  );

  it.each(entradas)(
    "%s: texto por defecto no vacío, recortado, NFC y sin caracteres peligrosos",
    (_c, d) => {
      expect(d.porDefecto.length).toBeGreaterThan(0);
      expect(d.porDefecto).toBe(d.porDefecto.trim());
      expect(d.porDefecto).toBe(d.porDefecto.normalize("NFC"));
      // Ni control (\p{Cc}) ni formato (\p{Cf}: ancho cero, marcas bidireccionales), ni `<` ni `>`.
      expect(d.porDefecto).not.toMatch(/[\p{Cc}\p{Cf}]/u);
      expect(d.porDefecto).not.toMatch(/[<>]/);
    },
  );

  it.each(entradas)(
    "%s: el texto entra en su largo máximo, que no pasa el tope de la base",
    (_c, d) => {
      const maximo = d.largoMaximo ?? LARGO_MAXIMO_DE_TEXTO;
      expect(maximo).toBeGreaterThan(0);
      expect(maximo).toBeLessThanOrEqual(LARGO_MAXIMO_ABSOLUTO);
      expect([...d.porDefecto].length).toBeLessThanOrEqual(maximo);
    },
  );

  it.each(entradas)(
    "%s: los marcadores declarados son exactamente los que usa el texto",
    (_c, d) => {
      expect(marcadoresDe(d.porDefecto)).toEqual([...(d.marcadores ?? [])].sort());
    },
  );

  it("el largo máximo por defecto es 80", () => {
    expect(LARGO_MAXIMO_DE_TEXTO).toBe(80);
  });

  it("ninguna clave parece un secreto por su nombre (NOMBRE_DE_SECRETO): así se audita sin riesgo", () => {
    const comoCampos: Record<string, Dato> = Object.fromEntries(entradas.map(([c]) => [c, 1]));
    expect(campoConPosibleSecreto(comoCampos)).toBeNull();
  });

  it("hay un solo texto por clave y todas son distintas sin importar mayúsculas", () => {
    const claves = entradas.map(([c]) => c.toLowerCase());
    expect(new Set(claves).size).toBe(claves.length);
  });
});

describe("el catálogo de textos: lo que tiene que traer hoy", () => {
  const claves = entradas.map(([c]) => c);

  it("las claves de administración y los roles fijos de empresa", () => {
    expect(claves).toEqual(
      expect.arrayContaining([
        "modulo.administracion.nombre",
        "rol.gerente.nombre",
        "rol.administrador.nombre",
        "rol.operador.nombre",
      ]),
    );
  });

  it("un texto por cada rol de empresa y por cada motivo del guard, exactamente (el tipo lo verifica)", () => {
    expectTypeOf<
      Extract<ClaveDeTexto, `rol.${string}`>
    >().toEqualTypeOf<`rol.${Lowercase<RolDeEmpresa>}.nombre`>();
    expectTypeOf<Extract<ClaveDeTexto, `motivo.${string}`>>().toEqualTypeOf<
      | `motivo.${Lowercase<MotivoDeRechazo>}`
      // W5: el estado de una empresa que no opera (`motivo.empresa.<estado>`, [01] §6.3), uno por estado.
      | `motivo.empresa.${Lowercase<Exclude<EstadoEfectivo, "OPERA">>}`
    >();
    expect(
      claves.filter((c) => c.startsWith("motivo.") && !c.startsWith("motivo.empresa.")),
    ).toHaveLength(5);
    expect(claves.filter((c) => c.startsWith("motivo.empresa."))).toHaveLength(5);
    expect(claves.filter((c) => c.startsWith("rol."))).toHaveLength(3);
  });

  it("los errores nuevos que ve una empresa o la puerta de entrada", () => {
    expect(
      claves.filter((c) => c.startsWith("error.") && !c.startsWith("error.fiscal_")).sort(),
    ).toEqual(
      [
        "error.empresa_de_otra_marca",
        "error.funcion_no_incluida",
        "error.inesperado",
        "error.invitacion_de_otra_marca",
        "error.limite_del_plan",
        "error.referencia",
        // DEC-PAN-138: el permiso que hay que pedir, con su nombre.
        "error.sin_permiso_con_nombre",
        "error.sin_permiso_con_varios_nombres",
        // DEC-PAN-145: el almacén de archivos caído.
        "error.adjuntos_no_disponibles",
        // W5: uno por código público de `experiencia/respuesta.ts` (lo comprueba su prueba de contrato).
        "error.sesion_vencida",
        "error.no_disponible",
        "error.invitacion_no_encontrada",
        "error.invitacion_revocada",
        "error.invitacion_sin_sucursales_activas",
        "error.invitacion_no_pendiente",
        "error.invitacion_vencida",
        "error.invitacion_de_otro_email",
        "error.alta_no_pendiente",
        "error.persona_suspendida",
        "error.persona_de_otro_usuario",
        "error.usuario_de_otra_persona",
        "error.ya_es_miembro",
        "error.rol_distinto_al_anterior",
        "error.empresa_no_opera",
        "error.envio_sin_respuesta",
        "error.corte_cambiaria_el_dia",
      ].sort(),
    );
  });

  it("los textos de errores de ARCA del 18/11/2026 declaran su consumidor y su fuente (DEC-0741)", () => {
    const claves = [
      "error.fiscal_punto_de_venta_no_habilitado_en_arca",
      "error.fiscal_arca_sin_puntos_de_venta",
      "error.fiscal_punto_de_venta_bloqueado_en_arca",
      "error.fiscal_punto_de_venta_dado_de_baja_en_arca",
      "error.fiscal_punto_de_venta_solo_caea_en_arca",
      "error.fiscal_arca_cuit_no_representada",
      "error.fiscal_arca_certificado_vencido",
      "error.fiscal_arca_problema_del_sistema",
    ] as const;
    for (const clave of claves) {
      expect(CATALOGO_DE_TEXTOS[clave].usos, clave).toEqual([
        {
          como: "FUNCION",
          archivo: "src/composicion/errores-fiscales.ts",
          nombre: "traducirErrorFiscal",
        },
      ]);
      expect(CATALOGO_DE_TEXTOS[clave].fuente, clave).toEqual({ decision: "DEC-0741" });
    }
  });

  it("los errores del facturador son exactamente los códigos fiscales, y lo de ARCA sale traducido con su código como marcador", () => {
    expect(claves.filter((c) => c.startsWith("error.fiscal_")).sort()).toEqual(
      Object.values(CLAVES_DE_ERRORES_FISCALES).sort(),
    );
    for (const generico of ["error_generico", "observacion_generica", "evento_generico"] as const) {
      expect(CATALOGO_DE_TEXTOS[`fiscal.arca.${generico}`].marcadores).toEqual(["codigo"]);
    }
    // Nada del facturador habla en voseo: los textos de ARCA y de los errores van en castellano neutro. Salvo los dos del
    // listado que el dueño aprobó tal cual (CONTRATO del listado: «Probá con otro período…» y «Probá de nuevo.») y el aviso de
    // conflicto de versión (voseo aprobado, 2026-11-04, D-113) y el del certificado vencido («cargalo»; textos T1 a T8 del dueño,
    // 18/11/2026, fila 305, DEC-0741: el voseo es la regla vigente desde DEC-0352).
    const APROBADOS_EN_VOSEO = [
      "fiscal.pantalla.listado_vacio",
      "fiscal.pantalla.listado_error",
      "error.fiscal_version_desactualizada",
      "error.fiscal_arca_certificado_vencido",
    ];
    for (const clave of claves.filter(
      (c) =>
        (c.startsWith("error.fiscal_") || c.startsWith("fiscal.")) &&
        !APROBADOS_EN_VOSEO.includes(c),
    )) {
      expect(CATALOGO_DE_TEXTOS[clave].porDefecto, clave).not.toMatch(
        /\b(podés|tenés|revisá|probá|volvé|esperá|cargalo|activalo|consultá)\b/i,
      );
    }
  });

  it("los textos de la pantalla de detalle del facturador: los siete estados (D-25), la anulación (D-29) y sin «acreditad»", () => {
    const pantalla = claves.filter((c) => c.startsWith("fiscal.pantalla."));
    expect(pantalla.length).toBeGreaterThan(0);
    const estados = (Object.entries(CATALOGO_DE_TEXTOS) as [ClaveDeTexto, DefinicionDeTexto][])
      .filter(([c]) => c.startsWith("fiscal.pantalla.estado_"))
      .map(([c, d]) => [c, d.porDefecto]);
    expect(Object.fromEntries(estados)).toEqual({
      "fiscal.pantalla.estado_pendiente": "Pendiente de enviar",
      "fiscal.pantalla.estado_en_validacion": "Validando",
      "fiscal.pantalla.estado_autorizado": "Autorizada",
      "fiscal.pantalla.estado_rechazado": "Rechazada",
      "fiscal.pantalla.estado_incierto": "Confirmando",
      "fiscal.pantalla.estado_conflicto": "Requiere revisión",
      "fiscal.pantalla.estado_descartado": "Descartada",
    });
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.anulacion_parcial"].porDefecto).toBe(
      "Anulación parcial",
    );
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.anulacion_total"].porDefecto).toBe(
      "Anulación total",
    );
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.ya_anulado"].porDefecto).toBe(
      "Ya anulado con notas de crédito",
    );
    for (const clave of pantalla) {
      expect(CATALOGO_DE_TEXTOS[clave].porDefecto, clave).not.toMatch(/acreditad/i);
    }
    expect(CATALOGO_DE_TEXTOS["error.fiscal_comprobante_no_encontrado"].porDefecto).toBe(
      "No encontramos ese comprobante.",
    );
  });

  it("el único texto nuevo de «Elegir sucursal al ingresar» es «Continuar» (dueño, 2026-11-05, prototipo B)", () => {
    expect(CATALOGO_DE_TEXTOS["sucursal.continuar"].porDefecto).toBe("Continuar");
  });

  it("la opción vacía genérica de un desplegable es «Elegí una opción» (dueño, 2026-11-05, primera prueba real en Preview)", () => {
    expect(CATALOGO_DE_TEXTOS["selector.elegir_una_opcion"].porDefecto).toBe("Elegí una opción");
  });

  it("los textos del contacto de la sucursal y el aviso de conflicto en voseo son exactamente los que el dueño aprobó el 2026-11-04 (D-113)", () => {
    expect(
      Object.fromEntries(
        claves
          .filter(
            (c) =>
              c.startsWith("sucursal.contacto_") || /^sucursal\.(telefono|correo|web)$/.test(c),
          )
          .map((c) => [c, CATALOGO_DE_TEXTOS[c].porDefecto]),
      ),
    ).toEqual({
      "sucursal.contacto_titulo": "Contacto de la sucursal",
      "sucursal.telefono": "Teléfono",
      "sucursal.correo": "Correo",
      "sucursal.web": "Web",
    });
    expect(CATALOGO_DE_TEXTOS["error.fiscal_version_desactualizada"].porDefecto).toBe(
      "Los datos cambiaron mientras los mirabas. Actualizá la pantalla e intentá de nuevo.",
    );
  });

  it("los textos de anular por importe son exactamente los que el dueño aprobó el 2026-10-29 (12A, D-74 incluido)", () => {
    const porDefecto = (clave: ClaveDeTexto): string => CATALOGO_DE_TEXTOS[clave].porDefecto;
    expect(
      Object.fromEntries(
        claves
          .filter(
            (c) =>
              c.startsWith("fiscal.pantalla.anular_") ||
              c.startsWith("fiscal.pantalla.detalle_anular"),
          )
          .map((c) => [c, porDefecto(c)]),
      ),
    ).toEqual({
      "fiscal.pantalla.anular_titulo": "Anular comprobante",
      "fiscal.pantalla.anular_subtitulo": "{comprobante} · {cliente}",
      "fiscal.pantalla.anular_paso_que": "Qué anular",
      "fiscal.pantalla.anular_paso_motivo": "Motivo y revisar",
      "fiscal.pantalla.anular_cancelar": "Cancelar",
      "fiscal.pantalla.anular_siguiente": "Siguiente",
      "fiscal.pantalla.anular_volver": "Volver",
      "fiscal.pantalla.anular_boton_final": "Anular comprobante",
      "fiscal.pantalla.anular_enviando": "Anulando…",
      "fiscal.pantalla.anular_se_anula_el_total": "Se anula el total",
      "fiscal.pantalla.anular_solo_una_parte": "Anular solo una parte",
      "fiscal.pantalla.anular_elegi": "Elegí qué anular",
      "fiscal.pantalla.anular_a_anular": "A anular",
      "fiscal.pantalla.anular_el_total": "Anular el total",
      "fiscal.pantalla.anular_total_de_la_factura": "Total de la factura",
      "fiscal.pantalla.anular_facturado": "Facturado",
      "fiscal.pantalla.anular_importe_con_iva": "Importe a anular (con IVA incluido)",
      "fiscal.pantalla.anular_importe": "Importe a anular",
      "fiscal.pantalla.anular_alicuota_exento": "Exento",
      "fiscal.pantalla.anular_alicuota_no_gravado": "No gravado",
      "fiscal.pantalla.anular_aviso_supera_c": "El importe supera lo facturado.",
      "fiscal.pantalla.anular_total_de_la_nota_de_debito": "Total de la nota de débito",
      "fiscal.pantalla.anular_aviso_supera": "El importe supera lo facturado con IVA {alicuota} %.",
      "fiscal.pantalla.anular_motivo": "Motivo (obligatorio)",
      "fiscal.pantalla.anular_motivo_guardado": "Queda guardado junto a la nota de crédito.",
      "fiscal.pantalla.anular_contador": "{cantidad} / {limite}",
      "fiscal.pantalla.anular_se_va_a_emitir": "Se va a emitir una nota de crédito {letra}",
      "fiscal.pantalla.anular_a_anular_ahora": "A anular ahora",
      "fiscal.pantalla.anular_descripcion": "{anulacion} de la {clase} {numero}",
      "fiscal.pantalla.anular_descripcion_con_iva": "{anulacion} de la {clase} {numero}, {iva}",
      "fiscal.pantalla.anular_clase_factura": "factura",
      "fiscal.pantalla.anular_clase_nota_de_debito": "nota de débito",
      "fiscal.pantalla.detalle_anular": "Anular con nota de crédito",
      "fiscal.pantalla.detalle_anular_motivo":
        "Solo se anula una factura o una nota de débito Autorizada.",
    });
    // El aviso lleva la tasa que corresponde en un marcador `alicuota`.
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.anular_aviso_supera"].marcadores).toEqual([
      "alicuota",
    ]);
  });

  it("los textos de la vista imprimible son exactamente los que el dueño aprobó: el 2026-11-04 (D-111) y, del bloque de servicio, el 2026-12-10 (DEC-FIS-018)", () => {
    expect(
      Object.fromEntries(
        claves
          .filter((c) => c.startsWith("fiscal.pantalla.imprimir_"))
          .map((c) => [c, CATALOGO_DE_TEXTOS[c].porDefecto]),
      ),
    ).toEqual({
      "fiscal.pantalla.imprimir_boton": "Imprimir",
      "fiscal.pantalla.imprimir_formato_a4": "A4",
      "fiscal.pantalla.imprimir_formato_ticket": "Ticket",
      "fiscal.pantalla.imprimir_rotulo_importe": "Importe",
      "fiscal.pantalla.imprimir_neto_gravado": "Neto gravado {alicuota} %",
      "fiscal.pantalla.imprimir_codigo": "COD.",
      "fiscal.pantalla.imprimir_a_transportar": "A transportar",
      "fiscal.pantalla.imprimir_transporte": "Transporte",
      "fiscal.pantalla.imprimir_hoja": "Hoja {k} de {n}",
      "fiscal.pantalla.imprimir_ingresos_brutos": "Ingresos Brutos",
      "fiscal.pantalla.imprimir_descargar_pdf": "Descargar PDF",
      "fiscal.pantalla.imprimir_periodo_desde": "Período Facturado Desde",
      "fiscal.pantalla.imprimir_vencimiento_del_pago": "Fecha de Vto. para el pago",
      // DEC-FIS-048 (dueño, 15/12/2026): el cliente consumidor final sin nombre, con F mayúscula; la clave existente no se toca.
      "fiscal.pantalla.imprimir_cliente_consumidor_final": "Consumidor Final",
      // DEC-FIS-052 (dueño, 15/12/2026): el rótulo del domicilio del emisor; el del receptor sigue siendo «Domicilio».
      "fiscal.pantalla.imprimir_domicilio_comercial": "Domicilio comercial",
    });
    // «Hasta» es el rótulo ya aprobado del listado: el bloque de servicio lo reutiliza, sin clave nueva (una regla, un lugar).
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.listado_rotulo_hasta"].porDefecto).toBe("Hasta");
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.imprimir_hoja"].marcadores).toEqual(["k", "n"]);
  });

  it("Ingresos Brutos en Datos fiscales (D-116): los dos textos nuevos y la etiqueta reutiliza la de la hoja impresa", () => {
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.config_df_iibb_numero"].porDefecto).toBe(
      "Número de inscripción",
    );
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.config_df_iibb_no_contribuyente"].porDefecto).toBe(
      "No contribuyente",
    );
    expect(
      claves.filter((c) => c.includes("iibb") || c.includes("ingresos_brutos")).sort(),
    ).toEqual([
      "compras.cuenta.retencion.ingresos_brutos",
      "compras.factura.percepcion_ingresos_brutos",
      "fiscal.pantalla.config_df_iibb_no_contribuyente",
      "fiscal.pantalla.config_df_iibb_numero",
      "fiscal.pantalla.imprimir_ingresos_brutos",
    ]);
  });

  it("los textos de los errores con datos declaran su marcador", () => {
    expect(CATALOGO_DE_TEXTOS["error.limite_del_plan"].marcadores).toEqual(["limite"]);
    expect(CATALOGO_DE_TEXTOS["error.limite_del_plan"].porDefecto).toContain("{limite}");
  });

  it("los textos de la interfaz base: conexión, envío y sesión (W2), exactamente", () => {
    expect(claves.filter((c) => /^(conexion|sesion)\./.test(c)).sort()).toEqual([
      "conexion.enviando",
      "conexion.no_se_puede_enviar",
      "conexion.sin_conexion",
      "conexion.verificando",
      "sesion.aviso_detalle",
      "sesion.aviso_titulo",
      "sesion.estado_activa",
      "sesion.estado_por_vencer",
      "sesion.estado_vencida",
      "sesion.ingresar_de_nuevo",
      "sesion.seguir",
      "sesion.vencida_detalle",
      "sesion.vencida_titulo",
    ]);
    expect(CATALOGO_DE_TEXTOS["sesion.aviso_titulo"].porDefecto).toBe("¿Seguís ahí?");
    expect(CATALOGO_DE_TEXTOS["conexion.verificando"].porDefecto).toBe(
      "Verificando si se registró…",
    );
  });

  it("los textos de clientes y de compras son los aprobados el 09/11/2026 en directorio.html, compra.html, control.html y orden.html (E9 §10), con sus errores", () => {
    const de = (modulo: string) =>
      Object.fromEntries(
        claves
          .filter((c) => c.startsWith(`${modulo}.`))
          .map((c) => [c, CATALOGO_DE_TEXTOS[c].porDefecto]),
      );
    // 32 de directorio.html (09/11/2026) y 15 de «Anonimizar» (DEC-CLI-001, 06/12/2026).
    expect(Object.keys(de("clientes"))).toHaveLength(48); // 47 aprobados y el aviso del país (DEC-RES-168, SUPUESTO).
    // Los 3 de «Respuestas a los pedidos de pago» (DEC-COM-206 y DEC-COM-213).
    // Los buscadores (#1120), la caja cerrada (DEC-COM-216), los 2 de «Nota de crédito pendiente» (DEC-COM-222) y los 2 avisos al cargar la factura (DEC-COM-220).
    // Los 4 de «Pedidos de pago» (DEC-COM-223).
    // Los 10 de «Diferencias de compra» (DEC-COM-224).
    // Los 4 de «Vincular documento» (DEC-COM-225).
    // Los 4 de las tolerancias (DEC-COM-226) y el aviso al pagar con diferencias (DEC-COM-229).
    // Los 2 del aviso de «Otro tributo» del Libro IVA (DEC-COM-233).
    // La diferencia que no se reparte entre sucursales (DEC-COM-232).
    // El aviso al anular una factura con productos que tomaron su costo (DEC-COM-236).
    // Las seis causas por las que no salió el correo de un pedido de pago (DEC-COM-237).
    // Los 13 de la sección «Adjuntos» de una factura (DEC-COM-245); el de «no disponibles» es compartido (DEC-PAN-145).
    // Los 2 del pago de un pedido (DEC-COM-270), el de la factura de un pedido cerrado (DEC-COM-264) y los 3 de los archivos que pesan demasiado (DEC-COM-271).
    // Anular una compra pagada (DEC-COM-286, +1) y el aviso de la diferencia, sin el del motivo obligatorio ni el de no repartir (DEC-COM-287, +1 −2).
    // «+ Dar de alta otro» del selector de punto de venta (DEC-COM-289).
    // La planilla que pasa el tope (DEC-COM-299).
    // El ajuste de saldo con un reintegro vigente (DEC-COM-297).
    // «Repartir por» y «Neto a repartir» del gasto en rubros (DEC-COM-296) y el aviso del rubro en cero.
    // Reintegro mayor que lo que queda del saldo a favor (DEC-COM-297).
    // Y «El Libro IVA es de toda la empresa…» (DEC-PAN-151).
    expect(Object.keys(de("compras"))).toHaveLength(513);
    expect(de("clientes")).toMatchObject({
      "clientes.lista.clientes_y_proveedores": "Clientes y proveedores",
      "clientes.error.cuit_invalido": "El CUIT no es válido",
      "clientes.error.documento_ya_registrado": "Ya existe una persona o empresa con ese documento",
      "clientes.error.parte_inactiva_con_ese_documento": "Ya existe, pero está desactivada",
    });
    expect(de("compras")).toMatchObject({
      "compras.busqueda.escribi_para_ver_mas": "Escribí para ver más",
      "compras.compra.comprar_y_recibir": "Comprar y recibir",
      "compras.compra.costo_por_unidad_de_stock": "Costo por unidad de stock",
      "compras.factura.tomar_costo": "Tomar el costo de la factura",
      "compras.recepcion.validar_recepcion": "Confirmar recepción",
      "compras.error.remito_ya_registrado": "Ese remito ya está cargado",
      "compras.error.comprobante_ya_registrado": "Esa factura ya está cargada",
      "compras.error.punto_de_venta_no_declarado": "Falta declarar los puntos de venta",
      "compras.error.total_no_coincide": "El total no coincide",
      "compras.error.sin_permiso": "Esta acción no está permitida",
    });
  });

  it("los 23 textos de compras que el dueño aprobó el 09/11/2026 en compra.html:332-341 y no tenían clave (DEC-0565) son exactamente estos", () => {
    expect(
      Object.fromEntries(
        claves
          .filter((c) =>
            /^compras\.(ficha\.(ver_todas|por_ser|emite|condicion_no_define_la_letra|todavia_no_se_le_compro_nada|todavia_no_tiene_facturas|ninguno_cargado|sin_puntos_de_venta|ultima_compra|agregar_otro_comprobante|pedido_lo_aprueba_quien_administra|pedido_el|pedido_pendiente|falta_que_lo_apruebe|se_agrega_a_la_ficha_de|despues_solo_se_elige_entre_los_de_la_ficha|numero_del_punto_de_venta|las_facturas_cargadas_no_cambian|agregar)|factura\.(sin_iva_discriminado|neto_sin_iva_discriminado|neto_de_la_linea|falta_la_factura))$/.test(
              c,
            ),
          )
          .map((c) => [c, CATALOGO_DE_TEXTOS[c].porDefecto]),
      ),
    ).toEqual({
      "compras.ficha.ver_todas": "Ver todas",
      "compras.ficha.por_ser": "Por ser",
      "compras.ficha.emite": "emite",
      "compras.ficha.condicion_no_define_la_letra":
        "Su condición no define la letra: se elige a mano",
      "compras.ficha.todavia_no_se_le_compro_nada": "Todavía no se le compró nada",
      "compras.ficha.todavia_no_tiene_facturas": "Todavía no tiene facturas",
      "compras.ficha.ninguno_cargado": "Ninguno cargado",
      "compras.ficha.sin_puntos_de_venta": "Sin puntos de venta",
      "compras.ficha.ultima_compra": "Última compra",
      "compras.ficha.agregar_otro_comprobante": "Agregar otro comprobante",
      "compras.ficha.pedido_lo_aprueba_quien_administra":
        "Lo tiene que aprobar quien administra. Hasta entonces no se puede usar en una factura",
      "compras.ficha.pedido_el": "Pedido el",
      "compras.ficha.pedido_pendiente": "Pedido pendiente",
      "compras.ficha.falta_que_lo_apruebe": "Falta que lo apruebe quien administra",
      "compras.ficha.se_agrega_a_la_ficha_de": "Se agrega a la ficha de",
      "compras.ficha.despues_solo_se_elige_entre_los_de_la_ficha":
        "Después solo se puede elegir entre los puntos de venta de la ficha",
      "compras.ficha.numero_del_punto_de_venta": "Número del punto de venta",
      "compras.ficha.las_facturas_cargadas_no_cambian":
        "Las facturas ya cargadas no cambian. Si el proveedor vuelve a usarlo, se agrega de nuevo",
      "compras.ficha.agregar": "Agregar",
      "compras.factura.sin_iva_discriminado": "Sin IVA discriminado: es un comprobante B o C",
      "compras.factura.neto_sin_iva_discriminado": "Neto (sin IVA discriminado)",
      "compras.factura.neto_de_la_linea": "Neto de la línea",
      "compras.factura.falta_la_factura": "Falta la factura",
    });
  });

  it("los 11 textos del directorio que el dueño aprobó el 09/11/2026 en directorio.html:266 y no tenían clave (DEC-0566) son exactamente estos", () => {
    expect(
      Object.fromEntries(
        claves
          .filter((c) =>
            /^clientes\.(lista\.(nuevo|clientes|proveedores)|formulario\.[a-z_]+|error\.(dni_invalido|empresa_solo_cuit_o_extranjero))$/.test(
              c,
            ),
          )
          .map((c) => [c, CATALOGO_DE_TEXTOS[c].porDefecto]),
      ),
    ).toEqual({
      "clientes.lista.nuevo": "Nuevo",
      "clientes.lista.clientes": "Clientes",
      "clientes.lista.proveedores": "Proveedores",
      "clientes.formulario.tipo_de_documento": "Tipo de documento",
      "clientes.formulario.pais": "País",
      "clientes.formulario.nota": "Nota",
      "clientes.formulario.roles": "Roles",
      "clientes.formulario.email": "Email",
      "clientes.formulario.apellido": "Apellido",
      "clientes.error.dni_invalido": "El DNI no es válido",
      "clientes.error.empresa_solo_cuit_o_extranjero":
        "Una empresa solo admite CUIT o documento extranjero",
    });
  });

  it("los textos de stock son exactamente los que el dueño aprobó (el 09/11/2026 en stock.html «Textos nuevos», D125, los seis del conteo con hora el 14/11/2026 y los tres errores de gestión de depósitos el 25/11/2026, los cuatro textos del libro de Movimientos de DEC-1022 los tres de los formularios de movimientos de DEC-STK-001 los siete de la pestaña Lotes de DEC-STK-002, el de la pestaña Valorizado de DEC-STK-009 los siete de la carga inicial de DEC-STK-003 el del cobro sin depósito de venta de DEC-STK-016 los diecinueve de Diferencias observadas de DEC-STK-023 y el aviso de venta sin descontar de DEC-STK-030 y los cuatro del lote vencido de DEC-STK-039 y el título del listado de platos compartidos de DEC-STK-031 y los trece de Ventas sin descontar de DEC-STK-030), y ninguno más", () => {
    expect(
      Object.fromEntries(
        claves
          .filter((c) => c.startsWith("stock."))
          .map((c) => [c, CATALOGO_DE_TEXTOS[c].porDefecto]),
      ),
    ).toEqual({
      "stock.error.exportacion_demasiado_grande":
        "Hay demasiadas filas para un solo archivo: elegí un período más corto.",
      "stock.error.exportacion_periodo_largo": "El período puede tener hasta 12 meses.",
      "stock.pantalla.stock": "Stock",
      "stock.pantalla.existencias": "Existencias",
      "stock.pantalla.movimientos": "Movimientos",
      "stock.pantalla.conteo": "Conteo",
      "stock.pantalla.depositos": "Depósitos",
      "stock.pantalla.existencia": "Existencia",
      "stock.pantalla.disponible": "Disponible",
      "stock.pantalla.negativa": "Negativa",
      "stock.accion.entrada": "Entrada",
      "stock.accion.salida": "Salida",
      "stock.accion.transferir": "Transferir",
      "stock.accion.ajustar": "Ajustar",
      "stock.accion.anular": "Anular",
      "stock.accion.motivo": "Motivo",
      "stock.accion.detalle": "Detalle",
      "stock.accion.cantidad": "Cantidad",
      "stock.accion.costo_por_unidad": "Costo por unidad",
      "stock.accion.sin_costo": "Sin costo",
      "stock.accion.origen": "Origen",
      "stock.accion.destino": "Destino",
      "stock.accion.registrar": "Registrar",
      "stock.motivo.compra": "Compra",
      "stock.motivo.carga_inicial": "Carga inicial",
      "stock.motivo.devolucion_de_cliente": "Devolución de cliente",
      "stock.motivo.otra_entrada": "Otra entrada",
      "stock.motivo.consumo_interno": "Consumo interno",
      "stock.motivo.merma": "Merma",
      "stock.motivo.rotura": "Rotura",
      "stock.motivo.vencimiento": "Vencimiento",
      // Los dieciocho de la pestaña Diferencias observadas (PR-STK-OBS; DEC-STK-023, enmendada por DEC-STK-029).
      "stock.observada.ajustes":
        "Ajustes manuales del período: {cantidad} (declarados por quien los hizo)",
      "stock.observada.aviso":
        "Esto no dice por qué falta. Puede ser merma, porción de más, error de conteo u otra causa.",
      "stock.observada.dias": "{dias} días",
      "stock.observada.estable": "Estable",
      "stock.observada.faltan_conteos": "Faltan conteos para mostrar esto",
      "stock.observada.falto": "Faltó",
      "stock.observada.intervalo_distinto": "Intervalo distinto ({dias} días)",
      "stock.observada.libro_cambio":
        "Hubo movimientos cargados con hora anterior a un conteo: el detalle puede no cerrar",
      "stock.observada.pantalla": "Diferencias observadas",
      "stock.observada.por_dia": "{cantidad} por día",
      "stock.observada.porcentaje": "% del consumo",
      "stock.observada.receta_cambio": "La receta cambió en el período",
      "stock.observada.receta_real": "Receta real: {real} (receta: {declarada})",
      "stock.observada.sin_consumo": "Sin consumo para comparar",
      "stock.observada.sobro": "Sobró",
      "stock.observada.traspasos": "Traspasos: {cantidad}",
      "stock.observada.unico": "Un solo período con diferencia: puede ser un error de conteo",
      "stock.observada.varias_recetas": "Afecta a varias recetas",
      "stock.motivo.otra_salida": "Otra salida",
      "stock.motivo.correccion": "Corrección",
      "stock.conteo.abrir": "Abrir conteo",
      "stock.conteo.contado": "Contado",
      "stock.conteo.aplicar": "Aplicar",
      "stock.conteo.cancelar": "Cancelar conteo",
      "stock.conteo.diferencia": "Diferencia",
      "stock.conteo.aplicado": "Aplicado",
      "stock.conteo.hora": "Hora del conteo",
      "stock.conteo.sistema_a_esa_hora": "Sistema a esa hora",
      "stock.conteo.movido_desde": "Movido desde las {hora}",
      "stock.conteo.ver_detalle": "Ver detalle",
      "stock.conteo.ya_habia_ocurrido": "Ya había ocurrido cuando contaste",
      "stock.conteo.motivo_venta_no_registrada": "Venta no registrada",
      "stock.deposito.agregar": "Agregar depósito",
      "stock.deposito.normal": "Normal",
      "stock.deposito.cuarentena": "Cuarentena",
      "stock.deposito.rechazo": "Rechazo",
      "stock.deposito.de_venta": "De venta",
      "stock.deposito.uso": "Uso",
      "stock.error.control_avisa": "Va a quedar en negativo. ¿Confirmás?",
      "stock.error.transferencia_al_mismo_deposito":
        "El origen y el destino no pueden ser el mismo",
      "stock.error.detalle_requerido": "Escribí el detalle",
      "stock.error.cantidad_invalida": "La cantidad tiene que ser mayor que cero",
      "stock.error.conteo_en_curso": "Ya hay un conteo abierto en este depósito",
      "stock.error.nombre_duplicado": "Ya existe un depósito con ese nombre",
      "stock.error.deposito_con_existencia": "El depósito tiene existencia",
      "stock.error.es_el_de_venta": "No se puede desactivar el depósito de venta",
      "stock.error.deposito_desactualizado":
        "Otra persona modificó este depósito. Actualizá la pantalla",
      "stock.error.sin_deposito_de_venta": "Falta un depósito de venta.",
      "stock.error.sin_permiso": "Esta acción no está permitida",
      "stock.clase.transferencia": "Transferencia",
      "stock.clase.ajuste": "Ajuste",
      "stock.clase.anulacion": "Anulación",
      "stock.estado.anulado": "Anulado",
      "stock.excepciones.aviso": "Quedó stock en negativo en: {articulos}",
      "stock.excepciones.pantalla": "Excepciones",
      "stock.lote_vencido.titulo": "Este lote venció el {fecha}",
      "stock.lote_vencido.detalle":
        "Va a entrar marcado «Vencido»: no se usa para vender ni producir",
      "stock.lote_vencido.corregir": "Corregir la fecha",
      "stock.lote_vencido.cargar": "Cargar igual",
      "stock.formulario.fecha": "Fecha",
      "stock.carga_a_mano.fecha_pasada": "Cargado con fecha pasada",
      "stock.carga_a_mano.conteo_posterior":
        "Hay un conteo del {fecha}. Puede que esto ya esté contado.",
      "stock.carga_a_mano.parecida": "Ya hay una entrada parecida: {cantidadDeStock} el {fecha}.",
      "stock.carga_a_mano.suman_solos": "Recibir la compra y anular el ticket ya suman solos.",
      "stock.carga_a_mano.registrar_igual": "Registrar igual",
      "stock.lotes.quedara_vencido":
        "Va a quedar marcado «Vencido»: no se usa para vender ni producir",
      "stock.error.fecha_fuera_de_rango":
        "La fecha tiene que estar entre el {desde} y el {hasta}, que es el día en curso.",
      "stock.cobertura.al_cargar":
        "No descuenta stock al vender: {insumos} no tiene artículo ni receta",
      "stock.cobertura.al_vender": "No descontó stock de: {insumos} (sin artículo ni receta)",
      "stock.cobertura.y_mas": "y {cantidad} más",
      "stock.cobertura.no_descontado":
        "Se cobró, pero no se descontó stock de: {productos}. Revisá el depósito «De venta» y la receta, o avisale a quien administra el stock.",
      "stock.error.pendiente_ya_resuelto": "Ya estaba resuelto",
      "stock.sin_descontar.pantalla": "Ventas sin descontar",
      "stock.sin_descontar.descontar": "Descontar",
      "stock.sin_descontar.ya_ajustado": "Ya lo ajusté",
      "stock.sin_descontar.vacio": "No hay ventas sin descontar",
      "stock.sin_descontar.hay_mas": "Hay más pendientes",
      "stock.sin_descontar.motivo_sin_deposito": "Falta el depósito «De venta»",
      "stock.sin_descontar.motivo_unidad": "La unidad de la receta no corresponde",
      "stock.sin_descontar.motivo_conversion": "La cantidad de la receta no se puede convertir",
      "stock.sin_descontar.motivo_niveles": "La receta tiene demasiados niveles",
      "stock.sin_descontar.motivo_por_peso": "Opción en un producto por peso",
      "stock.sin_descontar.motivo_sin_detalle":
        "No se puede recalcular: se anotó sin el detalle de la venta",
      "stock.sin_descontar.conteo": "Hay un conteo del {fecha}. Puede que esto ya esté contado.",
      "stock.excepciones.vacio": "Sin excepciones en el día",
      "stock.excepciones.platos_compartidos": "Platos compartidos de tickets anulados",
      "stock.carga.valor": "Valor",
      "stock.carga.agregar_articulo": "Agregar artículo",
      "stock.carga.resumen": "{cantidad} artículos por {total}",
      "stock.carga.es_de_hoy": "La carga queda con la fecha de hoy",
      "stock.carga.revisar_costo": "Revisá el costo",
      "stock.carga.ya_hay_existencia": "Este depósito ya tiene existencia. ¿Registrar igual?",
      "stock.carga.sin_costo": "{n} sin costo: no entran al promedio",
      "stock.lotes.controlar": "Controlar por lote",
      "stock.lotes.dejar_de_controlar": "Dejar de controlar",
      "stock.lotes.reasignar": "Reasignar",
      "stock.lotes.corregir": "Corregir",
      "stock.lotes.fecha_de_vencimiento": "Fecha de vencimiento",
      "stock.error.vencimiento_pasado": "La fecha de vencimiento ya pasó",
      "stock.error.lote_con_otra_fecha":
        "Ese lote ya está cargado con otra fecha de vencimiento. Para cambiarla, usá Corregir.",
      "stock.error.saldo_de_lote_insuficiente": "El lote no tiene tanta existencia",
      "stock.valorizado.pantalla": "Valorizado",
      "stock.lotes.pantalla": "Lotes",
      "stock.lotes.vence": "Vence",
      "stock.lotes.sin_asignar": "Sin asignar",
      "stock.lotes.vencimientos": "Vencimientos",
      "stock.lotes.vencido": "Vencido",
      "stock.lotes.vence_hoy": "Vence hoy",
      "stock.lotes.dias": "Vence en los próximos {dias} días",
      "stock.accion.articulo": "Artículo",
      "stock.ajuste.sobra": "Sobra",
      "stock.ajuste.falta": "Falta",
    });
  });

  it("la referencia del error inesperado lleva su marcador", () => {
    expect(CATALOGO_DE_TEXTOS["error.referencia"].marcadores).toEqual(["referencia"]);
    expect(CATALOGO_DE_TEXTOS["error.referencia"].porDefecto).toContain("{referencia}");
  });

  it("el motivo de solo lectura dice que lo cargado se conserva (decisión de bajas de plan)", () => {
    expect(CATALOGO_DE_TEXTOS["motivo.modulo_en_solo_lectura"].porDefecto).toMatch(/conserva/);
  });

  it("una clave que el catálogo no tiene no compila", () => {
    // @ts-expect-error esa clave no está en el catálogo
    const inventada: ClaveDeTexto = "reservas.estadia.singular";
    expect(inventada in CATALOGO_DE_TEXTOS).toBe(false);
  });
});

/**
 * El cableado de los textos por módulo (E0-T4): cada `catalogo-*.ts` se incluye en `catalogo.ts` una sola vez, sin pisar claves de otro, y
 * los archivos de los módulos de E2, E3 y E4 nacen vacíos sin romper nada. Previene: un archivo de módulo que nadie importa (sus textos no
 * se resuelven y la pantalla muestra la clave) o dos archivos con la misma clave (el último pisa al primero sin avisar).
 */
const CARPETA = new URL(".", import.meta.url);
const ARCHIVOS_DE_MODULO = readdirSync(CARPETA)
  .filter((nombre) => /^catalogo-.+\.ts$/.test(nombre) && !nombre.endsWith(".test.ts"))
  .sort();
const FUENTE_DE_CATALOGO = readFileSync(new URL("catalogo.ts", CARPETA), "utf8");

const partes = await Promise.all(
  ARCHIVOS_DE_MODULO.map(async (archivo) => {
    const modulo = (await import(/* @vite-ignore */ `./${archivo}`)) as Record<string, unknown>;
    const exportados = Object.entries(modulo);
    return { archivo, exportados };
  }),
);

describe("el catálogo de textos: cableado de los archivos por módulo", () => {
  it("encuentra los archivos de módulo (fiscal y los tres vacíos de E2, E3 y E4)", () => {
    for (const esperado of [
      "catalogo-catalogo.ts",
      "catalogo-caja.ts",
      "catalogo-ventas.ts",
      "catalogo-fiscal.ts",
      "catalogo-stock.ts",
      "catalogo-clientes.ts",
      "catalogo-compras.ts",
    ]) {
      expect(ARCHIVOS_DE_MODULO).toContain(esperado);
    }
  });

  it.each(ARCHIVOS_DE_MODULO)("%s: exporta un único objeto de textos", (archivo) => {
    const parte = partes.find((p) => p.archivo === archivo);
    expect(parte?.exportados).toHaveLength(1);
  });

  it.each(ARCHIVOS_DE_MODULO)(
    "%s: se importa y se expande una sola vez en catalogo.ts",
    (archivo) => {
      const parte = partes.find((p) => p.archivo === archivo);
      const nombre = parte?.exportados[0]?.[0] ?? "";
      const base = archivo.replace(/\.ts$/, "");
      expect(FUENTE_DE_CATALOGO.match(new RegExp(`from "\\./${base}";`, "g")) ?? []).toHaveLength(
        1,
      );
      expect(FUENTE_DE_CATALOGO.match(new RegExp(`\\.\\.\\.${nombre}\\b`, "g")) ?? []).toHaveLength(
        1,
      );
    },
  );

  it("ninguna clave está en dos archivos y el catálogo tiene exactamente la suma de los suyos y de los propios", () => {
    const vistas = new Map<string, string>();
    for (const { archivo, exportados } of partes) {
      for (const clave of Object.keys(exportados[0]?.[1] ?? {})) {
        expect(vistas.get(clave), `${clave} repetida en ${archivo}`).toBeUndefined();
        vistas.set(clave, archivo);
      }
    }
    for (const clave of vistas.keys()) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
    }
    const propias = Object.keys(CATALOGO_DE_TEXTOS).filter((clave) => !vistas.has(clave));
    expect(Object.keys(CATALOGO_DE_TEXTOS)).toHaveLength(vistas.size + propias.length);
  });

  it.each([
    ["catalogo-catalogo.ts", "catalogo"],
    ["catalogo-caja.ts", "caja"],
    ["catalogo-ventas.ts", "ventas"],
    ["catalogo-stock.ts", "stock"],
    ["catalogo-clientes.ts", "clientes"],
    ["catalogo-compras.ts", "compras"],
  ])("%s: toda clave lleva el prefijo de su módulo (%s.)", (archivo, modulo) => {
    const parte = partes.find((p) => p.archivo === archivo);
    for (const clave of Object.keys(parte?.exportados[0]?.[1] ?? {})) {
      expect(clave.startsWith(`${modulo}.`)).toBe(true);
    }
  });

  it("el catálogo no queda vacío aunque un archivo de módulo no tenga textos todavía", () => {
    expect(entradas.length).toBeGreaterThan(0);
  });
});
