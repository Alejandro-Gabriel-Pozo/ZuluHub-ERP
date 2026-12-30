/** Los textos del servicio de la sucursal (`ventas.servicio.*`), en su archivo para que el de ventas no pase de 400 líneas; el catálogo de ventas los incluye en el mismo lugar. */
export const TEXTOS_DEL_SERVICIO = {
  // SERVICIO DE LA SUCURSAL (SAL-SRV; pedido del dueño 27/11/2026, respuestas 30/11/2026): textos PROPUESTOS por la sesión del salón, a aceptar por delegación (DEC-VEN-010). «Servicios»,
  // «Servicio», «Abrir servicio» y «Cerrar servicio» son palabras del dueño; los demás salen del diseño `SAL-SRV` §6. «Motivo», «Volver», «Total» y el genérico reusan las claves ya aprobadas.
  // Título de la pantalla y de la entrada del menú.
  "ventas.servicio.titulo": {
    porDefecto: "Servicios",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // «Servicio 2»: el rótulo de un servicio, con su número.
  "ventas.servicio.rotulo": {
    porDefecto: "Servicio",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "rotuloDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // El botón de la franja cuando no hay servicio abierto.
  "ventas.servicio.abrir": {
    porDefecto: "Abrir servicio",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // El botón de la franja cuando hay un servicio abierto.
  "ventas.servicio.cerrar": {
    porDefecto: "Cerrar servicio",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // Estado de un servicio.
  "ventas.servicio.abierto": {
    porDefecto: "Abierto",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // Estado de un servicio.
  "ventas.servicio.cerrado": {
    porDefecto: "Cerrado",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // Encabezado de la lista de mesas que impiden cerrar el servicio.
  "ventas.servicio.mesas_abiertas": {
    porDefecto: "Mesas con cuenta abierta",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeCierre.cliente.tsx",
        nombre: "FormularioDeCierre",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // En lugar del encabezado cuando no hay ninguna mesa para nombrar: quien cierra el servicio no ve el salón.
  "ventas.servicio.mesas_abiertas_sin_lista": {
    porDefecto:
      "Hay mesas abiertas. Avisale a quien atiende el salón para que las cobre o las libere.",
    largoMaximo: 100,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-CAJ-148" },
  },
  // El total cobrado de un servicio, en su detalle.
  "ventas.servicio.total_cobrado": {
    porDefecto: "Total cobrado",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // Quién y cuándo abrió el servicio, en la lista y el detalle.
  "ventas.servicio.abrio": {
    porDefecto: "Abrió",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // Quién y cuándo cerró el servicio, en la lista y el detalle.
  "ventas.servicio.cerro": {
    porDefecto: "Cerró",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // La lista de servicios sin ninguno.
  "ventas.servicio.vacio": {
    porDefecto: "Todavía no hay servicios",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
  // Enlace a la página que sigue de la lista de servicios y del detalle.
  "ventas.servicio.ver_mas": {
    porDefecto: "Ver más",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
        nombre: "textosDelServicio",
      },
    ],
    fuente: { decision: "DEC-VEN-010" },
  },
} as const;
