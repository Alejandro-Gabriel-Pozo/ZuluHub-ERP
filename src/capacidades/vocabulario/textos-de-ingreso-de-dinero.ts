/** Los textos de «Ingreso de dinero» (DEC-CAJ-136), en su archivo para que el de caja no pase de 400 líneas; el resto de la pantalla reusa textos ya aprobados. */
export const TEXTOS_DE_INGRESO_DE_DINERO = {
  "caja.ingreso.titulo": {
    porDefecto: "Ingreso de dinero",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cierre/modelo-del-cierre.ts",
        nombre: "armarElModeloDelCierre",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/app/s/app/(operacion)/caja/ingreso-de-dinero/page.tsx",
        nombre: "PaginaDeIngresoDeDinero",
      },
    ],
    fuente: { decision: "DEC-CAJ-136" },
  },
  "caja.ingreso.concepto": {
    porDefecto: "Por qué se cobró",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeIngresoDeDinero.cliente.tsx",
        nombre: "FormularioDeIngresoDeDinero",
      },
    ],
    fuente: { decision: "DEC-CAJ-136" },
  },
  "caja.ingreso.quien": {
    porDefecto: "Quién pagó",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeIngresoDeDinero.cliente.tsx",
        nombre: "FormularioDeIngresoDeDinero",
      },
    ],
    fuente: { decision: "DEC-CAJ-136" },
  },
  "caja.ingreso.guardar": {
    porDefecto: "Registrar ingreso",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeIngresoDeDinero.cliente.tsx",
        nombre: "FormularioDeIngresoDeDinero",
      },
    ],
    fuente: { decision: "DEC-CAJ-136" },
  },
  "caja.ingreso.hecho": {
    porDefecto: "Ingreso registrado",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/BloqueDeIngresoDeDinero.cliente.tsx",
        nombre: "ResultadoDelIngreso",
      },
    ],
    fuente: { decision: "DEC-CAJ-136" },
  },
  /** FUENTE PENDIENTE (DEC-CAJ-145): falta la aprobación del dueño; el PR no se mergea antes. */
  "caja.ingreso.anular_o_devolver": {
    porDefecto:
      "Anular es solo si el dinero nunca entró o se registró mal. Si le devolvés plata al cliente, usá «Devolver».",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/HojaDeAnularElIngreso.cliente.tsx",
        nombre: "HojaDeAnularElIngreso",
      },
    ],
    fuente: { decision: "DEC-CAJ-145" },
  },
} as const;
