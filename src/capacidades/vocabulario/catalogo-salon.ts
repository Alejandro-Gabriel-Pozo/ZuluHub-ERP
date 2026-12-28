/**
 * Los textos del módulo `salon` (prefijo `salon.`, E7 §10). Ninguno es nuevo: todos salen de los prototipos que el dueño aprobó el 09/11/2026 (D115,
 * 302 textos), con la fuente de cada grupo en su comentario (`10-ux-ui/prototipos-gastronomia/`, repositorio de documentos). Los errores sin texto
 * propio (`MESA_NO_LIBRE`, `MESA_UNIDA`, `MESA_DIVIDIDA`…) usan el mensaje genérico ya existente. «Cobrar» deshabilitado con platos
 * pendientes dice qué hacer (DEC-SAL-017 y DEC-SAL-020, que matizan D86). Sin texto, a propósito: la cuenta de reserva. A confirmar con el dueño: «Compartido» como rótulo de una línea.
 */

export const TEXTOS_DE_SALON = {
  // salon.html:312-337 (aprobado 09/11): grupo «Estados de la mesa y filtros».
  "salon.texto.estado_libre": { porDefecto: "Libre" },
  "salon.texto.estado_en_pedido": { porDefecto: "En pedido" },
  "salon.texto.estado_ocupada": { porDefecto: "Ocupada" },
  "salon.texto.estado_libres": { porDefecto: "Libres" },
  "salon.texto.estado_ocupadas": { porDefecto: "Ocupadas" },
  "salon.texto.estado_mesas": { porDefecto: "Mesas" },

  // Plano del salón con orientación por mozo (etapa 1 del plano vivo; pedido del dueño del 11/12/2026, maqueta «Armar el salón», vista del mozo). Textos aceptados por delegación (fila 173; DEC-SAL-013): «Desde…» y no «Puerta…» porque la puerta todavía no se dibuja.
  "salon.texto.plano_orientacion": { porDefecto: "Orientación" },
  "salon.texto.plano_orientacion_abajo": { porDefecto: "Desde abajo" },
  "salon.texto.plano_orientacion_izquierda": { porDefecto: "Desde la izquierda" },
  "salon.texto.plano_orientacion_arriba": { porDefecto: "Desde arriba" },
  "salon.texto.plano_orientacion_derecha": { porDefecto: "Desde la derecha" },

  // «Armar el salón» (etapa 2 del plano vivo): el editor del gerente. Todos los textos son los de la maqueta v2 aprobada por el dueño (11 y 12/12/2026), aceptados por delegación (fila 173; DEC-SAL-015). Los cuatro lados de la
  // vista del mozo y su rótulo reusan los de la etapa 1 (`plano_orientacion*`); «Número» y «Guardar» reusan los de la pantalla de mesas; los estados, los de la pantalla del salón.
  "salon.texto.plano_editor_titulo": { porDefecto: "Armar el salón" },
  "salon.texto.plano_figura_mesa_redonda": { porDefecto: "Mesa redonda" },
  "salon.texto.plano_figura_mesa_cuadrada": { porDefecto: "Mesa cuadrada" },
  "salon.texto.plano_figura_mesa_larga": { porDefecto: "Mesa larga" },
  "salon.texto.plano_figura_barra": { porDefecto: "Barra" },
  "salon.texto.plano_figura_pared": { porDefecto: "Pared" },
  "salon.texto.plano_figura_puerta": { porDefecto: "Puerta" },
  "salon.texto.plano_figura_columna": { porDefecto: "Columna" },
  "salon.texto.plano_figura_cocina": { porDefecto: "Cocina" },
  "salon.texto.plano_editor_girar": { porDefecto: "Girar" },
  "salon.texto.plano_editor_mas_largo": { porDefecto: "Más largo" },
  "salon.texto.plano_editor_mas_corto": { porDefecto: "Más corto" },
  "salon.texto.plano_editor_quitar": { porDefecto: "Quitar" },
  "salon.texto.plano_editor_descartar": { porDefecto: "Descartar" },
  "salon.texto.plano_editor_mozo": { porDefecto: "Así lo ve el mozo" },
  "salon.texto.plano_editor_aviso_superpuestas": { porDefecto: "Hay figuras superpuestas." },
  "salon.texto.plano_editor_aviso_numeros": { porDefecto: "Hay dos mesas con el mismo número." },
  "salon.texto.plano_editor_aviso_sin_guardar": { porDefecto: "Hay cambios sin guardar" },
  "salon.texto.plano_editor_guardado": { porDefecto: "Guardado" },
  "salon.texto.plano_editor_aviso_cuenta_abierta": {
    porDefecto: "La mesa {numero} tiene una cuenta abierta: no se puede mover ni quitar.",
    marcadores: ["numero"],
  },

  // salon.html:312-337; D59: grupo «Mesa y pedido».
  "salon.texto.mesa_tomar_pedido": { porDefecto: "Tomar pedido" },
  "salon.texto.mesa_mesa_libre": { porDefecto: "Mesa libre" },
  "salon.texto.mesa_la_mesa_no_tiene_pedido": { porDefecto: "La mesa no tiene pedido" },
  "salon.texto.mesa_liberar_mesa": { porDefecto: "Liberar mesa" },
  "salon.texto.mesa_cambiar_de_mesa": { porDefecto: "Cambiar de mesa" },
  // La precuenta (dueño, 25/12/2026; DEC-VEN-150): textos dictados y aprobados por él.
  "salon.texto.cuenta_imprimir_cuenta": { porDefecto: "Imprimir cuenta" },
  "salon.texto.cuenta_toda_la_mesa": { porDefecto: "Toda la mesa" },
  "salon.texto.cuenta_cambio_desde_la_impresion": {
    porDefecto: "La cuenta cambió desde que se imprimió. Imprimila de nuevo antes de cobrar.",
  },
  // Dueño, 23/12/2026 (acta A-66 punto B5) y texto reemplazado el 24/12/2026 (DEC-SAL-017): se lee junto a «Cobrar» apagado cuando hay platos «Para enviar».
  "salon.texto.mesa_enviar_antes_de_cobrar": {
    porDefecto: "Hay productos sin enviar. Envialos o sacalos para poder cobrar.",
    largoMaximo: 70,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-la-mesa.ts",
        nombre: "textosDeLaMesa",
      },
    ],
    fuente: { decision: "DEC-SAL-017" },
  },
  // Dueño, 24/12/2026, hoja 7 punto 2 (DEC-SAL-020): se lee junto a «Cobrar» apagado cuando lo único que falta son los platos en espera.
  "salon.texto.mesa_pedir_antes_de_cobrar": {
    porDefecto: "Hay platos en espera. Pedí que salgan o sacalos para poder cobrar.",
    largoMaximo: 70,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-la-mesa.ts",
        nombre: "textosDeLaMesa",
      },
    ],
    fuente: { decision: "DEC-SAL-020" },
  },
  "salon.texto.mesa_pasar_a_la_mesa": { porDefecto: "Pasar a la mesa" },
  "salon.texto.mesa_no_hay_mesas_libres": { porDefecto: "No hay mesas libres" },

  // salon.html:312-337: grupo «Dividir».
  "salon.texto.dividir_dividir_la_cuenta": { porDefecto: "Dividir la cuenta" },
  "salon.texto.dividir_por_porcentaje": { porDefecto: "Por porcentaje" },
  "salon.texto.dividir_por_items": { porDefecto: "Por ítems" },
  "salon.texto.dividir_parte": { porDefecto: "Parte" },
  "salon.texto.dividir_resto": { porDefecto: "resto" },
  "salon.texto.dividir_agregar_parte": { porDefecto: "Agregar parte" },
  "salon.texto.dividir_usar_en_el_cobro": { porDefecto: "Usar en el cobro" },
  "salon.texto.dividir_cuenta_n": { porDefecto: "Cuenta N" },
  "salon.texto.dividir_pendiente": { porDefecto: "Pendiente" },
  "salon.texto.dividir_cobrada": { porDefecto: "Cobrada" },
  "salon.texto.dividir_volver_a_las_cuentas": { porDefecto: "Volver a las cuentas" },
  "salon.texto.dividir_mesa_cobrada": { porDefecto: "Mesa cobrada" },

  // unir.html:270-274: grupo «Dividir por ítems y unir».
  "salon.texto.unir_dividir_por_items": { porDefecto: "Dividir por ítems" },
  "salon.texto.unir_cuentas": { porDefecto: "Cuentas" },
  "salon.texto.unir_agregar_cuenta": { porDefecto: "Agregar cuenta" },
  "salon.texto.unir_falta_asignar": { porDefecto: "Falta asignar" },
  "salon.texto.unir_cuenta_vacia": { porDefecto: "Cuenta vacía" },
  "salon.texto.unir_dividir_ahora": { porDefecto: "Confirmar división" },
  "salon.texto.unir_entero": { porDefecto: "Entero" },
  "salon.texto.unir_por_unidades": { porDefecto: "Por unidades" },
  "salon.texto.unir_compartido": { porDefecto: "Compartido" },
  "salon.texto.unir_repartir": { porDefecto: "Repartir" },
  "salon.texto.unir_entre_cuales": { porDefecto: "Entre cuáles" },
  "salon.texto.unir_partes_iguales": { porDefecto: "Partes iguales" },
  "salon.texto.unir_el_centavo_que_sobra_va_a_la_cuenta_1": {
    porDefecto: "El centavo que sobra va a la Cuenta 1",
  },
  "salon.texto.unir_division_hecha": { porDefecto: "División confirmada" },
  // Dueño, 24/12/2026, hoja 11 punto 5 (DEC-SAL-025): en la hoja de dividir, antes de confirmar.
  "salon.texto.dividir_no_se_deshace": {
    porDefecto: "Esto no se deshace. Si te equivocás, corregí plato por plato.",
    largoMaximo: 70,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/textos-de-dividir.ts",
        nombre: "textosDeDividir",
      },
    ],
  },
  "salon.texto.unir_unir_con_otra_mesa": { porDefecto: "Unir con otra mesa" },
  "salon.texto.unir_unir_la_mesa": { porDefecto: "Unir la mesa" },
  "salon.texto.unir_en_la_mesa": { porDefecto: "en la mesa" },
  "salon.texto.unir_unida_a_la_mesa": { porDefecto: "Unida a la mesa" },
  "salon.texto.unir_de_la_mesa": { porDefecto: "De la mesa" },
  "salon.texto.unir_la_mesa_ya_tiene_un_cobro": { porDefecto: "La mesa ya tiene un cobro" },
  "salon.texto.unir_no_se_pueden_unir": { porDefecto: "No se pueden unir" },
  "salon.texto.unir_mesa_libre": { porDefecto: "Mesa libre" },
  "salon.texto.unir_unir_ahora": { porDefecto: "Confirmar unión" },
  "salon.texto.unir_cuanto_queda": { porDefecto: "Cuánto queda" },
  "salon.texto.unir_esto_no_se_deshace_para_separar_se_divide_la_cuent": {
    porDefecto: "Esto no se deshace: para separar, se divide la cuenta",
  },

  // mesas.html:287-289: grupo «Mesas (administración)».
  "salon.texto.admin_mesas": { porDefecto: "Mesas" },
  // mesas.html, función `vLista` (`'Mesa ' + m.n`): el rótulo de cada tarjeta de la lista, el mismo «Mesa 5» que ya lleva el papel de la comanda (E7 §10 «Mesa y pedido»).
  "salon.texto.admin_mesa_numero": { porDefecto: "Mesa {numero}", marcadores: ["numero"] },
  "salon.texto.admin_agregar_mesa": { porDefecto: "Agregar mesa" },
  "salon.texto.admin_editar_mesa": { porDefecto: "Editar mesa" },
  "salon.texto.admin_numero": { porDefecto: "Número" },
  "salon.texto.admin_forma": { porDefecto: "Forma" },
  "salon.texto.admin_redonda": { porDefecto: "Redonda" },
  "salon.texto.admin_cuadrada": { porDefecto: "Cuadrada" },
  "salon.texto.admin_larga": { porDefecto: "Larga" },
  "salon.texto.admin_tamano": { porDefecto: "Tamaño" },
  "salon.texto.admin_chica": { porDefecto: "Chica" },
  "salon.texto.admin_mediana": { porDefecto: "Mediana" },
  "salon.texto.admin_grande": { porDefecto: "Grande" },
  "salon.texto.admin_posicion": { porDefecto: "Posición" },
  "salon.texto.admin_columna": { porDefecto: "Columna" },
  "salon.texto.admin_fila": { porDefecto: "Fila" },
  // mesas.html:287-289 e imprimir.html:300: el mismo «Guardar» (un texto, un lugar); lo usan los formularios de mesa (S-1) y de impresora (S-2).
  "salon.texto.admin_guardar": {
    porDefecto: "Guardar",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-mesas.ts",
        nombre: "armarElFormularioDeMesa",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-impresoras.ts",
        nombre: "armarElFormularioDeImpresora",
      },
    ],
  },
  "salon.texto.admin_desactivar": { porDefecto: "Desactivar" },
  "salon.texto.admin_reactivar": { porDefecto: "Reactivar" },
  "salon.texto.admin_desactivada": { porDefecto: "Desactivada" },
  "salon.texto.admin_plano": { porDefecto: "Plano" },
  "salon.texto.admin_escribi_un_numero_del_1_al_99": {
    porDefecto: "Escribí un número del 1 al 99",
  },
  "salon.texto.admin_ya_existe_una_mesa_con_ese_numero": {
    porDefecto: "Ya existe una mesa con ese número",
  },
  "salon.texto.admin_queda_fuera_del_salon": { porDefecto: "Queda fuera del salón" },
  "salon.texto.admin_se_superpone_con_la_mesa": { porDefecto: "Se superpone con la mesa" },

  // mesas.html, función `validar` (línea del `Se superpone con la mesa ' + o.n`): el texto aprobado «Se superpone con la mesa» seguido del número de la mesa que se pisa.
  "salon.error.se_superpone_con_la_mesa": {
    porDefecto: "Se superpone con la mesa {numero}",
    marcadores: ["numero"],
  },

  // Dueño, 24/12/2026, hoja 7 punto 1 B (DEC-SAL-023): al anular o quitar el único plato de una cuenta de una mesa dividida.
  "salon.error.unico_plato_de_la_cuenta": {
    porDefecto:
      "Es el único plato de esta cuenta. Cargá primero el correcto y después anulá este. Si no hay nada para cobrar, pedile a alguien con el permiso «Cerrar cuenta sin consumo».",
    largoMaximo: 180,
  },

  // Dueño, 24/12/2026 (DEC-SAL-022 el texto, DEC-SAL-027 la regla): antes de anular (o de cerrar sin consumo) la parte de un plato compartido.
  "salon.texto.mesa_parte_queda_sin_cobrar": {
    porDefecto: "Esta parte queda sin cobrar: no la paga ninguna cuenta.",
    largoMaximo: 70,
  },

  // SUPUESTO (DEC-SAL-026) del orquestador (24/12/2026), por la delegación de textos: la cuenta cambió entre que se miró y se confirmó el cierre sin consumo.
  "salon.error.cuenta_cambio": {
    porDefecto: "La cuenta cambió mientras la mirabas. Revisala y volvé a intentar.",
    largoMaximo: 80,
  },

  // Dueño, 26/12/2026 (acta A-78, 5a; DEC-VEN-163): la precuenta que no se puede armar.
  "salon.error.no_se_pudo_armar_el_papel": {
    porDefecto:
      "No se pudo armar el papel. Mostrá la cuenta en pantalla y avisale a quien administra el sistema.",
    largoMaximo: 100,
  },

  // Dueño, 24/12/2026, hoja 8 punto 6 (DEC-SAL-021): «Cerrar cuenta sin consumo».
  "salon.texto.mesa_cerrar_sin_consumo": {
    porDefecto: "Cerrar cuenta sin consumo",
    largoMaximo: 30,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-la-mesa.ts",
        nombre: "textosDeLaMesa",
      },
    ],
  },
  "salon.texto.mesa_cerrar_sin_consumo_aviso": {
    porDefecto: "Se anulan los platos de esta cuenta y no se cobra nada.",
    largoMaximo: 60,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-la-mesa.ts",
        nombre: "textosDeLaMesa",
      },
    ],
  },
  "salon.texto.mesa_cerrar_sin_cobrar": {
    porDefecto: "Cerrar sin cobrar",
    largoMaximo: 20,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/salon/modelo-de-la-mesa.ts",
        nombre: "textosDeLaMesa",
      },
    ],
  },

  // Capacidad operativa del salón (dueño, 02/12/2026, «Sí, corregir comensales; aprobado»; DEC-SAL-011): los siete textos nuevos que aprobó con la maqueta.
  "salon.texto.capacidad_sillas": { porDefecto: "Sillas" },
  "salon.texto.capacidad_comensales": { porDefecto: "Comensales" },
  "salon.texto.capacidad_capacidad": { porDefecto: "Capacidad" },
  "salon.texto.capacidad_ocupacion": { porDefecto: "Ocupación" },
  "salon.texto.capacidad_hay_mas_comensales_que_sillas": {
    porDefecto: "Hay más comensales que sillas",
  },
  "salon.texto.admin_escribi_un_numero_del_1_al_40": {
    porDefecto: "Escribí un número del 1 al 40",
  },
  "salon.texto.no_hay_un_servicio_abierto": { porDefecto: "No hay un servicio abierto" },

  // Menú (menu-por-areas.html, texto `p.salon`, aprobado por el dueño: «Salón» como nombre del grupo del área Ventas).
  "salon.texto.grupo_salon": { porDefecto: "Salón" },

  // escritorio.html:321: grupo «Escritorio».
  "salon.texto.escritorio_atajos_de_teclado": { porDefecto: "Atajos de teclado" },
  "salon.texto.escritorio_buscar": { porDefecto: "Buscar" },
  "salon.texto.escritorio_enviar": { porDefecto: "Enviar" },
  "salon.texto.escritorio_cobrar": { porDefecto: "Cobrar" },
  "salon.texto.escritorio_cerrar": { porDefecto: "Cerrar" },
} as const;
