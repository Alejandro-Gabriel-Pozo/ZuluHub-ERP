import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «SALIDA DE DINERO» DE LA CAJA (B1; DDD:174: toda pantalla nueva nace con ficha). Sacar efectivo de la caja sin compra, con categoría, motivo, quién recibió y referencia;
 * anular la salida el mismo día. Maqueta M2 `salida-de-dinero.html`. Declara lo que se ve y se hace: botones con la acción de permiso que envían, estados y cada texto con SU uso y SU fuente.
 * Lo ya aprobado reusa su clave («Motivo», «Anular», «Importe», «Cancelar», «Anulado», «Abrí la caja para cobrar», «Abrir caja», «Elegí una opción»); los doce textos nuevos están en DEC-VEN-007, PENDIENTE
 * de OK del dueño.
 *
 * DIFERENCIAS CON LA MAQUETA (cada una con su costo de revertir; todas SUPUESTOS (DEC-VEN-008) hasta el OK):
 *  1. Quién la ve: la maqueta dice «solo gerente y administrador; el operador no ve la entrada». Hoy el servidor ya lo permite así: el efectivo sale por la acción de piso
 *     `movimientos_caja.registrar_manual` (gerente, administrador y operador); solo los otros medios piden `salidas_de_dinero.registrar`. Revertir: cambiar la acción de la fila del menú y el piso del caso
 *     de uso (una línea cada uno).
 *  2. Solo efectivo: la maqueta no trae otro medio (el caso de uso admite cualquiera desde el 19/11). Revertir: sumar un selector de medio (texto «Medio de pago» ya existe).
 *  3. «Quién recibió» es un nombre escrito; el empleado «con usuario» de la maqueta (estado «Con empleado») no está: falta la lista de personas de la empresa. Va a preguntas pendientes.
 *  4. Sin caja abierta: el aviso «Abrí la caja para cobrar» con «Abrir caja» (que lleva a la pantalla «Caja»), como la venta rápida.
 *  5. La lista de salidas del día es la maqueta M3 (`movimientos-de-dinero-de-la-jornada.html`): no está en este tramo.
 *  6. GS-CAJA (DEC-COM-053): con Gasto menor u Otro aparecen «Rubro» (obligatorio, solo con `rubros_de_gasto.ver`) y «Sucursal» (precargada con la de la caja, solo las de su alcance); sin rubros el selector
 *     queda vacío y «Registrar salida» apagado, con el aviso «Todavía no hay rubros de gasto.» (solo con permiso para verlos) y, solo con `rubros_de_gasto.administrar`, el enlace «Agregar rubro» a Compras
 *     (DEC-CAJ-119); no se crean rubros desde acá. Revertir: quitar los dos selectores y las props que los alimentan.
 * La comprueba `test/web/ficha-de-salida-de-dinero.test.ts`.
 */
const MAQUETA_M2 = {
  decidio:
    "el dueño, 18/11/2026 (maqueta M2 «Salida de dinero» y las palabras «Salida de dinero» y las cinco categorías; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, filas del 18/11) y sus textos «A CONFIRMAR», pendientes de OK (DEC-VEN-007)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta salida-de-dinero.html (tabla de textos) y 11-especificaciones/briefs/ventas/DISENO-ingreso-y-salida-de-dinero-y-cobro-en-partes.md",
} as const;
const REUTILIZADO = {
  decidio:
    "el dueño, ya aprobado en otras pantallas (la maqueta M2 los lista como «ya aprobados»: Motivo, Escribí el motivo, Cancelar, Anular, Efectivo, el genérico)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta salida-de-dinero.html, tabla de textos, primera fila («Ya aprobados»)",
} as const;
/** GS-CAJA: los campos «Rubro» y «Sucursal» (solo con las categorías de gasto) los aprobó el dueño el 04/12/2026 con textos ya existentes (DEC-COM-053). */
const IMPUTACION_DEL_GASTO = {
  decidio:
    "el dueño, 04/12/2026 (imputación de la salida de dinero por rubro y sucursal; los campos «Rubro» y «Sucursal» solo con Gasto menor u Otro, con textos ya aprobados) y sus permisos (DEC-COM-052)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-053.json y DEC-COM-052.json; Pedernal-docs 11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md",
} as const;
/** Sin rubros cargados (DEC-CAJ-119): el texto «Todavía no hay rubros de gasto.» y el enlace «Agregar rubro» (texto ya aprobado de Gastos) los aceptó el dueño por delegación de textos (fila 173) el 10/12/2026. */
const SIN_RUBROS = {
  decidio:
    "el dueño, por la delegación de textos de la fila 173 (10/12/2026, hallazgo H2 del informe de Usuario 0): el aviso «Todavía no hay rubros de gasto.» y el enlace «Agregar rubro» hacia Compras, con textos ya aprobados de Gastos",
  donde:
    "arquitectura/decisiones/registro/DEC-CAJ-119.json; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173",
} as const;
const USO_DEL_FORMULARIO = "FormularioDeSalidaDeDinero.cliente.tsx";
const USO_DEL_MODELO = "modelo-de-salida-de-dinero.ts (categorías)";
const USO_DEL_BLOQUE = "BloqueDeSalidaDeDinero.cliente.tsx";
const USO_DE_LA_HOJA = "HojaDeAnularLaSalida.cliente.tsx";

export const FICHA_DE_SALIDA_DE_DINERO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/salida-de-dinero/page.tsx",
    "apps/web/app/s/app/acciones-de-sesion-de-caja.ts",
    "apps/web/servidor/sesion-de-caja.ts",
    "apps/web/ui/plantillas/caja/PantallaDeSalidaDeDinero.tsx",
    "apps/web/ui/plantillas/caja/BloqueDeSalidaDeDinero.cliente.tsx",
    "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
    "apps/web/ui/plantillas/caja/HojaDeAnularLaSalida.cliente.tsx",
    "apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero.ts",
  ],
  rutas: ["/caja/salida-de-dinero"],
  titulo: "caja.salida.titulo",
  acceso: "movimientos_caja.registrar_manual",
  botones: [
    {
      id: "registrar-salida",
      texto: "caja.salida.registrar",
      hace: { envia: "movimientos_caja.registrar_manual" },
      sinPermiso: "APAGADO",
    },
    {
      id: "anular-salida",
      texto: "ventas.ticket.anular",
      hace: { envia: "movimientos_caja.anular" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cancelar",
      texto: "caja.accion.cancelar",
      hace: { navega: "/caja/salida-de-dinero" },
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-rubro",
      texto: "compras.gasto.agregar_rubro",
      hace: { navega: "/compras/rubros-de-gasto" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "abrir-caja",
      texto: "caja.sesion.abrir",
      hace: { navega: "/caja" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "caja.salida.titulo": {
      usos: ["título de la pantalla", "fila del menú"],
      fuente: MAQUETA_M2,
    },
    "caja.salida.categoria.retiro_del_dueno": { usos: [USO_DEL_MODELO], fuente: MAQUETA_M2 },
    "caja.salida.categoria.gasto_menor": { usos: [USO_DEL_MODELO], fuente: MAQUETA_M2 },
    "caja.salida.categoria.adelanto_de_sueldo": { usos: [USO_DEL_MODELO], fuente: MAQUETA_M2 },
    "caja.salida.categoria.propina_entregada": { usos: [USO_DEL_MODELO], fuente: MAQUETA_M2 },
    "caja.salida.categoria.otro": { usos: [USO_DEL_MODELO], fuente: MAQUETA_M2 },
    "caja.salida.campo.categoria": { usos: [USO_DEL_FORMULARIO], fuente: MAQUETA_M2 },
    "caja.salida.campo.quien_recibio": { usos: [USO_DEL_FORMULARIO], fuente: MAQUETA_M2 },
    "caja.salida.campo.referencia": { usos: [USO_DEL_FORMULARIO], fuente: MAQUETA_M2 },
    "caja.salida.sin_identificar": { usos: [USO_DEL_BLOQUE], fuente: MAQUETA_M2 },
    "caja.salida.registrar": {
      usos: [USO_DEL_FORMULARIO, USO_DEL_BLOQUE],
      fuente: MAQUETA_M2,
    },
    "caja.salida.registrada": { usos: [USO_DEL_BLOQUE], fuente: MAQUETA_M2 },
    "ventas.cobro.importe": { usos: [USO_DEL_FORMULARIO], fuente: REUTILIZADO },
    "ventas.ticket.motivo": { usos: [USO_DEL_FORMULARIO, USO_DE_LA_HOJA], fuente: REUTILIZADO },
    "ventas.ticket.anular": { usos: [USO_DEL_BLOQUE, USO_DE_LA_HOJA], fuente: REUTILIZADO },
    "caja.accion.cancelar": { usos: ["CuerpoDeFormularioDeCaja.tsx"], fuente: REUTILIZADO },
    "caja.estado.anulado": { usos: [USO_DEL_BLOQUE], fuente: REUTILIZADO },
    "ventas.cobro.abri_la_caja": { usos: ["PantallaDeSalidaDeDinero.tsx"], fuente: REUTILIZADO },
    "caja.sesion.abrir": { usos: ["PantallaDeSalidaDeDinero.tsx"], fuente: REUTILIZADO },
    "selector.elegir_una_opcion": { usos: [USO_DEL_FORMULARIO], fuente: REUTILIZADO },
    "caja.error.accion_no_permitida": { usos: [USO_DEL_FORMULARIO], fuente: REUTILIZADO },
    "caja.salida.sin_rubros": { usos: [USO_DEL_FORMULARIO], fuente: SIN_RUBROS },
    "compras.gasto.agregar_rubro": { usos: [USO_DEL_FORMULARIO], fuente: SIN_RUBROS },
    "compras.gasto.rubro": { usos: [USO_DEL_FORMULARIO], fuente: IMPUTACION_DEL_GASTO },
    "sucursal.etiqueta": { usos: [USO_DEL_FORMULARIO], fuente: IMPUTACION_DEL_GASTO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
