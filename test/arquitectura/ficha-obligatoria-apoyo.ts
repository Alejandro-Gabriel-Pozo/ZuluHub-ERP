import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Pagina } from "./alcanzabilidad-apoyo";
import { evaluarPendientes } from "./pendientes-de-paginas-apoyo";

/**
 * Regla «ficha obligatoria» (reglas de pantallas, regla c; propuesta en `arquitectura/propuestas/regla-de-pantallas-por-que-no-funciono.md`;
 * decisión del dueño, fila 174: toda pantalla tiene su ficha). Toda página de `apps/web` y `apps/plataforma` figura en los `archivos` de
 * alguna ficha (`FICHA_DE_…` de `src/capacidades/pantallas/ficha-de-*.ts`), o en `arquitectura/pantallas/paginas-sin-ficha.json` como
 * pendiente con `vence` (AAAA-MM-DD, como máximo 90 días desde hoy), con una cuenta máxima fija en la prueba que solo baja.
 * Una página nueva sin ficha, una pendiente que ya tiene ficha o ya no existe, una vencida o pasada de 90 días, y una cuenta por encima
 * del máximo histórico FALLAN.
 *
 * Límites que NO ve (alarma para errores honestos, no un límite de seguridad): que la ficha sea completa o verdadera (la comprueba la
 * prueba de cada ficha en `test/web/ficha-de-*.test.ts`); que una ficha nombre la página por casualidad en vez de describirla. Las reglas
 * P1 a P4 de `declaracion-de-pantallas` (botones, campos y modales de la ficha) NO se exigen acá: las fichas existentes tienen otra forma
 * que `FichaDePantalla` de `tipos-de-fichas.ts` (p. ej. `sinPermiso: "AUSENTE"`) y `FICHAS` está vacío; migrarlas es trabajo aparte.
 *
 * Es pura salvo `leerArchivosDeFichas`, que importa las fichas del repositorio.
 */

export type EntradaDeLaRegla = Readonly<{
  paginas: readonly Pagina[];
  /** Los archivos que nombran las fichas (de `leerArchivosDeFichas`). */
  archivosDeFichas: ReadonlySet<string>;
  /** Contenido de `paginas-sin-ficha.json`, sin validar. */
  registro: unknown;
  /** La cuenta más alta de pendientes que se aceptó jamás: solo se baja. */
  topeMaximo: number;
  /** Hoy en formato `AAAA-MM-DD`, hora de Argentina (UTC-3). */
  hoy: string;
}>;

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

/** Todos los problemas de la regla; vacío = cumple. */
export function evaluarFichaObligatoria(entrada: EntradaDeLaRegla): string[] {
  return evaluarPendientes({
    archivo: "paginas-sin-ficha.json",
    registro: entrada.registro,
    existentes: new Set(entrada.paginas.map((p) => p.id)),
    cumplen: new Set(
      entrada.paginas.filter((p) => entrada.archivosDeFichas.has(p.archivo)).map((p) => p.id),
    ),
    yaCumple: "ya tiene ficha; sacala de las pendientes y bajá el tope",
    sinDeclarar: (id) =>
      `${id}: página sin ficha; escribí su ficha en src/capacidades/pantallas/ficha-de-….ts (con la página en sus «archivos») o declarala pendiente con vence en paginas-sin-ficha.json`,
    topeMaximo: entrada.topeMaximo,
    hoy: entrada.hoy,
  });
}

/** Los archivos que nombran las fichas `FICHA_DE_…` de `src/capacidades/pantallas/ficha-de-*.ts`, y cuántas fichas leyó. */
export async function leerArchivosDeFichas(
  raiz: string,
): Promise<{ archivos: Set<string>; fichas: number; problemas: string[] }> {
  const archivos = new Set<string>();
  const problemas: string[] = [];
  let fichas = 0;
  const carpeta = join(raiz, "src/capacidades/pantallas");
  for (const nombre of readdirSync(carpeta)
    .filter((n) => /^ficha-de-.*\.ts$/.test(n))
    .sort()) {
    const modulo = (await import(join(carpeta, nombre))) as Record<string, unknown>;
    const delArchivo = Object.entries(modulo).filter(([clave]) => clave.startsWith("FICHA_DE_"));
    if (delArchivo.length === 0) problemas.push(`${nombre}: no exporta ninguna FICHA_DE_…`);
    for (const [clave, ficha] of delArchivo) {
      const lista = esObjeto(ficha) ? ficha["archivos"] : undefined;
      if (!Array.isArray(lista) || !lista.every((a) => typeof a === "string")) {
        problemas.push(`${nombre}: ${clave} no declara «archivos» como lista de textos`);
        continue;
      }
      fichas += 1;
      for (const a of lista) archivos.add(a);
    }
  }
  return { archivos, fichas, problemas };
}
