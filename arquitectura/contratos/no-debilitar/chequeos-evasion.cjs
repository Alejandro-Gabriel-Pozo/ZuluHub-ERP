/** Chequeo (i) y los avisos. Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { enArchivo, enJson } = require("../ubicacion.cjs");
const { ARCHIVOS, esObjeto, tiene, hallazgo } = require("./comun.cjs");
const { RIGOR_DE_ESTADO, CAMPO_DE_LIMITE } = require("./leer-datos.cjs");

/** El texto que explica qué cambió en la fecha límite o en el estado de un caso degradado. */
const comoEstado = (resumen) =>
  resumen.limite === null
    ? `«${resumen.estado}»`
    : `«${resumen.estado}» hasta el ${resumen.limite}`;

/** (i) Los casos de la batería de evasión de la base siguen en el PR, esperan lo mismo y no se aflojaron. */
function chequearEvasiones(base, pr) {
  if (!tiene(base.evasiones) || pr.evasiones === undefined) return [];
  // Un catálogo ilegible ya lo dice `chequearLectura`; uno ausente es lo mismo que sin ningún caso.
  if (!tiene(pr.evasiones) && pr.evasiones.ausente !== true) return [];
  const actuales = new Map();
  const viasDelPr = new Set();
  if (tiene(pr.evasiones)) {
    for (const caso of pr.evasiones.valor) {
      actuales.set(caso.id, caso);
      viasDelPr.add(caso.via);
    }
  }
  const retirados = new Set();
  if (tiene(pr.retiros)) {
    for (const retiro of pr.retiros.valor) {
      if (esObjeto(retiro)) retirados.add(retiro.id);
    }
  }
  const hallazgos = [];
  for (const antes of base.evasiones.valor) {
    if (antes.id === null) continue;
    const ahora = actuales.get(antes.id);
    if (ahora === undefined) {
      if (!retirados.has(antes.id)) {
        hallazgos.push(
          hallazgo(
            "evasion-borrada",
            antes.archivo,
            `El caso «${antes.id}» de la batería de evasión estaba en la base y ya no está, y no hay un retiro registrado: sería quitar una prueba de evasión en silencio.`,
            "Devolvé el caso al catálogo; si el retiro es una decisión, agregá a retiros.json { id (el del caso), motivo, responsable, aprobadoPor, creada }.",
            { contrato: antes.id, donde: enArchivo() },
          ),
        );
      }
      continue;
    }
    if (ahora.esperado !== antes.esperado) {
      hallazgos.push(
        hallazgo(
          "evasion-esperado-cambiado",
          ahora.archivo,
          `El caso «${antes.id}» cambió lo que espera: antes ${antes.esperado}, ahora ${ahora.esperado}. Cambiar el resultado aceptable es debilitar el caso.`,
          "Devolvé «esperado» a lo que era; si el control mejoró, el caso se endurece en un cambio aparte y a la vista.",
          { contrato: antes.id, donde: enJson(ahora.indice, "esperado") },
        ),
      );
    }
    const rigorAntes = RIGOR_DE_ESTADO.get(antes.estado) ?? 0;
    const rigorAhora = RIGOR_DE_ESTADO.get(ahora.estado) ?? 0;
    const masTarde = ahora.estado === antes.estado && ahora.limite > antes.limite;
    if (rigorAhora < rigorAntes || masTarde) {
      hallazgos.push(
        hallazgo(
          "evasion-degradada",
          ahora.archivo,
          rigorAhora < rigorAntes
            ? `El caso «${antes.id}» pasó de ${comoEstado(antes)} a ${comoEstado(ahora)}: un caso exigido no se afloja a brecha ni a riesgo aceptado en silencio.`
            : `El caso «${antes.id}» sigue ${comoEstado(antes)} pero su fecha límite se movió al ${ahora.limite}: extender una brecha o un riesgo es debilitarlo.`,
          "Devolvé el estado y la fecha que tenía; un hueco que no se puede cerrar se registra como un caso nuevo con su propio plazo.",
          {
            contrato: antes.id,
            donde: enJson(ahora.indice, masTarde ? CAMPO_DE_LIMITE.get(ahora.estado) : "estado"),
          },
        ),
      );
    }
  }
  for (const via of new Set(base.evasiones.valor.map((c) => c.via))) {
    if (via !== null && !viasDelPr.has(via)) {
      hallazgos.push(
        hallazgo(
          "evasion-via-perdida",
          ARCHIVOS.evasiones,
          `La batería de evasión ya no tiene ningún caso de la vía «${via}», que la base cubría: esa ruta de evasión dejó de probarse.`,
          "Devolvé al menos un caso de la vía (la batería solo crece).",
          { donde: enArchivo() },
        ),
      );
    }
  }
  return hallazgos;
}

/** Avisos: lo que se saltea y se dice. Sin `donde`: es del archivo entero y `verificar` lo ubica en la línea 1. */
function avisarSaltos(base) {
  const avisos = [];
  if (base.invariantes?.ausente === true) {
    avisos.push(
      hallazgo(
        "invariantes-sin-base",
        ARCHIVOS.invariantes,
        "La base no trae la matriz de invariantes (invariantes.cjs): se saltea el chequeo (h). Es esperable solo hasta que la matriz entre a la rama principal.",
        "Nada por ahora; cuando la base la tenga, el chequeo (h) se activa solo.",
      ),
    );
  }
  if (base.evasiones?.ausente === true) {
    avisos.push(
      hallazgo(
        "evasiones-sin-base",
        ARCHIVOS.evasiones,
        "La base no trae el catálogo de la batería de evasión (evasiones.json): se saltea el chequeo (i). Es esperable solo hasta que el catálogo entre a la rama principal.",
        "Nada por ahora; cuando la base lo tenga, el chequeo (i) se activa solo.",
      ),
    );
  }
  if (base.deuda?.ausente === true) {
    avisos.push(
      hallazgo(
        "deuda-sin-base",
        ARCHIVOS.deudaRegistro,
        "La base no trae el registro de deuda técnica (arquitectura/deuda): se saltea el chequeo (j). Es esperable solo hasta que el control de deuda entre a la rama principal.",
        "Nada por ahora; cuando la base lo tenga, el chequeo (j) se activa solo.",
      ),
    );
  }
  return avisos;
}

/** Un caso de la batería con brecha o riesgo aceptado que la base no tenía: no debilita nada, pero queda a la vista. */
function avisarRiesgosNuevos(base, pr) {
  if (!tiene(base.evasiones) || !tiene(pr.evasiones)) return [];
  const deLaBase = new Set(base.evasiones.valor.map((c) => c.id));
  return pr.evasiones.valor
    .filter((c) => c.id !== null && !deLaBase.has(c.id) && CAMPO_DE_LIMITE.has(c.estado))
    .map((c) =>
      hallazgo(
        "evasion-riesgo-nuevo",
        c.archivo,
        c.estado === "riesgo-aceptado"
          ? `Nuevo riesgo aceptado: ${c.id} (revisar el ${c.limite}). No debilita nada, pero alguien aceptó que un cambio pase sin detección.`
          : `Nueva brecha abierta: ${c.id} (vence el ${c.limite}). No debilita nada, pero hoy un cambio pasa sin detección.`,
        "Confirmá con el dueño que el riesgo es aceptado (o cerralo con un control que bloquee y pasá el caso a exigido).",
        { contrato: c.id, donde: enJson(c.indice, "estado") },
      ),
    );
}

module.exports = {
  chequearEvasiones,
  avisarSaltos,
  avisarRiesgosNuevos,
};
