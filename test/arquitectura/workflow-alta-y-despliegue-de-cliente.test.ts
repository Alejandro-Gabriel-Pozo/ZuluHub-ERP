import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROYECTOS_DE_VERCEL_DE_CLIENTES } from "../../src/adaptadores/vercel/plan-de-variables";

/**
 * `alta-de-cliente.yml` y `desplegar-cliente.yml`: con la base y el proyecto de Vercel de un CLIENTE y datos personales de por medio. Si alguien quita una de estas propiedades, esta prueba
 * se pone roja. Lee el texto de los archivos (no hay un lector de YAML entre las dependencias); `zizmor` (job «flujos» del CI) revisa el resto. Cada propiedad trae su VIOLACIÓN INYECTADA: una
 * versión rota del archivo que `problemasDe` tiene que marcar con ese código. Previene: un cliente fuera de la lista cerrada, un secreto o una entrada dentro de un `run:`, un login de plataforma
 * que queda abierto, una versión de la CLI que cambia sola o un despliegue al proyecto equivocado.
 */

const LEER = (nombre: string) =>
  readFileSync(join(import.meta.dirname, "../../.github/workflows", nombre), "utf8");
const ALTA = LEER("alta-de-cliente.yml");
const DESPLIEGUE = LEER("desplegar-cliente.yml");
const REEMISION = LEER("reemitir-invitacion-de-cliente.yml");
const PERILLAS = LEER("ajustar-perillas-de-cliente.yml");
const MIGRAR = LEER("migrar.yml");

const sinComentarios = (texto: string) =>
  texto
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");

const opcionesDeAmbiente = (texto: string) => {
  const bloque =
    /ambiente:\n(?:.*\n)*?\s+options:\n((?:\s+(?:- .*|#.*)\n)+)/.exec(texto)?.[1] ?? "";
  return bloque
    .split("\n")
    .map((l) => /^\s+- (\S+)$/.exec(l)?.[1])
    .filter((o): o is string => o !== undefined);
};

/** Los pasos de un job, en orden: nombre y texto. */
function pasosDe(texto: string, job: string): { nombre: string; texto: string }[] {
  const desde = texto.indexOf(`\n  ${job}:\n`);
  if (desde < 0) return [];
  return texto
    .slice(desde)
    .split(/\n {6}- /)
    .slice(1)
    .map((bloque) => ({
      nombre: /name: (.+)/.exec(bloque)?.[1] ?? /uses: (\S+)/.exec(bloque)?.[1] ?? "",
      texto: bloque,
    }));
}

/** Las líneas `run:` (y su bloque) de todos los pasos: ahí no puede haber expresiones `${{ … }}`. */
function textoDeLosRun(texto: string): string {
  const salida: string[] = [];
  const lineas = sinComentarios(texto).split("\n");
  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i] as string;
    const m = /^(\s*)run:(.*)$/.exec(linea);
    if (m === null) continue;
    const sangria = (m[1] as string).length;
    salida.push(linea);
    if ((m[2] as string).trim() === "|") {
      for (let j = i + 1; j < lineas.length; j += 1) {
        const siguiente = lineas[j] as string;
        if (siguiente.trim() !== "" && siguiente.length - siguiente.trimStart().length <= sangria)
          break;
        salida.push(siguiente);
      }
    }
  }
  return salida.join("\n");
}

const CODIGOS = new Set<string>();

function comunes(
  texto: string,
  job: string,
  frase: RegExp,
  entradas: readonly string[] = ["ambiente", "confirmacion"],
): string[] {
  const limpio = sinComentarios(texto);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  const dentroDeOn = texto.slice(texto.indexOf("on:\n"), texto.indexOf("\npermissions:"));
  exigir(
    "solo-a-mano",
    JSON.stringify(dentroDeOn.match(/^ {2}[a-z_]+:/gm)) === '["  workflow_dispatch:"]',
  );
  exigir(
    "dos-entradas-ambiente-y-frase",
    JSON.stringify(dentroDeOn.match(/^ {6}[a-z_]+:$/gm)) ===
      JSON.stringify(entradas.map((e) => `      ${e}:`)),
  );
  // El ambiente es una lista cerrada y es la MISMA de los clientes de `migrar.yml` y del código.
  const clientes = Object.keys(PROYECTOS_DE_VERCEL_DE_CLIENTES);
  exigir(
    "ambiente-es-la-lista-cerrada-de-clientes",
    JSON.stringify(opcionesDeAmbiente(texto)) === JSON.stringify(clientes),
  );
  exigir("solo-desde-main", /"\$REF" != "refs\/heads\/main"/.test(texto));
  exigir(
    "frase-por-cliente",
    clientes.every((c) => frase.test(texto) && texto.includes(`${c})`)),
  );
  exigir(
    "environment-del-cliente-con-revisor",
    /^ {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}$/m.test(texto) &&
      pasosDe(texto, "validar").length > 0,
  );
  exigir(
    "validar-sin-permisos-ni-secretos",
    /\n {2}validar:[\s\S]*?permissions: \{\}/.test(texto) &&
      !/\n {2}validar:[\s\S]*?\n {2}\w+:\n[\s\S]*?secrets\./.test(
        texto.slice(0, texto.indexOf(`\n  ${job}:\n`)) + "x",
      ),
  );
  exigir("permisos-solo-lectura", /^permissions:\n {2}contents: read$/m.test(texto));
  exigir("comparte-el-grupo-de-migrar", /group: migrar-\$\{\{ inputs\.ambiente \}\}/.test(limpio));
  exigir("no-se-cancela-lo-que-corre", /cancel-in-progress: false/.test(texto));
  // Ni una expresión `${{ … }}` dentro de un `run:` (un secreto o una entrada ahí se vuelve texto de la shell).
  exigir("sin-expresiones-en-run", !/\$\{\{/.test(textoDeLosRun(texto)));
  exigir("secretos-solo-en-env", !/\$\{\{ *secrets\./.test(textoDeLosRun(texto)));
  // Las acciones, fijadas por SHA de 40 caracteres.
  const usos = [...limpio.matchAll(/uses: (\S+)/g)].map((m) => m[1] as string);
  exigir(
    "acciones-fijadas-por-sha",
    usos.length > 0 && usos.every((u) => /@[0-9a-f]{40}$/.test(u)),
  );
  exigir("checkout-sin-credenciales", /persist-credentials: false/.test(limpio));
  exigir("npm-ci-sin-scripts", /npm ci --omit=dev --ignore-scripts/.test(limpio));
  // Candado de host: la variable no secreta con el host esperado de la base llega a TODO paso que usa la cadena del dueño.
  const pasosConCadena = [...limpio.split(/\n {6}- /)].filter(
    (p) =>
      p.includes("secrets.PEDERNAL_DB_DUENO_DIRECTA") &&
      /npm run (plataforma:(alta|secreto|reemitir)|desplegar-cliente -- datos)/.test(p),
  );
  exigir(
    "candado-de-host-en-cada-paso-con-la-cadena",
    pasosConCadena.length > 0 &&
      pasosConCadena.every((p) =>
        p.includes("PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}"),
      ),
  );
  exigir("no-migra", !/migrar -- --aplicar|migrar -- aplicar/.test(limpio));
  exigir(
    "exige-base-al-dia",
    /npm run migrar -- --ver/.test(limpio) &&
      /! grep -q "la base está al día"/.test(limpio) &&
      !/faltan aplicar/.test(limpio),
  );
  return problemas;
}

function problemasDelAlta(texto: string): string[] {
  const problemas = comunes(texto, "alta", /ALTA CLIENTE-[A-Z]+/);
  const limpio = sinComentarios(texto);
  const pasos = pasosDe(texto, "alta");
  const orden = (partes: string[]) => {
    const posiciones = partes.map((p) => pasos.findIndex((x) => x.nombre.includes(p)));
    return (
      posiciones.every((p) => p >= 0) &&
      posiciones.every((p, i) => i === 0 || (posiciones[i - 1] as number) < p)
    );
  };
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  exigir(
    "orden-de-los-pasos",
    orden([
      "Validar los datos",
      "La base tiene que estar al día",
      "Secreto de invitaciones",
      "Abrir el login",
      "Dar el alta",
      "Cerrar el login",
    ]),
  );
  const cerrar = pasos.find((p) => p.nombre.includes("Cerrar el login"));
  exigir(
    "cierra-siempre",
    cerrar !== undefined &&
      /if: always\(\) && steps\.abrir\.conclusion != 'skipped'/.test(cerrar.texto) &&
      /plataforma:login-temporal -- cerrar/.test(cerrar.texto),
  );
  const abrir = pasos.find((p) => p.nombre.includes("Abrir el login"));
  exigir(
    "login-sin-clave-propia",
    abrir !== undefined &&
      /id: abrir/.test(abrir.texto) &&
      /login-temporal -- abrir sin-clave-propia/.test(abrir.texto),
  );
  exigir(
    "datos-personales-en-un-secreto",
    /secrets\.PEDERNAL_ALTA_DE_CLIENTE/.test(limpio) &&
      !/inputs\.(?!ambiente|confirmacion)/.test(limpio),
  );
  exigir("sin-pedido-al-cron", !/CRON_SECRET|api\/trabajos\/cron/.test(limpio));
  const secretos = [...limpio.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1] as string);
  exigir(
    "solo-los-secretos-del-cliente",
    secretos.every((s) =>
      ["PEDERNAL_DB_DUENO_DIRECTA", "PEDERNAL_VERCEL_TOKEN", "PEDERNAL_ALTA_DE_CLIENTE"].includes(
        s,
      ),
    ),
  );

  return problemas;
}

/** El token de cada superficie, y solo el suyo: la otra recibe el texto vacío. */
const TOKEN_DE_LA_WEB =
  "needs.validar.outputs.superficie == 'web' && secrets.PEDERNAL_VERCEL_TOKEN || ''";
const TOKEN_DE_LA_CONSOLA =
  "needs.validar.outputs.superficie == 'consola' && secrets.PEDERNAL_VERCEL_TOKEN_CONSOLA || ''";
const TOKEN_DE_LA_CLI =
  "needs.validar.outputs.superficie == 'consola' && secrets.PEDERNAL_VERCEL_TOKEN_CONSOLA || needs.validar.outputs.superficie == 'web' && secrets.PEDERNAL_VERCEL_TOKEN || ''";

function problemasDelDespliegue(texto: string): string[] {
  const problemas = comunes(texto, "desplegar", /DESPLEGAR CLIENTE-[A-Z]+/, [
    "ambiente",
    "superficie",
    "confirmacion",
  ]);
  const limpio = sinComentarios(texto);
  const pasos = pasosDe(texto, "desplegar");
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  exigir(
    "version-fija-de-la-cli",
    /npx --yes vercel@\d+\.\d+\.\d+ deploy --prod --yes/.test(limpio) &&
      !/vercel@(latest|\^|~)/.test(limpio),
  );
  // El proyecto sale del paso que consulta la lista cerrada: ninguna bandera lo cambia y el token viaja por el entorno.
  exigir("sin-proyecto-ni-token-en-la-linea", !/--scope|--project|--token|--org/.test(limpio));
  exigir(
    "token-solo-por-entorno",
    limpio.includes(`\n          VERCEL_TOKEN: \${{ ${TOKEN_DE_LA_CLI} }}\n`),
  );
  // Superficie (dueño, 14/12/2026, consola de HDN): lista cerrada `web | consola`, la consola con su propia frase, y cada paso recibe SOLO el token de la superficie elegida.
  const opcionesDeSuperficie =
    /superficie:\n(?:.*\n)*?\s+options:\n((?:\s+- .*\n)+)/.exec(limpio)?.[1] ?? "";
  exigir(
    "superficie-lista-cerrada",
    JSON.stringify(
      opcionesDeSuperficie
        .split("\n")
        .map((l) => /^\s+- (\S+)$/.exec(l)?.[1])
        .filter((o) => o !== undefined),
    ) === '["web","consola"]' &&
      /\n {12}web\) ;;\n/.test(limpio) &&
      /\n {12}\*\) echo "::error::Superficie no permitida \(web o consola\)\."; exit 1 ;;\n/.test(
        limpio,
      ),
  );
  exigir(
    "frase-propia-de-la-consola",
    limpio.includes('consola) esperado="DESPLEGAR CONSOLA ${esperado#DESPLEGAR }" ;;'),
  );
  const usosDeTokens = [
    ...limpio.matchAll(/^\s+(\w+): \$\{\{ (.*secrets\.PEDERNAL_VERCEL_TOKEN.*) \}\}$/gm),
  ];
  exigir(
    "cada-paso-recibe-solo-el-token-de-su-superficie",
    usosDeTokens.length > 0 &&
      usosDeTokens.every(
        ([, nombre, valor]) =>
          (nombre === "PEDERNAL_VERCEL_TOKEN" && valor === TOKEN_DE_LA_WEB) ||
          (nombre === "PEDERNAL_VERCEL_TOKEN_CONSOLA" && valor === TOKEN_DE_LA_CONSOLA) ||
          (nombre === "VERCEL_TOKEN" && valor === TOKEN_DE_LA_CLI),
      ),
  );
  exigir(
    "la-superficie-llega-a-cada-paso-del-script",
    pasos
      .filter((p) => p.texto.includes("npm run desplegar-cliente"))
      .every((p) => p.texto.includes("SUPERFICIE: ${{ needs.validar.outputs.superficie }}")) &&
      pasos.filter((p) => p.texto.includes("npm run desplegar-cliente")).length === 3,
  );
  exigir(
    "no-despliega-sin-el-token-de-la-superficie",
    /if \[ -z "\$\{VERCEL_TOKEN:-\}" \]; then\n.*\n\s+exit 1/.test(limpio),
  );
  exigir(
    "proyecto-sale-de-la-lista-cerrada",
    /desplegar-cliente -- datos "\$AMBIENTE"/.test(limpio) &&
      !/VERCEL_(PROJECT|ORG)_ID: /.test(limpio),
  );
  exigir(
    "orden-de-los-pasos",
    (() => {
      const i = (p: string) => pasos.findIndex((x) => x.nombre.includes(p));
      return (
        i("La base tiene que estar al día") >= 0 &&
        i("La base tiene que estar al día") < i("Confirmar el proyecto") &&
        i("Confirmar el proyecto") < i("Desplegar a producción") &&
        i("Desplegar a producción") < i("Confirmar que este es el último despliegue") &&
        i("Confirmar que este es el último despliegue") < i("Verificar el despliegue")
      );
    })(),
  );
  // La verificación ata el dominio a ESTE despliegue (API de Vercel) y mira el dominio real del cliente, nunca la dirección técnica protegida; y ninguno de los dos pasos se puede saltear ni ignorar.
  const atar = pasos.find((p) => p.nombre.includes("Confirmar que este es el último despliegue"));
  const verificar = pasos.find((p) => p.nombre.includes("Verificar el despliegue"));
  exigir(
    "ata-el-resultado-a-este-despliegue",
    atar !== undefined &&
      /desplegar-cliente -- comprobar "\$AMBIENTE" "\$DIRECCION"/.test(atar.texto),
  );
  exigir(
    "verifica-en-el-dominio-del-cliente",
    verificar !== undefined &&
      /run: npm run desplegar-cliente -- verificar "\$AMBIENTE"/.test(verificar.texto) &&
      !/DIRECCION|vercel\.app|secrets\./.test(verificar.texto),
  );
  exigir(
    "la-verificacion-no-se-ignora",
    atar !== undefined &&
      verificar !== undefined &&
      [atar.texto, verificar.texto].every(
        (t) => !/continue-on-error|\|\| true|\n\s+if:|\bset \+e\b/.test(t),
      ),
  );
  exigir(
    "solo-produccion",
    !/--prebuilt|--target(?!=production)|preview/.test(limpio.replace(/Preview/g, "")),
  );
  const secretos = [...limpio.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1] as string);
  exigir(
    "solo-los-secretos-del-cliente",
    secretos.every((s) =>
      [
        "PEDERNAL_DB_DUENO_DIRECTA",
        "PEDERNAL_VERCEL_TOKEN",
        "PEDERNAL_VERCEL_TOKEN_CONSOLA",
      ].includes(s),
    ),
  );
  exigir("cli-sin-scripts-de-instalacion", /NPM_CONFIG_IGNORE_SCRIPTS: "true"/.test(limpio));
  return problemas;
}

function problemasDeLaReemision(texto: string): string[] {
  const problemas = comunes(texto, "reemitir", /REEMITIR CLIENTE-[A-Z]+/);
  const limpio = sinComentarios(texto);
  const pasos = pasosDe(texto, "reemitir");
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  const i = (parte: string) => pasos.findIndex((x) => x.nombre.includes(parte));
  const orden = [
    "Revisar el estado del alta",
    "La base tiene que estar al día",
    "Secreto de invitaciones nuevo",
    "Confirmar el proyecto",
    "Desplegar a producción con el secreto nuevo",
    "Comprobar que el último despliegue",
    "Abrir el login",
    "Reemitir la invitación",
    "Cerrar el login",
  ].map(i);
  // La invitación se reemite DESPUÉS de desplegar con el secreto nuevo: así el cron manda el mail con un despliegue que ya lo tiene.
  exigir(
    "reemite-despues-de-desplegar",
    orden.every((p, k) => p >= 0 && (k === 0 || (orden[k - 1] as number) < p)),
  );
  // El secreto nuevo (exportado por GITHUB_ENV) no lo ve la CLI de Vercel: `unset` es la primera línea del paso del despliegue.
  const despliegue = pasos.find((p) =>
    p.nombre.includes("Desplegar a producción con el secreto nuevo"),
  );
  exigir(
    "la-cli-no-ve-el-secreto-de-invitaciones",
    despliegue !== undefined &&
      /run: \|\n {10}unset PEDERNAL_SECRETO_INVITACIONES\n/.test(despliegue.texto),
  );
  // Antes de emitir se confirma con la API de Vercel que el último despliegue de producción es el recién hecho y está listo.
  exigir(
    "comprueba-el-ultimo-despliegue-antes-de-emitir",
    /desplegar-cliente -- comprobar "\$AMBIENTE" "\$DIRECCION"/.test(limpio) &&
      /id: desplegar/.test(limpio) &&
      /echo "direccion=\$direccion" >> "\$GITHUB_OUTPUT"/.test(limpio),
  );
  // La invitación va siempre al mismo email: el flujo nunca pasa `emailNuevo`.
  exigir("nunca-pasa-email-nuevo", !/emailNuevo|email-nuevo/i.test(limpio));
  exigir(
    "secreto-nuevo-en-modo-reemitir",
    /plataforma:secreto-de-invitaciones -- "\$AMBIENTE" --reemitir/.test(limpio),
  );
  const cerrar = pasos.find((p) => p.nombre.includes("Cerrar el login"));
  exigir(
    "cierra-siempre",
    cerrar !== undefined &&
      /if: always\(\) && steps\.abrir\.conclusion != 'skipped'/.test(cerrar.texto) &&
      /plataforma:login-temporal -- cerrar/.test(cerrar.texto),
  );
  const abrir = pasos.find((p) => p.nombre.includes("Abrir el login"));
  exigir(
    "login-sin-clave-propia",
    abrir !== undefined &&
      /id: abrir/.test(abrir.texto) &&
      /login-temporal -- abrir sin-clave-propia/.test(abrir.texto),
  );
  exigir(
    "version-fija-de-la-cli",
    /npx --yes vercel@\d+\.\d+\.\d+ deploy --prod --yes/.test(limpio) &&
      !/vercel@(latest|\^|~)/.test(limpio),
  );
  exigir("cli-sin-scripts-de-instalacion", /NPM_CONFIG_IGNORE_SCRIPTS: "true"/.test(limpio));
  exigir("sin-proyecto-ni-token-en-la-linea", !/--scope|--project|--token|--org/.test(limpio));
  exigir("corta-si-no-hay-direccion-del-despliegue", /if \[ -z "\$direccion" \]/.test(limpio));
  const secretos = [...limpio.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1] as string);
  exigir(
    "solo-los-secretos-del-cliente",
    secretos.every((x) => ["PEDERNAL_DB_DUENO_DIRECTA", "PEDERNAL_VERCEL_TOKEN"].includes(x)),
  );
  return problemas;
}

function problemasDeLasPerillas(texto: string): string[] {
  const limpio = sinComentarios(texto);
  const pasos = pasosDe(texto, "ajustar");
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  const dentroDeOn = texto.slice(texto.indexOf("on:\n"), texto.indexOf("\npermissions:"));
  exigir(
    "solo-a-mano",
    JSON.stringify(dentroDeOn.match(/^ {2}[a-z_]+:/gm)) === '["  workflow_dispatch:"]',
  );
  exigir(
    "tres-entradas-ambiente-modo-y-frase",
    JSON.stringify(dentroDeOn.match(/^ {6}[a-z_]+:$/gm)) ===
      '["      ambiente:","      modo:","      confirmacion:"]',
  );
  exigir(
    "ambiente-es-la-lista-cerrada-de-clientes",
    JSON.stringify(opcionesDeAmbiente(texto)) ===
      JSON.stringify(Object.keys(PROYECTOS_DE_VERCEL_DE_CLIENTES)),
  );
  exigir("solo-desde-main", /"\$REF" != "refs\/heads\/main"/.test(texto));
  exigir(
    "aplicar-exige-la-frase",
    /aplicar\)\n\s+if \[ "\$CONFIRMACION" != "\$esperado" \]/.test(texto) &&
      /AJUSTAR PERILLAS CLIENTE-[A-Z]+/.test(texto),
  );
  exigir(
    "environment-del-cliente-con-revisor",
    /^ {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}$/m.test(texto),
  );
  exigir(
    "comparte-el-grupo-de-migrar",
    /group: migrar-\$\{\{ inputs\.ambiente \}\}/.test(limpio) &&
      /cancel-in-progress: false/.test(limpio),
  );
  exigir("sin-expresiones-en-run", !/\$\{\{/.test(textoDeLosRun(texto)));
  exigir(
    "acciones-fijadas-por-sha",
    [...limpio.matchAll(/uses: (\S+)/g)].every((m) => /@[0-9a-f]{40}$/.test(m[1] as string)),
  );
  exigir("exige-base-al-dia", /! grep -q "la base está al día"/.test(limpio));
  exigir("sin-neon-ni-migraciones", !/NEON_|migrar -- --aplicar/.test(limpio));
  const secretos = [...limpio.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1] as string);
  exigir(
    "solo-la-cadena-del-dueno",
    secretos.length > 0 && secretos.every((x) => x === "PEDERNAL_DB_DUENO_DIRECTA"),
  );
  const conCadena = limpio
    .split(/\n {6}- /)
    .filter((p) => /npm run plataforma:ajustar-perillas/.test(p));
  exigir(
    "candado-de-host-en-cada-paso-con-la-cadena",
    conCadena.length === 2 &&
      conCadena.every((p) =>
        p.includes("PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}"),
      ),
  );
  const i = (parte: string) => pasos.findIndex((x) => x.nombre.includes(parte));
  const orden = [
    "La base tiene que estar al día",
    "Ver el estado de las perillas",
    "Abrir el login",
    "Aplicar los ajustes",
    "Cerrar el login",
  ].map(i);
  exigir(
    "orden-de-los-pasos",
    orden.every((p, k) => p >= 0 && (k === 0 || (orden[k - 1] as number) < p)),
  );
  exigir(
    "aplicar-solo-en-modo-aplicar",
    pasos
      .filter((p) =>
        /ajustar-perillas -- "\$AMBIENTE" aplicar|abrir sin-clave-propia/.test(p.texto),
      )
      .every((p) => /if: needs\.validar\.outputs\.modo == 'aplicar'/.test(p.texto)),
  );
  const cerrar = pasos.find((p) => p.nombre.includes("Cerrar el login"));
  exigir(
    "cierra-siempre",
    cerrar !== undefined &&
      /if: always\(\) && steps\.abrir\.conclusion != 'skipped'/.test(cerrar.texto),
  );
  return problemas;
}

/** Cada violación inyectada: el texto roto tiene que marcar EXACTAMENTE ese código. */
const VIOLACIONES_ALTA: Array<[string, (t: string) => string]> = [
  [
    "candado-de-host-en-cada-paso-con-la-cadena",
    (t) =>
      t.replaceAll(
        "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "",
      ),
  ],
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  [
    "dos-entradas-ambiente-y-frase",
    (t) =>
      t.replace(
        "      confirmacion:\n",
        "      confirmacion:\n        type: string\n      emails:\n",
      ),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-clientes",
    (t) =>
      t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - produccion\n"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  ["frase-por-cliente", (t) => t.replaceAll("ALTA CLIENTE-HDN", "ok")],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace(
        "environment: ${{ needs.validar.outputs.ambiente }}",
        "environment: ${{ inputs.ambiente }}",
      ),
  ],
  [
    "permisos-solo-lectura",
    (t) =>
      t.replace(
        "permissions:\n  contents: read\n\nconcurrency",
        "permissions: write-all\n\nconcurrency",
      ),
  ],
  [
    "no-se-cancela-lo-que-corre",
    (t) => t.replace("cancel-in-progress: false", "cancel-in-progress: true"),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        'run: npm run plataforma:alta-de-cliente -- "$AMBIENTE" --validar',
        "run: npm run plataforma:alta-de-cliente -- ${{ inputs.ambiente }} --validar",
      ),
  ],
  [
    "secretos-solo-en-env",
    (t) =>
      t.replace(
        'run: npm run plataforma:alta-de-cliente -- "$AMBIENTE" --validar',
        "run: echo ${{ secrets.PEDERNAL_ALTA_DE_CLIENTE }}",
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/setup-node@[0-9a-f]{40}/, "actions/setup-node@v4"),
  ],
  [
    "checkout-sin-credenciales",
    (t) => t.replace("persist-credentials: false", "persist-credentials: true"),
  ],
  ["npm-ci-sin-scripts", (t) => t.replace("npm ci --omit=dev --ignore-scripts", "npm ci")],
  ["no-migra", (t) => t.replace("npm run migrar -- --ver |", "npm run migrar -- --aplicar |")],
  [
    "exige-base-al-dia",
    (t) => t.replace('! grep -q "la base está al día"', 'grep -q "faltan aplicar"'),
  ],
  [
    "cierra-siempre",
    (t) => t.replace("if: always() && steps.abrir.conclusion != 'skipped'", "if: success()"),
  ],
  ["login-sin-clave-propia", (t) => t.replace("abrir sin-clave-propia", "abrir")],
  [
    "sin-pedido-al-cron",
    (t) =>
      t.replace(
        "PEDERNAL_ALTA_DE_CLIENTE: ${{ secrets.PEDERNAL_ALTA_DE_CLIENTE }}\n          PEDERNAL_HOSTS",
        "CRON_SECRET: ${{ secrets.PEDERNAL_ALTA_DE_CLIENTE }}\n          PEDERNAL_HOSTS",
      ),
  ],
  [
    "solo-los-secretos-del-cliente",
    (t) =>
      t.replace(
        "secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n          PEDERNAL_VERCEL_TOKEN",
        "secrets.PEDERNAL_CLAVE_CONTEXTO }}\n          PEDERNAL_VERCEL_TOKEN",
      ),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: alta"),
  ],
  ["orden-de-los-pasos", (t) => t.replace("name: Secreto de invitaciones", "name: Otro paso")],
  [
    "datos-personales-en-un-secreto",
    (t) => t.replaceAll("secrets.PEDERNAL_ALTA_DE_CLIENTE", "secrets.PEDERNAL_OTRO"),
  ],
];

const VIOLACIONES_DESPLIEGUE: Array<[string, (t: string) => string]> = [
  [
    "cli-sin-scripts-de-instalacion",
    (t) => t.replace('NPM_CONFIG_IGNORE_SCRIPTS: "true"', 'NPM_CONFIG_IGNORE_SCRIPTS: "false"'),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: desplegar"),
  ],
  [
    "candado-de-host-en-cada-paso-con-la-cadena",
    (t) =>
      t.replaceAll(
        "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "",
      ),
  ],
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-clientes",
    (t) => t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - preview\n"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  ["frase-por-cliente", (t) => t.replaceAll("DESPLEGAR CLIENTE-HDN", "ok")],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace("environment: ${{ needs.validar.outputs.ambiente }}", "environment: produccion"),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        'run: npm run desplegar-cliente -- verificar "$AMBIENTE"',
        "run: npm run desplegar-cliente -- verificar ${{ needs.validar.outputs.ambiente }}",
      ),
  ],
  [
    "secretos-solo-en-env",
    (t) =>
      t.replace(
        'run: npm run desplegar-cliente -- verificar "$AMBIENTE"',
        "run: echo ${{ secrets.PEDERNAL_VERCEL_TOKEN }}",
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@main"),
  ],
  [
    "exige-base-al-dia",
    (t) => t.replace('! grep -q "la base está al día"', 'grep -q "faltan aplicar"'),
  ],
  ["version-fija-de-la-cli", (t) => t.replace("vercel@65.15.0", "vercel@latest")],
  [
    "sin-proyecto-ni-token-en-la-linea",
    (t) => t.replace("deploy --prod --yes", "deploy --prod --yes --token $VERCEL_TOKEN"),
  ],
  [
    "token-solo-por-entorno",
    (t) =>
      t.replace(
        `\n          VERCEL_TOKEN: \${{ ${TOKEN_DE_LA_CLI} }}`,
        "\n          VERCEL_TOKEN: ${{ inputs.confirmacion }}",
      ),
  ],
  [
    "superficie-lista-cerrada",
    (t) => t.replace("          - consola\n", "          - consola\n          - otra\n"),
  ],
  [
    "superficie-lista-cerrada",
    (t) =>
      t.replace(
        '            *) echo "::error::Superficie no permitida (web o consola)."; exit 1 ;;\n',
        "            *) ;;\n",
      ),
  ],
  [
    "frase-propia-de-la-consola",
    (t) =>
      t.replace('consola) esperado="DESPLEGAR CONSOLA ${esperado#DESPLEGAR }" ;;', "consola) ;;"),
  ],
  [
    "cada-paso-recibe-solo-el-token-de-su-superficie",
    (t) => t.replace(TOKEN_DE_LA_CONSOLA, "secrets.PEDERNAL_VERCEL_TOKEN_CONSOLA"),
  ],
  [
    "cada-paso-recibe-solo-el-token-de-su-superficie",
    (t) =>
      t.replace(
        `PEDERNAL_VERCEL_TOKEN: \${{ ${TOKEN_DE_LA_WEB} }}`,
        "PEDERNAL_VERCEL_TOKEN: ${{ needs.validar.outputs.superficie == 'consola' && secrets.PEDERNAL_VERCEL_TOKEN || '' }}",
      ),
  ],
  [
    "la-superficie-llega-a-cada-paso-del-script",
    (t) =>
      t.replace(
        "          AMBIENTE: ${{ needs.validar.outputs.ambiente }}\n          SUPERFICIE: ${{ needs.validar.outputs.superficie }}\n          DIRECCION",
        "          AMBIENTE: ${{ needs.validar.outputs.ambiente }}\n          DIRECCION",
      ),
  ],
  [
    "no-despliega-sin-el-token-de-la-superficie",
    (t) => t.replace('if [ -z "${VERCEL_TOKEN:-}" ]; then', 'if [ -z "" ]; then'),
  ],
  ["proyecto-sale-de-la-lista-cerrada", (t) => t.replace('datos "$AMBIENTE"', 'datos "otro"')],
  [
    "verifica-en-el-dominio-del-cliente",
    (t) =>
      t.replace(
        'run: npm run desplegar-cliente -- verificar "$AMBIENTE"',
        'run: npm run desplegar-cliente -- verificar "$DIRECCION"',
      ),
  ],
  [
    "ata-el-resultado-a-este-despliegue",
    (t) =>
      t.replace(
        'run: npm run desplegar-cliente -- comprobar "$AMBIENTE" "$DIRECCION"',
        'run: echo "$AMBIENTE" "$DIRECCION"',
      ),
  ],
  [
    "la-verificacion-no-se-ignora",
    (t) =>
      t.replace(
        'run: npm run desplegar-cliente -- verificar "$AMBIENTE"',
        'run: npm run desplegar-cliente -- verificar "$AMBIENTE" || true',
      ),
  ],
  [
    "solo-los-secretos-del-cliente",
    (t) =>
      t.replace(
        "secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n          PEDERNAL_VERCEL_TOKEN",
        "secrets.NEON_API_KEY }}\n          PEDERNAL_VERCEL_TOKEN",
      ),
  ],
  [
    "solo-produccion",
    (t) => t.replace("deploy --prod --yes", "deploy --prod --yes --target=preview"),
  ],
  [
    "orden-de-los-pasos",
    (t) =>
      t.replace(
        "name: Verificar el despliegue (/api/salud en el dominio del cliente, o /ingreso de su consola)",
        "name: Otro paso",
      ),
  ],
];

const VIOLACIONES_REEMISION: Array<[string, (t: string) => string]> = [
  [
    "la-cli-no-ve-el-secreto-de-invitaciones",
    (t) => t.replace("unset PEDERNAL_SECRETO_INVITACIONES\n", ""),
  ],
  [
    "comprueba-el-ultimo-despliegue-antes-de-emitir",
    (t) => t.replace('comprobar "$AMBIENTE" "$DIRECCION"', 'comprobar "$AMBIENTE" "x"'),
  ],
  [
    "nunca-pasa-email-nuevo",
    (t) =>
      t.replace(
        'run: npm run plataforma:reemitir-invitacion -- "$AMBIENTE"\n',
        'run: npm run plataforma:reemitir-invitacion -- "$AMBIENTE" --emailNuevo=x\n',
      ),
  ],
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-clientes",
    (t) => t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - preview\n"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  ["frase-por-cliente", (t) => t.replaceAll("REEMITIR CLIENTE-HDN", "ok")],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace("environment: ${{ needs.validar.outputs.ambiente }}", "environment: produccion"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: reemitir"),
  ],
  [
    "no-se-cancela-lo-que-corre",
    (t) => t.replace("cancel-in-progress: false", "cancel-in-progress: true"),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        'run: npm run plataforma:reemitir-invitacion -- "$AMBIENTE" --validar',
        "run: npm run plataforma:reemitir-invitacion -- ${{ inputs.ambiente }} --validar",
      ),
  ],
  [
    "secretos-solo-en-env",
    (t) =>
      t.replace(
        'run: npm run plataforma:reemitir-invitacion -- "$AMBIENTE" --validar',
        "run: echo ${{ secrets.PEDERNAL_VERCEL_TOKEN }}",
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@main"),
  ],
  [
    "exige-base-al-dia",
    (t) => t.replace('! grep -q "la base está al día"', 'grep -q "faltan aplicar"'),
  ],
  [
    "candado-de-host-en-cada-paso-con-la-cadena",
    (t) =>
      t.replaceAll(
        "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "",
      ),
  ],
  [
    "reemite-despues-de-desplegar",
    (t) =>
      t
        .replace(
          "name: Reemitir la invitación (sin mostrar",
          "name: Antes de desplegar, Reemitir (sin mostrar",
        )
        .replace("name: Desplegar a producción con el secreto nuevo", "name: Otro paso"),
  ],
  [
    "secreto-nuevo-en-modo-reemitir",
    (t) => t.replace('-- "$AMBIENTE" --reemitir', '-- "$AMBIENTE"'),
  ],
  [
    "cierra-siempre",
    (t) => t.replace("if: always() && steps.abrir.conclusion != 'skipped'", "if: success()"),
  ],
  ["login-sin-clave-propia", (t) => t.replace("abrir sin-clave-propia", "abrir")],
  ["version-fija-de-la-cli", (t) => t.replace("vercel@65.15.0", "vercel@latest")],
  [
    "cli-sin-scripts-de-instalacion",
    (t) => t.replace('NPM_CONFIG_IGNORE_SCRIPTS: "true"', 'NPM_CONFIG_IGNORE_SCRIPTS: "false"'),
  ],
  [
    "sin-proyecto-ni-token-en-la-linea",
    (t) => t.replace("deploy --prod --yes", "deploy --prod --yes --token $VERCEL_TOKEN"),
  ],
  [
    "corta-si-no-hay-direccion-del-despliegue",
    (t) => t.replace('if [ -z "$direccion" ]', 'if [ -n "$direccion" ]'),
  ],
  [
    "solo-los-secretos-del-cliente",
    (t) =>
      t.replace(
        "secrets.PEDERNAL_VERCEL_TOKEN }}\n\n      - uses",
        "secrets.NEON_API_KEY }}\n\n      - uses",
      ),
  ],
];

describe("workflow reemitir-invitacion-de-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDeLaReemision(REEMISION)).toEqual([]);
  });

  it.each(VIOLACIONES_REEMISION)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(REEMISION);
    expect(roto).not.toBe(REEMISION);
    expect(problemasDeLaReemision(roto)).toContain(codigo);
  });
});

const VIOLACIONES_PERILLAS: Array<[string, (t: string) => string]> = [
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-clientes",
    (t) => t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - preview\n"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  ["aplicar-exige-la-frase", (t) => t.replace('if [ "$CONFIRMACION" != "$esperado" ]', "if false")],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace("environment: ${{ needs.validar.outputs.ambiente }}", "environment: produccion"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: perillas"),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        'run: npm run plataforma:ajustar-perillas -- "$AMBIENTE" ver',
        "run: npm run plataforma:ajustar-perillas -- ${{ inputs.ambiente }} ver",
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@main"),
  ],
  [
    "exige-base-al-dia",
    (t) => t.replace('! grep -q "la base está al día"', 'grep -q "faltan aplicar"'),
  ],
  [
    "sin-neon-ni-migraciones",
    (t) =>
      t.replace(
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n\n      - uses",
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n          NEON_API_KEY: x\n\n      - uses",
      ),
  ],
  [
    "solo-la-cadena-del-dueno",
    (t) =>
      t.replace(
        "secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n\n      - uses",
        "secrets.PEDERNAL_VERCEL_TOKEN }}\n          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n\n      - uses",
      ),
  ],
  [
    "candado-de-host-en-cada-paso-con-la-cadena",
    (t) =>
      t.replaceAll(
        "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "",
      ),
  ],
  [
    "orden-de-los-pasos",
    (t) => t.replace("name: Ver el estado de las perillas", "name: Otro paso"),
  ],
  [
    "aplicar-solo-en-modo-aplicar",
    (t) =>
      t.replace(
        "        if: needs.validar.outputs.modo == 'aplicar'\n        run: npm run plataforma:ajustar-perillas",
        "        run: npm run plataforma:ajustar-perillas",
      ),
  ],
  [
    "cierra-siempre",
    (t) => t.replace("if: always() && steps.abrir.conclusion != 'skipped'", "if: success()"),
  ],
  [
    "tres-entradas-ambiente-modo-y-frase",
    (t) => t.replace("      modo:\n", "      modo:\n        type: choice\n      otra:\n"),
  ],
];

describe("workflow ajustar-perillas-de-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDeLasPerillas(PERILLAS)).toEqual([]);
  });

  it.each(VIOLACIONES_PERILLAS)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(PERILLAS);
    expect(roto).not.toBe(PERILLAS);
    expect(problemasDeLasPerillas(roto)).toContain(codigo);
  });
});

describe("workflow alta-de-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDelAlta(ALTA)).toEqual([]);
  });

  it.each(VIOLACIONES_ALTA)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(ALTA);
    expect(roto).not.toBe(ALTA);
    expect(problemasDelAlta(roto)).toContain(codigo);
  });

  it("las opciones de clientes de migrar.yml, del alta y del código son las mismas", () => {
    const clientes = Object.keys(PROYECTOS_DE_VERCEL_DE_CLIENTES);
    expect(opcionesDeAmbiente(ALTA)).toEqual(clientes);
    expect(opcionesDeAmbiente(MIGRAR).filter((o) => o.startsWith("cliente-"))).toEqual(clientes);
  });
});

describe("workflow desplegar-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDelDespliegue(DESPLIEGUE)).toEqual([]);
  });

  it.each(VIOLACIONES_DESPLIEGUE)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(DESPLIEGUE);
    expect(roto).not.toBe(DESPLIEGUE);
    expect(problemasDelDespliegue(roto)).toContain(codigo);
  });

  it("toda propiedad evaluada tiene su violación inyectada (en alguno de los dos flujos)", () => {
    const cubiertos = new Set(
      [
        ...VIOLACIONES_ALTA,
        ...VIOLACIONES_DESPLIEGUE,
        ...VIOLACIONES_REEMISION,
        ...VIOLACIONES_PERILLAS,
      ].map(([c]) => c),
    );
    for (const codigo of CODIGOS) {
      // Dos propiedades son estructurales y las cubre otra prueba de este archivo.
      if (
        codigo === "validar-sin-permisos-ni-secretos" ||
        codigo === "dos-entradas-ambiente-y-frase"
      )
        continue;
      expect(cubiertos.has(codigo), codigo).toBe(true);
    }
  });
});
