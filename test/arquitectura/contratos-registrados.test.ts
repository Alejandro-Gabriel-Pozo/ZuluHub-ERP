import { describe, expect, it } from "vitest";
import { HAY_GIT, RAIZ, cargarDelRepo, ejecutar, type Contrato } from "./guardian-apoyo";

/**
 * Los contratos REGISTRADOS (`arquitectura/contratos/contratos.cjs`) sobre el repositorio real, con una violación inyectada por cada uno.
 * Previene: un contrato que se saca o se vacía (su detector deja de ver) sin que nada lo note, y una segunda definición de las
 * primitivas que protegen (auditoría de primitivas del 05/12, registro de contratos vacío).
 * Qué NO ve: lo que cada contrato declara en `limites`.
 */

/** El día de la última renovación de los vencimientos del repositorio (como en `guardian-nucleo.test.ts`). */
const AHORA = new Date("2026-12-24T12:00:00Z");
const IDS = ["huella-canonica", "desfase-de-argentina", "zona-de-argentina"] as const;

const real = HAY_GIT ? cargarDelRepo(RAIZ) : null;

/** El guardián sobre el repo real con archivos cambiados en memoria. */
function correr(cambiados: Record<string, string> = {}, sacar: string[] = [], id?: string) {
  if (real === null) throw new Error("sin .git no hay repositorio para mirar");
  const contratos = (real.contratos as Contrato[]).filter((c) => c["id"] !== id);
  const nuevas = Object.keys(cambiados).filter((r) => !real.rutas.includes(r));
  return ejecutar({
    ...real,
    contratos,
    rutas: [...real.rutas.filter((r) => !sacar.includes(r)), ...nuevas],
    leer: (ruta) => cambiados[ruta] ?? (sacar.includes(ruta) ? null : real.leer(ruta)),
    ahora: AHORA,
  }).fallas.map(({ codigo, archivo, contrato }) => ({ codigo, archivo, contrato }));
}

const COPIA = "src/modulos/fiscal/dominio/copia-inyectada.ts";
/** Un uso de cada contrato en un módulo que hoy no depende de ninguno de ellos. */
const USOS: Record<(typeof IDS)[number], string> = {
  "huella-canonica": "export const x = huellaCanonica(null);\n",
  "desfase-de-argentina": "export const x = diaCivilEnArgentina(new Date(0));\n",
  "zona-de-argentina": "export const x = ZONA_DE_ARGENTINA;\n",
};

describe.skipIf(!HAY_GIT)("los contratos registrados sobre el repositorio real", () => {
  it("el repositorio pasa", () => {
    expect(correr()).toEqual([]);
  });

  it.each(IDS)("sacar «%s» del registro hace fallar: hay unidades que lo declaran", (id) => {
    const fallas = correr({}, [], id);
    expect(new Set(fallas.map((f) => f.codigo))).toEqual(new Set(["declara-contrato-inexistente"]));
  });

  it.each(IDS)("un uso de «%s» sin declarar falla", (id) => {
    const unidad = "src/modulos/empresas";
    const archivo = `${unidad}/dominio/uso-inyectado.ts`;
    expect(correr({ [archivo]: USOS[id] })).toContainEqual({
      codigo: "no-usa-falso",
      archivo,
      contrato: id,
    });
  });

  it.each([
    ["huella-canonica", "export function huellaCanonica(d: unknown): string {\n  return '';\n}\n"],
    ["desfase-de-argentina", "export const D = 3 * 60 * 60 * 1000;\n"],
    ["zona-de-argentina", 'export const Z = "America/Argentina/Buenos_Aires";\n'],
  ])("una segunda definición de «%s» falla", (contrato, contenido) => {
    expect(correr({ [COPIA]: contenido })).toContainEqual({
      codigo: "definicion-fuera-de-la-fuente",
      archivo: COPIA,
      contrato,
    });
  });

  it.each([
    ["huella-canonica", "src/adaptadores/postgres/huella-canonica.ts"],
    ["desfase-de-argentina", "src/primitivas/tiempo/instante-en-argentina.ts"],
    ["zona-de-argentina", "src/primitivas/tiempo/fecha-civil-hasta-hoy.ts"],
  ])("sin la fuente de «%s» falla", (contrato, fuente) => {
    expect(correr({}, [fuente])).toContainEqual({
      codigo: "contrato-sin-fuente",
      archivo: fuente,
      contrato,
    });
  });
});
