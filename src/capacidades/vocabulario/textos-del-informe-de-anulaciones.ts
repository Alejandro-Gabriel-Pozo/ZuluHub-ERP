/**
 * Los textos propios del informe de anulaciones (`ventas.anulaciones.*`), aprobados por el dueño el 25/12/2026 (DEC-IDE-015). Los demás textos de la pantalla (título, «Desde», «Persona», «Producto», «Importe»…) ya estaban aprobados y se
 * reutilizan con su clave: la lista completa está en la ficha (`src/capacidades/pantallas/ficha-de-anulaciones.ts`). El catálogo de ventas los incluye.
 */
const USOS = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/anulaciones/textos-de-anulaciones.ts",
    nombre: "textosDeAnulaciones",
  },
] as const;
const FUENTE = { decision: "DEC-IDE-015" } as const;
/** Avisos de error y de «sin sucursal»: los aprobó el dueño (25/12/2026). */
const DE_LOS_AVISOS = { decision: "DEC-PAN-146" } as const;

/** Las marcas para revisar: las aprobó el orquestador por delegación del dueño (29/12/2026; acta pendiente de Registro). */
const DE_LAS_MARCAS = { decision: "DEC-PAN-148" } as const;

export const TEXTOS_DEL_INFORME_DE_ANULACIONES = {
  "ventas.anulaciones.cuenta_mostrada": {
    porDefecto: "Con la cuenta ya mostrada",
    usos: USOS,
    fuente: DE_LAS_MARCAS,
  },
  "ventas.anulaciones.a_cuenta_corriente": {
    porDefecto: "A cuenta corriente",
    usos: USOS,
    fuente: DE_LAS_MARCAS,
  },
  "ventas.anulaciones.por_persona": { porDefecto: "Por persona", usos: USOS, fuente: FUENTE },
  "ventas.anulaciones.por_producto": { porDefecto: "Por producto", usos: USOS, fuente: FUENTE },
  "ventas.anulaciones.nota": {
    porDefecto: "Muestra quién registró la anulación. No indica por sí solo un error.",
    largoMaximo: 100,
    usos: USOS,
    fuente: FUENTE,
  },
  "ventas.anulaciones.periodo_largo": {
    porDefecto: "El período puede tener hasta 92 días.",
    largoMaximo: 120,
    usos: USOS,
    fuente: DE_LOS_AVISOS,
  },
  "ventas.anulaciones.demasiadas": {
    porDefecto: "Hay demasiadas anulaciones en este período. Elegí menos días.",
    largoMaximo: 120,
    usos: USOS,
    fuente: DE_LOS_AVISOS,
  },
  "ventas.anulaciones.sin_sucursal": {
    porDefecto:
      "No tenés ninguna sucursal asignada. Pedile a quien administra tu cuenta que te la asigne.",
    largoMaximo: 160,
    usos: USOS,
    fuente: DE_LOS_AVISOS,
  },
  "ventas.anulaciones.que_paso": {
    porDefecto: "Qué pasó con el producto",
    usos: USOS,
    fuente: FUENTE,
  },
  "ventas.anulaciones.fecha_y_hora": { porDefecto: "Fecha y hora", usos: USOS, fuente: FUENTE },
  "ventas.anulaciones.mesa_o_ticket": { porDefecto: "Mesa o ticket", usos: USOS, fuente: FUENTE },
  "ventas.anulaciones.cuenta": { porDefecto: "Cuenta", usos: USOS, fuente: FUENTE },
  "ventas.anulaciones.ticket": { porDefecto: "Ticket", usos: USOS, fuente: FUENTE },
  "ventas.anulaciones.vacio": {
    porDefecto: "No hay anulaciones en este período.",
    usos: USOS,
    fuente: FUENTE,
  },
} as const;
