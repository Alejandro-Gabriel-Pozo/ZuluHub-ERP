import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generarFichaDePantalla } from "../../scripts/ejecutar-generar-ficha-de-pantalla";

/**
 * Prueba de `scripts/generar-ficha-de-pantalla.ts` (ver su diseño y por qué en `ejecutar-generar-ficha-de-pantalla.ts`).
 * Corre contra un repositorio de juguete (nunca el real) con el mínimo de archivos que el script lee o escribe:
 * `arquitectura/pantallas/{funciones,alcanzabilidad}.json` y, cuando hace falta, un `page.tsx` real.
 * Previene: que el script invente algo (negocio, textos, rutas) o pise un registro existente.
 */

const RAIZ_DEL_REPO = join(import.meta.dirname, "../..");

const FUNCIONES_BASE = {
  funciones: { "caja.yaExistia": { estado: "CON_PANTALLA", ruta: "web:/s/app/caja" } },
};
const ALCANZABILIDAD_BASE = {
  entradas: [{ ruta: "web:/s/app", motivo: "Raíz: se entra por la dirección del sitio." }],
  huerfanas: [] as unknown[],
};

const carpetas: string[] = [];
afterEach(() => {
  for (const carpeta of carpetas.splice(0)) rmSync(carpeta, { recursive: true, force: true });
});

function repo(opciones: { conPagina?: boolean } = {}): string {
  const raiz = mkdtempSync(join(tmpdir(), "generar-ficha-"));
  carpetas.push(raiz);
  const escribir = (ruta: string, contenido: string) => {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), contenido);
  };
  escribir("arquitectura/pantallas/funciones.json", `${JSON.stringify(FUNCIONES_BASE, null, 2)}\n`);
  escribir(
    "arquitectura/pantallas/alcanzabilidad.json",
    `${JSON.stringify(ALCANZABILIDAD_BASE, null, 2)}\n`,
  );
  if (opciones.conPagina === true) {
    escribir(
      "apps/web/app/s/app/(operacion)/caja/medios-de-pago-nuevo/page.tsx",
      "export default function Pagina() { return null; }\n",
    );
  }
  return raiz;
}

const leerFunciones = (raiz: string): unknown =>
  JSON.parse(readFileSync(join(raiz, "arquitectura/pantallas/funciones.json"), "utf8"));
const leerAlcanzabilidad = (raiz: string): unknown =>
  JSON.parse(readFileSync(join(raiz, "arquitectura/pantallas/alcanzabilidad.json"), "utf8"));
const archivoDeLaFicha = (nombre: string) => `src/capacidades/pantallas/ficha-de-${nombre}.ts`;

const HOY = "2026-12-13";

describe("generarFichaDePantalla: validación (nunca escribe nada)", () => {
  it("rechaza un --nombre con mayúsculas o espacios, sin tocar el disco", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla({ nombre: "Medios De Pago", modulo: "caja" }, raiz, HOY);
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas[0]).toContain("--nombre");
    expect(existsSync(join(raiz, "src"))).toBe(false);
  });

  it("rechaza un --modulo inválido", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla({ nombre: "medios-de-pago", modulo: "Caja" }, raiz, HOY);
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas.join("|")).toContain("--modulo");
  });

  it("rechaza una --ruta sin el prefijo web: o plataforma:", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla(
      { nombre: "medios-de-pago", modulo: "caja", ruta: "/caja/medios-de-pago" },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas.join("|")).toContain("--ruta");
  });

  it("una --funcion sin --ruta falla", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla(
      { nombre: "medios-de-pago", modulo: "caja", funciones: ["caja.verMedios"] },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas.join("|")).toContain("--funcion necesita --ruta");
  });

  it("una --funcion que no empieza con el --modulo dado falla (posible error de tipeo)", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla(
      {
        nombre: "medios-de-pago",
        modulo: "caja",
        ruta: "web:/s/app/caja/medios-de-pago",
        funciones: ["ventas.verMedios"],
      },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas.join("|")).toContain("no empieza con «caja.»");
  });

  it("no pisa una ficha que ya existe", () => {
    const raiz = repo();
    mkdirSync(join(raiz, "src/capacidades/pantallas"), { recursive: true });
    writeFileSync(join(raiz, archivoDeLaFicha("medios-de-pago")), "// ya existía\n");
    const salida = generarFichaDePantalla({ nombre: "medios-de-pago", modulo: "caja" }, raiz, HOY);
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas[0]).toContain("ya existe");
    expect(readFileSync(join(raiz, archivoDeLaFicha("medios-de-pago")), "utf8")).toBe(
      "// ya existía\n",
    );
  });
});

describe("generarFichaDePantalla: sin --ruta", () => {
  it("genera solo la ficha (EN_CONSTRUCCION, con la forma mecánica) y no toca los registros", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla({ nombre: "medios-de-pago", modulo: "caja" }, raiz, HOY);
    expect(salida.ok).toBe(true);
    if (!salida.ok) return;
    expect(salida.resultado.archivoDeFicha).toBe(archivoDeLaFicha("medios-de-pago"));
    expect(salida.resultado.funcionesRegistradas).toEqual([]);
    expect(salida.resultado.huerfanaAgregada).toBeNull();
    const contenido = readFileSync(join(raiz, archivoDeLaFicha("medios-de-pago")), "utf8");
    expect(contenido).toContain("export type FichaDeMediosDePago");
    expect(contenido).toContain("export const FICHA_DE_MEDIOS_DE_PAGO");
    expect(contenido).toContain('estadoDeLaFicha: "EN_CONSTRUCCION"');
    expect(contenido).toContain("botones: []");
    expect(contenido).toContain("archivos: [],");
    // No se tocó ningún registro.
    expect(leerFunciones(raiz)).toEqual(FUNCIONES_BASE);
    expect(leerAlcanzabilidad(raiz)).toEqual(ALCANZABILIDAD_BASE);
    expect(salida.resultado.avisos.join(" ")).toContain("No se dio --ruta");
  });
});

describe("generarFichaDePantalla: con --ruta cuya página todavía no existe", () => {
  it("registra la función como SOLO_SERVIDOR (deuda) y no toca alcanzabilidad.json", () => {
    const raiz = repo();
    const salida = generarFichaDePantalla(
      {
        nombre: "medios-de-pago-nuevo",
        modulo: "caja",
        ruta: "web:/s/app/caja/medios-de-pago-nuevo",
        funciones: ["caja.verMediosDePagoNuevo"],
      },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(true);
    if (!salida.ok) return;
    expect(salida.resultado.funcionesRegistradas).toEqual(["caja.verMediosDePagoNuevo"]);
    expect(salida.resultado.huerfanaAgregada).toBeNull();
    const funciones = leerFunciones(raiz) as { funciones: Record<string, unknown> };
    expect(funciones.funciones["caja.yaExistia"]).toEqual(
      FUNCIONES_BASE.funciones["caja.yaExistia"],
    );
    expect(funciones.funciones["caja.verMediosDePagoNuevo"]).toEqual({
      estado: "SOLO_SERVIDOR",
      motivo: expect.stringContaining("medios-de-pago-nuevo") as unknown,
      tramo: expect.stringContaining("caja") as unknown,
      vence: "2027-03-13",
    });
    expect(leerAlcanzabilidad(raiz)).toEqual(ALCANZABILIDAD_BASE);
  });
});

describe("generarFichaDePantalla: con --ruta cuya página ya existe", () => {
  it("suma el page.tsx a los archivos, registra CON_PANTALLA y declara la huérfana, sin tocar lo demás", () => {
    const raiz = repo({ conPagina: true });
    const salida = generarFichaDePantalla(
      {
        nombre: "medios-de-pago-nuevo",
        modulo: "caja",
        ruta: "web:/s/app/caja/medios-de-pago-nuevo",
        funciones: ["caja.verMediosDePagoNuevo"],
      },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(true);
    if (!salida.ok) return;
    expect(salida.resultado.huerfanaAgregada).toBe("web:/s/app/caja/medios-de-pago-nuevo");

    const contenido = readFileSync(join(raiz, archivoDeLaFicha("medios-de-pago-nuevo")), "utf8");
    expect(contenido).toContain(
      "apps/web/app/s/app/(operacion)/caja/medios-de-pago-nuevo/page.tsx",
    );
    expect(contenido).toContain('rutas: ["/caja/medios-de-pago-nuevo"]');

    const funciones = leerFunciones(raiz) as { funciones: Record<string, unknown> };
    expect(funciones.funciones["caja.yaExistia"]).toEqual(
      FUNCIONES_BASE.funciones["caja.yaExistia"],
    );
    expect(funciones.funciones["caja.verMediosDePagoNuevo"]).toEqual({
      estado: "CON_PANTALLA",
      ruta: "web:/s/app/caja/medios-de-pago-nuevo",
    });

    const alcanzabilidad = leerAlcanzabilidad(raiz) as {
      entradas: unknown[];
      huerfanas: { ruta: string; motivo: string; vence: string }[];
    };
    expect(alcanzabilidad.entradas).toEqual(ALCANZABILIDAD_BASE.entradas);
    expect(alcanzabilidad.huerfanas).toEqual([
      {
        ruta: "web:/s/app/caja/medios-de-pago-nuevo",
        motivo: "Pantalla nueva: falta el enlace real desde el menú.",
        vence: "2027-03-13",
      },
    ]);
    expect(salida.resultado.avisos.join(" ")).toContain("TOPE_MAXIMO");
  });
});

describe("generarFichaDePantalla: no pisa lo ya registrado", () => {
  it("una función ya registrada con el MISMO valor es idempotente (no la duplica ni falla)", () => {
    const raiz = repo({ conPagina: true });
    writeFileSync(
      join(raiz, "arquitectura/pantallas/funciones.json"),
      `${JSON.stringify(
        {
          funciones: {
            ...FUNCIONES_BASE.funciones,
            "caja.verMediosDePagoNuevo": {
              estado: "CON_PANTALLA",
              ruta: "web:/s/app/caja/medios-de-pago-nuevo",
            },
          },
        },
        null,
        2,
      )}\n`,
    );
    const antes = leerFunciones(raiz);
    const salida = generarFichaDePantalla(
      {
        nombre: "medios-de-pago-nuevo",
        modulo: "caja",
        ruta: "web:/s/app/caja/medios-de-pago-nuevo",
        funciones: ["caja.verMediosDePagoNuevo"],
      },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(true);
    if (!salida.ok) return;
    expect(salida.resultado.funcionesRegistradas).toEqual([]);
    expect(salida.resultado.avisos.join(" ")).toContain("Ya estaban registradas");
    expect(leerFunciones(raiz)).toEqual(antes);
  });

  it("una función ya registrada con OTRO valor falla entera y no escribe ni la ficha", () => {
    const raiz = repo({ conPagina: true });
    writeFileSync(
      join(raiz, "arquitectura/pantallas/funciones.json"),
      `${JSON.stringify(
        {
          funciones: {
            ...FUNCIONES_BASE.funciones,
            "caja.verMediosDePagoNuevo": { estado: "CON_PANTALLA", ruta: "web:/s/app/caja" },
          },
        },
        null,
        2,
      )}\n`,
    );
    const antes = leerFunciones(raiz);
    const salida = generarFichaDePantalla(
      {
        nombre: "medios-de-pago-nuevo",
        modulo: "caja",
        ruta: "web:/s/app/caja/medios-de-pago-nuevo",
        funciones: ["caja.verMediosDePagoNuevo"],
      },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(false);
    if (!salida.ok) expect(salida.problemas[0]).toContain("ya está registrada");
    expect(existsSync(join(raiz, archivoDeLaFicha("medios-de-pago-nuevo")))).toBe(false);
    expect(leerFunciones(raiz)).toEqual(antes);
  });

  it("una ruta ya declarada en alcanzabilidad.json no se duplica", () => {
    const raiz = repo({ conPagina: true });
    writeFileSync(
      join(raiz, "arquitectura/pantallas/alcanzabilidad.json"),
      `${JSON.stringify(
        {
          entradas: ALCANZABILIDAD_BASE.entradas,
          huerfanas: [
            {
              ruta: "web:/s/app/caja/medios-de-pago-nuevo",
              motivo: "Ya declarada antes.",
              vence: "2027-01-01",
            },
          ],
        },
        null,
        2,
      )}\n`,
    );
    const antes = leerAlcanzabilidad(raiz);
    const salida = generarFichaDePantalla(
      {
        nombre: "medios-de-pago-nuevo",
        modulo: "caja",
        ruta: "web:/s/app/caja/medios-de-pago-nuevo",
      },
      raiz,
      HOY,
    );
    expect(salida.ok).toBe(true);
    if (!salida.ok) return;
    expect(salida.resultado.huerfanaAgregada).toBeNull();
    expect(salida.resultado.avisos.join(" ")).toContain("ya estaba declarada");
    expect(leerAlcanzabilidad(raiz)).toEqual(antes);
  });
});

describe("como programa: npm run pantallas:nueva-ficha", () => {
  const SCRIPT = join(RAIZ_DEL_REPO, "scripts/generar-ficha-de-pantalla.ts");

  it("--ayuda imprime el uso y sale 0 sin tocar el disco", () => {
    const raiz = repo();
    const corrida = spawnSync(
      process.execPath,
      ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", SCRIPT, "--ayuda"],
      { cwd: raiz, encoding: "utf8" },
    );
    expect(corrida.status).toBe(0);
    expect(corrida.stdout).toContain("Uso:");
    expect(existsSync(join(raiz, "src"))).toBe(false);
  });

  it("sin --nombre sale con código 2 y no toca el disco", () => {
    const raiz = repo();
    const corrida = spawnSync(
      process.execPath,
      [
        "--experimental-strip-types",
        "--disable-warning=ExperimentalWarning",
        SCRIPT,
        "--modulo",
        "caja",
      ],
      { cwd: raiz, encoding: "utf8" },
    );
    expect(corrida.status).toBe(2);
    expect(corrida.stderr).toContain("falta --nombre");
  });

  it("de punta a punta: genera la ficha y registra lo que corresponde", () => {
    const raiz = repo({ conPagina: true });
    const corrida = spawnSync(
      process.execPath,
      [
        "--experimental-strip-types",
        "--disable-warning=ExperimentalWarning",
        SCRIPT,
        "--nombre",
        "medios-de-pago-nuevo",
        "--modulo",
        "caja",
        "--ruta",
        "web:/s/app/caja/medios-de-pago-nuevo",
        "--funcion",
        "caja.verMediosDePagoNuevo",
      ],
      { cwd: raiz, encoding: "utf8" },
    );
    expect(corrida.status).toBe(0);
    expect(corrida.stdout).toContain(
      "Ficha creada: src/capacidades/pantallas/ficha-de-medios-de-pago-nuevo.ts",
    );
    expect(corrida.stdout).toContain("Declarada huérfana en alcanzabilidad.json");
    expect(existsSync(join(raiz, archivoDeLaFicha("medios-de-pago-nuevo")))).toBe(true);
    const funciones = leerFunciones(raiz) as { funciones: Record<string, unknown> };
    expect(funciones.funciones["caja.verMediosDePagoNuevo"]).toEqual({
      estado: "CON_PANTALLA",
      ruta: "web:/s/app/caja/medios-de-pago-nuevo",
    });
  });
});
