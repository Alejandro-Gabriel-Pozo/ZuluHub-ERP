/** Lectura de retiros, evasiones, constantes, `package.json` y deuda. Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { ARCHIVOS, esObjeto, esTexto, listaOVacia } = require("./comun.cjs");

/** `retiros.json`: sin archivo es una lista vacía; JSON inválido o que no es una lista es un error. */
function leerRetiros(texto) {
  if (texto === null) return { valor: [] };
  try {
    const dato = JSON.parse(texto);
    return Array.isArray(dato) ? { valor: dato } : { error: "no es una lista" };
  } catch (error) {
    return { error: `no es JSON válido (${error.message})` };
  }
}

/**
 * Qué estado es más estricto que otro en la batería de evasión: `exigido` (el cambio se bloquea) por encima de
 * `brecha-abierta` (pasa, con plazo corto) y de `riesgo-aceptado` (pasa, con plazo largo). Lo que no es
 * ninguno de los tres (un caso externo, un valor roto) vale 0: pasar de un estado conocido a uno así es
 * degradar.
 */
const RIGOR_DE_ESTADO = new Map([
  ["exigido", 3],
  ["brecha-abierta", 2],
  ["riesgo-aceptado", 1],
]);

/** La clave del JSON con la fecha límite de cada estado que la tiene. */
const CAMPO_DE_LIMITE = new Map([
  ["brecha-abierta", "vence"],
  ["riesgo-aceptado", "revisar"],
]);

/** Lo que la vigilancia compara de un caso del catálogo de evasión (`indice` y `archivo` ubican el caso en el PR). */
function resumirCaso(caso, indice, archivo) {
  const c = esObjeto(caso) ? caso : {};
  const campoDeLimite = CAMPO_DE_LIMITE.get(c.estado);
  const limite = campoDeLimite === undefined ? undefined : c[campoDeLimite];
  return {
    id: esTexto(c.id) ? c.id : null,
    via: typeof c.via === "string" ? c.via : null,
    // Con las claves ordenadas: reordenar el JSON no es cambiar lo que el caso espera.
    esperado: JSON.stringify(
      c.esperado ?? null,
      esObjeto(c.esperado) ? Object.keys(c.esperado).sort() : null,
    ),
    estado: typeof c.estado === "string" ? c.estado : null,
    limite: typeof limite === "string" ? limite : null,
    indice,
    archivo,
  };
}

/**
 * Los casos de la batería de evasión: `evasiones.json` y `evasiones-github.json`, uno detrás del otro. Sin
 * el catálogo es `{ ausente: true }`; sin el de los casos externos sigue valiendo el catálogo; si alguno no
 * es una lista JSON, `{ error }` con el archivo.
 */
function leerEvasiones(textoDelCatalogo, textoDeLosExternos) {
  if (textoDelCatalogo === null) return { ausente: true };
  const casos = [];
  for (const [archivo, texto] of [
    [ARCHIVOS.evasiones, textoDelCatalogo],
    [ARCHIVOS.evasionesExternas, textoDeLosExternos],
  ]) {
    if (texto === null) continue;
    try {
      const dato = JSON.parse(texto);
      if (!Array.isArray(dato)) return { error: `${archivo} no es una lista` };
      casos.push(...dato.map((caso, indice) => resumirCaso(caso, indice, archivo)));
    } catch (error) {
      return { error: `${archivo} no es JSON válido (${error.message})` };
    }
  }
  return { valor: casos };
}

/** Lee `const NOMBRE = <entero>;` de un módulo como texto (no se ejecuta): valor y línea. */
function leerConstante(texto, nombre) {
  if (texto === null) return { ausente: true };
  const lineas = texto.split(/\r\n|\n/);
  const patron = new RegExp(`^const ${nombre} = (\\d+);\\s*(?://.*)?$`);
  for (const [i, linea] of lineas.entries()) {
    const encontrada = patron.exec(linea);
    if (encontrada !== null) return { valor: Number(encontrada[1]), linea: i + 1 };
  }
  return { error: `no hay una línea «const ${nombre} = <entero>;»` };
}

/** `package.json`: solo los tres scripts que se vigilan. */
function leerPaquete(texto) {
  if (texto === null) return { ausente: true };
  try {
    const dato = JSON.parse(texto);
    const scripts = esObjeto(dato) && esObjeto(dato.scripts) ? dato.scripts : {};
    return {
      valor: {
        arquitectura: scripts.arquitectura,
        guardian: scripts.guardian,
        deuda: scripts.deuda,
      },
    };
  } catch (error) {
    return { error: `no es JSON válido (${error.message})` };
  }
}

/** Lo que la vigilancia compara de una entrada del registro de deuda. */
function resumirEntradaDeDeuda(entrada, indice) {
  const e = esObjeto(entrada) ? entrada : {};
  return {
    id: esTexto(e.id) ? e.id : null,
    tipo: typeof e.tipo === "string" ? e.tipo : null,
    archivos: listaOVacia(e.archivos).map(String),
    verificacion:
      esObjeto(e.verificacion) && esTexto(e.verificacion.contiene) ? e.verificacion.contiene : null,
    indice,
  };
}

/**
 * La deuda técnica: el registro (lista de entradas) y la configuración (`topeDeExcepciones`,
 * `bloqueaDeudaEnArchivoTocado`). Sin ninguno de los dos archivos es `{ ausente: true }`; si falta solo uno o
 * alguno no es lo que debe ser, `{ error }`.
 */
function leerDeuda(textoDelRegistro, textoDeLaConfiguracion) {
  if (textoDelRegistro === null && textoDeLaConfiguracion === null) return { ausente: true };
  try {
    const entradas = JSON.parse(textoDelRegistro ?? "null");
    const configuracion = JSON.parse(textoDeLaConfiguracion ?? "null");
    if (!Array.isArray(entradas)) return { error: "el registro no es una lista" };
    if (!esObjeto(configuracion)) return { error: "la configuración no es un objeto" };
    return {
      valor: {
        entradas: entradas.map(resumirEntradaDeDeuda),
        tope: configuracion.topeDeExcepciones,
        bloquea: configuracion.bloqueaDeudaEnArchivoTocado,
        topeDeLineas: configuracion.topeDeLineasPorArchivo,
        // una por exclusión, en su posición (`null` si no es un { ruta } legible)
        excluidos: listaOVacia(configuracion.excluidosDelTope).map((e) =>
          esObjeto(e) && esTexto(e.ruta) ? e.ruta : null,
        ),
      },
    };
  } catch (error) {
    return { error: `no es JSON válido (${error.message})` };
  }
}

// ---------------------------------------------------------------------------------------------
// Carga del código del árbol en un proceso hijo (devuelve solo datos).
// ---------------------------------------------------------------------------------------------

module.exports = {
  leerRetiros,
  RIGOR_DE_ESTADO,
  CAMPO_DE_LIMITE,
  leerEvasiones,
  leerConstante,
  leerPaquete,
  leerDeuda,
};
