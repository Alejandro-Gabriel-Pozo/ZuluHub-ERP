import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «CORTESÍAS» (Reservas): las noches sin cargo por jornada y persona, de la sucursal de trabajo, con un período (sin fechas, el mes en curso). Solo se mira. La pantalla se lee y el menú se
 * muestra con `estadias.dar_cortesia` (DEC-RES-065). El nombre de la persona es su email, como en «Usuarios», y solo se ve con `usuarios.ver`; sin él la fila dice «No disponible» (DEC-RES-085).
 * Previene: un texto que nadie aprobó o un nombre que se muestre sin el permiso de Usuarios.
 */
const FUENTE = {
  decidio:
    "el dueño, 22/12/2026: las cortesías llevan permiso propio, motivo y reporte, y gerente y administrador lo ven (DEC-RES-058 y 065); textos que ya había aprobado en otras pantallas",
  donde:
    "Pedernal-docs: textos ya aprobados de Caja, Emisión, Clientes, Productos y Reservas; arquitectura/decisiones/registro/DEC-RES-065.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
const USO_DEL_MODELO = "modelo de cortesías (modelo-de-cortesias.ts)";

export const FICHA_DE_CORTESIAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/cortesias/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeCortesias.tsx",
    "apps/web/ui/plantillas/reservas/FormularioDeFiltrosDeCortesias.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-cortesias.ts",
  ],
  rutas: ["/reservas/cortesias"],
  titulo: "cierre.control.cortesias",
  acceso: "estadias.dar_cortesia",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "cierre.control.cortesias": de("título, fila del menú, pestaña y columna"),
    "fiscal.pantalla.listado_rotulo_desde": de(USO_DEL_MODELO, "filtro"),
    "fiscal.pantalla.listado_rotulo_hasta": de(USO_DEL_MODELO, "filtro"),
    "fiscal.pantalla.listado_aplicar": de(USO_DEL_MODELO, "botón del filtro"),
    "fiscal.pantalla.listado_error_fechas_invertidas": de(USO_DEL_MODELO, "período al revés"),
    "fiscal.pantalla.rotulo_fecha": de(USO_DEL_MODELO, "columna"),
    "clientes.lista.persona": de(USO_DEL_MODELO, "columna"),
    "catalogo.lista.sin_resultados": de(USO_DEL_MODELO, "período sin cortesías"),
    "catalogo.carta.no_disponible": de(USO_DEL_MODELO, "persona sin nombre visible"),
    "reservas.calendario.noche": de(USO_DEL_MODELO, "cantidad de la fila"),
    "reservas.calendario.noches": de(USO_DEL_MODELO, "cantidad de la fila"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
