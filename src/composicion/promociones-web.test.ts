import { describe, expect, it } from "vitest";
import { errorDeCodigo } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  cambiarElEstadoDeLaPromocion,
  crearLaPromocion,
  guardarLaPromocion,
  verLaPromocion,
  verLasPromociones,
  type DependenciasDePromocionesWeb,
} from "./promociones-web";

/**
 * «Nueva promoción» con el módulo simulado: qué pide la composición, qué le pasa al caso de uso y qué sale hacia la pantalla en cada resultado. Contra la base real,
 * `test/integracion/promociones-web.test.ts`.
 */
const U1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const U2 = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const U3 = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const U4 = "3e2c9d4b-5f60-4182-9dae-2f3a4b5c6d7e";
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;

const PEDIDO = {
  id: U1,
  precioId: U2,
  versionId: U3,
  nombre: "Menú ejecutivo",
  precio: "11000.50",
  componentes: [
    { tipo: "FIJO", cantidad: 1, productoId: U4, varianteOpcionId: null },
    {
      tipo: "ELECCION_EN_SECCION",
      cantidad: 2,
      seccionDeCartaId: U4,
      platos: [{ productoId: U1, varianteOpcionId: null, opcionIds: [U2], medidas: [U3, U4] }],
    },
  ],
};

const montar = (
  resultado: () => unknown = () => ok({ productoId: U1, version: 1, yaExistia: false }),
) => {
  const llamadas: unknown[] = [];
  const registrados: string[] = [];
  const d = {
    casosDeUsoDeCatalogo: () => ({
      crearConjunto: (_c: unknown, entrada: unknown) => {
        llamadas.push(entrada);
        return Promise.resolve(resultado());
      },
    }),
    respuesta: { registrar: (detalle: string) => registrados.push(detalle) },
  } as unknown as DependenciasDePromocionesWeb;
  return { d, llamadas, registrados };
};
const GENERICO = { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };

describe("crearLaPromocion", () => {
  it("manda al caso de uso exactamente lo pedido y devuelve la promoción y si ya existía", async () => {
    const { d, llamadas } = montar();
    expect(await crearLaPromocion(d, contexto, PEDIDO)).toEqual({
      ok: true,
      dato: { productoId: U1, yaExistia: false },
    });
    expect(llamadas).toEqual([PEDIDO]);
    const repetida = montar(() => ok({ productoId: U1, version: 1, yaExistia: true }));
    expect(await crearLaPromocion(repetida.d, contexto, PEDIDO)).toEqual({
      ok: true,
      dato: { productoId: U1, yaExistia: true },
    });
  });

  it("un lugar «a elegir» con platos de varias secciones (T10b) llega al caso de uso tal cual, sin sección", async () => {
    const lista = {
      tipo: "ELECCION_EN_LISTA",
      cantidad: 2,
      platos: [U1, U2].map((productoId) => ({
        productoId,
        varianteOpcionId: null,
        opcionIds: [],
        medidas: [],
      })),
    };
    const { d, llamadas } = montar();
    const r = await crearLaPromocion(d, contexto, { ...PEDIDO, componentes: [lista] });
    expect(r.ok).toBe(true);
    expect(llamadas).toEqual([expect.objectContaining({ componentes: [lista] })]);
  });

  it("lista de permitidos: una clave de más, un tipo de lugar que no es de esta pantalla, un id que no es uuid o una forma rota salen como el genérico sin llamar al caso de uso", async () => {
    const malos: unknown[] = [
      null,
      "texto",
      [],
      { ...PEDIDO, empresaId: "otra" },
      { ...PEDIDO, id: "no-es-uuid" },
      { ...PEDIDO, componentes: [] },
      { ...PEDIDO, componentes: Array.from({ length: 21 }, () => PEDIDO.componentes[0]) },
      { ...PEDIDO, componentes: [{ tipo: "OTRO_TIPO", cantidad: 1, platos: [] }] },
      {
        ...PEDIDO,
        componentes: [{ tipo: "ELECCION_EN_LISTA", cantidad: 1, platos: [], seccionDeCartaId: U4 }],
      },
      {
        ...PEDIDO,
        componentes: [
          {
            tipo: "ELECCION_EN_LISTA",
            cantidad: 1,
            platos: Array.from({ length: 51 }, () => ({
              productoId: U1,
              varianteOpcionId: null,
              opcionIds: [],
              medidas: [],
            })),
          },
        ],
      },
      { ...PEDIDO, componentes: [{ ...PEDIDO.componentes[0], sobra: 1 }] },
      { ...PEDIDO, componentes: [{ ...PEDIDO.componentes[0], cantidad: "1" }] },
      { ...PEDIDO, precio: 11000 },
      { ...PEDIDO, nombre: "x".repeat(1001) },
      { ...PEDIDO, componentes: [{ tipo: "FIJO", cantidad: 1, productoId: U1 }] },
    ];
    for (const malo of malos) {
      const { d, llamadas } = montar();
      expect(await crearLaPromocion(d, contexto, malo), JSON.stringify(malo)).toEqual(GENERICO);
      expect(llamadas).toEqual([]);
    }
  });

  it("un rechazo de negocio es el genérico: del contenido (objeto del dominio), del permiso o de la perilla", async () => {
    for (const rechazo of [
      // Un lugar que no existe en el pedido no se nombra: el genérico.
      { codigo: "CANDIDATO_INVALIDO", posicion: 9, productoId: U1, causa: "NO_EXISTE" },
      { codigo: "DEMASIADOS_LUGARES" },
      { codigo: "CONJUNTO_SIN_COMPONENTES" },
      "ID_REUTILIZADO",
      "FUNCION_NO_INCLUIDA",
    ]) {
      const { d, registrados } = montar(() => err(rechazo));
      expect(await crearLaPromocion(d, contexto, PEDIDO), JSON.stringify(rechazo)).toEqual(
        GENERICO,
      );
      expect(registrados).toEqual([]);
    }
  });

  it("el rechazo de un plato o un lugar del pedido dice cuál, solo con posiciones (sin nombres ni identificadores)", async () => {
    const plato = montar(() =>
      err({ codigo: "CANDIDATO_INVALIDO", posicion: 2, productoId: U1, causa: "NO_EXISTE" }),
    );
    const r1 = await crearLaPromocion(plato.d, contexto, PEDIDO);
    expect(r1).toMatchObject({
      ok: false,
      error: {
        codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
        clave: "catalogo.promocion.error_plato",
        parametros: { lugar: "2", plato: "1" },
      },
    });
    expect(JSON.stringify(r1)).not.toContain(U1);
    const lugar = montar(() =>
      err({ codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "NO_SE_VENDE" }),
    );
    expect(await crearLaPromocion(lugar.d, contexto, PEDIDO)).toMatchObject({
      ok: false,
      error: { codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros: { lugar: "1" } },
    });
    expect(plato.registrados).toEqual([]);
    expect(lugar.registrados).toEqual([]);
  });

  it("sin permiso sale con el motivo del guard (su texto ya está aprobado) y un precio inválido con el suyo, sobre el campo precio", async () => {
    const sinPermiso = montar(() => err("SIN_PERMISO"));
    expect(JSON.stringify(await crearLaPromocion(sinPermiso.d, contexto, PEDIDO))).toContain(
      "SIN_PERMISO",
    );
    const precio = montar(() => err("PRECIO_INVALIDO"));
    expect(await crearLaPromocion(precio.d, contexto, PEDIDO)).toMatchObject({
      ok: false,
      error: { codigo: "CATALOGO_PRECIO_INVALIDO", campo: "precio" },
    });
  });

  it("un nombre repetido tiene su texto propio, apuntando al campo nombre", async () => {
    const { d } = montar(() => err("PRODUCTO_DUPLICADO"));
    expect(await crearLaPromocion(d, contexto, PEDIDO)).toMatchObject({
      ok: false,
      error: { codigo: "CATALOGO_NOMBRE_REPETIDO", campo: "nombre" },
    });
  });

  it("un fallo inesperado (excepción o defecto de la base) sale sin detalle y con referencia, y el detalle va al registro del servidor", async () => {
    const roto = montar(() => {
      throw new Error("conexión caída con secreto");
    });
    const r = await crearLaPromocion(roto.d, contexto, PEDIDO);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("secreto");
    expect(roto.registrados).toHaveLength(1);
    expect(roto.registrados[0]).toContain("secreto");
    const defecto = montar(() => err("ERROR_DE_LA_BASE_NO_TRADUCIDO"));
    const r2 = await crearLaPromocion(defecto.d, contexto, PEDIDO);
    expect(r2.ok).toBe(false);
    expect(defecto.registrados).toHaveLength(1);
  });
});

describe("la lista y el estado de las promociones (módulo simulado)", () => {
  const pagina = (nombres: string[], siguiente: { nombreClave: string; id: string } | null) => ({
    ok: true,
    valor: {
      promociones: nombres.map((n) => ({
        id: U1,
        nombre: n,
        activa: true,
        precio: "100.000000",
        lugares: 2,
        interno: "no sale",
      })),
      siguiente,
    },
  });
  const montarLista = (leer: (entrada: unknown) => unknown) => {
    const registrados: string[] = [];
    const llamadas: string[] = [];
    const d = {
      casosDeUsoDeCatalogo: () => ({
        pausarConjunto: (_c: unknown, e: unknown) => {
          llamadas.push(`pausar ${JSON.stringify(e)}`);
          return Promise.resolve(ok({ yaEstaba: false }));
        },
        reactivarConjunto: (_c: unknown, e: unknown) => {
          llamadas.push(`reactivar ${JSON.stringify(e)}`);
          return Promise.resolve(ok({ yaEstaba: true }));
        },
      }),
      consultasDeCatalogo: () => ({
        listarPromociones: (_c: unknown, e: unknown) => Promise.resolve(leer(e)),
      }),
      respuesta: { registrar: (detalle: string) => registrados.push(detalle) },
    } as unknown as DependenciasDePromocionesWeb;
    return { d, llamadas, registrados };
  };

  it("la lista junta las páginas hasta que no hay siguiente y deja pasar solo los campos declarados", async () => {
    const pedidos: unknown[] = [];
    const { d } = montarLista((entrada) => {
      pedidos.push(entrada);
      return pedidos.length === 1
        ? pagina(["A"], { nombreClave: "a", id: U2 })
        : pagina(["B"], null);
    });
    const r = await verLasPromociones(d, contexto);
    expect(r.ok && r.dato.map((p) => p.nombre)).toEqual(["A", "B"]);
    expect(r.ok && Object.keys(r.dato[0] ?? {}).sort()).toEqual(
      ["activa", "id", "lugares", "nombre", "precio"].sort(),
    );
    expect(pedidos[1]).toMatchObject({ despuesDe: { nombreClave: "a", id: U2 } });
  });

  it("si siempre hay más páginas que el tope, no arma una lista que parezca completa (el genérico)", async () => {
    const { d } = montarLista(() => pagina(["A"], { nombreClave: "a", id: U2 }));
    expect(await verLasPromociones(d, contexto)).toEqual(GENERICO);
  });

  it("un rechazo de la consulta sale por el camino común", async () => {
    const { d } = montarLista(() => err("SIN_PERMISO"));
    const r = await verLasPromociones(d, contexto);
    expect(r.ok).toBe(false);
  });

  it("desactivar llama a pausarConjunto y reactivar a reactivarConjunto, solo con el id; lo demás no llega", async () => {
    const { d, llamadas } = montarLista(() => pagina([], null));
    const a = await cambiarElEstadoDeLaPromocion(d, contexto, { promocionId: U1, activa: false });
    const b = await cambiarElEstadoDeLaPromocion(d, contexto, { promocionId: U1, activa: true });
    expect(a).toEqual({ ok: true, dato: { promocionId: U1, yaEstaba: false } });
    expect(b).toEqual({ ok: true, dato: { promocionId: U1, yaEstaba: true } });
    expect(llamadas).toEqual([`pausar {"productoId":"${U1}"}`, `reactivar {"productoId":"${U1}"}`]);
  });

  it("un pedido con una clave de más o sin forma es el genérico y no toca el caso de uso", async () => {
    const { d, llamadas } = montarLista(() => pagina([], null));
    for (const crudo of [
      { promocionId: U1, activa: false, empresaId: "x" },
      { promocionId: U1 },
      null,
    ]) {
      expect(await cambiarElEstadoDeLaPromocion(d, contexto, crudo)).toEqual(GENERICO);
    }
    expect(llamadas).toEqual([]);
  });
});

describe("«Editar» una promoción (módulo simulado)", () => {
  const PEDIDO_DE_EDITAR = {
    promocionId: U1,
    versionId: U2,
    versionEsperada: 4,
    componentes: PEDIDO.componentes,
  };
  const montarEditar = (resultado: () => unknown, vista: () => unknown = () => ok(VISTA)) => {
    const llamadas: unknown[] = [];
    const registrados: string[] = [];
    const d = {
      casosDeUsoDeCatalogo: () => ({
        guardarConjunto: (_c: unknown, entrada: unknown) => {
          llamadas.push(entrada);
          return Promise.resolve(resultado());
        },
      }),
      consultasDeCatalogo: () => ({
        verPromocion: (_c: unknown, entrada: unknown) => {
          llamadas.push(entrada);
          return Promise.resolve(vista());
        },
      }),
      respuesta: { registrar: (detalle: string) => registrados.push(detalle) },
    } as unknown as DependenciasDePromocionesWeb;
    return { d, llamadas, registrados };
  };
  const VISTA = {
    id: U1,
    nombre: "Menú",
    activa: true,
    precio: "100.000000",
    precioId: U2,
    versionId: U3,
    version: 4,
    lugares: [{ tipo: "FIJO", cantidad: 1, productoId: U4, varianteOpcionId: null }],
    interno: "no sale",
  };

  it("ver trae la promoción con su versión y su número, campo por campo, y le pide al caso solo el id", async () => {
    const { d, llamadas } = montarEditar(() => ok({}));
    const r = await verLaPromocion(d, contexto, U1);
    expect(r).toEqual({
      ok: true,
      dato: {
        id: U1,
        nombre: "Menú",
        activa: true,
        precio: "100.000000",
        precioId: U2,
        versionId: U3,
        version: 4,
        lugares: VISTA.lugares,
      },
    });
    expect(llamadas).toEqual([{ productoId: U1 }]);
  });

  it("ver una que no existe (o de otra empresa) es el genérico", async () => {
    const { d, registrados } = montarEditar(
      () => ok({}),
      () => err("PRODUCTO_NO_ENCONTRADO"),
    );
    expect(await verLaPromocion(d, contexto, U1)).toEqual(GENERICO);
    expect(registrados).toEqual([]);
  });

  it("guardar con nombre y precio los pasa al caso de uso con lo que se vio, campo por campo", async () => {
    const datos = {
      nombre: "Menú nuevo",
      nombreEsperado: "Menú",
      precio: "120.50",
      precioId: U3,
      precioIdEsperado: U2,
    };
    const { d, llamadas } = montarEditar(() => ok({ version: 4, yaExistia: false }));
    expect(await guardarLaPromocion(d, contexto, { ...PEDIDO_DE_EDITAR, datos })).toEqual({
      ok: true,
      dato: { promocionId: U1, version: 4, yaExistia: false },
    });
    expect(llamadas).toEqual([
      {
        productoId: U1,
        versionId: U2,
        versionEsperada: 4,
        componentes: PEDIDO.componentes,
        datos,
      },
    ]);
  });

  it("guardar le pasa al caso de uso la promoción, la versión nueva, la versión que se vio y los lugares, y devuelve la versión que quedó", async () => {
    const { d, llamadas } = montarEditar(() => ok({ version: 5, yaExistia: false }));
    expect(await guardarLaPromocion(d, contexto, PEDIDO_DE_EDITAR)).toEqual({
      ok: true,
      dato: { promocionId: U1, version: 5, yaExistia: false },
    });
    expect(llamadas).toEqual([
      { productoId: U1, versionId: U2, versionEsperada: 4, componentes: PEDIDO.componentes },
    ]);
  });

  it("repetir el mismo envío devuelve yaExistia sin error", async () => {
    const { d } = montarEditar(() => ok({ version: 5, yaExistia: true }));
    expect(await guardarLaPromocion(d, contexto, PEDIDO_DE_EDITAR)).toEqual({
      ok: true,
      dato: { promocionId: U1, version: 5, yaExistia: true },
    });
  });

  it("si otra persona guardó antes, sale su aviso propio (sin campo) y no es un defecto", async () => {
    const { d, registrados } = montarEditar(() => err("CONJUNTO_DESACTUALIZADO"));
    expect(await guardarLaPromocion(d, contexto, PEDIDO_DE_EDITAR)).toMatchObject({
      ok: false,
      error: {
        codigo: "CATALOGO_PROMOCION_DESACTUALIZADA",
        clave: "catalogo.promocion.error_desactualizada",
      },
    });
    expect(registrados).toEqual([]);
  });

  it("un rechazo del contenido dice qué plato o lugar falla, igual que el alta", async () => {
    const { d } = montarEditar(() =>
      err({ codigo: "CANDIDATO_INVALIDO", posicion: 2, productoId: U1, causa: "NO_EXISTE" }),
    );
    expect(await guardarLaPromocion(d, contexto, PEDIDO_DE_EDITAR)).toMatchObject({
      ok: false,
      error: {
        codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
        parametros: { lugar: "2", plato: "1" },
      },
    });
  });

  it("sin permiso sale el motivo del guard; un pedido con una clave de más o sin forma es el genérico y no toca el caso de uso", async () => {
    const sinPermiso = montarEditar(() => err("SIN_PERMISO"));
    expect(
      JSON.stringify(await guardarLaPromocion(sinPermiso.d, contexto, PEDIDO_DE_EDITAR)),
    ).toContain("SIN_PERMISO");
    const { d, llamadas } = montarEditar(() => ok({ version: 1, yaExistia: false }));
    for (const crudo of [
      { ...PEDIDO_DE_EDITAR, nombre: "Otro" },
      { ...PEDIDO_DE_EDITAR, empresaId: "x" },
      { ...PEDIDO_DE_EDITAR, versionEsperada: "no" },
      null,
    ]) {
      expect(await guardarLaPromocion(d, contexto, crudo)).toEqual(GENERICO);
    }
    expect(llamadas).toEqual([]);
  });

  it("un fallo inesperado sale sin detalle y con referencia", async () => {
    const { d, registrados } = montarEditar(() => {
      throw new Error("la base se cayó");
    });
    const r = await guardarLaPromocion(d, contexto, PEDIDO_DE_EDITAR);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("la base se cayó");
    expect(registrados).toHaveLength(1);
  });
});
