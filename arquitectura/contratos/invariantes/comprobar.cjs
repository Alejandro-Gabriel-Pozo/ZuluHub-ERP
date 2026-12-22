/** La comprobación de los meta-invariantes M1, M2 y M5 sobre una matriz dada (puro). */
const { CODIGOS_DE_MECANISMO } = require("../verificar-mecanismo.cjs");
const { CODIGOS_DE_FALLA: CODIGOS_DE_VIGILANCIA } = require("../no-debilitar.cjs");
const { CODIGOS_DE_FALLA: CODIGOS_DE_DEUDA } = require("../../deuda/codigos.cjs");
const {
  ARCHIVO_DE_LA_MATRIZ,
  TIPOS_DE_MUTACION,
  OBJETIVOS,
  IDS_DE_INVARIANTES,
  CLAVES_DE_ELEMENTOS,
  LARGO_MINIMO_DEL_MOTIVO,
} = require("./comun.cjs");

/** La primera línea (desde 1) del texto que contiene `buscado`; 1 si no está. */
function lineaDe(texto, buscado) {
  const indice = texto.split(/\r\n|\n/).findIndex((linea) => linea.includes(buscado));
  return indice === -1 ? 1 : indice + 1;
}

const esTextoNoVacio = (valor) => typeof valor === "string" && valor.trim() !== "";
const esObjeto = (valor) => typeof valor === "object" && valor !== null && !Array.isArray(valor);

/**
 * Los códigos que un invariante conoce y puede nombrar: los del guardián, los de los verificadores del
 * mecanismo, los de la vigilancia de la versión anterior (`no-debilitar.cjs`) y los del control de deuda técnica.
 */
function codigosConocidos(codigosDeFalla) {
  return new Set([
    ...codigosDeFalla,
    ...CODIGOS_DE_MECANISMO,
    ...CODIGOS_DE_VIGILANCIA,
    ...CODIGOS_DE_DEUDA,
  ]);
}

/**
 * Comprueba los meta-invariantes M1, M2 y M5 (y la forma del catálogo) sobre una matriz dada. Puro:
 * recibe la matriz, los códigos de falla del guardián, los ids de mutación que tienen aplicador y,
 * opcionalmente, el texto del índice `invariantes.cjs` para ubicar cada problema en la línea de su invariante. Devuelve problemas
 * `{ codigo, archivo, linea, motivo, correccion }`; vacío = la matriz está completa y conectada.
 *
 * @param {{ invariantes: readonly object[], codigosDeFalla: readonly string[],
 *   idsConAplicador: Iterable<string>, texto?: string }} datos
 */
function comprobarMatriz({ invariantes, codigosDeFalla, idsConAplicador, texto = "" }) {
  const problemas = [];
  const nuevo = (codigo, buscado, motivo, correccion) =>
    problemas.push({
      codigo,
      archivo: ARCHIVO_DE_LA_MATRIZ,
      linea: lineaDe(texto, buscado),
      motivo,
      correccion,
    });
  const conAplicador = new Set(idsConAplicador);
  const conocidos = codigosConocidos(codigosDeFalla);
  const idsVistos = new Set();
  const todas = [];

  for (const id of IDS_DE_INVARIANTES) {
    if (!invariantes.some((i) => i.id === id)) {
      nuevo(
        "matriz-invariante-ausente",
        "const INVARIANTES",
        `Falta el invariante ${id} en la matriz.`,
        "Restituí el invariante: la matriz tiene que cubrir I1 a I12.",
      );
    }
  }
  for (const invariante of invariantes) {
    const donde = `id: "${invariante.id}",`;
    const defectos = [];
    if (!esTextoNoVacio(invariante.id)) defectos.push("falta el id");
    if (!esTextoNoVacio(invariante.enunciado)) defectos.push("falta el enunciado");
    for (const clave of CLAVES_DE_ELEMENTOS) {
      const lista = invariante.elementos?.[clave];
      if (!Array.isArray(lista) || lista.length === 0 || !lista.every(esTextoNoVacio)) {
        defectos.push(`«elementos.${clave}» tiene que ser una lista de textos no vacía`);
      }
    }
    if (!Array.isArray(invariante.codigosDeFalla) || invariante.codigosDeFalla.length === 0) {
      defectos.push("«codigosDeFalla» está vacío");
    }
    if (!Array.isArray(invariante.mutaciones) || invariante.mutaciones.length === 0) {
      defectos.push("no tiene mutaciones");
    }
    if (defectos.length > 0) {
      nuevo(
        "matriz-invariante-mal-formado",
        donde,
        `El invariante ${String(invariante.id)} está mal formado: ${defectos.join("; ")}.`,
        "Completá el invariante con enunciado, elementos, códigos de falla y mutaciones.",
      );
      continue;
    }
    for (const codigo of invariante.codigosDeFalla) {
      if (!conocidos.has(codigo)) {
        nuevo(
          "matriz-codigo-desconocido",
          donde,
          `${invariante.id} nombra el código «${codigo}», que no existe en el guardián ni en los verificadores.`,
          "Corregí el código o sumalo a codigos.cjs / verificar-mecanismo.cjs.",
        );
      }
    }
    for (const mutacion of invariante.mutaciones) {
      todas.push({ invariante, mutacion });
      const defectosDeLaMutacion = [];
      if (!esTextoNoVacio(mutacion.id)) defectosDeLaMutacion.push("falta el id");
      if (!TIPOS_DE_MUTACION.includes(mutacion.tipo)) defectosDeLaMutacion.push("tipo inválido");
      if (mutacion.noAplica === undefined) {
        if (!esTextoNoVacio(mutacion.descripcion))
          defectosDeLaMutacion.push("falta la descripción");
        if (!OBJETIVOS.includes(mutacion.objetivo)) defectosDeLaMutacion.push("objetivo inválido");
        const esperado = mutacion.esperado;
        if (!esObjeto(esperado)) {
          defectosDeLaMutacion.push("falta «esperado»");
        } else if (esperado.pasa === true) {
          if (esperado.codigo !== undefined)
            defectosDeLaMutacion.push("«pasa» y «codigo» a la vez");
        } else if (!esTextoNoVacio(esperado.codigo)) {
          defectosDeLaMutacion.push("«esperado.codigo» falta");
        } else if (
          mutacion.pendiente === undefined &&
          !invariante.codigosDeFalla.includes(esperado.codigo)
        ) {
          defectosDeLaMutacion.push(
            `«esperado.codigo» («${esperado.codigo}») no está en los códigos del invariante`,
          );
        }
        if (mutacion.pendiente !== undefined && !esTextoNoVacio(mutacion.pendiente)) {
          defectosDeLaMutacion.push("«pendiente» sin motivo");
        }
      } else {
        if (mutacion.esperado !== undefined || mutacion.pendiente !== undefined) {
          defectosDeLaMutacion.push("«noAplica» junto con «esperado» o «pendiente»");
        }
        if (
          !esTextoNoVacio(mutacion.noAplica) ||
          mutacion.noAplica.trim().length < LARGO_MINIMO_DEL_MOTIVO
        ) {
          nuevo(
            "matriz-noaplica-sin-motivo",
            donde,
            `${invariante.id}: la mutación «${String(mutacion.id)}» (${String(mutacion.tipo)}) dice «noAplica» sin un motivo escrito.`,
            "Escribí por qué ese tipo de mutación no tiene sentido para el invariante, o definí la mutación.",
          );
        }
      }
      if (defectosDeLaMutacion.length > 0) {
        nuevo(
          "matriz-mutacion-mal-formada",
          donde,
          `${invariante.id}: la mutación «${String(mutacion.id)}» está mal formada: ${defectosDeLaMutacion.join("; ")}.`,
          "Completá la mutación con id, tipo, objetivo, descripción y esperado.",
        );
      }
    }
    // M2: mutaciones de cada tipo, o un noAplica escrito para ese tipo.
    for (const tipo of TIPOS_DE_MUTACION) {
      if (!invariante.mutaciones.some((m) => m.tipo === tipo)) {
        nuevo(
          "matriz-invariante-sin-tipos",
          donde,
          `${invariante.id} no tiene mutaciones de tipo ${tipo} ni un noAplica escrito para ese tipo.`,
          `Agregá una mutación de tipo ${tipo} o un noAplica con motivo.`,
        );
      }
    }
  }
  // M5: ids únicos y un aplicador por mutación.
  for (const { invariante, mutacion } of todas) {
    if (esTextoNoVacio(mutacion.id)) {
      if (idsVistos.has(mutacion.id)) {
        nuevo(
          "matriz-id-repetido",
          `id: "${invariante.id}",`,
          `${invariante.id}: el id de mutación «${mutacion.id}» está repetido.`,
          "Cada mutación lleva un id propio: es la clave de su aplicador.",
        );
      }
      idsVistos.add(mutacion.id);
      if (mutacion.noAplica === undefined && !conAplicador.has(mutacion.id)) {
        nuevo(
          "matriz-mutacion-sin-aplicador",
          `id: "${invariante.id}",`,
          `${invariante.id}: la mutación «${mutacion.id}» está declarada y no tiene aplicador en las pruebas.`,
          "Escribí su aplicador en guardian-matriz-apoyo.ts: una mutación sin aplicador no prueba nada.",
        );
      }
    }
  }
  for (const id of conAplicador) {
    if (!todas.some(({ mutacion }) => mutacion.id === id && mutacion.noAplica === undefined)) {
      nuevo(
        "matriz-aplicador-huerfano",
        "const INVARIANTES",
        `Hay un aplicador para «${id}» y el catálogo no declara esa mutación.`,
        "Declaralo en el catálogo o borrá el aplicador.",
      );
    }
  }
  // M1: cada código de falla (del guardián y de los verificadores del mecanismo), en ≥ 1 invariante y
  // con ≥ 1 mutación que lo espere.
  for (const codigo of conocidos) {
    if (!invariantes.some((i) => (i.codigosDeFalla ?? []).includes(codigo))) {
      nuevo(
        "matriz-codigo-sin-invariante",
        "const INVARIANTES",
        `El código de falla «${codigo}» no pertenece a ningún invariante.`,
        "Asignalo a un invariante (y agregá la mutación que lo prueba): un chequeo sin invariante no se protege.",
      );
    } else if (
      !todas.some(
        ({ mutacion }) => mutacion.noAplica === undefined && mutacion.esperado?.codigo === codigo,
      )
    ) {
      nuevo(
        "matriz-codigo-sin-mutacion",
        "const INVARIANTES",
        `Ninguna mutación espera el código de falla «${codigo}»: nada prueba que el guardián lo emita.`,
        "Agregá la mutación que lo provoca al invariante que lo protege.",
      );
    }
  }
  return problemas;
}

module.exports = { comprobarMatriz };
