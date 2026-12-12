import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  guardarElPlano,
  verElPlano,
  type DependenciasDePlanoWeb,
} from "../../src/composicion/plano-web";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevoId, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * «Armar el salón» de la web (`plano-web.ts`) contra una base real y los roles reales: lo que la pantalla recibe (mesas con su versión y si tienen cuenta, figuras con su versión), que guardar dos veces es una sola vez, que la
 * sucursal la fija el servidor (vacía cierra), que el operador mira y no guarda, que un pedido mal formado y los rechazos del plano salen como el genérico (la mesa con cuenta abierta no se mueve) y que dos editores a la vez no se
 * pisan (gana uno; el otro recibe el rechazo, sin escribir nada).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("plano de la web", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let registrados: string[];
  let d: DependenciasDePlanoWeb;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    e = await m.escenario();
    registrados = [];
    d = {
      casosDeUso: () => m.salon,
      consultas: () => m.consultasDeSalon,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const mesaNueva = (id: string, numero: number, columna: number, fila: number) => ({
    accion: "CREAR_MESA",
    mesaId: id,
    numero,
    forma: "REDONDA",
    tamano: "CHICA",
    columna,
    fila,
  });
  const figuraNueva = (
    id: string,
    tipo: string,
    columna: number,
    fila: number,
    ancho: number,
    alto: number,
  ) => ({
    accion: "CREAR",
    figuraId: id,
    tipo,
    columna,
    fila,
    ancho,
    alto,
  });
  const guardar = (cambios: readonly object[], contexto = e.gerente, sucursal = e.sucursal) =>
    guardarElPlano(d, contexto, sucursal, { cambios });
  const codigo = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? null : (r.error?.codigo ?? null);

  it("lo que recibe la pantalla: mesas con versión y estado, figuras con versión; nada más", async () => {
    const mesa = nuevoId();
    const figura = nuevoId();
    expect(
      await guardar([mesaNueva(mesa, 1, 1, 1), figuraNueva(figura, "BARRA", 1, 8, 5, 2)]),
    ).toMatchObject({ ok: true });
    const plano = await verElPlano(d, e.gerente, e.sucursal);
    expect(plano.ok).toBe(true);
    if (!plano.ok) return;
    expect(Object.keys(plano.dato.mesas.find((x) => x.id === mesa) ?? {}).sort()).toEqual(
      [
        "columna",
        "conCuenta",
        "estado",
        "fila",
        "forma",
        "id",
        "numero",
        "tamano",
        "version",
      ].sort(),
    );
    expect(plano.dato.mesas.find((x) => x.id === mesa)).toMatchObject({
      numero: 1,
      version: 1,
      estado: "LIBRE",
      conCuenta: false,
    });
    expect(Object.keys(plano.dato.figuras.find((x) => x.id === figura) ?? {}).sort()).toEqual(
      ["alto", "ancho", "columna", "fila", "id", "tipo", "version"].sort(),
    );
  });

  it("guardar dos veces el mismo pedido es una sola vez (los ids de lo nuevo los manda la pantalla)", async () => {
    const e2 = await m.escenario();
    const mesa = nuevoId();
    const figura = nuevoId();
    const pedido = [mesaNueva(mesa, 5, 3, 3), figuraNueva(figura, "PARED", 8, 1, 4, 1)];
    const a = await guardarElPlano(d, e2.gerente, e2.sucursal, { cambios: pedido });
    const b = await guardarElPlano(d, e2.gerente, e2.sucursal, { cambios: pedido });
    expect(a).toMatchObject({
      ok: true,
      dato: { mesas: [{ yaExistia: false }], figuras: [{ yaExistia: false }] },
    });
    expect(b).toMatchObject({
      ok: true,
      dato: { mesas: [{ yaExistia: true }], figuras: [{ yaExistia: true }] },
    });
    expect(await m.contar("select count(*) as n from mesa where id = $1", [mesa])).toBe(1);
    expect(
      await m.contar("select count(*) as n from figura_de_salon where id = $1", [figura]),
    ).toBe(1);
  });

  it("la mesa con cuenta abierta sale con `conCuenta` y no se mueve (el genérico); el operador mira y no guarda; sin sucursal, el genérico", async () => {
    const e2 = await m.escenario();
    const mesa = nuevoId();
    expect(
      await guardarElPlano(d, e2.gerente, e2.sucursal, { cambios: [mesaNueva(mesa, 9, 1, 1)] }),
    ).toMatchObject({ ok: true });
    await m.casos.abrirCuenta(e2.gerente, {
      cuentaId: nuevoId(),
      sucursalId: e2.sucursal,
      ancla: { tipo: "salon.mesa", id: mesa },
    });
    const plano = await verElPlano(d, e2.gerente, e2.sucursal);
    expect(plano.ok && plano.dato.mesas.find((x) => x.id === mesa)).toMatchObject({
      conCuenta: true,
    });
    const mover = {
      accion: "CAMBIAR_MESA",
      mesaId: mesa,
      versionEsperada: 1,
      numero: 9,
      columna: 6,
      fila: 6,
    };
    expect(codigo(await guardarElPlano(d, e2.gerente, e2.sucursal, { cambios: [mover] }))).toBe(
      GENERICO,
    );
    expect(
      await m.contar("select count(*) as n from mesa where id = $1 and columna = 1 and fila = 1", [
        mesa,
      ]),
    ).toBe(1);
    expect(
      codigo(
        await guardarElPlano(d, e2.operador, e2.sucursal, {
          cambios: [mesaNueva(nuevoId(), 40, 8, 8)],
        }),
      ),
    ).not.toBeNull();
    expect((await verElPlano(d, e2.operador, e2.sucursal)).ok).toBe(true);
    expect(
      codigo(
        await guardarElPlano(d, e2.gerente, "", { cambios: [mesaNueva(nuevoId(), 41, 8, 8)] }),
      ),
    ).toBe(GENERICO);
    expect(codigo(await verElPlano(d, e2.gerente, ""))).toBe(GENERICO);
  });

  it("un pedido mal formado sale como el genérico y no escribe; lo que el pedido trae de más (la empresa, la sucursal) se descarta", async () => {
    const e2 = await m.escenario();
    const otra = await m.escenario();
    for (const crudo of [
      null,
      {},
      { cambios: [] },
      { cambios: [{ accion: "BORRAR_TODO" }] },
      { cambios: "x" },
    ]) {
      expect(codigo(await guardarElPlano(d, e2.gerente, e2.sucursal, crudo))).toBe(GENERICO);
    }
    const mesa = nuevoId();
    const r = await guardarElPlano(d, e2.gerente, e2.sucursal, {
      empresaId: otra.empresa,
      cambios: [
        { ...mesaNueva(mesa, 1, 1, 1), sucursalId: otra.sucursal, empresaId: otra.empresa },
      ],
    });
    expect(r.ok).toBe(true);
    expect(
      await m.contar("select count(*) as n from mesa where id = $1 and sucursal_id = $2", [
        mesa,
        e2.sucursal,
      ]),
    ).toBe(1);
    expect(
      await m.contar("select count(*) as n from mesa where empresa_id = $1", [otra.empresa]),
    ).toBe(0);
  });

  it("dos editores a la vez con la misma versión: gana uno, el otro recibe el rechazo y no escribe nada", async () => {
    const e2 = await m.escenario();
    const figura = nuevoId();
    expect(
      await guardarElPlano(d, e2.gerente, e2.sucursal, {
        cambios: [figuraNueva(figura, "BARRA", 1, 1, 4, 2)],
      }),
    ).toMatchObject({ ok: true });
    const cambiar = (columna: number) => ({
      accion: "CAMBIAR",
      figuraId: figura,
      versionEsperada: 1,
      columna,
      fila: 5,
      ancho: 4,
      alto: 2,
    });
    const [x, y] = await Promise.all([
      guardarElPlano(d, e2.gerente, e2.sucursal, { cambios: [cambiar(3)] }),
      guardarElPlano(d, e2.administrador, e2.sucursal, { cambios: [cambiar(8)] }),
    ]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    expect(codigo(x.ok ? y : x)).toBe(GENERICO);
    expect(await m.contar("select version as n from figura_de_salon where id = $1", [figura])).toBe(
      2,
    );
    expect(
      await m.contar("select count(*) as n from figura_celda where figura_id = $1 and activa", [
        figura,
      ]),
    ).toBe(8);
  });
});
