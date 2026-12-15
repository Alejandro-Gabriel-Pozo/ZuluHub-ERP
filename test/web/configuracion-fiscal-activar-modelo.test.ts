import { describe, expect, it } from "vitest";
import type { DiagnosticoDeActivacionParaLaPantalla } from "../../src/composicion/facturacion-web";
import { armarActivarFacturacion } from "../../apps/web/ui/plantillas/configuracion-fiscal/modelo-de-activar-facturacion";

/**
 * El modelo de «Activar facturación» (DEC-FIS-049): del diagnóstico del servidor, lo que se ve. Solo elige el texto aprobado de cada motivo;
 * no decide nada: el servidor ya dijo qué falla. Sin ruta para el servicio ni para el punto de venta bloqueado, y con la condición desconocida
 * salen las dos rutas rotuladas, nunca una adivinada.
 */

type Paso = DiagnosticoDeActivacionParaLaPantalla["pasos"][number];
const diag = (
  pasos: readonly [Paso, Paso, Paso],
  cambios: Partial<DiagnosticoDeActivacionParaLaPantalla> = {},
): DiagnosticoDeActivacionParaLaPantalla => ({
  numero: 3,
  pasos,
  arcaNoResponde: false,
  puedePasar: false,
  condicion: "MONOTRIBUTO",
  numerosDeArcaParaUsar: [],
  ...cambios,
});
const LISTO = (paso: Paso["paso"]): Paso => ({ paso, estado: "LISTO", motivo: null });
const PENDIENTE = (paso: Paso["paso"]): Paso => ({ paso, estado: "PENDIENTE", motivo: null });
const FALLA = (paso: Paso["paso"], motivo: NonNullable<Paso["motivo"]>): Paso => ({
  paso,
  estado: "FALLA",
  motivo,
});
const falloElPv = (motivo: NonNullable<Paso["motivo"]>, cambios = {}) =>
  armarActivarFacturacion(
    diag([LISTO("CERTIFICADO"), LISTO("SERVICIO"), FALLA("PUNTO_DE_VENTA", motivo)], cambios),
  );
const detalleDelPv = (a: ReturnType<typeof armarActivarFacturacion>) => a.pasos[2]?.detalle ?? null;

const RUTA_MONO =
  "Administración de puntos de venta y domicilios › A/B/M de puntos de venta › Agregar › Sistema: Factura Electrónica - Monotributo - Webservices";
const RUTA_RI =
  "Administración de puntos de venta y domicilios › A/B/M de puntos de venta › Agregar › Sistema: Factura Electrónica - RI IVA - Aplicativo y Webservices";

describe("activar facturación: los pasos", () => {
  it("todo en orden: tres pasos «Listo», sin detalle, y puede pasar", () => {
    const a = armarActivarFacturacion(
      diag([LISTO("CERTIFICADO"), LISTO("SERVICIO"), LISTO("PUNTO_DE_VENTA")], {
        puedePasar: true,
      }),
    );
    expect(a.titulo).toBe("Activar facturación");
    expect(a.pasos.map((p) => p.nombre)).toEqual([
      "Certificado",
      "Servicio de facturación electrónica",
      "Punto de venta 00003",
    ]);
    expect(a.pasos.map((p) => p.textoDelEstado)).toEqual(["Listo", "Listo", "Listo"]);
    expect(a.pasos.map((p) => p.detalle)).toEqual([null, null, null]);
    expect(a.puedePasar).toBe(true);
  });

  it("la primera falla lleva su mensaje; los siguientes quedan «Pendiente» sin detalle", () => {
    const a = armarActivarFacturacion(
      diag([
        FALLA("CERTIFICADO", "CERTIFICADO_FALTANTE"),
        PENDIENTE("SERVICIO"),
        PENDIENTE("PUNTO_DE_VENTA"),
      ]),
    );
    expect(a.pasos.map((p) => p.textoDelEstado)).toEqual([
      "Falta resolver",
      "Pendiente",
      "Pendiente",
    ]);
    expect(a.pasos[0]?.detalle?.mensaje).toBe("Falta cargar");
    expect(a.pasos[0]?.detalle?.botones).toEqual(["CARGAR_CERTIFICADO"]);
    expect(a.pasos[1]?.detalle).toBeNull();
    expect(a.puedePasar).toBe(false);
  });

  it.each([
    ["CERTIFICADO_VENCIDO", "El certificado de ARCA está vencido."],
    ["CERTIFICADO_NO_SIRVE", "El certificado de ARCA de este punto de venta no se pudo usar."],
  ] as const)("certificado %s: el mensaje aprobado y «Cargar certificado»", (motivo, texto) => {
    const d = armarActivarFacturacion(
      diag([FALLA("CERTIFICADO", motivo), PENDIENTE("SERVICIO"), PENDIENTE("PUNTO_DE_VENTA")]),
    ).pasos[0]?.detalle;
    expect(d?.mensaje).toContain(texto);
    expect(d?.botones).toEqual(["CARGAR_CERTIFICADO"]);
    expect(d?.rutas).toEqual([]);
  });

  it.each([
    ["CUIT_NO_REPRESENTADA", "no corresponde al CUIT"],
    ["SERVICIO_NO_AUTORIZADO", "no está autorizado en ARCA para facturar"],
  ] as const)(
    "servicio %s: solo el mensaje existente, SIN ruta (el nombre exacto del servicio no está verificado)",
    (motivo, texto) => {
      const d = armarActivarFacturacion(
        diag([LISTO("CERTIFICADO"), FALLA("SERVICIO", motivo), PENDIENTE("PUNTO_DE_VENTA")]),
      ).pasos[1]?.detalle;
      expect(d?.mensaje).toContain(texto);
      expect(d?.rutas).toEqual([]);
      expect(d?.botones).toEqual(["REVISAR", "COPIAR"]);
    },
  );

  it("ARCA no responde: el aviso aprobado aparte y los pasos «Pendiente»", () => {
    const a = armarActivarFacturacion(
      diag([PENDIENTE("CERTIFICADO"), PENDIENTE("SERVICIO"), PENDIENTE("PUNTO_DE_VENTA")], {
        arcaNoResponde: true,
      }),
    );
    expect(a.avisoDeArca?.mensaje).toBe(
      "ARCA no está disponible en este momento. Intentá de nuevo en unos minutos.",
    );
    expect(a.pasos.map((p) => p.textoDelEstado)).toEqual(["Pendiente", "Pendiente", "Pendiente"]);
  });
});

describe("activar facturación: la ruta del punto de venta según la condición", () => {
  it.each([
    ["MONOTRIBUTO", [RUTA_MONO]],
    ["RESPONSABLE_INSCRIPTO", [RUTA_RI]],
  ] as const)("%s: una sola ruta, sin rótulo", (condicion, caminos) => {
    const d = detalleDelPv(falloElPv("NO_FIGURA", { condicion }));
    expect(d?.rutas.map((r) => r.camino)).toEqual(caminos);
    expect(d?.rutas.map((r) => r.rotulo)).toEqual([null]);
  });

  it.each(["OTRA", "SIN_DATO"] as const)(
    "%s: las DOS rutas, cada una rotulada con su condición; nunca una adivinada",
    (condicion) => {
      const d = detalleDelPv(falloElPv("NO_FIGURA", { condicion }));
      expect(d?.rutas).toEqual([
        { rotulo: "Responsable Monotributo", camino: RUTA_MONO },
        { rotulo: "IVA Responsable Inscripto", camino: RUTA_RI },
      ]);
      expect(d?.condicion).toBeNull();
    },
  );

  it.each(["SIN_PUNTOS_DE_VENTA", "NO_FIGURA", "DADO_DE_BAJA", "SOLO_CAEA"] as const)(
    "%s: lleva la ruta de alta y el aviso de «Factura en línea»",
    (motivo) => {
      const d = detalleDelPv(falloElPv(motivo));
      expect(d?.rutas).toHaveLength(1);
      expect(d?.avisoEnLinea).toContain("Factura en línea");
      expect(d?.condicion).toBe("Responsable Monotributo");
    },
  );

  it.each(["BLOQUEADO", "REPETIDO"] as const)(
    "%s: sin ruta ni aviso, solo el mensaje (ninguna fuente dice cómo se arregla)",
    (motivo) => {
      const d = detalleDelPv(falloElPv(motivo));
      expect(d?.rutas).toEqual([]);
      expect(d?.avisoEnLinea).toBeNull();
    },
  );

  it("«Copiar» arma el título, el paso con su mensaje y la ruta en ARCA", () => {
    const d = detalleDelPv(falloElPv("NO_FIGURA"));
    expect(d?.paraCopiar.split("\n")).toEqual([
      "Activar facturación",
      "Punto de venta 00003: ARCA no tiene este punto de venta para facturar por web services. Dalo de alta en ARCA con este número, o corregí el número.",
      `En ARCA, con la clave fiscal del titular: ${RUTA_MONO}`,
    ]);
  });

  it("«Copiar» con dos rutas las rotula", () => {
    const d = detalleDelPv(falloElPv("NO_FIGURA", { condicion: "SIN_DATO" }));
    const lineas = d?.paraCopiar.split("\n") ?? [];
    expect(lineas[2]).toBe(
      `En ARCA, con la clave fiscal del titular: Responsable Monotributo: ${RUTA_MONO}`,
    );
    expect(lineas[3]).toBe(
      `En ARCA, con la clave fiscal del titular: IVA Responsable Inscripto: ${RUTA_RI}`,
    );
  });
});

describe("activar facturación: «Usar»", () => {
  it("un botón por número que el servidor ofrece, con su texto", () => {
    const a = falloElPv("NO_FIGURA", { numerosDeArcaParaUsar: [1, 4] });
    expect(a.paraUsar).toEqual([
      { numero: 1, texto: "Usar 00001" },
      { numero: 4, texto: "Usar 00004" },
    ]);
    expect(a.textoDeDisponibles).toBe(
      "ARCA tiene estos puntos de venta para facturar por web services:",
    );
  });

  it("sin números del servidor no hay botones", () => {
    expect(falloElPv("NO_FIGURA").paraUsar).toEqual([]);
  });
});
