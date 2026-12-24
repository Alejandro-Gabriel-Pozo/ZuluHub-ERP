import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «SERVICIOS» (SAL-SRV, SRV-2; DDD:174: toda pantalla nueva nace con ficha). La lista de servicios de la sucursal con su detalle (tickets cobrados y total cobrado), y la franja
 * para abrir y cerrar el servicio, que también se ve en la venta rápida y en el salón. Diseño `SAL-SRV` §6. «Servicios», «Servicio», «Abrir servicio» y «Cerrar servicio» son palabras del dueño
 * (27/11/2026); el resto sale del diseño y sus textos están en DEC-VEN-010, PENDIENTE de OK. El acceso a la fila del menú es un SUPUESTO (DEC-VEN-009): `servicio.ver`, los tres roles.
 * Lo ya aprobado reusa su clave («Volver», «Total», estados del ticket, el genérico). La comprueba `test/web/ficha-de-servicios.test.ts`.
 */
const DEL_DUENO = {
  decidio:
    "el dueño, 27/11/2026 y 30/11/2026 (palabras «Servicios», «Servicio», «Abrir servicio» y «Cerrar servicio» y las respuestas del diseño SAL-SRV); el resto de los textos, PENDIENTE de OK (DEC-VEN-010)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (filas del 27/11 y 30/11) y plan-pantallas/servicio-del-salon (SAL-SRV §6)",
} as const;
const USO_DE_LA_FRANJA = "FranjaDelServicio.cliente.tsx";
const USO_DE_LA_LISTA = "ListaDeServicios.tsx";
const USO_DEL_DETALLE = "DetalleDelServicio.tsx";
const USO_DE_LOS_TEXTOS = "textos-del-servicio.ts";

export const FICHA_DE_SERVICIOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas/servicios/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas/servicios/[servicioId]/page.tsx",
    "apps/web/app/s/app/acciones-de-servicio.ts",
    "apps/web/pantallas/franja-del-servicio.tsx",
    "apps/web/servidor/servicios.ts",
    "apps/web/ui/plantillas/servicio/FranjaDelServicio.cliente.tsx",
    "apps/web/ui/plantillas/servicio/ListaDeServicios.tsx",
    "apps/web/ui/plantillas/servicio/DetalleDelServicio.tsx",
    "apps/web/ui/plantillas/servicio/modelo-del-servicio.ts",
    "apps/web/ui/plantillas/servicio/textos-del-servicio.ts",
  ],
  rutas: ["/ventas/servicios"],
  titulo: "ventas.servicio.titulo",
  acceso: "servicio.ver",
  botones: [
    {
      id: "abrir-servicio",
      texto: "ventas.servicio.abrir",
      hace: { envia: "servicio.abrir" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cerrar-servicio",
      texto: "ventas.servicio.cerrar",
      hace: { envia: "servicio.cerrar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "ventas.servicio.titulo": {
      usos: ["título de la pantalla", "fila del menú", USO_DE_LOS_TEXTOS],
      fuente: DEL_DUENO,
    },
    "ventas.servicio.rotulo": { usos: [USO_DE_LOS_TEXTOS], fuente: DEL_DUENO },
    "ventas.servicio.abrir": { usos: [USO_DE_LA_FRANJA, USO_DE_LOS_TEXTOS], fuente: DEL_DUENO },
    "ventas.servicio.cerrar": { usos: [USO_DE_LA_FRANJA, USO_DE_LOS_TEXTOS], fuente: DEL_DUENO },
    "ventas.servicio.abierto": { usos: [USO_DE_LA_FRANJA, USO_DE_LA_LISTA], fuente: DEL_DUENO },
    "ventas.servicio.cerrado": { usos: [USO_DE_LA_LISTA, USO_DEL_DETALLE], fuente: DEL_DUENO },
    "ventas.servicio.mesas_abiertas": { usos: [USO_DE_LA_FRANJA], fuente: DEL_DUENO },
    "ventas.servicio.mesas_abiertas_sin_lista": {
      usos: [USO_DE_LA_FRANJA],
      fuente: {
        decidio: "el dueño, 24/12/2026 (DEC-CAJ-148)",
        donde:
          "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-70; apps/web/ui/plantillas/servicio/FranjaDelServicio.cliente.tsx",
      },
    },
    "ventas.servicio.total_cobrado": { usos: [USO_DEL_DETALLE], fuente: DEL_DUENO },
    "ventas.servicio.abrio": { usos: [USO_DEL_DETALLE], fuente: DEL_DUENO },
    "ventas.servicio.cerro": { usos: [USO_DEL_DETALLE], fuente: DEL_DUENO },
    "ventas.servicio.vacio": { usos: [USO_DE_LA_LISTA], fuente: DEL_DUENO },
    "ventas.servicio.ver_mas": { usos: [USO_DE_LA_LISTA, USO_DEL_DETALLE], fuente: DEL_DUENO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
