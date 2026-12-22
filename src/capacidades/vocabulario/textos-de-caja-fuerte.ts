/** Los textos de la pantalla «Caja fuerte» (E1b; DEC-CAJ-132 y DEC-CAJ-133), en su archivo para que el de caja no pase de 400 líneas; el catálogo de caja los incluye en el mismo lugar. */
export const TEXTOS_DE_CAJA_FUERTE = {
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
  "caja.fuerte.contar": {
    porDefecto: "Contar la caja fuerte",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/TarjetaDeCajaFuerte.cliente.tsx",
        nombre: "TarjetaDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-133" },
  },
  "caja.fuerte.saldo_del_sistema": {
    porDefecto: "Saldo del sistema",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeConteo.cliente.tsx",
        nombre: "FormularioDeConteo",
      },
    ],
    fuente: { decision: "DEC-CAJ-133" },
  },
  "caja.fuerte.error.saldo_cambio": {
    porDefecto: "El saldo cambió mientras contabas. Volvé a contar.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-CAJ-133" },
  },
  "caja.fuerte.mov.guardado": {
    porDefecto: "Guardado desde la caja",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/HistorialDeCajaFuerte.cliente.tsx",
        nombre: "HistorialDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-133" },
  },
  "caja.fuerte.mov.sacado": {
    porDefecto: "Sacado hacia la caja",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/HistorialDeCajaFuerte.cliente.tsx",
        nombre: "HistorialDeCajaFuerte",
      },
    ],
    fuente: { decision: "DEC-CAJ-133" },
  },
} as const;
