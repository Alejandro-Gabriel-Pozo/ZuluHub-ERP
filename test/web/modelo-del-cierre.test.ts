import { describe, expect, it } from "vitest";
import { CONTROLES_DE_CAJA } from "../../src/modulos/caja/publico";
import { aporteDeVentas } from "../../src/modulos/ventas/publico";
import { CONTROLES_DE_STOCK } from "../../src/modulos/stock/publico";
import type { CierreParaLaPantalla } from "../../src/capacidades/experiencia/vista-del-cierre";
import {
  CONTROLES_QUE_NO_SE_MUESTRAN,
  TEXTO_DE_CONTROL,
  armarElModeloDelCierre,
  esErrorDelModelo,
  type AccionesDelCierre,
  type ModeloDelCierre,
} from "../../apps/web/ui/plantillas/cierre/modelo-del-cierre";
import { formatearImporte } from "../../apps/web/ui/patrones/formato-fiscal";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * El modelo de vista de «Cierre del día» (maqueta aceptada, tres pasos): lo que se ve de lo que entrega la composición. Puro. Todo nace cerrado: un control solo se muestra con su texto
 * aprobado, los tres de stock no se muestran (DDD:183), cualquier OTRO control sin texto hace fallar el modelo entero, y un botón sale apagado sin el permiso de su acción.
 */

const TODO: AccionesDelCierre = {
  empezar: true,
  cancelar: true,
  cerrar: true,
  corregirMedio: true,
  declarar: true,
  registrarDiferencia: true,
};
const NADA: AccionesDelCierre = {
  empezar: false,
  cancelar: false,
  cerrar: false,
  corregirMedio: false,
  declarar: false,
  registrarDiferencia: false,
};

const cierre = (cambios: Partial<CierreParaLaPantalla> = {}): CierreParaLaPantalla => ({
  fechaDeNegocio: "2026-11-09",
  estado: "ABIERTA",
  cerradaPor: null,
  cerradaEn: null,
  huella: "huella-1",
  controles: [],
  conciliacion: null,
  cobros: null,
  cajasDelDia: [],
  medios: [],
  correccionesPosteriores: [],
  salidas: null,
  mesasAbiertas: [],
  ...cambios,
});

const control = (cambios: Record<string, unknown> = {}) => ({
  modulo: "caja",
  clave: "caja.diferencia_de_arqueo",
  severidad: "RECONOCIBLE" as const,
  cantidad: 1,
  reconocido: false,
  reconocidoPor: null,
  reconocidoEn: null,
  texto: null,
  ...cambios,
});

const modelo = (c: CierreParaLaPantalla, a: AccionesDelCierre = TODO): ModeloDelCierre => {
  const m = armarElModeloDelCierre(c, a);
  if (esErrorDelModelo(m)) throw new Error(`se esperaba el modelo y vino ${m.error}`);
  return m;
};

const linea = (cambios: Record<string, unknown> = {}) => ({
  medioDePagoId: "m1",
  cuentaDeCobroId: "c1",
  medioTipo: "TARJETA_DEBITO",
  medioNombre: null,
  cuentaNombre: "Posnet 1",
  registrado: "7070.00",
  correcciones: "0.00",
  declarado: null,
  estadoDeConteo: "SIN_DATO" as const,
  diferencia: null,
  ...cambios,
});

describe("el estado y la fecha", () => {
  it.each([
    ["ABIERTA", "ABIERTA", "Abierta", "exito"],
    ["SIN_ACTIVIDAD", "ABIERTA", "Abierta", "exito"],
    ["EN_AUDITORIA", "EN_AUDITORIA", "En cierre", "aviso"],
    ["CERRADA", "CERRADA", "Cerrada", "exito"],
  ] as const)("%s se ve como %s: «%s»", (estado, vista, etiqueta, tono) => {
    const m = modelo(cierre({ estado }));
    expect(m).toMatchObject({ estado: vista, etiquetaDeEstado: etiqueta, tonoDeEstado: tono });
  });

  it("la fecha se muestra DD/MM/AAAA y la de negocio queda como AAAA-MM-DD para mandarla al servidor", () => {
    expect(modelo(cierre({ fechaDeNegocio: "2026-03-05" }))).toMatchObject({
      fecha: "05/03/2026",
      fechaDeNegocio: "2026-03-05",
    });
  });

  it("una fecha inválida o un estado desconocido hacen fallar el modelo (la pantalla sale con el genérico)", () => {
    expect(armarElModeloDelCierre(cierre({ fechaDeNegocio: "ayer" }), TODO)).toEqual({
      error: "FECHA_INVALIDA",
    });
    expect(armarElModeloDelCierre(cierre({ fechaDeNegocio: "2026-02-30" }), TODO)).toEqual({
      error: "FECHA_INVALIDA",
    });
    expect(armarElModeloDelCierre(cierre({ estado: "ARCHIVADA" as never }), TODO)).toEqual({
      error: "ESTADO_DESCONOCIDO",
    });
    expect(armarElModeloDelCierre(cierre({ estado: "toString" as never }), TODO)).toEqual({
      error: "ESTADO_DESCONOCIDO",
    });
    expect(esErrorDelModelo({ error: "FECHA_INVALIDA" })).toBe(true);
    expect(esErrorDelModelo(modelo(cierre()))).toBe(false);
  });

  it("«quién cerró»: la persona y la hora en Argentina; sin persona conocida no se muestra la línea", () => {
    const cerrada = cierre({
      estado: "CERRADA",
      cerradaPor: "lucia@ejemplo.com",
      cerradaEn: "2026-11-10T01:30:00.000Z",
    });
    expect(modelo(cerrada).cerradaPor).toBe("lucia@ejemplo.com · 09/11/2026 22:30");
    expect(modelo({ ...cerrada, cerradaPor: null }).cerradaPor).toBeNull();
    expect(modelo({ ...cerrada, cerradaEn: null }).cerradaPor).toBeNull();
  });

  it("lleva la huella del servidor tal cual y los permisos de los botones", () => {
    expect(modelo(cierre({ huella: "abc" }), NADA)).toMatchObject({
      huella: "abc",
      acciones: NADA,
    });
  });
});

describe("los controles", () => {
  it("se agrupan por severidad: lo que impide cerrar, lo que hay que reconocer y lo que solo informa", () => {
    const m = modelo(
      cierre({
        controles: [
          control({
            modulo: "ventas",
            clave: "ventas.cuentas_abiertas",
            severidad: "BLOQUEA",
            cantidad: 2,
          }),
          control({ clave: "caja.diferencia_de_arqueo", severidad: "RECONOCIBLE", cantidad: 1 }),
          control({
            modulo: "ventas",
            clave: "ventas.anulaciones",
            severidad: "INFORMA",
            cantidad: 5,
          }),
        ],
      }),
    );
    expect(m.bloquean.map((c) => [c.rotulo, c.cantidad, c.clave, c.modulo])).toEqual([
      ["Cuentas abiertas sin cobrar", 2, "ventas.cuentas_abiertas", "ventas"],
    ]);
    expect(m.porReconocer.map((c) => [c.rotulo, c.cantidad])).toEqual([
      ["Diferencias de arqueo", 1],
    ]);
    expect(m.informan.map((c) => [c.rotulo, c.cantidad])).toEqual([["Anulaciones", 5]]);
  });

  it("un control sin hallazgos (cantidad 0) no se muestra, ni siquiera sin texto", () => {
    const m = modelo(
      cierre({
        controles: [
          control({ cantidad: 0 }),
          control({ clave: "algo.nuevo", cantidad: 0 }),
          control({ clave: "ventas.cortesias", modulo: "ventas", cantidad: -1 }),
        ],
      }),
    );
    expect([...m.bloquean, ...m.porReconocer, ...m.informan]).toEqual([]);
  });

  it("los tres controles de stock y los tickets a cuenta corriente no se muestran en esta versión (no tienen texto aprobado)", () => {
    const m = modelo(
      cierre({
        controles: [
          ...Object.values(CONTROLES_DE_STOCK).map((clave) =>
            control({ modulo: "stock", clave, severidad: "INFORMA", cantidad: 4 }),
          ),
          control({
            modulo: "ventas",
            clave: "ventas.tickets_a_cuenta_corriente",
            severidad: "INFORMA",
            cantidad: 2,
          }),
        ],
      }),
    );
    expect(m.informan).toEqual([]);
    expect([...CONTROLES_QUE_NO_SE_MUESTRAN].sort()).toEqual(
      [
        ...Object.values(CONTROLES_DE_STOCK),
        "ventas.tickets_a_cuenta_corriente",
        "ventas.tickets_a_habitacion",
      ].sort(),
    );
  });

  it.each(["BLOQUEA", "RECONOCIBLE", "INFORMA"] as const)(
    "un control %s sin texto aprobado hace fallar el modelo: no se esconde lo que exige actuar ni se muestra una clave cruda",
    (severidad) => {
      expect(
        armarElModeloDelCierre(
          cierre({
            controles: [
              control({ clave: "reservas.sin_confirmar", modulo: "reservas", severidad }),
            ],
          }),
          TODO,
        ),
      ).toEqual({ error: "CONTROL_SIN_TEXTO" });
    },
  );

  it("un nombre heredado de Object.prototype tampoco es un control conocido", () => {
    expect(
      armarElModeloDelCierre(cierre({ controles: [control({ clave: "constructor" })] }), TODO),
    ).toEqual({ error: "CONTROL_SIN_TEXTO" });
  });

  it("con el día cerrado, el control reconocido lleva «Reconocido por …» con la persona y la hora, y la observación; sin persona conocida, nada", () => {
    const m = modelo(
      cierre({
        estado: "CERRADA",
        controles: [
          control({
            reconocido: true,
            reconocidoPor: "tomas@ejemplo.com",
            reconocidoEn: "2026-11-10T01:40:00.000Z",
            texto: "Se explicó",
          }),
          control({
            clave: "ventas.cortesias",
            modulo: "ventas",
            reconocido: true,
            reconocidoPor: null,
            reconocidoEn: "2026-11-10T01:40:00.000Z",
            texto: null,
          }),
          control({
            clave: "ventas.tickets_por_cobrar",
            modulo: "ventas",
            reconocido: false,
            reconocidoPor: "otro@ejemplo.com",
            reconocidoEn: "2026-11-10T01:40:00.000Z",
            texto: "no va",
          }),
        ],
      }),
    );
    expect(m.porReconocer.map((c) => [c.rotulo, c.constancia, c.observacion])).toEqual([
      [
        "Diferencias de arqueo",
        "Reconocido por tomas@ejemplo.com · 09/11/2026 22:40",
        "Se explicó",
      ],
      ["Cortesías", null, null],
      ["Tickets por cobrar", null, null],
    ]);
  });

  it("«Cobrado contra el ticket» lista cada ticket con su diferencia; sin número, solo la diferencia; en los demás controles no hay detalle", () => {
    const m = modelo(
      cierre({
        estado: "EN_AUDITORIA",
        controles: [
          control({ clave: "caja.cobrado_contra_ticket", cantidad: 3 }),
          control({ clave: "caja.diferencia_de_arqueo", cantidad: 1 }),
        ],
        conciliacion: {
          enVivo: true,
          lineas: [],
          cobradoContraTicket: [
            { ticketNumero: 7, mesaAnulada: null, diferencia: "2000.00" },
            { ticketNumero: null, mesaAnulada: null, diferencia: "-1.50" },
            { ticketNumero: 9, mesaAnulada: 12, diferencia: "2000.00" },
          ],
        },
      }),
    );
    expect(m.porReconocer.map((c) => [c.rotulo, c.detalle])).toEqual([
      [
        "Cobrado contra el ticket",
        [
          "Ticket 7 · Diferencia $ 2.000,00",
          "Diferencia -$ 1,50",
          "Diferencia por anulación de la mesa 12 · $ 2.000,00",
        ],
      ],
      ["Diferencias de arqueo", []],
    ]);
  });

  it("«Cuentas abiertas sin cobrar» dice qué mesas y enlaza al salón; sin las mesas no inventa nada ni ofrece el enlace (DEC-PAN-138)", () => {
    const abiertas = control({
      clave: "ventas.cuentas_abiertas",
      severidad: "BLOQUEA",
      cantidad: 2,
    });
    const con = modelo(cierre({ controles: [abiertas], mesasAbiertas: [4, 12] }));
    expect(con.bloquean.map((c) => [c.detalle, c.enlace])).toEqual([
      [["Mesa 4", "Mesa 12"], { href: "/salon", texto: "Salón" }],
    ]);
    const sin = modelo(cierre({ controles: [abiertas] }));
    expect(sin.bloquean.map((c) => [c.detalle, c.enlace])).toEqual([[[], null]]);
  });

  it("todos los controles de caja y de ventas tienen su texto aprobado, y todos los textos existen en el catálogo", async () => {
    const delModuloDeVentas = new Set<string>();
    const vacio = () => Promise.resolve([]);
    const r = await aporteDeVentas.controles(
      {
        lecturasDeVentas: {
          cuentasAbiertas: vacio,
          ticketsDeLaJornada: vacio,
          cortesiasDeLaJornada: vacio,
          anulacionesDeLaJornada: vacio,
          correccionesDeLaJornada: vacio,
        },
        servicios: {
          abiertoDeLaSucursal: () => Promise.resolve(null),
          cuentasConAnclaAbiertas: vacio,
        },
        saldadoDeVentas: { deLosTickets: () => Promise.resolve(new Map()) },
        facturacionSinCobrar: { encendida: () => Promise.resolve(false) },
        documentos: { vigentesDe: vacio },
      },
      { empresaId: "e", sucursalId: "s", fechaDeNegocio: "2026-11-09" } as never,
    );
    if (!r.ok) throw new Error("ventas no respondió");
    for (const c of r.valor) delModuloDeVentas.add(c.clave);
    const delModuloDeCaja = Object.values(CONTROLES_DE_CAJA).map((c) => c.clave);
    // El control de los tickets a cuenta corriente (CC-2) EXISTE en el servidor pero no se muestra (sin texto aprobado): no figura en los textos y la pantalla del cierre no se rompe.
    expect(delModuloDeVentas.has("ventas.tickets_a_cuenta_corriente")).toBe(true);
    const visibles = [...delModuloDeCaja, ...delModuloDeVentas].filter(
      (clave) => !CONTROLES_QUE_NO_SE_MUESTRAN.has(clave),
    );
    expect(visibles.sort()).toEqual(Object.keys(TEXTO_DE_CONTROL).sort());
    for (const clave of Object.values(TEXTO_DE_CONTROL))
      expect(Object.hasOwn(CATALOGO_DE_TEXTOS, clave)).toBe(true);
  });
});

describe("la conciliación por medio", () => {
  const conLineas = (...lineas: ReturnType<typeof linea>[]) =>
    modelo(
      cierre({
        estado: "EN_AUDITORIA",
        conciliacion: { enVivo: true, lineas, cobradoContraTicket: [] },
      }),
    ).lineas;

  it("sin conciliación (jornada abierta) no hay líneas", () => {
    expect(modelo(cierre()).lineas).toBeNull();
  });

  it("el efectivo muestra lo contado y no se declara; la diferencia a favor va como aviso y la que falta como peligro", () => {
    const [mas, menos, justo] =
      conLineas(
        linea({
          medioTipo: "EFECTIVO",
          cuentaNombre: null,
          cuentaDeCobroId: null,
          registrado: "1250.00",
          declarado: "1300.00",
          estadoDeConteo: "CONTADO",
          diferencia: "50.00",
        }),
        linea({
          medioTipo: "EFECTIVO",
          medioDePagoId: "m2",
          estadoDeConteo: "CONTADO",
          declarado: "1200.00",
          diferencia: "-50.00",
        }),
        linea({
          medioTipo: "EFECTIVO",
          medioDePagoId: "m3",
          estadoDeConteo: "CONTADO",
          declarado: "1250.00",
          diferencia: "0.00",
        }),
      ) ?? [];
    expect(mas).toMatchObject({
      titulo: "Efectivo",
      cuenta: null,
      registrado: "$ 1.250,00",
      declarado: "$ 1.300,00",
      declarable: false,
      declaradoCanonico: "",
      diferencia: "$ 50,00",
      tonoDeDiferencia: "aviso",
    });
    expect(menos).toMatchObject({ diferencia: "-$ 50,00", tonoDeDiferencia: "peligro" });
    expect(justo).toMatchObject({ diferencia: "$ 0,00", tonoDeDiferencia: "neutro" });
  });

  it("un medio sin declarar es «Sin declarar» y se puede declarar; ya declarado muestra el total y lo precarga como texto canónico", () => {
    const [sin, declarado] =
      conLineas(
        linea({ medioNombre: "Visa", cuentaNombre: "Posnet 1" }),
        linea({
          medioDePagoId: "m2",
          estadoDeConteo: "DECLARADO",
          declarado: "7070.00",
          diferencia: "0.00",
        }),
      ) ?? [];
    expect(sin).toMatchObject({
      clave: "m1|c1",
      medioDePagoId: "m1",
      cuentaDeCobroId: "c1",
      titulo: "Visa",
      cuenta: "Posnet 1",
      registrado: "$ 7.070,00",
      declarado: null,
      declarable: true,
      declaradoCanonico: "",
      diferencia: "Sin declarar",
      tonoDeDiferencia: "neutro",
    });
    expect(declarado).toMatchObject({
      titulo: "Tarjeta de débito",
      declarado: "$ 7.070,00",
      declarable: true,
      declaradoCanonico: "7070.00",
      diferencia: "$ 0,00",
    });
  });

  it("sin un total que mostrar (contado o declarado pero sin importe) no se muestra nada ni se precarga: el texto vacío, nunca «null»", () => {
    const [contado, declarado] =
      conLineas(
        linea({ medioDePagoId: "a", estadoDeConteo: "CONTADO", declarado: null }),
        linea({ medioDePagoId: "b", estadoDeConteo: "DECLARADO", declarado: null }),
      ) ?? [];
    expect(contado).toMatchObject({ declarado: null, declaradoCanonico: "" });
    expect(declarado).toMatchObject({ declarado: null, declaradoCanonico: "" });
  });

  it("«Conforme» no muestra un total y no precarga nada; la clave de una línea sin cuenta no deja un hueco ambiguo", () => {
    const [conforme] =
      conLineas(
        linea({
          estadoDeConteo: "CONFORME",
          declarado: "99.00",
          cuentaDeCobroId: null,
          cuentaNombre: null,
        }),
      ) ?? [];
    expect(conforme).toMatchObject({
      clave: "m1|",
      declarado: null,
      declaradoCanonico: "",
      diferencia: "Conforme",
      tonoDeDiferencia: "neutro",
    });
  });

  it("la fila de correcciones solo se dibuja si hubo (cero en cualquier forma no cuenta)", () => {
    const ls =
      conLineas(
        linea({ medioDePagoId: "a", correcciones: "0.00" }),
        linea({ medioDePagoId: "b", correcciones: "0" }),
        linea({ medioDePagoId: "c", correcciones: "-0.00" }),
        linea({ medioDePagoId: "d", correcciones: "-18400.00" }),
        linea({ medioDePagoId: "e", correcciones: "100.00" }),
        linea({ medioDePagoId: "f", correcciones: "0.01" }),
        linea({ medioDePagoId: "g", correcciones: "10.00" }),
      ) ?? [];
    expect(ls.map((l) => l.correcciones)).toEqual([
      null,
      null,
      null,
      "-$ 18.400,00",
      "$ 100,00",
      "$ 0,01",
      "$ 10,00",
    ]);
  });

  it("el nombre propio del medio manda sobre el del tipo", () => {
    const [propio, deTipo] =
      conLineas(
        linea({ medioNombre: "Mi débito" }),
        linea({ medioDePagoId: "z", medioNombre: null }),
      ) ?? [];
    expect([propio?.titulo, deTipo?.titulo]).toEqual(["Mi débito", "Tarjeta de débito"]);
  });
});

describe("los cobros", () => {
  const cobro = (cambios: Record<string, unknown> = {}) => ({
    cobroId: "k1",
    importe: "18400.00",
    medioDePagoId: "m1",
    cuentaDeCobroId: "c1",
    medioTipo: "TARJETA_CREDITO",
    medioNombre: null,
    cuentaNombre: "Posnet 1",
    registradoPor: "lucia@ejemplo.com",
    ingreso: null,
    anulado: false,
    correccionPosible: true,
    ultimaCorreccion: null,
    facturas: [],
    tickets: [] as readonly { id: string; numero: number; enlace: boolean }[],
    aCuenta: false,
    ...cambios,
  });
  const conCobros = (a: AccionesDelCierre, ...cobros: ReturnType<typeof cobro>[]) =>
    modelo(cierre({ estado: "EN_AUDITORIA", cobros: { cobros, hayMas: false } }), a).cobros;

  it("el cobro de un ingreso se rotula «Ingreso de dinero · concepto · quién» con lo que haya; el resto, nada; los importes no cambian", () => {
    const de = (ingreso: unknown) => conCobros(TODO, cobro({ ingreso }))?.[0];
    expect(de(null)?.ingreso).toBeNull();
    expect(de({ concepto: "Venta de leña", quienPago: "Juan" })?.ingreso).toBe(
      "Ingreso de dinero · Venta de leña · Juan",
    );
    expect(de({ concepto: null, quienPago: "Juan" })?.ingreso).toBe("Ingreso de dinero · Juan");
    expect(de({ concepto: null, quienPago: null })?.ingreso).toBe("Ingreso de dinero");
    expect(de({ concepto: "Seña", quienPago: null })?.importe).toBe(de(null)?.importe);
  });

  it("cada ticket del cobro lleva «Ticket N.º X»; el enlace solo si el servidor lo dio", () => {
    const tickets = [
      { id: "t1", numero: 7, enlace: true },
      { id: "t2", numero: 9, enlace: false },
    ];
    expect(conCobros(TODO, cobro({ tickets }))?.[0]?.tickets).toEqual([
      { id: "t1", rotulo: "Ticket N.º 7", href: "/ventas/tickets-del-dia/t1" },
      { id: "t2", rotulo: "Ticket N.º 9", href: null },
    ]);
  });

  it("el cobro a cuenta se rotula «Cobro a cuenta del {fecha de la jornada}» y quién pagó, si se sabe", () => {
    const de = (ingreso: unknown) =>
      modelo(
        cierre({
          fechaDeNegocio: "2026-03-05",
          estado: "EN_AUDITORIA",
          cobros: { cobros: [cobro({ aCuenta: true, ingreso })], hayMas: false },
        }),
      ).cobros?.[0]?.ingreso;
    expect(de({ concepto: "Seña", quienPago: "Juan" })).toBe(
      "Cobro a cuenta del 05/03/2026 · Juan",
    );
    expect(de({ concepto: null, quienPago: null })).toBe("Cobro a cuenta del 05/03/2026");
    expect(de(null)).toBe("Cobro a cuenta del 05/03/2026");
  });

  it("el cobro anulado lleva «Anulado»; el que no, nada", () => {
    expect(
      conCobros(TODO, cobro(), cobro({ cobroId: "k2", anulado: true }))?.map((c) => c.anulado),
    ).toEqual([null, "Anulado"]);
  });

  it("sin cobros leídos (jornada abierta) no hay lista", () => {
    expect(modelo(cierre()).cobros).toBeNull();
    expect(modelo(cierre()).hayMasCobros).toBe(false);
  });

  it("cada cobro con su importe, quién lo registró y el medio vigente con su cuenta; sin cuenta, solo el medio", () => {
    const [con, sin] =
      conCobros(
        TODO,
        cobro(),
        cobro({
          cobroId: "k2",
          cuentaNombre: null,
          cuentaDeCobroId: null,
          medioTipo: "EFECTIVO",
          registradoPor: null,
        }),
      ) ?? [];
    expect(con).toMatchObject({
      cobroId: "k1",
      importe: "$ 18.400,00",
      medioDePagoId: "m1",
      cuentaDeCobroId: "c1",
      medio: "Tarjeta de crédito · Posnet 1",
      registradoPor: "lucia@ejemplo.com",
      corregidoPor: null,
      motivo: null,
    });
    expect(sin).toMatchObject({ medio: "Efectivo", registradoPor: null, cuentaDeCobroId: null });
  });

  it("«Corregir medio» se ofrece solo si el servidor dice que se puede Y la persona tiene el permiso", () => {
    const quePuede = (a: AccionesDelCierre, posible: boolean) =>
      conCobros(a, cobro({ correccionPosible: posible }))?.[0]?.puedeCorregir;
    expect([
      quePuede(TODO, true),
      quePuede(TODO, false),
      quePuede(NADA, true),
      quePuede(NADA, false),
    ]).toEqual([true, false, false, false]);
  });

  it("un cobro corregido lleva «Corregido por {persona} · {fecha y hora}» y el motivo; sin persona conocida, solo el motivo", () => {
    const [uno, dos] =
      conCobros(
        TODO,
        cobro({
          ultimaCorreccion: {
            por: "tomas@ejemplo.com",
            en: "2026-11-10T01:20:00.000Z",
            motivo: "Era débito",
          },
        }),
        cobro({
          cobroId: "k2",
          ultimaCorreccion: { por: null, en: "2026-11-10T01:20:00.000Z", motivo: "Otro" },
        }),
      ) ?? [];
    expect(uno).toMatchObject({
      corregidoPor: "Corregido por tomas@ejemplo.com · 09/11/2026 22:20",
      motivo: "Era débito",
    });
    expect(dos).toMatchObject({ corregidoPor: null, motivo: "Otro" });
  });

  it("dice si hay más cobros de los que se muestran", () => {
    expect(
      modelo(cierre({ estado: "EN_AUDITORIA", cobros: { cobros: [], hayMas: true } })).hayMasCobros,
    ).toBe(true);
  });
});

describe("las opciones de «Corregir medio»", () => {
  it("cada medio con su nombre y sus cuentas, tal como las ofrece el servidor", () => {
    const m = modelo(
      cierre({
        estado: "EN_AUDITORIA",
        medios: [
          { medioDePagoId: "ef", tipo: "EFECTIVO", nombre: null, cuentas: [] },
          {
            medioDePagoId: "de",
            tipo: "TARJETA_DEBITO",
            nombre: "Visa débito",
            cuentas: [{ cuentaDeCobroId: "t1", nombre: "Posnet 1" }],
          },
        ],
      }),
    );
    expect(m.medios).toEqual([
      { medioDePagoId: "ef", titulo: "Efectivo", cuentas: [] },
      { medioDePagoId: "de", titulo: "Visa débito", cuentas: [{ id: "t1", nombre: "Posnet 1" }] },
    ]);
  });
});

describe("«Corrección posterior» (DEC-CAJ-115)", () => {
  const correccion = (cambios: Record<string, unknown> = {}) => ({
    id: "d1",
    importe: "-2000.00",
    cajaNombre: "Caja 1",
    medioTipo: "EFECTIVO",
    medioNombre: null,
    cuentaNombre: null,
    motivo: "Faltante de la jornada cerrada",
    registradoPor: "lucia@ejemplo.com",
    registradoEn: "2026-12-04T12:15:00.000Z",
    ...cambios,
  });
  const cerrada = (...correcciones: ReturnType<typeof correccion>[]) =>
    modelo(cierre({ estado: "CERRADA", correccionesPosteriores: correcciones }));

  it("con la jornada cerrada, cada corrección lleva el título aprobado, el importe con signo, la caja y el medio, el motivo y quién y cuándo (hora de Buenos Aires)", () => {
    const m = cerrada(correccion());
    expect(m.tituloDeLasCorrecciones).toBe("Corrección posterior");
    expect(m.correcciones).toEqual([
      {
        id: "d1",
        titulo: "Diferencia de jornada cerrada",
        importe: formatearImporte("-2000.00"),
        donde: "Caja 1 · Efectivo",
        motivo: "Faltante de la jornada cerrada",
        constancia: "Registrado por lucia@ejemplo.com · 04/12/2026 09:15",
      },
    ]);
  });

  it("conserva el orden en que llegan (el de registro), un negativo y un positivo con su signo, y la cuenta si la hay", () => {
    const m = cerrada(
      correccion({ id: "d1" }),
      correccion({
        id: "d2",
        importe: "350.50",
        medioTipo: "TARJETA_DEBITO",
        cuentaNombre: "Posnet 1",
      }),
    );
    expect(m.correcciones.map((c) => c.id)).toEqual(["d1", "d2"]);
    expect(m.correcciones[0]?.importe).toBe(formatearImporte("-2000.00"));
    expect(m.correcciones[1]?.importe).toBe(formatearImporte("350.50"));
    expect(m.correcciones[1]?.donde).toBe("Caja 1 · Tarjeta de débito · Posnet 1");
  });

  it("sin persona conocida no hay línea de quién (no se inventa un nombre) y el resto se muestra", () => {
    const m = cerrada(correccion({ registradoPor: null }));
    expect(m.correcciones[0]?.constancia).toBeNull();
    expect(m.correcciones[0]?.motivo).toBe("Faltante de la jornada cerrada");
  });

  it("solo con la jornada CERRADA: abierta, en cierre o sin actividad no se dibuja nada, aunque lleguen datos", () => {
    for (const estado of ["ABIERTA", "EN_AUDITORIA", "SIN_ACTIVIDAD"] as const) {
      expect(
        modelo(cierre({ estado, correccionesPosteriores: [correccion()] })).correcciones,
        estado,
      ).toEqual([]);
    }
  });

  it("una jornada cerrada sin correcciones no tiene ninguna", () => {
    expect(cerrada().correcciones).toEqual([]);
  });
});

describe("las salidas del día cerrado (DEC-CAJ-135)", () => {
  const salida = (cambios: Record<string, unknown> = {}) => ({
    id: "s1",
    nombre: "SALIDA_DE_DINERO",
    rubro: "Limpieza",
    motivo: "Compra de hielo",
    medioTipo: "EFECTIVO",
    medioNombre: null,
    cuentaNombre: null,
    importe: "-800.00",
    anulada: false,
    ...cambios,
  });
  const salidas = { total: "-800.00", salidas: [salida()] };

  it("con la jornada cerrada: el título y el total aprobados, cada salida con su rubro, motivo y medio, sin signo", () => {
    expect(modelo(cierre({ estado: "CERRADA", salidas })).salidas).toEqual({
      titulo: "Salida de dinero",
      rotuloDelTotal: "Total de salidas",
      total: "$ 800,00",
      salidas: [
        {
          id: "s1",
          encabezado: "Salida de dinero · Limpieza · Compra de hielo",
          detalle: "Efectivo",
          importe: "$ 800,00",
          anulada: null,
        },
      ],
    });
  });

  it("la anulada se marca; sin rubro ni motivo queda solo el nombre; un medio con cuenta la lleva", () => {
    const m = modelo(
      cierre({
        estado: "CERRADA",
        salidas: {
          total: "0.00",
          salidas: [
            salida({
              nombre: "PAGO_A_PROVEEDOR",
              rubro: null,
              motivo: null,
              medioTipo: "TRANSFERENCIA",
              cuentaNombre: "Banco",
              anulada: true,
            }),
          ],
        },
      }),
    );
    expect(m.salidas?.total).toBe("$ 0,00");
    expect(m.salidas?.salidas[0]).toMatchObject({
      encabezado: "Pago a proveedor",
      detalle: "Transferencia · Banco",
      anulada: "Anulado",
    });
  });

  it("solo con la jornada CERRADA, y sin salidas no hay sección", () => {
    for (const estado of ["ABIERTA", "EN_AUDITORIA", "SIN_ACTIVIDAD"] as const) {
      expect(modelo(cierre({ estado, salidas })).salidas, estado).toBeNull();
    }
    expect(modelo(cierre({ estado: "CERRADA" })).salidas).toBeNull();
  });
});
