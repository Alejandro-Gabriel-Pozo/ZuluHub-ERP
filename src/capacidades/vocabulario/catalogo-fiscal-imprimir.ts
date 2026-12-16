/**
 * Los textos de la vista imprimible de un comprobante (prefijo `fiscal.pantalla.imprimir_*`): el botón «Imprimir» del Detalle, los dos
 * formatos y lo que la hoja dibuja y no tenía texto. Viven aparte de `catalogo-fiscal-pantallas.ts` para que ninguno pase del tope de
 * líneas; `catalogo.ts` los incluye y `catalogo.test.ts` los revisa como a todos. Lo que la hoja ya podía decir con un texto existente NO
 * tiene clave nueva (una regla, un lugar): «Fecha», «CAE», «{cae} · vence {vencimiento}», «Cliente», «Total», «CUIT», «DNI», «Consumidor
 * final», «Razón social», «Domicilio», «Domicilio del punto de venta», «Condición frente al IVA», «Inicio de actividades»,
 * «Descripción», «Cantidad», «Precio con IVA», «Precio», «IVA», «IVA {alicuota} %», «Corresponde a {comprobante} del {fecha}»,
 * «Exento» y «No gravado». «A CONSUMIDOR FINAL», los rótulos de Transparencia Fiscal y sus títulos NO están acá: los trae el modelo de
 * impresión (versión 2), que los copia de la norma.
 *
 * Fuente de todos: el dueño, 2026-11-04, aprobados tal cual (D-111; `11-especificaciones/facturador-contratos-de-pantalla.md` del repositorio
 * de documentos, Pedernal-docs). Una línea de fuente por texto; las normas son las de `12-referencias-externas/arca-normas-de-comprobantes/`.
 */
export const TEXTOS_DE_FISCAL_IMPRIMIR = {
  // Dueño, 2026-11-04, D-111: el botón del Detalle que abre la vista imprimible.
  "fiscal.pantalla.imprimir_boton": {
    porDefecto: "Imprimir",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/app/s/app/(operacion)/facturacion/comprobantes/[id]/imprimir/page.tsx",
        nombre: "OPCIONES",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/PantallaDeImprimirComprobante.cliente.tsx",
        nombre: "PantallaDeImprimirComprobante",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/modelo-del-detalle.ts",
        nombre: "accionDeImprimirDelDetalle",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111: el formato A4 (D-100).
  "fiscal.pantalla.imprimir_formato_a4": {
    porDefecto: "A4",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/PantallaDeImprimirComprobante.cliente.tsx",
        nombre: "FORMATOS",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111: el formato de 80 mm (D-100).
  "fiscal.pantalla.imprimir_formato_ticket": {
    porDefecto: "Ticket",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/PantallaDeImprimirComprobante.cliente.tsx",
        nombre: "FORMATOS",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111: el encabezado de la columna del importe de cada renglón (prototipo v8, aprobado).
  "fiscal.pantalla.imprimir_rotulo_importe": {
    porDefecto: "Importe",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "columnasDe",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111: la fila del neto de la letra A, una por alícuota (prototipo v8).
  "fiscal.pantalla.imprimir_neto_gravado": {
    porDefecto: "Neto gravado {alicuota} %",
    marcadores: ["alicuota"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "totalesDe",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111: «COD.» antes del código del tipo de comprobante de tres dígitos (RG 1415, Anexo II, A.I.f; prototipo v8).
  "fiscal.pantalla.imprimir_codigo": {
    porDefecto: "COD.",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "armarLaHoja",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111 y D-105: el parcial que cierra una hoja que no es la última (RG 1415, Anexo IV, punto 6 b) 2).
  "fiscal.pantalla.imprimir_a_transportar": {
    porDefecto: "A transportar",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "armarLaHoja",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-111 y D-105: la primera fila de una hoja que continúa, con el parcial de la anterior (RG 1415, Anexo IV, punto 6 b) 2).
  "fiscal.pantalla.imprimir_transporte": {
    porDefecto: "Transporte",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "armarLaHoja",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 15/12/2026, «Consumidor Final como cliente sin nombre, leyenda aparte» (DEC-FIS-048): el consumidor final sin nombre se imprime
  // como cliente «Consumidor Final» (F mayúscula, distinto de `fiscal.pantalla.consumidor_final`, que usan otras pantallas); la leyenda
  // legal «A CONSUMIDOR FINAL» sale aparte, sin rótulo.
  "fiscal.pantalla.imprimir_cliente_consumidor_final": {
    porDefecto: "Consumidor Final",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "armarLaHoja",
      },
    ],
    fuente: { decision: "DEC-FIS-048" },
  },
  // Dueño, 15/12/2026, maqueta de factura aprobada (DEC-FIS-052): el rótulo del domicilio del emisor. Solo el emisor: el domicilio del receptor sigue con `fiscal.pantalla.config_df_domicilio_fiscal`
  // («Domicilio»). Es el domicilio fiscal congelado al emitir; a confirmar con el contador si la RG 1415 A.I.a lo distingue del comercial.
  "fiscal.pantalla.imprimir_domicilio_comercial": {
    porDefecto: "Domicilio comercial",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/filas-del-emisor.ts",
        nombre: "filasDelEmisor",
      },
    ],
    fuente: { decision: "DEC-FIS-052" },
  },
  // Dueño, 2026-11-04, D-105: la numeración de las hojas, «Hoja 2 de 3». RG 1415, Anexo IV, punto 6 b) 2: «Hoja 1 de n; 2 de n; … n de n»
  // (Pedernal-docs/12-referencias-externas/arca-normas-de-comprobantes/rg1415_dcp.html).
  "fiscal.pantalla.imprimir_hoja": {
    porDefecto: "Hoja {k} de {n}",
    marcadores: ["k", "n"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "textoDeLaHoja",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-04, D-112: el rótulo del número de ingresos brutos del emisor. RG 1415, Anexo II, A.I.a punto 4: «Número de inscripción del
  // impuesto sobre los ingresos brutos o condición de no contribuyente»; la norma no fija el rótulo, lo aprobó el dueño. Sin número, la línea
  // se omite (SUPUESTO (DEC-0051) D-112).
  "fiscal.pantalla.imprimir_ingresos_brutos": {
    porDefecto: "Ingresos Brutos",
    usos: [
      {
        como: "FUNCION",
        archivo:
          "apps/web/ui/plantillas/configuracion-fiscal/FormularioDeDatosFiscales.cliente.tsx",
        nombre: "FormularioDeDatosFiscales",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
        nombre: "armarLaHoja",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-11-05, mensaje en la sesión del PDF («Apruebo el botón descargar PDFs»; el texto «Descargar PDF» es el de la propuesta técnica de la
  // Fase 1 de esa fecha, punto (d)), ratificado por el orquestador el mismo día. Pedido original: «que el usuario pueda DESCARGAR la factura como PDF».
  "fiscal.pantalla.imprimir_descargar_pdf": {
    porDefecto: "Descargar PDF",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/PantallaDeImprimirComprobante.cliente.tsx",
        nombre: "PantallaDeImprimirComprobante",
      },
    ],
    fuente: "HEREDADO",
  },
  // Dueño, 2026-12-10, mensaje directo: «Sí, aprobados los rótulos» (DEC-FIS-018; `PR-FIS-INVENTARIO-de-textos-del-papel.md`, bloque 1): el primer rótulo
  // del bloque de servicio de la factura, la nota de crédito y la de débito con período (versión 5 del modelo de impresión). Sin período no se imprime.
  "fiscal.pantalla.imprimir_periodo_desde": {
    porDefecto: "Período Facturado Desde",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/filas-de-servicio.ts",
        nombre: "filasDeServicio",
      },
    ],
    fuente: { decision: "DEC-FIS-018" },
  },
  // Dueño, 2026-12-10, «Sí, aprobados los rótulos» (DEC-FIS-018): «para el pago» lo distingue del vencimiento del CAE, que la hoja ya imprime en «{cae} · vence {vencimiento}».
  "fiscal.pantalla.imprimir_vencimiento_del_pago": {
    porDefecto: "Fecha de Vto. para el pago",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/filas-de-servicio.ts",
        nombre: "filasDeServicio",
      },
    ],
    fuente: { decision: "DEC-FIS-018" },
  },
  // Padre, 15/12/2026, por delegación del dueño (fila 173; DEC-FIS-046), sobre el concepto del dueño «B como en Arca» (DEC-FIS-045): el rótulo, en plural como la RG 1415 Anexo II B.e y RCEL, en las casillas de Emitir, Emitir desde una
  // venta y Anular, en «Revisar» y en el bloque del receptor de la hoja impresa (versión 7 del modelo de impresión).
  "fiscal.pantalla.condicion_de_venta": {
    porDefecto: "Condiciones de venta",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "vistaDeCondicionDeVenta",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/impresion/fila-de-condicion-de-venta.ts",
        nombre: "filaDeCondicionDeVenta",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  // DEC-FIS-046 (sobre DEC-FIS-045): las opciones de RCEL, tal cual (captura del paso 2, `12-referencias-externas/arca-normas-de-comprobantes/rcel-condiciones-de-venta.md` de Pedernal-docs).
  "fiscal.pantalla.condicion_de_venta_contado": {
    porDefecto: "Contado",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_tarjeta_debito": {
    porDefecto: "Tarjeta de Débito",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_tarjeta_credito": {
    porDefecto: "Tarjeta de Crédito",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_cuenta_corriente": {
    porDefecto: "Cuenta Corriente",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_cheque": {
    porDefecto: "Cheque",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_transferencia_bancaria": {
    porDefecto: "Transferencia Bancaria",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_otra": {
    porDefecto: "Otra",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
  "fiscal.pantalla.condicion_de_venta_otros_medios_electronicos": {
    porDefecto: "Otros medios de pago electrónico",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/facturacion/condicion-de-venta.ts",
        nombre: "CLAVE_DE_CONDICION_DE_VENTA",
      },
    ],
    fuente: { decision: "DEC-FIS-046" },
  },
} as const;
