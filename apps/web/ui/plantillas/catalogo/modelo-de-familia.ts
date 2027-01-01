import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  rutaDeAgregarAFamilia,
  rutaDeLaFamilia,
  rutaDelNombreDeLaFamilia,
} from "./modelo-de-familias";

/**
 * El modelo de vista de la ficha de una familia de productos (maqueta aprobada `familias.html`, vista «Ficha»): de lo que entrega el servidor, lo que se ve (los dos interruptores, los productos con su
 * «Quitar» y «Agregar producto») y NADA más. Puro: sin React ni servidor. Los textos salen del catálogo (`textos-de-familias.ts` y los ya aprobados de Catálogo); no se arma ninguno nuevo. Lo que cambia
 * algo sale solo si la persona puede editar productos (la ayuda que apaga el botón; el guard decide): sin permiso «Guardar» y «Quitar» salen apagados y «Agregar producto» no se ofrece.
 */

/** Lo que entrega el servidor (`src/composicion/miembros-de-familia-web.ts`, que la interfaz no importa: las apps entran por `apps/web/servidor`). Misma forma, declarada acá por lo que la pantalla usa. */
export type FamiliaParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  version: number;
  agruparEnCarta: boolean;
  agruparEnPos: boolean;
  /** La forma que eligió la persona para la carta; `null` = la regla automática (ninguna opción marcada). */
  formaElegida: string | null;
  /** «Mayor precio primero»: sus productos salen de mayor a menor precio en la carta y el POS. */
  mayorPrecioPrimero: boolean;
  miembros: readonly Readonly<{
    productoId: string;
    nombre: string;
    /** Cómo se llama dentro de la familia (solo para mostrar en la carta y el POS), o `null`: se ve el nombre completo. */
    nombreEnLaFamilia: string | null;
    activo: boolean;
  }>[];
}>;

export type CandidatosDeFamiliaParaLaPantalla = Readonly<{
  familia: Readonly<{ id: string; nombre: string; version: number }>;
  candidatos: readonly Readonly<{ id: string; nombre: string; faltaCompletar: boolean }>[];
  siguiente: string | null;
}>;

export type FilaDeMiembroArmada = Readonly<{
  productoId: string;
  /** Lo que se ve de primero: el nombre dentro de la familia si lo tiene, y si no, el nombre completo. */
  nombre: string;
  /** «Nombre completo: …», solo si el producto tiene nombre dentro de la familia (si no, el nombre ya es el completo). */
  nombreCompleto: string | null;
  /** El campo «Nombre dentro de la familia» (con su ayuda y lo que tiene hoy) y su «Guardar». */
  nombreEnLaFamilia: Readonly<{
    etiqueta: string;
    ayuda: string;
    valorInicial: string;
    guardar: string;
  }>;
  /** La marca «Desactivado»; `null` si el producto está activo. */
  marca: string | null;
  quitar: string;
  confirmar: string;
  siQuitar: string;
  noQuitar: string;
  /** Si «Quitar» se puede tocar. */
  puede: boolean;
}>;

export type FichaDeFamiliaArmada = Readonly<{
  id: string;
  nombre: string;
  /** La marca «Desactivado»; `null` si la familia está activa. */
  marca: string | null;
  version: number;
  interruptores: Readonly<{
    /** `visible: false` sin la vidriera: no se dibuja, y lo guardado se manda igual al guardar. */
    carta: Readonly<{ etiqueta: string; marcada: boolean; visible: boolean }>;
    pos: Readonly<{ etiqueta: string; marcada: boolean }>;
    mayorPrecio: Readonly<{ etiqueta: string; marcada: boolean }>;
    /** «Cómo se muestra en la carta»: las tres formas y la elegida (`null` mientras nadie eligió: ninguna marcada). */
    forma: Readonly<{
      rotulo: string;
      opciones: readonly Readonly<{ id: string; etiqueta: string }>[];
      elegida: string | null;
      visible: boolean;
    }>;
    guardar: string;
    /** Si «Guardar» se puede tocar. */
    puede: boolean;
  }>;
  miembros: readonly FilaDeMiembroArmada[];
  /** «Nombre», que lleva a renombrar la familia: sin `href` (apagado) si quien mira no puede editar. */
  nombreDeLaFamilia: Readonly<{ texto: string; href: string | null }>;
  /** «Agregar producto»: `null` si quien mira no puede editar (no se ofrece). */
  agregar: Readonly<{ href: string; texto: string }> | null;
  /** El aviso que sale junto a «Agregar producto» mientras los interruptores tienen cambios sin guardar. */
  avisoSinGuardar: string;
}>;

/** La ficha de la familia: sus interruptores, sus productos en el orden de la familia y el enlace a «Agregar producto». */
export function armarLaFichaDeFamilia(
  familia: FamiliaParaLaPantalla,
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
  conCarta = true,
): FichaDeFamiliaArmada {
  return {
    id: familia.id,
    nombre: familia.nombre,
    marca: familia.activa ? null : texto(d, "catalogo.estado.desactivado"),
    version: familia.version,
    avisoSinGuardar: texto(d, "salon.texto.plano_editor_aviso_sin_guardar"),
    interruptores: {
      carta: {
        etiqueta: texto(d, "catalogo.familia.agrupar_en_carta"),
        marcada: familia.agruparEnCarta,
        visible: conCarta,
      },
      pos: {
        etiqueta: texto(d, "catalogo.familia.agrupar_en_pos"),
        marcada: familia.agruparEnPos,
      },
      mayorPrecio: {
        etiqueta: texto(d, "catalogo.familia.mayor_precio_primero"),
        marcada: familia.mayorPrecioPrimero,
      },
      forma: {
        rotulo: texto(d, "catalogo.familia.forma_en_la_carta"),
        opciones: [
          { id: "DESCRIPCION", etiqueta: texto(d, "catalogo.familia.forma_descripcion") },
          { id: "TABLA", etiqueta: texto(d, "catalogo.familia.forma_tabla") },
          { id: "EN_FILA", etiqueta: texto(d, "catalogo.familia.forma_en_fila") },
        ],
        elegida: familia.formaElegida,
        visible: conCarta,
      },
      guardar: texto(d, "caja.accion.guardar"),
      puede: puedeEditar,
    },
    miembros: familia.miembros.map((m) => ({
      productoId: m.productoId,
      nombre: m.nombreEnLaFamilia ?? m.nombre,
      nombreCompleto:
        m.nombreEnLaFamilia === null
          ? null
          : texto(d, "catalogo.familia.nombre_completo", { nombre: m.nombre }),
      nombreEnLaFamilia: {
        etiqueta: texto(d, "catalogo.familia.nombre_en_la_familia"),
        ayuda: texto(d, "catalogo.familia.ayuda_nombre_en_la_familia"),
        valorInicial: m.nombreEnLaFamilia ?? "",
        guardar: texto(d, "caja.accion.guardar"),
      },
      marca: m.activo ? null : texto(d, "catalogo.estado.desactivado"),
      quitar: texto(d, "catalogo.accion.quitar"),
      confirmar: texto(d, "catalogo.familia.pregunta_quitar"),
      siQuitar: texto(d, "catalogo.familia.si_quitar"),
      noQuitar: texto(d, "catalogo.familia.no_quitar"),
      puede: puedeEditar,
    })),
    nombreDeLaFamilia: {
      texto: texto(d, "catalogo.dato.nombre"),
      href: puedeEditar ? rutaDelNombreDeLaFamilia(familia.id) : null,
    },
    agregar: puedeEditar
      ? {
          href: rutaDeAgregarAFamilia(familia.id),
          texto: texto(d, "catalogo.seccion.agregar_producto"),
        }
      : null,
  };
}

type FilaDeCandidatoDeFamilia = Readonly<{
  id: string;
  nombre: string;
  /** «Falta completar» si no se puede elegir; vacío si se puede. */
  donde: string;
  apagada: boolean;
}>;

export type CandidatosDeFamiliaArmados = Readonly<{
  familia: Readonly<{ id: string; nombre: string }>;
  /** La versión de la familia que se vio: la página la liga a la acción de agregar. */
  version: number;
  buscador: Readonly<{ accion: string; etiqueta: string; boton: string; valorInicial: string }>;
  filas: readonly FilaDeCandidatoDeFamilia[];
  cancelar: Readonly<{ href: string; texto: string }>;
  siguiente: Readonly<{ href: string; texto: string }> | null;
}>;

/** La dirección de la página siguiente de «Agregar producto»: el texto buscado (si hay) y la clave de la página. */
function direccionDeLaPaginaSiguiente(familiaId: string, buscado: string, despues: string): string {
  const pares: [string, string][] = buscado === "" ? [] : [["texto", buscado]];
  pares.push(["despues", despues]);
  return `${rutaDeAgregarAFamilia(familiaId)}?${new URLSearchParams(pares).toString()}`;
}

/** Los candidatos de «Agregar producto» a una familia: el buscador, cada producto que se puede elegir (el que falta completar sale apagado) y «Cancelar», que vuelve a la ficha. */
export function armarLosCandidatosDeFamilia(
  dato: CandidatosDeFamiliaParaLaPantalla,
  buscado: string,
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
): CandidatosDeFamiliaArmados {
  const { familia } = dato;
  return {
    familia: { id: familia.id, nombre: familia.nombre },
    version: familia.version,
    buscador: {
      accion: rutaDeAgregarAFamilia(familia.id),
      etiqueta: texto(d, "catalogo.lista.buscar"),
      boton: texto(d, "catalogo.lista.buscar"),
      valorInicial: buscado,
    },
    filas: dato.candidatos.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      donde: c.faltaCompletar ? texto(d, "catalogo.estado.falta_completar") : "",
      apagada: !puedeEditar || c.faltaCompletar,
    })),
    cancelar: { href: rutaDeLaFamilia(familia.id), texto: texto(d, "catalogo.accion.cancelar") },
    siguiente:
      dato.siguiente === null
        ? null
        : {
            href: direccionDeLaPaginaSiguiente(familia.id, buscado, dato.siguiente),
            texto: texto(d, "fiscal.pantalla.listado_pagina_siguiente"),
          },
  };
}
