import type { FichaDeVentasCargadas } from "./ficha-de-ventas-cargadas";

/**
 * LA FICHA DE LA PANTALLA «CARGAR COMPROBANTE» (DDD:174: toda pantalla nueva nace con ficha; CVC-3c-2; ficha de diseño `FICHA-CVC-3c-cargar-comprobante-a-mano.md`). Una ruta, `/ventas-cargadas/cargar`: el formulario para
 * cargar a mano una FACTURA o una NOTA de crédito o de débito (A, B o C) que ya existe afuera (3c-2 las facturas; 3c-3 las notas, con el buscador de la factura que corrigen), con el botón «Cargar comprobante» en la lista. Se ve con `ventas_cargadas.cargar` (gerente, administrador y operador, este último
 * solo en su sucursal); sin ella el botón no se dibuja y la ruta responde «sin permiso». Nunca emite, nunca toca ARCA y nunca crea ni mueve un cobro: el comprobante queda con un medio de pago o «Pendiente de cobro».
 * La comprueba `test/web/ficha-de-carga-de-comprobante.test.ts`. Previene: un botón o un texto que nadie aprobó y una ruta que se mueve sin que la ficha lo note.
 *
 * SUPUESTOS DE 3c-2 (DEC-CVC-047, y los de 3c-3, DEC-CVC-048, declarados en el PR): el tope de consumidor final no avisa antes de guardar: si el servidor rechaza, sale lo que devuelve hoy (el genérico); sin selector de cliente (solo documento y nombre del
 * receptor); sin «El siguiente libre es el {número}.» ni «Faltan los números {lista}.» (el servidor no los devuelve todavía); sin selector de sucursal si no hay una elegida (sale «Elegí una sucursal.»); la nota de débito puede ir sin factura (S-6 de la ficha de diseño); los campos que la maqueta no dibuja (referencia, vencimiento del CAE, período de servicio, vencimiento de pago) no se piden.
 */

const DE_LA_MAQUETA = {
  decidio:
    "el dueño (aprobación de la maqueta v14, 08/12/2026, relayada por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para el inventario de textos de CVC-3c",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3c-cargar-comprobante-a-mano.md §7.B; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-012.json",
} as const;
const DELEGADO = {
  decidio:
    "el orquestador por la delegación del dueño del 15/11/2026 (fila 173), el 09/12/2026: dos textos que no cambian dinero ni lo fiscal",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3c-cargar-comprobante-a-mano.md §7.E; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-046.json",
} as const;
const YA_EXISTENTE = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (src/capacidades/vocabulario/catalogo-*.ts: sucursal, fiscal, compras, caja, catálogo y selector)",
} as const;
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-la-carga-de-comprobante.ts";

export const FICHA_DE_CARGA_DE_COMPROBANTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/cargar/page.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/BuscadorDeFacturaDeLaNota.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDeCargaDeComprobante.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeCargaDeComprobante.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-carga-de-comprobante.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-la-carga-de-comprobante.ts",
  ],
  pantallas: [
    {
      id: "ventas-cargadas-cargar",
      ruta: "/ventas-cargadas/cargar",
      titulo: "ventas_cargadas.accion.cargar",
      acceso: "ventas_cargadas.cargar",
    },
  ],
  botones: [
    {
      id: "cargar-comprobante",
      texto: "ventas_cargadas.accion.cargar",
      hace: { navega: "/ventas-cargadas/cargar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.cargar",
    },
    {
      id: "agregar-concepto",
      texto: "ventas_cargadas.carga.agregar_concepto",
      hace: { abre: "un renglón más para cargar (hasta el tope del servidor)" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.cargar",
    },
    {
      id: "quitar-renglon",
      texto: "catalogo.accion.quitar",
      hace: { abre: "quita ese renglón (con uno solo no se ofrece)" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.cargar",
    },
    {
      id: "guardar-carga",
      texto: "caja.accion.guardar",
      hace: { envia: "ventas_cargadas.cargar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.cargar",
    },
    {
      id: "cargar-otro",
      texto: "ventas_cargadas.carga.cargar_otro",
      hace: { navega: "/ventas-cargadas/cargar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.cargar",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "ventas_cargadas.accion.cargar": {
      usos: [USO, "título de la pantalla y botón de la lista"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.numero": {
      usos: [USO, "rótulo del campo Número"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.numero_sugerido": {
      usos: [USO, "ayuda del número: el sugerido por el servidor"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.concepto": {
      usos: [USO, "rótulo del concepto de cada renglón"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.importe": {
      usos: [USO, "rótulo del importe de cada renglón (letras A y C)"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.importe_sin_iva": {
      usos: [USO, "ayuda del importe en las letras A y C"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.importe_con_iva": {
      usos: [USO, "ayuda del importe en la letra B"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.agregar_concepto": {
      usos: [USO, "botón que suma un renglón"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.alicuota": {
      usos: [USO, "rótulo de la alícuota de cada renglón"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.numero_de_documento": {
      usos: [USO, "rótulo del documento del receptor"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.cae": { usos: [USO, "rótulo del CAE informado"], fuente: DE_LA_MAQUETA },
    "ventas_cargadas.carga.cae_ayuda": {
      usos: [USO, "ayuda del CAE informado"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.pendiente_de_cobro": {
      usos: [USO, "opción «Pendiente de cobro» del medio de pago"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.guardado": { usos: [USO, "aviso al guardar"], fuente: DE_LA_MAQUETA },
    "ventas_cargadas.carga.sin_conceptos": {
      usos: [USO, "la empresa no tiene conceptos"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.acreditable": {
      usos: [USO, "saldo de la factura en la nota de crédito"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.carga.sin_puntos": {
      usos: [USO, "la sucursal no tiene puntos activos"],
      fuente: DELEGADO,
    },
    "ventas_cargadas.carga.cargar_otro": {
      usos: [USO, "botón del aviso de guardado"],
      fuente: DELEGADO,
    },
    "sucursal.etiqueta": {
      usos: [USO, "rótulo de la sucursal (solo lectura)"],
      fuente: YA_EXISTENTE,
    },
    "ventas_cargadas.filtro.punto_de_venta": {
      usos: [USO, "rótulo del punto de venta externo"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_letra": {
      usos: [USO, "rótulo de la letra"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.rotulo_fecha": { usos: [USO, "rótulo de la fecha"], fuente: YA_EXISTENTE },
    "ventas_cargadas.conceptos.titulo": {
      usos: [USO, "título de la sección de renglones"],
      fuente: YA_EXISTENTE,
    },
    "compras.factura.importe_con_iva": {
      usos: [USO, "rótulo del importe en la letra B"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.accion.quitar": { usos: [USO, "botón que quita un renglón"], fuente: YA_EXISTENTE },
    "ventas_cargadas.detalle.neto_gravado": {
      usos: [USO, "rótulo del neto de los totales"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.emitir_iva": {
      usos: [USO, "rótulo del IVA de los totales"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.rotulo_total": {
      usos: [USO, "rótulo del total de los totales"],
      fuente: YA_EXISTENTE,
    },
    "ventas_cargadas.detalle.medio_de_pago": {
      usos: [USO, "rótulo del medio de pago"],
      fuente: YA_EXISTENTE,
    },
    "caja.campo.nombre": { usos: [USO, "rótulo del nombre del receptor"], fuente: YA_EXISTENTE },
    "fiscal.pantalla.tipo_factura": {
      usos: [USO, "opción «Factura» del tipo"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.tipo_nota_de_credito": {
      usos: [USO, "opción «Nota de crédito» del tipo"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.tipo_nota_de_debito": {
      usos: [USO, "opción «Nota de débito» del tipo"],
      fuente: YA_EXISTENTE,
    },
    "compras.factura.factura_que_corrige": {
      usos: [USO, "rótulo del buscador de la factura que corrige una nota"],
      fuente: YA_EXISTENTE,
    },
    "caja.accion.guardar": { usos: [USO, "botón Guardar"], fuente: YA_EXISTENTE },
    "selector.elegir_una_opcion": {
      usos: [USO, "opción vacía de los desplegables"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.alicuota.21": {
      usos: [USO, "alícuota ofrecida en cada renglón"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.alicuota.10_5": {
      usos: [USO, "alícuota ofrecida en cada renglón"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.alicuota.27": {
      usos: [USO, "alícuota ofrecida en cada renglón"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.alicuota.5": {
      usos: [USO, "alícuota ofrecida en cada renglón"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.alicuota.2_5": {
      usos: [USO, "alícuota ofrecida en cada renglón"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.alicuota.0": {
      usos: [USO, "alícuota ofrecida en cada renglón"],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeVentasCargadas;
