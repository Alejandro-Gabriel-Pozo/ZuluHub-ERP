import { createRequire } from "node:module";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const require = createRequire(import.meta.url);
const { fragmentoDeLaCorrida } = require("./arquitectura/fragmento-de-pruebas.cjs") as {
  fragmentoDeLaCorrida: (valor: string | undefined) => string | undefined;
};
// El fragmento de la suite que corre este proceso (`indice/total`; el CI corre `pruebas` en tres fragmentos). Sin la variable, la suite entera. Un valor mal escrito hace fallar la carga.
const fragmento = fragmentoDeLaCorrida(process.env["PEDERNAL_FRAGMENTO"]);

// Dónde está el Chromium. En el CI se instala con `npx playwright install chromium` y Playwright lo
// encuentra solo (la variable no se define). Un entorno que ya trae uno propio apunta acá a su
// ejecutable con `PEDERNAL_NAVEGADOR`. No es un secreto: es una ruta.
const ejecutable = process.env["PEDERNAL_NAVEGADOR"] ?? "";

export default defineConfig({
  test: {
    ...(fragmento === undefined ? {} : { shard: fragmento }),
    projects: [
      {
        // El proyecto de siempre (Node): dominio, arquitectura e integración. Sin cambios.
        test: {
          name: "node",
          include: ["src/**/*.test.ts", "test/**/*.test.ts"],
          environment: "node",
          globalSetup: [
            "./test/integracion/global.ts",
            "./test/integracion/lecturas-de-datos-global.ts",
          ],
          // Tope de 60 s solo para las pruebas de integración (crean bases enteras con la máquina cargada).
          setupFiles: ["./test/integracion/topes.ts"],
        },
      },
      {
        // W2: componentes y patrones en Chromium real (foco, `<dialog>`, contraste con axe). Corre con
        // `npm run test:componentes`; no entra en `npm test` para que las pruebas de Node y la mutación
        // no necesiten navegador.
        test: {
          name: "componentes",
          include: ["apps/web/ui/**/*.test.{ts,tsx}", "apps/plataforma/**/*.test.{ts,tsx}"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              ...(ejecutable === "" ? {} : { launchOptions: { executablePath: ejecutable } }),
            }),
            // Celular (ASUMIDO en el spec de la web, P-8): 390 x 844.
            instances: [{ browser: "chromium", viewport: { width: 390, height: 844 } }],
          },
        },
      },
      {
        // Recorrido de punta a punta: la app REAL construida (`next build` + `next start`) con Chromium y un Postgres
        // real. Corre con `npm run test:recorrido`; no entra en `npm test` (necesita la compilación hecha) ni en la mutación.
        test: {
          name: "recorrido",
          include: ["test/recorrido/**/*.recorrido.ts"],
          environment: "node",
          globalSetup: ["./test/integracion/global.ts"],
          fileParallelism: false,
          testTimeout: 120_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
