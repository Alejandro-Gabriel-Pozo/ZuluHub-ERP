/**
 * Comando del ensayo (`npm run ensayar-migraciones`, lo usa `probar-restauracion-de-cliente.yml`): ver `ensayo-de-migraciones.ts`. Imprime el informe PÚBLICO y escribe el PRIVADO en
 * `PEDERNAL_ENSAYO_INFORME` para que el workflow lo cifre. Ningún error se imprime con su pila ni con su texto completo.
 */
import { appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { VARIABLE_DE_LA_CADENA } from "./ejecutar-migracion.ts";
import { ErrorDeEnsayo, ensayarMigraciones } from "./ensayo-de-migraciones.ts";

const informe = process.env["PEDERNAL_ENSAYO_INFORME"] ?? "";
const superusuario = process.env["PEDERNAL_ENSAYO_SUPERUSUARIO"] ?? "";
const dueno = process.env[VARIABLE_DE_LA_CADENA] ?? "";
const raiz = join(import.meta.dirname, "..");

try {
  if (informe === "") throw new ErrorDeEnsayo("falta PEDERNAL_ENSAYO_INFORME");
  const resultado = await ensayarMigraciones({
    urlDelSuperusuario: superusuario,
    urlDelDueno: dueno,
    carpeta: join(raiz, "migraciones"),
    carpetaDeChequeos: join(raiz, "arquitectura", "operaciones", "chequeos-de-ensayo"),
  });
  await writeFile(informe, `${JSON.stringify(resultado.privado, null, 2)}\n`);
  const texto = resultado.publico.join("\n");
  console.log(texto);
  const resumen = process.env["GITHUB_STEP_SUMMARY"];
  if (resumen !== undefined && resumen !== "") {
    await appendFile(resumen, `\`\`\`\n${texto}\n\`\`\`\n`);
  }
  process.exitCode = resultado.ok ? 0 : 1;
} catch (falla) {
  console.error(
    falla instanceof ErrorDeEnsayo
      ? `ENSAYO: FALLA. ${falla.message}.`
      : "ENSAYO: FALLA por un error inesperado (no se imprime: puede traer datos).",
  );
  process.exitCode = 1;
}
