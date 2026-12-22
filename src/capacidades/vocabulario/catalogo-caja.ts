/**
 * Los textos del módulo `caja` (prefijo `caja.`). Nace vacío (E0-T4): cada etapa que construye el módulo suma acá los suyos, cada uno con su
 * fuente verificable, sin tocar `catalogo.ts` (que ya lo incluye). Existe aparte para que E2, E3 y E4 no editen el mismo archivo.
 *
 * MEDIOS = `Pedernal-docs/10-ux-ui/prototipos-gastronomia/medios.html` («Medios de pago, cuentas y cajas», maqueta APROBADA por el dueño el
 * 09/11/2026; mapa de pantallas B1). Su tabla «Textos nuevos» dice que esa versión no suma ninguno y reutiliza los aprobados el 09/11/2026:
 * «Medios de pago · Cuentas de cobro · Cajas · Agregar medio · … · Nombre · Tipo · Editar · Desactivar · Reactivar · Desactivado · Activo ·
 * Guardar · … · Cuenta de cobro: no lleva · opcional · Ya existe un medio con ese nombre · … · Esta acción no está permitida». Los nombres de
 * los tipos de medio son los del arreglo `TIPOS` de la misma maqueta (los cinco primeros, también en `salon.html` «Efectivo, Tarjeta de débito,
 * Tarjeta de crédito, Transferencia, QR»: `caja-y-cobros.md`, texto exacto aprobado el 09/11/2026). Ningún texto de acá está fuera de esa tabla.
 */
export const TEXTOS_DE_CAJA = {
  // MEDIOS, tabla «(reutilizados)»: título de la pantalla y del botón de alta.
  "caja.medios.titulo": { porDefecto: "Medios de pago" },
  "caja.medios.agregar": { porDefecto: "Agregar medio" },
  // C4 (DEC-CAJ-123; dueño, 18/12/2026, «sí, pero que diga cuál usar y no solo cuál evitar»): el aviso de la lista de medios cuando hay un efectivo manual activo además del real. Los nombres salen de la pantalla.
  "caja.medios.aviso_efectivo_doble": {
    porDefecto: 'Hay dos medios "Efectivo" activos. En el arqueo usá "{real}" y no "{manual}".',
    marcadores: ["real", "manual"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-medios-de-pago.ts",
        nombre: "avisoDeEfectivoDoble",
      },
    ],
    fuente: { decision: "DEC-CAJ-123" },
  },
  // MEDIOS, tabla «(reutilizados)»: botones de cada tarjeta y del formulario.
  "caja.accion.editar": { porDefecto: "Editar" },
  "caja.accion.desactivar": { porDefecto: "Desactivar" },
  "caja.accion.reactivar": { porDefecto: "Reactivar" },
  "caja.accion.guardar": { porDefecto: "Guardar" },
  // MEDIOS, tabla «(reutilizados)»: el estado de cada tarjeta.
  "caja.estado.activo": { porDefecto: "Activo" },
  "caja.estado.desactivado": { porDefecto: "Desactivado" },
  // MEDIOS, tabla «(reutilizados)»: rótulos del formulario. «(opcional)» es la palabra «opcional» de la misma tabla, entre paréntesis como en `vFormM`.
  "caja.campo.nombre": { porDefecto: "Nombre" },
  "caja.campo.tipo": { porDefecto: "Tipo" },
  "caja.campo.nombre_opcional": { porDefecto: "Nombre (opcional)" },
  // MEDIOS, tabla «(reutilizados)»: «Cuenta de cobro: no lleva» y «opcional» («Cuenta de cobro: opcional» ya estaba aprobado, texto de «Textos nuevos»).
  "caja.medios.cuenta_no_lleva": { porDefecto: "Cuenta de cobro: no lleva" },
  "caja.medios.cuenta_opcional": { porDefecto: "Cuenta de cobro: opcional" },
  // MEDIOS, arreglo `TIPOS` de la maqueta (y `caja-y-cobros.md` para los cinco primeros).
  "caja.medios.tipo.efectivo": { porDefecto: "Efectivo" },
  "caja.medios.tipo.tarjeta_debito": { porDefecto: "Tarjeta de débito" },
  "caja.medios.tipo.tarjeta_credito": { porDefecto: "Tarjeta de crédito" },
  "caja.medios.tipo.transferencia": { porDefecto: "Transferencia" },
  "caja.medios.tipo.qr": { porDefecto: "QR" },
  "caja.medios.tipo.otro": { porDefecto: "Otro" },
  // MEDIOS, tabla «(reutilizados)»: los títulos de las otras dos listas y sus botones de alta.
  "caja.cuentas.titulo": { porDefecto: "Cuentas de cobro" },
  "caja.cuentas.agregar": { porDefecto: "Agregar cuenta" },
  "caja.cajas.titulo": { porDefecto: "Cajas" },
  "caja.cajas.agregar": { porDefecto: "Agregar caja" },
  // MEDIOS, tabla «(reutilizados)»: rótulos del formulario de una cuenta («(opcional)» como en `vFormC`) y de su sucursal.
  "caja.campo.identificador_opcional": { porDefecto: "Identificador (opcional)" },
  "caja.campo.sucursal": { porDefecto: "Sucursal" },
  // MEDIOS, arreglo `CTIPOS` de la maqueta («Terminal» y «Cuenta bancaria» están en la tabla «(reutilizados)»; «QR» es el de los medios, `caja.medios.tipo.qr`).
  "caja.cuentas.tipo.terminal": { porDefecto: "Terminal" },
  "caja.cuentas.tipo.cuenta_bancaria": { porDefecto: "Cuenta bancaria" },
  // MEDIOS, tabla «(reutilizados)»: los avisos de error de cuentas y cajas.
  "caja.error.cuenta_repetida": { porDefecto: "Ya existe una cuenta con ese nombre" },
  "caja.error.caja_repetida": { porDefecto: "Ya existe una caja con ese nombre" },
  "caja.error.identificador_invalido": { porDefecto: "Identificador no válido" },
  // DATOS DEL COBRO (T4a), `datos-cobro.html` (maqueta aprobada el 09/11/2026, ajustada el 15/11), tabla «Textos nuevos»: «Datos que se piden al cobrar» (pantallas) y «Cupón · Últimos 4 dígitos ·
  // Marca de la tarjeta · Cuotas · DNI» (datos). Aprobados por el dueño el 09/11/2026; el 15/11 se ajustó la pantalla (decisión 184, ficha `pantalla-medios-de-pago-datos-del-cobro.md` §7). DEC-0585.
  "caja.medios.datos_que_se_piden": { porDefecto: "Datos que se piden al cobrar" },
  "caja.dato.cupon": { porDefecto: "Cupón" },
  "caja.dato.ultimos4": { porDefecto: "Últimos 4 dígitos" },
  "caja.dato.marca": { porDefecto: "Marca de la tarjeta" },
  "caja.dato.cuotas": { porDefecto: "Cuotas" },
  "caja.dato.dni": { porDefecto: "DNI" },
  // MEDIOS, tabla «(reutilizados)»: los dos avisos de error de esta pantalla («Ya existe un medio con ese nombre» y el genérico).
  "caja.error.medio_repetido": { porDefecto: "Ya existe un medio con ese nombre" },
  "caja.error.accion_no_permitida": { porDefecto: "Esta acción no está permitida" },
  // Motivo que la persona puede corregir (DEC-PAN-122; tabla de textos aprobada por el dueño el 05/12/2026).
  "caja.error.servicio_abierto": {
    porDefecto: "Hay servicios abiertos. Cobralos o cerralos antes de cerrar la caja.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  // C2 (DEC-VEN-112; dueño, 17/12/2026, «No se devuelve sin la nota de crédito correspondiente»; texto aprobado por Padre en el plan): devolver dinero de un ticket facturado sin la nota de crédito autorizada que lo respalde.
  "caja.error.devolucion_requiere_nota_de_credito": {
    porDefecto: "Primero hay que emitir la nota de crédito.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-VEN-112" },
  },
  // DEC-CAJ-100 / DEC-CAJ-103 (aprobado por el dueño el 05/12/2026, «mensaje por motivo corregible»): una salida en efectivo, o una devolución en efectivo, que dejaría la caja por debajo de cero.
  // La caja fuerte (E1b-1).
  "caja.fuerte.titulo": {
    porDefecto: "Caja fuerte",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/app/s/app/(operacion)/caja/caja-fuerte/page.tsx",
        nombre: "PaginaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.nueva": {
    porDefecto: "Nueva caja fuerte",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/AltaDeCajaFuerte.cliente.tsx",
        nombre: "AltaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.guardar": {
    porDefecto: "Guardar en caja fuerte",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/TarjetaDeCajaFuerte.cliente.tsx",
        nombre: "TarjetaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.sacar": {
    porDefecto: "Sacar de la caja fuerte",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/TarjetaDeCajaFuerte.cliente.tsx",
        nombre: "TarjetaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.saldo_inicial": {
    porDefecto: "Saldo inicial",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/TarjetaDeCajaFuerte.cliente.tsx",
        nombre: "TarjetaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.sin_arrancar": {
    porDefecto: "Sin arrancar",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/TarjetaDeCajaFuerte.cliente.tsx",
        nombre: "TarjetaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.efectivo_en_la_caja": {
    porDefecto: "Efectivo en la caja",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeTraspaso.cliente.tsx",
        nombre: "FormularioDeTraspaso",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.fuerte.error.sin_saldo": {
    porDefecto: "No hay saldo suficiente en la caja fuerte",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-CAJ-132" },
  },
  "caja.error.sin_efectivo_suficiente": {
    porDefecto: "No hay efectivo suficiente en la caja para esta salida.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-CAJ-100" },
  },
  // MOSTRADOR, lista «(reutilizados)» de `caja.html` (línea 282; ya aprobados en la versión anterior de la pantalla): título de la pantalla y de la barra, el estado de la caja y «Abrir caja».
  // «Abierta» y «Cerrada» son las del estado de la sesión de caja (`caja.html`, `pillS`). «Jornada» y «Corte» arman la cabecera «Jornada {fecha} · Corte {hora}» (M14 de `textos-mostrador-pendientes.md`,
  // aprobado el 15/11/2026, DDD:171). «Cancelar» es la de todos los modales (`catalogo.accion.cancelar`).
  "caja.pantalla.titulo": { porDefecto: "Caja" },
  "caja.estado.abierta": { porDefecto: "Abierta" },
  "caja.estado.cerrada": { porDefecto: "Cerrada" },
  "caja.sesion.abrir": { porDefecto: "Abrir caja" },
  "caja.sesion.jornada": { porDefecto: "Jornada" },
  "caja.sesion.corte": { porDefecto: "Corte" },
  // SUPUESTO (DEC-0475): «Fondo inicial» no tiene fila propia en las tablas aprobadas (`servidor-del-mostrador-minimo.md` §8); se declara por delegación del dueño (DDD filas 173 y 174).
  // Revertirlo es sacar esta clave y el rótulo del campo.
  "caja.campo.fondo_inicial": { porDefecto: "Fondo inicial" },
  "caja.accion.cancelar": { porDefecto: "Cancelar" },
  // MOSTRADOR, «(reutilizados)»: cerrar caja, cancelar el cierre y contar.
  "caja.sesion.cerrar": { porDefecto: "Cerrar caja" },
  "caja.sesion.cancelar_cierre": { porDefecto: "Cancelar cierre" },
  "caja.sesion.contar": { porDefecto: "Contar" },
  // MOSTRADOR, «(reutilizados)»: Contar, columnas del arqueo («Observación» lleva «(opcional)» como en `caja.html`, `vCierre`, y como `caja.campo.nombre_opcional`), el efectivo por billetes y monedas y su total.
  "caja.arqueo.esperado": { porDefecto: "Esperado" },
  "caja.arqueo.contado": { porDefecto: "Contado" },
  "caja.arqueo.diferencia": { porDefecto: "Diferencia" },
  "caja.arqueo.observacion_opcional": { porDefecto: "Observación (opcional)" },
  "caja.arqueo.billetes": { porDefecto: "Billetes" },
  "caja.arqueo.cantidad": { porDefecto: "Cantidad" },
  "caja.arqueo.monedas": { porDefecto: "Monedas" },
  "caja.arqueo.total_contado": { porDefecto: "Total contado" },
  // MOSTRADOR, tabla «Textos nuevos» de `caja.html` (decisión 175 + e3b §8.1 filas 21 y 22, que reutilizan «Conforme», «Conforme general» y «Sin declarar» ya aprobados el 14/11/2026;
  // «Sin cuenta», decisión 151 y e3 §3.3): las claves son las que esa tabla declara.
  "caja.conforme": { porDefecto: "Conforme" },
  "caja.conforme_general": { porDefecto: "Conforme general" },
  "caja.sin_declarar": { porDefecto: "Sin declarar" },
  "caja.sin_cuenta": { porDefecto: "Sin cuenta" },
  // MOSTRADOR, M12 y T4 (aprobados el 15/11/2026, DDD:171 y DDD:165): resumen de la última sesión y «Anulado» (`caja.html:405`).
  "caja.sesion.ultima": { porDefecto: "Última sesión" },
  "caja.estado.anulado": { porDefecto: "Anulado" },
  // SUPUESTO (DEC-0476): rótulos de la clase de cada movimiento de la lista; la maqueta aprobada los muestra («Fondo inicial», `caja.html` línea 382; «Cobro», línea 383; «Anulación», línea 502) y no
  // tienen fila propia en las tablas aprobadas. Revertirlo es sacar estas tres claves y el rótulo de la clase en `modelo-de-la-caja.ts`.
  "caja.movimiento.cobro": { porDefecto: "Cobro" },
  "caja.movimiento.fondo_inicial": { porDefecto: "Fondo inicial" },
  "caja.movimiento.anulacion": { porDefecto: "Anulación" },
  // «QUÉ FALTA» EN LA CAJA (PR-CAJ-2, F-05; DEC-CAJ-105: textos aprobados por el dueño el 05/12/2026). Se muestran en `/caja` cuando la sucursal no tiene caja; el enlace usa el título que ya tiene la
  // pantalla de cajas (`caja.cajas.titulo`) y solo se ofrece a quien puede crearla; a los demás se les dice a quién pedírselo. Revertirlo es sacar estas dos claves y el bloque de `PantallaDeCaja`.
  "caja.configuracion.falta_caja": {
    porDefecto: "Todavía no hay una caja en esta sucursal.",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/PantallaDeCaja.tsx",
        nombre: "PantallaDeCaja",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cobrar/textos-de-cobrar.ts",
        nombre: "textosDeCobrar",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  "caja.configuracion.pedirselo_a_quien_administra": {
    porDefecto: "Pedile a quien administra que la cree.",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/PantallaDeCaja.tsx",
        nombre: "PantallaDeCaja",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  // NOMBRES DE LOS MOVIMIENTOS (PR-CAJ-2, F-06; DEC-CAJ-105): la lista de movimientos de la sesión muestra el nombre por el origen (nunca la clase interna). «Pago a proveedor» y «Egreso manual» los aprobó el dueño el 05/12/2026;
  // «Ingreso manual», «Ajuste» y «Devolución» los aceptó Padre por delegación (fila 173; palabras ya usadas en el sistema, sin dinero, permisos ni fiscal). «Salida de dinero» reusa `caja.salida.titulo`.
  "caja.movimiento.pago_a_proveedor": {
    porDefecto: "Pago a proveedor",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  "caja.movimiento.egreso_manual": {
    porDefecto: "Egreso manual",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  "caja.movimiento.ingreso_manual": {
    porDefecto: "Ingreso manual",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  "caja.movimiento.ajuste": {
    porDefecto: "Ajuste",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  "caja.movimiento.devolucion": {
    porDefecto: "Devolución",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
    ],
    fuente: { decision: "DEC-CAJ-105" },
  },
  // SALIDA DE DINERO (maqueta M2 `salida-de-dinero.html`, tabla de textos; DEC-VEN-007, pendiente de OK del dueño): «Salida de dinero» es palabra del dueño; los demás son los textos
  // «A CONFIRMAR» de la maqueta. «Motivo», «Anular», «Escribí el motivo», «Importe», «Cancelar», «Anulado», «Efectivo» y el genérico reusan las claves ya aprobadas.
  "caja.salida.titulo": {
    porDefecto: "Salida de dinero",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.categoria.retiro_del_dueno": {
    porDefecto: "Retiro del dueño",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero.ts",
        nombre: "categoriasDeSalida",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.categoria.gasto_menor": {
    porDefecto: "Gasto menor",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero.ts",
        nombre: "categoriasDeSalida",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.categoria.adelanto_de_sueldo": {
    porDefecto: "Adelanto de sueldo",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero.ts",
        nombre: "categoriasDeSalida",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.categoria.propina_entregada": {
    porDefecto: "Propina entregada",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero.ts",
        nombre: "categoriasDeSalida",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.categoria.otro": {
    porDefecto: "Otro",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero.ts",
        nombre: "categoriasDeSalida",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.campo.categoria": {
    porDefecto: "Categoría",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.campo.quien_recibio": {
    porDefecto: "Quién recibió",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.campo.referencia": {
    porDefecto: "Referencia",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  // Sin rubros cargados (DEC-CAJ-119): lo acepta el orquestador por la delegación de la fila 173; reutiliza «rubros de gasto».
  "caja.salida.sin_rubros": {
    porDefecto: "Todavía no hay rubros de gasto.",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-CAJ-119" },
  },
  "caja.salida.sin_identificar": {
    porDefecto: "Sin identificar",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.registrar": {
    porDefecto: "Registrar salida",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
  "caja.salida.registrada": {
    porDefecto: "Salida registrada",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: { decision: "DEC-VEN-007" },
  },
} as const;
