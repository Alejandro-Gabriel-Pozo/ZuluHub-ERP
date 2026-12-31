/**
 * Los textos de la pantalla «Cierre del día» (prefijo `cierre.`), de a uno con su fuente verificable (DEC-0510). Todos son de la maqueta aceptada
 * `Pedernal-docs/10-ux-ui/prototipos-gastronomia/cierre-del-dia.html` (tres pasos; aceptada por el orquestador por delegación, DDD:183) y de su tabla «Textos nuevos».
 * `DDD:n` = fila `n` de `Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-11.md`.
 *
 *  - DDD:123 (14/11/2026, mensaje del dueño): los textos del cierre «tal cual» (estados, acciones, severidades, los doce controles, «Reconocer», «Conforme»,
 *    «Sin declarar», «Conforme general», «Corregir medio», «Medio correcto» y «Cambió algo mientras mirabas. Revisá y volvé a cerrar»).
 *  - DDD:126 (14/11/2026, mensaje del dueño): «Cobros corregidos», «Ajustes de días cerrados», «Reconocido por … · fecha y hora», «Registrado», «Declarado»,
 *    «Corregido por … · fecha y hora», «Cobros» y «Sin cuenta». Los marcadores no llevan espacios: `{persona}` es el correo de quien lo hizo (DDD:186, respuesta 26A) y
 *    `{cuando}` la fecha y la hora `DD/MM/AAAA hh:mm` (DDD:178).
 *  - DDD:183 (15/11/2026, delegación del dueño, DDD:173 y DDD:174): se aprueba «Siguiente» para pasar de un paso al otro; NO se aprueba «Paso 1 de 3».
 *  - «Cierre del día», «Jornada», «Abierta», «Cerrada», «Diferencia», «Cuenta de cobro», «Cancelar cierre» y «Volver»: ya aprobados (`e3b` §8.1 filas 1 y 2, la
 *    caja y `imprimir.html:327`), reutilizados por la maqueta (su tabla «(reutilizados)»). «Guardar», «Cancelar», «Motivo», «Efectivo» y los demás medios
 *    NO se repiten acá: se usan sus claves de `caja.*`, `catalogo.*` y `stock.*` (una regla, un lugar). El genérico «Esta acción no está permitida» sí tiene su clave
 *    propia (`cierre.error.accion_no_permitida`), como la tienen caja y catálogo: la tabla de códigos públicos no admite dos códigos con la misma clave.
 *  - «Diferencia por anulación de la mesa {mesa}» (`cierre.diferencia_por_anulacion_de_la_mesa`; DEC-SAL-009): son las palabras del dueño del 26/11/2026 (pidió que el cierre diga la anulación de la mesa y no solo un faltante, para que el gerente registre la
 *    salida); rotula una diferencia ya calculada de «Cobrado contra el ticket» sin cambiar dinero ni permisos; la acepta el orquestador por delegación (DDD:173).
 *  - «Ticket {numero}» (`cierre.ticket_numero`): está en la maqueta aceptada (`:426`, «Ticket 0007 · Diferencia $ …») pero no en su tabla de textos aprobados; por
 *    eso es una pregunta pendiente (DEC-0511).
 * «{persona} · {cuando}» (`cierre.cerrada_por`) es la línea de la franja «Cerrada» de la maqueta: no trae palabras nuevas, solo une quién y cuándo con el mismo «·» de
 * «Reconocido por» y «Corregido por».
 * Los doce controles de caja y de ventas se rotulan por la clave del control del servidor (`caja.sesiones_sin_cerrar` → `cierre.control.sesiones_sin_cerrar`: tabla
 * en `apps/web/ui/plantillas/cierre/modelo-del-cierre.ts`, comprobada contra los controles de los módulos). Los tres de stock no se muestran (DDD:183).
 */
const USO_DE_REGISTRAR_DIFERENCIA = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cierre/RegistrarDiferencia.cliente.tsx",
  nombre: "RegistrarDiferencia",
} as const;

export const TEXTOS_DE_CIERRE = {
  "cierre.titulo": { porDefecto: "Cierre del día" },
  "cierre.estado.en_auditoria": { porDefecto: "En cierre" },
  "cierre.accion.iniciar": { porDefecto: "Empezar el cierre" },
  "cierre.accion.cerrar": { porDefecto: "Cerrar el día" },
  "cierre.severidad.bloquea": { porDefecto: "Impide cerrar" },
  "cierre.severidad.reconocible": { porDefecto: "Hay que reconocer" },
  "cierre.severidad.informa": { porDefecto: "Solo informa" },
  "cierre.control.sesiones_sin_cerrar": { porDefecto: "Cajas sin cerrar" },
  "cierre.control.cuentas_abiertas": { porDefecto: "Cuentas abiertas sin cobrar" },
  "cierre.control.servicio_sin_cerrar": { porDefecto: "Servicio sin cerrar" },
  "cierre.control.diferencia_de_arqueo": { porDefecto: "Diferencias de arqueo" },
  "cierre.control.conciliacion_por_medio": { porDefecto: "Conciliación por medio" },
  "cierre.control.cobrado_contra_ticket": { porDefecto: "Cobrado contra el ticket" },
  "cierre.control.tickets_por_cobrar": { porDefecto: "Tickets por cobrar" },
  // Palabra del dueño (25/12/2026): «El cierre del bar muestra aparte el total «Cargado a habitaciones». No entra en el arqueo.»
  "cierre.cargado_a_habitaciones": {
    porDefecto: "Cargado a habitaciones",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/CargadoAHabitaciones.cliente.tsx",
        nombre: "CargadoAHabitaciones",
      },
    ],
    fuente: { decision: "DEC-RES-112" },
  },
  "cierre.control.cortesias": { porDefecto: "Cortesías" },
  "cierre.control.anulaciones": { porDefecto: "Anulaciones" },
  "cierre.control.correcciones": { porDefecto: "Correcciones" },
  "cierre.control.pendientes_de_facturar": { porDefecto: "Pendientes de facturar" },
  "cierre.control.cobros_corregidos": { porDefecto: "Cobros corregidos" },
  "cierre.control.ajustes_a_jornadas_cerradas": { porDefecto: "Ajustes de días cerrados" },
  // DIFERENCIA DE JORNADA CERRADA (PR-CAJ-8, DEC-CAJ-115; textos aprobados por el dueño el 05/12/2026): el control que solo informa lleva la fila nueva de `TEXTO_DE_CONTROL`. El título del registro y
  // «Corrección posterior» (la sección del informe de la jornada original) los consume `modelo-del-cierre.ts` desde PR-CAJ-8b. Revertirlo es sacar estas tres claves y la fila del control.
  "cierre.control.diferencias_de_jornadas_cerradas": {
    porDefecto: "Diferencias de jornadas cerradas",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/modelo-del-cierre.ts",
        nombre: "armarElModeloDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-115" },
  },
  "cierre.diferencia_de_jornada.titulo": {
    porDefecto: "Diferencia de jornada cerrada",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/modelo-del-cierre.ts",
        nombre: "armarElModeloDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-115" },
  },
  // «Registrado por {persona} · {cuando}» (PR-CAJ-8b, DEC-CAJ-117; dueño, 07/12/2026): quién y cuándo de cada «Corrección posterior». Revertirlo es sacar esta clave y su uso en `modelo-del-cierre.ts`.
  "cierre.registrado_por": {
    porDefecto: "Registrado por {persona} · {cuando}",
    largoMaximo: 120,
    marcadores: ["persona", "cuando"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/modelo-del-cierre.ts",
        nombre: "armarElModeloDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-117" },
  },
  // «Registrar diferencia» de un día cerrado (DEC-CAJ-142; el dueño aprobó los tres textos el 23/12/2026). «Diferencia», «Medio», «Importe», «Motivo», «Caja» y «Cancelar» reusan claves aprobadas.
  "cierre.diferencia.registrar": {
    porDefecto: "Registrar diferencia",
    usos: [USO_DE_REGISTRAR_DIFERENCIA],
    fuente: { decision: "DEC-CAJ-142" },
  },
  "cierre.diferencia.sobrante": {
    porDefecto: "Sobrante",
    usos: [USO_DE_REGISTRAR_DIFERENCIA],
    fuente: { decision: "DEC-CAJ-142" },
  },
  "cierre.diferencia.faltante": {
    porDefecto: "Faltante",
    usos: [USO_DE_REGISTRAR_DIFERENCIA],
    fuente: { decision: "DEC-CAJ-142" },
  },
  "cierre.salidas.total": {
    porDefecto: "Total de salidas",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/modelo-del-cierre.ts",
        nombre: "armarElModeloDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-135" },
  },
  "cierre.diferencia_de_jornada.posterior": {
    porDefecto: "Corrección posterior",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/modelo-del-cierre.ts",
        nombre: "armarElModeloDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-115" },
  },
  "cierre.cancelar_cierre.pregunta": {
    porDefecto: "¿Cancelar el cierre? Se pierden las marcas de esta pantalla.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/ModalDeCancelarCierre.cliente.tsx",
        nombre: "ModalDeCancelarCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-140" },
  },
  "cierre.severidad.revisados": {
    porDefecto: "Revisados",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/GrupoDeControles.tsx",
        nombre: "GrupoDeControles",
      },
    ],
    fuente: { decision: "DEC-CAJ-141" },
  },
  "cierre.reconocer": { porDefecto: "Reconocer" },
  "cierre.reconocido_por": {
    porDefecto: "Reconocido por {persona} · {cuando}",
    largoMaximo: 120,
    marcadores: ["persona", "cuando"],
  },
  "cierre.cerrada_por": {
    porDefecto: "{persona} · {cuando}",
    largoMaximo: 120,
    marcadores: ["persona", "cuando"],
  },
  "cierre.conciliacion.registrado": { porDefecto: "Registrado" },
  "cierre.conciliacion.correcciones": { porDefecto: "Correcciones" },
  "cierre.conciliacion.declarado": { porDefecto: "Declarado" },
  "cierre.corregir_medio": { porDefecto: "Corregir medio" },
  "cierre.medio_correcto": { porDefecto: "Medio correcto" },
  "cierre.corregido_por": {
    porDefecto: "Corregido por {persona} · {cuando}",
    largoMaximo: 120,
    marcadores: ["persona", "cuando"],
  },
  "cierre.ticket_numero": { porDefecto: "Ticket {numero}", marcadores: ["numero"] },
  "cierre.diferencia_por_anulacion_de_la_mesa": {
    porDefecto: "Diferencia por anulación de la mesa {mesa}",
    marcadores: ["mesa"],
  },
  "cierre.error.accion_no_permitida": { porDefecto: "Esta acción no está permitida" },
  "cierre.error.en_cierre": {
    porDefecto: "El día está en cierre. Cancelá el cierre para seguir",
    largoMaximo: 120,
  },
  "cierre.error.cerrada": { porDefecto: "El día ya está cerrado" },
  "cierre.error.controles_cambiaron": {
    porDefecto: "Cambió algo mientras mirabas. Revisá y volvé a cerrar",
    largoMaximo: 120,
  },
  "cierre.error.falta_reconocer": {
    porDefecto: "Falta reconocer. Tocá «Reconocer» en cada punto y volvé a cerrar el día.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-cierre.ts",
        nombre: "traducirErrorDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-144" },
  },
  // El mismo texto que ya usa Fiscal para «cambió mientras lo mirabas».
  "cierre.error.datos_cambiaron": {
    porDefecto:
      "Los datos cambiaron mientras los mirabas. Actualizá la pantalla e intentá de nuevo.",
    largoMaximo: 160,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-cierre.ts",
        nombre: "traducirErrorDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-178" },
  },
  "cierre.error.cobro_sin_correccion": {
    porDefecto: "Este cobro se anuló o se devolvió: ya no se puede corregir su medio.",
    largoMaximo: 100,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-cierre.ts",
        nombre: "traducirErrorDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-185" },
  },
  "cierre.error.caja_en_cierre": {
    porDefecto: "La caja se está contando. Cancelá el cierre para corregir el medio.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-cierre.ts",
        nombre: "traducirErrorDelCierre",
      },
    ],
    fuente: { decision: "DEC-CAJ-178" },
  },
} as const;
