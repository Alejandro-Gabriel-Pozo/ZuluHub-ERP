import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { PestanaDeSeccion } from "../../patrones/PestanasDeSeccion";
import {
  CAMPO_DE_BAJAR,
  CAMPO_DE_SUBIR,
  RUTA_DE_LA_SECCION_NUEVA,
  rutaDeAgregarProducto,
} from "../catalogo/modelo-de-secciones";
import { RUTA_DE_LA_CARTA_EN_LINEA } from "./modelo-de-carta-en-linea";

/**
 * El modelo de vista de los chips y de la lista de platos de «Carta en línea» (DEC-CAT-048; maqueta «Carta en línea con secciones» v2, aprobada el 13/12/2026): de lo que entrega la composición, lo que
 * se ve y NADA más. Puro: sin React ni servidor. Todos los textos ya estaban aprobados salvo «Portada» (lo arma `armarLaCartaEnLinea`).
 *
 * Reglas (cada una con su prueba en `test/web/platos-de-la-carta-modelo.test.ts`):
 *  - **Los chips son pestañas**: «Portada», una por sección activa con su cantidad de renglones, «Sin sección» solo si hay alguno, y «Nueva sección» (la pantalla que ya existe; supuesto de Padre,
 *    14/12/2026, en vez del alta en línea de la maqueta). Solo el elegido lleva `aria-current`.
 *  - **Las flechas no replican permisos** (regla «Interfaz sobria»): salen siempre en una sección; solo se apagan donde no hay adónde ir (↑ del primero, ↓ del último). Los sin sección no se ordenan:
 *    no llevan flechas ni «Agregar producto».
 *  - **Una familia es un renglón que se ordena pero no abre la hoja** (su foto es la de cada presentación, que se edita en su ficha).
 *  - **Sin precio para la carta de esta sucursal dice «Sin precio»**; uno oculto lleva «Oculto».
 */

/** El valor de `?seccion=` que elige los sin sección (cualquier otro es el id de una sección). */
export const PARTE_SIN_SECCION = "sin";

/** La dirección de cada chip: la Portada es la pantalla sin `seccion`. */
export const rutaDeLaParte = (seccion: string | null): string =>
  `${RUTA_DE_LA_CARTA_EN_LINEA}?seccion=${seccion === null ? PARTE_SIN_SECCION : encodeURIComponent(seccion)}`;

/** Lo que entrega la composición (`PlatosParaLaPantalla`; la UI no importa la composición). */
export type PlatosDeLaPantalla = Readonly<{
  secciones: readonly Readonly<{ id: string; nombre: string; cantidad: number }>[];
  sinSeccion: number;
  elegida: Readonly<{
    seccionId: string | null;
    versionDelOrden: number | null;
    renglones: readonly (
      | Readonly<{ tipo: "FAMILIA"; id: string; nombre: string }>
      | Readonly<{
          tipo: "PRODUCTO";
          id: string;
          nombre: string;
          version: number;
          precio: string | null;
          oculto: boolean;
          foto: Readonly<{ direccion: string; miniatura: string | null }> | null;
          fotoVisible: boolean;
        }>
    )[];
  }> | null;
}>;

/** La parte que se está viendo: la Portada, una sección o los sin sección. */
export type ParteElegida =
  Readonly<{ tipo: "PORTADA" }> | Readonly<{ tipo: "SECCION"; seccionId: string | null }>;

export type Flecha = Readonly<{ etiqueta: string; campo: string; valor: string; apagada: boolean }>;

/** Lo que la hoja de un plato necesita de él. */
export type PlatoDeLaHoja = Readonly<{
  productoId: string;
  version: number;
  nombre: string;
  oculto: boolean;
  foto: string;
  miniatura: string | null;
  fotoVisible: boolean;
}>;

type FilaDePlato = Readonly<{
  clave: string;
  nombre: string;
  /** «$ 3.300», «desde $ 3.300» o «Sin precio»; `null` en una familia (no tiene precio propio). */
  precio: string | null;
  /** «Oculto» o `null`. */
  oculto: string | null;
  miniatura: string | null;
  /** Las dos flechas; `null` en los sin sección. */
  flechas: Readonly<{ subir: Flecha; bajar: Flecha }> | null;
  /** La hoja que abre al tocarla; `null` en una familia. */
  hoja: PlatoDeLaHoja | null;
}>;

export type TextosDeLaHoja = Readonly<{
  direccion: string;
  direccionNoSirve: string;
  quitar: string;
  mostrarEnLaCarta: string;
  ocultar: string;
  volverAMostrar: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
}>;

export type PlatosArmados = Readonly<{
  partes: readonly PestanaDeSeccion[];
  /** La lista de la parte elegida; `null` en la Portada o si la sección elegida no existe. */
  lista: Readonly<{
    filas: readonly FilaDePlato[];
    /** Lo que la página liga a ↑/↓ (la sección, la versión de su orden y la lista como se ve); `null` en los sin sección. */
    movimiento: Readonly<{
      seccionId: string;
      versionDelOrden: number;
      renglones: readonly Readonly<{ tipo: "PRODUCTO" | "FAMILIA"; id: string }>[];
    }> | null;
    agregar: Readonly<{ href: string; texto: string }> | null;
  }> | null;
  hoja: TextosDeLaHoja;
}>;

export function armarLosPlatos(
  platos: PlatosDeLaPantalla,
  parte: ParteElegida,
  portada: string,
  d: DiccionarioResuelto = {},
): PlatosArmados {
  const elegida = parte.tipo === "SECCION" ? parte.seccionId : undefined;
  const partes: PestanaDeSeccion[] = [
    { href: RUTA_DE_LA_CARTA_EN_LINEA, texto: portada, actual: parte.tipo === "PORTADA" },
    ...platos.secciones.map((s) => ({
      href: rutaDeLaParte(s.id),
      texto: s.nombre,
      actual: elegida === s.id,
      cantidad: s.cantidad,
    })),
    ...(platos.sinSeccion === 0
      ? []
      : [
          {
            href: rutaDeLaParte(null),
            texto: texto(d, "catalogo.carta.sin_seccion"),
            actual: elegida === null,
            cantidad: platos.sinSeccion,
          },
        ]),
    {
      href: RUTA_DE_LA_SECCION_NUEVA,
      texto: texto(d, "catalogo.seccion.nueva"),
      actual: false,
      accion: true,
    },
  ];
  const lista = parte.tipo === "SECCION" ? platos.elegida : null;
  const ordenable = lista !== null && lista.seccionId !== null && lista.versionDelOrden !== null;
  const ultimo = (lista?.renglones.length ?? 0) - 1;
  return {
    partes,
    lista:
      lista === null
        ? null
        : {
            filas: lista.renglones.map((r, posicion) => {
              const flechas = ordenable
                ? {
                    subir: {
                      etiqueta: texto(d, "catalogo.seccion.subir", { nombre: r.nombre }),
                      campo: CAMPO_DE_SUBIR,
                      valor: String(posicion),
                      apagada: posicion === 0,
                    },
                    bajar: {
                      etiqueta: texto(d, "catalogo.seccion.bajar", { nombre: r.nombre }),
                      campo: CAMPO_DE_BAJAR,
                      valor: String(posicion),
                      apagada: posicion === ultimo,
                    },
                  }
                : null;
              if (r.tipo === "FAMILIA")
                return {
                  clave: `FAMILIA:${r.id}`,
                  nombre: r.nombre,
                  precio: null,
                  oculto: null,
                  miniatura: null,
                  flechas,
                  hoja: null,
                };
              return {
                clave: `PRODUCTO:${r.id}`,
                nombre: r.nombre,
                precio: r.precio ?? texto(d, "catalogo.precio.sin_precio"),
                oculto: r.oculto ? texto(d, "catalogo.carta.oculto") : null,
                miniatura: r.foto?.miniatura ?? null,
                flechas,
                hoja: {
                  productoId: r.id,
                  version: r.version,
                  nombre: r.nombre,
                  oculto: r.oculto,
                  foto: r.foto?.direccion ?? "",
                  miniatura: r.foto?.miniatura ?? null,
                  fotoVisible: r.fotoVisible,
                },
              };
            }),
            movimiento:
              ordenable && lista.seccionId !== null && lista.versionDelOrden !== null
                ? {
                    seccionId: lista.seccionId,
                    versionDelOrden: lista.versionDelOrden,
                    renglones: lista.renglones.map((r) => ({ tipo: r.tipo, id: r.id })),
                  }
                : null,
            agregar:
              lista.seccionId === null
                ? null
                : {
                    href: rutaDeAgregarProducto(lista.seccionId),
                    texto: texto(d, "catalogo.seccion.agregar_producto"),
                  },
          },
    hoja: {
      direccion: texto(d, "catalogo.carta.direccion_de_la_imagen"),
      direccionNoSirve: texto(d, "catalogo.carta.direccion_no_sirve"),
      quitar: texto(d, "catalogo.carta.quitar"),
      mostrarEnLaCarta: texto(d, "catalogo.producto.foto_visible_en_la_carta"),
      ocultar: texto(d, "catalogo.ocultar.ocultar"),
      volverAMostrar: texto(d, "catalogo.ocultar.volver_a_mostrar"),
      guardar: texto(d, "catalogo.accion.guardar"),
      cancelar: texto(d, "catalogo.accion.cancelar"),
      cerrar: texto(d, "vidriera.producto.cerrar"),
    },
  };
}
