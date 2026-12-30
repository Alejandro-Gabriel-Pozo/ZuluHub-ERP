import { beforeEach, describe, expect, it, vi } from "vitest";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * `apps/web/servidor/ficha-de-producto.ts`: la empresa y la persona las fija el SERVIDOR (`conLaEmpresa`) y del formulario solo se toman los campos que la acción declara; el id y
 * la versión vienen ligados por la página. La composición es la real (`src/composicion/ficha-de-producto-web.ts`); las consultas y el caso de uso son falsos (con la base real se
 * prueban en `test/integracion/ficha-de-producto-web.test.ts`). Previene: guardar la ficha de un producto de otra empresa o cambiar la clase porque lo dijo el navegador, y que un
 * campo que el formulario no mandó (apagado) se guarde vacío.
 */
vi.mock("server-only", () => ({}));
const REDIRIGIO = "NEXT_REDIRECT";
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`${REDIRIGIO} ${destino}`);
  },
}));
const CONTEXTO = { empresaId: "empresa-de-la-sesion" };
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SECCION = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const PRODUCTO = {
  id: ID,
  nombre: "Milanesa",
  nombreDeCocina: "MILA",
  descripcionEnCarta: "Con papas",
  codigo: "MIL-1",
  codigoDeBarras: null,
  claseDeUso: "VENDIBLE",
  unidadBaseId: "UNIDAD",
  alicuota: "21",
  seccionDeCartaId: SECCION,
  version: 4,
  foto: null,
  fotoVisible: true,
};
const mundo = vi.hoisted(
  (): {
    contextos: unknown[];
    ediciones: unknown[];
    resultado: unknown;
    seccionesEditadas: unknown[];
    resultadoSeccion: unknown;
    fotosEditadas: unknown[];
    resultadoFoto: unknown;
    producto: unknown;
  } => ({
    contextos: [],
    ediciones: [],
    resultado: null,
    seccionesEditadas: [],
    resultadoSeccion: null,
    fotosEditadas: [],
    resultadoFoto: null,
    producto: null,
  }),
);
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    // Transacción falsa: corre el trabajo con un `tx` de mentira (las dos escrituras de abajo lo ignoran, igual que `ficha-de-producto-web.test.ts`).
    transaccionesDeCatalogo: () => ({
      ejecutar: (_opciones: unknown, trabajo: (tx: unknown) => unknown) =>
        Promise.resolve(trabajo({})),
    }),
    reglasDeCatalogo: () => ({}),
    editarProductoEnTx: (_tx: unknown, contexto: unknown, entrada: unknown) => {
      mundo.contextos.push(contexto);
      mundo.ediciones.push(entrada);
      return Promise.resolve(mundo.resultado);
    },
    editarSeccionDeCartaDeProductoEnTx: (_tx: unknown, _contexto: unknown, entrada: unknown) => {
      mundo.seccionesEditadas.push(entrada);
      return Promise.resolve(mundo.resultadoSeccion);
    },
    editarFotoDeProductoEnTx: (_tx: unknown, _contexto: unknown, entrada: unknown) => {
      mundo.fotosEditadas.push(entrada);
      return Promise.resolve(mundo.resultadoFoto);
    },
    consultasDeCatalogo: () => ({
      verProducto: () =>
        Promise.resolve(
          ok(
            mundo.producto === null
              ? null
              : { producto: mundo.producto, seccion: null, grupos: [] },
          ),
        ),
      listarSeccionesDeCarta: () => Promise.resolve(ok([])),
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {
    respuesta: { registrar: () => undefined, azar: () => new Uint8Array(4) },
  },
}));
const control = vi.hoisted((): { puede: boolean; pedidos: unknown[]; resultado: unknown } => ({
  puede: true,
  pedidos: [],
  resultado: null,
}));
const lote = vi.hoisted((): { pedidos: unknown[] } => ({ pedidos: [] }));
vi.mock("../../apps/web/servidor/control-de-stock", () => ({
  fijarElControl: (
    _contexto: unknown,
    productoId: string,
    controlado: boolean,
    confirmarCuentasAbiertas = false,
  ) => {
    control.pedidos.push({
      productoId,
      controlado,
      ...(confirmarCuentasAbiertas ? { confirmarCuentasAbiertas } : {}),
    });
    return Promise.resolve(control.resultado);
  },
  fijarElLote: (_contexto: unknown, productoId: string, porLote: boolean) => {
    lote.pedidos.push({ productoId, porLote });
    return Promise.resolve(control.resultado);
  },
}));
const permisos = vi.hoisted((): { pedidos: unknown[] } => ({ pedidos: [] }));
// La función real lee los permisos de la persona; acá solo importa con qué permiso se la llama.
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (
    _contexto: unknown,
    error: { codigo: string },
    acciones: string[],
  ) => {
    if (error.codigo !== "SIN_PERMISO") return Promise.resolve(error);
    permisos.pedidos.push(acciones);
    return Promise.resolve({ ...error, clave: "error.sin_permiso_con_nombre" });
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer(CONTEXTO),
}));

import { cargarLaFicha, guardarLaFicha } from "../../apps/web/servidor/ficha-de-producto";

const formulario = (campos: Record<string, string | File>): FormData => {
  const datos = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) datos.set(nombre, valor);
  return datos;
};
const COMPLETO = {
  nombre: "Milanesa napolitana",
  nombreDeCocina: "MILA NAPO",
  codigo: "MIL-2",
  codigoDeBarras: "12345678",
  alicuota: "10.5",
  seccionDeCartaId: SECCION,
};

beforeEach(() => {
  Object.assign(mundo, {
    contextos: [],
    ediciones: [],
    resultado: ok({ version: 5 }),
    seccionesEditadas: [],
    resultadoSeccion: ok({ yaEstaba: false, version: 5 }),
    fotosEditadas: [],
    resultadoFoto: ok({ version: 5 }),
    producto: PRODUCTO,
  });
  Object.assign(control, { puede: true, pedidos: [], resultado: ok({ yaEstaba: false }) });
  Object.assign(lote, { pedidos: [] });
  Object.assign(permisos, { pedidos: [] });
});

describe("la lectura de la ficha", () => {
  it("pide la ficha con el contexto que ya resolvió la página", async () => {
    const r = await cargarLaFicha(CONTEXTO as never, ID);
    expect(r.ok && r.dato.nombre).toBe("Milanesa");
  });
});

describe("guardarLaFicha", () => {
  it("si sale bien, vuelve a la ficha del producto (con la versión nueva) y con la marca de «guardado» tras escribir una vez con el contexto del servidor", async () => {
    await expect(guardarLaFicha(ID, 4, null, null, formulario(COMPLETO))).rejects.toThrow(
      `${REDIRIGIO} /catalogo/productos/${ID}?guardado=1`,
    );
    expect(mundo.contextos).toEqual([CONTEXTO]);
    expect(mundo.ediciones).toEqual([
      {
        productoId: ID,
        versionEsperada: 4,
        nombre: "Milanesa napolitana",
        nombreDeCocina: "MILA NAPO",
        descripcionEnCarta: "Con papas",
        codigo: "MIL-2",
        codigoDeBarras: "12345678",
        alicuota: "10.5",
      },
    ]);
    expect(mundo.seccionesEditadas).toEqual([
      { productoId: ID, versionEsperada: 5, seccionDeCartaId: SECCION },
    ]);
  });

  it("del formulario solo se toman los campos declarados: la clase, la unidad, la empresa y la descripción que mande el navegador no pasan", async () => {
    await expect(
      guardarLaFicha(
        ID,
        4,
        null,
        null,
        formulario({
          ...COMPLETO,
          claseDeUso: "INSUMO",
          unidadBaseId: "KILOGRAMO",
          empresaId: "otra",
          descripcionEnCarta: "otra descripción",
          versionEsperada: "1",
          productoId: "otro",
        }),
      ),
    ).rejects.toThrow(REDIRIGIO);
    expect(mundo.ediciones).toHaveLength(1);
    const edicion = mundo.ediciones[0] as Record<string, unknown>;
    expect(edicion["descripcionEnCarta"]).toBe("Con papas");
    expect(edicion["productoId"]).toBe(ID);
    expect(edicion["versionEsperada"]).toBe(4);
    expect(Object.keys(edicion).sort()).toEqual([
      "alicuota",
      "codigo",
      "codigoDeBarras",
      "descripcionEnCarta",
      "nombre",
      "nombreDeCocina",
      "productoId",
      "versionEsperada",
    ]);
  });

  it("un campo que el formulario no mandó (el desplegable apagado) conserva lo guardado; uno que llegó vacío lo borra", async () => {
    await expect(
      guardarLaFicha(
        ID,
        4,
        null,
        null,
        formulario({ nombre: "Milanesa", nombreDeCocina: "", codigo: "" }),
      ),
    ).rejects.toThrow(REDIRIGIO);
    expect(mundo.ediciones[0]).toMatchObject({
      nombreDeCocina: "",
      codigo: "",
      codigoDeBarras: null,
      alicuota: "21",
    });
  });

  it("un campo que no es texto (un archivo) cuenta como no mandado", async () => {
    await expect(
      guardarLaFicha(
        ID,
        4,
        null,
        null,
        formulario({ nombre: "Milanesa", alicuota: new File(["x"], "alicuota.txt") }),
      ),
    ).rejects.toThrow(REDIRIGIO);
    expect(mundo.ediciones[0]).toMatchObject({ alicuota: "21" });
  });

  it("sin nombre en el formulario: «Falta el nombre», sin escribir y sin volver", async () => {
    const r = await guardarLaFicha(ID, 4, null, null, formulario({}));
    expect(r.error?.codigo).toBe("CATALOGO_FALTA_EL_NOMBRE");
    expect(r.error?.campo).toBe("nombre");
    expect(mundo.ediciones).toEqual([]);
  });

  it("el error del servidor vuelve a la pantalla ya traducido, sin redirigir", async () => {
    mundo.resultado = err("PRODUCTO_DUPLICADO");
    const r = await guardarLaFicha(ID, 4, null, null, formulario(COMPLETO));
    expect(r).toEqual({
      error: {
        codigo: "CATALOGO_NOMBRE_REPETIDO",
        clave: "catalogo.error.nombre_repetido",
        presentacion: "AVISO",
        campo: "nombre",
      },
    });
  });

  it("dos pestañas: la que llega con la versión vieja lee que los datos cambiaron y no vuelve a la ficha", async () => {
    mundo.resultado = err("VERSION_DESACTUALIZADA");
    const r = await guardarLaFicha(ID, 3, null, null, formulario(COMPLETO));
    expect(r.error?.codigo).toBe("FISCAL_VERSION_DESACTUALIZADA");
    expect(mundo.ediciones[0]).toMatchObject({ versionEsperada: 3 });
  });

  it("un producto que no es de la empresa (no existe para ella) es el genérico y no se escribe", async () => {
    mundo.producto = null;
    const r = await guardarLaFicha(ID, 4, null, null, formulario(COMPLETO));
    expect(r.error?.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(mundo.ediciones).toEqual([]);
  });

  it("repetir el mismo guardado (doble toque) manda dos pedidos idénticos y el servidor decide: ambos terminan igual", async () => {
    await expect(guardarLaFicha(ID, 4, null, null, formulario(COMPLETO))).rejects.toThrow(
      REDIRIGIO,
    );
    await expect(guardarLaFicha(ID, 4, null, null, formulario(COMPLETO))).rejects.toThrow(
      REDIRIGIO,
    );
    expect(mundo.ediciones[0]).toEqual(mundo.ediciones[1]);
  });
});

describe("el tilde «Se controla el stock»", () => {
  const guardarConControl = (visto: boolean | null, campos: Record<string, string> = {}) =>
    guardarLaFicha(ID, 4, visto, null, formulario({ ...COMPLETO, ...campos }));

  it("sin casilla dibujada (control visto null) no toca el control, aunque el formulario traiga la marca", async () => {
    await expect(guardarConControl(null, { seControlaElStock: "on" })).rejects.toThrow(REDIRIGIO);
    expect(control.pedidos).toEqual([]);
    expect(mundo.ediciones).toHaveLength(1);
  });

  it("casilla apagada (la página no manda lo visto) no toca el control y guarda la ficha", async () => {
    await expect(guardarConControl(null)).rejects.toThrow(REDIRIGIO);
    expect(control.pedidos).toEqual([]);
    expect(mundo.ediciones).toHaveLength(1);
  });

  it("ofrecida y sin cambio: no llama al control", async () => {
    await expect(guardarConControl(true, { seControlaElStock: "on" })).rejects.toThrow(REDIRIGIO);
    await expect(guardarConControl(false)).rejects.toThrow(REDIRIGIO);
    expect(control.pedidos).toEqual([]);
  });

  it("ofrecida y se marca: fija controlado = true y después guarda la ficha", async () => {
    await expect(guardarConControl(false, { seControlaElStock: "on" })).rejects.toThrow(REDIRIGIO);
    expect(control.pedidos).toEqual([{ productoId: ID, controlado: true }]);
    expect(mundo.ediciones).toHaveLength(1);
  });

  it("ofrecida y se desmarca (la casilla no viaja): fija controlado = false y después guarda la ficha", async () => {
    await expect(guardarConControl(true)).rejects.toThrow(REDIRIGIO);
    expect(control.pedidos).toEqual([{ productoId: ID, controlado: false }]);
    expect(mundo.ediciones).toHaveLength(1);
  });

  it("la confirmación de cuentas abiertas solo viaja con el valor «1»: otro valor o su ausencia no confirman", async () => {
    for (const valor of ["on", "true", "0", ""]) {
      control.pedidos = [];
      await expect(
        guardarConControl(false, { seControlaElStock: "on", confirmarCuentasAbiertas: valor }),
      ).rejects.toThrow(REDIRIGIO);
      expect(control.pedidos).toEqual([{ productoId: ID, controlado: true }]);
    }
    control.pedidos = [];
    await expect(
      guardarConControl(false, { seControlaElStock: "on", confirmarCuentasAbiertas: "1" }),
    ).rejects.toThrow(REDIRIGIO);
    expect(control.pedidos).toEqual([
      { productoId: ID, controlado: true, confirmarCuentasAbiertas: true },
    ]);
  });

  it("el aviso de cuentas abiertas frena el guardado: devuelve el aviso y NO guarda la ficha", async () => {
    control.resultado = { ok: false, error: { codigo: "PRODUCCION_CUENTAS_ABIERTAS" } };
    const r = await guardarConControl(false, { seControlaElStock: "on" });
    expect(r).toEqual({ error: { codigo: "PRODUCCION_CUENTAS_ABIERTAS" } });
    expect(mundo.ediciones).toEqual([]);
  });

  it("si el control falla, devuelve ese error y NO guarda la ficha", async () => {
    control.resultado = { ok: false, error: { clave: "catalogo.error.accion_no_permitida" } };
    const r = await guardarConControl(false, { seControlaElStock: "on" });
    expect(r).toEqual({ error: { clave: "catalogo.error.accion_no_permitida" } });
    expect(mundo.ediciones).toEqual([]);
  });
});

describe("el tilde «Controlar por lote»", () => {
  const guardar = (controlVisto: boolean, loteVisto: boolean | null, campos = {}) =>
    guardarLaFicha(ID, 4, controlVisto, loteVisto, formulario({ ...COMPLETO, ...campos }));
  const MARCADOS = { seControlaElStock: "on", controlarPorLote: "on" };

  it("tildarlo lo enciende y destildarlo lo apaga", async () => {
    await expect(guardar(true, false, MARCADOS)).rejects.toThrow(REDIRIGIO);
    await expect(guardar(true, true, { seControlaElStock: "on" })).rejects.toThrow(REDIRIGIO);
    expect(lote.pedidos).toEqual([
      { productoId: ID, porLote: true },
      { productoId: ID, porLote: false },
    ]);
  });

  it("sin cambios, sin casilla encendible o dejando de controlar el stock, no toca el lote", async () => {
    await expect(guardar(true, true, MARCADOS)).rejects.toThrow(REDIRIGIO);
    await expect(guardar(true, null, MARCADOS)).rejects.toThrow(REDIRIGIO);
    await expect(guardar(true, true)).rejects.toThrow(REDIRIGIO);
    expect(lote.pedidos).toEqual([]);
  });

  it("si el servidor lo rechaza, vuelve el error y la ficha no se guarda", async () => {
    control.resultado = { ok: false, error: { codigo: "CATALOGO_ACCION_NO_PERMITIDA" } };
    const r = await guardar(true, false, MARCADOS);
    expect(r.error?.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(mundo.ediciones).toEqual([]);
  });
});

describe("un permiso perdido con la ficha abierta: «Guardar» nombra cuál pedir", () => {
  const sinPermiso = { ok: false, error: { codigo: "SIN_PERMISO", clave: "motivo.sin_permiso" } };

  it.each([
    [false, null, { seControlaElStock: "on" }, "articulos.controlar"],
    [true, null, {}, "articulos.dejar_de_controlar"],
    [true, false, { seControlaElStock: "on", controlarPorLote: "on" }, "lotes.controlar"],
    [true, true, { seControlaElStock: "on" }, "lotes.dejar_de_controlar"],
  ])("control %s, lote %s: pide «%s»", async (visto, loteVisto, campos, accion) => {
    control.resultado = sinPermiso;
    const r = await guardarLaFicha(ID, 4, visto, loteVisto, formulario({ ...COMPLETO, ...campos }));
    expect(r.error?.clave).toBe("error.sin_permiso_con_nombre");
    expect(permisos.pedidos).toEqual([[accion]]);
    expect(mundo.ediciones).toEqual([]);
  });

  it("al guardar la ficha: productos.editar", async () => {
    mundo.resultado = err("SIN_PERMISO");
    const r = await guardarLaFicha(ID, 4, null, null, formulario(COMPLETO));
    expect(r.error?.clave).toBe("error.sin_permiso_con_nombre");
    expect(permisos.pedidos).toEqual([["productos.editar"]]);
  });
});
