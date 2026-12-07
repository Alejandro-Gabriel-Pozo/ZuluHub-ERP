import { describe, expect, it } from "vitest";
import type { GrupoParaEditar } from "../modulos/catalogo/publico";
import { idDerivado } from "./conjunto-de-opciones";
import { armarLaEntradaDeAlta, armarLaEntradaDeGuardar } from "./entrada-de-guardar-grupo";
import type { PedidoDeGrupo } from "./entradas-de-opciones";

const PRODUCTO = "11111111-1111-4111-8111-111111111111";
const GRUPO = "22222222-2222-4222-8222-222222222222";
const O1 = "33333333-3333-4333-8333-333333333333";
const O2 = "44444444-4444-4444-8444-444444444444";
const CLAVE = "55555555-5555-4555-8555-555555555555";

const opcion = (id: string, nombre: string, activa = true) => ({
  id,
  nombre,
  recargo: "0.000000",
  factorDeTamano: "1.000000",
  orden: 1,
  activa,
  llevaReceta: false,
  ficha: null,
});
const GRUPO_LEIDO: GrupoParaEditar = {
  id: GRUPO,
  clase: "ADICIONAL",
  esTamano: false,
  nombre: "Salsas",
  esObligatorio: false,
  admiteVarias: true,
  seMuestraEnCarta: true,
  apareceEnLaGuia: false,
  orden: 1,
  activo: true,
  opciones: [opcion(O1, "Mayonesa"), opcion(O2, "Ketchup", false)],
};
const pedido = (resto: Partial<PedidoDeGrupo> = {}): PedidoDeGrupo => ({
  productoId: PRODUCTO,
  versionDeOpciones: 4,
  claveDelCambio: CLAVE,
  grupoId: GRUPO,
  nombre: "Salsas",
  esVariante: false,
  esTamano: false,
  clase: "ADICIONAL",
  esObligatorio: false,
  admiteVarias: true,
  seMuestraEnCarta: true,
  opciones: [],
  ...resto,
});
const fila = (resto: Record<string, unknown>) => ({
  clave: "e0",
  id: null,
  nombre: "Mayonesa",
  recargo: "1.00",
  ...resto,
});
const entrada = (p: PedidoDeGrupo) => {
  const r = armarLaEntradaDeGuardar(GRUPO_LEIDO, p);
  if (r === "GRUPO_NO_EDITABLE") throw new Error("se esperaba una entrada");
  return r;
};

describe("armarLaEntradaDeGuardar", () => {
  it("lleva el producto, el grupo, la versión que se vio y las marcas del grupo", () => {
    const r = entrada(pedido({ apareceEnLaGuia: true, esObligatorio: true }));
    expect(r).toMatchObject({
      productoId: PRODUCTO,
      grupoId: GRUPO,
      versionDeOpcionesEsperada: 4,
      nombre: "Salsas",
      esObligatorio: true,
      admiteVarias: true,
      seMuestraEnCarta: true,
      apareceEnLaGuia: true,
    });
  });

  it("sin la marca de la guía, la guía va en falso (nunca se asume)", () => {
    expect(entrada(pedido()).apareceEnLaGuia).toBe(false);
  });

  it("una fila existente conserva su id; la descripción y el estado de la ficha viajan, y lo que no se manda va como nulo", () => {
    const r = entrada(
      pedido({
        opciones: [
          fila({ id: O1, descripcion: "Casera", fichaVersion: 3, fichaActiva: false }),
        ] as never,
      }),
    );
    expect(r.opciones).toEqual([
      {
        id: O1,
        clave: "e0",
        nombre: "Mayonesa",
        recargo: "1.00",
        activa: true,
        descripcion: "Casera",
        fichaVersion: 3,
        fichaActiva: false,
      },
    ]);
    const sinFicha = entrada(pedido({ opciones: [fila({ id: O1 })] as never }));
    expect(sinFicha.opciones[0]).toMatchObject({
      descripcion: null,
      fichaVersion: null,
      fichaActiva: null,
    });
  });

  it("una fila existente que no es del grupo se descarta (no se liga a lo que diga el formulario)", () => {
    const r = entrada(
      pedido({
        opciones: [
          fila({ id: "99999999-9999-4999-8999-999999999999", nombre: "Ajena" }),
          fila({ clave: "e1", id: O1 }),
        ] as never,
      }),
    );
    expect(r.opciones.map((o) => o.id)).toEqual([O1]);
  });

  it("una fila nueva lleva un id derivado de la clave del cambio y de su posición: el mismo pedido da lo mismo", () => {
    const p = pedido({ opciones: [fila({ clave: "n0", nombre: "Barbacoa" })] as never });
    const a = entrada(p);
    const b = entrada(p);
    expect(a.opciones[0]?.id).toBe(idDerivado(CLAVE, 0));
    expect(a).toEqual(b);
    const otra = entrada({ ...p, claveDelCambio: "66666666-6666-4666-8666-666666666666" });
    expect(otra.opciones[0]?.id).not.toBe(a.opciones[0]?.id);
  });

  it("una fila nueva con el nombre de una opción desactivada del grupo la reactiva en vez de crear otra", () => {
    const r = entrada(pedido({ opciones: [fila({ clave: "n0", nombre: " KETCHUP " })] as never }));
    expect(r.opciones.map((o) => o.id)).toEqual([O2]);
  });

  it("un mismo id no entra dos veces", () => {
    const r = entrada(
      pedido({
        opciones: [fila({ id: O1 }), fila({ clave: "e1", id: O1, nombre: "Otra" })] as never,
      }),
    );
    expect(r.opciones).toHaveLength(1);
  });

  it.each([
    ["el grupo no existe", undefined, pedido()],
    ["el grupo está desactivado", { ...GRUPO_LEIDO, activo: false }, pedido()],
    ["el grupo es la variante", { ...GRUPO_LEIDO, clase: "VARIANTE" as const }, pedido()],
    ["es el alta (sin grupo)", GRUPO_LEIDO, pedido({ grupoId: null })],
    ["el pedido es de la variante", GRUPO_LEIDO, pedido({ esVariante: true })],
    ["el grupo leído es otro", { ...GRUPO_LEIDO, id: O1 }, pedido()],
  ])("no es editable por esta acción cuando %s", (_caso, grupo, p) => {
    expect(armarLaEntradaDeGuardar(grupo, p)).toBe("GRUPO_NO_EDITABLE");
  });
});

describe("armarLaEntradaDeAlta", () => {
  const alta = (resto: Partial<PedidoDeGrupo> = {}) =>
    pedido({
      grupoId: null,
      apareceEnLaGuia: true,
      opciones: [
        fila({ clave: "n0", nombre: "Barbacoa", descripcion: "Ahumada" }),
        fila({ clave: "n1", nombre: "Ketchup" }),
      ] as never,
      ...resto,
    });

  it("el id del grupo es la clave del cambio, lleva la clase y todas las filas son nuevas con ids derivados", () => {
    const r = armarLaEntradaDeAlta(alta());
    if (r === "NO_ES_UN_ALTA") throw new Error("se esperaba una entrada");
    expect(r).toMatchObject({
      productoId: PRODUCTO,
      grupoId: CLAVE,
      clase: "ADICIONAL",
      versionDeOpcionesEsperada: 4,
      apareceEnLaGuia: true,
    });
    expect(r.opciones.map((o) => o.id)).toEqual([idDerivado(CLAVE, 0), idDerivado(CLAVE, 1)]);
    expect(r.opciones[0]).toMatchObject({ descripcion: "Ahumada", fichaVersion: null });
    expect(armarLaEntradaDeAlta(alta())).toEqual(r);
  });

  it("sin la marca de la guía va en falso", () => {
    const r = armarLaEntradaDeAlta(alta({ apareceEnLaGuia: undefined }));
    expect(r === "NO_ES_UN_ALTA" ? null : r.apareceEnLaGuia).toBe(false);
  });

  it.each([
    ["no es un alta (trae grupo)", alta({ grupoId: GRUPO })],
    ["es de la variante", alta({ esVariante: true })],
    ["la clase no es de la lista", alta({ clase: "VARIANTE" as never })],
  ])("no es un alta cuando %s", (_caso, p) => {
    expect(armarLaEntradaDeAlta(p)).toBe("NO_ES_UN_ALTA");
  });
});
