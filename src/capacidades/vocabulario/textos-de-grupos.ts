import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Los textos de «Grupos de sucursales» y de su atajo en «Vincular sucursales» (DEC-CAT-100; textos SUPUESTO con el OK de Diseño 2, DEC-CAT-102). Quién los consume: `ficha-de-grupos-de-sucursales.ts`. */
const DE_GRUPOS: FuenteDeTexto = { decision: "DEC-CAT-102" };
const texto = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_GRUPOS }) as const;
const con = (porDefecto: string, ...marcadores: string[]) =>
  ({ ...texto(porDefecto), marcadores, largoMaximo: 120 }) as const;

export const TEXTOS_DE_GRUPOS = {
  "reservas.grupos.titulo": texto("Grupos de sucursales"),
  "reservas.grupos.nuevo": texto("Nuevo grupo"),
  "reservas.grupos.editar": texto("Editar grupo"),
  "reservas.grupos.dar_de_baja": texto("Dar de baja"),
  "reservas.grupos.nombre": texto("Nombre"),
  "reservas.grupos.vacio": texto("Todavía no hay grupos."),
  "reservas.grupos.no_cambian": texto("Las tarifas ya vinculadas no cambian."),
  "reservas.grupos.sin_acceso": con("Y {n} sucursales sin acceso.", "n"),
  "reservas.grupos.sin_acceso_una": texto("Y 1 sucursal sin acceso."),
  "reservas.grupos.ajenas": {
    ...texto(
      "Tiene sucursales sin tu acceso. Pedíselo a alguien con acceso a todas las sucursales.",
    ),
    largoMaximo: 120,
  },
  "reservas.grupos.marcar": texto("Marcar un grupo"),
  "reservas.grupos.marcadas": con("{grupo}: marcadas {n} de {total}.", "grupo", "n", "total"),
  "reservas.grupos.ya_vinculada": con("{sucursal}: ya vinculada.", "sucursal"),
  "reservas.grupos.cerrada": con("{sucursal}: cerrada.", "sucursal"),
  "reservas.grupos.nada_que_marcar": con("{grupo}: no quedan sucursales para marcar.", "grupo"),
  "reservas.grupos.desmarca": con("Se pueden vincular hasta 10 sucursales. Desmarcá {n}.", "n"),
  "reservas.error.grupo_ya_existe": texto("Ya hay un grupo con ese nombre."),
  "reservas.error.grupo_cambio": texto("Otra persona cambió este grupo. Volvé a abrirlo."),
  "reservas.error.grupo_falta_el_nombre": texto("Falta el nombre"),
  "reservas.error.grupo_nombre": texto("El nombre tiene caracteres que no se admiten."),
  "reservas.error.grupo_minimo": texto("Marcá al menos dos sucursales."),
  "reservas.error.grupo_sucursal_cerrada": {
    ...texto("Una sucursal que marcaste está cerrada. Volvé a abrir la ventana."),
    largoMaximo: 120,
  },
  "reservas.error.grupo_maximo": texto("Un grupo tiene hasta 100 sucursales."),
} as const;
