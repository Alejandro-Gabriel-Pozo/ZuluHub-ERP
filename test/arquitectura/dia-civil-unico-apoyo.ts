import ts from "typescript";

/**
 * Analizador de «el día civil y la zona de Argentina se escriben una vez» (CLAUDE.md «Una regla, un lugar»). Las dueñas son
 * `src/primitivas/tiempo/fecha-civil-hasta-hoy.ts` (`ZONA_DE_ARGENTINA`, `hoyEnArgentina`) e `instante-en-argentina.ts`
 * (`instanteIsoEnArgentina`, `diaEnArgentina`, `inicioDelDiaEnArgentina`, `finDelDiaEnArgentina`). Se cuenta, por archivo de código (no pruebas):
 *  - un texto (literal o parte de una plantilla) con el desfase `-03:00` o con la zona `America/Argentina/Buenos_Aires`;
 *  - la resta del desfase a mano: una expresión `3 * 60 * 60 * 1000` o `3 * 3600 * 1000` o `3 * 3_600_000`.
 * Un literal de expresión regular que PARSEA un texto con `-03:00` no es un texto: no cuenta. Lo que NO ve: el desfase armado en partes
 * (`"-" + "03:00"`), una resta de `10_800_000` o de `180 * 60_000`, y la zona dentro de un texto de SQL escrito en un archivo `.sql`.
 */
const DUENAS_DEL_DIA_CIVIL: readonly string[] = [
  "src/primitivas/tiempo/fecha-civil-hasta-hoy.ts",
  "src/primitivas/tiempo/instante-en-argentina.ts",
];

const DESFASE = "-03:00";
const ZONA = "America/Argentina/Buenos_Aires";
const OFFSET_A_MANO = /^3\*(?:60\*60\*1000|3600\*1000|3_?600_?000)$/;

export function escrituraAMano(ruta: string, texto: string): number {
  if (DUENAS_DEL_DIA_CIVIL.includes(ruta)) return 0;
  const fuente = ts.createSourceFile(ruta, texto, ts.ScriptTarget.Latest, true);
  let cuenta = 0;
  const visitar = (nodo: ts.Node): void => {
    if (
      ts.isStringLiteral(nodo) ||
      ts.isNoSubstitutionTemplateLiteral(nodo) ||
      ts.isTemplateHead(nodo) ||
      ts.isTemplateMiddle(nodo) ||
      ts.isTemplateTail(nodo)
    ) {
      if (nodo.text.includes(DESFASE) || nodo.text.includes(ZONA)) cuenta += 1;
    } else if (
      ts.isBinaryExpression(nodo) &&
      nodo.operatorToken.kind === ts.SyntaxKind.AsteriskToken
    ) {
      // Solo la expresión más externa de una cadena de productos: `3 * 60 * 60 * 1000` es ((3*60)*60)*1000.
      if (!(
        ts.isBinaryExpression(nodo.parent) &&
        nodo.parent.operatorToken.kind === ts.SyntaxKind.AsteriskToken
      )) {
        if (OFFSET_A_MANO.test(nodo.getText(fuente).replace(/\s+/g, ""))) cuenta += 1;
      }
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return cuenta;
}

/** Problemas: cada archivo que escribe a mano más de lo que su presupuesto declara (`0` si no figura). Un presupuesto que ya no se usa también falla: solo baja. */
export function problemasDelDiaCivil(
  archivos: ReadonlyMap<string, string>,
  presupuesto: Readonly<Record<string, number>>,
): string[] {
  const problemas: string[] = [];
  for (const [ruta, texto] of archivos) {
    const hay = escrituraAMano(ruta, texto);
    const permitido = presupuesto[ruta] ?? 0;
    if (hay > permitido) {
      problemas.push(
        `${ruta}: escribe a mano el desfase o la zona de Argentina ${hay} vez/veces (presupuesto ${permitido}); usá las primitivas de src/primitivas/tiempo`,
      );
    } else if (hay < permitido) {
      problemas.push(`${ruta}: el presupuesto es ${permitido} y hoy hay ${hay}; bajalo en el test`);
    }
  }
  for (const ruta of Object.keys(presupuesto)) {
    if (!archivos.has(ruta)) problemas.push(`${ruta}: figura en el presupuesto y ya no existe`);
  }
  return problemas.sort();
}
