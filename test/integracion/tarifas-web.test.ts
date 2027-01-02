import { crearAsignacionDeBase } from "./fixtures-identidad";
import {
  desvincularLaSucursal,
  vincularLasSucursales,
} from "../../src/composicion/acciones-de-vinculos-web";
import {
  crearConsultasDeEmpresas,
  crearConsultasDeGrupos,
} from "../../src/modulos/empresas/publico";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  agregarElFeriado,
  darDeBajaElFeriado,
  verLosFeriados,
} from "../../src/composicion/feriados-de-tarifas-web";
import { agregarLaRegla, quitarLaRegla } from "../../src/composicion/reglas-de-tarifas-web";
import {
  agregarElConcepto,
  agregarLaTemporada,
  cambiarElEstadoDeLaTarifa,
  cargarLosPrecios,
  crearLaTarifa,
  darDeBajaLaTemporada,
  editarLaTarifa,
  quitarElConcepto,
  verLasTarifas,
  verLaTarifa,
  type DependenciasDeTarifasWeb,
} from "../../src/composicion/tarifas-web";
import { crearConsultasDeCatalogo } from "../../src/modulos/catalogo/publico";
import {
  crearCasosDeUsoDeTarifas,
  crearConsultasDeTarifas,
  MAXIMO_DE_VALORES_POR_CARGA,
} from "../../src/modulos/tarifas/publico";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La pantalla «Tarifas» (`tarifas-web.ts`, DEC-RES-077) contra una base real y los roles reales: lo que recibe (lista blanca), que repetir el alta con las mismas claves deja una sola, que la
 * versión vieja sale con «Otra persona cambió esta tarifa» sin pisar nada (también con dos personas a la vez), que la tarifa de otra sucursal u otra empresa sale como inexistente y que el
 * operador mira pero no cambia.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const REGLAS = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" as const },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("tarifas de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeTarifasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let alojamiento: string;
  let operador: () => ContextoOperativo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    const casos = crearCasosDeUsoDeTarifas({ transacciones: entorno, reglas: REGLAS });
    const consultas = crearConsultasDeTarifas({ transacciones: entorno, reglas: REGLAS });
    const reservas = armarConsultasDeReservas(entorno, REGLAS);
    const empresas = crearConsultasDeEmpresas({ transacciones: entornoBase, reglas: REGLAS });
    d = {
      sucursales: () => empresas,
      grupos: () => crearConsultasDeGrupos({ transacciones: entornoBase, reglas: REGLAS }),
      reservas: () => reservas,
      casosDeUso: () => casos,
      consultas: () => consultas,
      catalogo: () => ({
        productosVendibles: async () => ({
          ok: true,
          valor: (
            await dueno.query<{ id: string; nombre: string }>(
              "select id, nombre from producto where empresa_id = $1 and activo and se_vende",
              [a.empresa],
            )
          ).rows,
        }),
      }),
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    a = await crearMundoDeReservas(entornoBase, dueno);
    b = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [a.empresa],
      )
    ).rows[0]?.id as string;
    alojamiento = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Alojamiento") });
    const deOperador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    operador = () => deOperador();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
  const dato = <T>(r: Respuesta<T>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
    return r.dato;
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const pedido = (nombre = nombreUnico("Rack")) => ({
    claveDeCreacion: randomUUID(),
    claveDelConcepto: randomUUID(),
    nombre,
    redondeo: "100",
    productoId: alojamiento,
    cobro: "POR_ARMADO",
  });
  const nueva = async (nombre?: string) =>
    dato(await crearLaTarifa(d, a.ctx(), a.sucursal, pedido(nombre))).tarifaId;

  const sucursalNueva = async (nombre = nombreUnico("Suc")) =>
    (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [a.empresa, nombre],
      )
    ).rows[0]?.id as string;
  const vinculosDe = async (tarifaId: string) =>
    dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId));
  const vinculo = (tarifaId: string, versionEsperada: number, sucursales: string[]) => ({
    claveDeCreacion: randomUUID(),
    tarifaId,
    versionEsperada,
    sucursales,
  });
  const vinculadasDe = (tarifaId: string) =>
    contar(
      "select count(*) as n from tarifa where compartida_id = (select compartida_id from tarifa where id = $1)",
      [tarifaId],
    );

  describe("sucursales vinculadas", () => {
    it("ofrece las otras sucursales de SU empresa; vincular dos veces es una vinculación; desvincular dos veces, una", async () => {
      const lago = await sucursalNueva();
      const nombre = nombreUnico("Compartible");
      const tarifaId = await nueva(nombre);
      const antes = (await vinculosDe(tarifaId)).vinculos;
      expect(antes.cantidad).toBe(0);
      expect(antes.candidatas.map((c) => c.sucursalId)).toContain(lago);
      expect(antes.candidatas.map((c) => c.sucursalId)).not.toContain(a.sucursal);
      expect(antes.candidatas.map((c) => c.sucursalId)).not.toContain(b.sucursal);

      const p = vinculo(tarifaId, 1, [lago]);
      expect(dato(await vincularLasSucursales(d, a.ctx(), a.sucursal, p)).yaExistia).toBe(false);
      expect(dato(await vincularLasSucursales(d, a.ctx(), a.sucursal, p)).yaExistia).toBe(true);
      expect(await vinculadasDe(tarifaId)).toBe(2);
      expect(await contar("select count(*) as n from tarifa where nombre = $1", [nombre])).toBe(2);

      const ficha = await vinculosDe(tarifaId);
      expect(ficha.compartida).toBe(true);
      expect(ficha.vinculos.cantidad).toBe(2);
      const otra = ficha.vinculos.vinculadas.find((v) => v.tarifaId !== tarifaId)!;
      const sacar = { tarifaId, miembroId: otra.tarifaId, versionEsperada: otra.version };
      expect(dato(await desvincularLaSucursal(d, a.ctx(), a.sucursal, sacar)).yaEstaba).toBe(false);
      expect(dato(await desvincularLaSucursal(d, a.ctx(), a.sucursal, sacar)).yaEstaba).toBe(true);
      expect((await vinculosDe(tarifaId)).vinculos.cantidad).toBe(0);
    });

    it("dos personas vinculan la misma sucursal a la vez: entra una y la otra recibe el aviso", async () => {
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        const destino = await sucursalNueva();
        const tarifaId = await nueva();
        const [x, y] = await Promise.all([
          vincularLasSucursales(d, a.ctx(), a.sucursal, vinculo(tarifaId, 1, [destino])),
          vincularLasSucursales(d, a.ctx(), a.sucursal, vinculo(tarifaId, 1, [destino])),
        ]);
        expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
        expect(codigo(x.ok ? y : x)).toBe("RESERVAS_TARIFA_CAMBIO");
        expect(await vinculadasDe(tarifaId)).toBe(2);
      }
    });

    it("el operador no vincula ni desvincula, y una sucursal de otra empresa no entra", async () => {
      const destino = await sucursalNueva();
      const tarifaId = await nueva();
      const p = vinculo(tarifaId, 1, [destino]);
      expect(codigo(await vincularLasSucursales(d, operador(), a.sucursal, p))).not.toBeNull();
      expect(
        codigo(
          await desvincularLaSucursal(d, operador(), a.sucursal, {
            tarifaId,
            miembroId: tarifaId,
            versionEsperada: 1,
          }),
        ),
      ).not.toBeNull();
      expect(
        codigo(
          await vincularLasSucursales(d, a.ctx(), a.sucursal, vinculo(tarifaId, 1, [b.sucursal])),
        ),
      ).not.toBeNull();
      expect(
        codigo(await vincularLasSucursales(d, a.ctx(), a.sucursal, vinculo(tarifaId, 1, []))),
      ).toBe(GENERICO);
      expect(
        await contar(
          "select count(*) as n from tarifa where compartida_id is not null and id = $1",
          [tarifaId],
        ),
      ).toBe(0);
    });

    it("recepción con una sucursal cerrada en el grupo sigue viendo la ficha de la suya", async () => {
      const cerrada = await sucursalNueva();
      const tarifaId = await nueva();
      dato(await vincularLasSucursales(d, a.ctx(), a.sucursal, vinculo(tarifaId, 1, [cerrada])));
      const contexto = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
      await crearAsignacionDeBase(dueno, a.empresa, contexto().personaId as string, cerrada);
      await dueno.query("update sucursal set activa = false where id = $1", [cerrada]);
      try {
        const ficha = await verLaTarifa(d, contexto(), a.sucursal, tarifaId);
        expect(codigo(ficha)).toBeNull();
      } finally {
        await dueno.query("update sucursal set activa = true where id = $1", [cerrada]);
      }
    });

    it("avisa antes de enviar: el nombre ya usado en la sucursal destino", async () => {
      const destino = await sucursalNueva();
      const nombre = nombreUnico("Ocupada");
      const tarifaId = await nueva(nombre);
      dato(await crearLaTarifa(d, a.ctx(), destino, pedido(nombre.toUpperCase())));
      const candidata = (await vinculosDe(tarifaId)).vinculos.candidatas.find(
        (c) => c.sucursalId === destino,
      );
      expect(candidata?.nombreOcupado).toBe(true);
      expect(
        codigo(
          await vincularLasSucursales(d, a.ctx(), a.sucursal, vinculo(tarifaId, 1, [destino])),
        ),
      ).toBe("RESERVAS_TARIFA_YA_EXISTE");
    });
  });

  it("el alta repetida con las mismas claves deja una sola tarifa; la lista entrega solo lo permitido", async () => {
    const p = pedido();
    const uno = dato(await crearLaTarifa(d, a.ctx(), a.sucursal, p));
    const dos = dato(await crearLaTarifa(d, a.ctx(), a.sucursal, p));
    expect([uno.yaExistia, dos.yaExistia, dos.tarifaId]).toEqual([false, true, uno.tarifaId]);
    expect(await contar("select count(*) as n from tarifa where nombre = $1", [p.nombre])).toBe(1);
    const fila = dato(await verLasTarifas(d, a.ctx(), a.sucursal)).tarifas.find(
      (t) => t.id === uno.tarifaId,
    );
    expect(fila).toEqual({
      id: uno.tarifaId,
      nombre: p.nombre,
      redondeo: "100",
      pausada: false,
      compartida: false,
      version: 1,
    });
  });

  it("un nombre repetido sale con su texto y no escribe", async () => {
    const nombre = nombreUnico("Repetida");
    await nueva(nombre);
    expect(codigo(await crearLaTarifa(d, a.ctx(), a.sucursal, pedido(nombre)))).toBe(
      "RESERVAS_TARIFA_YA_EXISTE",
    );
  });

  it("dos personas editan a la vez la misma versión: una guarda y la otra recibe el aviso", async () => {
    const tarifaId = await nueva();
    const editar = (nombre: string) =>
      editarLaTarifa(d, a.ctx(), a.sucursal, {
        tarifaId,
        versionEsperada: 1,
        nombre,
        redondeo: "10",
      });
    const resultados = await Promise.all([editar(nombreUnico("Una")), editar(nombreUnico("Otra"))]);
    expect(resultados.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
    expect(dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).version).toBe(2);
  });

  it("pausar dos veces es una sola vez; reactivar vuelve", async () => {
    const tarifaId = await nueva();
    const estado = (version: number, activa: boolean) =>
      cambiarElEstadoDeLaTarifa(
        d,
        a.ctx(),
        a.sucursal,
        { tarifaId, versionEsperada: version },
        activa,
      );
    expect(dato(await estado(1, false)).yaEstaba).toBe(false);
    expect(dato(await estado(1, false)).yaEstaba).toBe(true);
    expect(dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).pausada).toBe(true);
    expect(dato(await estado(2, true)).yaEstaba).toBe(false);
  });

  it("la tarifa de otra sucursal o de otra empresa no se ve ni se cambia; sin sucursal no hay nada", async () => {
    const tarifaId = await nueva();
    expect(codigo(await verLaTarifa(d, a.ctx(), norte, tarifaId))).toBe(GENERICO);
    expect(codigo(await verLaTarifa(d, b.ctx(), b.sucursal, tarifaId))).toBe(GENERICO);
    expect(
      codigo(
        await cambiarElEstadoDeLaTarifa(d, a.ctx(), norte, { tarifaId, versionEsperada: 1 }, false),
      ),
    ).toBe(GENERICO);
    expect(codigo(await verLasTarifas(d, a.ctx(), ""))).toBe(GENERICO);
    expect(codigo(await crearLaTarifa(d, a.ctx(), "", pedido()))).toBe(GENERICO);
    expect(dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).pausada).toBe(false);
  });

  it("el operador mira pero no crea, edita ni pausa", async () => {
    const tarifaId = await nueva();
    expect(dato(await verLaTarifa(d, operador(), a.sucursal, tarifaId)).id).toBe(tarifaId);
    expect((await crearLaTarifa(d, operador(), a.sucursal, pedido())).ok).toBe(false);
    expect(
      (
        await cambiarElEstadoDeLaTarifa(
          d,
          operador(),
          a.sucursal,
          { tarifaId, versionEsperada: 1 },
          false,
        )
      ).ok,
    ).toBe(false);
  });

  const concepto = async (tarifaId: string, version: number, parcial = {}) => {
    const productoId = await productoDeBase(dueno, a.empresa, { nombre: nombreUnico("Extra") });
    return {
      claveDeCreacion: randomUUID(),
      tarifaId,
      versionEsperada: version,
      productoId,
      rol: "ADICIONAL",
      cobro: "POR_PERSONA_ADULTA",
      incluido: "on",
      ...parcial,
    };
  };
  const agregar = async (tarifaId: string, version: number, parcial = {}) =>
    agregarElConcepto(d, a.ctx(), a.sucursal, await concepto(tarifaId, version, parcial));
  const conceptosDe = async (tarifaId: string) =>
    dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).conceptos;
  const quitar = (tarifaId: string, version: number, conceptoId: string) =>
    quitarElConcepto(d, a.ctx(), a.sucursal, {
      tarifaId,
      versionEsperada: version,
      conceptoId,
    });

  it("agregar con la misma clave deja un solo concepto; la ficha lo entrega con su nombre", async () => {
    const tarifaId = await nueva();
    const p = await concepto(tarifaId, 1);
    const uno = dato(await agregarElConcepto(d, a.ctx(), a.sucursal, p));
    const dos = dato(await agregarElConcepto(d, a.ctx(), a.sucursal, p));
    expect([uno.yaExistia, dos.yaExistia]).toEqual([false, true]);
    const lista = await conceptosDe(tarifaId);
    expect(lista).toHaveLength(2);
    expect(lista.find((c) => c.id === p.claveDeCreacion)).toMatchObject({
      rol: "ADICIONAL",
      cobro: "POR_PERSONA_ADULTA",
      incluido: true,
    });
  });

  it("el mismo producto dos veces sale con su texto; un base no puede ir incluido", async () => {
    const tarifaId = await nueva();
    const repetido = await concepto(tarifaId, 1, {
      productoId: alojamiento,
      cobro: "POR_ARMADO",
    });
    expect(codigo(await agregarElConcepto(d, a.ctx(), a.sucursal, repetido))).toBe(
      "RESERVAS_CONCEPTO_YA_ESTA",
    );
    expect(codigo(await agregar(tarifaId, 1, { rol: "BASE" }))).toBe(GENERICO);
    expect(await conceptosDe(tarifaId)).toHaveLength(1);
  });

  it("quitar el último base lo frena el servidor; quitar dos veces es una", async () => {
    const tarifaId = await nueva();
    const [base] = await conceptosDe(tarifaId);
    expect(codigo(await quitar(tarifaId, 1, base?.id as string))).toBe("RESERVAS_CONCEPTO_BASE");
    const extra = dato(await agregar(tarifaId, 1)).conceptoId;
    expect(dato(await quitar(tarifaId, 2, extra)).yaEstaba).toBe(false);
    expect(dato(await quitar(tarifaId, 2, extra)).yaEstaba).toBe(true);
    expect(await conceptosDe(tarifaId)).toHaveLength(1);
  });

  it("dos «Quitar» a la vez de conceptos distintos: uno quita y el otro recibe el aviso", async () => {
    const tarifaId = await nueva();
    const uno = dato(await agregar(tarifaId, 1)).conceptoId;
    const dos = dato(await agregar(tarifaId, 2)).conceptoId;
    const r = await Promise.all([quitar(tarifaId, 3, uno), quitar(tarifaId, 3, dos)]);
    expect(r.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
    expect(await conceptosDe(tarifaId)).toHaveLength(2);
  });

  it("quitar a la vez que otra pestaña edita: una sola de las dos se escribe", async () => {
    const tarifaId = await nueva();
    const extra = dato(await agregar(tarifaId, 1)).conceptoId;
    const r = await Promise.all([
      quitar(tarifaId, 2, extra),
      editarLaTarifa(d, a.ctx(), a.sucursal, {
        tarifaId,
        versionEsperada: 2,
        nombre: nombreUnico("Otra"),
        redondeo: "10",
      }),
    ]);
    expect(r.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
  });

  it("el operador no agrega ni quita, y una tarifa de otra sucursal no se toca", async () => {
    const tarifaId = await nueva();
    const extra = dato(await agregar(tarifaId, 1)).conceptoId;
    expect(
      (await agregarElConcepto(d, operador(), a.sucursal, await concepto(tarifaId, 2))).ok,
    ).toBe(false);
    expect(
      codigo(
        await quitarElConcepto(d, a.ctx(), norte, {
          tarifaId,
          versionEsperada: 2,
          conceptoId: extra,
        }),
      ),
    ).toBe(GENERICO);
    expect(await conceptosDe(tarifaId)).toHaveLength(2);
  });

  const temporada = (
    tarifaId: string,
    version: number,
    desde = "2027-01-01",
    hasta = "2027-03-01",
  ) => ({
    claveDeCreacion: randomUUID(),
    tarifaId,
    versionEsperada: version,
    desde,
    hasta,
  });
  const temporadasDe = async (tarifaId: string) =>
    dato(await verLaTarifa(d, a.ctx(), a.sucursal, tarifaId)).temporadas;

  it("agregar con la misma clave deja una temporada; una que se cruza sale con su texto", async () => {
    const tarifaId = await nueva();
    const p = temporada(tarifaId, 1);
    const uno = dato(await agregarLaTemporada(d, a.ctx(), a.sucursal, p));
    const dos = dato(await agregarLaTemporada(d, a.ctx(), a.sucursal, p));
    expect([uno.yaExistia, dos.yaExistia]).toEqual([false, true]);
    expect(await temporadasDe(tarifaId)).toMatchObject([
      { id: p.claveDeCreacion, desde: "2027-01-01", hasta: "2027-03-01", precios: {} },
    ]);
    expect(
      codigo(
        await agregarLaTemporada(
          d,
          a.ctx(),
          a.sucursal,
          temporada(tarifaId, 2, "2027-02-28", "2027-04-01"),
        ),
      ),
    ).toBe("RESERVAS_TEMPORADA_SUPERPUESTA");
  });

  it("dos temporadas a la vez desde la misma versión: entra una; dar de baja dos veces es una", async () => {
    const tarifaId = await nueva();
    const r = await Promise.all([
      agregarLaTemporada(d, a.ctx(), a.sucursal, temporada(tarifaId, 1)),
      agregarLaTemporada(
        d,
        a.ctx(),
        a.sucursal,
        temporada(tarifaId, 1, "2027-05-01", "2027-06-01"),
      ),
    ]);
    expect(r.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
    const [una] = await temporadasDe(tarifaId);
    const baja = () =>
      darDeBajaLaTemporada(d, a.ctx(), a.sucursal, {
        tarifaId,
        versionEsperada: 2,
        temporadaId: una?.id as string,
      });
    expect(dato(await baja()).yaEstaba).toBe(false);
    expect(dato(await baja()).yaEstaba).toBe(true);
    expect(await temporadasDe(tarifaId)).toEqual([]);
  });

  it("un rol con tarifas.ver y sin productos.ver ve los nombres de SU tarifa, no el catálogo, y nada de otra empresa", async () => {
    const tarifaId = await nueva();
    const soloTarifas = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["tarifas.ver"],
      ahora: new Date(),
    });
    const vista = dato(await verLaTarifa(d, soloTarifas, a.sucursal, tarifaId));
    expect(vista.conceptos.map((c) => c.producto)).toEqual([expect.any(String)]);
    expect(vista.conceptos[0]?.producto).toContain("Alojamiento");
    const catalogo = await crearConsultasDeCatalogo({
      transacciones: entorno as unknown as Parameters<
        typeof crearConsultasDeCatalogo
      >[0]["transacciones"],
      reglas: REGLAS,
    }).productosVendibles(soloTarifas);
    expect(catalogo.ok).toBe(false);
    const ajena = dato(await crearLaTarifa(d, a.ctx(), a.sucursal, pedido())).tarifaId;
    expect(codigo(await verLaTarifa(d, b.ctx(), b.sucursal, ajena))).toBe(GENERICO);
  });

  // --- Precios (P3b) ---------------------------------------------------------

  /** Un tipo de habitación de la sucursal, creado por su caso de uso. */
  const tipoNuevo = async (maximoAdultos = 2) => {
    const r = await armarCasosDeReservas(entorno, REGLAS).crearTipoDeHabitacion(a.ctx(), {
      id: randomUUID(),
      sucursalId: a.sucursal,
      nombre: nombreUnico("Tipo"),
      encuadre: "HOSPEDAJE",
      capacidad: {
        maximoAdultos,
        maximoMenores: 0,
        plazas: maximoAdultos,
        plazasEnCamaCompartida: 0,
        maximoCamasExtra: 0,
        maximoCunas: 0,
      },
    });
    if (!r.ok) throw new Error(`el tipo no se creó: ${JSON.stringify(r.error)}`);
    return r.valor.tipo;
  };
  /** Una tarifa cuyo concepto base se cobra por cantidad de adultos, con una temporada (versión 2). */
  const conTemporada = async () => {
    const alta = { ...pedido(), cobro: "POR_CANTIDAD_DE_ADULTOS" };
    const tarifaId = dato(await crearLaTarifa(d, a.ctx(), a.sucursal, alta)).tarifaId;
    const t = temporada(tarifaId, 1);
    dato(await agregarLaTemporada(d, a.ctx(), a.sucursal, t));
    return { tarifaId, temporadaId: t.claveDeCreacion };
  };
  const celda = (categoriaId: string, adultos: number, importe: string | null = "70000") => ({
    categoriaId,
    productoId: alojamiento,
    clave: "ADULTOS",
    adultos,
    armadoId: null,
    importe,
  });
  const carga = (
    t: Awaited<ReturnType<typeof conTemporada>>,
    version: number,
    cambios: ReturnType<typeof celda>[],
  ) => ({ claveDeCreacion: randomUUID(), ...t, versionEsperada: version, cambios });
  const filas = (tarifaId: string) =>
    contar("select count(*) as n from valor_de_tarifa where tarifa_id = $1", [tarifaId]);
  const temporadaDe = async (tarifaId: string, ctx = a.ctx()) => {
    const ficha = dato(await verLaTarifa(d, ctx, a.sucursal, tarifaId));
    return { ...ficha.temporadas[0]!, casillas: ficha.casillas, version: ficha.version };
  };

  it("guardar, repetir el mismo envío, «sin cargo», retirar y «faltan precios»", async () => {
    const tipo = await tipoNuevo();
    const t = await conTemporada();
    const antes = await temporadaDe(t.tarifaId);
    expect(antes.sinPrecio).toContain(tipo.nombre);
    expect(antes.casillas?.filter((c) => c.categoriaId === tipo.id).map((c) => c.adultos)).toEqual([
      1, 2,
    ]);

    const p = carga(t, 2, [celda(tipo.id, 1), celda(tipo.id, 2, "0")]);
    const uno = dato(await cargarLosPrecios(d, a.ctx(), a.sucursal, p));
    const dos = dato(await cargarLosPrecios(d, a.ctx(), a.sucursal, p));
    expect([uno, dos]).toEqual([
      { cargados: 2, yaExistia: false },
      { cargados: 2, yaExistia: true },
    ]);
    expect(await filas(t.tarifaId)).toBe(2);
    const despues = await temporadaDe(t.tarifaId);
    expect(despues.version).toBe(3);
    expect(despues.sinPrecio).not.toContain(tipo.nombre);
    expect(Object.values(despues.precios).sort()).toEqual(["0.00", "70000.00"]);

    dato(await cargarLosPrecios(d, a.ctx(), a.sucursal, carga(t, 3, [celda(tipo.id, 1, null)])));
    const retirado = await temporadaDe(t.tarifaId);
    expect(Object.values(retirado.precios)).toEqual(["0.00"]);
    expect(retirado.sinPrecio).toContain(tipo.nombre);
  });

  it("dos personas guardan precios a la vez desde la misma versión: entra una sola", async () => {
    const tipo = await tipoNuevo();
    const t = await conTemporada();
    const r = await Promise.all([
      cargarLosPrecios(d, a.ctx(), a.sucursal, carga(t, 2, [celda(tipo.id, 1, "100")])),
      cargarLosPrecios(d, a.ctx(), a.sucursal, carga(t, 2, [celda(tipo.id, 1, "200")])),
    ]);
    expect(r.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
    expect(await filas(t.tarifaId)).toBe(1);
  });

  it("el tope de una carga: uno más se rechaza entero y sin escribir; el tope justo entra", async () => {
    const t = await conTemporada();
    const porTipo = 99;
    const tipos: string[] = [];
    while (tipos.length * porTipo <= MAXIMO_DE_VALORES_POR_CARGA)
      tipos.push((await tipoNuevo()).id);
    const celdas = tipos.flatMap((id) =>
      Array.from({ length: porTipo }, (_, i) => celda(id, i + 1)),
    );
    const demas = carga(t, 2, celdas.slice(0, MAXIMO_DE_VALORES_POR_CARGA + 1));
    expect(codigo(await cargarLosPrecios(d, a.ctx(), a.sucursal, demas))).toBe(GENERICO);
    expect(await filas(t.tarifaId)).toBe(0);
    const justo = carga(t, 2, celdas.slice(0, MAXIMO_DE_VALORES_POR_CARGA));
    expect(dato(await cargarLosPrecios(d, a.ctx(), a.sucursal, justo)).cargados).toBe(
      MAXIMO_DE_VALORES_POR_CARGA,
    );
    expect(await filas(t.tarifaId)).toBe(MAXIMO_DE_VALORES_POR_CARGA);
  });

  it("el operador ve los precios pero no los guarda; otra sucursal u otra empresa, tampoco", async () => {
    const tipo = await tipoNuevo();
    const t = await conTemporada();
    const p = carga(t, 2, [celda(tipo.id, 1)]);
    expect((await temporadaDe(t.tarifaId, operador())).casillas).not.toBeNull();
    expect((await cargarLosPrecios(d, operador(), a.sucursal, p)).ok).toBe(false);
    expect(codigo(await cargarLosPrecios(d, a.ctx(), norte, p))).toBe(GENERICO);
    expect(codigo(await cargarLosPrecios(d, b.ctx(), b.sucursal, p))).toBe(GENERICO);
    expect(await filas(t.tarifaId)).toBe(0);
  });

  it("sin permiso para ver los tipos de habitación la ficha sale sin precios, no con error", async () => {
    const t = await conTemporada();
    const soloTarifas = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["tarifas.ver"],
      ahora: new Date(),
    });
    const vista = await temporadaDe(t.tarifaId, soloTarifas);
    expect([vista.casillas, vista.sinPrecio]).toEqual([null, []]);
  });

  // --- Feriados (P4a) --------------------------------------------------------

  const feriado = (fecha: string, nombre = "Feriado") => ({
    claveDeCreacion: randomUUID(),
    fecha,
    nombre,
  });
  const feriadosDe = async (sucursal = a.sucursal, ctx = a.ctx()) =>
    dato(await verLosFeriados(d, ctx, sucursal));
  const auditados = (accion: string, id: string) =>
    contar("select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2", [
      accion,
      id,
    ]);

  it("feriados: repetir el alta y la baja no duplica; salen por fecha", async () => {
    const p = feriado("2027-07-09", "Independencia");
    const uno = dato(await agregarElFeriado(d, a.ctx(), a.sucursal, p));
    const dos = dato(await agregarElFeriado(d, a.ctx(), a.sucursal, p));
    expect([uno.yaExistia, dos.yaExistia, dos.feriadoId]).toEqual([false, true, uno.feriadoId]);
    dato(await agregarElFeriado(d, a.ctx(), a.sucursal, feriado("2027-05-25", "Mayo")));
    expect((await feriadosDe()).map((f) => [f.fecha, f.nombre])).toEqual([
      ["2027-05-25", "Mayo"],
      ["2027-07-09", "Independencia"],
    ]);
    const baja = () => darDeBajaElFeriado(d, a.ctx(), a.sucursal, { feriadoId: uno.feriadoId });
    expect(dato(await baja()).yaEstaba).toBe(false);
    expect(dato(await baja()).yaEstaba).toBe(true);
    expect((await feriadosDe()).map((f) => f.fecha)).toEqual(["2027-05-25"]);
    expect(await auditados("FERIADO_DADO_DE_BAJA", uno.feriadoId)).toBe(1);
  });

  it("feriados: dos altas a la vez de la misma fecha dejan una, con su texto para la otra", async () => {
    const r = await Promise.all([
      agregarElFeriado(d, a.ctx(), a.sucursal, feriado("2027-12-08", "Una")),
      agregarElFeriado(d, a.ctx(), a.sucursal, feriado("2027-12-08", "Otra")),
    ]);
    expect(r.map(codigo).sort()).toEqual(["RESERVAS_FERIADO_YA_EXISTE", null]);
    expect((await feriadosDe()).filter((f) => f.fecha === "2027-12-08")).toHaveLength(1);
  });

  it("feriados: el operador los ve pero no cambia; desde otra sucursal u otra empresa no se tocan", async () => {
    const { feriadoId } = dato(
      await agregarElFeriado(d, a.ctx(), a.sucursal, feriado("2028-01-01")),
    );
    expect((await feriadosDe(a.sucursal, operador())).map((f) => f.id)).toContain(feriadoId);
    expect((await agregarElFeriado(d, operador(), a.sucursal, feriado("2028-01-02"))).ok).toBe(
      false,
    );
    expect((await darDeBajaElFeriado(d, operador(), a.sucursal, { feriadoId })).ok).toBe(false);
    expect(codigo(await darDeBajaElFeriado(d, a.ctx(), norte, { feriadoId }))).toBe(GENERICO);
    expect(codigo(await darDeBajaElFeriado(d, b.ctx(), b.sucursal, { feriadoId }))).toBe(GENERICO);
    expect((await feriadosDe(norte)).map((f) => f.id)).not.toContain(feriadoId);
    expect((await feriadosDe(b.sucursal, b.ctx())).map((f) => f.id)).not.toContain(feriadoId);
    expect((await feriadosDe()).map((f) => f.id)).toContain(feriadoId);
    expect(codigo(await verLosFeriados(d, a.ctx(), ""))).toBe(GENERICO);
  });

  // --- Reglas (P4b) ----------------------------------------------------------

  const reglaNueva = (
    t: Awaited<ReturnType<typeof conTemporada>>,
    version: number,
    parcial: Record<string, string> = {},
  ) => ({
    claveDeCreacion: randomUUID(),
    ...t,
    versionEsperada: version,
    cuando: "DIA_DE_SEMANA",
    diaDeSemana: "6",
    productoId: alojamiento,
    categoriaId: "",
    ocupacion: "",
    tipo: "PORCENTAJE",
    valor: "-15",
    ...parcial,
  });
  const reglasDe = async (tarifaId: string) => (await temporadaDe(tarifaId)).reglas;
  const filasDeReglas = (tarifaId: string) =>
    contar("select count(*) as n from regla_de_tarifa where tarifa_id = $1", [tarifaId]);
  const combinacionDe = (r: Awaited<ReturnType<typeof reglasDe>>[number]) => ({
    cuando: r.cuando,
    diaDeSemana: r.diaDeSemana,
    productoId: r.productoId,
    categoriaId: r.categoriaId,
    clave: r.clave,
    adultos: r.adultos,
    armadoId: r.armadoId,
  });

  it("reglas: el mismo envío dos veces es una; «Quitar» repetido tampoco duplica", async () => {
    const t = await conTemporada();
    const p = reglaNueva(t, 2);
    const uno = dato(await agregarLaRegla(d, a.ctx(), a.sucursal, p));
    const dos = dato(await agregarLaRegla(d, a.ctx(), a.sucursal, p));
    expect([uno.yaExistia, dos.yaExistia]).toEqual([false, true]);
    const reglas = await reglasDe(t.tarifaId);
    expect(reglas).toMatchObject([{ tipo: "PORCENTAJE", valor: "-15.00", clave: null }]);

    const quitar = {
      claveDeCreacion: randomUUID(),
      ...t,
      versionEsperada: 3,
      combinacion: combinacionDe(reglas[0]!),
    };
    expect(dato(await quitarLaRegla(d, a.ctx(), a.sucursal, quitar)).yaExistia).toBe(false);
    expect(dato(await quitarLaRegla(d, a.ctx(), a.sucursal, quitar)).yaExistia).toBe(true);
    expect(await reglasDe(t.tarifaId)).toEqual([]);
    expect(await filasDeReglas(t.tarifaId)).toBe(2);
  });

  it("reglas: la ocupación la arma el servidor; el signo y el rango los valida él", async () => {
    const tipo = await tipoNuevo();
    const t = await conTemporada();
    const mandar = (version: number, parcial: Record<string, string>) =>
      agregarLaRegla(d, a.ctx(), a.sucursal, reglaNueva(t, version, parcial));
    for (const malo of [
      { tipo: "PORCENTAJE", valor: "-101" },
      { tipo: "PORCENTAJE", valor: "1001" },
      { tipo: "REEMPLAZO", valor: "-5", categoriaId: tipo.id, ocupacion: "2" },
      { tipo: "REEMPLAZO", valor: "5" },
      { tipo: "SUMA_FIJA", valor: "--5" },
    ]) {
      expect((await mandar(2, malo)).ok, JSON.stringify(Object.values(malo))).toBe(false);
    }
    expect(await filasDeReglas(t.tarifaId)).toBe(0);
    dato(
      await mandar(2, {
        tipo: "REEMPLAZO",
        valor: "90000",
        categoriaId: tipo.id,
        ocupacion: "2",
        cuando: "FERIADO",
        diaDeSemana: "",
      }),
    );
    expect(await reglasDe(t.tarifaId)).toMatchObject([
      {
        cuando: "FERIADO",
        diaDeSemana: null,
        clave: "ADULTOS",
        adultos: 2,
        tipoDeHabitacion: tipo.nombre,
        valor: "90000.00",
      },
    ]);
  });

  it("reglas: dos a la vez desde la misma versión, entra una; operador y otra sucursal o empresa, no", async () => {
    const t = await conTemporada();
    const r = await Promise.all([
      agregarLaRegla(d, a.ctx(), a.sucursal, reglaNueva(t, 2, { valor: "10" })),
      agregarLaRegla(d, a.ctx(), a.sucursal, reglaNueva(t, 2, { valor: "20" })),
    ]);
    expect(r.map(codigo).sort()).toEqual(["RESERVAS_TARIFA_CAMBIO", null]);
    const p = reglaNueva(t, 3, { diaDeSemana: "1" });
    expect((await agregarLaRegla(d, operador(), a.sucursal, p)).ok).toBe(false);
    expect(codigo(await agregarLaRegla(d, a.ctx(), norte, p))).toBe(GENERICO);
    expect(codigo(await agregarLaRegla(d, b.ctx(), b.sucursal, p))).toBe(GENERICO);
    const [vigente] = await reglasDe(t.tarifaId);
    const quitar = {
      claveDeCreacion: randomUUID(),
      ...t,
      versionEsperada: 3,
      combinacion: combinacionDe(vigente!),
    };
    expect((await quitarLaRegla(d, operador(), a.sucursal, quitar)).ok).toBe(false);
    expect(codigo(await quitarLaRegla(d, a.ctx(), norte, quitar))).toBe(GENERICO);
    expect(await filasDeReglas(t.tarifaId)).toBe(1);
  });
});
