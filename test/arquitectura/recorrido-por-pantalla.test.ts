import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { describirPagina, leerPaginasConArchivo, type Pagina } from "./alcanzabilidad-apoyo";
import {
  type EntradaDeLaRegla,
  evaluarRecorridoPorPantalla,
  leerVisitasDeRecorridos,
  paginasVisitadas,
} from "./recorrido-por-pantalla-apoyo";

/**
 * Regla «recorrido por pantalla» (diseño y límites en `recorrido-por-pantalla-apoyo.ts`). Toda página a la que apunta una función
 * `CON_PANTALLA` la visita un recorrido real (`test/recorrido/*.recorrido.ts`), o está pendiente en
 * `arquitectura/pantallas/paginas-sin-recorrido.json` con vencimiento de 90 días como máximo y cuenta que solo baja: una capacidad de
 * usuario nueva sin recorrido no entra.
 * Previene: servidor y pantalla «hechos» sin que nadie compruebe de punta a punta que se llega a la función (27/11/2026: tramos entregados
 * con sus pruebas de servidor y pantallas a las que nadie llegaba). Cada caso inyectado abajo rompe la regla: si se la debilita, esta
 * prueba se pone roja.
 */

const RAIZ = join(import.meta.dirname, "../..");
/** La cuenta más alta de pendientes que se aceptó jamás (estado inicial del 30/11/2026). Subirla exige cambiar esta línea a propósito, a la vista del PR. */
const TOPE_MAXIMO = 9;
const HOY = "2026-11-30";

const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

const pagina = (archivo: string): Pagina => {
  const p = describirPagina(archivo);
  if (p === undefined) throw new Error(`no es una página: ${archivo}`);
  return p;
};
const caja = pagina("apps/web/app/s/app/(operacion)/caja/page.tsx");
const ventas = pagina("apps/web/app/s/app/(operacion)/ventas/page.tsx");

const SANO: EntradaDeLaRegla = {
  paginas: [caja, ventas],
  conFunciones: new Set([caja.id, ventas.id]),
  visitadas: new Set([caja.id]),
  registro: {
    motivo: "Sin recorrido todavía.",
    pendientes: [{ ruta: ventas.id, vence: "2027-01-15" }],
  },
  topeMaximo: 1,
  hoy: HOY,
};
const con = (cambios: Partial<EntradaDeLaRegla>): EntradaDeLaRegla => ({ ...SANO, ...cambios });

describe("recorrido por pantalla: cada caso inyectado falla", () => {
  it("control: el mundo sano cumple", () => {
    expect(evaluarRecorridoPorPantalla(SANO)).toEqual([]);
  });

  it("una función CON_PANTALLA hacia una página sin recorrido ni pendiente falla, con el texto exacto", () => {
    const nueva = pagina("apps/web/app/s/app/(operacion)/compras/nueva/page.tsx");
    expect(
      evaluarRecorridoPorPantalla(
        con({
          paginas: [...SANO.paginas, nueva],
          conFunciones: new Set([...SANO.conFunciones, nueva.id]),
        }),
      ),
    ).toEqual([
      "web:/s/app/compras/nueva: tiene funciones CON_PANTALLA y ningún recorrido (test/recorrido/*.recorrido.ts) la visita; escribí el recorrido que parte del menú y llega a la función, o declarala pendiente con vence en paginas-sin-recorrido.json",
    ]);
  });

  it("una página sin funciones CON_PANTALLA no necesita recorrido", () => {
    const sola = pagina("apps/web/app/s/app/(operacion)/otra/page.tsx");
    expect(evaluarRecorridoPorPantalla(con({ paginas: [...SANO.paginas, sola] }))).toEqual([]);
  });

  it("la raíz cuenta solo si un recorrido navega a ella", () => {
    const inicio = pagina("apps/web/app/s/app/(operacion)/page.tsx");
    const visita = (codigo: string) =>
      paginasVisitadas([inicio], [{ archivo: "test/recorrido/x.recorrido.ts", codigo }], []);
    for (const codigo of ['await ir("/");', "await pagina.goto(`${mundo.url}/`);"]) {
      expect(visita(codigo), codigo).toEqual(new Set([inicio.id]));
    }
    for (const codigo of ['ruta.split("/");', 'await pedir("/");', 'await ir("/caja");']) {
      expect(visita(codigo), codigo).toEqual(new Set());
    }
  });

  it("una pendiente que ya tiene recorrido se saca", () => {
    expect(evaluarRecorridoPorPantalla(con({ visitadas: new Set([caja.id, ventas.id]) }))).toEqual([
      "web:/s/app/ventas: ya la visita un recorrido; sacala de las pendientes y bajá el tope",
    ]);
  });

  it("una pendiente vencida o a más de 90 días falla", () => {
    const f = (vence: string) =>
      evaluarRecorridoPorPantalla(
        con({ registro: { motivo: "x", pendientes: [{ ruta: ventas.id, vence }] } }),
      );
    expect(f("2026-11-29")).toEqual([
      "web:/s/app/ventas: la deuda venció el 2026-11-29 (hoy es 2026-11-30)",
    ]);
    expect(f("2027-03-01")).toEqual([
      "web:/s/app/ventas: vence el 2027-03-01, más de 90 días después de hoy (2026-11-30)",
    ]);
  });

  it("la cuenta de pendientes no puede pasar del máximo histórico", () => {
    expect(evaluarRecorridoPorPantalla(con({ topeMaximo: 0 }))).toEqual([
      "hay 1 pendientes y el máximo aceptado es 0; el total solo baja",
    ]);
  });
});

describe("recorrido por pantalla: cómo se lee la visita", () => {
  const visita = (codigo: string, apoyo: string[] = []) =>
    paginasVisitadas(
      [caja, ventas],
      [{ archivo: "test/recorrido/x.recorrido.ts", codigo }],
      apoyo.map((codigo, i) => ({ archivo: `apps/web/ui/ruta${i}.ts`, codigo })),
    );

  it("una dirección escrita o armada con una plantilla en el recorrido es una visita", () => {
    expect([...visita('await ir("/caja");')]).toEqual([caja.id]);
    expect([...visita("await ir(`/caja?x=${1}`);")]).toEqual([caja.id]);
  });

  it("una constante de ruta de las aplicaciones pasada a la función cuenta, resuelta", () => {
    expect([
      ...visita("await ir(RUTA_DE_LA_CAJA);", ['export const RUTA_DE_LA_CAJA = "/caja";']),
    ]).toEqual([caja.id]);
  });

  it("una dirección en el código de las aplicaciones, sin que el recorrido la use, NO es una visita", () => {
    expect([...visita("await ir('/otra');", ['export const f = () => "/caja";'])]).toEqual([]);
  });

  it("una dirección de otra página no visita esta", () => {
    expect([...visita('await ir("/ventas");')]).toEqual([ventas.id]);
  });
});

describe("recorrido por pantalla: el repositorio real", () => {
  it("toda página con funciones CON_PANTALLA tiene recorrido o está pendiente, y las pendientes no suben", () => {
    const paginas = leerPaginasConArchivo(RAIZ);
    const visitadas = leerVisitasDeRecorridos(RAIZ, paginas);
    expect(visitadas.size).toBeGreaterThan(30);
    const funciones = JSON.parse(
      readFileSync(join(RAIZ, "arquitectura/pantallas/funciones.json"), "utf8"),
    ) as { funciones: Record<string, { estado: string; ruta?: string }> };
    const conFunciones = new Set(
      Object.values(funciones.funciones)
        .filter((f) => f.estado === "CON_PANTALLA" && f.ruta !== undefined)
        .map((f) => f.ruta as string),
    );
    expect(
      evaluarRecorridoPorPantalla({
        paginas,
        conFunciones,
        visitadas,
        registro: JSON.parse(
          readFileSync(join(RAIZ, "arquitectura/pantallas/paginas-sin-recorrido.json"), "utf8"),
        ),
        topeMaximo: TOPE_MAXIMO,
        hoy: hoyEnArgentina(),
      }),
    ).toEqual([]);
  }, 120000);
});
