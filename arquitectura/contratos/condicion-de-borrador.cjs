/**
 * La ÚNICA condición de trabajo que `ci-job-condicionado` acepta en un trabajo obligatorio (dueño, 01/12/2026, «Si»): un pull request en BORRADOR no corre las pruebas pesadas.
 * Vale SOLO si el Gate recibe `BORRADOR` (`evaluar-gate.cjs` falla mientras el pull request sea borrador): sin eso, un borrador con las pruebas saltadas quedaría verde.
 * Cualquier otra condición, o la misma sin que el Gate la reciba, sigue siendo `ci-job-condicionado`. Vive en su archivo porque `verificar-mecanismo.cjs` no puede crecer (G5).
 * Chequeo: `test/arquitectura/guardian-condicion-de-borrador.test.ts`.
 */
const CONDICION_DE_BORRADOR = "github.event.pull_request.draft != true";
const GATE_RECIBE_EL_BORRADOR =
  /^\s*BORRADOR:\s*\$\{\{\s*github\.event\.pull_request\.draft\s*\}\}\s*$/;

/**
 * @param {string} valor la condición `if:` del trabajo, sin el `if:`
 * @param {readonly string[]} lineasDelGate las líneas del trabajo `gate`
 * @returns {boolean} `true` si es la condición de borrador y el Gate la recibe
 */
function aceptaBorrador(valor, lineasDelGate) {
  return (
    valor.trim() === CONDICION_DE_BORRADOR &&
    lineasDelGate.some((linea) => GATE_RECIBE_EL_BORRADOR.test(linea.replace(/\s+#.*$/, "")))
  );
}

module.exports = { CONDICION_DE_BORRADOR, aceptaBorrador };
