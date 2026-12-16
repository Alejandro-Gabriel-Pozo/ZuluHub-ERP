import { TEXTOS_DE_ELECCIONES_DE_LA_RECETA } from "./textos-de-elecciones-de-la-receta";

/**
 * Los textos de la producción y de la receta (prefijos `produccion.` y `receta.`, E6 §10). Ninguno es nuevo: todos salen de los prototipos que el
 * dueño aprobó el 09/11/2026 (repositorio de documentos, `10-ux-ui/prototipos-gastronomia/`): `produccion.html`, sección «Textos aprobados»
 * (línea 245, una fila por grupo: decisiones D85, D94 y D95), y `receta.html`, sección «Textos aprobados» (línea 240: decisiones D74, D77, D82 y
 * D99). Lo que esas listas no traen no se agrega acá: los errores sin texto aprobado (`CICLO_EN_LA_RECETA`, `RECETA_DEMASIADO_ANIDADA`,
 * `PRODUCTO_SIN_RECETA`, `ORDEN_CANCELADA`, `PRODUCTO_YA_USADO`, `CLAVE_REUTILIZADA`, `FUNCION_NO_INCLUIDA`…) se muestran con el mensaje genérico
 * que ya existe (D175), y «La central cambió» / «Receta propia» quedan fuera hasta que se haga la receta por sucursal (P-3, decidida «después»).
 */
export const TEXTOS_DE_PRODUCCION = {
  // produccion.html «Textos aprobados», fila «Lista y orden».
  "produccion.pantalla.produccion": { porDefecto: "Producción" },
  "produccion.pantalla.nueva_orden": { porDefecto: "Nueva orden" },
  "produccion.pantalla.orden": { porDefecto: "Orden" },
  "produccion.pantalla.tanda": { porDefecto: "Tanda" },
  // produccion.html, fila «Estado de la orden».
  "produccion.estado.abierta": { porDefecto: "Abierta" },
  "produccion.estado.cerrada": { porDefecto: "Cerrada" },
  "produccion.estado.cancelada": { porDefecto: "Cancelada" },
  "produccion.estado.anulada": { porDefecto: "Anulada" },
  // produccion.html, fila «Orden».
  "produccion.orden.cantidad_a_producir": { porDefecto: "Cantidad a producir" },
  "produccion.orden.consume": { porDefecto: "Consume" },
  "produccion.orden.obtiene": { porDefecto: "Obtiene" },
  "produccion.orden.en_stock": { porDefecto: "En stock" },
  // Aprobados por el dueño el 14/11/2026 (decisiones-del-dueno-2026-11.md, filas «Recetas, costos y producción» y «Textos y plan», punto 2; `rendimiento.md` y `orden-de-produccion.md` #4).
  "produccion.orden.rinde": { porDefecto: "Rinde" },
  "produccion.orden.receta_cambio": { porDefecto: "La receta cambió desde que abriste la orden" },
  "produccion.orden.costo_estimado": { porDefecto: "Costo estimado" },
  // produccion.html, fila «Orden» (acciones).
  "produccion.accion.abrir_orden": { porDefecto: "Abrir orden" },
  "produccion.accion.cerrar_con_lo_real": { porDefecto: "Cerrar con lo real" },
  "produccion.accion.cerrar_la_orden": { porDefecto: "Cerrar la orden" },
  "produccion.accion.cancelar_la_orden": { porDefecto: "Cancelar la orden" },
  "produccion.accion.anular_la_orden": { porDefecto: "Anular la orden" },
  // produccion.html, fila «Cierre».
  "produccion.cierre.cantidad_obtenida": { porDefecto: "Cantidad obtenida" },
  "produccion.cierre.vence": { porDefecto: "Vence" },
  "produccion.cierre.lote": { porDefecto: "Lote" },
  "produccion.cierre.costo_por_unidad": { porDefecto: "Costo por unidad" },
  // produccion.html, fila «Faltante» (decisión 85).
  "produccion.faltante.stock_insuficiente": { porDefecto: "Stock insuficiente" },
  "produccion.faltante.producir_igual": { porDefecto: "Producir igual" },
  // produccion.html, fila «Elaborado» (decisión 94).
  "produccion.elaborado.se_produce_en_tanda": { porDefecto: "Se produce en tanda" },
  "produccion.elaborado.se_arma_al_usarlo": { porDefecto: "Se arma al usarlo" },
  // La franja y el aviso del elaborado (PRO-A): aprobados por el dueño el 25/11/2026 con esta redacción exacta (respuesta relevada por el orquestador; `textos-de-produccion-dia-uno-2026-11-25.md`, TP-4, TP-5 y
  // TP-9; DEC-1370 los resume). Cambian lo que se entiende del stock: con stock propio la venta deja de descontar los ingredientes (decisión previa 94).
  "produccion.elaborado.tiene_stock_propio": {
    porDefecto: "Tiene stock propio: {existencia}",
    marcadores: ["existencia"],
  },
  "produccion.elaborado.no_tiene_stock_propio": {
    porDefecto: "No tiene stock propio: descuenta sus ingredientes.",
  },
  "produccion.elaborado.aviso_al_encender": {
    largoMaximo: 160,
    porDefecto:
      "Al encenderlo, este producto deja de descontar sus ingredientes al venderse: se descuentan al producir.",
  },
  // Condición del dueño (26/11/2026) sobre DEC-PRO-001; texto aceptado por delegación (fila 173), DEC-PRO-004.
  "produccion.elaborado.aviso_cuentas_abiertas": {
    largoMaximo: 160,
    porDefecto:
      "Hay cuentas abiertas con este plato. Al cerrarlas se descontará el plato y no sus ingredientes. ¿Confirmás?",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-produccion.ts",
        nombre: "CLAVES_DE_ERRORES_DE_PRODUCCION",
      },
    ],
    fuente: { decision: "DEC-PRO-004" },
  },

  // PR-PRO-1 «Conciliar al reponer»: al abrir una tanda nueva se pregunta cuánto quedó de la anterior. Los 8 textos están ACEPTADOS: 1, 2, 3, 4, 7 y 8 por el orquestador (delegación fila 173, 05/12/2026; no tocan dinero, permisos ni fiscal) y
  // 5 y 6 por el dueño (05/12/2026; tocan stock). La diferencia NO se llama «merma» (DEC-PRO-106).
  "produccion.conciliar.pregunta": {
    // Redacción cambiada por el dueño el 06/12/2026 (DEC-PRO-113): sin la unidad en la frase (el catálogo de unidades no tiene plural); la unidad va al lado del campo, en su símbolo.
    porDefecto: "¿Cuánto queda de {producto}?",
    marcadores: ["producto"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/produccion/modelo-de-nueva-orden.ts",
        nombre: "opcionesDeProducto",
      },
    ],
    fuente: { decision: "DEC-PRO-113" },
  },
  "produccion.conciliar.saldo_teorico": {
    porDefecto: "Según los registros, deberían quedar {cantidad}.",
    marcadores: ["cantidad"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/produccion/modelo-de-nueva-orden.ts",
        nombre: "opcionesDeProducto",
      },
    ],
    fuente: { decision: "DEC-PRO-100" },
  },
  "produccion.conciliar.no_se": {
    porDefecto: "No sé",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/produccion/modelo-de-nueva-orden.ts",
        nombre: "textosDeNuevaOrden",
      },
    ],
    fuente: { decision: "DEC-PRO-106" },
  },
  "produccion.conciliar.pendiente": {
    porDefecto: "Pendiente de conciliación",
    fuente: { decision: "DEC-PRO-106" },
  },
  "produccion.conciliar.diferencia_de_la_tanda": {
    porDefecto: "Diferencia de la tanda",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/modulos/produccion/dominio/conciliacion.ts",
        nombre: "detalleDelAjusteDeConciliacion",
      },
    ],
    fuente: { decision: "DEC-PRO-106" },
  },
  "produccion.conciliar.inconsistencia": {
    porDefecto: "Más de lo esperado",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/modulos/produccion/dominio/conciliacion.ts",
        nombre: "detalleDelAjusteDeConciliacion",
      },
    ],
    fuente: { decision: "DEC-PRO-103" },
  },
  "produccion.error.conciliacion_invalida": {
    porDefecto: "Escribí cuánto quedó, con el 0 si no queda nada, o elegí «No sé».",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-produccion.ts",
        nombre: "CLAVES_DE_ERRORES_DE_PRODUCCION",
      },
    ],
    fuente: { decision: "DEC-PRO-106" },
  },
  "produccion.error.unidad_de_la_conciliacion": {
    porDefecto: "Cargá lo que quedó en la unidad del producto.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-produccion.ts",
        nombre: "CLAVES_DE_ERRORES_DE_PRODUCCION",
      },
    ],
    fuente: { decision: "DEC-PRO-106" },
  },

  // Textos de la maqueta aprobada `produccion.html` (09/11/2026) que no tenían fila propia en «Textos aprobados»; aceptados por el orquestador por delegación del dueño (DDD filas 173 y 174, DEC-0555).
  // Fuente de cada uno: la línea de `10-ux-ui/prototipos-gastronomia/produccion.html` de Pedernal-docs.
  "produccion.lista.todas": { porDefecto: "Todas" }, // línea 341
  "produccion.lista.abiertas": { porDefecto: "Abiertas" }, // línea 341
  "produccion.orden.consumio": { porDefecto: "Consumió" }, // línea 373
  "produccion.orden.anulada": { porDefecto: "Orden anulada" }, // línea 370
  "produccion.accion.anular_explicacion": {
    porDefecto: "Se devuelve lo consumido y se saca lo producido. Queda el registro de la orden.",
  }, // línea 402
  "produccion.cierre.esperado_obtenido": {
    porDefecto: "Esperado {esperado} · obtenido {obtenido}",
    marcadores: ["esperado", "obtenido"],
  }, // línea 372
  "produccion.accion.sin_conexion": { porDefecto: "No se puede enviar sin conexión." }, // líneas 361 y 389

  // receta.html «Textos aprobados», fila «Lista» y fila «Sin receta».
  "receta.pantalla.recetas": { porDefecto: "Recetas" },
  "receta.lista.sin_receta": { porDefecto: "Sin receta" },
  "receta.lista.con_receta": { porDefecto: "Con receta" },
  "receta.lista.producto_sin_receta": { porDefecto: "Este producto no tiene receta" },
  // receta.html, fila «Ficha» (decisión 74; «Receta de la central» y «Receta propia» quedan fuera: P-3).
  "receta.ficha.version": { porDefecto: "Versión" },
  "receta.ficha.vigente": { porDefecto: "vigente" },
  // Receta propia por sucursal (CYN 74): los tres textos aprobados el 09/11/2026 en `receta.html` («Receta de la central», «Receta propia de esta sucursal», «La central cambió»), ahora que se construye; DEC-PRO-006.
  "receta.ficha.receta_de_la_central": {
    porDefecto: "Receta de la central",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
        nombre: "armarLaReceta",
      },
    ],
    fuente: { decision: "DEC-PRO-006" },
  },
  "receta.ficha.receta_propia_de_esta_sucursal": {
    porDefecto: "Receta propia de esta sucursal",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
        nombre: "armarLaReceta",
      },
    ],
    fuente: { decision: "DEC-PRO-006" },
  },
  // Receta propia por sucursal: «Guardar como receta propia» (aprobado el 09/11/2026 en receta.html) y «Volver a la central» (propuesto; aceptado por delegación, fila 173), DEC-PRO-006.
  "receta.edicion.guardar_como_receta_propia": {
    porDefecto: "Guardar como receta propia",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-formulario-de-receta.ts",
        nombre: "textosDelFormulario",
      },
    ],
    fuente: { decision: "DEC-PRO-006" },
  },
  "receta.edicion.volver_a_la_central": {
    porDefecto: "Volver a la central",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
        nombre: "armarLaReceta",
      },
    ],
    fuente: { decision: "DEC-PRO-006" },
  },
  "receta.ficha.la_central_cambio": {
    porDefecto: "La central cambió",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
        nombre: "armarLaReceta",
      },
    ],
    fuente: { decision: "DEC-PRO-006" },
  },
  // Versiones y «Comparar» (entrega 2 de Recetas; maqueta `receta.html`, decisión 99): los únicos textos nuevos, propuestos y aceptados por delegación (fila 173), DEC-PRO-007.
  "receta.comparar.agregado": {
    porDefecto: "Agregado",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts",
        nombre: "armarLaComparacion",
      },
    ],
    fuente: { decision: "DEC-PRO-007" },
  },
  "receta.comparar.quitado": {
    porDefecto: "Quitado",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts",
        nombre: "armarLaComparacion",
      },
    ],
    fuente: { decision: "DEC-PRO-007" },
  },
  "receta.comparar.cambio": {
    porDefecto: "Cambió",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts",
        nombre: "armarLaComparacion",
      },
    ],
    fuente: { decision: "DEC-PRO-007" },
  },
  "receta.comparar.sin_cambios": {
    porDefecto: "No hay cambios.",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts",
        nombre: "armarLaComparacion",
      },
    ],
    fuente: { decision: "DEC-PRO-007" },
  },
  // «Antes… → ahora…» de «Comparar» (maqueta `receta.html`, `textoCambio`): los dos textos aprobados por el dueño el 02/12/2026, DEC-PRO-008.
  "receta.comparar.antes": {
    porDefecto: "Antes",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts",
        nombre: "armarLaComparacion",
      },
    ],
    fuente: { decision: "DEC-PRO-008" },
  },
  "receta.comparar.ahora": {
    porDefecto: "ahora",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts",
        nombre: "armarLaComparacion",
      },
    ],
    fuente: { decision: "DEC-PRO-008" },
  },
  // Food cost y margen en la ficha (maqueta aprobada por el dueño el 02/12/2026, «Aprobado las tres»): los dos textos nuevos, DEC-PRO-009.
  "receta.ficha.precio_sin_iva": {
    porDefecto: "Precio sin IVA",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
        nombre: "armarLaReceta",
      },
    ],
    fuente: { decision: "DEC-PRO-009" },
  },
  "receta.ficha.sin_dato": {
    porDefecto: "Sin dato",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
        nombre: "armarLaReceta",
      },
    ],
    fuente: { decision: "DEC-PRO-009" },
  },
  ...TEXTOS_DE_ELECCIONES_DE_LA_RECETA,
  // receta.html, fila «Ficha»: ingredientes, merma, bruto, costo, food cost y margen (decisión 74).
  "receta.ficha.ingredientes": { porDefecto: "Ingredientes" },
  "receta.ficha.merma": { porDefecto: "Merma" },
  "receta.ficha.bruto": { porDefecto: "Bruto" },
  "receta.ficha.costo": { porDefecto: "Costo" },
  "receta.ficha.food_cost": { porDefecto: "Food cost" },
  "receta.ficha.margen": { porDefecto: "Margen" },
  // receta.html, fila «Ficha» (decisiones 77 y 82).
  "receta.ficha.segun_lo_que_elija_el_cliente": { porDefecto: "Según lo que elija el cliente" },
  "receta.ficha.no_entran_en_el_costo": { porDefecto: "No entran en el costo" },
  // receta.html, fila «Edición y versiones».
  "receta.edicion.editar": { porDefecto: "Editar" },
  "receta.edicion.guardar_como_version": {
    porDefecto: "Guardar como versión {numero}",
    marcadores: ["numero"],
  },
  "receta.edicion.versiones": { porDefecto: "Versiones" },
  "receta.edicion.comparar": { porDefecto: "Comparar" },
  // Pantalla de Recetas, «ver» (REC-A): textos aprobados por el dueño y listados en `recetas-pantalla.md` §5 (repositorio de documentos): «Neto» el 13/11/2026 (DDD:102), «Rinde», «Pasos» y «Costo de la comida»
  // el 14/11/2026 (DDD:119 y 123) y «Todas» el 15/11/2026 (T24 a T27, DDD:165). «Sin costo» reusa `stock.accion.sin_costo`; «Sin resultados», `catalogo.lista.sin_resultados`.
  "receta.ficha.neto": { porDefecto: "Neto" },
  "receta.ficha.rinde": { porDefecto: "Rinde" },
  "receta.ficha.pasos": { porDefecto: "Pasos" },
  "receta.ficha.costo_de_la_comida": { porDefecto: "Costo de la comida" },
  "receta.lista.todas": { porDefecto: "Todas" },
  // Pantalla de Recetas, guardar (REC-B): «Costo antes», «Costo ahora» y «Diferencia» (aprobados el 14/11/2026, DDD:119 y 123) y «Volver a editar» (15/11/2026, T24 a T27, DDD:165), de `recetas-pantalla.md` §5.
  // «Guardar», «Quitar», «Producto», «Sin elegir», «Agregar» y «Cancelar» reusan los textos ya aprobados de catálogo y de compras (una regla, un lugar).
  "receta.edicion.costo_antes": { porDefecto: "Costo antes" },
  "receta.edicion.costo_ahora": { porDefecto: "Costo ahora" },
  "receta.edicion.diferencia": { porDefecto: "Diferencia" },
  "receta.edicion.volver_a_editar": { porDefecto: "Volver a editar" },
  // «Agregar ingrediente»: el botón y el título de la hoja de ingredientes (`receta.html`, `vHoja`). Aprobado por el dueño el 15/11/2026, fila 171 (T28 y T29); se declara acá porque hasta ahora la
  // pantalla usaba «Agregar» (`compras.ficha.agregar`). Lo usa el formulario de la receta; DEC-PRO-010.
  // El aviso cuando «Nuevo producto» dentro de la hoja crea el producto pero no lo puede dejar controlando stock (la persona no tiene el permiso de controlar): texto aprobado por el dueño el 02/12/2026 («Acepto recomendaciones»), DEC-PRO-012.
  "receta.edicion.sin_control_de_stock": {
    porDefecto: "Se creó sin controlar el stock",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-formulario-de-receta.ts",
        nombre: "textosDelFormulario",
      },
    ],
    fuente: { decision: "DEC-PRO-012" },
  },
  "receta.edicion.agregar_ingrediente": {
    porDefecto: "Agregar ingrediente",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/recetas/modelo-de-formulario-de-receta.ts",
        nombre: "textosDelFormulario",
      },
    ],
    fuente: { decision: "DEC-PRO-010" },
  },
  // «Nueva receta» (TP-16): el patrón aprobado «Nuevo producto», «Nueva compra», «Nueva orden» (`textos-por-aprobar.html:39`, N.° 68 y 278) y la decisión del dueño del 15/11/2026 (DDD:165). Aceptado por
  // delegación del orquestador (fila 173, DEC-1068); se cambia su porDefecto acá.
  "receta.lista.nueva_receta": { porDefecto: "Nueva receta" },
  // receta.html, fila «Ficha de cocina» (idea 6, decisión 99).
  "receta.ficha_de_cocina.titulo": { porDefecto: "Ficha de cocina" },
  // El genérico de la pantalla de Recetas (rechazo de guardar). Texto ya aprobado y repetido por módulo (`caja.error.accion_no_permitida`, `catalogo.error.accion_no_permitida`):
  // interfaz sobria, dueño 30/10/2026 («Mensaje genérico … antes que uno por acción», CLAUDE.md); fila «Rechazo del servidor» de `recetas-pantalla.md` §5 y §6 (15/11/2026). DEC-0575.
  "receta.error.accion_no_permitida": { porDefecto: "Esta acción no está permitida" },
} as const;
