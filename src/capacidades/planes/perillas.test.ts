import { describe, expect, expectTypeOf, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import {
  CATALOGO_DE_PERILLAS,
  type AmbitoDePerilla,
  type ClavePerilla,
  type DefinicionDePerilla,
} from "./perillas";

/**
 * El catálogo de perillas (marcas y planes, §B.5.1). Trae `empresas_por_tenant` y las seis de catálogo y stock. Las
 * reglas de forma se fijan acá y valen para las que sume cada módulo: son las mismas que la base repite
 * en `ajuste_de_perilla` (clave y valor).
 */

const FORMATO_DE_CLAVE = /^[a-z][a-z0-9_.]{1,63}$/;
const AMBITOS: readonly AmbitoDePerilla[] = ["TENANT", "EMPRESA", "SUCURSAL"];
/** El mayor límite que admite la base: `^(0|[1-9][0-9]{0,8}|ILIMITADO)$`. */
const LIMITE_MAXIMO = 999_999_999;

/** Los problemas de una definición, o una lista vacía si está bien. */
function problemasDe(
  clave: string,
  d: DefinicionDePerilla,
  catalogo: Readonly<Record<string, DefinicionDePerilla>>,
): string[] {
  const p: string[] = [];
  if (!FORMATO_DE_CLAVE.test(clave)) p.push("clave mal formada");
  if (!AMBITOS.includes(d.ambito)) p.push("ámbito desconocido");
  if (!Object.hasOwn(CATALOGO_DE_MODULOS, d.modulo)) p.push("módulo inexistente");
  if (d.tipo === "INTERRUPTOR") {
    if (typeof d.base.encendida !== "boolean") p.push("base de interruptor inválida");
  } else {
    const l = d.base.limite;
    const entero = typeof l === "number" && Number.isInteger(l) && l >= 0 && l <= LIMITE_MAXIMO;
    if (l !== "ILIMITADO" && !entero) p.push("base de límite inválida");
  }
  if (d.requiere !== undefined) {
    if (d.requiere === clave) p.push("se requiere a sí misma");
    else if (!Object.hasOwn(catalogo, d.requiere)) p.push("requiere una perilla inexistente");
  }
  return p;
}

/** ¿Hay un ciclo en los `requiere`? (Cada perilla requiere a lo sumo una.) */
function tieneCiclo(catalogo: Readonly<Record<string, DefinicionDePerilla>>): boolean {
  for (const inicio of Object.keys(catalogo)) {
    const visto = new Set<string>();
    let actual: string | undefined = inicio;
    while (actual !== undefined) {
      if (visto.has(actual)) return true;
      visto.add(actual);
      actual = catalogo[actual]?.requiere;
    }
  }
  return false;
}

const entradas = Object.entries(CATALOGO_DE_PERILLAS) as [string, DefinicionDePerilla][];
const catalogoComoTabla: Readonly<Record<string, DefinicionDePerilla>> = CATALOGO_DE_PERILLAS;

describe("el catálogo de perillas real", () => {
  it("trae dieciséis perillas: empresas_por_tenant (de administración), cuatro de catálogo y stock y tres de E6 (lotes, calidad de lote y producción), interruptores de empresa apagados, cajas_por_sucursal (de caja, límite por sucursal con base 1) y roles_propios_por_empresa (de administración, límite sin tope de base)", () => {
    expect(CATALOGO_DE_PERILLAS).toEqual({
      empresas_por_tenant: {
        ambito: "TENANT",
        tipo: "LIMITE",
        base: { limite: 1 },
        modulo: "administracion",
      },
      composiciones_con_perdida: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "stock",
      },
      subcomposiciones: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "stock",
      },
      conjuntos: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "catalogo",
      },
      composiciones_por_tamano: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "stock",
      },
      lotes: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "stock",
      },
      calidad_de_lote: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "stock",
      },
      produccion: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "produccion",
      },
      cajas_por_sucursal: {
        ambito: "SUCURSAL",
        tipo: "LIMITE",
        base: { limite: 1 },
        modulo: "caja",
      },
      vidriera_por_qr: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "vidriera",
      },
      vidriera_modelo_libro: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "vidriera",
        requiere: "vidriera_por_qr",
      },
      salon: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "salon",
      },
      venta_por_fracciones_y_peso: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "catalogo",
      },
      recepcion_separada: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "compras",
      },
      conciliacion_de_tres_vias: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "compras",
        requiere: "recepcion_separada",
      },
      roles_propios_por_empresa: {
        ambito: "EMPRESA",
        tipo: "LIMITE",
        base: { limite: "ILIMITADO" },
        modulo: "administracion",
      },
      facturar_antes_de_cobrar: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "ventas",
      },
      cargar_facturas_a_cuenta: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "cuenta_corriente",
      },
      cargar_facturas_cargadas_a_cuenta: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "cuenta_corriente",
      },
      corte_de_cargo_de_facturas: {
        ambito: "EMPRESA",
        tipo: "LIMITE",
        base: { limite: 0 },
        modulo: "cuenta_corriente",
      },
      limpieza_de_habitaciones: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "reservas",
      },
      cobro_de_senas: {
        ambito: "EMPRESA",
        tipo: "INTERRUPTOR",
        base: { encendida: false },
        modulo: "reservas",
      },
    });
  });

  it("la clave es un tipo cerrado: una perilla mal escrita no compila", () => {
    expectTypeOf<ClavePerilla>().toEqualTypeOf<
      | "empresas_por_tenant"
      | "composiciones_con_perdida"
      | "subcomposiciones"
      | "conjuntos"
      | "composiciones_por_tamano"
      | "cajas_por_sucursal"
      | "roles_propios_por_empresa"
      | "lotes"
      | "calidad_de_lote"
      | "produccion"
      | "vidriera_por_qr"
      | "vidriera_modelo_libro"
      | "salon"
      | "venta_por_fracciones_y_peso"
      | "recepcion_separada"
      | "conciliacion_de_tres_vias"
      | "facturar_antes_de_cobrar"
      | "cargar_facturas_a_cuenta"
      | "cargar_facturas_cargadas_a_cuenta"
      | "corte_de_cargo_de_facturas"
      | "cobro_de_senas"
      | "limpieza_de_habitaciones"
    >();
    // @ts-expect-error esa perilla no está declarada (la registra el módulo que la verifica)
    const inventada: ClavePerilla = "terminal_compartida";
    expect(inventada in CATALOGO_DE_PERILLAS).toBe(false);
  });

  it("las retiradas (decisiones 138 y 133) y las diferidas o descartadas (terminal_compartida; ventas_excedentes, decisión 152) no se declaran", () => {
    for (const clave of [
      "variantes_y_grupos_de_precio",
      "elecciones_reutilizables",
      "terminal_compartida",
      "ventas_excedentes",
    ]) {
      expect(Object.hasOwn(CATALOGO_DE_PERILLAS, clave), clave).toBe(false);
    }
  });

  it("las de la carta que todavía no se construyeron no se declaran: ni las de fotos, otros modelos ni estadísticas (`vidriera_por_qr` desde T2 y `vidriera_modelo_libro` sí)", () => {
    for (const clave of [
      "productos_con_foto",
      "fotos_alojadas",
      "vidriera_modelo_cuadricula",
      "vidriera_modelo_tablero",
      "vidriera_estadisticas",
    ]) {
      expect(Object.hasOwn(CATALOGO_DE_PERILLAS, clave), clave).toBe(false);
    }
  });

  it("cada perilla la verifica el módulo que la nombra: las de recetas, stock; la de combos, catálogo; la de cajas, caja; la del salón, salón; la de facturar antes de cobrar, ventas", () => {
    const duenos = Object.fromEntries(
      Object.entries(catalogoComoTabla).map(([clave, d]) => [clave, d.modulo]),
    );
    expect(duenos).toEqual({
      empresas_por_tenant: "administracion",
      composiciones_con_perdida: "stock",
      subcomposiciones: "stock",
      conjuntos: "catalogo",
      composiciones_por_tamano: "stock",
      lotes: "stock",
      calidad_de_lote: "stock",
      produccion: "produccion",
      cajas_por_sucursal: "caja",
      vidriera_por_qr: "vidriera",
      vidriera_modelo_libro: "vidriera",
      salon: "salon",
      venta_por_fracciones_y_peso: "catalogo",
      recepcion_separada: "compras",
      conciliacion_de_tres_vias: "compras",
      roles_propios_por_empresa: "administracion",
      facturar_antes_de_cobrar: "ventas",
      cargar_facturas_a_cuenta: "cuenta_corriente",
      cargar_facturas_cargadas_a_cuenta: "cuenta_corriente",
      corte_de_cargo_de_facturas: "cuenta_corriente",
      cobro_de_senas: "reservas",
      limpieza_de_habitaciones: "reservas",
    });
  });

  it.each(entradas)("%s: definición bien formada", (clave, definicion) => {
    expect(problemasDe(clave, definicion, catalogoComoTabla)).toEqual([]);
  });

  it("no hay ciclos entre los `requiere`", () => {
    expect(tieneCiclo(catalogoComoTabla)).toBe(false);
  });
});

describe("las reglas del catálogo de perillas (con la violación inyectada)", () => {
  const sana: DefinicionDePerilla = {
    ambito: "EMPRESA",
    tipo: "INTERRUPTOR",
    base: { encendida: false },
    modulo: "administracion",
  };
  const conOtras = (extra: Record<string, DefinicionDePerilla> = {}) => ({
    sana,
    ...extra,
  });

  it("una definición sana no tiene problemas", () => {
    expect(problemasDe("sana", sana, conOtras())).toEqual([]);
    expect(
      problemasDe("tope", { ...sana, tipo: "LIMITE", base: { limite: "ILIMITADO" } }, conOtras()),
    ).toEqual([]);
    expect(
      problemasDe("tope", { ...sana, tipo: "LIMITE", base: { limite: 0 } }, conOtras()),
    ).toEqual([]);
    expect(
      problemasDe("tope", { ...sana, tipo: "LIMITE", base: { limite: LIMITE_MAXIMO } }, conOtras()),
    ).toEqual([]);
  });

  it.each([["Mayuscula"], ["con espacio"], ["a"], ["1numero"], ["x".repeat(65)], [""]])(
    "clave mal formada: %j",
    (clave) => {
      expect(problemasDe(clave, sana, conOtras())).toEqual(["clave mal formada"]);
    },
  );

  it("ámbito desconocido, módulo inexistente", () => {
    expect(problemasDe("x_x", { ...sana, ambito: "PLANETA" } as never, conOtras())).toEqual([
      "ámbito desconocido",
    ]);
    expect(
      problemasDe("x_x", { ...sana, modulo: "modulo_que_no_existe" } as never, conOtras()),
    ).toEqual(["módulo inexistente"]);
  });

  it.each([[-1], [1.5], [LIMITE_MAXIMO + 1], [Number.NaN], ["muchos"]])(
    "base de límite inválida: %j",
    (limite) => {
      const d = { ...sana, tipo: "LIMITE", base: { limite } } as never;
      expect(problemasDe("x_x", d, conOtras())).toEqual(["base de límite inválida"]);
    },
  );

  it("base de interruptor inválida", () => {
    const d = { ...sana, base: { encendida: 1 } } as never;
    expect(problemasDe("x_x", d, conOtras())).toEqual(["base de interruptor inválida"]);
  });

  it("requiere: otra perilla que existe pasa; a sí misma o inexistente, no", () => {
    expect(problemasDe("x_x", { ...sana, requiere: "sana" }, conOtras())).toEqual([]);
    expect(problemasDe("x_x", { ...sana, requiere: "x_x" }, conOtras())).toEqual([
      "se requiere a sí misma",
    ]);
    expect(problemasDe("x_x", { ...sana, requiere: "fantasma" }, conOtras())).toEqual([
      "requiere una perilla inexistente",
    ]);
  });

  it("un ciclo entre perillas se detecta", () => {
    const a: DefinicionDePerilla = { ...sana, requiere: "b" };
    const b: DefinicionDePerilla = { ...sana, requiere: "a" };
    expect(tieneCiclo({ a, b })).toBe(true);
    expect(tieneCiclo({ a: { ...sana }, b: { ...sana, requiere: "a" } })).toBe(false);
    expect(tieneCiclo({ a: { ...sana, requiere: "a" } })).toBe(true);
  });
});
