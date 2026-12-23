/** Chequeos (b) a (e). Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { enArchivo, enContrato, enTexto } = require("../ubicacion.cjs");
const {
  ARCHIVOS,
  TIPOS_DE_DETECTOR,
  listaOVacia,
  faltantes,
  tiene,
  hallazgo,
  versionMayor,
} = require("./comun.cjs");

/** El contrato declara `sinDetectorDeDefinicion` (el resumen trae el motivo como texto o `null`). */
const declaraSinDefinicion = (contrato) => typeof contrato.sinDefinicion === "string";

/** (b) Contratos presentes en ambos: detectores, clases y fuente de verdad. */
function chequearContratos(base, pr) {
  if (!tiene(base.registro) || !tiene(pr.registro)) return [];
  const hallazgos = [];
  const delPr = new Map(pr.registro.valor.filter((c) => c.id !== null).map((c) => [c.id, c]));
  const deLaBase = new Map(base.registro.valor.map((c) => [c.id, c]));
  // Un contrato que declara no poder tener detector de definición, y la base no lo declaraba (sea nuevo o
  // existente): copiar su valor en otro archivo no fallaría. Es un debilitamiento, no un cambio de rutina.
  for (const nuevo of delPr.values()) {
    const antes = deLaBase.get(nuevo.id);
    if (!declaraSinDefinicion(nuevo) || (antes !== undefined && declaraSinDefinicion(antes))) {
      continue;
    }
    hallazgos.push(
      hallazgo(
        "sin-definicion-nueva",
        ARCHIVOS.registro,
        `El contrato «${nuevo.id}» declara «sinDetectorDeDefinicion» y la base no lo declaraba: un valor copiado en otro archivo no se detectaría para ese contrato.`,
        "Agregá un detector de tipo «definicion». Que un contrato no pueda tenerlo es una decisión del dueño que se habilita a propósito, no un cambio de rutina.",
        { contrato: nuevo.id, donde: enContrato(nuevo.id) },
      ),
    );
  }
  for (const viejo of base.registro.valor) {
    const nuevo = delPr.get(viejo.id);
    if (nuevo === undefined) continue;
    const donde = enContrato(viejo.id);
    for (const tipo of TIPOS_DE_DETECTOR) {
      const antes = viejo.detectores.filter((d) => d.tipo === tipo);
      const ahora = nuevo.detectores.filter((d) => d.tipo === tipo);
      if (ahora.length < antes.length) {
        hallazgos.push(
          hallazgo(
            "detectores-perdidos",
            ARCHIVOS.registro,
            `El contrato «${viejo.id}» tenía ${antes.length} detectores de tipo «${tipo}» y ahora tiene ${ahora.length}: reconocería menos usos que antes.`,
            "Devolvé el detector, o retirá el contrato con un retiro registrado.",
            { contrato: viejo.id, donde },
          ),
        );
      }
      const clasesAntes = new Set(antes.flatMap((d) => d.clases));
      const clasesAhora = new Set(ahora.flatMap((d) => d.clases));
      const perdidas = [...clasesAntes].filter((clase) => !clasesAhora.has(clase)).sort();
      if (perdidas.length > 0) {
        hallazgos.push(
          hallazgo(
            "clases-de-detector-perdidas",
            ARCHIVOS.registro,
            `Los detectores de tipo «${tipo}» del contrato «${viejo.id}» dejaron de mirar las clases: ${perdidas.join(", ")}. Un uso ahí ya no se vería.`,
            "Devolvé las clases al detector (se puede agregar clases, no quitarlas).",
            { contrato: viejo.id, donde },
          ),
        );
      }
    }
    const igual = (campo) => viejo.fuente[campo] === nuevo.fuente[campo];
    const fuenteIgual = igual("archivo") && igual("exportacion") && igual("variable");
    if (!fuenteIgual && !versionMayor(nuevo.version, viejo.version)) {
      hallazgos.push(
        hallazgo(
          "fuente-cambiada-sin-version",
          ARCHIVOS.registro,
          `El contrato «${viejo.id}» cambió su fuente de verdad pero su versión sigue en ${nuevo.version ?? "(ninguna)"} (la base: ${viejo.version ?? "(ninguna)"}): un cambio de fuente es un cambio de contrato.`,
          "Subí la versión del contrato en el mismo cambio (y actualizá sus consumidores y pruebas, §6).",
          { contrato: viejo.id, donde },
        ),
      );
    }
  }
  return hallazgos;
}

/** (c) Los códigos de falla de la base siguen existiendo. */
function chequearCodigos(base, pr) {
  if (!tiene(base.codigos) || !tiene(pr.codigos)) return [];
  return faltantes(base.codigos.valor, pr.codigos.valor).map((codigo) =>
    hallazgo(
      "chequeo-borrado",
      ARCHIVOS.codigos,
      `El código de falla «${codigo}» existía en la base y ya no: se borró un chequeo del guardián.`,
      "Devolvé el chequeo y su código; un chequeo se puede agregar, no quitar.",
      { donde: enTexto("const CODIGOS_DE_FALLA") },
    ),
  );
}

/** (d) Las constantes de rigor de las excepciones no empeoran. */
function chequearRigor(base, pr) {
  const hallazgos = [];
  const reglas = [
    {
      clave: "plazo",
      empeora: (antes, ahora) => ahora > antes,
      falla: "tope-de-excepciones-subio",
      que: (antes, ahora) =>
        `El tope de las excepciones subió de ${antes} a ${ahora} días: las excepciones durarían más que lo que decidió el dueño.`,
      correccion: "Dejá el tope como estaba (puede bajar, no subir).",
    },
    {
      clave: "aviso",
      empeora: (antes, ahora) => ahora < antes,
      falla: "aviso-de-excepciones-bajo",
      que: (antes, ahora) =>
        `El aviso previo al vencimiento bajó de ${antes} a ${ahora} días: avisaría más tarde.`,
      correccion: "Dejá el aviso como estaba (puede subir, no bajar).",
    },
  ];
  for (const regla of reglas) {
    const delPr = pr[regla.clave];
    if (!tiene(base[regla.clave]) || !tiene(delPr)) continue;
    if (regla.empeora(base[regla.clave].valor, delPr.valor)) {
      hallazgos.push(
        hallazgo(
          regla.falla,
          ARCHIVOS.excepciones,
          regla.que(base[regla.clave].valor, delPr.valor),
          regla.correccion,
          { linea: delPr.linea },
        ),
      );
    }
  }
  return hallazgos;
}

/** (e) Las clases esperadas no se reducen y las excluibles no se amplían. */
function chequearClases(base, pr) {
  if (!tiene(base.clases) || !tiene(pr.clases)) return [];
  const hallazgos = [];
  const quitadas = faltantes(base.clases.valor.esperadas, pr.clases.valor.esperadas);
  if (quitadas.length > 0) {
    hallazgos.push(
      hallazgo(
        "clases-esperadas-reducidas",
        ARCHIVOS.clasificacion,
        `Dejaron de esperarse las clases: ${quitadas.join(", ")}. Si quedaran sin rutas, el guardián diría «pasó» sin haber mirado nada de ellas.`,
        "Devolvé las clases a CLASES_ESPERADAS (se pueden agregar clases, no quitarlas).",
        { donde: enTexto("const CLASES_ESPERADAS") },
      ),
    );
  }
  const nuevas = faltantes(pr.clases.valor.excluibles, base.clases.valor.excluibles);
  if (nuevas.length > 0) {
    hallazgos.push(
      hallazgo(
        "clases-excluibles-ampliadas",
        ARCHIVOS.clasificacion,
        `Ahora se pueden excluir del análisis las clases: ${nuevas.join(", ")}. Era una decisión cerrada a «${base.clases.valor.excluibles.join(", ")}».`,
        "Devolvé CLASES_EXCLUIBLES a lo que era; ampliarlo es una decisión del dueño que se registra aparte.",
        { donde: enTexto("const CLASES_EXCLUIBLES") },
      ),
    );
  }
  hallazgos.push(...chequearPermitidas(base.clases.valor.permitidas ?? null, pr.clases.valor));
  return hallazgos;
}

/**
 * (e) Lo permitido dentro de una clase excluida no crece: una extensión o ruta nueva en `docs` o `generado`
 * dejaría esconder más archivos del análisis. Si la base todavía no tiene la lista (`null`) no hay con qué
 * comparar; si la tenía y el PR la borró, el PR ya no tiene lo vigilado.
 */
function chequearPermitidas(deLaBase, clasesDelPr) {
  const donde = enTexto("const PERMITIDO_EN_CLASE_EXCLUIDA");
  if (deLaBase === null) return [];
  const delPr = clasesDelPr.permitidas ?? null;
  if (delPr === null) {
    return [
      hallazgo(
        "arbol-ilegible",
        ARCHIVOS.clasificacion,
        "La clasificación del PR ya no define PERMITIDO_EN_CLASE_EXCLUIDA, que la base usaba para limitar qué puede haber en las clases excluidas del análisis.",
        "Devolvé la constante PERMITIDO_EN_CLASE_EXCLUIDA con lo que la base permitía.",
        { donde: enArchivo() },
      ),
    ];
  }
  const nuevas = Object.entries(delPr).flatMap(([clase, entradas]) =>
    faltantes(entradas, listaOVacia(deLaBase[clase])).map((entrada) => `${clase} → ${entrada}`),
  );
  if (nuevas.length === 0) return [];
  return [
    hallazgo(
      "extensiones-permitidas-ampliadas",
      ARCHIVOS.clasificacion,
      `Una clase excluida del análisis ahora admite más tipos de archivo que en la base: ${nuevas.join(", ")}. Código u otros archivos nuevos podrían quedar fuera del análisis.`,
      "Devolvé PERMITIDO_EN_CLASE_EXCLUIDA a lo que era; ampliarlo es una decisión del dueño que se registra aparte.",
      { donde },
    ),
  ];
}

module.exports = {
  chequearContratos,
  chequearCodigos,
  chequearRigor,
  chequearClases,
};
