import { describe, expect, it } from "vitest";
import { MARCA_PRINCIPAL_DE_PRUEBA } from "../../../../test/utilidades/marcas";
import { clavesDe } from "../../../capacidades/modulos/activos";
import { CATALOGO_DE_MODULOS, type ClaveAccion } from "../../../capacidades/modulos/catalogo";
import {
  PERMISOS_DE_EMPRESA,
  REGLAS_DE_EMPRESA,
  type ReglasDeEmpresa,
} from "../../../capacidades/permisos/empresa";
import { ROLES_DE_EMPRESA, type RolDeEmpresa } from "../../../capacidades/permisos/roles";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { empresaId, personaId, sucursalId } from "../../../primitivas/identificadores/marca";
import type { CargaDeAutorizacion, DatosDelActor } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import { DECLARACIONES_DE_FACTURACION, comprobanteId, emisorId } from "../publico";
import { crearConsultasDeFacturacion, type ConsultasDeFacturacion } from "./consultas";
import type { TxDeConsultasDeFacturacion } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/**
 * P7 para las consultas del facturador: ninguna se salta el guard. Corren contra una transacción VIGILADA: solo
 * `autorizacion` responde y cualquier otro acceso (un repositorio, una lectura, la marca) queda registrado y corta
 * la ejecución. Sin base de datos. (Las pruebas contra la base real, con los roles reales, están en
 * `test/integracion/facturacion-consultas.test.ts`.)
 */

const contexto: ContextoOperativo = {
  tipo: "OPERATIVO",
  empresaId: empresaId("e-1"),
  personaId: personaId("p-1"),
  marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
  ahora: new Date(0),
};

/** El guard dejó pasar: la transacción vigilada corta en el primer acceso que no es la autorización. */
class AccesoFueraDelGuard extends Error {}

type Vigilada = Readonly<{ tx: TxDeConsultasDeFacturacion; accesos: string[] }>;

function vigilar(actor: DatosDelActor): Vigilada {
  const accesos: string[] = [];
  const autorizacion: CargaDeAutorizacion = {
    delActor: () => Promise.resolve(actor),
    sucursalesDelActor: () => Promise.resolve("TODAS"),
  };
  const tx = new Proxy({} as TxDeConsultasDeFacturacion, {
    get(_objetivo, propiedad) {
      accesos.push(String(propiedad));
      if (propiedad === "autorizacion") return autorizacion;
      throw new AccesoFueraDelGuard(String(propiedad));
    },
  });
  return { tx, accesos };
}

/** El catálogo real con `facturacion` ya construida. */
const CON_FACTURACION: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    facturacion: { ...CATALOGO_DE_MODULOS.facturacion, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

const consultasCon = (
  vigilada: Vigilada,
  reglas: ReglasDeEmpresa = CON_FACTURACION,
): ConsultasDeFacturacion => {
  const transacciones: Transacciones<TxDeConsultasDeFacturacion> = {
    ejecutar: (_opciones, trabajo) => trabajo(vigilada.tx),
  };
  return crearConsultasDeFacturacion({ transacciones, reglas });
};

const actor = (rol: RolDeEmpresa | null): DatosDelActor => ({
  rol,
  modulosActivados: ["facturacion"],
  modulosHabilitados: ["facturacion"],
});

type ConAccion = {
  [K in keyof typeof DECLARACIONES_DE_CONSULTAS]: (typeof DECLARACIONES_DE_CONSULTAS)[K] extends {
    accion: ClaveAccion;
  }
    ? K
    : never;
}[keyof typeof DECLARACIONES_DE_CONSULTAS];

const ID = comprobanteId("c-1");

/** Cómo se llama a cada consulta. Una nueva obliga a sumar su fila. */
const LLAMADAS: Record<ConAccion, (consultas: ConsultasDeFacturacion) => Promise<unknown>> = {
  listarComprobantes: (c) => c.listarComprobantes(contexto, { sucursalElegida: null }),
  listarComprobantesDeUnCliente: (c) =>
    c.listarComprobantesDeUnCliente(contexto, {
      clienteId: "0b3a0c5e-8f7d-4c1b-9a2e-1d2c3b4a5f61",
    }),
  listarPuntosDeVentaDeLaSucursal: (c) =>
    c.listarPuntosDeVentaDeLaSucursal(contexto, { sucursalElegida: sucursalId("s-1") }),
  discriminaIvaAlEmitir: (c) => c.discriminaIvaAlEmitir(contexto),
  listarPuntosDeVentaParaEmitir: (c) =>
    c.listarPuntosDeVentaParaEmitir(contexto, { sucursalElegida: sucursalId("s-1") }),
  verComprobante: (c) => c.verComprobante(contexto, { comprobanteId: ID }),
  vigenciaDeComprobantes: (c) => c.vigenciaDeComprobantes(contexto, { comprobanteIds: [ID] }),
  comprobanteVigenteDeUnOrigen: (c) =>
    c.comprobanteVigenteDeUnOrigen(contexto, {
      origenTipo: "EJEMPLAR_DE_TICKET",
      origenId: "0b3a0c5e-8f7d-4c1b-9a2e-1d2c3b4a5f61",
    }),
  modeloDeImpresion: (c) => c.modeloDeImpresion(contexto, { comprobanteId: ID }),
  estadoDeCertificados: (c) => c.estadoDeCertificados(contexto, { emisorId: emisorId("x-1") }),
  estadoDeLaConfiguracionFiscal: (c) => c.estadoDeLaConfiguracionFiscal(contexto),
  datosFiscalesDelEmisor: (c) => c.datosFiscalesDelEmisor(contexto, { emisorId: emisorId("x-1") }),
  puntosDeVentaDelEmisor: (c) => c.puntosDeVentaDelEmisor(contexto, { emisorId: emisorId("x-1") }),
};

const NOMBRES = clavesDe(LLAMADAS);
/**
 * Las que miran comprobantes (`comprobantes.ver`, de los tres roles y de lectura). El estado de los certificados es del
 * gerente y amplía: su guard y su matriz se prueban en `estado-de-certificados.test.ts`.
 */
const NOMBRES_DE_COMPROBANTES = NOMBRES.filter(
  (nombre) => DECLARACIONES_DE_CONSULTAS[nombre].accion === "comprobantes.ver",
);
/** Las dos lecturas de la pantalla de Emitir (D-86): piden la acción de emitir, no la de mirar ni la de configurar. */
const NOMBRES_DE_EMITIR = NOMBRES.filter(
  (nombre) => DECLARACIONES_DE_CONSULTAS[nombre].accion === "comprobantes.emitir_manual",
);
/** Las acciones del módulo de facturación: las únicas que dependen de que esté activo, en desarrollo o en solo lectura. */
const NOMBRES_DE_FACTURACION = NOMBRES.filter((nombre) =>
  Object.keys(CATALOGO_DE_MODULOS.facturacion.acciones).includes(
    DECLARACIONES_DE_CONSULTAS[nombre].accion,
  ),
);
/**
 * Las de configuración fiscal (`administracion`, solo del gerente): el gerente configura ANTES de que exista la facturación, así
 * que no dependen de ese módulo.
 */
const NOMBRES_DE_CONFIGURACION = NOMBRES.filter((nombre) =>
  Object.keys(CATALOGO_DE_MODULOS.administracion.acciones).includes(
    DECLARACIONES_DE_CONSULTAS[nombre].accion,
  ),
);

/** Pasar el guard = tocar algo que no es la autorización (la transacción vigilada corta ahí). */
const pasoElGuard = async (llamada: Promise<unknown>): Promise<boolean> => {
  try {
    await llamada;
    return false;
  } catch (e) {
    if (e instanceof AccesoFueraDelGuard) return true;
    throw e;
  }
};

describe("P7: el guard va primero en cada consulta del facturador", () => {
  it("hay trece consultas, todas con acción: siete de comprobantes, dos de emitir, el estado de los certificados y tres de configuración fiscal", () => {
    expect([...NOMBRES].sort()).toEqual([
      "comprobanteVigenteDeUnOrigen",
      "datosFiscalesDelEmisor",
      "discriminaIvaAlEmitir",
      "estadoDeCertificados",
      "estadoDeLaConfiguracionFiscal",
      "listarComprobantes",
      "listarComprobantesDeUnCliente",
      "listarPuntosDeVentaDeLaSucursal",
      "listarPuntosDeVentaParaEmitir",
      "modeloDeImpresion",
      "puntosDeVentaDelEmisor",
      "verComprobante",
      "vigenciaDeComprobantes",
    ]);
    expect(Object.keys(DECLARACIONES_DE_CONSULTAS).sort()).toEqual([...NOMBRES].sort());
    expect(NOMBRES_DE_COMPROBANTES).toHaveLength(7);
    expect(NOMBRES_DE_EMITIR).toHaveLength(2);
    expect([...NOMBRES_DE_FACTURACION, ...NOMBRES_DE_CONFIGURACION].sort()).toEqual(
      [...NOMBRES].sort(),
    );
    expect(NOMBRES_DE_CONFIGURACION).toHaveLength(3);
  });

  it.each(NOMBRES_DE_COMPROBANTES)("%s exige comprobantes.ver", (nombre) => {
    expect(DECLARACIONES_DE_CONSULTAS[nombre]).toEqual({ accion: "comprobantes.ver" });
  });

  it("comprobantes.ver es de solo lectura: se puede aun con el plan dado de baja", () => {
    expect(CATALOGO_DE_MODULOS.facturacion.acciones["comprobantes.ver"]).toEqual({
      capacidad: null,
      efecto: "LECTURA",
    });
  });

  it.each(NOMBRES)("%s: sin rol da SIN_PERMISO sin leer nada más", async (nombre) => {
    const vigilada = vigilar(actor(null));
    expect(await LLAMADAS[nombre](consultasCon(vigilada))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(vigilada.accesos).toEqual(["autorizacion"]);
  });

  it.each(
    NOMBRES_DE_COMPROBANTES.flatMap((nombre) => ROLES_DE_EMPRESA.map((rol) => ({ nombre, rol }))),
  )(
    "$nombre con $rol: los tres roles pasan el guard y recién ahí se toca lo demás",
    async ({ nombre, rol }) => {
      const vigilada = vigilar(actor(rol));
      expect(await pasoElGuard(LLAMADAS[nombre](consultasCon(vigilada)))).toBe(true);
      expect(vigilada.accesos[0]).toBe("autorizacion");
    },
  );

  it.each(NOMBRES_DE_FACTURACION)(
    "%s con el catálogo REAL (facturación disponible): sin activar en la empresa sigue cerrado, y activa pasa el gerente",
    async (nombre) => {
      for (const rol of ROLES_DE_EMPRESA) {
        const sinActivar = vigilar({ rol, modulosActivados: [], modulosHabilitados: [] });
        expect(await LLAMADAS[nombre](consultasCon(sinActivar, REGLAS_DE_EMPRESA)), rol).toEqual({
          ok: false,
          error: "MODULO_NO_ACTIVO",
        });
        expect(sinActivar.accesos).toEqual(["autorizacion"]);
      }
      const activa = vigilar(actor("GERENTE"));
      expect(await pasoElGuard(LLAMADAS[nombre](consultasCon(activa, REGLAS_DE_EMPRESA)))).toBe(
        true,
      );
    },
  );

  it.each(NOMBRES_DE_FACTURACION)(
    "%s con la facturación sin activar da MODULO_NO_ACTIVO",
    async (nombre) => {
      const vigilada = vigilar({ rol: "GERENTE", modulosActivados: [], modulosHabilitados: [] });
      expect(await LLAMADAS[nombre](consultasCon(vigilada))).toEqual({
        ok: false,
        error: "MODULO_NO_ACTIVO",
      });
      expect(vigilada.accesos).toEqual(["autorizacion"]);
    },
  );

  it.each(NOMBRES_DE_COMPROBANTES)(
    "%s con el plan dado de baja (módulo en solo lectura) sigue pasando: mirar es lectura",
    async (nombre) => {
      const vigilada = vigilar({
        rol: "OPERADOR",
        modulosActivados: ["facturacion"],
        modulosHabilitados: [],
      });
      expect(await pasoElGuard(LLAMADAS[nombre](consultasCon(vigilada)))).toBe(true);
      expect(vigilada.accesos[0]).toBe("autorizacion");
    },
  );

  it.each(NOMBRES)("%s exige SU acción y no la de otro: sin ella nadie pasa", async (nombre) => {
    const accion: ClaveAccion = DECLARACIONES_DE_CONSULTAS[nombre].accion;
    const sinLaAccion = Object.fromEntries(
      clavesDe(PERMISOS_DE_EMPRESA).map((a) => [a, a === accion ? [] : ROLES_DE_EMPRESA]),
    ) as unknown as ReglasDeEmpresa["permisos"];
    const vigilada = vigilar(actor("GERENTE"));
    const reglas = { ...CON_FACTURACION, permisos: sinLaAccion };
    expect(await LLAMADAS[nombre](consultasCon(vigilada, reglas))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(vigilada.accesos).toEqual(["autorizacion"]);
  });

  it("el pedido del listado se mira DESPUÉS del guard: sin permiso no se sabe si estaba bien armado", async () => {
    const sinPermiso = vigilar(actor(null));
    expect(
      await consultasCon(sinPermiso).listarComprobantes(contexto, {
        sucursalElegida: null,
        limite: 0,
      }),
    ).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    const conPermiso = vigilar(actor("OPERADOR"));
    expect(
      await consultasCon(conPermiso).listarComprobantes(contexto, {
        sucursalElegida: null,
        limite: 0,
      }),
    ).toEqual({
      ok: false,
      error: "LIMITE_INVALIDO",
    });
    // y un pedido mal armado no llega a leer nada
    expect(conPermiso.accesos).toEqual(["autorizacion"]);
  });
});

describe("P7: el guard va primero en las dos lecturas de Emitir (comprobantes.emitir_manual)", () => {
  it("piden la acción de emitir una factura, la misma del caso de uso, y ningún permiso nuevo", () => {
    expect(
      Object.fromEntries(NOMBRES_DE_EMITIR.map((n) => [n, DECLARACIONES_DE_CONSULTAS[n]])),
    ).toEqual({
      discriminaIvaAlEmitir: { accion: "comprobantes.emitir_manual" },
      listarPuntosDeVentaParaEmitir: { accion: "comprobantes.emitir_manual" },
    });
    expect(DECLARACIONES_DE_FACTURACION.emitirComprobanteManual.accion).toBe(
      "comprobantes.emitir_manual",
    );
  });

  it.each(NOMBRES_DE_EMITIR.flatMap((nombre) => ROLES_DE_EMPRESA.map((rol) => ({ nombre, rol }))))(
    "$nombre con $rol: pasa el guard (lo permite la matriz) y recién ahí se toca lo demás",
    async ({ nombre, rol }) => {
      expect(PERMISOS_DE_EMPRESA["comprobantes.emitir_manual"]).toContain(rol);
      const vigilada = vigilar(actor(rol));
      expect(await pasoElGuard(LLAMADAS[nombre](consultasCon(vigilada)))).toBe(true);
      expect(vigilada.accesos[0]).toBe("autorizacion");
    },
  );

  it.each(NOMBRES_DE_EMITIR)(
    "%s sigue el efecto declarado de la acción (CREA_AMPLIA): con el módulo en solo lectura el guard la rechaza",
    async (nombre) => {
      expect(CATALOGO_DE_MODULOS.facturacion.acciones["comprobantes.emitir_manual"].efecto).toBe(
        "CREA_AMPLIA",
      );
      const vigilada = vigilar({
        rol: "GERENTE",
        modulosActivados: ["facturacion"],
        modulosHabilitados: [],
      });
      expect(await LLAMADAS[nombre](consultasCon(vigilada))).toEqual({
        ok: false,
        error: "MODULO_EN_SOLO_LECTURA",
      });
      expect(vigilada.accesos).toEqual(["autorizacion"]);
    },
  );
});

describe("P7: el guard va primero en las consultas de configuración fiscal (solo el gerente, de administracion)", () => {
  it("son del módulo administracion y solo del gerente; las dos de datos y puntos de venta piden la acción de quien las edita", () => {
    expect(
      Object.fromEntries(NOMBRES_DE_CONFIGURACION.map((n) => [n, DECLARACIONES_DE_CONSULTAS[n]])),
    ).toEqual({
      estadoDeLaConfiguracionFiscal: { accion: "datos_fiscales.editar" },
      datosFiscalesDelEmisor: { accion: "datos_fiscales.editar" },
      puntosDeVentaDelEmisor: { accion: "puntos_de_venta.editar" },
    });
    for (const nombre of NOMBRES_DE_CONFIGURACION) {
      expect(PERMISOS_DE_EMPRESA[DECLARACIONES_DE_CONSULTAS[nombre].accion], nombre).toEqual([
        "GERENTE",
      ]);
    }
  });

  it.each(
    NOMBRES_DE_CONFIGURACION.flatMap((nombre) => ROLES_DE_EMPRESA.map((rol) => ({ nombre, rol }))),
  )(
    "$nombre con $rol (catálogo REAL, sin módulos activos): pasa solo el gerente; la facturación en desarrollo no la frena",
    async ({ nombre, rol }) => {
      const vigilada = vigilar({ rol, modulosActivados: [], modulosHabilitados: [] });
      const llamada = LLAMADAS[nombre](consultasCon(vigilada, REGLAS_DE_EMPRESA));
      if (rol === "GERENTE") {
        expect(await pasoElGuard(llamada)).toBe(true);
        expect(vigilada.accesos[0]).toBe("autorizacion");
      } else {
        expect(await llamada).toEqual({ ok: false, error: "SIN_PERMISO" });
        expect(vigilada.accesos).toEqual(["autorizacion"]);
      }
    },
  );
});
