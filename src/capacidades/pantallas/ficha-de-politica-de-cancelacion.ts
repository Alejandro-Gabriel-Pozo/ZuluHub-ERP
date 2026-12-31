import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «POLÍTICA DE CANCELACIÓN» (Reservas, 0313): los tramos y el texto de la sucursal de trabajo. La pantalla se lee y el menú se muestra con `estadias.configurar_cancelacion` (de fábrica,
 * gerente y administrador). Previene: un texto que nadie aprobó (los que hablan de plata están pendientes del dueño: DEC-RES-161).
 */
const FUENTE = {
  decidio:
    "el dueño, 29/12/2026: la política por tramos de aviso (acta A-104 punto 2) y «Retener» y «Dejar a favor del cliente» (A-103 punto 7); el resto de los textos es SUPUESTO pendiente (DEC-RES-161)",
  donde:
    "Pedernal-docs no tiene texto aprobado: arquitectura/decisiones/registro/DEC-RES-161.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
const USO = "pantalla de la política (PantallaDeLaPolitica.cliente.tsx)";

export const FICHA_DE_POLITICA_DE_CANCELACION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/politica-de-cancelacion/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeLaPolitica.cliente.tsx",
  ],
  rutas: ["/reservas/politica-de-cancelacion"],
  titulo: "reservas.politica.titulo",
  acceso: "estadias.configurar_cancelacion",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.politica.titulo": de("título y fila del menú"),
    "reservas.politica.tramo": de(USO),
    "reservas.politica.dias": de(USO),
    "reservas.politica.porcentaje": de(USO),
    "reservas.politica.destino": de(USO),
    "reservas.politica.retener": de(USO),
    "reservas.politica.a_favor": de(USO),
    "reservas.politica.agregar": de(USO),
    "reservas.politica.quitar": de(USO),
    "reservas.politica.texto": de(USO),
    "reservas.politica.error.dias": de(USO),
    "reservas.politica.error.porcentaje": de(USO),
    "reservas.politica.error.destino": de(USO),
    "reservas.politica.error.repetidos": de(USO),
    "reservas.politica.error.caracter": de(USO),
    "reservas.politica.error.largo": de(USO),
    "reservas.error.politica_cambio": de("respuesta del servidor"),
    "reservas.error.politica_otra_sucursal": de("respuesta del servidor"),
    "catalogo.accion.guardar": de(USO, "botón"),
    "catalogo.ficha.guardada": de(USO, "aviso al guardar"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
