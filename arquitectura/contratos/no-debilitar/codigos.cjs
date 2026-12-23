/** Los códigos de falla y de aviso de la vigilancia. Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */

/** Lista cerrada de códigos: código → qué comprueba. Una falla con otro código no existe. */
const DESCRIPCION_DE_CODIGOS = Object.freeze({
  "retiro-sin-registro":
    "(a) un contrato de la base ya no está en el registro y no hay un retiro registrado",
  "retiro-invalido": "(a) una entrada de retiros.json no trae todos sus campos, o está mal formada",
  "retiro-borrado": "(a) un retiro que registraba la base ya no está (el registro es histórico)",
  "detectores-perdidos": "(b) un contrato tiene menos detectores de un tipo que en la base",
  "clases-de-detector-perdidas": "(b) los detectores de un contrato cubren menos clases que antes",
  "fuente-cambiada-sin-version": "(b) un contrato cambió su fuente de verdad sin subir la versión",
  "sin-definicion-nueva":
    "(b) un contrato declara sinDetectorDeDefinicion y la base no lo declaraba (un contrato sin detector de definición es un debilitamiento)",
  "chequeo-borrado": "(c) un código de falla de la base ya no existe",
  "tope-de-excepciones-subio": "(d) el plazo máximo de las excepciones es mayor que el de la base",
  "aviso-de-excepciones-bajo":
    "(d) el aviso previo al vencimiento es menor (más tarde) que el de la base",
  "clases-esperadas-reducidas": "(e) una clase esperada con rutas dejó de esperarse",
  "clases-excluibles-ampliadas": "(e) se puede excluir del análisis una clase que antes no",
  "extensiones-permitidas-ampliadas":
    "(e) una clase excluida del análisis admite extensiones o rutas que la base no admitía",
  "ci-sin-job-guardian": "(f) ci.yml no tiene el job guardian",
  "ci-gate-no-espera-guardian": "(f) el job gate no espera al guardián en needs",
  "gate-no-exige-guardian": "(f) evaluar-gate.cjs no marca en rojo un guardián caído o saltado",
  "ci-guardian-sin-ejecutar": "(f) el job guardian ya no ejecuta guardian.cjs",
  "ci-guardian-con-salto":
    "(f) el job guardian tiene continue-on-error o un if que la base no tenía",
  "script-arquitectura-desviado": "(g) el script arquitectura ya no encadena npm run guardian",
  "script-guardian-desviado": "(g) el script guardian ya no ejecuta el guardián",
  "invariante-borrada": "(h) un invariante de la base ya no está en la matriz",
  "mutacion-borrada": "(h) una mutación de la base ya no está en la matriz",
  "evasion-borrada":
    "(i) un caso de la batería de evasión de la base ya no está y no hay un retiro registrado",
  "evasion-esperado-cambiado":
    "(i) un caso de la batería de evasión cambió lo que se considera un resultado aceptable",
  "evasion-degradada":
    "(i) un caso de la batería de evasión pasó a un estado más laxo o su fecha límite se movió más tarde",
  "evasion-via-perdida":
    "(i) la batería de evasión ya no tiene ningún caso de una vía que la base cubría",
  "ci-sin-paso-de-deuda":
    "(j) el job guardian ya no ejecuta deuda.cjs (sola y con --base=base) en un mismo paso, y la base sí",
  "ci-deuda-con-salto":
    "(j) el paso que ejecuta deuda.cjs tiene continue-on-error o un if que la base no tenía",
  "ci-sin-paso-de-campos":
    "(j) el job guardian ya no ejecuta campos-sin-dato.cjs (sola y con --base=base) en un mismo paso, y la base sí",
  "ci-campos-con-salto":
    "(j) el paso que ejecuta campos-sin-dato.cjs tiene continue-on-error o un if que la base no tenía",
  "script-arquitectura-sin-deuda":
    "(j) el script arquitectura ya no encadena npm run deuda y la base sí",
  "script-deuda-desviado": "(j) el script deuda ya no ejecuta el control de deuda y la base sí",
  "deuda-tope-subio": "(j) el tope de excepciones de deuda es mayor que el de la base",
  "deuda-bloqueo-aflojado":
    "(j) bloqueaDeudaEnArchivoTocado pasó de true a otra cosa: tocar un archivo con deuda ya no bloquea",
  "deuda-tope-de-lineas-subio":
    "(j) el tope de líneas por archivo de la deuda es mayor que el de la base: se agrandarían los archivos permitidos",
  "deuda-exclusion-nueva":
    "(j) la configuración de la deuda excluye del tope de líneas un archivo que la base no excluía",
  "deuda-entrada-borrada-sin-pagar":
    "(j) una entrada del registro de deuda de la base ya no está y su problema sigue",
  "arbol-ilegible": "el árbol del PR no se pudo leer o ya no tiene un archivo vigilado",
  "base-ilegible": "la base no se pudo leer: no hay con qué comparar",
});

/** Avisos (no bloquean). */
const CODIGOS_DE_AVISO = Object.freeze([
  "invariantes-sin-base",
  "evasiones-sin-base",
  "evasion-riesgo-nuevo",
  "deuda-sin-base",
]);

module.exports = {
  DESCRIPCION_DE_CODIGOS,
  CODIGOS_DE_AVISO,
};
