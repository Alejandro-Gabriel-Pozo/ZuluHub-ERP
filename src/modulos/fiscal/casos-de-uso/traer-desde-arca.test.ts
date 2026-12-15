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
} from "../../../../test/utilidades/fiscal";
import { MARCA_PRINCIPAL_DE_PRUEBA } from "../../../../test/utilidades/marcas";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { Transacciones } from "../../../puertos/transacciones";
import type { PuntoDeVentaDeArca } from "../dominio/habilitacion-en-arca";
import { emisorId, puntoDeVentaId } from "../dominio/identificadores";
import type { PuntoDeVentaGuardado } from "../persistencia/repositorios";
import { crearCasosDeUsoDeFacturacion } from "./casos-de-uso-de-facturacion";
import type { TxDeFacturacion } from "./contrato-de-facturacion";
import type { ErrorDeEmision } from "./emision-electronica";
import type { PuntosDeArcaParaTraer } from "./traer-desde-arca";

/**
 * «Traer desde ARCA» (DEC-FIS-050): lista de solo lectura de los puntos de venta de ARCA (CAE, sin baja ni bloqueo) que Pedernal no tiene, por número.
 * Cada motivo por el que no se pudo preguntar, ARCA caído, el tope compartido con «Activar facturación», el guard y que no escribe ni deja salir nada
 * de ARCA. Repositorios y ARCA EN MEMORIA: SIN VERIFICAR contra ARCA real.
 */

const T0 = new Date("2026-12-15T12:00:00Z").getTime();
const HABILITADO = (numero: number): PuntoDeVentaDeArca => ({
  numero,
  bloqueado: false,
  dadoDeBaja: false,
  emision: "CAE",
});

const CON_FACTURACION: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    facturacion: { ...CATALOGO_DE_MODULOS.facturacion, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

type Mundo = {
  ahora: number;
  numerosPropios: number[];
  certificado: Readonly<{ venceEn: Date | null }> | null;
  rol: RolDeEmpresa | null;
  estadoDeEmpresa: "ACTIVE" | "SUSPENDED";
  emisorExiste: boolean;
  escrituras: string[];
  abiertas: number;
  abiertasAlLlamar: number[];
  soloLectura: boolean[];
};

const propio = (numero: number, i: number): PuntoDeVentaGuardado => ({
  ...puntoDeVenta({
    id: puntoDeVentaId(`pv-${i}`),
    emisorId: EMISOR_1,
    sucursalId: SUCURSAL,
    numero,
  }),
  ambiente: "HOMOLOGACION",
});

function armar(
  inicial: Partial<Mundo> = {},
  opciones: Readonly<{
    arca?: readonly PuntoDeVentaDeArca[];
    error?: ErrorDeEmision;
    caida?: boolean;
  }> = {},
) {
  const mundo: Mundo = {
    ahora: T0,
    numerosPropios: [],
    certificado: { venceEn: new Date(T0 + 86_400_000) },
    rol: "GERENTE",
    estadoDeEmpresa: "ACTIVE",
    emisorExiste: true,
    escrituras: [],
    abiertas: 0,
    abiertasAlLlamar: [],
    soloLectura: [],
    ...inicial,
  };
  const falsa = new (class extends EmisionFalsa {
    override puntosDeVenta(
      cuit: Parameters<EmisionFalsa["puntosDeVenta"]>[0],
    ): Promise<Resultado<readonly PuntoDeVentaDeArca[], ErrorDeEmision>> {
      mundo.abiertasAlLlamar.push(mundo.abiertas);
      return super.puntosDeVenta(cuit);
    }
  })();
  falsa.declararPuntosDeVenta(CUIT_A, opciones.arca ?? [HABILITADO(3)]);
  falsa.puntosDeVentaCaido = opciones.caida ?? false;
  falsa.puntosDeVentaConError = opciones.error ?? null;

  const escribe = (nombre: string) => () => {
    mundo.escrituras.push(nombre);
    throw new Error(`traer desde ARCA no escribe: ${nombre}`);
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
    emisores: {
      obtener: () =>
        Promise.resolve(mundo.emisorExiste ? emisor({ id: EMISOR_1, cuit: CUIT_A }) : null),
    },
    puntosDeVenta: {
      obtener: () => Promise.resolve(propio(3, 0)),
      listarDelEmisor: () => Promise.resolve(mundo.numerosPropios.map(propio)),
      cambiarAmbiente: escribe("puntosDeVenta.cambiarAmbiente"),
    },
    series: { delPuntoDeVenta: () => Promise.resolve([]) },
    datosFiscales: { confirmadas: () => Promise.resolve([]) },
    certificados: { vigente: () => Promise.resolve(mundo.certificado) },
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
  const traer = () => casos.traerDesdeArca(contexto(), { emisorId: EMISOR_1 });
  return { mundo, falsa, traer, casos, contexto };
}

async function valor(llamada: Promise<Resultado<PuntosDeArcaParaTraer, unknown>>) {
  const r = await llamada;
  if (!r.ok) throw new Error(`se esperaba la lista y salió ${JSON.stringify(r.error)}`);
  return r.valor;
}

describe("traer desde ARCA: qué se lista", () => {
  it("lista los habilitados de ARCA que Pedernal no tiene, ascendentes y sin repetidos, y aparte los que ya están", async () => {
    const { traer } = armar(
      { numerosPropios: [2, 3] },
      { arca: [HABILITADO(4), HABILITADO(2), HABILITADO(4), HABILITADO(3), HABILITADO(1)] },
    );
    expect(await valor(traer())).toEqual({
      estado: "CONSULTADO",
      paraTraer: [1, 4],
      yaEstan: [2, 3],
    });
  });

  it("no lista los bloqueados, los dados de baja ni los solo CAEA", async () => {
    const { traer } = armar(
      {},
      {
        arca: [
          HABILITADO(1),
          { ...HABILITADO(2), bloqueado: true },
          { ...HABILITADO(3), dadoDeBaja: true },
          { ...HABILITADO(4), emision: "CAEA" },
        ],
      },
    );
    expect(await valor(traer())).toEqual({ estado: "CONSULTADO", paraTraer: [1], yaEstan: [] });
  });

  it("uno inactivo o en producción de Pedernal tampoco se lista: se compara por número, sin mirar su estado", async () => {
    const { traer } = armar({ numerosPropios: [9] }, { arca: [HABILITADO(9)] });
    expect(await valor(traer())).toEqual({ estado: "CONSULTADO", paraTraer: [], yaEstan: [9] });
  });

  it("ARCA sin ningún punto de venta: nada para traer", async () => {
    const { traer } = armar({}, { arca: [] });
    expect(await valor(traer())).toEqual({ estado: "CONSULTADO", paraTraer: [], yaEstan: [] });
  });
});

describe("traer desde ARCA: cuando no se puede preguntar", () => {
  it.each([
    [null, "CERTIFICADO_FALTANTE"],
    [{ venceEn: null }, "CERTIFICADO_FALTANTE"],
    [{ venceEn: new Date(T0) }, "CERTIFICADO_VENCIDO"],
  ] as const)(
    "certificado de producción %j: motivo %s y no se le pregunta a ARCA",
    async (certificado, motivo) => {
      const { traer, falsa } = armar({ certificado });
      expect(await valor(traer())).toEqual({ estado: "SIN_CONSULTAR", motivo });
      expect(falsa.consultasDePuntosDeVenta).toEqual([]);
    },
  );

  it.each([
    [{ codigo: "SIN_CREDENCIAL", detalle: "x" }, "CERTIFICADO_NO_SIRVE"],
    [
      { codigo: "SIN_CREDENCIAL", detalle: "x", causa: "CERTIFICADO_VENCIDO" },
      "CERTIFICADO_VENCIDO",
    ],
    [{ codigo: "AUTORIZACION_DEL_SERVICIO_FALTANTE", detalle: "x" }, "SERVICIO_NO_AUTORIZADO"],
    [
      { codigo: "AUTORIZACION_DEL_SERVICIO_FALTANTE", detalle: "x", causa: "CUIT_NO_REPRESENTADA" },
      "CUIT_NO_REPRESENTADA",
    ],
    [{ codigo: "ACCESO_YA_EMITIDO", detalle: "x" }, "ARCA_NO_RESPONDE"],
    [{ codigo: "SERVICIO_NO_DISPONIBLE", detalle: "postgres://u:c@h/b" }, "ARCA_NO_RESPONDE"],
  ] as const)("ARCA dice %j: motivo %s, sin texto de ARCA", async (error, motivo) => {
    const { traer } = armar({}, { error });
    const r = await valor(traer());
    expect(r).toEqual({ estado: "SIN_CONSULTAR", motivo });
    expect(JSON.stringify(r)).not.toContain("postgres");
  });

  it("ARCA caída: SIN_CONSULTAR por ARCA_NO_RESPONDE", async () => {
    const { traer } = armar({}, { caida: true });
    expect(await valor(traer())).toEqual({ estado: "SIN_CONSULTAR", motivo: "ARCA_NO_RESPONDE" });
  });
});

describe("traer desde ARCA: tope, repetición y servidor", () => {
  it("repetirlo da la misma lista sin escribir ni auditar, y sin volver a preguntarle a ARCA dentro del tope", async () => {
    const { traer, falsa, mundo } = armar({}, { arca: [HABILITADO(5)] });
    const primera = await valor(traer());
    expect(await valor(traer())).toEqual(primera);
    expect(await valor(traer())).toEqual(primera);
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
    expect(mundo.escrituras).toEqual([]);
  });

  it("comparte el tope con «Activar facturación»: lo que ARCA contestó para el emisor sirve a los dos", async () => {
    const { traer, falsa, casos, contexto } = armar({}, { arca: [HABILITADO(5)] });
    await traer();
    await casos.diagnosticarActivacion(contexto(), { puntoDeVentaId: puntoDeVentaId("pv-0") });
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
  });

  it("dos pedidos a la vez comparten una sola pregunta", async () => {
    const { traer, falsa } = armar();
    const [a, b] = await Promise.all([valor(traer()), valor(traer())]);
    expect(b).toEqual(a);
    expect(falsa.consultasDePuntosDeVenta).toHaveLength(1);
  });

  it("llama a ARCA fuera de toda transacción y todas son de solo lectura", async () => {
    const { traer, mundo } = armar();
    await traer();
    expect(mundo.abiertasAlLlamar).toEqual([0]);
    expect(mundo.soloLectura).toEqual([true]);
  });

  it("sin permiso: SIN_PERMISO sin preguntar a ARCA", async () => {
    const { traer, falsa } = armar({ rol: null });
    expect(await traer()).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("un rol sin la acción de crear puntos de venta no ve la lista", async () => {
    const { traer, falsa } = armar({ rol: "OPERADOR" });
    expect((await traer()).ok).toBe(false);
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("empresa que no opera: se rechaza sin preguntar a ARCA", async () => {
    const { traer, falsa } = armar({ estadoDeEmpresa: "SUSPENDED" });
    expect((await traer()).ok).toBe(false);
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("un emisor que no existe (o es de otra empresa) da EMISOR_NO_ENCONTRADO sin preguntar a ARCA", async () => {
    const { traer, falsa } = armar({ emisorExiste: false });
    expect(await traer()).toEqual({ ok: false, error: "EMISOR_NO_ENCONTRADO" });
    expect(falsa.consultasDePuntosDeVenta).toEqual([]);
  });

  it("un emisor ajeno que se pide por su id: la lectura lo busca en la empresa del contexto", async () => {
    const { casos, contexto } = armar({ emisorExiste: false });
    expect(await casos.traerDesdeArca(contexto(), { emisorId: emisorId("otro") })).toEqual({
      ok: false,
      error: "EMISOR_NO_ENCONTRADO",
    });
  });

  it("el resultado solo tiene estado, números y motivos: ninguna clave de ARCA", async () => {
    const { traer } = armar();
    expect(Object.keys(await valor(traer())).sort()).toEqual(["estado", "paraTraer", "yaEstan"]);
  });
});
