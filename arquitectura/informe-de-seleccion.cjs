/**
 * El INFORME de la selección por símbolo (`seleccion-por-simbolo.cjs`): compara el plan actual con el plan por símbolo en cada modo y lo escribe para el log y el resumen del paso. Solo informa: NO cambia qué corre
 * (modo observación, PR2 del arnés de selección, dueño, 15/12/2026). Vive aparte para que ningún archivo pase del tope de 400 líneas. Chequeo: `test/arquitectura/seleccion-por-simbolo.test.ts`.
 */
const { MODOS, analizarElCambio, gruposDeMas } = require("./seleccion-por-simbolo.cjs");

const MAXIMO_DE_GRUPOS_LISTADOS = 20;
const redondear = (minutos) => Math.round(minutos * 10) / 10;

/** Una línea por archivo cambiado: qué se pudo acotar. */
function textoDeLaClasificacion(archivo, resultado) {
  if (resultado.tipo === "entero") return `- ${archivo}: archivo entero (${resultado.razon})`;
  if (resultado.cambios.length === 0)
    return `- ${archivo}: sin cambios en exports ni en el resto (solo forma)`;
  const porClase = new Map();
  for (const { nombre, clase } of resultado.cambios) {
    porClase.set(clase, [...(porClase.get(clase) ?? []), nombre]);
  }
  const partes = [...porClase].map(([clase, nombres]) => `${clase}: ${nombres.join(", ")}`);
  return `- ${archivo}: ${resultado.cambios.length} símbolo(s) (${partes.join("; ")})`;
}

/**
 * El informe de la comparación: plan actual contra el plan por símbolo en cada modo. `h.planificar` es el planificador (se pasa, no se importa) y `h.ahora` el reloj (ms).
 *
 * @returns {{ texto: string, markdown: string, gruposDeMas: Record<string, string[]> }}
 */
function informar({ plan, entrada, modulos, leerTexto, leerBase, h }) {
  if (plan.completo) {
    const linea = `Selección por símbolo: el plan corre todo (${plan.motivo}); no hay nada que comparar.`;
    return { texto: linea, markdown: linea, gruposDeMas: {} };
  }
  const desde = h.ahora();
  const { clasificacion, resultados } = analizarElCambio({
    cambios: entrada.cambios,
    dependencias: entrada.dependencias,
    modulos,
    leerTexto,
    leerBase,
  });
  const minutos = new Map(entrada.grupos.map((g) => [g.grupo, g.minutos ?? 0]));
  const suma = (grupos) =>
    redondear(grupos.reduce((total, g) => total + (minutos.get(g.grupo) ?? 0), 0));
  const actual = suma(plan.grupos);
  const lineas = ["Selección por símbolo (observación; NO cambia qué corre):"];
  for (const [archivo, resultado] of clasificacion)
    lineas.push(textoDeLaClasificacion(archivo, resultado));
  lineas.push(`- plan actual: ${plan.grupos.length} grupo(s), ${actual} min declarados`);
  const sobran = {};
  const seleccionados = {};
  for (const modo of MODOS) {
    const seleccionado = h.planificar({ ...entrada, dependencias: resultados[modo].dependencias });
    seleccionados[modo] = seleccionado;
    const total = suma(seleccionado.grupos);
    lineas.push(
      `- por símbolo (${modo}): ${seleccionado.grupos.length} grupo(s), ${total} min declarados (ahorra ${redondear(actual - total)} min; ${resultados[modo].muertas.size} importador(es) con aristas podadas)`,
    );
    sobran[modo] = gruposDeMas(plan.grupos, seleccionado.grupos);
    if (sobran[modo].length > 0)
      lineas.push(
        `- ROJO (${modo}): grupos que el plan actual no tiene: ${sobran[modo].join(", ")}`,
      );
  }
  const nombresFino = new Set(seleccionados["fino"].grupos.map((g) => g.grupo));
  const saltados = plan.grupos.filter((g) => !nombresFino.has(g.grupo)).map((g) => g.grupo);
  if (saltados.length > 0) {
    const mostrados = saltados.slice(0, MAXIMO_DE_GRUPOS_LISTADOS);
    const resto = saltados.length - mostrados.length;
    lineas.push(
      `- el modo fino no correría: ${mostrados.join(", ")}${resto > 0 ? ` y ${resto} más` : ""}`,
    );
  }
  lineas.push(`- cálculo: ${h.ahora() - desde} ms`);
  const texto = lineas.join("\n");
  return {
    texto,
    markdown: `### Mutación: selección por símbolo\n\n\`\`\`text\n${texto}\n\`\`\``,
    gruposDeMas: sobran,
  };
}

module.exports = { informar, textoDeLaClasificacion };
