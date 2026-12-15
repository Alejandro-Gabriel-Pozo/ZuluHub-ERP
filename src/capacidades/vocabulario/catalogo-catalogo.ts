import { USOS_DE_LA_IMAGEN_DE_CARTA } from "./usos-de-la-imagen-de-carta";
import { TEXTOS_DE_FAMILIAS } from "./textos-de-familias";
import { TEXTOS_DE_OPCIONES } from "./textos-de-opciones";
import { TEXTOS_DE_LA_CARTA_EN_LINEA } from "./textos-de-partes-de-la-carta";

/**
 * Los textos del módulo `catalogo` (prefijo `catalogo.`). Nace vacío (E0-T4): cada etapa que construye el módulo suma acá los suyos, cada uno con su fuente verificable, sin tocar `catalogo.ts` (que ya lo incluye). Existe aparte para que E2, E3 y E4 no editen el mismo archivo.
 *
 * A1 (Productos y precios), primera carga: lista (T1), ficha de datos (T2a), alta (T6) y precio (T3). Fuente de TODO lo que sigue: la maqueta APROBADA `Pedernal-docs/10-ux-ui/prototipos-gastronomia/productos.html` (aprobada por el dueño el 12/11/2026: «Productos también. Solo 2, 4 y 8»; su tabla «Textos nuevos» está aprobada
 * desde el 09/11/2026) y `11-especificaciones/decisiones-del-dueno-2026-11.md` (12/11/2026). Cada grupo cita su fila de «Textos nuevos». En lo que se ve, «medida» y nunca «tamaño»
 * (dueño, 12/11/2026). Lo que NO se carga y por qué: «Categoría» (la maqueta la nombra junto a «Sección de la carta» y el servidor solo tiene la sección: pregunta pendiente al dueño),
 * lo de «Cómo se compra», la alta rápida, las variantes, los grupos de opciones y el consumo (son de T4, de compra y de receta), y los textos «por aprobar» de la maqueta
 * («Precios de», «La empresa», «Ejemplo», «Cómo se vende», «Ocultar»…).
 */
export const TEXTOS_DE_CATALOGO = {
  ...TEXTOS_DE_FAMILIAS,
  ...TEXTOS_DE_OPCIONES,
  ...TEXTOS_DE_LA_CARTA_EN_LINEA,
  // productos.html, «Textos nuevos», fila «Lista y ficha».
  "catalogo.lista.titulo": { porDefecto: "Productos" },
  "catalogo.lista.nuevo": { porDefecto: "Nuevo producto" },
  "catalogo.lista.carga_rapida": { porDefecto: "Carga rápida" }, // DEC-PRO-013
  "catalogo.lista.buscar": { porDefecto: "Buscar" },
  "catalogo.ficha.datos": { porDefecto: "Datos" },
  "catalogo.ficha.precios": { porDefecto: "Precios" },
  "catalogo.ficha.opciones": { porDefecto: "Opciones" },
  "catalogo.accion.guardar": { porDefecto: "Guardar" },
  "catalogo.accion.desactivar": { porDefecto: "Desactivar" },
  "catalogo.accion.reactivar": { porDefecto: "Reactivar" },
  "catalogo.accion.cambiar_clase": { porDefecto: "Cambiar clase" }, // DEC-CAT-041
  "catalogo.estado.desactivado": { porDefecto: "Desactivado" },
  "catalogo.estado.falta_completar": { porDefecto: "Falta completar" },

  // productos.html, «Textos nuevos»: fila «Clase, compra y alta rápida» («¿Qué es?», «Todos») y la fila «Materia prima · Insumo · Reventa · Elaborado · Producto vendible», cuyas descripciones
  // «son las de la decisión 69, ya aprobadas».
  "catalogo.lista.que_es": { porDefecto: "¿Qué es?" },
  "catalogo.lista.todos": { porDefecto: "Todos" },
  "catalogo.clase.materia_prima": { porDefecto: "Materia prima" },
  "catalogo.clase.insumo": { porDefecto: "Insumo" },
  "catalogo.clase.reventa": { porDefecto: "Reventa" },
  "catalogo.clase.elaborado": { porDefecto: "Elaborado" },
  "catalogo.clase.vendible": { porDefecto: "Producto vendible" },
  // Las descripciones cortas de cada clase (lo que muestra «¿Qué es?» en el alta, debajo del desplegable): fuente `productos.html`, constante `CLASES` (línea 423), tercer elemento de cada
  // fila; «son las de la decisión 69, ya aprobadas» (tabla «Textos nuevos», aprobada por el dueño el 09/11/2026).
  "catalogo.clase.descripcion.materia_prima": {
    porDefecto: "Se compra y es componente de lo que se elabora y se vende.",
  },
  "catalogo.clase.descripcion.insumo": {
    porDefecto: "Se compra y se consume para operar, sin ser parte del producto.",
  },
  "catalogo.clase.descripcion.reventa": { porDefecto: "Se compra y se vende tal cual." },
  "catalogo.clase.descripcion.elaborado": {
    porDefecto: "Se produce en el negocio y se usa como componente.",
  },
  "catalogo.clase.descripcion.vendible": {
    porDefecto: "Se arma o se produce y se vende; tiene composición.",
  },

  // productos.html, «Textos nuevos», fila «Datos» (sin «Categoría»: ver arriba).
  "catalogo.dato.nombre": { porDefecto: "Nombre" },
  "catalogo.dato.nombre_de_cocina": { porDefecto: "Nombre de cocina" },
  "catalogo.dato.codigo_interno": { porDefecto: "Código interno" },
  "catalogo.dato.codigo_de_barras": { porDefecto: "Código de barras" },
  "catalogo.dato.unidad": { porDefecto: "Unidad" },
  "catalogo.dato.alicuota_de_iva": { porDefecto: "Alícuota de IVA" },
  "catalogo.dato.seccion_de_la_carta": { porDefecto: "Sección de la carta" },
  // PR-3 de Catálogo: la casilla de la ficha. Texto aprobado por el dueño el 09/11/2026 (`productos.html`, «Textos nuevos», fila «¿Qué es? · Todos · Se controla el stock · …»).
  "catalogo.dato.se_controla_el_stock": {
    porDefecto: "Se controla el stock",
    usos: [{ como: "DATO", dato: "control-de-stock-de-producto" }],
    fuente: { decision: "DEC-0797" },
  },
  // Diálogo que confirma el cambio de la casilla (pedido del dueño del 20/11/2026, DEC-0813; inventario aceptado por el orquestador, fila 173). Título, «Confirmar» y «Cancelar» reusan textos ya aprobados. El texto de «activar» lo corrigió el dueño el 05/12/2026 (DEC-STK-011): avisa, no promete que no quede en negativo.
  "catalogo.control_de_stock.activar": {
    largoMaximo: 160,
    porDefecto:
      "Cada venta descuenta stock y avisa si va a quedar en negativo. Si se vende sin receta vigente, aparece “falta receta”.",
    usos: [{ como: "DATO", dato: "control-de-stock-de-producto" }],
    fuente: { decision: "DEC-STK-011" },
  },
  "catalogo.control_de_stock.apagar": {
    porDefecto: "Las ventas no descuentan nada y no hay conteo ni alertas de faltante.",
    usos: [{ como: "DATO", dato: "control-de-stock-de-producto" }],
    fuente: { decision: "DEC-0813" },
  },
  // Opción vacía de los desplegables de la ficha; el desplegable de la alícuota arranca ahí (dueño, 12/11/2026, pregunta 4). Distinto de «Elegí una opción» (`selector.elegir_una_opcion`).
  "catalogo.dato.sin_elegir": { porDefecto: "Sin elegir" },

  // productos.html, sección «Textos aprobados: Alícuota de IVA»: las seis alícuotas de ARCA, en este orden y sin «IVA» (dueño, 12/11/2026, «Recomendadas en todas, aprobado»,
  // decisiones-del-dueno-2026-11.md; valores de la grabación 014-FEParamGetTiposIva, ids 3, 4, 5, 6, 8 y 9). «Exento» y «No gravado» NO se ofrecen en el producto. El orden es el de la
  // maqueta (supuesto del ingeniero, no citado por el dueño).
  "catalogo.alicuota.21": { porDefecto: "21 %" },
  "catalogo.alicuota.10_5": { porDefecto: "10,5 %" },
  "catalogo.alicuota.27": { porDefecto: "27 %" },
  "catalogo.alicuota.5": { porDefecto: "5 %" },
  "catalogo.alicuota.2_5": { porDefecto: "2,5 %" },
  "catalogo.alicuota.0": { porDefecto: "0 %" },

  // productos.html, «Textos nuevos», fila «Precios».
  "catalogo.precio.importe": { porDefecto: "Precio (IVA incluido)" },
  "catalogo.precio.cambiar": { porDefecto: "Cambiar precio" },
  "catalogo.precio.abierto": { porDefecto: "Precio abierto" },
  "catalogo.precio.historial": { porDefecto: "Historial" },
  "catalogo.precio.vigente_desde": { porDefecto: "Vigente desde" },
  "catalogo.precio.segun_medida": { porDefecto: "Según medida" },
  "catalogo.precio.sin_precio": { porDefecto: "Sin precio" },
  // productos.html, fila propia «Aviso de “Otra persona cambió el precio”»: aprobado por el dueño el 12/11/2026 (respuesta a las preguntas chicas). El importe va como marcador.
  "catalogo.precio.vigente_ahora": {
    porDefecto: "El precio vigente ahora es $ {importe}. Revisalo y volvé a intentar.",
    marcadores: ["importe"],
  },

  // productos.html, «Textos nuevos», fila «Errores» (solo los de lista, ficha, alta y precio; los de variantes y opciones son de T4).
  "catalogo.error.nombre_repetido": { porDefecto: "Ya existe un producto con ese nombre" },
  // productos-secciones.html:333, `sec.duplicada` (aprobado por el dueño el 12/11/2026; misma frase que «Ya existe un depósito con ese nombre»).
  "catalogo.error.seccion_repetida": { porDefecto: "Ya existe una sección con ese nombre" },
  "catalogo.error.codigo_repetido": { porDefecto: "Ya existe un producto con ese código" },
  "catalogo.error.codigo_de_barras_invalido": {
    porDefecto: "El código de barras debe tener de 8 a 14 dígitos",
  },
  "catalogo.error.elegi_la_alicuota": { porDefecto: "Elegí la alícuota" },
  "catalogo.error.precio_invalido": { porDefecto: "Escribí un precio válido" },
  "catalogo.error.falta_el_nombre": { porDefecto: "Falta el nombre" },

  // productos.html: la nota «(obligatorio), (opcional), Incluido, · no figura en la carta y Esta acción no está permitida ya están aprobados» (stock.html y esta misma pantalla). Solo
  // los que usan lista, ficha, alta y precio; «Incluido» es de las opciones (T4) y «Entendido» de los cuadros de aviso. «Cancelar» está en la misma maqueta («Reutilizados sin cambio»).
  "catalogo.campo.obligatorio": { porDefecto: "(obligatorio)" },
  "catalogo.campo.opcional": { porDefecto: "(opcional)" },
  "catalogo.lista.no_figura_en_la_carta": { porDefecto: "· no figura en la carta" },
  // Lista vacía (búsqueda sin coincidencias): `productos.html` línea 569 (`<div class="vacio"><p>Sin resultados</p></div>`); decisión del dueño del 13/11/2026 («búsqueda inválida =
  // lista vacía con «Sin resultados»», `decisiones-del-dueno-2026-11.md`).
  "catalogo.lista.sin_resultados": { porDefecto: "Sin resultados" },
  "catalogo.error.accion_no_permitida": { porDefecto: "Esta acción no está permitida" },
  "catalogo.accion.cancelar": { porDefecto: "Cancelar" },

  // Ocultar un producto (A15). Los cinco rótulos son T13 de `textos-nuevos-pendientes.md` (maqueta `productos.html:310-318`, `carta-real-especificacion.md` §10.6 punto 6), aprobados por el dueño el
  // 15/11/2026 (`decisiones-del-dueno-2026-11.md`, DDD:165). «Oculto con existencia negativa», también de T13, no se construye en esta pantalla (hace falta leer la existencia: pregunta pendiente).
  // Los dos mensajes de bloqueo los aprobó el dueño el 12/11/2026 (`productos.html:318`: «3.- sí», textos propuestos por el padre y aprobados): `PRODUCTO_CON_EXISTENCIA` y `PRODUCTO_CON_CONTEO_ABIERTO`.
  "catalogo.ocultar.ocultar": { porDefecto: "Ocultar" },
  "catalogo.ocultar.volver_a_mostrar": { porDefecto: "Volver a mostrar" },
  "catalogo.ocultar.ocultar_en_la_empresa": { porDefecto: "Ocultar en toda la empresa" },
  "catalogo.ocultar.oculto": { porDefecto: "Oculto" },
  "catalogo.ocultar.oculto_en_la_empresa": { porDefecto: "Oculto en toda la empresa" },
  "catalogo.error.primero_existencia_en_cero": { porDefecto: "Primero dejá la existencia en 0." },
  "catalogo.error.conteo_abierto_con_el_producto": {
    porDefecto: "Hay un conteo abierto con este producto.",
  },

  // Secciones de la carta (A8, parte 1). Fuente: la maqueta APROBADA `Pedernal-docs/10-ux-ui/prototipos-gastronomia/productos-secciones.html` (aprobada por el dueño el 12/11/2026,
  // `decisiones-del-dueno-2026-11.md` fila del 12/11 «Maquetas del recorrido mínimo»), tabla «Textos nuevos» (`PA_REG`, líneas 327-334): «Secciones» (`sec.titulo`, línea 328: botón de la
  // ficha y título de la lista; también la fila «Secciones» del menú, fila del 13/11 «Rótulos del menú por áreas aprobados»), «Nueva sección» (`sec.nueva`, línea 329), «Subir» y «Bajar»
  // (`sec.subir`, `sec.bajar`, líneas 331-332: nombre accesible de las flechas). Todo lo demás de la pantalla es de la tabla «Reutilizados» de la misma maqueta (Nombre, Guardar, Cancelar,
  // Desactivar, Reactivar, Desactivado, «Esta acción no está permitida»). Parte 2 (DEC-0520): «Agregar producto» (`sec.agregar`, línea 330: botón de la sección y título del cuadro de elegir producto) y «Quitar»
  // (aprobado en `productos.html:593`, tabla «Textos nuevos»; la maqueta de secciones lo lista entre los reutilizados). «Ya existe una sección con ese nombre» es `catalogo.error.seccion_repetida` (DEC-0453).
  "catalogo.seccion.titulo": { porDefecto: "Secciones" },
  "catalogo.seccion.nueva": { porDefecto: "Nueva sección" },
  "catalogo.seccion.agregar_producto": { porDefecto: "Agregar producto" },
  "catalogo.accion.quitar": { porDefecto: "Quitar" },
  // Nombre accesible de «Quitar» en cada producto (DEC-0522): lleva el nombre del producto, como «Subir {nombre}» (DEC-0433). Aprobado por el orquestador por delegación (DDD filas 173 y 174), misma fuente
  // que las flechas (T22/T23). Lo ve en pantalla solo «Quitar»; el nombre completo lo lee quien usa lector de pantalla. Revertir: quitar la clave y el aria-label.
  "catalogo.seccion.quitar_producto": { porDefecto: "Quitar {nombre}", marcadores: ["nombre"] },
  // SUPUESTO (DEC-0433; pendiente de aprobación del dueño: ficha de la pantalla §5 y pregunta P1, opción A): el nombre accesible de las flechas se compone con el nombre de la sección, como lo hace la
  // maqueta (`aria-label="Subir ' + esc(x.n)`, línea 374: «Subir Cafés»). Lo aprobado es «Subir» y «Bajar» solos; sin el nombre, dos flechas de filas distintas se llaman igual. Revertir: quitar el marcador.
  "catalogo.seccion.subir": { porDefecto: "Subir {nombre}", marcadores: ["nombre"] },
  "catalogo.seccion.bajar": { porDefecto: "Bajar {nombre}", marcadores: ["nombre"] },
  // SUPUESTO (DEC-0434; pendiente de aprobación del dueño: pregunta P1, opción A): nombre accesible del botón ‹ de la barra de las pantallas de una sección, `aria-label` «Volver a la lista» de la maqueta
  // (líneas 381 y 389). No figura en sus «Textos nuevos» ni en los reutilizados. Revertir: quitar el botón (se vuelve por el menú).
  "catalogo.seccion.volver_a_la_lista": { porDefecto: "Volver a la lista" },

  // Carta en línea (C1). Fuente: la maqueta APROBADA `Pedernal-docs/10-ux-ui/prototipos-gastronomia/carta-en-linea.html` (aprobada por el dueño: filas 60 y 70 de `decisiones-del-dueno-2026-11.md`; sus
  // «Textos por aprobar» llevan el visto bueno del 12/11/2026), tabla «Textos por aprobar» (`PA_REG`: «Carta en línea», «Rubro», «Lugar», «Poner en línea», «Sacar de línea», «En línea», «Fuera de línea»,
  // «Dirección pública», «No habilitado», «Salen N productos» / «Sale 1 producto», «Sin sección», «Oculto», «No disponible», «Descargar QR») y de sus «Textos ya aprobados» («Nombre», «Guardar», «Copiar»,
  // «Sin precio», «Desactivado», «Esta acción no está permitida»). NO están: «Frase final» (su rótulo no está confirmado: la propia maqueta lo marca «Pendiente») ni el aviso de «No habilitado» sin la perilla.
  "catalogo.carta.titulo": { porDefecto: "Carta en línea" },
  "catalogo.carta.rubro": { porDefecto: "Rubro" },
  "catalogo.carta.lugar": { porDefecto: "Lugar" },
  "catalogo.carta.poner": { porDefecto: "Poner en línea" },
  "catalogo.carta.sacar": { porDefecto: "Sacar de línea" },
  "catalogo.carta.en_linea": { porDefecto: "En línea" },
  "catalogo.carta.fuera_de_linea": { porDefecto: "Fuera de línea" },
  "catalogo.carta.direccion": { porDefecto: "Dirección pública" },
  "catalogo.carta.descargar_qr": { porDefecto: "Descargar QR" },
  "catalogo.carta.salen": { porDefecto: "Salen {cantidad} productos", marcadores: ["cantidad"] },
  "catalogo.carta.sale_uno": { porDefecto: "Sale 1 producto" },
  "catalogo.carta.sin_seccion": { porDefecto: "Sin sección" },
  "catalogo.carta.oculto": { porDefecto: "Oculto" },
  "catalogo.carta.no_disponible": { porDefecto: "No disponible" },
  // Identidad de la carta (V1: cara, color y logo en «Carta en línea»; inventario aceptado por el orquestador, fila 173). Fuente: las maquetas aprobadas el 09/11/2026 `carta.html` (grupo «Colores»,
  // «Usar lo de la empresa», «Otro color», «Escribí el color como #0e7490», «El texto no se lee bien sobre este color», «Logo», «Quitar»), `carta-caras.html` y las paletas de `PAL`; «Dirección de la imagen»
  // y «La dirección no sirve» son de la fila 171 (15/11/2026). SUPUESTO (DEC-0827): el rótulo «Cara» y los nombres «Día», «Boliche» y «Noche» (la maqueta los muestra, el rótulo exacto no está confirmado).
  "catalogo.carta.cara": {
    porDefecto: "Cara",
    usos: [{ como: "DATO", dato: "cara-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.cara_dia": {
    porDefecto: "Día",
    usos: [{ como: "DATO", dato: "cara-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.cara_boliche": {
    porDefecto: "Boliche",
    usos: [{ como: "DATO", dato: "cara-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.cara_noche": {
    porDefecto: "Noche",
    usos: [{ como: "DATO", dato: "cara-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.colores": {
    porDefecto: "Colores",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.usar_empresa": {
    porDefecto: "Usar lo de la empresa",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.paleta_azul": {
    porDefecto: "Azul",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.paleta_verde": {
    porDefecto: "Verde",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.paleta_bordo": {
    porDefecto: "Bordó",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.paleta_tostado": {
    porDefecto: "Tostado",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.paleta_negro": {
    porDefecto: "Negro",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.paleta_violeta": {
    porDefecto: "Violeta",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.otro_color": {
    porDefecto: "Otro color",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.contraste_aviso": {
    porDefecto: "El texto no se lee bien sobre este color",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.color_invalido": {
    porDefecto: "Escribí el color como #0e7490",
    usos: [{ como: "DATO", dato: "color-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.logo": {
    porDefecto: "Logo",
    usos: [{ como: "DATO", dato: "logo-de-la-carta" }],
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.direccion_de_la_imagen": {
    porDefecto: "Dirección de la imagen",
    usos: USOS_DE_LA_IMAGEN_DE_CARTA,
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.direccion_no_sirve": {
    porDefecto: "La dirección no sirve",
    usos: USOS_DE_LA_IMAGEN_DE_CARTA,
    fuente: { decision: "DEC-0827" },
  },
  "catalogo.carta.quitar": {
    porDefecto: "Quitar",
    usos: USOS_DE_LA_IMAGEN_DE_CARTA,
    fuente: { decision: "DEC-0827" },
  },
  // «Copiar» ya existe en el vocabulario de fiscal (`fiscal.pantalla.config_cert_copiar`); se registra aparte por módulo, con el mismo texto y la misma maqueta (`productos.html`, «Textos nuevos», 09/11/2026).
  "catalogo.accion.copiar": { porDefecto: "Copiar" },
  // Los nombres de las 14 unidades de medida (A2i). FUENTE ÚNICA: la constante `UNID` de la maqueta aprobada `Pedernal-docs/10-ux-ui/prototipos-gastronomia/productos.html` (~línea 421),
  // en el mismo orden que `src/primitivas/unidades/unidades.ts`; decisión del dueño del 13/11/2026 («las 14 unidades se muestran con los nombres de la maqueta de productos»,
  // `decisiones-del-dueno-2026-11.md`, fila del 13/11). La clave de cada una sale del código de la unidad en minúscula (`catalogo.unidad.<codigo>`): el mapa código → clave está en
  // `unidades-de-medida.ts` y falla al compilar si falta alguna unidad.
  "catalogo.unidad.unidad": { porDefecto: "Unidad" },
  "catalogo.unidad.gramo": { porDefecto: "Gramo" },
  "catalogo.unidad.kilogramo": { porDefecto: "Kilogramo" },
  "catalogo.unidad.tonelada": { porDefecto: "Tonelada" },
  "catalogo.unidad.mililitro": { porDefecto: "Mililitro" },
  "catalogo.unidad.litro": { porDefecto: "Litro" },
  "catalogo.unidad.metro_cubico": { porDefecto: "Metro cúbico" },
  "catalogo.unidad.milimetro": { porDefecto: "Milímetro" },
  "catalogo.unidad.centimetro": { porDefecto: "Centímetro" },
  "catalogo.unidad.metro": { porDefecto: "Metro" },
  "catalogo.unidad.centimetro_cuadrado": { porDefecto: "Centímetro cuadrado" },
  "catalogo.unidad.metro_cuadrado": { porDefecto: "Metro cuadrado" },
  "catalogo.unidad.minuto": { porDefecto: "Minuto" },
  "catalogo.unidad.hora": { porDefecto: "Hora" },

  // Clasificación comercial (A14; maqueta aprobada `clasificacion.html`). FUENTE de los ocho textos: `decisiones-del-dueno-2026-11.md`, fila del 12/11/2026 «Maqueta de clasificación comercial
  // aprobada» (línea 92: «Clasificación comercial», «Departamento», «Categoría», «Crear», «Renombrar», «Mover», «Cambiar» y «Primero desactivá lo que tiene adentro.») y fila del 13/11/2026
  // (línea 95: los niveles 2 a 4 se llaman todos «Categoría»); DEC-0535 (aceptados por el orquestador, delegación del dueño, filas 173 y 174). El resto de la pantalla reutiliza claves que ya
  // existen: Desactivar y Reactivar (`catalogo.accion.*`), Guardar, Cancelar, Nombre, Sin elegir, Desactivado, «Vigente desde» (`catalogo.precio.vigente_desde`) y el genérico «Esta acción no está permitida».
  "catalogo.clasificacion.titulo": { porDefecto: "Clasificación comercial" },
  "catalogo.clasificacion.departamento": { porDefecto: "Departamento" },
  "catalogo.clasificacion.categoria": { porDefecto: "Categoría" },
  "catalogo.clasificacion.crear": { porDefecto: "Crear" },
  "catalogo.clasificacion.renombrar": { porDefecto: "Renombrar" },
  "catalogo.clasificacion.mover": { porDefecto: "Mover" },
  "catalogo.clasificacion.cambiar": { porDefecto: "Cambiar" },
  // Nombre accesible (solo lector de pantalla, no se ve) de los niveles repetidos «Categoría»: «Categoría de Restaurante». S14 de `clasificacion.html`; aprobado por el orquestador, por delegación del dueño
  // (DDD filas 173 y 174), el 16/11/2026: usa la palabra aprobada «Categoría», mismo criterio que «Subir {nombre}»; DEC-0536.
  "catalogo.clasificacion.categoria_de": {
    porDefecto: "Categoría de {padre}",
    marcadores: ["padre"],
  },
  "catalogo.error.primero_desactiva": { porDefecto: "Primero desactivá lo que tiene adentro." },
  // A13, tramo Opciones. Fuente de todo este bloque: la maqueta aprobada `Pedernal-docs/10-ux-ui/prototipos-gastronomia/productos.html`, tabla «Textos nuevos» (`:308`, aprobados por el
  // dueño el 09/11/2026): fila «Opciones» («Variantes · Agregar variante · Es la medida · Grupos de opciones · Agregar grupo · Incluida · Adicional · Obligatorio · Opcional · Se puede
  // elegir más de una · Recargo · Agregar opción · Quitar») y fila «Copiar de otro producto · Copiar · Producto». «Agregar variante» y «Es la medida» son del tramo de medidas; «Quitar» de
  // opciones vuelve con el de consumo (la maqueta no lo dibuja en el grupo: una opción se saca vaciando su nombre).
  "catalogo.opciones.grupos": { porDefecto: "Grupos de opciones" },
  "catalogo.opciones.agregar_grupo": { porDefecto: "Agregar grupo" },
  "catalogo.opciones.incluida": { porDefecto: "Incluida" },
  "catalogo.opciones.adicional": { porDefecto: "Adicional" },
  "catalogo.opciones.obligatorio": { porDefecto: "Obligatorio" },
  "catalogo.opciones.varias": { porDefecto: "Se puede elegir más de una" },
  "catalogo.opciones.recargo": { porDefecto: "Recargo" },
  "catalogo.opciones.agregar_opcion": { porDefecto: "Agregar opción" },
  "catalogo.opciones.copiar_de_otro": { porDefecto: "Copiar de otro producto" },
  "catalogo.opciones.copiar": { porDefecto: "Copiar" },
  "catalogo.opciones.producto": { porDefecto: "Producto" },
  // `productos.html:308`, fila «Opciones» («Variantes»): se usa solo como título del bloque de la vista previa de «Copiar de otro producto» cuando la copia trae la variante.
  "catalogo.opciones.variantes": { porDefecto: "Variantes" },
  // `productos.html:662` (`vGrupo`): la casilla del grupo dice «No figura en la carta»; el texto aprobado de la lista es «· no figura en la carta» (`catalogo.lista.no_figura_en_la_carta`):
  // misma frase, sin el punto medio y con mayúscula inicial, tal como la dibuja la maqueta.
  "catalogo.opciones.no_figura": { porDefecto: "No figura en la carta" },
  // `productos.html:624` (botón «Editar» de la tarjeta de cada grupo) y `:662` (título de la pantalla al editar un grupo).
  "catalogo.accion.editar": { porDefecto: "Editar" },
  // `productos.html`, «Textos nuevos», fila «Errores»: «Una opción incluida no lleva recargo».
  "catalogo.error.incluida_con_recargo": { porDefecto: "Una opción incluida no lleva recargo" },
  // A13, tramo Medidas (DEC-0527). `productos.html`, «Textos nuevos», fila «Opciones» (aprobados 09/11/2026): «Variantes · Agregar variante · Es la medida». En lo que se ve, «medida» y nunca
  // «tamaño» (dueño, 12/11/2026).
  "catalogo.opciones.agregar_variante": { porDefecto: "Agregar variante" },
  "catalogo.opciones.es_la_medida": { porDefecto: "Es la medida" },
  // `productos.html`, segunda tabla de «Textos nuevos» (decisiones 138, 139 y 147; «por aprobar», los redactó el ingeniero): «Un producto admite una sola variante» (decisión 138: una sola variante).
  "catalogo.error.una_sola_variante": { porDefecto: "Un producto admite una sola variante" },
  // A13, tramo Consumo (DEC-0529). Fuente: la maqueta `productos.html`, función `vConsumo` y tabla «Textos nuevos» (decisiones 138, 139 y 147, 09/11/2026): «Qué consume», «Escala con la medida» y
  // «Agregar insumo» son de Motor2; «Insumo», «Cantidad» y los dos errores están en esa misma tabla o en `validarConsumo`. Sin fila de aprobación propia: los acepta el orquestador (DDD:173).
  "catalogo.consumo.que_consume": { porDefecto: "Qué consume" },
  "catalogo.consumo.insumo": { porDefecto: "Insumo" },
  "catalogo.consumo.cantidad": { porDefecto: "Cantidad" },
  "catalogo.consumo.escala": { porDefecto: "Escala con la medida" },
  "catalogo.consumo.agregar_insumo": { porDefecto: "Agregar insumo" },
  "catalogo.error.insumo_ya_cargado": { porDefecto: "Ese insumo ya está cargado" },
  "catalogo.error.cantidad_mayor_que_cero": {
    porDefecto: "La cantidad tiene que ser mayor que cero",
  },
  // T0, solapa «Cómo se compra» (presentaciones de compra de un producto). Fuente: la maqueta `presentaciones.html` (plan `plan-t0-pantalla-de-presentaciones-2026-11-25.md` §C.1) y la tabla «Textos
  // nuevos» de `productos.html` (aprobada por el dueño el 09/11/2026, fila «Clase, compra y alta rápida»: «Presentación · Cantidad en la unidad base · De peso variable · Peso aproximado ·
  // Agregar presentación»). «Peso aproximado» como rótulo de la MISMA cantidad (un solo campo) y «Sin presentaciones» (de la maqueta aprobada, `productos.html:595`): respuestas del dueño del
  // 25/11/2026 a las preguntas 3 y 4 del plan. «Cómo se compra» es `compras.compra.como_se_compra` (se reusa, no se repite).
  "catalogo.presentacion.nombre": {
    porDefecto: "Presentación",
    usos: [{ como: "DATO", dato: "nombre-de-presentacion" }],
    fuente: { decision: "DEC-0899" },
  },
  "catalogo.presentacion.cantidad": {
    porDefecto: "Cantidad en la unidad base",
    usos: [{ como: "DATO", dato: "cantidad-de-presentacion" }],
    fuente: { decision: "DEC-0899" },
  },
  "catalogo.presentacion.peso_variable": {
    porDefecto: "De peso variable",
    usos: [{ como: "DATO", dato: "presentacion-de-peso-variable" }],
    fuente: { decision: "DEC-0899" },
  },
  "catalogo.presentacion.peso_aproximado": {
    porDefecto: "Peso aproximado",
    usos: [{ como: "DATO", dato: "cantidad-de-presentacion" }],
    fuente: { decision: "DEC-0899" },
  },
  "catalogo.presentacion.agregar": {
    porDefecto: "Agregar presentación",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-0899" },
  },
  "catalogo.presentacion.vacia": {
    porDefecto: "Sin presentaciones",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-0899" },
  },
  // «Nueva promoción» (E8-T10; maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026: DEC-CAT-061). El nombre visible de un combo es «Promoción» (DEC-CAT-056).
  "catalogo.promocion.menu": {
    porDefecto: "Promociones",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-056" },
  },
  "catalogo.promocion.titulo": {
    porDefecto: "Nueva promoción",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.que_lleva": {
    porDefecto: "Qué lleva",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.precio": {
    porDefecto: "Precio",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.cantidad": {
    porDefecto: "Cantidad",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.guardar_version": {
    porDefecto: "Guardar versión",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.asi_queda": {
    porDefecto: "Así queda",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.toda_la_seccion": {
    porDefecto: "Toda la sección",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.elige_uno": {
    porDefecto: "Elige uno",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.van_todos": {
    porDefecto: "Van todos",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.n_de_m": {
    porDefecto: "{n} de {m}",
    marcadores: ["n", "m"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.elige_el_cliente": {
    porDefecto: "Elige el cliente: {medidas}",
    marcadores: ["medidas"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
} as const;
