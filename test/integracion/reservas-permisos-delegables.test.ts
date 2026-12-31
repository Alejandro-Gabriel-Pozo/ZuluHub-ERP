import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { MODULO_DE_RESERVAS } from "../../src/capacidades/modulos/catalogo-reservas";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Todo permiso de Reservas se puede delegar al operador (dueño, 22/12/2026: «Los permisos tienen que ser delegables al operador igual»). Delegar es sumar la acción en Roles: lo único que lo
 * impide es un piso `SOLO_GERENTE` en la base; una acción que de fábrica sea solo del gerente se avisa acá, salvo las que el dueño pidió así (`SOLO_GERENTE_DE_FABRICA`, sin piso: se delegan igual). Previene: que una acción nueva de Reservas quede bloqueada para
 * el operador por código. No ve: un tope por rol escrito dentro de un caso de uso (lo cubre la prueba de punta a punta para el precio y la cortesía).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const ACCIONES = Object.keys(MODULO_DE_RESERVAS.acciones) as (keyof typeof PERMISOS_DE_EMPRESA)[];

/** De fábrica solo del gerente por decisión del dueño, delegables en un rol propio: «no se presentó» el mismo día de la entrada (DEC-RES-140) y encender el cobro de señas (DEC-RES-137). */
const SOLO_GERENTE_DE_FABRICA: ReadonlySet<string> = new Set([
  "estadias.marcar_no_show_anticipado",
  "reservas.configurar_cobro_de_senas",
]);

/** Las acciones que no se podrían delegar. */
const noDelegables = (
  acciones: readonly string[],
  rolesDeFabrica: (accion: string) => readonly string[],
  soloGerente: ReadonlySet<string>,
): string[] =>
  acciones.filter(
    (a) =>
      soloGerente.has(a) ||
      (!SOLO_GERENTE_DE_FABRICA.has(a) && !rolesDeFabrica(a).includes("ADMINISTRADOR")),
  );

const deFabrica = (a: string): readonly string[] =>
  PERMISOS_DE_EMPRESA[a as keyof typeof PERMISOS_DE_EMPRESA];

it("violación inyectada: una acción solo del gerente o con piso se detecta", () => {
  expect(noDelegables(["a", "b"], () => ["GERENTE", "ADMINISTRADOR"], new Set(["b"]))).toEqual([
    "b",
  ]);
  expect(noDelegables(["a"], () => ["GERENTE"], new Set())).toEqual(["a"]);
});

describe.skipIf(base === null)("reservas: permisos delegables", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 4);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const delegado = (acciones: readonly string[]) =>
    personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones,
      ahora: ahoraDeLaCorrida(),
    });

  it("ninguna acción de Reservas tiene piso, solo las que pidió el dueño son del gerente, y un rol propio las admite todas", async () => {
    const pisos = await dueno.query<{ accion: string }>(
      "select accion from piso_de_plataforma where tipo = 'SOLO_GERENTE'",
    );
    expect(ACCIONES.length).toBeGreaterThan(0);
    expect(noDelegables(ACCIONES, deFabrica, new Set(pisos.rows.map((p) => p.accion)))).toEqual([]);
    await delegado(ACCIONES);
  });

  it("un operador con la cortesía delegada la da; con el ajuste delegado escribe un precio", async () => {
    const tipo = await casos.crearTipoDeHabitacion(m.ctx(), {
      id: randomUUID(),
      sucursalId: m.sucursal,
      nombre: nombreUnico("Tipo"),
      encuadre: "HOSPEDAJE",
      capacidad: {
        maximoAdultos: 2,
        maximoMenores: 0,
        plazas: 2,
        plazasEnCamaCompartida: 0,
        maximoCamasExtra: 0,
        maximoCunas: 0,
      },
    });
    if (!tipo.ok) throw new Error(JSON.stringify(tipo.error));
    const producto = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    const dia = (n: number): string => {
      const r = sumarDiasCiviles(hoyDeNegocio(), n);
      if (!r.ok) throw new Error(r.error);
      return r.valor;
    };
    const estadia = async () => {
      const h = await casos.crearHabitacion(m.ctx(), {
        id: randomUUID(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo.valor.tipo.id,
      });
      if (!h.ok) throw new Error(JSON.stringify(h.error));
      const e = await casos.crearEstadia(m.ctx(), {
        id: randomUUID(),
        habitacionId: h.valor.habitacion.id,
        entrada: dia(5),
        salida: dia(7),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      });
      if (!e.ok) throw new Error(JSON.stringify(e.error));
      return e.valor.estadia.id;
    };
    const pactar = (estadiaId: string, total: string) => ({
      id: randomUUID(),
      estadiaId,
      productoId: producto,
      total,
      motivoDeCortesia: total === "0" ? "Atención" : null,
    });
    const conCortesia = await delegado(["estadias.dar_cortesia"]);
    const conAjuste = await delegado(["estadias.ajustar_precio"]);
    expect((await casos.pactarPrecio(conCortesia, pactar(await estadia(), "0"))).ok).toBe(true);
    expect((await casos.pactarPrecio(conAjuste, pactar(await estadia(), "100"))).ok).toBe(true);
    // Y cada permiso es el suyo: no se cubren entre sí.
    expect(await casos.pactarPrecio(conCortesia, pactar(await estadia(), "100"))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await casos.pactarPrecio(conAjuste, pactar(await estadia(), "0"))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
  });
});
