import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { TIPOS_DE_MEDIO, type TipoDeMedio } from "../estados";
import {
  CATEGORIAS_DE_SALIDA,
  CATEGORIAS_ELEGIBLES_DE_SALIDA,
  LARGO_MAXIMO_DE_LA_REFERENCIA,
  LARGO_MAXIMO_DEL_CONCEPTO,
  MEDIOS_ADMITIDOS_POR_CATEGORIA,
  ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
  categoriaAdmiteElMedio,
  conceptoDesdeTexto,
  decidirImputacionDeLaSalida,
  decidirSalidaDeDinero,
  huellaDeLaSalidaDeDinero,
  huellaDelMovimientoDeDinero,
  referenciaDesdeTexto,
  reglaDeLaCategoria,
  type CamposDeLaHuellaDelMovimientoDeDinero,
} from "./movimiento-de-dinero";

const AVISO_DE_HUELLA =
  "Cambiar el orden o las marcas de la huella rompe la idempotencia de lo ya guardado: una repetición pasaría a ser CLAVE_REUTILIZADA.";

const BASE: CamposDeLaHuellaDelMovimientoDeDinero = {
  sentido: "SALIDA",
  sesionId: "s1",
  importe: "10.00",
  categoria: "GASTO_MENOR",
  concepto: null,
  motivo: "Flete",
  terceroNombre: "Pérez",
  terceroPersonaId: null,
  referencia: null,
  devuelveA: null,
};

describe("categorías de salida", () => {
  it("son seis y la devolución no se elige", () => {
    expect(CATEGORIAS_DE_SALIDA).toHaveLength(6);
    expect(CATEGORIAS_ELEGIBLES_DE_SALIDA).toHaveLength(5);
    expect(CATEGORIAS_ELEGIBLES_DE_SALIDA).not.toContain("DEVOLUCION_DE_UN_COBRO");
  });
  it("el retiro exime de tercero, «otro» lleva motivo propio y la devolución exige el ingreso original; ninguna otra", () => {
    for (const c of CATEGORIAS_DE_SALIDA) {
      expect(reglaDeLaCategoria(c)).toEqual({
        eximeDeTercero: c === "RETIRO_DEL_DUENO",
        motivoPropio: c === "OTRO",
        exigeIngresoOriginal: c === "DEVOLUCION_DE_UN_COBRO",
        llevaRubro: c === "GASTO_MENOR" || c === "OTRO",
      });
    }
  });
});

describe("concepto y referencia", () => {
  it("vacío o en blanco es null; se recorta y se compacta", () => {
    expect(conceptoDesdeTexto(null)).toEqual({ ok: true, valor: null });
    expect(conceptoDesdeTexto("   ")).toEqual({ ok: true, valor: null });
    expect(conceptoDesdeTexto("  Seña   de mesa ")).toEqual({ ok: true, valor: "Seña de mesa" });
    expect(referenciaDesdeTexto(" Rec  123 ")).toEqual({ ok: true, valor: "Rec 123" });
  });
  it("admite el largo máximo exacto y rechaza uno más", () => {
    const c = "x".repeat(LARGO_MAXIMO_DEL_CONCEPTO);
    expect(conceptoDesdeTexto(c)).toEqual({ ok: true, valor: c });
    expect(conceptoDesdeTexto(c + "x")).toEqual({ ok: false, error: "CONCEPTO_INVALIDO" });
    const r = "x".repeat(LARGO_MAXIMO_DE_LA_REFERENCIA);
    expect(referenciaDesdeTexto(r)).toEqual({ ok: true, valor: r });
    expect(referenciaDesdeTexto(r + "x")).toEqual({ ok: false, error: "REFERENCIA_INVALIDA" });
  });
  it("lo que no está en la lista de permitidos se rechaza", () => {
    for (const malo of ["con <b>", "dos\nlíneas", "emoji 😀"]) {
      expect(conceptoDesdeTexto(malo)).toEqual({ ok: false, error: "CONCEPTO_INVALIDO" });
      expect(referenciaDesdeTexto(malo)).toEqual({ ok: false, error: "REFERENCIA_INVALIDA" });
    }
  });
});

describe("huella", () => {
  it("mismo contenido, misma huella (sha256 hex)", () => {
    expect(huellaDelMovimientoDeDinero(BASE)).toBe(huellaDelMovimientoDeDinero({ ...BASE }));
    expect(huellaDelMovimientoDeDinero(BASE)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("un campo distinto, otra huella", () => {
    const variantes: Partial<CamposDeLaHuellaDelMovimientoDeDinero>[] = [
      { sentido: "ENTRADA" },
      { sesionId: "s2" },
      { importe: "10.01" },
      { categoria: "OTRO" },
      { concepto: "c" },
      { motivo: "Otro" },
      { terceroNombre: "Gómez" },
      { terceroPersonaId: "p" },
      { referencia: "r" },
      { devuelveA: "e" },
    ];
    const huellas = new Set(
      [BASE, ...variantes.map((v) => ({ ...BASE, ...v }))].map(huellaDelMovimientoDeDinero),
    );
    expect(huellas.size).toBe(variantes.length + 1);
  });
  it("es el sha256 de la lista ordenada de sus campos, marcada con el nombre del acto", () => {
    const esperada = createHash("sha256")
      .update(
        JSON.stringify([
          "movimiento_de_dinero",
          "SALIDA",
          "s1",
          "10.00",
          "GASTO_MENOR",
          null,
          "Flete",
          "Pérez",
          null,
          null,
          null,
        ]),
      )
      .digest("hex");
    expect(huellaDelMovimientoDeDinero(BASE), AVISO_DE_HUELLA).toBe(esperada);
  });
});

describe("origen de los cobros del acto", () => {
  it("es el que la base compara por texto (cobro.origen_tipo)", () => {
    expect(ORIGEN_DEL_MOVIMIENTO_DE_DINERO).toBe("caja.movimiento_de_dinero");
  });
});

const PERSONA = "6a8c365f-1267-5be4-b87f-adab34a51625";
const ars = (monto: string) => ({ moneda: "ARS", monto });
const SALIDA_VALIDA = {
  categoria: "GASTO_MENOR",
  importe: ars("1500.50"),
  motivo: "  Flete   de  mesa ",
  referencia: " Rec  1 ",
  tercero: { nombre: "  Juan   Pérez " },
};

describe("medios por categoría", () => {
  it("hoy toda categoría admite todos los tipos de medio, y un tipo que no existe no", () => {
    for (const c of CATEGORIAS_DE_SALIDA) {
      expect([...MEDIOS_ADMITIDOS_POR_CATEGORIA[c]]).toEqual([...TIPOS_DE_MEDIO]);
      for (const t of TIPOS_DE_MEDIO) expect(categoriaAdmiteElMedio(c, t), `${c} ${t}`).toBe(true);
      expect(categoriaAdmiteElMedio(c, "CHEQUE" as TipoDeMedio)).toBe(false);
    }
  });
});

describe("decidirSalidaDeDinero", () => {
  it("arma la salida con el importe exacto, el motivo y la referencia normalizados y el tercero por nombre", () => {
    const r = decidirSalidaDeDinero(SALIDA_VALIDA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.categoria).toBe("GASTO_MENOR");
    expect(importeATexto(r.valor.importe)).toBe("1500.50");
    expect(r.valor.motivo).toBe("Flete de mesa");
    expect(r.valor.referencia).toBe("Rec 1");
    expect(r.valor.tercero).toEqual({ tipo: "NOMBRE", nombre: "Juan Pérez" });
    expect(r.valor.eximeDeTercero).toBe(false);
    expect(Object.keys(r.valor).sort()).toEqual(
      ["categoria", "eximeDeTercero", "importe", "motivo", "referencia", "tercero"].sort(),
    );
  });
  it("sin referencia ni tercero devuelve null en los dos", () => {
    const r = decidirSalidaDeDinero({
      categoria: "OTRO",
      importe: ars("5.00"),
      motivo: "Motivo propio",
      tercero: null,
    });
    expect(r.ok && r.valor.referencia).toBeNull();
    expect(r.ok && r.valor.tercero).toBeNull();
  });
  it("un empleado (persona de la empresa) es un tercero válido de una salida", () => {
    const r = decidirSalidaDeDinero({
      categoria: "ADELANTO_DE_SUELDO",
      importe: ars("5.00"),
      motivo: "Adelanto",
      tercero: { personaId: PERSONA },
    });
    expect(r.ok && r.valor.tercero).toEqual({ tipo: "EMPLEADO", personaId: PERSONA });
  });
  it("acepta cada categoría elegible y la devuelve; solo el retiro del dueño exime de tercero", () => {
    for (const c of CATEGORIAS_ELEGIBLES_DE_SALIDA) {
      const r = decidirSalidaDeDinero({ ...SALIDA_VALIDA, categoria: c });
      expect(r.ok && r.valor.categoria, c).toBe(c);
      expect(r.ok && r.valor.eximeDeTercero, c).toBe(c === "RETIRO_DEL_DUENO");
    }
  });
  it("la devolución de un cobro y cualquier otra categoría es CATEGORIA_INVALIDA", () => {
    for (const mala of ["DEVOLUCION_DE_UN_COBRO", "INEXISTENTE", "", "gasto_menor"]) {
      expect(decidirSalidaDeDinero({ ...SALIDA_VALIDA, categoria: mala }), mala).toEqual({
        ok: false,
        error: "CATEGORIA_INVALIDA",
      });
    }
  });
  it("el importe tiene que ser positivo, en ARS y con dos decimales como mucho", () => {
    for (const monto of ["0.00", "-1.00", "1.001", "1e3", "1000000000.00"]) {
      expect(decidirSalidaDeDinero({ ...SALIDA_VALIDA, importe: ars(monto) }), monto).toEqual({
        ok: false,
        error: "IMPORTE_INVALIDO",
      });
    }
    expect(
      decidirSalidaDeDinero({ ...SALIDA_VALIDA, importe: { moneda: "USD", monto: "1.00" } }),
    ).toEqual({ ok: false, error: "MONEDA_NO_SOPORTADA" });
    const centavo = decidirSalidaDeDinero({ ...SALIDA_VALIDA, importe: ars("0.01") });
    expect(centavo.ok && importeATexto(centavo.valor.importe)).toBe("0.01");
    const tope = decidirSalidaDeDinero({ ...SALIDA_VALIDA, importe: ars("999999999.99") });
    expect(tope.ok && importeATexto(tope.valor.importe)).toBe("999999999.99");
  });
  it("el motivo es obligatorio", () => {
    for (const motivo of [null, undefined, "", "   ", "con <b>"]) {
      expect(decidirSalidaDeDinero({ ...SALIDA_VALIDA, motivo })).toEqual({
        ok: false,
        error: "MOTIVO_INVALIDO",
      });
    }
  });
  it("la referencia pasada de largo o fuera de la lista de permitidos es REFERENCIA_INVALIDA", () => {
    const justa = "x".repeat(LARGO_MAXIMO_DE_LA_REFERENCIA);
    expect(decidirSalidaDeDinero({ ...SALIDA_VALIDA, referencia: justa }).ok).toBe(true);
    for (const referencia of [justa + "x", "con <b>"]) {
      expect(decidirSalidaDeDinero({ ...SALIDA_VALIDA, referencia })).toEqual({
        ok: false,
        error: "REFERENCIA_INVALIDA",
      });
    }
  });
  it("el tercero con nombre y persona a la vez, o con una persona que no es un uuid, es TERCERO_INVALIDO", () => {
    for (const tercero of [{ nombre: "Pérez", personaId: PERSONA }, { personaId: "no-es-uuid" }]) {
      expect(decidirSalidaDeDinero({ ...SALIDA_VALIDA, tercero })).toEqual({
        ok: false,
        error: "TERCERO_INVALIDO",
      });
    }
  });
  it("con varios errores a la vez devuelve el primero en este orden: categoría, importe, motivo, referencia, tercero", () => {
    const todoMal = {
      categoria: "NO",
      importe: ars("0.00"),
      motivo: "",
      referencia: "x".repeat(LARGO_MAXIMO_DE_LA_REFERENCIA + 1),
      tercero: { personaId: "no-es-uuid" },
    };
    expect(decidirSalidaDeDinero(todoMal)).toEqual({ ok: false, error: "CATEGORIA_INVALIDA" });
    const sinCategoria = { ...todoMal, categoria: "OTRO" };
    expect(decidirSalidaDeDinero(sinCategoria)).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    const sinImporte = { ...sinCategoria, importe: ars("1.00") };
    expect(decidirSalidaDeDinero(sinImporte)).toEqual({ ok: false, error: "MOTIVO_INVALIDO" });
    const sinMotivo = { ...sinImporte, motivo: "Motivo" };
    expect(decidirSalidaDeDinero(sinMotivo)).toEqual({ ok: false, error: "REFERENCIA_INVALIDA" });
    const sinReferencia = { ...sinMotivo, referencia: null };
    expect(decidirSalidaDeDinero(sinReferencia)).toEqual({ ok: false, error: "TERCERO_INVALIDO" });
  });
});

describe("huellaDeLaSalidaDeDinero", () => {
  const BASE_SALIDA = {
    cajaId: "caja-1",
    medioDePagoId: "medio-1",
    cuentaDeCobroId: "cuenta-1" as string | null,
    importe: "10.00",
    categoria: "GASTO_MENOR" as const,
    motivo: "Flete",
    terceroNombre: "Pérez" as string | null,
    terceroPersonaId: null as string | null,
    referencia: "Rec 1" as string | null,
  };
  const sha = (partes: readonly unknown[]) =>
    createHash("sha256").update(JSON.stringify(partes)).digest("hex");

  it("es el sha256 de la huella del acto (sentido SALIDA, la caja en lugar de la sesión) más el medio y su cuenta", () => {
    const delActo = sha([
      "movimiento_de_dinero",
      "SALIDA",
      "caja-1",
      "10.00",
      "GASTO_MENOR",
      null,
      "Flete",
      "Pérez",
      null,
      "Rec 1",
      null,
    ]);
    expect(huellaDeLaSalidaDeDinero(BASE_SALIDA), AVISO_DE_HUELLA).toBe(
      sha([delActo, "medio-1", "cuenta-1"]),
    );
  });
  it("sin cuenta de cobro la escribe como null", () => {
    const delActo = huellaDelMovimientoDeDinero({
      sentido: "SALIDA",
      sesionId: "caja-1",
      importe: "10.00",
      categoria: "GASTO_MENOR",
      concepto: null,
      motivo: "Flete",
      terceroNombre: "Pérez",
      terceroPersonaId: null,
      referencia: "Rec 1",
      devuelveA: null,
    });
    expect(huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, cuentaDeCobroId: null })).toBe(
      sha([delActo, "medio-1", null]),
    );
  });
  it("cualquier campo distinto, otra huella (la misma clave con otro medio es CLAVE_REUTILIZADA)", () => {
    const variantes: Partial<typeof BASE_SALIDA>[] = [
      { cajaId: "caja-2" },
      { medioDePagoId: "medio-2" },
      { cuentaDeCobroId: "cuenta-2" },
      { cuentaDeCobroId: null },
      { importe: "10.01" },
      { categoria: "OTRO" as never },
      { motivo: "Otro" },
      { terceroNombre: "Gómez" },
      { terceroNombre: null, terceroPersonaId: PERSONA },
      { referencia: "Rec 2" },
      { referencia: null },
    ];
    const huellas = new Set(
      [BASE_SALIDA, ...variantes.map((v) => ({ ...BASE_SALIDA, ...v }))].map(
        huellaDeLaSalidaDeDinero,
      ),
    );
    expect(huellas.size).toBe(variantes.length + 1);
  });
});

describe("huellaDeLaSalidaDeDinero con rubro y sucursal imputada (GS-CAJA)", () => {
  const BASE_SALIDA = {
    cajaId: "caja-1",
    medioDePagoId: "medio-1",
    cuentaDeCobroId: null,
    importe: "10.00",
    categoria: "GASTO_MENOR" as const,
    motivo: "Flete",
    terceroNombre: "Pérez",
    terceroPersonaId: null,
    referencia: null,
  };
  const RUBRO = "11111111-1111-4111-8111-111111111111";
  const OTRO_RUBRO = "22222222-2222-4222-8222-222222222222";
  const SUCURSAL = "33333333-3333-4333-8333-333333333333";
  const OTRA_SUCURSAL = "44444444-4444-4444-8444-444444444444";

  it("sin rubro ni sucursal (ausentes, undefined o null) la huella es la de siempre: un pedido anterior al despliegue repetido después da la misma", () => {
    const legada = huellaDeLaSalidaDeDinero(BASE_SALIDA);
    expect(huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, rubroId: undefined })).toBe(legada);
    expect(
      huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, rubroId: null, sucursalImputadaId: null }),
    ).toBe(legada);
  });
  it("el rubro y la sucursal, si vienen, entran: otro rubro u otra sucursal con la misma clave es otra huella, y no se confunden entre sí", () => {
    const huellas = new Set([
      huellaDeLaSalidaDeDinero(BASE_SALIDA),
      huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, rubroId: RUBRO }),
      huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, rubroId: OTRO_RUBRO }),
      huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, rubroId: RUBRO, sucursalImputadaId: SUCURSAL }),
      huellaDeLaSalidaDeDinero({
        ...BASE_SALIDA,
        rubroId: RUBRO,
        sucursalImputadaId: OTRA_SUCURSAL,
      }),
      // El mismo id en el lugar del otro campo no da la misma huella.
      huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, rubroId: SUCURSAL }),
      huellaDeLaSalidaDeDinero({ ...BASE_SALIDA, sucursalImputadaId: RUBRO }),
    ]);
    expect(huellas.size).toBe(7);
  });
  it("es estable: el mismo pedido da siempre la misma huella", () => {
    const pedido = { ...BASE_SALIDA, rubroId: RUBRO, sucursalImputadaId: SUCURSAL };
    expect(huellaDeLaSalidaDeDinero(pedido)).toBe(huellaDeLaSalidaDeDinero({ ...pedido }));
  });
});

describe("decidirImputacionDeLaSalida", () => {
  const RUBRO = "11111111-1111-4111-8111-111111111111";
  const SUCURSAL = "33333333-3333-4333-8333-333333333333";

  it("el gasto menor y «otro» exigen rubro; sin él, RUBRO_OBLIGATORIO (también con solo la sucursal)", () => {
    for (const categoria of ["GASTO_MENOR", "OTRO"] as const) {
      expect(decidirImputacionDeLaSalida(categoria, {})).toEqual({
        ok: false,
        error: "RUBRO_OBLIGATORIO",
      });
      expect(decidirImputacionDeLaSalida(categoria, { rubroId: null })).toEqual({
        ok: false,
        error: "RUBRO_OBLIGATORIO",
      });
      expect(decidirImputacionDeLaSalida(categoria, { sucursalImputadaId: SUCURSAL })).toEqual({
        ok: false,
        error: "RUBRO_OBLIGATORIO",
      });
    }
  });
  it("con rubro, queda imputada: la sucursal ausente es null (la de la caja)", () => {
    expect(decidirImputacionDeLaSalida("GASTO_MENOR", { rubroId: RUBRO })).toEqual({
      ok: true,
      valor: { rubroId: RUBRO, sucursalImputadaId: null },
    });
    expect(
      decidirImputacionDeLaSalida("OTRO", { rubroId: RUBRO, sucursalImputadaId: SUCURSAL }),
    ).toEqual({ ok: true, valor: { rubroId: RUBRO, sucursalImputadaId: SUCURSAL } });
  });
  it("en las otras categorías ni el rubro ni la sucursal se admiten (RUBRO_NO_ADMITIDO); sin ellos, pasa", () => {
    for (const categoria of [
      "RETIRO_DEL_DUENO",
      "ADELANTO_DE_SUELDO",
      "PROPINA_ENTREGADA",
      "DEVOLUCION_DE_UN_COBRO",
    ] as const) {
      expect(decidirImputacionDeLaSalida(categoria, {})).toEqual({
        ok: true,
        valor: { rubroId: null, sucursalImputadaId: null },
      });
      expect(decidirImputacionDeLaSalida(categoria, { rubroId: RUBRO })).toEqual({
        ok: false,
        error: "RUBRO_NO_ADMITIDO",
      });
      expect(decidirImputacionDeLaSalida(categoria, { sucursalImputadaId: SUCURSAL })).toEqual({
        ok: false,
        error: "RUBRO_NO_ADMITIDO",
      });
    }
  });
  it("un id que no es un UUID canónico no puede existir", () => {
    expect(decidirImputacionDeLaSalida("GASTO_MENOR", { rubroId: "no-es-uuid" })).toEqual({
      ok: false,
      error: "RUBRO_NO_ENCONTRADO",
    });
    expect(
      decidirImputacionDeLaSalida("GASTO_MENOR", { rubroId: RUBRO, sucursalImputadaId: "x" }),
    ).toEqual({ ok: false, error: "SUCURSAL_NO_ENCONTRADA" });
  });
});
