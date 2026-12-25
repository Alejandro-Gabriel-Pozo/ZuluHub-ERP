import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DEL REPORTE «CERRAR CUENTA SIN CONSUMO» (Salón): las cuentas cerradas sin consumo por jornada y persona, de la sucursal de trabajo, con un período (sin fechas, el mes en curso). Solo se mira. La pantalla se
 * lee y el menú se muestra con `salon.cerrar_sin_consumo` (DEC-SAL-021). El nombre de la persona es su email, como en «Usuarios», y solo se ve con `usuarios.ver`; sin él la fila dice «No disponible». Los mismos
 * rótulos que «Cortesías». Previene: un texto que nadie aprobó o un nombre que se muestre sin el permiso de Usuarios.
 */
const FUENTE = {
  decidio:
    "el dueño, 24/12/2026 (hoja 8, punto 6: un reporte por usuario y día, igual que las cortesías); textos que ya había aprobado",
  donde:
    "Pedernal-docs: respuesta del dueño del 24/12/2026 (hoja 8, punto 6) y arquitectura/decisiones/registro/DEC-SAL-021.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
const USO_DEL_MODELO = "modelo del reporte (modelo-de-cerradas-sin-consumo.ts)";

export const FICHA_DE_CERRADAS_SIN_CONSUMO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/salon/cerradas-sin-consumo/page.tsx",
    "apps/web/ui/plantillas/salon/PantallaDeCerradasSinConsumo.tsx",
    "apps/web/ui/plantillas/salon/FormularioDeFiltrosDeCerradas.cliente.tsx",
    "apps/web/ui/plantillas/salon/modelo-de-cerradas-sin-consumo.ts",
  ],
  rutas: ["/salon/cerradas-sin-consumo"],
  titulo: "salon.texto.mesa_cerrar_sin_consumo",
  acceso: "salon.cerrar_sin_consumo",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "salon.texto.mesa_cerrar_sin_consumo": de("título, fila del menú y pestaña"),
    "fiscal.pantalla.listado_rotulo_desde": de(USO_DEL_MODELO, "filtro"),
    "fiscal.pantalla.listado_rotulo_hasta": de(USO_DEL_MODELO, "filtro"),
    "fiscal.pantalla.listado_aplicar": de(USO_DEL_MODELO, "botón del filtro"),
    "fiscal.pantalla.listado_error_fechas_invertidas": de(USO_DEL_MODELO, "período al revés"),
    "fiscal.pantalla.rotulo_fecha": de(USO_DEL_MODELO, "columna"),
    "clientes.lista.persona": de(USO_DEL_MODELO, "columna"),
    "salon.texto.unir_cuentas": de(USO_DEL_MODELO, "columna"),
    "catalogo.lista.sin_resultados": de(USO_DEL_MODELO, "período sin cuentas"),
    "catalogo.carta.no_disponible": de(USO_DEL_MODELO, "persona sin nombre visible"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
