import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Tarifas» (prefijo `reservas.tarifas.` y sus errores). Los aprobó el dueño con la maqueta completa (DEC-RES-077). Quién los consume lo declara la ficha
 * (`ficha-de-tarifas.ts`).
 */
const DE_TARIFAS: FuenteDeTexto = { decision: "DEC-RES-077" };
const texto = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_TARIFAS }) as const;

export const TEXTOS_DE_TARIFAS = {
  "reservas.tarifas.titulo": texto("Tarifas"),
  "reservas.tarifas.agregar": texto("Agregar tarifa"),
  "reservas.tarifas.editar": texto("Editar tarifa"),
  "reservas.tarifas.vacio": texto("Todavía no hay tarifas."),
  "reservas.tarifas.redondeo": texto("Redondeo"),
  "reservas.tarifas.redondeo_de": { ...texto("Redondeo {paso}"), marcadores: ["paso"] },
  "reservas.tarifas.pausar": texto("Pausar"),
  "reservas.tarifas.pausada": texto("Pausada"),
  "reservas.tarifas.concepto_base": texto("Concepto base"),
  "reservas.tarifas.se_cobra": texto("Se cobra"),
  "reservas.tarifas.cobro.por_armado": texto("Por armado"),
  "reservas.tarifas.cobro.por_adultos": texto("Por cantidad de adultos"),
  "reservas.tarifas.cobro.por_persona": texto("Por persona adulta"),
  "reservas.tarifas.conceptos": texto("Conceptos"),
  "reservas.tarifas.agregar_concepto": texto("Agregar concepto"),
  "reservas.tarifas.concepto": texto("Concepto"),
  "reservas.tarifas.rol": texto("Rol"),
  "reservas.tarifas.rol.base": texto("Base"),
  "reservas.tarifas.rol.adicional": texto("Adicional"),
  "reservas.tarifas.incluido": texto("Incluido"),
  "reservas.tarifas.cobro.por_menor": texto("Por menor"),
  "reservas.tarifas.quitar_concepto": texto("Se quitan sus precios y reglas."),
  "reservas.error.concepto_ya_esta": texto("Ese concepto ya está en la tarifa."),
  "reservas.error.concepto_base": texto("La tarifa tiene que tener un concepto base."),
  "reservas.tarifas.temporadas": texto("Temporadas"),
  "reservas.tarifas.agregar_temporada": texto("Agregar temporada"),
  "reservas.tarifas.desde": texto("Desde"),
  "reservas.tarifas.hasta": texto("Hasta"),
  "reservas.tarifas.ultima_noche": {
    ...texto("Última noche: {fecha}"),
    marcadores: ["fecha"],
  },
  "reservas.tarifas.sin_temporadas": texto("Todavía no hay temporadas."),
  "reservas.tarifas.precios": texto("Precios"),
  "reservas.tarifas.sin_precio": texto("Sin precio"),
  "reservas.tarifas.sin_cargo": texto("Sin cargo"),
  "reservas.tarifas.faltan_precios": { ...texto("Faltan precios: {tipos}"), marcadores: ["tipos"] },
  "reservas.tarifas.feriados": texto("Feriados"),
  "reservas.tarifas.agregar_feriado": texto("Agregar feriado"),
  "reservas.tarifas.fecha": texto("Fecha"),
  "reservas.tarifas.sin_feriados": texto("Todavía no hay feriados."),
  "reservas.error.feriado_ya_existe": texto("Ya hay un feriado en esa fecha."),
  "reservas.error.temporada_superpuesta": texto("Las fechas se cruzan con otra temporada."),
  "reservas.error.tarifa_ya_existe": texto("Ya hay una tarifa con ese nombre."),
  "reservas.error.tarifa_cambio": texto("Otra persona cambió esta tarifa. Volvé a abrirla."),
} as const;
