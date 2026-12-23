/**
 * Matriz de invariantes del guardián (contratos-arquitectonicos.md §4, G1c paso B).
 *
 * NO es una lista de cada símbolo: es una matriz verificable
 *   invariante → elementos que lo definen, aplican, parametrizan y hacen obligatorio
 *             → mutaciones que prueban su protección.
 * Este archivo es el catálogo DECLARATIVO. Qué hace cada mutación (el aplicador) vive en las pruebas
 * (`test/arquitectura/guardian-matriz-apoyo.ts`) porque necesita repositorios sintéticos; la prueba
 * `test/arquitectura/guardian-matriz.test.ts` aplica cada una, corre el guardián (o el verificador de
 * `verificar-mecanismo.cjs`) y exige que FALLE como se declara acá. Una mutación que sobrevive es un
 * hueco: la prueba falla.
 *
 * El catálogo está partido en `invariantes/` (un archivo por invariante; `comun.cjs` y `comprobar.cjs`). Este índice
 * conserva la ruta y las exportaciones que leen la vigilancia y las pruebas, y nombra cada invariante en una línea
 * (un comentario con su `id`): ahí se ubican sus fallas.
 *
 * Forma de una mutación:
 *  - `id`            único en toda la matriz (M5); es la clave de su aplicador;
 *  - `tipo`          eliminacion | alteracion | duplicacion | desconexion | exclusion | elusion;
 *  - `objetivo`      sobre qué se aplica: `repo` (repositorio sintético en memoria, corre el
 *                    guardián), `package-json`, `workflow`, `vitest-config`, `pruebas-del-guardian`
 *                    (textos reales alterados en memoria), `informe`, `canario` (corre el CLI sobre un
 *                    repo roto conocido), `matriz` (una copia de este mismo catálogo), `evasion` (un caso de
 *                    la batería de evasión con un resultado observado simulado: lo que dice
 *                    `evasiones.cjs#evaluarResultado`) o `base-y-pr` (DOS árboles temporales —copias del
 *                    repositorio real, la base sana y el pull request alterado— que compara
 *                    `no-debilitar.cjs`, la vigilancia de la versión anterior) o `deuda` (uno o dos
 *                    árboles en memoria —el cambio y, si hace falta, la base— que evalúa el control de
 *                    deuda técnica, `arquitectura/deuda/deuda.cjs`);
 *  - `descripcion`   qué se le hace al sistema;
 *  - `esperado`      qué tiene que pasar: `{ codigo, archivo?, linea? | lineaDe?, contrato?,
 *                    contieneMotivo? }` (la verificación FALLA con ese código y, si se fija, en ese
 *                    archivo y línea exactos), o `{ pasa: true }` para lo que NO debe fallar;
 *  - `noAplica`      en vez de `esperado`: por qué ese tipo de mutación no tiene sentido para el
 *                    invariante (el motivo es obligatorio: M2);
 *  - `pendiente`     HUECO ABIERTO: la mutación hoy SOBREVIVE (el guardián no falla) y el motivo dice
 *                    qué falta. La prueba exige que siga sobreviviendo; si alguien cierra el hueco y no
 *                    saca la marca, falla (así un hueco nunca queda anotado de más ni olvidado). Hoy no
 *                    hay ninguno (regla del dueño: una mutación que sobrevive se corrige, no se deja
 *                    pendiente); el mecanismo sigue para marcar uno futuro mientras se lo cierra.
 * `lineaDe` es `"texto"` o `{ texto, despuesDe }`: la línea del primer renglón que contiene `texto`
 * (después de `despuesDe`) en el archivo ALTERADO, para no atar el catálogo a números de línea de
 * archivos reales que otras personas editan.
 *
 * Meta-invariantes que también se prueban (`comprobarMatriz`):
 *  - M1  cada código de `CODIGOS_DE_FALLA` pertenece a ≥ 1 invariante (y tiene ≥ 1 mutación que lo espera);
 *  - M2  cada invariante tiene mutaciones de cada tipo o un `noAplica` con motivo;
 *  - M3  toda falla de toda mutación trae archivo y línea entera ≥ 1 (lo comprueba la prueba);
 *  - M4  ninguna prueba del guardián ni de la matriz está saltada ni excluida (`verificar-mecanismo`);
 *  - M5  cada id de mutación es único y cada mutación tiene su aplicador.
 */
const {
  TIPOS_DE_MUTACION,
  OBJETIVOS,
  IDS_DE_INVARIANTES,
  ARCHIVO_DE_LA_MATRIZ,
} = require("./invariantes/comun.cjs");
const { comprobarMatriz } = require("./invariantes/comprobar.cjs");

/** @type {readonly object[]} */
const INVARIANTES = [
  ...require("./invariantes/i01.cjs"), // id: "I1",
  ...require("./invariantes/i02.cjs"), // id: "I2",
  ...require("./invariantes/i03.cjs"), // id: "I3",
  ...require("./invariantes/i04.cjs"), // id: "I4",
  ...require("./invariantes/i05.cjs"), // id: "I5",
  ...require("./invariantes/i06.cjs"), // id: "I6",
  ...require("./invariantes/i07.cjs"), // id: "I7",
  ...require("./invariantes/i08.cjs"), // id: "I8",
  ...require("./invariantes/i09.cjs"), // id: "I9",
  ...require("./invariantes/i10.cjs"), // id: "I10",
  ...require("./invariantes/i11.cjs"), // id: "I11",
  ...require("./invariantes/i12.cjs"), // id: "I12",
];

/** Las mutaciones que se ejecutan (no `noAplica`) de un invariante. */
const ejecutables = (invariante) => invariante.mutaciones.filter((m) => m.noAplica === undefined);

/** Los huecos abiertos: mutaciones marcadas `pendiente` (hoy sobreviven). */
function huecosAbiertos(invariantes = INVARIANTES) {
  return invariantes.flatMap((invariante) =>
    invariante.mutaciones
      .filter((m) => m.pendiente !== undefined)
      .map((m) => ({ invariante: invariante.id, mutacion: m.id, motivo: m.pendiente })),
  );
}

module.exports = {
  INVARIANTES,
  TIPOS_DE_MUTACION,
  OBJETIVOS,
  IDS_DE_INVARIANTES,
  ARCHIVO_DE_LA_MATRIZ,
  comprobarMatriz,
  huecosAbiertos,
  ejecutables,
};
