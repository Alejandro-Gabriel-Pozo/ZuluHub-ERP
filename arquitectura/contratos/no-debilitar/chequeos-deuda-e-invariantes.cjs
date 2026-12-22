/** Chequeos (j) y (h). Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { detectar } = require("../../deuda/marcadores.cjs");
const { OPCIONES_POR_DEFECTO } = require("../../deuda/tamano.cjs");
const { enArchivo, enJson, enTexto } = require("../ubicacion.cjs");
const { ARCHIVOS, listaOVacia, faltantes, tiene, hallazgo } = require("./comun.cjs");

/**
 * Dónde sigue abierto el problema de una entrada de deuda en el árbol del PR (`leerPr`): para un marcador, su
 * primera línea según el detector (el de ESTE archivo, que es el de la base); para un hallazgo con
 * `verificacion`, la primera línea que contiene su texto. `null` si ya no está (o si no hay forma de saberlo).
 */
function dondeSigueLaDeuda(entrada, leerPr, opciones) {
  for (const archivo of entrada.archivos) {
    const contenido = leerPr(archivo);
    if (contenido === null) continue;
    const texto = contenido.toString();
    if (entrada.verificacion !== null) {
      const indice = texto
        .split(/\r\n|\n/)
        .findIndex((renglon) => renglon.includes(entrada.verificacion));
      if (indice !== -1) return { archivo, linea: indice + 1 };
    } else {
      // (un hallazgo sin `verificacion` no tiene tipo de marcador: el detector no halla nada y sigue)
      const marcador = detectar(archivo, texto, opciones).marcadores.find(
        (m) => m.tipo === entrada.tipo,
      );
      if (marcador !== undefined) return { archivo, linea: marcador.linea };
    }
  }
  return null;
}

/** (j) La deuda técnica no se debilita: el tope no sube, el bloqueo no se afloja y ninguna entrada se borra sin pagar. */
function chequearDeuda(base, pr, { leerPr }) {
  if (!tiene(base.deuda) || !tiene(pr.deuda)) return [];
  const hallazgos = [];
  const antes = base.deuda.valor;
  const ahora = pr.deuda.valor;
  if (ahora.tope > antes.tope) {
    hallazgos.push(
      hallazgo(
        "deuda-tope-subio",
        ARCHIVOS.deudaConfiguracion,
        `El tope de excepciones de deuda subió de ${antes.tope} a ${ahora.tope}: la excepción se volvería la norma.`,
        "Dejá el tope como estaba (puede bajar, no subir).",
        { donde: enJson("topeDeExcepciones") },
      ),
    );
  }
  if (antes.bloquea === true && ahora.bloquea !== true) {
    hallazgos.push(
      hallazgo(
        "deuda-bloqueo-aflojado",
        ARCHIVOS.deudaConfiguracion,
        `\`bloqueaDeudaEnArchivoTocado\` pasó de true a ${JSON.stringify(ahora.bloquea ?? null)}: tocar un archivo con deuda sin pagarla ya no bloquearía.`,
        "Dejá la opción en true: bajarla es un debilitamiento que decide el dueño.",
        { donde: enJson("bloqueaDeudaEnArchivoTocado") },
      ),
    );
  }
  const excluidosDeLaBase = listaOVacia(antes.excluidos);
  if (ahora.topeDeLineas > antes.topeDeLineas) {
    hallazgos.push(
      hallazgo(
        "deuda-tope-de-lineas-subio",
        ARCHIVOS.deudaConfiguracion,
        `El tope de líneas por archivo subió de ${antes.topeDeLineas} a ${ahora.topeDeLineas}: archivos más grandes dejarían de ser deuda.`,
        "Dejá el tope como estaba (puede bajar, no subir).",
        { donde: enJson("topeDeLineasPorArchivo") },
      ),
    );
  }
  listaOVacia(ahora.excluidos).forEach((ruta, indice) => {
    if (ruta === null || excluidosDeLaBase.includes(ruta)) return;
    hallazgos.push(
      hallazgo(
        "deuda-exclusion-nueva",
        ARCHIVOS.deudaConfiguracion,
        `«${ruta}» pasó a las exclusiones del tope de líneas y la base no lo excluía: un archivo grande dejaría de contar.`,
        "Sacá la exclusión: la lista de excluidos no crece sin decisión del dueño.",
        { donde: enJson("excluidosDelTope", indice, "ruta") },
      ),
    );
  });
  const opcionesDeLaBase = {
    topeDeLineas: Number.isInteger(antes.topeDeLineas)
      ? antes.topeDeLineas
      : OPCIONES_POR_DEFECTO.topeDeLineas,
    excluidos: new Set(excluidosDeLaBase), // (un `null` de una exclusión ilegible no coincide con ninguna ruta)
  };
  const idsDelPr = new Set(ahora.entradas.map((entrada) => entrada.id));
  for (const entrada of antes.entradas) {
    if (entrada.id === null || idsDelPr.has(entrada.id)) continue;
    const sigue = dondeSigueLaDeuda(entrada, leerPr, opcionesDeLaBase);
    if (sigue === null) continue;
    hallazgos.push(
      hallazgo(
        "deuda-entrada-borrada-sin-pagar",
        sigue.archivo,
        `La entrada «${entrada.id}» del registro de deuda de la base ya no está y el problema sigue acá (según el detector de la base): se borró la deuda sin pagarla.`,
        "Devolvé la entrada al registro, o resolvé el problema.",
        { linea: sigue.linea },
      ),
    );
  }
  return hallazgos;
}

/** (h) Los invariantes y mutaciones de la matriz de la base siguen en el PR. */
function chequearInvariantes(base, pr) {
  if (!tiene(base.invariantes) || pr.invariantes === undefined) return [];
  if (!tiene(pr.invariantes)) {
    if (pr.invariantes.ausente !== true) return [];
    return [
      hallazgo(
        "invariante-borrada",
        ARCHIVOS.invariantes,
        "La matriz de invariantes (invariantes.cjs) existía en la base y ya no existe en el PR.",
        "Devolvé la matriz: se pueden agregar invariantes y mutaciones, no quitarlas.",
        { donde: enArchivo() },
      ),
    ];
  }
  const hallazgos = [];
  const idsDelPr = pr.invariantes.valor.ids;
  const mutacionesDelPr = new Set(
    pr.invariantes.valor.mutaciones.map((m) => `${m.invariante}/${m.id}`),
  );
  for (const id of faltantes(base.invariantes.valor.ids, idsDelPr)) {
    hallazgos.push(
      hallazgo(
        "invariante-borrada",
        ARCHIVOS.invariantes,
        `El invariante «${id}» de la matriz de la base ya no está: su protección dejó de probarse.`,
        "Devolvé el invariante con sus mutaciones.",
        { donde: enTexto("const INVARIANTES") },
      ),
    );
  }
  for (const mutacion of base.invariantes.valor.mutaciones) {
    if (!idsDelPr.includes(mutacion.invariante)) continue;
    if (!mutacionesDelPr.has(`${mutacion.invariante}/${mutacion.id}`)) {
      hallazgos.push(
        hallazgo(
          "mutacion-borrada",
          ARCHIVOS.invariantes,
          `La mutación «${mutacion.id}» del invariante «${mutacion.invariante}» estaba en la base y ya no: ese debilitamiento dejó de probarse.`,
          "Devolvé la mutación (la matriz solo crece).",
          { donde: enTexto(`id: "${mutacion.invariante}"`) },
        ),
      );
    }
  }
  return hallazgos;
}

module.exports = {
  chequearDeuda,
  chequearInvariantes,
};
