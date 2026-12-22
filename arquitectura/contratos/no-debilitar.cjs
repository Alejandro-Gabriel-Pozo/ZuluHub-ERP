/**
 * Vigilancia de la versión anterior (contratos-arquitectonicos.md §4, I8 e I9, y §5): lo que la rama
 * base exigía no puede dejar de exigirse en silencio.
 *
 * USO. Se ejecuta CON EL ARCHIVO DE LA BASE (`main`, extraída en una carpeta aparte) contra el árbol del
 * pull request:
 *
 *     node <base>/arquitectura/contratos/no-debilitar.cjs --arbol <árbol del PR>
 *
 * La base es la carpeta donde vive este script (sus `contratos.cjs`, `codigos.cjs`, `clasificacion.cjs`,
 * `ci.yml`, `package.json`…); el PR es lo que dice `--arbol`. Sale 0 si no hay debilitamientos, 1 si hay
 * (cada uno como `archivo:línea · contrato · motivo · corrección`, con la ubicación en el PR), 2 si el
 * uso es incorrecto. En la CI lo llama el job `guardian` (solo en pull requests); a mano también sirve
 * `node arquitectura/contratos/guardian.cjs --base <carpeta de la base>`.
 *
 * POR QUÉ MONOTONÍA Y NO IGUALDAD. Un guardián completo de la versión anterior fallaría ante un PR
 * legítimo que agrega un contrato, una clase o una regla (declaraciones a ids que el viejo no conoce).
 * Acá solo se comprueba que NADA DE LO QUE LA BASE EXIGÍA SE QUITÓ: se puede agregar, endurecer o subir
 * de versión; no se puede borrar, aflojar ni saltear sin una decisión registrada (`retiros.json`).
 *
 * LOS CHEQUEOS (cada uno es una función pura sobre estructuras ya leídas de la base y del PR):
 *  (a) un contrato del registro de la base ya no está en el del PR sin una entrada en `retiros.json`
 *      (`{ id, motivo, responsable, aprobadoPor, creada }`); y los retiros de la base siguen presentes
 *      (el registro es histórico: un retiro no se borra);
 *  (b) un contrato presente en ambos perdió detectores de un tipo o clases de ese tipo, o cambió su
 *      `fuenteDeVerdad` sin subir `version`; y un contrato que declara `sinDetectorDeDefinicion` (no tener
 *      detector de definición, ver `registro.cjs`) cuando la base no lo declaraba, sea nuevo o no;
 *  (c) un código de falla de la base ya no existe (se borró un chequeo);
 *  (d) las constantes de rigor empeoraron: subió el tope de días de las excepciones o bajó el aviso;
 *  (e) las clases esperadas con rutas se redujeron, las clases excluibles se ampliaron o crecieron las
 *      extensiones y rutas permitidas dentro de una clase excluida (`PERMITIDO_EN_CLASE_EXCLUIDA`);
 *  (f) en `ci.yml`: falta el job `guardian`, el job `gate` no lo espera en `needs`, `evaluar-gate.cjs` ya
 *      no lo trata como obligatorio, ya no ejecuta `guardian.cjs`, o tiene `continue-on-error`/`if` que
 *      la base no tenía;
 *  (g) `package.json`: el script `arquitectura` ya no encadena `npm run guardian` o el script
 *      `guardian` ya no apunta al guardián;
 *  (h) si la base trae `invariantes.cjs`: sus invariantes y mutaciones siguen en el PR (si la base no lo
 *      trae, se avisa y se saltea);
 *  (i) si la base trae el catálogo de la batería de evasión (`evasiones.json` y `evasiones-github.json`,
 *      contratos-arquitectonicos.md §11): no se borra un caso sin una entrada en `retiros.json` (con el id del
 *      caso), no cambia lo que un caso espera, no se degrada su estado (`exigido` → `brecha-abierta` →
 *      `riesgo-aceptado`) ni se mueve más tarde su fecha límite, y no se pierde una vía entera. Un riesgo
 *      aceptado o una brecha NUEVOS no debilitan nada, pero se listan como aviso: quedan a la vista.
 *  (j) la deuda técnica (`arquitectura/deuda`, contratos-arquitectonicos.md §10): si la base ejecutaba
 *      `deuda.cjs` (sola y con `--base=base`) en el job `guardian`, el PR lo sigue haciendo sin `continue-on-error`
 *      ni `if` nuevos; si la base encadenaba `npm run deuda` en `arquitectura` y tenía el script `deuda`, el PR
 *      también; el tope de excepciones no sube, `bloqueaDeudaEnArchivoTocado` no baja de true y ninguna entrada
 *      del registro desaparece mientras su problema sigue (el detector de la BASE sigue encontrando el marcador, o
 *      la verificación de la entrada sigue viendo su texto).
 * Además, un PR cuyo código no se puede leer (o ya no tiene un archivo vigilado) falla: nunca «pasa»
 * porque no se pudo mirar.
 *
 * SEGURIDAD. El código del PR (registro, códigos, clasificación, `evaluar-gate.cjs`) se carga en un
 * PROCESO HIJO (`--extraer`) que devuelve solo datos, así un módulo del PR no puede tocar el proceso del
 * verificador ni su código de salida. Las constantes y `ci.yml` se leen como texto: no se ejecutan.
 *
 * LÍMITES (qué NO ve): ver `limites` al final del archivo.
 *
 * El código está partido en `no-debilitar/` (lectura, captura y chequeos). Este archivo es el punto de entrada:
 * conserva la ruta, la línea de comandos y las exportaciones que usan la CI, la base y las pruebas.
 *
 * Es puro salvo lecturas: `verificar` recibe las dos instantáneas y el reloj; el único efecto es leer
 * archivos (y lanzar el proceso hijo) en `capturar`. Solo usa Node y `ubicacion.cjs` (para `archivo:línea`).
 */
const fs = require("node:fs");
const path = require("node:path");
const { crearUbicador } = require("./ubicacion.cjs");
const { ARCHIVOS, orden, versionMayor } = require("./no-debilitar/comun.cjs");
const { DESCRIPCION_DE_CODIGOS, CODIGOS_DE_AVISO } = require("./no-debilitar/codigos.cjs");
const {
  ejecutaElGuardian,
  formaDeLaDeuda,
  formaDeLosCampos,
  leerCi,
} = require("./no-debilitar/leer-ci.cjs");
const {
  leerRetiros,
  leerEvasiones,
  leerConstante,
  leerPaquete,
  leerDeuda,
} = require("./no-debilitar/leer-datos.cjs");
const {
  extraerInvariantes,
  extraer,
  MARCA_DEL_RESULTADO,
  capturar,
} = require("./no-debilitar/captura.cjs");
const {
  chequearLectura,
  chequearRetiros,
} = require("./no-debilitar/chequeos-lectura-y-retiros.cjs");
const {
  chequearContratos,
  chequearCodigos,
  chequearRigor,
  chequearClases,
} = require("./no-debilitar/chequeos-contratos.cjs");
const { chequearCi, chequearGate, chequearPaquete } = require("./no-debilitar/chequeos-ci.cjs");
const {
  chequearDeuda,
  chequearInvariantes,
} = require("./no-debilitar/chequeos-deuda-e-invariantes.cjs");
const {
  chequearEvasiones,
  avisarSaltos,
  avisarRiesgosNuevos,
} = require("./no-debilitar/chequeos-evasion.cjs");

const CHEQUEOS = Object.freeze([
  chequearLectura,
  chequearRetiros,
  chequearContratos,
  chequearCodigos,
  chequearRigor,
  chequearClases,
  chequearCi,
  chequearGate,
  chequearPaquete,
  chequearInvariantes,
  chequearEvasiones,
  chequearDeuda,
]);

const ordenar = (lista) =>
  [...lista].sort(
    (a, b) =>
      orden(a.archivo, b.archivo) ||
      a.linea - b.linea ||
      orden(a.codigo, b.codigo) ||
      orden(a.motivo, b.motivo),
  );

/**
 * Compara la instantánea de la base con la del PR.
 *
 * @param {{ base: object, pr: object, ahora?: Date, leerPr: (ruta: string) => Buffer | string | null }} datos
 *   `leerPr` es la lectura del árbol del PR: con ella el ubicador calcula la línea de cada hallazgo.
 * @returns {{ fallas: object[], avisos: object[] }}
 */
function verificar({ base, pr, ahora = new Date(), leerPr }) {
  const ubicar = crearUbicador(leerPr);
  const completar = (h) => {
    const completo = ubicar(h);
    return Number.isInteger(completo.linea) && completo.linea > 0
      ? completo
      : { ...completo, linea: 1 };
  };
  const fallas = CHEQUEOS.flatMap((chequeo) => chequeo(base, pr, { ahora, leerPr })).map(completar);
  const avisos = [...avisarSaltos(base), ...avisarRiesgosNuevos(base, pr)].map(completar);
  return { fallas: ordenar(fallas), avisos: ordenar(avisos) };
}

/** Una línea: `archivo:línea · contrato · motivo · corrección sugerida` (el mismo formato del guardián). */
const formatear = (h) =>
  `${h.archivo}:${h.linea} · ${h.contrato ?? "-"} · ${h.motivo} · ${h.correccion}`;

function valorDe(argumentos, nombre) {
  const exacto = argumentos.indexOf(nombre);
  if (exacto >= 0) return argumentos[exacto + 1];
  const con = argumentos.find((a) => a.startsWith(`${nombre}=`));
  return con === undefined ? undefined : con.slice(nombre.length + 1);
}

function principal(argumentos) {
  if (argumentos[0] === "--extraer") {
    const datos = extraer(argumentos[1], JSON.parse(argumentos[2] ?? "[]"));
    process.stdout.write(`\n${MARCA_DEL_RESULTADO}${JSON.stringify(datos)}\n`);
    return;
  }
  const arbol = valorDe(argumentos, "--arbol");
  if (arbol === undefined || arbol === "" || arbol.startsWith("--")) {
    process.stderr.write(
      "Uso: node <base>/arquitectura/contratos/no-debilitar.cjs --arbol <carpeta del árbol del PR>\n",
    );
    process.exitCode = 2;
    return;
  }
  const raizDelPr = path.resolve(arbol);
  if (!fs.existsSync(raizDelPr) || !fs.statSync(raizDelPr).isDirectory()) {
    process.stderr.write(`--arbol: «${arbol}» no es una carpeta.\n`);
    process.exitCode = 2;
    return;
  }
  const raizDeLaBase = path.resolve(__dirname, "../..");
  const leerPr = (ruta) => {
    try {
      return fs.readFileSync(path.join(raizDelPr, ruta));
    } catch {
      return null;
    }
  };
  const { fallas, avisos } = verificar({
    base: capturar(raizDeLaBase),
    pr: capturar(raizDelPr),
    ahora: new Date(),
    leerPr,
  });
  for (const aviso of avisos) process.stdout.write(`AVISO ${formatear(aviso)}\n`);
  for (const falla of fallas) process.stderr.write(`FALLA ${formatear(falla)}\n`);
  if (fallas.length > 0) {
    process.stderr.write(
      `Vigilancia de la versión anterior: ${fallas.length} debilitamientos, ${avisos.length} avisos (base: ${raizDeLaBase}).\n`,
    );
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    `Vigilancia de la versión anterior: OK · nada de lo que exigía la base se debilitó · ${avisos.length} avisos.\n`,
  );
}

/**
 * Lo que esta vigilancia NO ve (los límites se dicen, no se esconden):
 *  - Un PR que borra el job `guardian` y el paso que corre este verificador no lo ejecuta: en un pull
 *    request manda el `ci.yml` del PR. Lo cubre que `Gate` y «Guardián de contratos» sean checks
 *    REQUERIDOS en la protección de `main` (configuración de GitHub, no del repo: G4 la vigila).
 *  - Compara cantidades, clases, versiones y constantes, no la lógica: un detector vaciado por dentro
 *    (misma cantidad, `reconoce` que no reconoce nada) y un `guardian.cjs` que sale 0 sin analizar no se
 *    ven acá; los cubren la matriz de invariantes y la mutación (Stryker) del código del guardián.
 *  - Un PR que vacía este mismo archivo no se detecta hasta que ese archivo es la base del PR siguiente.
 *  - Los jobs que no son el guardián, y los pasos del job `guardian` que no sean los vigilados, no se
 *    comparan (los `if`, `continue-on-error` y `timeout-minutes` de los demás jobs los cubre
 *    `test/arquitectura/gate-coincide-con-ci.test.ts`).
 *  - Quitar un chequeo legítimamente (una regla obsoleta) no tiene retiro: (c) lo bloquea siempre. Y un
 *    contrato retirado con un retiro registrado pasa: la decisión humana queda escrita, no se juzga.
 *  - `ci.yml` se lee como texto con el estilo de Prettier; YAML con anclas o alias se rechaza o no se ve.
 *  - La primera vez que se incorpora (la base no trae este archivo) no hay versión anterior que corra.
 */
const limites = Object.freeze([
  "un PR que quita el job y el paso que corre el verificador no lo ejecuta: lo cubre exigir los checks en la protección de main (G4)",
  "compara cantidades, clases, versiones y constantes, no la lógica de cada detector",
  "un PR que vacía este archivo se ve recién cuando es la base del PR siguiente",
  "los demás jobs de ci.yml los cubre gate-coincide-con-ci.test.ts",
]);

module.exports = {
  ARCHIVOS,
  CODIGOS_DE_AVISO,
  DESCRIPCION_DE_CODIGOS,
  CODIGOS_DE_FALLA: Object.freeze(Object.keys(DESCRIPCION_DE_CODIGOS)),
  CHEQUEOS,
  capturar,
  chequearRetiros,
  chequearContratos,
  chequearCodigos,
  chequearRigor,
  chequearClases,
  chequearCi,
  chequearGate,
  chequearPaquete,
  chequearInvariantes,
  chequearEvasiones,
  chequearDeuda,
  chequearLectura,
  ejecutaElGuardian,
  formaDeLaDeuda,
  formaDeLosCampos,
  leerDeuda,
  extraerInvariantes,
  formatear,
  leerCi,
  leerConstante,
  leerEvasiones,
  leerPaquete,
  leerRetiros,
  limites,
  versionMayor,
  verificar,
};

if (require.main === module) principal(process.argv.slice(2));
