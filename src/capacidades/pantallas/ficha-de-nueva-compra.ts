import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «NUEVA COMPRA» (DDD:174: toda pantalla nueva nace con ficha; Compras PR 6b). Una ruta que ESCRIBE: cargar y recibir una compra de una vez (`/compras/nueva`). Es solo una declaración: la
 * comprueba `test/web/ficha-de-nueva-compra.test.ts` contra el catálogo de textos y el de permisos. No crea acciones ni permisos.
 * Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`compra.html`, estado `nueva`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño, DDD:294):
 *  1. Sin «Pedir»: pide una orden de compra, que es de N4 (fase 5, pausada). Sin «Cambiar» en «Cómo se compra»: es un selector (la maqueta abre una hoja; el selector es el patrón de la aplicación).
 *  2. CON PRESENTACIONES («caja de 12»; T0b, dueño 25/11/2026, fila 434 de decisiones-del-dueno-2026-11.md; resueltas por el orquestador el 25/11/2026): «Cómo se compra» ofrece las presentaciones ACTIVAS del producto y, después,
 *     las unidades de su misma dimensión; sin presentaciones se compra por unidad como siempre. La presentación fija la unidad de compra en la base. Con una presentación de peso variable aparece «Peso recibido» (texto
 *     aprobado de la maqueta, `compra.html` 09/11/2026; el peso va en la unidad base) y «Precio por» ofrece también la presentación elegida (rotulada con su nombre: sin texto nuevo). Sin «Falta pesar» ni «se
 *     confirma al pesar»: la cotización espera al peso, no se muestra nada hasta tenerlo. «Recibir» (recepción separada) sigue por unidad.
 *  3. «Entra a tu stock» y «Costo por unidad de stock» se muestran ANTES de guardar, con la cuenta del servidor (`cotizarCompra`), no con una cuenta de la pantalla (dueño, 23/11/2026, pregunta 7). «Entra a tu stock» se dice SOLO si el renglón entra de verdad (el producto controla stock: lo dice la cotización, `entraAlStock`); si no, no se muestra y el costo y el importe siguen (E1-01, DEC-STK-010).
 *  3b. Cuando la factura se rechaza por puntos de venta sin declarar, la pantalla dice DÓNDE se corrige (E1-03, dueño 05/12/2026, DEC-COM-156): «Declaralos en la ficha del proveedor», debajo de «Falta declarar los puntos de venta».
 *  4. El remito se carga en esta misma pantalla, antes de «Comprar y recibir» (la maqueta lo pide en una segunda pantalla, «Recibir»): el brief PR-6 lo pone como un paso de la misma pantalla y evita
 *     una pantalla intermedia sin función propia en la primera versión.
 *  5. «Agregar proveedor» es un botón debajo del buscador y no la última opción del desplegable (el proveedor se elige buscando, no con un desplegable: la lista del directorio no cabe en uno).
 *  6. «Agregar producto» es un buscador (la maqueta lo dibuja como un desplegable con todos los productos); mismo texto aprobado. «Nuevo producto» (DEC-COM-210) es un botón debajo, solo en «Nueva compra» y solo para quien puede crear productos.
 *  7. Cada renglón lleva «Quitar» (la maqueta no lo dibuja): reusa el texto ya aprobado de ventas y catálogo; respuesta del orquestador por delegación de textos (DDD:173), 24/11/2026.
 *  8. Con más de un depósito de uso normal en la sucursal aparece un selector rotulado «Depósito» (singular de «Depósitos», aceptado por delegación el 24/11/2026; DEC-0864).
 *  Compras PR 7, la factura («Con factura», DEC-0895; orden del orquestador del 24/11/2026; el dueño las ve en el PR):
 *  9. La factura se carga en un BLOQUE de esta misma pantalla, solo si la empresa compra «Con factura» (lo dice `nivelParaComprar`), y no en una pantalla aparte desde una compra ya recibida: ese es el flujo de recepción
 *     separada (N3, fase 5 pausada). Un solo envío idempotente para la compra y la factura; sin factura no se guarda.
 * 10. Cada línea de la factura corresponde a un renglón de la compra y va en la unidad base; cantidad y precio neto se precargan del renglón y se ajustan. El «Precio neto» admite hasta 4 decimales (los de la cantidad;
 *     el dominio acepta 6): SUPUESTO (DEC-0895), revertir es una regla de campo.
 * 11. Sin «Condición frente al IVA» del proveedor nuevo (la maqueta la pide junto al CUIT): solo el CUIT, que el brief PR-7 declara; sin importes por alícuota («Neto 21 %», «IVA 21 %»: sin texto aprobado) y sin el aviso
 *     de la letra esperada en vivo («Este proveedor emite»): ese aviso lo sabe el servidor al guardar. Interfaz sobria.
 * 12. «Exento» y «No gravado» son dos opciones (textos ya aprobados) y no una sola «Exento o no gravado» de la maqueta: el dominio las distingue (alícuotas EXENTO y NO_GRAVADO) y una sola opción no sabría cuál guardar.
 * 13. «Factura A», «Factura B» y «Factura C» (el selector «Tipo») salen del arreglo `TIPOS` de la maqueta y no figuran en sus «Textos aprobados»: el dueño los aprobó el 24/11/2026 (DEC-0896).
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón no se ofrece (todo nace cerrado); el servidor vuelve a decidir al enviar. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeNuevaCompra = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  estados: Readonly<
    Record<"VACIA" | "SIN_PERMISO" | "RECHAZADA" | "SIN_CONEXION" | "VERIFICANDO", ClaveDeTexto>
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_PERIODO: FuenteDeTexto = {
  decidio:
    "el dueño aprobó el 04/12/2026 «Período» y el aviso de la fecha de un mes anterior (el aviso con la redacción corregida por él); lo asentó el orquestador en DEC-COM-055",
  donde:
    "Pedernal-docs brief PR-PERIODO-1-periodo-de-la-compra-y-factura.md §6 (inventario de textos); arquitectura/decisiones/registro/DEC-COM-055.json",
};
const DE_LAS_PERCEPCIONES: FuenteDeTexto = {
  decidio:
    "el dueño aprobó el 05/12/2026 los siete rótulos de las percepciones por tipo (sin «Sin clasificar»); lo asentó el orquestador en DEC-COM-090",
  donde:
    "Pedernal-docs brief PR-PERCEP-1-percepciones-por-tipo.md §6 (inventario de textos); arquitectura/decisiones/registro/DEC-COM-090.json",
};
const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño: textos del prototipo aprobado de compras (09/11/2026, compra.html, «Textos aprobados») y sus respuestas del 23/11/2026 a las preguntas 6 y 7 del plan de compras; los reusados de otro módulo tienen el mismo texto y ya traen su fuente en su catálogo",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta compra.html (estados nueva, como, remito, prov-nuevo, prov-repetido, sinconexion); 11-especificaciones/compras-siguientes-tramos-2026-11-23.md §4; brief PR-6 de Compras",
};
const APROBADOS_EL_24_11: FuenteDeTexto = {
  decidio:
    "el dueño, el 24/11/2026 (fila «DEC-0896 aprobada» de decisiones-del-dueno-2026-11.md): rótulos del arreglo TIPOS de la maqueta compra.html, que no figuran en sus «Textos aprobados» (término fiscal; DEC-0896)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta compra.html (arreglo TIPOS del estado factura); decisiones-del-dueno-2026-11.md, fila del 24/11/2026; brief PR-7-factura-en-la-compra.md de Compras",
};
const USO = "apps/web/ui/plantillas/compras/nueva/";

const DE_LOS_BUSCADORES: FuenteDeTexto = {
  decidio: "el dueño, hoja 4 del 22/12/2026, «3. A» y «4. A» (DEC-COM-214)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-214.json (hoja 4 del dueño; todavía no está en Pedernal-docs)",
};

const DEL_ALTA_DE_PRODUCTO: FuenteDeTexto = {
  decidio:
    "el dueño, 22/12/2026 (DEC-COM-210); textos ya aprobados de catálogo y recetas, aceptados por el orquestador (fila 173)",
  donde: "arquitectura/decisiones/registro/DEC-COM-210.json (todavía no está en Pedernal-docs)",
};

const DE_LA_DIFERENCIA: FuenteDeTexto = {
  decidio:
    "el dueño, 07/12/2026 (DEC-COM-175): la etiqueta «Motivo de la diferencia», obligatoria solo si la diferencia supera $ 1 por alícuota; maqueta `compras-motivo-de-la-diferencia.html` aprobada el 07/12/2026",
  donde:
    "Pedernal-docs, brief `PR-COM-02b-motivo-de-la-diferencia-en-pantalla.md` de Compras y maqueta `compras-motivo-de-la-diferencia.html` (10-ux-ui) (commit c430ba2); DEC-COM-175",
};

export const FICHA_DE_NUEVA_COMPRA = {
  archivos: [
    "apps/web/ui/plantillas/compras/CampoDelMotivoDeLaDiferencia.cliente.tsx",
    "apps/web/ui/plantillas/compras/modelo-del-motivo-de-la-diferencia.ts",
    "apps/web/app/s/app/(operacion)/compras/nueva/page.tsx",
    "apps/web/app/s/app/acciones-de-comprar.ts",
    "apps/web/servidor/comprar.ts",
    "apps/web/ui/plantillas/compras/rutas-de-compras.ts",
    `${USO}PantallaDeNuevaCompra.cliente.tsx`,
    `${USO}TarjetaDeRenglon.cliente.tsx`,
    `${USO}HojaDeNuevoProveedor.cliente.tsx`,
    `${USO}AltaDeProductoEnLaCompra.cliente.tsx`,
    "src/composicion/alta-de-producto-desde-la-compra-web.ts",
    `${USO}modelo-de-nueva-compra.ts`,
    `${USO}modelo-de-factura.ts`,
    `${USO}BloqueDeFactura.cliente.tsx`,
    "apps/web/ui/plantillas/compras/CamposDePercepciones.cliente.tsx",
    "apps/web/ui/plantillas/compras/modelo-de-percepciones.ts",
    `${USO}textos-de-nueva-compra.ts`,
    `${USO}useEnvioDeLaCompra.cliente.tsx`,
    `${USO}useLecturaDemorada.ts`,
    "apps/web/ui/componentes/BuscadorEnLista.tsx",
    "src/composicion/comprar-web.ts",
    "src/composicion/entradas-de-comprar.ts",
  ],
  rutas: ["/compras/nueva"],
  botones: [
    {
      id: "comprar-y-recibir",
      texto: "compras.compra.comprar_y_recibir",
      hace: { envia: "recepciones.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar-renglon",
      texto: "catalogo.accion.quitar",
      hace: { navega: "/compras/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-proveedor",
      texto: "compras.ficha.agregar_proveedor",
      hace: { envia: "partes.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "confirmar-proveedor",
      texto: "compras.ficha.agregar",
      hace: { envia: "partes.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar-proveedor",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/compras/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "nuevo-producto",
      texto: "catalogo.lista.nuevo",
      hace: { envia: "productos.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-producto",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.crear" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: {
    VACIA: "compras.compra.nueva_compra",
    SIN_PERMISO: "compras.error.sin_permiso",
    RECHAZADA: "compras.error.sin_permiso",
    SIN_CONEXION: "conexion.no_se_puede_enviar",
    VERIFICANDO: "conexion.verificando",
  },
  textos: {
    "compras.factura.motivo_de_la_diferencia": {
      usos: [
        "el campo del motivo, debajo del total que dice el papel, solo cuando el servidor dice que la diferencia pasa de $ 1 por alícuota o rechazó al guardar",
      ],
      fuente: DE_LA_DIFERENCIA,
    },
    "compras.factura.comprobante": {
      usos: ["título del bloque de la factura"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.tipo": { usos: ["rótulo del tipo de factura"], fuente: DE_LA_MAQUETA },
    "compras.factura.fecha_de_la_factura": {
      usos: ["rótulo de la fecha de la factura"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.vencimiento_de_pago": {
      usos: ["rótulo del vencimiento de pago"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.periodo": {
      usos: ["rótulo del período (mes de IVA) de la factura; opcional y precargado"],
      fuente: DEL_PERIODO,
    },
    "compras.factura.aviso_periodo_tardio": {
      usos: [
        "aviso debajo del período cuando la fecha de la factura es de un mes anterior; no bloquea",
      ],
      fuente: DEL_PERIODO,
    },
    "compras.factura.cantidad_facturada": {
      usos: ["rótulo de la cantidad de cada línea de la factura"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.precio_neto": {
      usos: ["rótulo del precio neto de cada línea"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.iva": {
      usos: ["rótulo de la alícuota de cada línea de una factura A"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.neto_de_la_linea": {
      usos: ["neto de cada línea, calculado por el servidor"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.sin_iva_discriminado": {
      usos: ["línea de una factura B o C"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.percepciones": { usos: ["rótulo de las percepciones"], fuente: DE_LA_MAQUETA },
    "compras.factura.percepcion_iva": {
      usos: ["rótulo del importe de la percepción de IVA"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.percepcion_otros_nacionales": {
      usos: ["rótulo del importe de la percepción de otros impuestos nacionales"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.percepcion_ingresos_brutos": {
      usos: ["rótulo del importe de la percepción de Ingresos Brutos"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.percepcion_municipal": {
      usos: ["rótulo del importe de la percepción municipal"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.impuesto_interno": {
      usos: ["rótulo del importe del impuesto interno"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.otro_tributo": {
      usos: ["rótulo del importe de otro tributo"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.otro_tributo_descripcion": {
      usos: ["rótulo de la descripción de otro tributo"],
      fuente: DE_LAS_PERCEPCIONES,
    },
    "compras.factura.total_calculado": {
      usos: ["total que calculó el servidor"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.total_segun_la_factura": {
      usos: ["total que dice el papel"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.error.total_coincide": { usos: ["aviso: el total coincide"], fuente: DE_LA_MAQUETA },
    "compras.error.total_no_coincide": {
      usos: ["aviso: el total no coincide, se carga igual"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.ficha.cuit": {
      usos: ["rótulo del CUIT en la primera factura de un proveedor sin CUIT"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.alicuota.21": { usos: ["opción de alícuota 21 %"], fuente: DE_LA_MAQUETA },
    "catalogo.alicuota.10_5": { usos: ["opción de alícuota 10,5 %"], fuente: DE_LA_MAQUETA },
    "catalogo.alicuota.27": { usos: ["opción de alícuota 27 %"], fuente: DE_LA_MAQUETA },
    "fiscal.pantalla.anular_alicuota_exento": {
      usos: ["opción de alícuota Exento"],
      fuente: DE_LA_MAQUETA,
    },
    "fiscal.pantalla.anular_alicuota_no_gravado": {
      usos: ["opción de alícuota No gravado"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.tipo_factura_a": {
      usos: ["opción «Factura A» del tipo de factura"],
      fuente: APROBADOS_EL_24_11,
    },
    "compras.factura.tipo_factura_b": {
      usos: ["opción «Factura B» del tipo de factura"],
      fuente: APROBADOS_EL_24_11,
    },
    "compras.factura.tipo_factura_c": {
      usos: ["opción «Factura C» del tipo de factura"],
      fuente: APROBADOS_EL_24_11,
    },
    "compras.compra.nueva_compra": {
      usos: ["título de la pantalla y estado sin productos"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.proveedor": {
      usos: ["etiqueta del buscador de proveedores"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.ficha.agregar_proveedor": {
      usos: ["botón y título de la hoja del alta de proveedor"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.ficha.ya_existe_un_proveedor_con_ese_nombre": {
      usos: ["aviso del alta de proveedor: no bloquea"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.ficha.agregar": {
      usos: ["botón de la hoja del alta de proveedor"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.accion.cancelar": {
      usos: ["cierra la hoja del alta de proveedor"],
      fuente: DE_LA_MAQUETA,
    },
    "vidriera.producto.cerrar": {
      usos: ["cerrar la hoja del alta de proveedor"],
      fuente: DE_LA_MAQUETA,
    },
    "clientes.lista.persona": { usos: ["opción del alta de proveedor"], fuente: DE_LA_MAQUETA },
    "clientes.lista.empresa": { usos: ["opción del alta de proveedor"], fuente: DE_LA_MAQUETA },
    "catalogo.dato.nombre": {
      usos: ["nombre de una persona en el alta de proveedor"],
      fuente: DE_LA_MAQUETA,
    },
    "clientes.lista.razon_social": {
      usos: ["nombre de una empresa en el alta de proveedor"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.seccion.agregar_producto": {
      usos: ["etiqueta del buscador de productos («Agregar producto»)"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.como_se_compra": {
      usos: ["selector de la presentación o la unidad de compra"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.cantidad": { usos: ["cantidad de un renglón"], fuente: DE_LA_MAQUETA },
    "compras.recepcion.peso_recibido": {
      usos: ["peso real de un renglón de presentación de peso variable"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.precio_por": {
      usos: ["selector de la unidad del precio o de la presentación"],
      fuente: DE_LA_MAQUETA,
    },
    "fiscal.pantalla.emitir_precio": { usos: ["precio de un renglón"], fuente: DE_LA_MAQUETA },
    "compras.compra.entra_a_tu_stock": {
      usos: ["lo que entra al stock, calculado por el servidor"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.costo_por_unidad_de_stock": {
      usos: ["costo por unidad de stock, calculado por el servidor"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.precio.sin_precio": {
      usos: ["importe y costo de un renglón sin precio"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.recepcion.remito_del_proveedor": {
      usos: ["título del remito"],
      fuente: DE_LA_MAQUETA,
    },
    "fiscal.pantalla.rotulo_punto_de_venta": {
      usos: ["punto de venta del remito"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.recepcion.numero": { usos: ["número del remito"], fuente: DE_LA_MAQUETA },
    "compras.recepcion.fecha_del_remito": { usos: ["fecha del remito"], fuente: DE_LA_MAQUETA },
    "catalogo.accion.quitar": { usos: ["saca un renglón de la compra"], fuente: DE_LA_MAQUETA },
    "compras.compra.deposito": {
      usos: ["selector del depósito, solo con más de uno de uso normal"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.dato.sin_elegir": {
      usos: ["opción vacía del selector de depósito"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.comprar_y_recibir": {
      usos: ["botón que guarda la compra"],
      fuente: DE_LA_MAQUETA,
    },
    "conexion.enviando": { usos: ["botón mientras envía"], fuente: DE_LA_MAQUETA },
    "estado.reintentar": { usos: ["reintento con la misma clave"], fuente: DE_LA_MAQUETA },
    "compras.busqueda.escribi_para_ver_mas": {
      usos: ["debajo de un buscador que quedó con más de 50"],
      fuente: DE_LOS_BUSCADORES,
    },
    "catalogo.lista.sin_resultados": {
      usos: ["buscadores sin coincidencias"],
      fuente: DE_LA_MAQUETA,
    },
    "vidriera.buscar.resultados": {
      usos: ["cantidad de resultados de un buscador"],
      fuente: DE_LA_MAQUETA,
    },
    "vidriera.buscar.un_resultado": {
      usos: ["un resultado de un buscador"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.error.sin_permiso": { usos: ["error genérico"], fuente: DE_LA_MAQUETA },
    "conexion.no_se_puede_enviar": {
      usos: ["motivo del botón sin conexión"],
      fuente: DE_LA_MAQUETA,
    },
    "conexion.verificando": { usos: ["resultado incierto: se verifica"], fuente: DE_LA_MAQUETA },
    "catalogo.lista.nuevo": {
      usos: ["botón y título de la hoja del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.lista.que_es": {
      usos: ["selector de la clase del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.dato.unidad": {
      usos: ["unidad base del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.dato.alicuota_de_iva": {
      usos: ["alícuota opcional del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.accion.guardar": {
      usos: ["botón que crea el producto"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.clase.materia_prima": {
      usos: ["opción de clase del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.clase.insumo": {
      usos: ["opción de clase del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.clase.reventa": {
      usos: ["opción de clase del producto nuevo"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.alicuota.5": { usos: ["opción de alícuota 5 %"], fuente: DEL_ALTA_DE_PRODUCTO },
    "catalogo.alicuota.2_5": { usos: ["opción de alícuota 2,5 %"], fuente: DEL_ALTA_DE_PRODUCTO },
    "catalogo.alicuota.0": { usos: ["opción de alícuota 0 %"], fuente: DEL_ALTA_DE_PRODUCTO },
    "catalogo.error.falta_el_nombre": {
      usos: ["rechazo del alta sin nombre"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "catalogo.error.nombre_repetido": {
      usos: ["rechazo del alta con un nombre que ya existe"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
    "receta.edicion.sin_control_de_stock": {
      usos: ["aviso: el producto se creó sin controlar el stock"],
      fuente: DEL_ALTA_DE_PRODUCTO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeNuevaCompra;
