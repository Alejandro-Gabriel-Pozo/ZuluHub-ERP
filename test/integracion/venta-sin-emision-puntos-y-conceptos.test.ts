import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { ERRORES_DE_VENTA_SIN_EMISION_POR_RESTRICCION } from "../../src/modulos/venta_sin_emision/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { conAppDe, type Mundo } from "./fiscal-apoyo";
import { crearPuntoDeVenta } from "./fiscal-apoyo";
import {
  armarCasosDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
  type TxDeVentaSinEmisionDePrueba,
} from "./venta-sin-emision-casos-apoyo";
import { armarEmpresa, cargarCompleta } from "./venta-sin-emision-apoyo";

/**
 * Puntos de venta externos y conceptos de «Comprobantes de venta cargados» (CVC-2b) con una base real y los roles reales: el guard primero, la validación, la idempotencia de cada alta
 * (clave y contenido) y de desactivar, reactivar y corregir (por estado y por `SIN_CAMBIOS`), el control de versión, la regla «emitido o externo» (DEC-CVC-014), el número inicial
 * congelado (DEC-CVC-016), la auditoría en la misma transacción, el aislamiento entre empresas, el mapa de restricciones y la concurrencia con DOS actores a la vez.
 * Previene: dos puntos o conceptos para el mismo pedido, un doble clic que duplica o audita dos veces, un número que usan a la vez el facturador y un punto cargado a mano, un
 * número inicial que cambia después de cargar comprobantes y datos de una empresa que se ven desde otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

type Fila = Record<string, unknown>;
const clave = (): string => randomUUID();

/** Un punto del sistema (el facturador) ACTIVO con su domicilio, armado por el dueño de la base. */
async function puntoDelSistema(
  dueno: pg.Client,
  m: MundoDeVentaSinEmision,
  numero: number,
  activo = true,
): Promise<string> {
  const mundo = { empresa: m.empresa, sucursal: m.sucursal, emisor: m.emisor } as unknown as Mundo;
  return crearPuntoDeVenta(dueno, mundo, { numero, activo });
}

describe.skipIf(base === null)("venta sin emisión: puntos de venta externos y conceptos", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let otraSucursal: string;
  let numeroSiguiente = 100;
  /** Lo que `registrar` de la auditoría debe hacer: nada (normal) o fallar (para probar que no queda nada a medias). */
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8, (tx): TxDeVentaSinEmisionDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = armarCasosDeVentaSinEmision(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const auditorias = (mundo: MundoDeVentaSinEmision, accion: string, entidadId?: string) =>
    contar(
      `select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2
         and ($3::text is null or entidad_id = $3)`,
      [mundo.empresa, accion, entidadId ?? null],
    );
  const siguiente = (): number => numeroSiguiente++;
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const nombreUnico = (prefijo: string) =>
    `${prefijo} ${randomUUID().slice(0, 8).replace(/\d/g, "x")}`;
  const altaDePunto = (
    mundo: MundoDeVentaSinEmision,
    parcial: Partial<Parameters<typeof casos.altaDePuntoDeVentaExterno>[1]> = {},
    ctx: () => ContextoOperativo = mundo.ctx,
  ) =>
    casos.altaDePuntoDeVentaExterno(ctx(), {
      clave: clave(),
      emisorId: mundo.emisor,
      sucursalId: mundo.sucursal,
      numero: siguiente(),
      numerosIniciales: [],
      ...parcial,
    });

  describe("conceptos", () => {
    it("crear un concepto deja la fila con la clave del nombre y una auditoría del cambio", async () => {
      const nombre = nombreUnico("Alojamiento");
      const r = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre,
          alicuotaPorDefecto: "21",
        }),
      );
      expect(r.yaExistia).toBe(false);
      expect(r.concepto.nombre).toBe(nombre);
      expect(r.concepto.nombreClave).toBe(nombre.toLowerCase());
      expect(r.concepto.activo).toBe(true);
      expect(await auditorias(m, "CONCEPTO_DE_VENTA_CARGADA_CREADO", r.concepto.id)).toBe(1);
      const [fila] = await filas<{ creado_por: string }>(
        "select creado_por from concepto_de_venta_cargada where id = $1",
        [r.concepto.id],
      );
      expect(fila?.creado_por).toBe(m.persona);
    });

    it("crear un concepto dos veces con la misma clave deja uno solo y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const entrada = {
        clave: clave(),
        nombre: nombreUnico("Servicios"),
        alicuotaPorDefecto: "10.5",
      };
      const primero = valor(await casos.crearConceptoDeVentaCargada(m.ctx(), entrada));
      const segundo = valor(await casos.crearConceptoDeVentaCargada(m.ctx(), entrada));
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.concepto.id).toBe(primero.concepto.id);
      expect(
        await contar(
          "select count(*) as n from concepto_de_venta_cargada where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, entrada.clave],
        ),
      ).toBe(1);
      expect(await auditorias(m, "CONCEPTO_DE_VENTA_CARGADA_CREADO", primero.concepto.id)).toBe(1);
      expect(
        error(
          await casos.crearConceptoDeVentaCargada(m.ctx(), {
            ...entrada,
            alicuotaPorDefecto: "21",
          }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
      expect(
        error(
          await casos.crearConceptoDeVentaCargada(m.ctx(), {
            ...entrada,
            nombre: nombreUnico("Otro"),
          }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("el mismo nombre con otra clave (aunque cambien mayúsculas) es CONCEPTO_YA_EXISTE y no escribe ni audita", async () => {
      const nombre = nombreUnico("Expensas");
      valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre,
          alicuotaPorDefecto: "21",
        }),
      );
      const antes = await auditorias(m, "CONCEPTO_DE_VENTA_CARGADA_CREADO");
      const r = await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: nombre.toUpperCase(),
        alicuotaPorDefecto: "21",
      });
      expect(error(r)).toBe("CONCEPTO_YA_EXISTE");
      expect(await auditorias(m, "CONCEPTO_DE_VENTA_CARGADA_CREADO")).toBe(antes);
    });

    it("valida la entrada: clave, nombre y alícuota fuera de la lista de permitidos se rechazan sin tocar la base", async () => {
      const ok = { clave: clave(), nombre: nombreUnico("Valido"), alicuotaPorDefecto: "21" };
      expect(
        error(await casos.crearConceptoDeVentaCargada(m.ctx(), { ...ok, clave: "corta" })),
      ).toBe("CLAVE_INVALIDA");
      for (const nombre of ["", "   ", "1234", "con\nsalto", "x".repeat(81)]) {
        expect(error(await casos.crearConceptoDeVentaCargada(m.ctx(), { ...ok, nombre }))).toBe(
          "CONCEPTO_NOMBRE_INVALIDO",
        );
      }
      for (const alicuota of ["", "22", "21.0", "veintiuno", "-1"]) {
        expect(
          error(
            await casos.crearConceptoDeVentaCargada(m.ctx(), {
              ...ok,
              alicuotaPorDefecto: alicuota,
            }),
          ),
        ).toBe("ALICUOTA_INVALIDA");
      }
    });

    it("desactivar un concepto dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const creado = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: nombreUnico("Cuota"),
          alicuotaPorDefecto: "0",
        }),
      ).concepto;
      const primero = valor(
        await casos.desactivarConceptoDeVentaCargada(m.ctx(), {
          conceptoId: creado.id,
          versionEsperada: creado.version,
        }),
      );
      expect(primero.yaEstaba).toBe(false);
      expect(primero.concepto.activo).toBe(false);
      const segundo = valor(
        await casos.desactivarConceptoDeVentaCargada(m.ctx(), {
          conceptoId: creado.id,
          versionEsperada: creado.version,
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "CONCEPTO_DE_VENTA_CARGADA_DESACTIVADO", creado.id)).toBe(1);
    });

    it("desactivar con una versión vieja es VERSION_DESACTUALIZADA y no cambia nada", async () => {
      const creado = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: nombreUnico("Vieja"),
          alicuotaPorDefecto: "27",
        }),
      ).concepto;
      expect(
        error(
          await casos.desactivarConceptoDeVentaCargada(m.ctx(), {
            conceptoId: creado.id,
            versionEsperada: creado.version + 5,
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
      const [fila] = await filas<{ activo: boolean }>(
        "select activo from concepto_de_venta_cargada where id = $1",
        [creado.id],
      );
      expect(fila?.activo).toBe(true);
    });

    it("un concepto de otra empresa no se ve ni se desactiva: CONCEPTO_NO_ENCONTRADO; el mismo nombre en otra empresa es otro concepto", async () => {
      const nombre = nombreUnico("Aislado");
      const mio = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre,
          alicuotaPorDefecto: "21",
        }),
      ).concepto;
      expect(
        error(
          await casos.desactivarConceptoDeVentaCargada(otra.ctx(), {
            conceptoId: mio.id,
            versionEsperada: mio.version,
          }),
        ),
      ).toBe("CONCEPTO_NO_ENCONTRADO");
      const suyo = valor(
        await casos.crearConceptoDeVentaCargada(otra.ctx(), {
          clave: clave(),
          nombre,
          alicuotaPorDefecto: "21",
        }),
      );
      expect(suyo.yaExistia).toBe(false);
      expect(suyo.concepto.id).not.toBe(mio.id);
      const [fila] = await filas<{ activo: boolean }>(
        "select activo from concepto_de_venta_cargada where id = $1",
        [mio.id],
      );
      expect(fila?.activo).toBe(true);
    });

    it("sin permiso (operador) o sin el módulo activado, se rechaza antes de tocar la base", async () => {
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const antes = await contar(
        "select count(*) as n from concepto_de_venta_cargada where empresa_id = $1",
        [m.empresa],
      );
      expect(
        error(
          await casos.crearConceptoDeVentaCargada(operador(), {
            clave: clave(),
            nombre: nombreUnico("Sin permiso"),
            alicuotaPorDefecto: "21",
          }),
        ),
      ).toBe("SIN_PERMISO");
      const sinModulo = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        plan: ["caja"],
        activados: ["caja"],
      });
      expect(
        error(
          await casos.crearConceptoDeVentaCargada(sinModulo.ctx(), {
            clave: clave(),
            nombre: nombreUnico("Sin modulo"),
            alicuotaPorDefecto: "21",
          }),
        ),
      ).not.toBeNull();
      expect(
        await contar("select count(*) as n from concepto_de_venta_cargada where empresa_id = $1", [
          m.empresa,
        ]),
      ).toBe(antes);
      expect(
        await contar("select count(*) as n from concepto_de_venta_cargada where empresa_id = $1", [
          sinModulo.empresa,
        ]),
      ).toBe(0);
    });

    it("si la auditoría falla, el concepto no queda: o entra todo o no entra nada", async () => {
      const entrada = { clave: clave(), nombre: nombreUnico("Atomico"), alicuotaPorDefecto: "21" };
      fallos.auditoria = true;
      try {
        await expect(casos.crearConceptoDeVentaCargada(m.ctx(), entrada)).rejects.toThrow();
      } finally {
        fallos.auditoria = false;
      }
      expect(
        await contar(
          "select count(*) as n from concepto_de_venta_cargada where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, entrada.clave],
        ),
      ).toBe(0);
      expect(valor(await casos.crearConceptoDeVentaCargada(m.ctx(), entrada)).yaExistia).toBe(
        false,
      );
    });

    it("dos altas a la vez con la misma clave dejan un concepto y una auditoría; con claves distintas y el mismo nombre, uno gana y el otro es CONCEPTO_YA_EXISTE", async () => {
      const igual = { clave: clave(), nombre: nombreUnico("Carrera"), alicuotaPorDefecto: "21" };
      const [a, b] = await Promise.all([
        casos.crearConceptoDeVentaCargada(m.ctx(), igual),
        casos.crearConceptoDeVentaCargada(m.ctx(), igual),
      ]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
      expect(
        await contar(
          "select count(*) as n from concepto_de_venta_cargada where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, igual.clave],
        ),
      ).toBe(1);

      const nombre = nombreUnico("Pestanas");
      const [c, d] = await Promise.all([
        casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre,
          alicuotaPorDefecto: "21",
        }),
        casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre,
          alicuotaPorDefecto: "21",
        }),
      ]);
      expect([c, d].filter((r) => r.ok)).toHaveLength(1);
      expect([c, d].map(error).filter((e) => e !== null)).toEqual(["CONCEPTO_YA_EXISTE"]);
      expect(
        await contar(
          "select count(*) as n from concepto_de_venta_cargada where empresa_id = $1 and nombre_clave = $2",
          [m.empresa, nombre.toLowerCase()],
        ),
      ).toBe(1);
    });
  });

  describe("puntos de venta externos", () => {
    it("el alta deja el punto ACTIVO con sus números iniciales y una auditoría, y lo carga la persona del contexto", async () => {
      const numero = siguiente();
      const r = valor(
        await altaDePunto(m, {
          numero,
          numerosIniciales: [
            { tipo: "FACTURA_A", numero: 120 },
            { tipo: "FACTURA_B", numero: 1 },
          ],
        }),
      );
      expect(r.yaExistia).toBe(false);
      expect(r.punto.estado).toBe("ACTIVO");
      expect(r.punto.numero).toBe(numero);
      expect(r.numerosIniciales.map((n) => `${n.tipo}:${n.numero}`)).toEqual([
        "FACTURA_A:120",
        "FACTURA_B:1",
      ]);
      const iniciales = await filas<{ tipo: string; numero: string }>(
        "select tipo, numero from numero_inicial_de_punto_externo where punto_id = $1 order by tipo",
        [r.punto.id],
      );
      expect(iniciales.map((f) => `${f.tipo}:${f.numero}`)).toEqual([
        "FACTURA_A:120",
        "FACTURA_B:1",
      ]);
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_CREADO", r.punto.id)).toBe(1);
      const [fila] = await filas<{ creado_por: string }>(
        "select creado_por from punto_de_venta_externo where id = $1",
        [r.punto.id],
      );
      expect(fila?.creado_por).toBe(m.persona);
    });

    it("dar de alta un punto dos veces con la misma clave deja uno solo y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const entrada = {
        clave: clave(),
        numero: siguiente(),
        numerosIniciales: [{ tipo: "FACTURA_A", numero: 5 }],
      };
      const primero = valor(await altaDePunto(m, entrada));
      const segundo = valor(await altaDePunto(m, entrada));
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.punto.id).toBe(primero.punto.id);
      expect(segundo.numerosIniciales).toEqual(primero.numerosIniciales);
      expect(
        await contar(
          "select count(*) as n from punto_de_venta_externo where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, entrada.clave],
        ),
      ).toBe(1);
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_CREADO", primero.punto.id)).toBe(1);
      expect(error(await altaDePunto(m, { ...entrada, numero: siguiente() }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(
        error(
          await altaDePunto(m, {
            ...entrada,
            numerosIniciales: [{ tipo: "FACTURA_A", numero: 6 }],
          }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("repetir el alta ya hecha sigue devolviendo yaExistia aunque el facturador use ese número desde entonces", async () => {
      const entrada = { clave: clave(), numero: siguiente() };
      const primero = valor(await altaDePunto(m, entrada));
      await puntoDelSistema(dueno, m, entrada.numero);
      const repetido = valor(await altaDePunto(m, entrada));
      expect(repetido.yaExistia).toBe(true);
      expect(repetido.punto.id).toBe(primero.punto.id);
    });

    it("un número que usa un punto del SISTEMA activo es PUNTO_DEL_SISTEMA_ACTIVO; uno del sistema desactivado no lo bloquea", async () => {
      const ocupado = siguiente();
      await puntoDelSistema(dueno, m, ocupado, true);
      const antes = await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_CREADO");
      expect(error(await altaDePunto(m, { numero: ocupado }))).toBe("PUNTO_DEL_SISTEMA_ACTIVO");
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_CREADO")).toBe(antes);
      const libre = siguiente();
      await puntoDelSistema(dueno, m, libre, false);
      expect(valor(await altaDePunto(m, { numero: libre })).punto.numero).toBe(libre);
    });

    it("el número activo de un punto del sistema de OTRA empresa no bloquea esta; el de la propia sí", async () => {
      const numero = siguiente();
      await puntoDelSistema(dueno, otra, numero, true);
      expect(valor(await altaDePunto(m, { numero })).punto.numero).toBe(numero);
      const propio = siguiente();
      await puntoDelSistema(dueno, m, propio, true);
      expect(error(await altaDePunto(m, { numero: propio }))).toBe("PUNTO_DEL_SISTEMA_ACTIVO");
      expect(valor(await altaDePunto(otra, { numero: propio })).punto.numero).toBe(propio);
    });

    it("el número de un externo activo no se repite: PUNTO_YA_EXISTE; desactivar el primero libera el número", async () => {
      const numero = siguiente();
      const primero = valor(await altaDePunto(m, { numero })).punto;
      expect(error(await altaDePunto(m, { numero }))).toBe("PUNTO_YA_EXISTE");
      valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: primero.id,
          versionEsperada: primero.version,
        }),
      );
      expect(valor(await altaDePunto(m, { numero })).punto.id).not.toBe(primero.id);
    });

    it("valida la entrada: número del punto, tipos repetidos o inválidos, números iniciales fuera de rango, identificadores y clave", async () => {
      expect(error(await altaDePunto(m, { numero: 0 }))).toBe("PUNTO_NUMERO_INVALIDO");
      expect(error(await altaDePunto(m, { numero: 99999 }))).toBe("PUNTO_NUMERO_INVALIDO");
      expect(error(await altaDePunto(m, { numero: 1.5 }))).toBe("PUNTO_NUMERO_INVALIDO");
      expect(
        error(await altaDePunto(m, { numerosIniciales: [{ tipo: "RECIBO", numero: 1 }] })),
      ).toBe("TIPO_INVALIDO");
      expect(
        error(
          await altaDePunto(m, {
            numerosIniciales: [
              { tipo: "FACTURA_A", numero: 1 },
              { tipo: "FACTURA_A", numero: 2 },
            ],
          }),
        ),
      ).toBe("TIPO_INVALIDO");
      expect(
        error(await altaDePunto(m, { numerosIniciales: [{ tipo: "FACTURA_A", numero: 0 }] })),
      ).toBe("NUMERO_INICIAL_INVALIDO");
      expect(
        error(
          await altaDePunto(m, { numerosIniciales: [{ tipo: "FACTURA_A", numero: 100_000_000 }] }),
        ),
      ).toBe("NUMERO_INICIAL_INVALIDO");
      expect(error(await altaDePunto(m, { emisorId: "no-es-un-id" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      expect(error(await altaDePunto(m, { clave: "corta" }))).toBe("CLAVE_INVALIDA");
    });

    it("un emisor o una sucursal de otra empresa no existen para esta: EMISOR_NO_ENCONTRADO y SUCURSAL_NO_ENCONTRADA, sin dejar nada", async () => {
      const antes = await contar(
        "select count(*) as n from punto_de_venta_externo where empresa_id = $1",
        [m.empresa],
      );
      expect(error(await altaDePunto(m, { emisorId: otra.emisor }))).toBe("EMISOR_NO_ENCONTRADO");
      expect(error(await altaDePunto(m, { sucursalId: otra.sucursal }))).toBe(
        "SUCURSAL_NO_ENCONTRADA",
      );
      expect(
        await contar("select count(*) as n from punto_de_venta_externo where empresa_id = $1", [
          m.empresa,
        ]),
      ).toBe(antes);
    });

    it("una sucursal fuera del alcance de quien actúa es SUCURSAL_FUERA_DE_ALCANCE y no escribe", async () => {
      const acotado = armarCasosDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          autorizacion: {
            ...tx.autorizacion,
            sucursalesDelActor: () => Promise.resolve([sucursalId(otraSucursal)]),
          },
        })),
      );
      const antes = await contar(
        "select count(*) as n from punto_de_venta_externo where empresa_id = $1",
        [m.empresa],
      );
      expect(
        error(
          await acotado.altaDePuntoDeVentaExterno(m.ctx(), {
            clave: clave(),
            emisorId: m.emisor,
            sucursalId: m.sucursal,
            numero: siguiente(),
            numerosIniciales: [],
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        await contar("select count(*) as n from punto_de_venta_externo where empresa_id = $1", [
          m.empresa,
        ]),
      ).toBe(antes);
    });

    it("sin permiso (operador) se rechaza antes de tocar la base", async () => {
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const antes = await contar(
        "select count(*) as n from punto_de_venta_externo where empresa_id = $1",
        [m.empresa],
      );
      expect(error(await altaDePunto(m, {}, operador))).toBe("SIN_PERMISO");
      expect(
        await contar("select count(*) as n from punto_de_venta_externo where empresa_id = $1", [
          m.empresa,
        ]),
      ).toBe(antes);
    });

    it("si la auditoría falla, ni el punto ni sus números iniciales quedan", async () => {
      const entrada = {
        clave: clave(),
        numero: siguiente(),
        numerosIniciales: [{ tipo: "FACTURA_C", numero: 9 }],
      };
      fallos.auditoria = true;
      try {
        await expect(altaDePunto(m, entrada)).rejects.toThrow();
      } finally {
        fallos.auditoria = false;
      }
      expect(
        await contar(
          "select count(*) as n from punto_de_venta_externo where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, entrada.clave],
        ),
      ).toBe(0);
      expect(
        await contar(
          "select count(*) as n from numero_inicial_de_punto_externo where empresa_id = $1 and tipo = 'FACTURA_C' and numero = 9",
          [m.empresa],
        ),
      ).toBe(0);
      expect(valor(await altaDePunto(m, entrada)).yaExistia).toBe(false);
    });

    it("desactivar un punto dos veces: la segunda devuelve yaEstaba y no escribe ni audita; la base fija quién y cuándo", async () => {
      const punto = valor(await altaDePunto(m)).punto;
      const primero = valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      );
      expect(primero.yaEstaba).toBe(false);
      expect(primero.punto.estado).toBe("INACTIVO");
      expect(primero.punto.desactivadoPor).toBe(m.persona);
      expect(primero.punto.desactivadoEn).not.toBeNull();
      const segundo = valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_DESACTIVADO", punto.id)).toBe(1);
    });

    it("desactivar con una versión vieja es VERSION_DESACTUALIZADA; uno de otra empresa, PUNTO_NO_ENCONTRADO", async () => {
      const punto = valor(await altaDePunto(m)).punto;
      expect(
        error(
          await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
            puntoId: punto.id,
            versionEsperada: punto.version + 3,
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
      expect(
        error(
          await casos.desactivarPuntoDeVentaExterno(otra.ctx(), {
            puntoId: punto.id,
            versionEsperada: punto.version,
          }),
        ),
      ).toBe("PUNTO_NO_ENCONTRADO");
      const [fila] = await filas<{ estado: string }>(
        "select estado from punto_de_venta_externo where id = $1",
        [punto.id],
      );
      expect(fila?.estado).toBe("ACTIVO");
    });

    it("reactivar un punto dos veces: la segunda devuelve yaEstaba y no escribe ni audita; conserva la desactivación anterior", async () => {
      const punto = valor(await altaDePunto(m)).punto;
      const desactivado = valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      ).punto;
      const primero = valor(
        await casos.reactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: desactivado.version,
        }),
      );
      expect(primero.yaEstaba).toBe(false);
      expect(primero.punto.estado).toBe("ACTIVO");
      expect(primero.punto.reactivadoPor).toBe(m.persona);
      expect(primero.punto.desactivadoPor).toBe(m.persona);
      const segundo = valor(
        await casos.reactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: desactivado.version,
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_REACTIVADO", punto.id)).toBe(1);
    });

    it("reactivar con el número ocupado por un punto del sistema activo es PUNTO_DEL_SISTEMA_ACTIVO; por otro externo activo, PUNTO_YA_EXISTE", async () => {
      const numero = siguiente();
      const punto = valor(await altaDePunto(m, { numero })).punto;
      const desactivado = valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      ).punto;
      valor(await altaDePunto(m, { numero }));
      expect(
        error(
          await casos.reactivarPuntoDeVentaExterno(m.ctx(), {
            puntoId: punto.id,
            versionEsperada: desactivado.version,
          }),
        ),
      ).toBe("PUNTO_YA_EXISTE");

      const otroNumero = siguiente();
      const otro = valor(await altaDePunto(m, { numero: otroNumero })).punto;
      const otroDesactivado = valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: otro.id,
          versionEsperada: otro.version,
        }),
      ).punto;
      await puntoDelSistema(dueno, m, otroNumero);
      expect(
        error(
          await casos.reactivarPuntoDeVentaExterno(m.ctx(), {
            puntoId: otro.id,
            versionEsperada: otroDesactivado.version,
          }),
        ),
      ).toBe("PUNTO_DEL_SISTEMA_ACTIVO");
      const [fila] = await filas<{ estado: string }>(
        "select estado from punto_de_venta_externo where id = $1",
        [otro.id],
      );
      expect(fila?.estado).toBe("INACTIVO");
    });

    it("corregir el número inicial al valor que ya tiene devuelve yaEstaba y no escribe ni audita; a otro valor lo cambia y audita antes y después", async () => {
      const punto = valor(
        await altaDePunto(m, { numerosIniciales: [{ tipo: "FACTURA_A", numero: 10 }] }),
      ).punto;
      const igual = valor(
        await casos.corregirNumeroInicialDelPunto(m.ctx(), {
          puntoId: punto.id,
          tipo: "FACTURA_A",
          numero: 10,
        }),
      );
      expect(igual.yaEstaba).toBe(true);
      expect(await auditorias(m, "NUMERO_INICIAL_CORREGIDO", punto.id)).toBe(0);
      const cambiado = valor(
        await casos.corregirNumeroInicialDelPunto(m.ctx(), {
          puntoId: punto.id,
          tipo: "FACTURA_A",
          numero: 25,
        }),
      );
      expect(cambiado.yaEstaba).toBe(false);
      expect(cambiado.inicial.numero).toBe(25);
      expect(await auditorias(m, "NUMERO_INICIAL_CORREGIDO", punto.id)).toBe(1);
      const [a] = await filas<{ antes: { numero: number }; despues: { numero: number } }>(
        "select antes, despues from auditoria_empresa where empresa_id = $1 and accion = 'NUMERO_INICIAL_CORREGIDO' and entidad_id = $2",
        [m.empresa, punto.id],
      );
      expect([a?.antes.numero, a?.despues.numero]).toEqual([10, 25]);
    });

    it("corregir un tipo sin número inicial es NUMERO_INICIAL_NO_ENCONTRADO; valores fuera de rango, NUMERO_INICIAL_INVALIDO; un punto ajeno, PUNTO_NO_ENCONTRADO", async () => {
      const punto = valor(await altaDePunto(m)).punto;
      expect(
        error(
          await casos.corregirNumeroInicialDelPunto(m.ctx(), {
            puntoId: punto.id,
            tipo: "FACTURA_A",
            numero: 3,
          }),
        ),
      ).toBe("NUMERO_INICIAL_NO_ENCONTRADO");
      expect(
        error(
          await casos.corregirNumeroInicialDelPunto(m.ctx(), {
            puntoId: punto.id,
            tipo: "FACTURA_A",
            numero: 0,
          }),
        ),
      ).toBe("NUMERO_INICIAL_INVALIDO");
      expect(
        error(
          await casos.corregirNumeroInicialDelPunto(m.ctx(), {
            puntoId: punto.id,
            tipo: "RECIBO",
            numero: 3,
          }),
        ),
      ).toBe("TIPO_INVALIDO");
      expect(
        error(
          await casos.corregirNumeroInicialDelPunto(otra.ctx(), {
            puntoId: punto.id,
            tipo: "FACTURA_A",
            numero: 3,
          }),
        ),
      ).toBe("PUNTO_NO_ENCONTRADO");
    });

    it("con un comprobante de ese tipo cargado, el número inicial queda congelado: NUMERO_INICIAL_CONGELADO; en otro tipo sigue corregible", async () => {
      const mundo = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const apoyo = {
        tenant: mundo.tenant,
        empresa: mundo.empresa,
        cuit: "",
        sucursal: mundo.sucursal,
        persona: mundo.persona,
        emisor: mundo.emisor,
      } as Mundo;
      const e = await armarEmpresa(dueno, apoyo);
      await dueno.query(
        "insert into numero_inicial_de_punto_externo (empresa_id, punto_id, tipo, numero) values ($1, $2, 'FACTURA_A', 50), ($1, $2, 'FACTURA_B', 70)",
        [mundo.empresa, e.punto],
      );
      await conAppDe(propia.base, apoyo, async (s) => {
        await cargarCompleta(s, e);
        expect((await s.confirmar()).ok).toBe(true);
      });
      expect(
        error(
          await casos.corregirNumeroInicialDelPunto(mundo.ctx(), {
            puntoId: e.punto,
            tipo: "FACTURA_A",
            numero: 51,
          }),
        ),
      ).toBe("NUMERO_INICIAL_CONGELADO");
      const [fila] = await filas<{ numero: string }>(
        "select numero from numero_inicial_de_punto_externo where punto_id = $1 and tipo = 'FACTURA_A'",
        [e.punto],
      );
      expect(Number(fila?.numero)).toBe(50);
      expect(
        valor(
          await casos.corregirNumeroInicialDelPunto(mundo.ctx(), {
            puntoId: e.punto,
            tipo: "FACTURA_B",
            numero: 71,
          }),
        ).inicial.numero,
      ).toBe(71);
    });

    it("dos altas del mismo número a la vez dejan un punto activo; con la misma clave, un punto y yaExistia", async () => {
      const numero = siguiente();
      const [a, b] = await Promise.all([altaDePunto(m, { numero }), altaDePunto(m, { numero })]);
      expect([a, b].filter((r) => r.ok)).toHaveLength(1);
      expect([a, b].map(error).filter((e) => e !== null)).toEqual(["PUNTO_YA_EXISTE"]);
      expect(
        await contar(
          "select count(*) as n from punto_de_venta_externo where empresa_id = $1 and numero = $2 and estado = 'ACTIVO'",
          [m.empresa, numero],
        ),
      ).toBe(1);

      const igual = {
        clave: clave(),
        numero: siguiente(),
        numerosIniciales: [{ tipo: "FACTURA_A", numero: 4 }],
      };
      const [c, d] = await Promise.all([altaDePunto(m, igual), altaDePunto(m, igual)]);
      expect([c, d].every((r) => r.ok)).toBe(true);
      expect([c, d].filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
      expect(
        await contar(
          "select count(*) as n from punto_de_venta_externo where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, igual.clave],
        ),
      ).toBe(1);
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_CREADO", valor(c).punto.id)).toBe(1);
    });

    it("desactivar a la vez desde dos pestañas deja el punto desactivado una sola vez y una auditoría", async () => {
      const punto = valor(await altaDePunto(m)).punto;
      const pedido = { puntoId: punto.id, versionEsperada: punto.version };
      const [a, b] = await Promise.all([
        casos.desactivarPuntoDeVentaExterno(m.ctx(), pedido),
        casos.desactivarPuntoDeVentaExterno(m.ctx(), pedido),
      ]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.valor.yaEstaba)).toHaveLength(1);
      expect(await auditorias(m, "PUNTO_DE_VENTA_EXTERNO_DESACTIVADO", punto.id)).toBe(1);
    });

    it("reactivar y dar de alta el mismo número a la vez deja un solo punto activo con ese número", async () => {
      const numero = siguiente();
      const punto = valor(await altaDePunto(m, { numero })).punto;
      const desactivado = valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      ).punto;
      const [a, b] = await Promise.all([
        casos.reactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: desactivado.version,
        }),
        altaDePunto(m, { numero }),
      ]);
      expect([a, b].filter((r) => r.ok)).toHaveLength(1);
      expect(
        await contar(
          "select count(*) as n from punto_de_venta_externo where empresa_id = $1 and numero = $2 and estado = 'ACTIVO'",
          [m.empresa, numero],
        ),
      ).toBe(1);
    });
  });

  describe("el mapa de restricciones", () => {
    it("tiene exactamente las restricciones de las tres tablas y las que lanzan sus disparadores: no falta ni sobra ninguna", async () => {
      // Sin los NOT NULL (`contype = 'n'`): Postgres 18 los guarda como restricciones con nombre propio y la aplicación no las traduce.
      const deLasTablas = await filas<{ nombre: string }>(
        `select conname as nombre from pg_constraint
          where conrelid in ('public.punto_de_venta_externo'::regclass, 'public.numero_inicial_de_punto_externo'::regclass, 'public.concepto_de_venta_cargada'::regclass)
            and contype <> 'n'`,
      );
      const delDisparador = [
        "punto_de_venta_externo_inmutable",
        "punto_de_venta_externo_rastro",
        "numero_inicial_de_punto_externo_inmutable",
        "numero_inicial_de_punto_externo_congelado",
      ];
      // La única de «un número activo por emisor» es un índice único parcial, no una restricción de la tabla: la base lo informa como índice.
      const indices = await filas<{ nombre: string }>(
        "select indexname as nombre from pg_indexes where schemaname = 'public' and indexname = 'pve_numero_activo_uk'",
      );
      const reales = [
        ...deLasTablas.map((f) => f.nombre),
        ...indices.map((f) => f.nombre),
        ...delDisparador,
      ].sort();
      expect(Object.keys(ERRORES_DE_VENTA_SIN_EMISION_POR_RESTRICCION).sort()).toEqual(reales);
    });

    it("cada restricción que lanza un disparador figura en el código de la función de la base", async () => {
      const fuentes = (
        await filas<{ src: string }>(
          `select prosrc as src from pg_proc p join pg_trigger t on t.tgfoid = p.oid
            where t.tgrelid in ('public.punto_de_venta_externo'::regclass, 'public.numero_inicial_de_punto_externo'::regclass)`,
        )
      )
        .map((f) => f.src)
        .join("\n");
      for (const nombre of [
        "punto_de_venta_externo_inmutable",
        "punto_de_venta_externo_rastro",
        "numero_inicial_de_punto_externo_inmutable",
        "numero_inicial_de_punto_externo_congelado",
      ]) {
        expect(fuentes, nombre).toContain(nombre);
      }
    });
  });
});
