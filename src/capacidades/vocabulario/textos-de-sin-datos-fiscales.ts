/**
 * Lo cargado sin datos fiscales confirmados (prefijo `compras.sin_datos_fiscales.`). «Datos fiscales sin confirmar» y la lista de pendientes los decidió el dueño el 29/12/2026 (DEC-COM-272); el botón y la lista vacía
 * son textos nuevos de esa misma función y van a la hoja del dueño.
 */
const FUENTE = { decision: "DEC-COM-272" } as const;
const usos = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar.ts",
    nombre: "textosDeSinConfirmar",
  },
] as const;

export const TEXTOS_DE_SIN_DATOS_FISCALES = {
  "compras.sin_datos_fiscales.titulo": {
    porDefecto: "Datos fiscales sin confirmar",
    usos,
    fuente: FUENTE,
  },
  "compras.sin_datos_fiscales.boton": {
    porDefecto: "Confirmar datos fiscales",
    usos,
    fuente: FUENTE,
  },
  "compras.sin_datos_fiscales.vacio": {
    porDefecto: "No hay comprobantes pendientes.",
    usos,
    fuente: FUENTE,
  },
} as const;
