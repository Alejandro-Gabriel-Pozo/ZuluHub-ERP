/** Chequeos (f), (g) y los pasos de control de (j). Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { enJson, enTexto } = require("../ubicacion.cjs");
const {
  ARCHIVOS,
  RESULTADOS_QUE_NO_SON_VERDE,
  JOB_DEL_GUARDIAN,
  JOB_DEL_GATE,
  tiene,
  hallazgo,
} = require("./comun.cjs");
const { COMANDO_DE_LA_DEUDA, esComandoDe, esComandoDelGuardian } = require("./leer-ci.cjs");

/**
 * Lo que puede dejar pasar el fallo del guardián: `continue-on-error` en el job o en el paso que lo corre,
 * un `if` en el job o en ese paso. Un `if` o un `continue-on-error` de OTRO paso (subir el informe, por
 * ejemplo) no puede silenciar al guardián y no cuenta. Sin job (`null`): nada, que es lo más estricto.
 */
function saltos(job) {
  if (job === null) return { continuas: [], si: undefined, siDelPaso: undefined };
  const deOtroPaso = (n) =>
    job.pasos.some((paso) => !paso.ejecutaGuardian && n >= paso.desde && n <= paso.hasta);
  return {
    continuas: job.continuaConError.filter((n) => !deOtroPaso(n)),
    si: job.si === undefined ? undefined : { valor: job.si, linea: job.lineaSi },
    siDelPaso: job.pasos.find((paso) => paso.ejecutaGuardian)?.si,
  };
}

/** Un paso que ejecuta `deuda.cjs` sola y con `--base=base`: el paso de la deuda técnica. */
const esPasoDeLaDeuda = (paso) => paso.deudaSola && paso.deudaConBase;

/** Un paso que ejecuta `campos-sin-dato.cjs` sola y con `--base=base`: el paso del presupuesto de campos sin dato. */
const esPasoDeLosCampos = (paso) => paso.camposSola && paso.camposConBase;

/**
 * (j) Si la base ejecutaba un control de deuda (`deuda.cjs` o `campos-sin-dato.cjs`, sola y con `--base=base`) en un paso del
 * job `guardian`, el PR lo sigue haciendo, y ese paso no gana `continue-on-error` ni un `if` que el de la base no tenía. Agrega
 * sus hallazgos a `hallazgos`. Sin paso en la base no hay nada que no se pueda quitar (la primera vez que se incorpora).
 * `control` dice cuál es el paso (`esPaso`), cómo se llama en los mensajes (`nombre`, `comando`) y con qué códigos se informa.
 */
function chequearUnPasoDeControl(control, deLaBase, guardian, hallazgos) {
  const antes = deLaBase?.pasos.find(control.esPaso);
  if (antes === undefined) return;
  const paso = guardian.pasos.find(control.esPaso);
  if (paso === undefined) {
    hallazgos.push(
      hallazgo(
        control.codigoSinPaso,
        ARCHIVOS.ci,
        `El job guardian ya no ejecuta \`node ${control.comando}\` y \`node ${control.comando} --base=base\` tal cual en un mismo paso, y la base sí: ${control.consecuencia}`,
        `Devolvé el paso ${control.deQue} al job guardian.`,
        { linea: guardian.linea },
      ),
    );
    return;
  }
  const salto = (motivo, linea) =>
    hallazgos.push(
      hallazgo(
        control.codigoConSalto,
        ARCHIVOS.ci,
        `El paso ${control.deQue} ${motivo}, que la base no tenía: un fallo suyo se podría saltear.`,
        `Sacá la línea: ${control.sacar} tiene que correr siempre y su fallo tiene que frenar el Gate.`,
        { linea },
      ),
    );
  const continuas = (job, delPaso) =>
    job.continuaConError.filter((linea) => linea >= delPaso.desde && linea <= delPaso.hasta);
  for (const linea of continuas(guardian, paso).slice(continuas(deLaBase, antes).length)) {
    salto("tiene `continue-on-error`", linea);
  }
  if (paso.si !== undefined && paso.si.valor !== antes.si?.valor) {
    salto(`tiene \`if: ${paso.si.valor}\``, paso.si.linea);
  }
}

const CONTROL_DE_LA_DEUDA = Object.freeze({
  esPaso: esPasoDeLaDeuda,
  comando: "arquitectura/deuda/deuda.cjs",
  codigoSinPaso: "ci-sin-paso-de-deuda",
  codigoConSalto: "ci-deuda-con-salto",
  consecuencia: "la deuda técnica no se controlaría en la CI.",
  deQue: "de la deuda",
  sacar: "el control de deuda",
});

const CONTROL_DE_LOS_CAMPOS = Object.freeze({
  esPaso: esPasoDeLosCampos,
  comando: "arquitectura/deuda/campos-sin-dato.cjs",
  codigoSinPaso: "ci-sin-paso-de-campos",
  codigoConSalto: "ci-campos-con-salto",
  consecuencia: "el presupuesto de campos sin dato podría subir sin que la CI lo note.",
  deQue: "del presupuesto de campos sin dato",
  sacar: "el control del presupuesto de campos sin dato",
});

/** (j) Los pasos de control de deuda del job `guardian` (la deuda técnica y el presupuesto de campos sin dato). */
function chequearElPasoDeLaDeuda(deLaBase, guardian, hallazgos) {
  chequearUnPasoDeControl(CONTROL_DE_LA_DEUDA, deLaBase, guardian, hallazgos);
  chequearUnPasoDeControl(CONTROL_DE_LOS_CAMPOS, deLaBase, guardian, hallazgos);
}

/** (f) El job `guardian` existe, el Gate lo espera y lo exige, y no se puede saltear. */
function chequearCi(base, pr) {
  if (!tiene(pr.ci)) return [];
  const hallazgos = [];
  const jobsDelPr = pr.ci.valor;
  const deLaBase = tiene(base.ci) ? base.ci.valor.get(JOB_DEL_GUARDIAN) : undefined;
  const guardian = jobsDelPr.get(JOB_DEL_GUARDIAN);
  const salto = (motivo, linea) =>
    hallazgos.push(
      hallazgo(
        "ci-guardian-con-salto",
        ARCHIVOS.ci,
        `El job guardian ${motivo}: un fallo suyo, o el job entero, se podría saltear.`,
        "Sacá la línea: el guardián tiene que correr siempre y su fallo tiene que frenar el Gate.",
        { linea },
      ),
    );

  if (guardian === undefined) {
    hallazgos.push(
      hallazgo(
        "ci-sin-job-guardian",
        ARCHIVOS.ci,
        "ci.yml no tiene el job «guardian»: el guardián de contratos no correría en la CI.",
        "Devolvé el job guardian (y que el Gate lo espere).",
        { linea: pr.ci.lineaDeJobs },
      ),
    );
  } else {
    if (!guardian.pasos.some((paso) => paso.ejecutaGuardian)) {
      hallazgos.push(
        hallazgo(
          "ci-guardian-sin-ejecutar",
          ARCHIVOS.ci,
          "El job guardian ya no ejecuta `node arquitectura/contratos/guardian.cjs` tal cual (sin `|| true` ni otro operador): pasaría sin analizar.",
          "Devolvé el paso que corre el guardián.",
          { linea: guardian.linea },
        ),
      );
    }
    chequearElPasoDeLaDeuda(deLaBase, guardian, hallazgos);
    const nuevo = saltos(guardian);
    const viejo = deLaBase === undefined ? saltos(null) : saltos(deLaBase);
    for (const linea of nuevo.continuas.slice(viejo.continuas.length)) {
      salto("tiene `continue-on-error`, que la base no tenía", linea);
    }
    if (nuevo.si !== undefined && nuevo.si.valor !== viejo.si?.valor) {
      salto(`tiene \`if: ${nuevo.si.valor}\`, que la base no tenía`, nuevo.si.linea);
    }
    if (nuevo.siDelPaso !== undefined && nuevo.siDelPaso.valor !== viejo.siDelPaso?.valor) {
      salto(
        `tiene \`if: ${nuevo.siDelPaso.valor}\` en el paso que corre guardian.cjs, que la base no tenía`,
        nuevo.siDelPaso.linea,
      );
    }
  }

  const gate = jobsDelPr.get(JOB_DEL_GATE);
  if (gate === undefined) {
    hallazgos.push(
      hallazgo(
        "ci-gate-no-espera-guardian",
        ARCHIVOS.ci,
        "ci.yml no tiene el job «gate»: nadie espera al guardián.",
        "Devolvé el job gate.",
        { linea: pr.ci.lineaDeJobs },
      ),
    );
  } else if (!gate.needs.includes(JOB_DEL_GUARDIAN)) {
    hallazgos.push(
      hallazgo(
        "ci-gate-no-espera-guardian",
        ARCHIVOS.ci,
        "El job gate ya no espera a «guardian» en `needs`: un guardián rojo no frenaría el Gate.",
        "Devolvé «guardian» a la lista `needs` del gate.",
        { linea: gate.lineaNeeds ?? gate.linea },
      ),
    );
  }
  return hallazgos;
}

/** (f) `evaluar-gate.cjs` marca en rojo un guardián caído, saltado o cancelado (se prueba su comportamiento). */
function chequearGate(_base, pr) {
  if (!tiene(pr.gate)) return [];
  const sinDetectar = RESULTADOS_QUE_NO_SON_VERDE.filter(
    (resultado) =>
      !pr.gate.valor.conGuardianCaido[resultado]?.some((problema) =>
        problema.startsWith(`${JOB_DEL_GUARDIAN}:`),
      ),
  );
  if (sinDetectar.length === 0) return [];
  return [
    hallazgo(
      "gate-no-exige-guardian",
      ARCHIVOS.evaluarGate,
      `evaluarGate deja pasar un guardián «${sinDetectar.join("», «")}»: ya no lo trata como un job obligatorio.`,
      "Devolvé «guardian» a OBLIGATORIOS en evaluar-gate.cjs.",
      { donde: enTexto("const OBLIGATORIOS") },
    ),
  ];
}

/** (g) `package.json` sigue encadenando y apuntando al guardián. */
function chequearPaquete(base, pr) {
  if (!tiene(pr.paquete)) return [];
  const { arquitectura, guardian, deuda } = pr.paquete.valor;
  const hallazgos = [];
  const encadena =
    typeof arquitectura === "string" &&
    arquitectura.split("&&").some((paso) => paso.trim() === "npm run guardian");
  if (!encadena) {
    hallazgos.push(
      hallazgo(
        "script-arquitectura-desviado",
        ARCHIVOS.paquete,
        `El script «arquitectura» (${JSON.stringify(arquitectura ?? null)}) ya no encadena \`&& npm run guardian\`: \`npm run gate\` no correría el guardián.`,
        "Devolvé `&& npm run guardian` al final del script arquitectura.",
        { donde: enJson("scripts", "arquitectura") },
      ),
    );
  }
  const apunta = typeof guardian === "string" && esComandoDelGuardian(guardian.trim().split(" "));
  if (!apunta) {
    hallazgos.push(
      hallazgo(
        "script-guardian-desviado",
        ARCHIVOS.paquete,
        `El script «guardian» (${JSON.stringify(guardian ?? null)}) ya no ejecuta \`node arquitectura/contratos/guardian.cjs\`: \`npm run guardian\` no analizaría nada.`,
        "Devolvé el script guardian a `node arquitectura/contratos/guardian.cjs`.",
        { donde: enJson("scripts", "guardian") },
      ),
    );
  }
  // (j) la deuda: lo que la base encadenaba y apuntaba bien, el PR también.
  const delaBase = tiene(base.paquete) ? base.paquete.valor : {};
  const encadenaLaDeuda = (script) =>
    typeof script === "string" &&
    script.split("&&").some((paso) => paso.trim() === "npm run deuda");
  if (encadenaLaDeuda(delaBase.arquitectura) && !encadenaLaDeuda(arquitectura)) {
    hallazgos.push(
      hallazgo(
        "script-arquitectura-sin-deuda",
        ARCHIVOS.paquete,
        `El script «arquitectura» (${JSON.stringify(arquitectura ?? null)}) ya no encadena \`&& npm run deuda\`: \`npm run gate\` no controlaría la deuda técnica.`,
        "Devolvé `&& npm run deuda` al final del script arquitectura.",
        { donde: enJson("scripts", "arquitectura") },
      ),
    );
  }
  const apuntaLaDeuda = (script) =>
    typeof script === "string" && esComandoDe(COMANDO_DE_LA_DEUDA, script.trim().split(" "));
  if (apuntaLaDeuda(delaBase.deuda) && !apuntaLaDeuda(deuda)) {
    hallazgos.push(
      hallazgo(
        "script-deuda-desviado",
        ARCHIVOS.paquete,
        `El script «deuda» (${JSON.stringify(deuda ?? null)}) ya no ejecuta \`node arquitectura/deuda/deuda.cjs\`: \`npm run deuda\` no analizaría nada.`,
        "Devolvé el script deuda a `node arquitectura/deuda/deuda.cjs`.",
        { donde: enJson("scripts", "deuda") },
      ),
    );
  }
  return hallazgos;
}

module.exports = {
  chequearCi,
  chequearGate,
  chequearPaquete,
};
