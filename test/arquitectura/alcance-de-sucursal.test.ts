import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clasificar,
  evaluarAlcanceDeSucursal,
  leerArchivosDeLosModulos,
  type ArchivoDeCodigo,
  type EntradaDeLaRegla,
} from "./alcance-de-sucursal-apoyo";

/**
 * Regla «alcance de sucursal declarado» (diseño y límites en `alcance-de-sucursal-apoyo.ts`; AUD-AISL-1 / VFCP-10). Todo caso de uso o consulta que lee una sucursal de su entrada declara el alcance de quien pide o figura en
 * `arquitectura/alcance-excepciones.json` con su veredicto y su motivo; la lista solo se achica.
 * Previene: un caso de uso que opera o mira una sucursal ajena porque las políticas de la base miran la empresa y no la sucursal (la auditoría de invariantes halló `cerrarOrden`, `anularOrden`, `apagarMembresia` y
 * `reenviarInvitacion` sin alcance; antes de esta regla nadie obligaba a declararlo). Cada caso inyectado abajo rompe la regla: si se la debilita, esta prueba se pone roja.
 */

const RAIZ = join(import.meta.dirname, "../..");
/** La cuenta más alta de excepciones que se aceptó jamás (estado inicial del 06/12/2026). Subirla exige cambiar esta línea a propósito, a la vista del PR. */
const TOPE_MAXIMO = 10;

const falso = (nombre: string, cuerpo: string): ArchivoDeCodigo => ({
  ruta: `src/modulos/falso/casos-de-uso/${nombre}.ts`,
  codigo: cuerpo,
});
const SIN_ALCANCE = falso(
  "mover",
  "export const mover = (entrada) => tx.mover(entrada.sucursalId);",
);
const CON_ALCANCE = falso(
  "ver",
  "export const ver = async (entrada) => { await exigirAlcanceDeSucursal(tx, contexto, entrada.sucursalId); };",
);
const SIN_SUCURSAL = falso("pagar", "export const pagar = (entrada) => tx.pagar(entrada.importe);");
const excepcion = (archivo: string, cambios: Record<string, unknown> = {}) => ({
  archivo,
  veredicto: "delegado",
  motivo: "Lo declara quien lo llama (el caso de uso X, con su prueba).",
  ...cambios,
});
const SANO: EntradaDeLaRegla = {
  archivos: [SIN_ALCANCE, CON_ALCANCE, SIN_SUCURSAL],
  registro: { excepciones: [excepcion(SIN_ALCANCE.ruta)] },
  topeMaximo: 1,
};
const con = (cambios: Partial<EntradaDeLaRegla>): EntradaDeLaRegla => ({ ...SANO, ...cambios });

describe("alcance de sucursal: cada caso inyectado falla", () => {
  it("control: el mundo sano cumple", () => {
    expect(evaluarAlcanceDeSucursal(SANO)).toEqual([]);
  });

  it("un caso de uso falso que lee la sucursal de su entrada sin alcance ni excepción falla, con el texto exacto", () => {
    expect(evaluarAlcanceDeSucursal(con({ registro: { excepciones: [] }, topeMaximo: 0 }))).toEqual(
      [
        `${SIN_ALCANCE.ruta}: lee una sucursal de su entrada y no declara el alcance; llamá a exigirAlcance… (o al helper de su módulo) o declaralo en arquitectura/alcance-excepciones.json con su motivo`,
      ],
    );
  });

  it("el alcance escrito solo en un comentario no cuenta", () => {
    const enComentario = falso(
      "comentado",
      "// exigirAlcanceDeSucursal(tx)\n/* sucursalesDelActor */ export const f = (entrada) => entrada.sucursalId;",
    );
    expect(clasificar([enComentario]).sinAlcance).toEqual([enComentario.ruta]);
  });

  it("una excepción que ya declara alcance, que no existe, que ya no lee la sucursal o repetida se saca", () => {
    const registro = (excepciones: unknown[]) => ({ excepciones });
    expect(
      evaluarAlcanceDeSucursal(
        con({
          registro: registro([excepcion(SIN_ALCANCE.ruta), excepcion(CON_ALCANCE.ruta)]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual([
      `${CON_ALCANCE.ruta}: ya declara su alcance; sacala de las excepciones y bajá el tope`,
    ]);
    expect(
      evaluarAlcanceDeSucursal(
        con({
          registro: registro([excepcion(SIN_ALCANCE.ruta), excepcion("src/fantasma.ts")]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual(["src/fantasma.ts: figura como excepción pero ese archivo no existe; sacala"]);
    expect(
      evaluarAlcanceDeSucursal(
        con({
          registro: registro([excepcion(SIN_ALCANCE.ruta), excepcion(SIN_SUCURSAL.ruta)]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual([
      `${SIN_SUCURSAL.ruta}: ya no lee una sucursal de su entrada; sacala de las excepciones`,
    ]);
    expect(
      evaluarAlcanceDeSucursal(
        con({
          registro: registro([excepcion(SIN_ALCANCE.ruta), excepcion(SIN_ALCANCE.ruta)]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual([`${SIN_ALCANCE.ruta}: figura dos veces en las excepciones`]);
  });

  it("una excepción sin motivo suficiente o con un veredicto inventado falla", () => {
    expect(
      evaluarAlcanceDeSucursal(
        con({ registro: { excepciones: [excepcion(SIN_ALCANCE.ruta, { motivo: "ok" })] } }),
      ),
    ).toEqual([
      `${SIN_ALCANCE.ruta}: falta el motivo (quién declara el alcance, o por qué no aplica)`,
    ]);
    expect(
      evaluarAlcanceDeSucursal(
        con({ registro: { excepciones: [excepcion(SIN_ALCANCE.ruta, { veredicto: "después" })] } }),
      ),
    ).toEqual([`${SIN_ALCANCE.ruta}: el veredicto es «delegado» o «no aplica»`]);
  });

  it("la lista no puede crecer por encima de su tope, y un registro mal formado falla cerrado", () => {
    const otro = falso("otro", "export const o = (entrada) => entrada.sucursalId;");
    expect(
      evaluarAlcanceDeSucursal(
        con({
          archivos: [...SANO.archivos, otro],
          registro: { excepciones: [excepcion(SIN_ALCANCE.ruta), excepcion(otro.ruta)] },
        }),
      ),
    ).toEqual(["hay 2 excepciones y el máximo aceptado es 1: la lista solo se achica"]);
    expect(evaluarAlcanceDeSucursal(con({ registro: [] }))).toEqual([
      "alcance-excepciones.json: tiene que ser un objeto con la lista «excepciones»",
    ]);
  });
});

describe("alcance de sucursal: el repositorio real", () => {
  it("todo caso de uso que lee una sucursal de su entrada declara su alcance o figura en las excepciones, y la lista solo se achica", () => {
    const registro: unknown = JSON.parse(
      readFileSync(join(RAIZ, "arquitectura/alcance-excepciones.json"), "utf8"),
    );
    const archivos = leerArchivosDeLosModulos(RAIZ);
    expect(archivos.length).toBeGreaterThan(300);
    expect(evaluarAlcanceDeSucursal({ archivos, registro, topeMaximo: TOPE_MAXIMO })).toEqual([]);
  });
});
