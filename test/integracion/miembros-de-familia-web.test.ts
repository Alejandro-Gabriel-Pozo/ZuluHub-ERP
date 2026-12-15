import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  agregarALaFamilia,
  cambiarElNombreEnLaFamilia,
  guardarLosInterruptores,
  quitarDeLaFamilia,
  verLaFamilia,
  verLosCandidatosDeFamilia,
  type DependenciasDeMiembrosDeFamiliaWeb,
} from "../../src/composicion/miembros-de-familia-web";
import {
  montarCatalogo,
  nuevoId,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * La ficha de una familia de la web (`miembros-de-familia-web.ts`) contra una base real y los roles reales: ver la familia con sus productos (los tres roles), cambiar los interruptores y
 * agregar o quitar productos (gerente y administrador; el operador, no); el aislamiento entre empresas; que un producto está en una sola familia; los candidatos; y las reglas que no se
 * negocian: repetir no duplica (`yaEstaba`, una sola entrada de auditoría), una versión vieja no pisa, y dos pedidos a la vez se ponen en fila y un producto no queda en dos familias.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("la ficha de una familia desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDeMiembrosDeFamiliaWeb;
  let registrados: string[];
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    registrados = [];
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const familia = async (e: EscenarioDeCatalogo, nombre: string) => {
    const id = nuevoId();
    valorDe(await c.casos.crearFamilia(e.gerente, { id, nombre }));
    return id;
  };
  const producto = (e: EscenarioDeCatalogo, nombre?: string) =>
    productoDeBase(c.dueno, e.empresa, nombre === undefined ? {} : { nombre });
  const ficha = async (contexto: EscenarioDeCatalogo["gerente"], id: string) => {
    const r = await verLaFamilia(d, contexto, id);
    if (!r.ok) throw new Error(`se esperaba la ficha y vino ${r.error.codigo}`);
    return r.dato;
  };
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const datoDe = <D>(r: { ok: true; dato: D } | { ok: false; error: { codigo: string } }): D => {
    if (!r.ok) throw new Error(`se esperaba un resultado y vino ${r.error.codigo}`);
    return r.dato;
  };
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;
  const agregar = (
    contexto: EscenarioDeCatalogo["gerente"],
    familiaId: string,
    productoId: string,
    versionEsperada: number,
  ) => agregarALaFamilia(d, contexto, { familiaId, productoId, versionEsperada });
  const quitar = (
    contexto: EscenarioDeCatalogo["gerente"],
    familiaId: string,
    productoId: string,
    versionEsperada: number,
  ) => quitarDeLaFamilia(d, contexto, { familiaId, productoId, versionEsperada });

  it("la ficha trae la familia, sus interruptores y sus productos, y solo eso", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Cafés");
    const p = await producto(e, "Cortado");
    datoDe(await agregar(e.gerente, id, p, (await ficha(e.gerente, id)).version));

    const f = await ficha(e.gerente, id);

    expect(f).toMatchObject({
      id,
      nombre: "Cafés",
      activa: true,
      agruparEnCarta: false,
      agruparEnPos: false,
      miembros: [{ productoId: p, nombre: "Cortado", activo: true }],
    });
    expect(Object.keys(f).sort()).toEqual([
      "activa",
      "agruparEnCarta",
      "agruparEnPos",
      "formaElegida",
      "id",
      "mayorPrecioPrimero",
      "miembros",
      "nombre",
      "version",
    ]);
    expect(Object.keys(f.miembros[0] ?? {}).sort()).toEqual([
      "activo",
      "nombre",
      "nombreEnLaFamilia",
      "productoId",
    ]);
  });

  it("los tres roles ven la ficha; el operador no puede cambiar nada (SIN_PERMISO) y no se escribe ni se audita", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Postres");
    const p = await producto(e);
    const { version } = await ficha(e.gerente, id);
    for (const contexto of [e.gerente, e.administrador, e.operador]) {
      expect((await ficha(contexto, id)).id).toBe(id);
    }

    expect(codigoDe(await agregar(e.operador, id, p, version))).toBe("SIN_PERMISO");
    expect(
      codigoDe(
        await guardarLosInterruptores(d, e.operador, {
          familiaId: id,
          versionEsperada: version,
          agruparEnCarta: true,
          agruparEnPos: true,
        }),
      ),
    ).toBe("SIN_PERMISO");

    expect((await ficha(e.gerente, id)).miembros).toEqual([]);
    expect((await ficha(e.gerente, id)).agruparEnCarta).toBe(false);
    expect(await auditorias(e, "PRODUCTO_AGREGADO_A_FAMILIA")).toBe(0);
  });

  it("agregar y quitar: la pertenencia cambia, el producto sigue existiendo y la auditoría lo cuenta", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Bebidas");
    const p = await producto(e, "Gaseosa");

    expect(datoDe(await agregar(e.gerente, id, p, (await ficha(e.gerente, id)).version))).toEqual({
      familiaId: id,
      yaEstaba: false,
    });
    expect((await ficha(e.gerente, id)).miembros.map((m) => m.productoId)).toEqual([p]);

    expect(
      codigoDe(await quitar(e.administrador, id, p, (await ficha(e.gerente, id)).version)),
    ).toBe("OK");
    expect((await ficha(e.gerente, id)).miembros).toEqual([]);
    expect((await c.dueno.query("select 1 from producto where id = $1", [p])).rowCount).toBe(1);
    expect(await auditorias(e, "PRODUCTO_AGREGADO_A_FAMILIA")).toBe(1);
    expect(await auditorias(e, "PRODUCTO_QUITADO_DE_FAMILIA")).toBe(1);
  });

  it("los interruptores se fijan como estado y repetirlos no escribe ni audita otra vez", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Platos");
    const { version } = await ficha(e.gerente, id);
    const pedido = {
      familiaId: id,
      versionEsperada: version,
      agruparEnCarta: true,
      agruparEnPos: false,
    };

    const primera = datoDe(await guardarLosInterruptores(d, e.gerente, pedido));
    const segunda = datoDe(await guardarLosInterruptores(d, e.gerente, pedido));

    expect([primera.yaEstaba, segunda.yaEstaba]).toEqual([false, true]);
    expect(await ficha(e.gerente, id)).toMatchObject({ agruparEnCarta: true, agruparEnPos: false });
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
  });

  it("«Mayor precio primero» viaja con los interruptores como estado: se enciende, repetirlo no escribe ni audita, y un valor que no es sí o no es el genérico", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Vinos");
    const { version } = await ficha(e.gerente, id);
    const pedido = {
      familiaId: id,
      versionEsperada: version,
      agruparEnCarta: true,
      agruparEnPos: true,
      mayorPrecioPrimero: true,
    };
    const primera = datoDe(await guardarLosInterruptores(d, e.gerente, pedido));
    const segunda = datoDe(await guardarLosInterruptores(d, e.gerente, pedido));
    expect([primera.yaEstaba, segunda.yaEstaba]).toEqual([false, true]);
    expect(await ficha(e.gerente, id)).toMatchObject({ mayorPrecioPrimero: true });
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
    // Sin la clave no cambia lo que ya estaba.
    const sinClave = { ...pedido, versionEsperada: (await ficha(e.gerente, id)).version };
    delete (sinClave as { mayorPrecioPrimero?: boolean }).mayorPrecioPrimero;
    expect(datoDe(await guardarLosInterruptores(d, e.gerente, sinClave)).yaEstaba).toBe(true);
    expect(await ficha(e.gerente, id)).toMatchObject({ mayorPrecioPrimero: true });
    expect(
      codigoDe(
        await guardarLosInterruptores(d, e.gerente, { ...pedido, mayorPrecioPrimero: "si" }),
      ),
    ).toBe(GENERICO);
  });

  it("idempotencia: agregar lo que ya está y quitar lo que ya no está son yaEstaba y no escriben", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Entradas");
    const p = await producto(e);
    const v0 = (await ficha(e.gerente, id)).version;
    datoDe(await agregar(e.gerente, id, p, v0));
    const v1 = (await ficha(e.gerente, id)).version;

    expect(datoDe(await agregar(e.gerente, id, p, v1)).yaEstaba).toBe(true);
    datoDe(await quitar(e.gerente, id, p, v1));
    const v2 = (await ficha(e.gerente, id)).version;
    expect(datoDe(await quitar(e.gerente, id, p, v2)).yaEstaba).toBe(true);

    expect(await auditorias(e, "PRODUCTO_AGREGADO_A_FAMILIA")).toBe(1);
    expect(await auditorias(e, "PRODUCTO_QUITADO_DE_FAMILIA")).toBe(1);
  });

  it("una versión vieja no pisa lo que otra persona ya cambió (el genérico) y no escribe", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Sandwiches");
    const a = await producto(e);
    const b = await producto(e);
    const vista = (await ficha(e.gerente, id)).version;
    datoDe(await agregar(e.gerente, id, a, vista));

    const vieja = await agregar(e.administrador, id, b, vista);

    expect(codigoDe(vieja)).toBe(GENERICO);
    expect((await ficha(e.gerente, id)).miembros.map((m) => m.productoId)).toEqual([a]);
  });

  it("un producto está en una sola familia: agregarlo a otra es el genérico y no cambia nada", async () => {
    const e = await c.escenario();
    const una = await familia(e, "Una");
    const otra = await familia(e, "Otra");
    const p = await producto(e);
    datoDe(await agregar(e.gerente, una, p, (await ficha(e.gerente, una)).version));

    const r = await agregar(e.gerente, otra, p, (await ficha(e.gerente, otra)).version);

    expect(codigoDe(r)).toBe(GENERICO);
    expect((await ficha(e.gerente, otra)).miembros).toEqual([]);
    expect((await ficha(e.gerente, una)).miembros.map((m) => m.productoId)).toEqual([p]);
  });

  it("aislamiento: otra empresa no ve la familia ni puede cambiarla (el genérico, igual que una inexistente)", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const id = await familia(e, "Solo de A");
    const pAjeno = await producto(otra);
    const { version } = await ficha(e.gerente, id);

    const ver = await verLaFamilia(d, otra.gerente, id);
    const agregarAjeno = await agregar(otra.gerente, id, pAjeno, version);
    const inexistente = await agregar(otra.gerente, nuevoId(), pAjeno, 1);

    expect(codigoDe(ver)).toBe(GENERICO);
    expect(codigoDe(agregarAjeno)).toBe(GENERICO);
    expect(agregarAjeno).toEqual(inexistente);
    expect((await ficha(e.gerente, id)).miembros).toEqual([]);
  });

  it("concurrencia: el mismo agregado cuatro veces a la vez deja UN producto y UNA entrada de auditoría", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Helados");
    const p = await producto(e);
    const { version } = await ficha(e.gerente, id);

    const resultados = await Promise.all(
      [1, 2, 3, 4].map(() => agregar(e.gerente, id, p, version)),
    );

    expect(resultados.every((r) => r.ok || codigoDe(r) === GENERICO)).toBe(true);
    expect(resultados.some((r) => r.ok)).toBe(true);
    expect((await ficha(e.gerente, id)).miembros.map((m) => m.productoId)).toEqual([p]);
    expect(await auditorias(e, "PRODUCTO_AGREGADO_A_FAMILIA")).toBe(1);
  });

  it("concurrencia: el mismo producto a dos familias a la vez queda en UNA sola", async () => {
    const e = await c.escenario();
    const una = await familia(e, "Fría");
    const otra = await familia(e, "Caliente");
    const p = await producto(e);
    const [vUna, vOtra] = [
      (await ficha(e.gerente, una)).version,
      (await ficha(e.gerente, otra)).version,
    ];

    const [a, b] = await Promise.all([
      agregar(e.gerente, una, p, vUna),
      agregar(e.administrador, otra, p, vOtra),
    ]);

    expect([a, b].filter((r) => r.ok)).toHaveLength(1);
    const enUna = (await ficha(e.gerente, una)).miembros.length;
    const enOtra = (await ficha(e.gerente, otra)).miembros.length;
    expect(enUna + enOtra).toBe(1);
  });

  it("los candidatos son productos que se venden y están activos, sin los que ya están en la familia, y el que falta completar se ve", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Surtido");
    const dentro = await producto(e, "Dentro");
    const fuera = await producto(e, "Fuera");
    const insumo = await productoDeBase(c.dueno, e.empresa, { nombre: "Harina", clase: "INSUMO" });
    const inactivo = await productoDeBase(c.dueno, e.empresa, { nombre: "Viejo", activo: false });
    datoDe(await agregar(e.gerente, id, dentro, (await ficha(e.gerente, id)).version));

    const r = datoDe(
      await verLosCandidatosDeFamilia(d, e.gerente, { familiaId: id, texto: "", despues: "" }),
    );

    const ids = r.candidatos.map((x) => x.id);
    expect(ids).toContain(fuera);
    expect(ids).not.toContain(dentro);
    expect(ids).not.toContain(insumo);
    expect(ids).not.toContain(inactivo);
    expect(Object.keys(r.candidatos[0] ?? {}).sort()).toEqual(["faltaCompletar", "id", "nombre"]);
  });

  it("una forma inválida no llega a la base (el genérico) y una clave de más se rechaza entera", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Varios");
    const p = await producto(e);
    const { version } = await ficha(e.gerente, id);
    const respuestas = [
      await agregarALaFamilia(d, e.gerente, { familiaId: id, versionEsperada: version }),
      await agregarALaFamilia(d, e.gerente, { familiaId: "x", productoId: p, versionEsperada: 1 }),
      await agregarALaFamilia(d, e.gerente, {
        familiaId: id,
        productoId: p,
        versionEsperada: version,
        empresaId: e.empresa,
      }),
      await guardarLosInterruptores(d, e.gerente, { familiaId: id, versionEsperada: version }),
      await verLosCandidatosDeFamilia(d, e.gerente, { familiaId: id }),
      await verLaFamilia(d, e.gerente, "x"),
    ];
    for (const r of respuestas) expect(codigoDe(r)).toBe(GENERICO);
    expect((await ficha(e.gerente, id)).miembros).toEqual([]);
  });

  it("el nombre dentro de la familia: se ve en la ficha, repetir es yaEstaba, el repetido sale con su texto, el operador no puede y una forma inválida es el genérico", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Gaseosas");
    const a = await producto(e, "Coca-Cola Zero 500 cc");
    const b = await producto(e, "Coca-Cola Light 500 cc");
    let { version } = await ficha(e.gerente, id);
    for (const p of [a, b]) {
      version = datoDe(await agregar(e.gerente, id, p, version)).yaEstaba ? version : version + 1;
    }
    const poner = (
      productoId: string,
      nombreEnLaFamilia: string | null,
      versionEsperada = version,
    ) =>
      cambiarElNombreEnLaFamilia(d, e.gerente, {
        familiaId: id,
        productoId,
        versionEsperada,
        nombreEnLaFamilia,
      });
    expect(datoDe(await poner(a, "Zero"))).toEqual({ familiaId: id, yaEstaba: false });
    version += 1;
    expect(datoDe(await poner(a, "Zero", 1))).toEqual({ familiaId: id, yaEstaba: true });
    const r = await poner(b, "ZERO");
    expect(r.ok ? "OK" : r.error.codigo).toBe("CATALOGO_NOMBRE_EN_FAMILIA_REPETIDO");
    expect(r.ok ? null : r.error.campo).toBe("nombreEnLaFamilia");
    expect((await poner(b, "<b>")).ok).toBe(false);
    const miembros = (await ficha(e.gerente, id)).miembros;
    expect(miembros.find((m) => m.productoId === a)).toMatchObject({
      nombre: "Coca-Cola Zero 500 cc",
      nombreEnLaFamilia: "Zero",
    });
    expect(miembros.find((m) => m.productoId === b)?.nombreEnLaFamilia).toBeNull();
    const operador = await cambiarElNombreEnLaFamilia(d, e.operador, {
      familiaId: id,
      productoId: b,
      versionEsperada: version,
      nombreEnLaFamilia: "Light",
    });
    expect(codigoDe(operador)).toBe("SIN_PERMISO");
    const mal = await cambiarElNombreEnLaFamilia(d, e.gerente, {
      familiaId: id,
      productoId: b,
      versionEsperada: version,
    });
    expect(codigoDe(mal)).toBe(GENERICO);
    expect(await auditorias(e, "NOMBRE_EN_FAMILIA_CAMBIADO")).toBe(1);
  });
});
