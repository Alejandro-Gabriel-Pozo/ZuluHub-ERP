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
  // Sucursales vinculadas (maqueta «Tarifas», DEC-RES-077).
  "reservas.tarifas.sucursales_vinculadas": texto("Sucursales vinculadas"),
  "reservas.tarifas.vincular_sucursales": texto("Vincular sucursales"),
  "reservas.tarifas.vincular": texto("Vincular"),
  "reservas.tarifas.desvincular": texto("Desvincular"),
  "reservas.tarifas.queda_como_esta": texto("Queda como está y se edita por separado."),
  "reservas.tarifas.compartida": texto("Compartida"),
  "reservas.tarifas.se_aplica": { ...texto("Se aplica a {n} sucursales."), marcadores: ["n"] },
  "reservas.tarifas.faltan_precios_de": {
    ...texto("Faltan precios: {sucursal}: {tipos}"),
    marcadores: ["sucursal", "tipos"],
  },
  "reservas.tarifas.asigna_tipo": {
    ...texto("Asigná un tipo de la empresa a: {tipos}."),
    marcadores: ["tipos"],
  },
  "reservas.tarifas.ya_tiene": {
    ...texto("{sucursal} ya tiene una tarifa con ese nombre."),
    marcadores: ["sucursal"],
  },
  "reservas.error.demasiadas_sucursales": texto("Se pueden vincular hasta 10 sucursales."),
  // Dice la salida: vincular de a una sucursal no tiene tope (DEC-RES-092).
  "reservas.error.demasiados_precios": {
    ...texto(
      "Son demasiados precios para guardar de una vez. Cargalos en partes: vinculá de a una sucursal.",
    ),
    largoMaximo: 120,
    fuente: { decision: "DEC-RES-092" },
  },
  // Solo cuando otro guardado tiene la tarifa tomada y se agotó la espera (DEC-RES-098).
  "reservas.error.tarifa_en_guardado": {
    ...texto(
      "Otra persona está guardando cambios en esta tarifa. Esperá unos minutos y reintentá: no se pierde nada.",
    ),
    largoMaximo: 120,
    fuente: { decision: "DEC-RES-098" },
  },
  "reservas.tarifas.feriados": texto("Feriados"),
  "reservas.tarifas.agregar_feriado": texto("Agregar feriado"),
  "reservas.tarifas.fecha": texto("Fecha"),
  "reservas.tarifas.sin_feriados": texto("Todavía no hay feriados."),
  "reservas.error.feriado_ya_existe": texto("Ya hay un feriado en esa fecha."),
  "reservas.tarifas.reglas": texto("Reglas"),
  "reservas.tarifas.agregar_regla": texto("Agregar regla"),
  "reservas.tarifas.regla.cuando": texto("Cuándo"),
  "reservas.tarifas.regla.dia_de_semana": texto("Día de la semana"),
  "reservas.tarifas.regla.feriado": texto("Feriado"),
  "reservas.tarifas.regla.dia": texto("Día"),
  "reservas.tarifas.regla.habitacion": texto("Habitación"),
  "reservas.tarifas.regla.todos_los_tipos": texto("Todos los tipos"),
  "reservas.tarifas.regla.armado": texto("Armado"),
  "reservas.tarifas.regla.todos_los_armados": texto("Todos los armados"),
  "reservas.tarifas.regla.adultos": texto("Adultos"),
  "reservas.tarifas.regla.todas_las_ocupaciones": texto("Todas las ocupaciones"),
  "reservas.tarifas.regla.tipo": texto("Tipo"),
  "reservas.tarifas.regla.porcentaje": texto("Porcentaje"),
  "reservas.tarifas.regla.monto_fijo": texto("Monto fijo"),
  "reservas.tarifas.regla.reemplazo": texto("Precio de reemplazo"),
  "reservas.tarifas.regla.valor": texto("Valor"),
  "reservas.tarifas.dia.1": texto("Lunes"),
  "reservas.tarifas.dia.2": texto("Martes"),
  "reservas.tarifas.dia.3": texto("Miércoles"),
  "reservas.tarifas.dia.4": texto("Jueves"),
  "reservas.tarifas.dia.5": texto("Viernes"),
  "reservas.tarifas.dia.6": texto("Sábado"),
  "reservas.tarifas.dia.7": texto("Domingo"),
  "reservas.error.temporada_superpuesta": texto("Las fechas se cruzan con otra temporada."),
  "reservas.error.tarifa_ya_existe": texto("Ya hay una tarifa con ese nombre."),
  "reservas.error.tarifa_cambio": texto("Otra persona cambió esta tarifa. Volvé a abrirla."),
} as const;
