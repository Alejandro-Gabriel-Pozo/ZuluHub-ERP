/**
 * ORÁCULO de la selección (PR3 del arnés de selección, dueño, 16/12/2026): con los planes que `correr-oraculo.cjs` calculó sobre pull requests YA mergeados (el actual, A, y los alternativos: por símbolo estricto y fino, sin aristas de
 * tipo puro, y fino más tipo) y las fallas de mutación que esos PR tuvieron de verdad en su CI, responde: ¿cuántos grupos habría salteado cada alternativa y habría perdido alguna falla real? Solo MIDE: nada se activa.
 *
 * Previene: activar un recorte del plan (la selección fina o el plan sin aristas de tipo) sin haber comprobado contra la historia que no se saltea un grupo que SÍ falló. Una alternativa que suma un grupo que el plan actual no tiene es un
 * error de cálculo (los alternativos solo pueden quitar aristas); una falla real cuyo grupo la alternativa no corre es una PÉRDIDA: cualquier caso es un hallazgo.
 * Chequeo: `test/arquitectura/oraculo-de-seleccion.test.ts` (una violación inyectada por caso).
 */

/** Los planes alternativos que se comparan contra el actual. */
const ALTERNATIVAS = Object.freeze(["estricto", "fino", "tipo", "finoYTipo"]);

const redondear = (minutos) => Math.round(minutos * 10) / 10;

/**
 * Compara los planes de UNA corrida (un PR en su estado final o una corrida con fallas) y mira si pierde alguna de las fallas.
 *
 * @param {{ actual: readonly string[], minutos: Readonly<Record<string, number>> } & Record<string, readonly string[]>} planes
 * @param {readonly string[]} fallas grupos que fallaron de verdad en esa corrida
 */
function compararPlanes(planes, fallas) {
  const actual = new Set(planes.actual);
  const porAlternativa = {};
  for (const clave of ALTERNATIVAS) {
    const elegidos = new Set(planes[clave] ?? []);
    const saltados = planes.actual.filter((g) => !elegidos.has(g));
    porAlternativa[clave] = {
      saltados,
      minutosSaltados: redondear(saltados.reduce((suma, g) => suma + (planes.minutos[g] ?? 0), 0)),
      deMas: [...elegidos].filter((g) => !actual.has(g)),
      perdidas: fallas.filter((g) => actual.has(g) && !elegidos.has(g)),
    };
  }
  return { porAlternativa, fallasFueraDelPlanActual: fallas.filter((g) => !actual.has(g)) };
}

/**
 * Junta los registros de `correr-oraculo.cjs` en un resumen.
 *
 * @param {readonly { numero: number, sha: string, error?: string, final?: object, corridasIlegibles?: number, corridas?: readonly { sha: string, fallas: readonly string[], planes?: object }[] }[]} registros
 */
function resumir(registros) {
  const resumen = {
    pullRequests: registros.length,
    conError: registros
      .filter((r) => r.error !== undefined || r.final === undefined)
      .map((r) => r.numero),
    planCompleto: 0,
    corridasConFalla: 0,
    corridasIlegibles: registros.reduce((suma, r) => suma + (r.corridasIlegibles ?? 0), 0),
    corridasSinPlanes: [],
    fallasReales: 0,
    fallasFueraDelPlanActual: [],
    porAlternativa: Object.fromEntries(
      ALTERNATIVAS.map((c) => [
        c,
        { prConSaltos: 0, gruposSaltados: 0, minutosSaltados: 0, deMas: [], perdidas: [] },
      ]),
    ),
  };
  const sumar = (comparacion, origen) => {
    for (const clave of ALTERNATIVAS) {
      const dato = comparacion.porAlternativa[clave];
      const destino = resumen.porAlternativa[clave];
      if (origen.final) {
        destino.gruposSaltados += dato.saltados.length;
        destino.minutosSaltados = redondear(destino.minutosSaltados + dato.minutosSaltados);
        if (dato.saltados.length > 0) destino.prConSaltos += 1;
      }
      for (const g of dato.deMas)
        destino.deMas.push({ numero: origen.numero, sha: origen.sha, grupo: g });
      for (const g of dato.perdidas)
        destino.perdidas.push({ numero: origen.numero, sha: origen.sha, grupo: g });
    }
  };
  for (const registro of registros) {
    if (registro.final === undefined) continue;
    if (registro.final.completo) resumen.planCompleto += 1;
    sumar(compararPlanes(registro.final, []), { ...registro, final: true });
    for (const corrida of registro.corridas ?? []) {
      resumen.corridasConFalla += 1;
      resumen.fallasReales += corrida.fallas.length;
      if (corrida.planes === undefined) {
        resumen.corridasSinPlanes.push({
          numero: registro.numero,
          sha: corrida.sha,
          fallas: corrida.fallas,
        });
        continue;
      }
      const comparacion = compararPlanes(corrida.planes, corrida.fallas);
      sumar(comparacion, { numero: registro.numero, sha: corrida.sha, final: false });
      for (const g of comparacion.fallasFueraDelPlanActual) {
        resumen.fallasFueraDelPlanActual.push({
          numero: registro.numero,
          sha: corrida.sha,
          grupo: g,
        });
      }
    }
  }
  return resumen;
}

/** El resumen como texto (Markdown). */
function redactar(resumen) {
  const lineas = [
    `Pull requests repasados: ${resumen.pullRequests} (${resumen.conError.length} con error de cálculo${resumen.conError.length > 0 ? `: #${resumen.conError.join(", #")}` : ""}; ${resumen.planCompleto} con plan completo).`,
    `Corridas de CI con alguna falla real de mutación: ${resumen.corridasConFalla} (${resumen.fallasReales} falla(s) de grupo)${resumen.corridasSinPlanes.length > 0 ? `; ${resumen.corridasSinPlanes.length} sin poder recalcular el plan` : ""}${resumen.corridasIlegibles > 0 ? `; ${resumen.corridasIlegibles} corrida(s) que la API de GitHub no devolvió` : ""}.`,
    "",
    "| Plan | PR con grupos salteados | Grupos salteados | Minutos declarados salteados | Grupos de más (error) | Fallas reales perdidas |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const clave of ALTERNATIVAS) {
    const d = resumen.porAlternativa[clave];
    lineas.push(
      `| ${clave} | ${d.prConSaltos} | ${d.gruposSaltados} | ${d.minutosSaltados} | ${d.deMas.length} | ${d.perdidas.length} |`,
    );
  }
  for (const clave of ALTERNATIVAS) {
    for (const p of resumen.porAlternativa[clave].perdidas)
      lineas.push(`- PÉRDIDA (${clave}): #${p.numero} ${p.sha.slice(0, 8)}: «${p.grupo}»`);
    for (const p of resumen.porAlternativa[clave].deMas)
      lineas.push(`- DE MÁS (${clave}): #${p.numero} ${p.sha.slice(0, 8)}: «${p.grupo}»`);
  }
  for (const p of resumen.fallasFueraDelPlanActual)
    lineas.push(`- falla fuera del plan actual: #${p.numero} ${p.sha.slice(0, 8)}: «${p.grupo}»`);
  return lineas.join("\n");
}

module.exports = { ALTERNATIVAS, compararPlanes, resumir, redactar };
