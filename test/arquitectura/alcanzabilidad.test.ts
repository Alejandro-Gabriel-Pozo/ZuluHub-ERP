import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  describirPagina,
  direccionesDeEnlaces,
  enlazaA,
  evaluarAlcanzabilidad,
  type EntradaDeLaRegla,
  leerCodigoDeEnlaces,
  leerPaginasConArchivo,
  type Pagina,
  tieneAcceso,
} from "./alcanzabilidad-apoyo";

/**
 * Regla «alcanzabilidad» (diseño y límites en `alcanzabilidad-apoyo.ts`). Toda página de `apps/web` y `apps/plataforma` tiene una fila de
 * menú o un enlace desde otra pantalla, o figura en `arquitectura/pantallas/alcanzabilidad.json` (entrada desde afuera, o huérfana con
 * vencimiento de 90 días como máximo y cuenta que solo baja).
 * Previene: pantallas terminadas a las que nadie llega (caso real, 27/11/2026: la pantalla de cuentas de fotos de la carta en línea,
 * construida y probada, sin ninguna entrada). Cada caso inyectado abajo rompe la regla: si se la debilita, esta prueba se pone roja.
 */

const RAIZ = join(import.meta.dirname, "../..");
/** La cuenta más alta de huérfanas que se aceptó jamás (estado inicial del 30/11/2026). Subirla exige cambiar esta línea a propósito, a la vista del PR. */
const TOPE_MAXIMO = 1;
const HOY = "2026-11-30";

const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

const pagina = (archivo: string): Pagina => {
  const p = describirPagina(archivo);
  if (p === undefined) throw new Error(`no es una página: ${archivo}`);
  return p;
};
const caja = pagina("apps/web/app/s/app/(operacion)/caja/page.tsx");
const detalle = pagina("apps/web/app/s/app/(operacion)/caja/cajas/[id]/page.tsx");
const consola = pagina("apps/plataforma/app/planes/page.tsx");
const huerfana = pagina("apps/web/app/s/app/(operacion)/ventas/escondida/page.tsx");

const enlaces = (codigo: string, archivo = "apps/web/ui/navegacion/menu.ts") =>
  direccionesDeEnlaces([{ archivo, codigo }]);

const SANO: EntradaDeLaRegla = {
  paginas: [caja, detalle, consola, huerfana],
  enlaces: [
    ...enlaces('export const MENU = [{ href: "/caja" }]; export const usa = () => MENU;'),
    ...enlaces("export const f = (id) => `/caja/cajas/${id}`;", "apps/web/ui/lista.ts"),
    ...enlaces('export const g = () => "/planes";', "apps/plataforma/pantallas/lista.ts"),
  ],
  registro: {
    entradas: [],
    huerfanas: [
      { ruta: huerfana.id, motivo: "Pantalla sin entrada todavía.", vence: "2027-01-15" },
    ],
  },
  topeMaximo: 1,
  hoy: HOY,
};
const con = (cambios: Partial<EntradaDeLaRegla>): EntradaDeLaRegla => ({ ...SANO, ...cambios });
const registro = (entradas: unknown[], huerfanas: unknown[]) => ({ entradas, huerfanas });
const otraHuerfana = (cambios: Record<string, unknown> = {}) => ({
  ruta: huerfana.id,
  motivo: "Sin entrada.",
  vence: "2027-01-15",
  ...cambios,
});

describe("alcanzabilidad: cada caso inyectado falla", () => {
  it("control: el mundo sano cumple", () => {
    expect(evaluarAlcanzabilidad(SANO)).toEqual([]);
  });

  it("una página nueva sin fila de menú ni enlace falla, con el texto exacto", () => {
    const nueva = pagina("apps/web/app/s/app/(operacion)/ventas/nueva/page.tsx");
    expect(evaluarAlcanzabilidad(con({ paginas: [...SANO.paginas, nueva] }))).toEqual([
      "web:/s/app/ventas/nueva: página sin acceso (ni fila de menú ni enlace desde otra pantalla); enlazala, o declarala en alcanzabilidad.json (entrada con motivo, o huérfana con vence)",
    ]);
  });

  it("una huérfana que ya tiene acceso se saca; una que no existe se saca", () => {
    expect(
      evaluarAlcanzabilidad(
        con({
          registro: registro([], [otraHuerfana({ ruta: caja.id }), otraHuerfana()]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual([
      "web:/s/app/caja: ya tiene acceso (un enlace o una fila de menú); sacala de las huérfanas y bajá el tope",
    ]);
    expect(
      evaluarAlcanzabilidad(
        con({
          registro: registro([], [otraHuerfana(), otraHuerfana({ ruta: "web:/s/app/fantasma" })]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual(["web:/s/app/fantasma: figura en huerfanas pero esa página no existe; sacala"]);
    expect(
      evaluarAlcanzabilidad(
        con({
          registro: registro([{ ruta: "web:/s/app/fantasma", motivo: "x" }], [otraHuerfana()]),
        }),
      ),
    ).toEqual(["web:/s/app/fantasma: figura en entradas pero esa página no existe; sacala"]);
  });

  it("una huérfana vencida, a más de 90 días, sin motivo o sin vencimiento falla; el borde pasa", () => {
    const f = (cambios: Record<string, unknown>) =>
      evaluarAlcanzabilidad(con({ registro: registro([], [otraHuerfana(cambios)]) }));
    expect(f({ vence: "2026-11-29" })).toEqual([
      "web:/s/app/ventas/escondida: la deuda venció el 2026-11-29 (hoy es 2026-11-30)",
    ]);
    expect(f({ vence: HOY })).toEqual([]);
    expect(f({ vence: "2027-02-28" })).toEqual([]);
    expect(f({ vence: "2027-03-01" })).toEqual([
      "web:/s/app/ventas/escondida: vence el 2027-03-01, más de 90 días después de hoy (2026-11-30)",
    ]);
    expect(f({ vence: undefined })).toEqual([
      "web:/s/app/ventas/escondida: falta vence (AAAA-MM-DD)",
    ]);
    expect(f({ vence: "2027-02-30" })).toEqual([
      "web:/s/app/ventas/escondida: falta vence (AAAA-MM-DD)",
    ]);
    expect(f({ motivo: " " })).toEqual(["web:/s/app/ventas/escondida: falta motivo"]);
  });

  it("una entrada declarada cubre a la página sin acceso; sin motivo falla; la repetida falla", () => {
    const sinHuerfana = con({
      registro: registro([{ ruta: huerfana.id, motivo: "Se entra desde afuera." }], []),
    });
    expect(evaluarAlcanzabilidad(sinHuerfana)).toEqual([]);
    expect(evaluarAlcanzabilidad(con({ registro: registro([{ ruta: huerfana.id }], []) }))).toEqual(
      ["web:/s/app/ventas/escondida: falta motivo"],
    );
    expect(
      evaluarAlcanzabilidad(
        con({ registro: registro([{ ruta: huerfana.id, motivo: "x" }], [otraHuerfana()]) }),
      ),
    ).toEqual(["web:/s/app/ventas/escondida: está repetida en el registro"]);
  });

  it("una clave desconocida, una fila que no es objeto y un registro mal formado fallan", () => {
    expect(
      evaluarAlcanzabilidad(con({ registro: registro([], [otraHuerfana({ extra: 1 })]) })),
    ).toEqual(["web:/s/app/ventas/escondida: clave desconocida «extra»"]);
    expect(evaluarAlcanzabilidad(con({ registro: registro([3], [otraHuerfana()]) }))).toEqual([
      "entradas #1: tiene que ser un objeto { ruta, motivo }",
    ]);
    expect(
      evaluarAlcanzabilidad(con({ registro: registro([], [otraHuerfana({ ruta: undefined })]) })),
    ).toContain("huerfanas #1: falta ruta");
    expect(
      evaluarAlcanzabilidad(con({ registro: { ...registro([], [otraHuerfana()]), otra: 1 } })),
    ).toEqual(["alcanzabilidad.json: clave desconocida «otra»"]);
    for (const malo of [null, [], "x", {}, { entradas: [] }]) {
      expect(evaluarAlcanzabilidad(con({ registro: malo })), JSON.stringify(malo)).toEqual([
        "alcanzabilidad.json: tiene que ser { entradas: [...], huerfanas: [...] }",
      ]);
    }
  });

  it("la cuenta de huérfanas no puede pasar del máximo histórico", () => {
    expect(evaluarAlcanzabilidad(con({ topeMaximo: 0 }))).toEqual([
      "hay 1 huérfanas y el máximo aceptado es 0; el total solo baja",
    ]);
  });
});

describe("alcanzabilidad: cómo se lee el acceso", () => {
  const llega = (p: Pagina, codigo: string, archivo?: string) =>
    tieneAcceso(p, enlaces(codigo, archivo));

  it("una fila de menú, un href y un redirect de una página llevan a la página", () => {
    expect(llega(caja, 'export const FILA = { href: "/caja" }; export const f = () => FILA;')).toBe(
      true,
    );
    expect(llega(caja, 'export const C = () => <a href="/caja">x</a>;', "apps/web/ui/a.tsx")).toBe(
      true,
    );
    expect(
      llega(
        caja,
        'export default function P() { redirect("/caja"); }',
        "apps/web/app/s/app/x/page.tsx",
      ),
    ).toBe(true);
  });

  it("una constante resuelta dentro de una plantilla lleva a una página dinámica", () => {
    expect(
      llega(detalle, 'const RUTA = "/caja/cajas"; export const f = (id) => `${RUTA}/${id}`;'),
    ).toBe(true);
    expect(llega(detalle, "export const f = (id) => `/caja/otra/${id}`;")).toBe(false);
  });

  it("la tabla de «Volver» no da acceso: la misma dirección desde otro archivo sí", () => {
    const codigo = 'export const f = () => "/caja";';
    expect(llega(caja, codigo, "apps/web/ui/navegacion/volver.ts")).toBe(false);
    expect(llega(caja, codigo, "apps/web/ui/navegacion/otro.ts")).toBe(true);
  });

  it("una dirección con query o hash cuenta por su camino", () => {
    expect(llega(caja, 'export const f = () => "/caja?x=1#y";')).toBe(true);
  });

  it("una ruta declarada en una constante que nadie usa NO es un enlace", () => {
    expect(llega(caja, 'export const RUTA_DE_LA_CAJA = "/caja";')).toBe(false);
  });

  it("una constante usada solo por otra constante que nadie usa NO es un enlace; si esa se usa, sí", () => {
    const base = 'const RUTA = "/caja"; export const FILA = { href: RUTA };';
    expect(llega(caja, base)).toBe(false);
    expect(llega(caja, `${base} export const f = () => FILA;`)).toBe(true);
  });

  it("revalidatePath no es un enlace; redirect desde una acción tampoco, pero desde una página sí", () => {
    const uso = (llamada: string, archivo: string) =>
      llega(
        caja,
        `export const RUTA = "/caja"; export async function accion() { ${llamada}(RUTA); }`,
        archivo,
      );
    expect(uso("revalidatePath", "apps/web/servidor/x.ts")).toBe(false);
    expect(uso("redirect", "apps/web/servidor/x.ts")).toBe(false);
    expect(uso("redirect", "apps/web/app/s/app/otra/page.tsx")).toBe(true);
  });

  it("un enlace desde el mismo archivo de la página no cuenta", () => {
    expect(
      llega(
        caja,
        'export const f = () => "/caja";',
        "apps/web/app/s/app/(operacion)/caja/page.tsx",
      ),
    ).toBe(false);
  });

  it("un enlace de una aplicación no abre una página de la otra", () => {
    expect(llega(consola, 'export const f = () => "/planes";', "apps/web/ui/x.ts")).toBe(false);
    expect(
      llega(consola, 'export const f = () => "/planes";', "apps/plataforma/pantallas/x.ts"),
    ).toBe(true);
  });

  it("un prefijo desconocido solo cuenta si hay segmentos fijos que coinciden con el final", () => {
    expect(enlazaA(["*", "cajas"], ["caja", "cajas"], true)).toBe(true);
    expect(enlazaA(["*"], ["caja", "cajas"], true)).toBe(false);
    expect(enlazaA(["cajas", "otra"], ["caja", "cajas"], true)).toBe(false);
    expect(enlazaA(["caja"], ["caja", "cajas"])).toBe(false);
  });

  it("solo la superficie app de la web se enlaza por su dirección pública", () => {
    expect(describirPagina("apps/web/app/s/app/(operacion)/caja/page.tsx")?.direccion).toBe(
      "/caja",
    );
    expect(describirPagina("apps/web/app/s/carta/page.tsx")?.direccion).toBeUndefined();
    expect(describirPagina("apps/plataforma/app/planes/[id]/page.tsx")?.direccion).toBe(
      "/planes/[id]",
    );
    expect(describirPagina("apps/web/app/s/app/caja/layout.tsx")).toBeUndefined();
  });
});

describe("alcanzabilidad: el repositorio real", () => {
  it("toda página tiene acceso o está declarada, y las huérfanas no suben", () => {
    const paginas = leerPaginasConArchivo(RAIZ);
    expect(paginas.length).toBeGreaterThan(100);
    const problemas = evaluarAlcanzabilidad({
      paginas,
      enlaces: direccionesDeEnlaces(leerCodigoDeEnlaces(RAIZ)),
      registro: JSON.parse(
        readFileSync(join(RAIZ, "arquitectura/pantallas/alcanzabilidad.json"), "utf8"),
      ),
      topeMaximo: TOPE_MAXIMO,
      hoy: hoyEnArgentina(),
    });
    expect(problemas).toEqual([]);
  }, 120000);
});
