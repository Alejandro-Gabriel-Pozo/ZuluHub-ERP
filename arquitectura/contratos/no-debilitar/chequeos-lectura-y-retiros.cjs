/** Chequeo de lectura y chequeo (a). Parte de la vigilancia de la versión anterior (ver `../no-debilitar.cjs`). */
const { enArchivo, enJson, enTexto } = require("../ubicacion.cjs");
const { ARCHIVOS, CAMPOS_DE_RETIRO, esObjeto, esTexto, tiene, hallazgo } = require("./comun.cjs");

/**
 * Qué archivo corresponde a cada sección de la instantánea, dónde ubicar un problema de lectura (`texto`:
 * la primera línea que lo contiene; sin él, la línea 1) y si la base la necesita para comparar.
 */
const SECCIONES = Object.freeze([
  { nombre: "registro", archivo: ARCHIVOS.registro, enBase: true },
  { nombre: "codigos", archivo: ARCHIVOS.codigos, enBase: true },
  { nombre: "clases", archivo: ARCHIVOS.clasificacion, enBase: true },
  { nombre: "retiros", archivo: ARCHIVOS.retiros, enBase: true },
  { nombre: "plazo", archivo: ARCHIVOS.excepciones, enBase: true, texto: "PLAZO_MAXIMO_DIAS" },
  { nombre: "aviso", archivo: ARCHIVOS.excepciones, enBase: true, texto: "DIAS_DE_AVISO" },
  { nombre: "gate", archivo: ARCHIVOS.evaluarGate, enBase: false },
  { nombre: "ci", archivo: ARCHIVOS.ci, enBase: false },
  { nombre: "paquete", archivo: ARCHIVOS.paquete, enBase: false },
  // La matriz de invariantes puede no existir (todavía): "ausente" no es ilegible, lo decide el chequeo (h).
  { nombre: "invariantes", archivo: ARCHIVOS.invariantes, enBase: true, puedeFaltar: true },
  // La batería de evasión puede no existir en la base (todavía): lo decide el chequeo (i).
  { nombre: "evasiones", archivo: ARCHIVOS.evasiones, enBase: true, puedeFaltar: true },
  // La deuda técnica puede no existir en la base (todavía); si la base la tiene, el PR no puede quitarla.
  {
    nombre: "deuda",
    archivo: ARCHIVOS.deudaRegistro,
    enBase: true,
    puedeFaltar: true,
    soloSiLaBaseNoLaTiene: true,
  },
]);

function esFechaValida(texto) {
  // Sin anclas: lo que sobre antes o después de la fecha hace que el texto no coincida con su ISO, abajo.
  const partes = /(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  if (partes === null) return false;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  // Si el calendario la corrigió (30 de febrero, mes 13, año de dos dígitos), ya no es el mismo texto.
  return new Date(Date.UTC(anio, mes - 1, dia)).toISOString().slice(0, 10) === texto;
}

const motivoDeSeccion = (seccion) =>
  seccion.ausente === true ? "el archivo no existe" : String(seccion.error);

/**
 * Lo que no se pudo leer es una falla, no un «pasa»: del PR (`arbol-ilegible`) y de la base
 * (`base-ilegible`, solo de lo que hace falta para comparar). Las secciones ilegibles se saltean en los
 * demás chequeos, así cada problema se reporta una vez.
 */
function chequearLectura(base, pr) {
  const hallazgos = [];
  for (const { nombre, archivo, enBase, texto, puedeFaltar, soloSiLaBaseNoLaTiene } of SECCIONES) {
    const donde = texto === undefined ? enArchivo() : enTexto(texto);
    const delPr = pr[nombre] ?? { error: "no se leyó" };
    const deLaBase = base[nombre] ?? { error: "no se leyó" };
    // Que el PR no tenga la sección es esperable si puede faltar; salvo que la base la tenga y no se pueda quitar.
    const faltaPermitida =
      puedeFaltar === true && (soloSiLaBaseNoLaTiene !== true || !tiene(deLaBase));
    if (!tiene(delPr) && !(faltaPermitida && delPr.ausente === true)) {
      hallazgos.push(
        hallazgo(
          "arbol-ilegible",
          archivo,
          `No se pudo leer «${nombre}» del árbol del PR: ${motivoDeSeccion(delPr)}. Sin eso no se puede comprobar que no se debilitó nada.`,
          "Dejá el archivo legible y con la forma de siempre, o corregí el error que muestra el motivo.",
          { donde },
        ),
      );
    }
    if (enBase && !tiene(deLaBase) && !(puedeFaltar === true && deLaBase.ausente === true)) {
      hallazgos.push(
        hallazgo(
          "base-ilegible",
          archivo,
          `No se pudo leer «${nombre}» de la base: ${motivoDeSeccion(deLaBase)}. No hay con qué comparar el PR.`,
          "Corregí la base (rama principal) o ejecutá este verificador desde una base sana.",
          { donde },
        ),
      );
    }
  }
  return hallazgos;
}

/** (a) Contratos retirados, retiros válidos y retiros permanentes. */
function chequearRetiros(base, pr, { ahora }) {
  if (!tiene(base.registro) || !tiene(pr.registro) || !tiene(pr.retiros) || !tiene(base.retiros)) {
    return [];
  }
  const hoy = ahora.toISOString().slice(0, 10);
  const hallazgos = [];
  const enElPr = new Set(pr.registro.valor.map((c) => c.id));
  const retirosDelPr = pr.retiros.valor;
  const idsDeRetiros = new Set(retirosDelPr.map((r) => (esObjeto(r) ? r.id : undefined)));

  const idsVistos = new Set();
  retirosDelPr.forEach((retiro, indice) => {
    const problema = (campo, motivo) =>
      hallazgos.push(
        hallazgo(
          "retiro-invalido",
          ARCHIVOS.retiros,
          `La entrada ${indice + 1} de retiros.json ${motivo}.`,
          "Cada retiro lleva exactamente: id, motivo, responsable, aprobadoPor y creada (AAAA-MM-DD, no futura).",
          { donde: enJson(...(campo === undefined ? [indice] : [indice, campo])) },
        ),
      );
    if (!esObjeto(retiro)) return problema(undefined, "no es un objeto");
    for (const clave of Object.keys(retiro)) {
      if (!CAMPOS_DE_RETIRO.includes(clave)) {
        problema(clave, `trae «${clave}», que no es un campo permitido`);
      }
    }
    for (const campo of CAMPOS_DE_RETIRO) {
      if (!esTexto(retiro[campo])) problema(campo, `no tiene «${campo}» (falta o está vacío)`);
    }
    if (esTexto(retiro.creada)) {
      if (!esFechaValida(retiro.creada)) {
        problema(
          "creada",
          `tiene «creada» («${retiro.creada}») que no es una fecha AAAA-MM-DD real`,
        );
      } else if (retiro.creada > hoy) {
        problema("creada", `tiene «creada» (${retiro.creada}) posterior a hoy (${hoy})`);
      }
    }
    if (esTexto(retiro.id)) {
      if (idsVistos.has(retiro.id)) problema("id", `repite el id «${retiro.id}»`);
      idsVistos.add(retiro.id);
    }
  });

  for (const contrato of base.registro.valor) {
    if (contrato.id === null || enElPr.has(contrato.id)) continue;
    if (!idsDeRetiros.has(contrato.id)) {
      hallazgos.push(
        hallazgo(
          "retiro-sin-registro",
          ARCHIVOS.registro,
          `El contrato «${contrato.id}» estaba en el registro de la base y ya no está, y no hay un retiro registrado: sería quitar un contrato en silencio.`,
          "Si el retiro es una decisión, agregá a retiros.json { id, motivo, responsable, aprobadoPor, creada }; si no, devolvé el contrato.",
          { contrato: contrato.id, donde: enTexto("module.exports") },
        ),
      );
    }
  }
  for (const retiro of base.retiros.valor) {
    const id = esObjeto(retiro) ? retiro.id : undefined;
    if (esTexto(id) && !idsDeRetiros.has(id)) {
      hallazgos.push(
        hallazgo(
          "retiro-borrado",
          ARCHIVOS.retiros,
          `El retiro de «${id}», que registraba la base, ya no está: retiros.json es un registro histórico y una entrada no se borra.`,
          "Devolvé la entrada a retiros.json.",
          { contrato: id, donde: enArchivo() },
        ),
      );
    }
  }
  return hallazgos;
}

module.exports = {
  chequearLectura,
  chequearRetiros,
};
