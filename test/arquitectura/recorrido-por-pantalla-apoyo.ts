import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import {
  direccionesDeEnlaces,
  leerCodigoDeEnlaces,
  type Pagina,
  tieneAcceso,
} from "./alcanzabilidad-apoyo";
import { evaluarPendientes } from "./pendientes-de-paginas-apoyo";

/**
 * Regla «recorrido por pantalla» (reglas de pantallas, regla d: definición de «hecho»; propuesta en
 * `arquitectura/propuestas/regla-de-pantallas-por-que-no-funciono.md`). Toda página a la que apunta una función `CON_PANTALLA` de
 * `arquitectura/pantallas/funciones.json` la visita algún recorrido real (`test/recorrido/*.recorrido.ts`: app construida, navegador y base
 * reales), o está pendiente en `arquitectura/pantallas/paginas-sin-recorrido.json` con `vence` (AAAA-MM-DD, como máximo 90 días desde
 * hoy) y una cuenta máxima fija en la prueba que solo baja. Como esa cuenta no puede subir, una función nueva `CON_PANTALLA` hacia una
 * página sin recorrido falla: un PR que agrega una capacidad de usuario trae su recorrido.
 *
 * «Visita» se lee del código del recorrido con el árbol de sintaxis: una dirección (literal, plantilla o constante de texto resuelta, como
 * `ir(RUTA_DE_LA_CAJA)`) que lleva a la página. Los pasos del recorrido que parten del menú se reconocen igual por la dirección a la que
 * llegan.
 *
 * Límites que NO ve (alarma para errores honestos, no un límite de seguridad): que el recorrido parta del menú y no de la dirección escrita
 * a mano, que llegue hasta la función ni que la ejercite (lo dice el nombre y el encabezado del recorrido, lo revisa quien lo lee); una
 * dirección citada en un recorrido solo para comprobar que NO se llega a ella (cuenta como visita).
 *
 * Es pura salvo `leerVisitasDeRecorridos`, que lee el repositorio.
 */

export type EntradaDeLaRegla = Readonly<{
  /** Las páginas que existen (de `leerPaginasConArchivo`). */
  paginas: readonly Pagina[];
  /** Los ids de las páginas a las que apunta alguna función `CON_PANTALLA`. */
  conFunciones: ReadonlySet<string>;
  /** Los ids de las páginas que visita algún recorrido (de `leerVisitasDeRecorridos`). */
  visitadas: ReadonlySet<string>;
  /** Contenido de `paginas-sin-recorrido.json`, sin validar. */
  registro: unknown;
  /** La cuenta más alta de pendientes que se aceptó jamás: solo se baja. */
  topeMaximo: number;
  /** Hoy en formato `AAAA-MM-DD`, hora de Argentina (UTC-3). */
  hoy: string;
}>;

/** Todos los problemas de la regla; vacío = cumple. */
export function evaluarRecorridoPorPantalla(entrada: EntradaDeLaRegla): string[] {
  const existentes = new Set(
    entrada.paginas.map((p) => p.id).filter((id) => entrada.conFunciones.has(id)),
  );
  return evaluarPendientes({
    archivo: "paginas-sin-recorrido.json",
    registro: entrada.registro,
    existentes,
    cumplen: new Set([...existentes].filter((id) => entrada.visitadas.has(id))),
    yaCumple: "ya la visita un recorrido; sacala de las pendientes y bajá el tope",
    sinDeclarar: (id) =>
      `${id}: tiene funciones CON_PANTALLA y ningún recorrido (test/recorrido/*.recorrido.ts) la visita; escribí el recorrido que parte del menú y llega a la función, o declarala pendiente con vence en paginas-sin-recorrido.json`,
    topeMaximo: entrada.topeMaximo,
    hoy: entrada.hoy,
  });
}

/** Las páginas (ids) que visita algún recorrido real. */
export function paginasVisitadas(
  paginas: readonly Pagina[],
  recorridos: readonly { archivo: string; codigo: string }[],
  codigoDeApoyo: readonly { archivo: string; codigo: string }[],
): Set<string> {
  const esRecorrido = (archivo: string) => recorridos.some((r) => r.archivo === archivo);
  const enlaces = direccionesDeEnlaces([...codigoDeApoyo, ...recorridos], esRecorrido).filter((e) =>
    esRecorrido(e.archivo),
  );
  return new Set(paginas.filter((p) => tieneAcceso(p, enlaces)).map((p) => p.id));
}

/** Lee los recorridos de `test/recorrido` y el código de las aplicaciones (para resolver las constantes de ruta). */
export function leerVisitasDeRecorridos(raiz: string, paginas: readonly Pagina[]): Set<string> {
  const recorridos: { archivo: string; codigo: string }[] = [];
  const carpeta = join(raiz, "test/recorrido");
  for (const nombre of readdirSync(carpeta)
    .filter((n) => n.endsWith(".recorrido.ts"))
    .sort()) {
    const ruta = join(carpeta, nombre);
    recorridos.push({
      archivo: relative(raiz, ruta).split(sep).join("/"),
      codigo: readFileSync(ruta, "utf8"),
    });
  }
  return paginasVisitadas(paginas, recorridos, leerCodigoDeEnlaces(raiz));
}
