import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../../capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { RolDeEmpresa } from "../../../capacidades/permisos/roles";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { EmisionFalsa } from "../../../../test/utilidades/emision-falsa";
import {
  CUIT_A,
  EMISOR_1,
  EMPRESA,
  GERENTE,
  SUCURSAL,
  emisor,
  puntoDeVenta,
  serieEnCurso,
  serieLibre,
} from "../../../../test/utilidades/fiscal";
import { MARCA_PRINCIPAL_DE_PRUEBA } from "../../../../test/utilidades/marcas";
import type { Cuit } from "../../../primitivas/identificacion-fiscal/cuit";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { Transacciones } from "../../../puertos/transacciones";
import type { PuntoDeVentaDeArca } from "../dominio/habilitacion-en-arca";
import { puntoDeVentaId } from "../dominio/identificadores";
import type { Serie } from "../dominio/numeracion";
import type { PuntoDeVentaGuardado } from "../persistencia/repositorios";
import { crearCasosDeUsoDeFacturacion } from "./casos-de-uso-de-facturacion";
import type { TxDeFacturacion } from "./contrato-de-facturacion";
import type { DiagnosticoDeActivacion } from "./diagnosticar-activacion";
import { VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS } from "./puntos-de-venta-de-arca-con-tope";
import type { ErrorDeEmision } from "./emision-electronica";

/**
 * «Activar facturación» (DEC-FIS-049): cada motivo por el que un paso falla, ARCA caído o colgado, la condición frente al IVA para la ruta,
 * «Usar» solo con el punto de venta en pruebas y sin números, el tope de frecuencia (y que dos pedidos a la vez comparten una sola
 * pregunta), que no se escribe nada y que ningún texto de ARCA sale. Repositorios y ARCA EN MEMORIA: SIN VERIFICAR contra ARCA real.
 */

const T0 = new Date("2026-12-15T12:00:00Z").getTime();
const PV = puntoDeVentaId("pv-1");
const HABILITADO = (numero: number): PuntoDeVentaDeArca => ({
  numero,
  bloqueado: false,
  dadoDeBaja: false,
  emision: "CAE",
});
const MAS_ADELANTE = (ahora: Date) => new Date(ahora.getTime() + 86_400_000);

const CON_FACTURACION: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    facturacion: { ...CATALOGO_DE_MODULOS.facturacion, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

type Mundo = {
  ahora: number;
  pv: PuntoDeVentaGuardado;
  otrosNumeros: number[];
  series: Serie[];
  certificado: Readonly<{ venceEn: Date | null }> | null;
  condicion: "MONOTRIBUTO" | "RESPONSABLE_INSCRIPTO" | "EXENTO" | null;
  rol: RolDeEmpresa | null;
  estadoDeEmpresa: "ACTIVE" | "SUSPENDED";
  escrituras: string[];
  abiertas: number;
  abiertasAlLlamar: number[];
  soloLectura: boolean[];
};

const pvGuardado = (cambios: Partial<PuntoDeVentaGuardado> = {}): PuntoDeVentaGuardado => ({
  ...puntoDeVenta({ id: PV, emisorId: EMISOR_1, sucursalId: SUCURSAL, numero: 3, version: 2 }),
  ambiente: "HOMOLOGACION",
  ...cambios,
});

class ArcaDePrueba extends EmisionFalsa {
  constructor(
    private readonly mundo: Mundo,
    private readonly colgada: boolean,
    private readonly lanza: boolean,
  ) {
    super();
  }
  override async puntosDeVenta(
    cuit: Cuit,
  ): Promise<Resultado<readonly PuntoDeVentaDeArca[], ErrorDeEmision>> {
    this.mundo.abiertasAlLlamar.push(this.mundo.abiertas);
    if (this.lanza) throw new Error("se cortó la conexión con postgres://usuario:clave@host/base");
    if (this.colgada) return new Promise(() => undefined);
    // Cede el turno: así dos pedidos a la vez se superponen de verdad.
    await Promise.resolve();
    return super.puntosDeVenta(cuit);
  }
}

function armar(
  inicial: Partial<Mundo> = {},
  opciones: Readonly<{
    arca?: readonly PuntoDeVentaDeArca[];
    error?: ErrorDeEmision;
    caida?: boolean;
    colgada?: boolean;
    lanza?: boolean;
  }> = {},
) {
  const mundo: Mundo = {
    ahora: T0,
    pv: pvGuardado(),
    otrosNumeros: [],
    series: [serieLibre(0n)],
    certificado: { venceEn: MAS_ADELANTE(new Date(T0)) },
    condicion: "MONOTRIBUTO",
    rol: "GERENTE",
    estadoDeEmpresa: "ACTIVE",
    escrituras: [],
    abiertas: 0,
    abiertasAlLlamar: [],
    soloLectura: [],
    ...inicial,
  };
  const falsa = new ArcaDePrueba(mundo, opciones.colgada ?? false, opciones.lanza ?? false);
  falsa.declararPuntosDeVenta(CUIT_A, opciones.arca ?? [HABILITADO(3)]);
  falsa.puntosDeVentaCaido = opciones.caida ?? false;
  falsa.puntosDeVentaConError = opciones.error ?? null;

  const escribe = (nombre: string) => () => {
    mundo.escrituras.push(nombre);
    throw new Error(`el diagnóstico no escribe: ${nombre}`);
  };
  const reales = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: mundo.rol,
          modulosActivados: ["facturacion"],
          modulosHabilitados: ["facturacion"],
        }),
      sucursalesDelActor: () => Promise.resolve("TODAS"),
    },
    empresas: {
      obtener: () =>
        Promise.resolve({
          tenantId: "t" as never,
          estado: mundo.estadoDeEmpresa,
          zonaHoraria: "America/Argentina/Buenos_Aires",
        }),
    },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    emisores: { obtener: () => Promise.resolve(emisor({ id: EMISOR_1, cuit: CUIT_A })) },
    puntosDeVenta: {
      obtener: () => Promise.resolve(mundo.pv.id === PV ? { ...mundo.pv } : null),
      listarDelEmisor: () =>
        Promise.resolve([
          { ...mundo.pv },
          ...mundo.otrosNumeros.map((numero, i) =>
            pvGuardado({ id: puntoDeVentaId(`otro-${i}`), numero }),
          ),
        ]),
      cambiarAmbiente: escribe("puntosDeVenta.cambiarAmbiente"),
    },
    series: { delPuntoDeVenta: () => Promise.resolve(mundo.series) },
    certificados: { vigente: () => Promise.resolve(mundo.certificado) },
    datosFiscales: {
      confirmadas: () =>
        Promise.resolve(
          mundo.condicion === null ? [] : [{ numero: 1, condicionIva: mundo.condicion }],
        ),
    },
    auditoria: { registrar: escribe("auditoria") },
  };
  const tx = new Proxy({} as TxDeFacturacion, {
    get(_objetivo, propiedad) {
      if (propiedad in reales) return reales[propiedad as keyof typeof reales];
      throw new Error(`la prueba no esperaba usar tx.${String(propiedad)}`);
    },
  });
  const transacciones: Transacciones<TxDeFacturacion> = {
    ejecutar: async (opcionesDeLaTx, trabajo) => {
      mundo.abiertas += 1;
      mundo.soloLectura.push(opcionesDeLaTx.soloLectura === true);
      try {
        return await trabajo(tx);
      } finally {
        mundo.abiertas -= 1;
      }
    },
  };
  const casos = crearCasosDeUsoDeFacturacion({
    transacciones,
    reglas: CON_FACTURACION,
    emision: { para: () => falsa },
    reloj: { ahora: () => new Date(mundo.ahora) },
    opciones: {
      tiempos: {
        autorizarEnMs: 1_000,
        consultarEnMs: 1_000,
        ultimoAutorizadoEnMs: 1_000,
        puntosDeVentaEnMs: 50,
      },
    },
  });
  const contexto = (): ContextoOperativo => ({
    tipo: "OPERATIVO",
    empresaId: EMPRESA,
    personaId: GERENTE,
    marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
    ahora: new Date(mundo.ahora),
  });
  const diagnosticar = () => casos.diagnosticarActivacion(contexto(), { puntoDeVentaId: PV });
  return { mundo, falsa, diagnosticar };
}

async function valor(llamada: Promise<Resultado<DiagnosticoDeActivacion, unknown>>) {
  const r = await llamada;
  if (!r.ok) throw new Error(`se esperaba un diagnóstico y salió ${JSON.stringify(r.error)}`);
  return r.valor;
}

const estados = (d: DiagnosticoDeActivacion) => d.pasos.map((p) => p.estado);
const motivos = (d: DiagnosticoDeActivacion) => d.pasos.map((p) => p.motivo);

describe("diagnosticar la activación: cada paso", () => {
  it("todo en orden: los tres en LISTO y puede pasar", async () => {
    const { diagnosticar, falsa } = armar();
    const d = await valor(diagnosticar());
    expect(d.pasos.map((p) => p.paso)).toEqual(["CERTIFICADO", "SERVICIO", "PUNTO_DE_VENTA"]);
    expect(estados(d)).toEqual(["LISTO", "LISTO", "LISTO"]);
    expect(motivos(d)).toEqual([null, null, null]);
    expect(d).toMatchObject({ puedePasar: true, arcaNoResponde: false, numerosDeArcaParaUsar: [] });
    expect(falsa.consultasDePuntosDeVenta).toEqual([CUIT_A]);
  });

  it("sin certificado de producción: falla el primero, los otros quedan pendientes y no se le pregunta a ARCA", async () => {
    const { diagnosticar, falsa } = armar({ certificado: null });
    const d = await valor(diagnosticar());
    expect(estados(d)).toEqual(["FALLA", "PENDIENTE", "PENDIENTE"]);
    expect(motivos(d)).toEqual(["CERTIFICADO_FALTANTE", null, null]);
    expect(d.puedePasar).toBe(false);
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("certificado sin vencimiento conocido: se trata como faltante (fail closed)", async () => {
    const { diagnosticar } = armar({ certificado: { venceEn: null } });
    expect(motivos(await valor(diagnosticar()))[0]).toBe("CERTIFICADO_FALTANTE");
  });

  it("certificado vencido según el reloj (justo en el límite también): falla el primero sin preguntar a ARCA", async () => {
    const { diagnosticar, falsa } = armar({ certificado: { venceEn: new Date(T0) } });
    const d = await valor(diagnosticar());
    expect(estados(d)).toEqual(["FALLA", "PENDIENTE", "PENDIENTE"]);
    expect(motivos(d)[0]).toBe("CERTIFICADO_VENCIDO");
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it.each([
    [{ codigo: "SIN_CREDENCIAL", detalle: "x" }, "CERTIFICADO_NO_SIRVE"],
    [
      { codigo: "SIN_CREDENCIAL", detalle: "x", causa: "CERTIFICADO_VENCIDO" },
      "CERTIFICADO_VENCIDO",
    ],
    [
      { codigo: "SIN_CREDENCIAL", detalle: "x", causa: "CERTIFICADO_NO_RECONOCIDO" },
      "CERTIFICADO_NO_SIRVE",
    ],
  ] as const)("ARCA dice %j: falla el certificado con %s", async (error, motivo) => {
    const { diagnosticar } = armar({}, { error });
    const d = await valor(diagnosticar());
    expect(estados(d)).toEqual(["FALLA", "PENDIENTE", "PENDIENTE"]);
    expect(motivos(d)[0]).toBe(motivo);
    expect(d).toMatchObject({ puedePasar: false, arcaNoResponde: false });
  });

  it.each([
    [{ codigo: "AUTORIZACION_DEL_SERVICIO_FALTANTE", detalle: "x" }, "SERVICIO_NO_AUTORIZADO"],
    [
      { codigo: "AUTORIZACION_DEL_SERVICIO_FALTANTE", detalle: "x", causa: "CUIT_NO_REPRESENTADA" },
      "CUIT_NO_REPRESENTADA",
    ],
    [
      { codigo: "SIN_CREDENCIAL", detalle: "x", causa: "CUIT_NO_REPRESENTADA" },
      "CUIT_NO_REPRESENTADA",
    ],
  ] as const)(
    "ARCA dice %j: el certificado queda listo y falla el servicio con %s",
    async (error, motivo) => {
      const { diagnosticar } = armar({}, { error });
      const d = await valor(diagnosticar());
      expect(estados(d)).toEqual(["LISTO", "FALLA", "PENDIENTE"]);
      expect(motivos(d)[1]).toBe(motivo);
      expect(d.puedePasar).toBe(false);
    },
  );

  it.each([
    [[], "SIN_PUNTOS_DE_VENTA"],
    [[HABILITADO(9)], "NO_FIGURA"],
    [[HABILITADO(3), HABILITADO(3)], "REPETIDO"],
    [[{ ...HABILITADO(3), dadoDeBaja: true }], "DADO_DE_BAJA"],
    [[{ ...HABILITADO(3), bloqueado: true }], "BLOQUEADO"],
    [[{ ...HABILITADO(3), emision: "CAEA" as const }], "SOLO_CAEA"],
  ])("la lista de ARCA %j: falla el punto de venta con %s", async (arca, motivo) => {
    const { diagnosticar } = armar({}, { arca });
    const d = await valor(diagnosticar());
    expect(estados(d)).toEqual(["LISTO", "LISTO", "FALLA"]);
    expect(motivos(d)[2]).toBe(motivo);
    expect(d.puedePasar).toBe(false);
  });
});

describe("diagnosticar la activación: ARCA no responde", () => {
  it.each([
    ["caída", { caida: true }],
    ["colgada (pasa el tiempo límite)", { colgada: true }],
    ["lanza (con una cadena de conexión en el mensaje)", { lanza: true }],
    ["acceso en trámite", { error: { codigo: "ACCESO_YA_EMITIDO", detalle: "x" } as const }],
    [
      "problema del sistema",
      {
        error: {
          codigo: "SERVICIO_NO_DISPONIBLE",
          detalle: "x",
          causa: "PROBLEMA_DEL_SISTEMA",
        } as const,
      },
    ],
  ])(
    "%s: los tres pasos quedan pendientes y no se da nada por bueno ni por malo",
    async (_n, opciones) => {
      const { diagnosticar } = armar({}, opciones);
      const d = await valor(diagnosticar());
      expect(estados(d)).toEqual(["PENDIENTE", "PENDIENTE", "PENDIENTE"]);
      expect(motivos(d)).toEqual([null, null, null]);
      expect(d).toMatchObject({
        arcaNoResponde: true,
        puedePasar: false,
        numerosDeArcaParaUsar: [],
      });
      // Ningún texto del error ni de la excepción llega al resultado.
      expect(JSON.stringify(d)).not.toContain("postgres");
    },
  );
});

describe("diagnosticar la activación: condición para la ruta", () => {
  it.each([
    ["MONOTRIBUTO", "MONOTRIBUTO"],
    ["RESPONSABLE_INSCRIPTO", "RESPONSABLE_INSCRIPTO"],
    ["EXENTO", "OTRA"],
    [null, "SIN_DATO"],
  ] as const)("datos fiscales con %s: condición %s", async (condicionIva, condicion) => {
    const { diagnosticar } = armar({ condicion: condicionIva });
    expect((await valor(diagnosticar())).condicion).toBe(condicion);
  });

  it("no mira EmisionTipo: con la lista de ARCA en CAEA la condición sigue saliendo de los datos fiscales (DEC-FIS-044)", async () => {
    const { diagnosticar } = armar(
      { condicion: "MONOTRIBUTO" },
      { arca: [{ ...HABILITADO(3), emision: "CAEA" }] },
    );
    expect((await valor(diagnosticar())).condicion).toBe("MONOTRIBUTO");
  });
});

describe("diagnosticar la activación: «Usar» otro número de ARCA", () => {
  const LISTA = [HABILITADO(4), HABILITADO(1), HABILITADO(4), HABILITADO(7)];

  it("si el número no figura, está en pruebas y sin números usados: ofrece los habilitados, ascendentes y sin repetidos", async () => {
    const { diagnosticar } = armar({}, { arca: LISTA });
    expect((await valor(diagnosticar())).numerosDeArcaParaUsar).toEqual([1, 4, 7]);
  });

  it("excluye los bloqueados, los dados de baja, los solo CAEA y los que el emisor ya tiene en Pedernal", async () => {
    const { diagnosticar } = armar(
      { otrosNumeros: [7] },
      {
        arca: [
          HABILITADO(1),
          { ...HABILITADO(2), bloqueado: true },
          { ...HABILITADO(4), dadoDeBaja: true },
          { ...HABILITADO(5), emision: "CAEA" },
          HABILITADO(7),
        ],
      },
    );
    expect((await valor(diagnosticar())).numerosDeArcaParaUsar).toEqual([1]);
  });

  it("con números usados en la serie no ofrece ninguno", async () => {
    const { diagnosticar } = armar({ series: [serieLibre(5n)] }, { arca: LISTA });
    expect((await valor(diagnosticar())).numerosDeArcaParaUsar).toEqual([]);
  });

  it("con una serie en curso no ofrece ninguno", async () => {
    const { diagnosticar } = armar(
      { series: [serieEnCurso(0n, new Date(T0 + 60_000))] },
      { arca: LISTA },
    );
    expect((await valor(diagnosticar())).numerosDeArcaParaUsar).toEqual([]);
  });

  it.each([
    ["dado de baja", { ...HABILITADO(3), dadoDeBaja: true }],
    ["bloqueado", { ...HABILITADO(3), bloqueado: true }],
    ["solo CAEA", { ...HABILITADO(3), emision: "CAEA" as const }],
  ])("si el número figura pero está %s no ofrece otro: se arregla en ARCA", async (_n, punto) => {
    const { diagnosticar } = armar({}, { arca: [punto, HABILITADO(9)] });
    expect((await valor(diagnosticar())).numerosDeArcaParaUsar).toEqual([]);
  });

  it("con ARCA sin ningún punto de venta no hay nada para usar", async () => {
    const { diagnosticar } = armar({}, { arca: [] });
    expect((await valor(diagnosticar())).numerosDeArcaParaUsar).toEqual([]);
  });
});

describe("diagnosticar la activación: tope de frecuencia y repetición", () => {
  it("repetirlo da el mismo diagnóstico sin escribir ni auditar, y sin volver a preguntarle a ARCA dentro del tope", async () => {
    const { diagnosticar, falsa, mundo } = armar({}, { arca: [HABILITADO(9)] });
    const primero = await valor(diagnosticar());
    const segundo = await valor(diagnosticar());
    const tercero = await valor(diagnosticar());
    expect(segundo).toEqual(primero);
    expect(tercero).toEqual(primero);
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
    expect(mundo.escrituras).toEqual([]);
  });

  it("dos pedidos a la vez comparten una sola pregunta a ARCA", async () => {
    const { diagnosticar, falsa } = armar();
    const [a, b] = await Promise.all([valor(diagnosticar()), valor(diagnosticar())]);
    expect(b).toEqual(a);
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
  });

  it("vencido el tope vuelve a preguntar y ve lo que cambió en ARCA", async () => {
    const { diagnosticar, falsa, mundo } = armar({}, { arca: [] });
    expect(motivos(await valor(diagnosticar()))[2]).toBe("SIN_PUNTOS_DE_VENTA");
    falsa.declararPuntosDeVenta(CUIT_A, [HABILITADO(3)]);
    mundo.ahora = T0 + VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS - 1;
    expect(motivos(await valor(diagnosticar()))[2]).toBe("SIN_PUNTOS_DE_VENTA");
    mundo.ahora = T0 + VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS;
    const nuevo = await valor(diagnosticar());
    expect(nuevo.puedePasar).toBe(true);
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(2);
  });

  it("también guarda que ARCA no respondió: no se la golpea en cada clic mientras está caída", async () => {
    const { diagnosticar, falsa } = armar({}, { caida: true });
    await diagnosticar();
    await diagnosticar();
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
  });

  it("el tope es por emisor de la empresa: lo que se contestó para un punto de venta sirve al otro del mismo emisor", async () => {
    const { diagnosticar, falsa, mundo } = armar({}, { arca: [HABILITADO(3), HABILITADO(8)] });
    expect((await valor(diagnosticar())).puedePasar).toBe(true);
    mundo.pv = pvGuardado({ numero: 8 });
    expect((await valor(diagnosticar())).puedePasar).toBe(true);
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
  });
});

describe("diagnosticar la activación: el servidor decide", () => {
  it("llama a ARCA fuera de toda transacción, y todas las transacciones son de solo lectura", async () => {
    const { diagnosticar, mundo } = armar();
    await diagnosticar();
    expect(mundo.abiertasAlLlamar).toEqual([0]);
    expect(mundo.soloLectura).toEqual([true]);
  });

  it("sin permiso no lee nada más ni pregunta a ARCA", async () => {
    const { diagnosticar, falsa } = armar({ rol: null });
    expect(await diagnosticar()).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("un rol sin la acción de pasar a producción no ve el diagnóstico", async () => {
    const { diagnosticar, falsa } = armar({ rol: "CAJERO" as RolDeEmpresa });
    const r = await diagnosticar();
    expect(r.ok).toBe(false);
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("empresa que no opera: se rechaza sin preguntar a ARCA", async () => {
    const { diagnosticar, falsa } = armar({ estadoDeEmpresa: "SUSPENDED" });
    expect((await diagnosticar()).ok).toBe(false);
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("un punto de venta que no existe (o es de otra empresa) da PUNTO_DE_VENTA_NO_ENCONTRADO", async () => {
    const { mundo, falsa, diagnosticar } = armar();
    mundo.pv = pvGuardado({ id: puntoDeVentaId("otro") });
    expect(await diagnosticar()).toEqual({ ok: false, error: "PUNTO_DE_VENTA_NO_ENCONTRADO" });
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("un punto de venta que ya está en producción no tiene qué activar", async () => {
    const { mundo, falsa, diagnosticar } = armar();
    mundo.pv = pvGuardado({ ambiente: "PRODUCCION" });
    expect(await diagnosticar()).toEqual({ ok: false, error: "PUNTO_DE_VENTA_YA_EN_PRODUCCION" });
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("el resultado solo tiene estados, motivos y números: ninguna credencial de acceso, certificado o texto de ARCA", async () => {
    const { diagnosticar } = armar({}, { arca: [HABILITADO(9)] });
    const d = await valor(diagnosticar());
    expect(Object.keys(d).sort()).toEqual([
      "arcaNoResponde",
      "condicion",
      "numero",
      "numerosDeArcaParaUsar",
      "pasos",
      "puedePasar",
      "puntoDeVentaId",
    ]);
    for (const p of d.pasos) expect(Object.keys(p).sort()).toEqual(["estado", "motivo", "paso"]);
  });
});
