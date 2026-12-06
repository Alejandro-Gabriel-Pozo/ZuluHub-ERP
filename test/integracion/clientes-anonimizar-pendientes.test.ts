import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearAuditoriaDePostgres,
  type AuditoriaDb,
} from "../../src/adaptadores/postgres/auditoria";
import { crearTransacciones } from "../../src/adaptadores/postgres/transacciones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_PAGO_A_CUENTA,
  ORIGEN_DEL_REINTEGRO,
} from "../../src/modulos/compras/publico";
import { ORIGEN_DEL_CARGO_DE_VENTA } from "../../src/modulos/cuenta_corriente/publico";
import {
  crearRepositorioDeAsientos,
  crearRepositorioDeImputaciones,
  crearRepositorioDeSaldos,
  registrarAsientoEnTx,
  type SaldosDb,
  type TxDeSaldos,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import {
  montarClientes,
  nombreUnico,
  nuevoId,
  valorDe,
  type EscenarioDeClientes,
  type MontajeDeClientes,
} from "./clientes-apoyo";
import { productoDeBase } from "./catalogo-apoyo";
import { cuitUnico } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { SesionDePrueba } from "./sesiones";

/**
 * Anonimizar una persona con operaciones pendientes (DEC-CLI-001, 06/12/2026) contra la base real: cada pendiente que la lista del dueño nombra impide, con UN solo motivo
 * (`OPERACIONES_PENDIENTES`) y sin cambiar nada; resuelto el pendiente, anonimiza; y el orden «el pendiente entra primero» queda decidido por el bloqueo de la persona (el
 * orden «anonimiza primero y después entra un pendiente» NO lo cubre la base sin disparadores nuevos: riesgo pendiente documentado en el PR).
 * Los pendientes se arman con SQL del dueño (el escenario); lo que se prueba pasa por el caso de uso real y el rol de la aplicación.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const MOTIVO = "PEDIDO_DEL_TITULAR";
const PENDIENTES = "OPERACIONES_PENDIENTES";

describe.skipIf(base === null)("clientes: anonimizar con operaciones pendientes", () => {
  let c: MontajeDeClientes;
  let e: EscenarioDeClientes;
  let libro: ReturnType<typeof crearLibro>;
  let sucursal: string;
  let caja: string;
  let producto: string;
  let numeroDeTicket = 0;

  const crearLibro = (url: string, clave: NonNullable<typeof base>["clave"]) =>
    crearTransacciones<TxDeSaldos>({
      urls: { OPERATIVO: url },
      armar: (db) => {
        const t = db.withTables<SaldosDb & AuditoriaDb>();
        return {
          asientos: crearRepositorioDeAsientos(t),
          imputaciones: crearRepositorioDeImputaciones(t),
          saldos: crearRepositorioDeSaldos(t),
          auditoria: crearAuditoriaDePostgres(t),
        };
      },
      maximoDeConexiones: 8,
      clave,
    });

  beforeAll(async () => {
    if (base === null) return;
    c = await montarClientes(base);
    e = await c.escenario();
    libro = crearLibro(c.propia.base.app, c.propia.base.clave);
    sucursal = String(
      (
        await c.filas<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Central') returning id",
          [e.empresa],
        )
      )[0]?.id,
    );
    caja = String(
      (
        await c.filas<{ id: string }>(
          "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 1') returning id",
          [e.empresa, sucursal],
        )
      )[0]?.id,
    );
    producto = await productoDeBase(c.dueno, e.empresa);
  });
  afterAll(async () => {
    if (base === null) return;
    await libro.cerrar();
    await c.cerrar();
  });

  // ---- apoyo ----------------------------------------------------------------------------------
  const persona = async (roles: string[] = ["CUSTOMER", "PROVEEDOR"]) =>
    valorDe(
      await c.casos.crearParte(e.operador, {
        idempotencia: nuevoId(),
        naturaleza: "JURIDICA",
        nombre: nombreUnico("Empresa"),
        documento: { tipo: "CUIT", numero: cuitUnico() },
        roles,
      }),
    ).parteId;
  const anonimizar = (parteId: string) =>
    c.casos.anonimizarParte(e.gerente, { parteId, motivo: MOTIVO });
  const estadoDe = async (id: string) =>
    (await c.filas<{ estado: string }>("select estado from parte where id = $1", [id]))[0]?.estado;
  const impedida = (resultado: Awaited<ReturnType<typeof anonimizar>>) => {
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return [];
    const error = resultado.error as {
      error: string;
      impedimentos: readonly { modulo: string; motivo: string }[];
    };
    expect(error.error).toBe("ANONIMIZACION_IMPEDIDA");
    return error.impedimentos;
  };
  const intacta = async (id: string) => {
    expect(await estadoDe(id)).toBe("ACTIVA");
    expect(
      await c.filas(
        "select 1 from auditoria_empresa where entidad_id = $1 and accion = 'PARTE_ANONIMIZADA'",
        [id],
      ),
    ).toEqual([]);
  };

  /** Un asiento del libro con el origen y la clase dados (queda abierto: sin imputar). */
  const asentar = async (
    parteId: string,
    datos: { sentido: "A_PAGAR" | "A_COBRAR"; clase: string; origen: string },
  ) => {
    const contexto: ContextoOperativo = { ...e.gerente, ahora: ahoraDeLaCorrida() };
    // Las clases de signo «−» (créditos, pagos) entran con importe negativo.
    const i = importeDesdeTexto(ARS, datos.clase === "CREDITO_A_FAVOR" ? "-100.00" : "100.00");
    const resultado = await libro.ejecutar({ contexto }, (tx) =>
      registrarAsientoEnTx(tx, contexto, {
        parteId,
        sentido: datos.sentido,
        clase: datos.clase,
        importe: i,
        origen: { tipo: datos.origen, id: randomUUID() },
        clave: randomUUID(),
        hechoEn: new Date("2026-12-05T12:00:00Z"),
        distribucion: [{ centroDeCosto: sucursal, importe: i }],
      }),
    );
    valorDe(resultado);
  };
  const orden = async (proveedor: string, pedida: boolean) => {
    const id = randomUUID();
    await c.filas(
      "insert into orden_de_compra (id, empresa_id, proveedor_id, clave_idempotencia, huella, creado_por) values ($1, $2, $3, $4, $5, $6)",
      [id, e.empresa, proveedor, randomUUID(), "a".repeat(64), e.gerente.personaId],
    );
    if (pedida) {
      await c.filas(
        "insert into linea_de_orden (empresa_id, orden_id, numero, producto_id, cantidad_pedida, precio_unitario) values ($1, $2, 1, $3, 1, 10)",
        [e.empresa, id, producto],
      );
      await c.filas(
        "update orden_de_compra set estado = 'PEDIDA', pedida_por = $3 where id = $1 and empresa_id = $2",
        [id, e.empresa, e.gerente.personaId],
      );
    }
    return id;
  };
  /**
   * Un ticket del cliente en ese estado. El escenario lo arma el DUEÑO de la tabla saltando los disparadores propios del ticket (que exigen una cuenta con renglones, el numerador y los
   * ejemplares: lo que el cierre real de una cuenta ya prueba en las pruebas de ventas): lo único que importa acá es que la fila exista con su cliente, su estado y su sesión de caja.
   */
  const ticket = async (cliente: string, estado: "EMITIDO" | "COBRADO", sesion: string | null) => {
    const cuenta = randomUUID();
    const id = randomUUID();
    await c.dueno.query("begin");
    try {
      await c.dueno.query("alter table ticket disable trigger user");
      await c.dueno.query(
        "insert into cuenta_consumo (id, empresa_id, sucursal_id, abierta_por, abierta_en) values ($1, $2, $3, $4, now())",
        [cuenta, e.empresa, sucursal, e.gerente.personaId],
      );
      await c.dueno.query(
        `insert into ticket (id, empresa_id, sucursal_id, cuenta_id, numero, estado, total, sesion_de_caja_id, emitido_por, emitido_en, cargado_a_parte_id, fecha_negocio)
         values ($1, $2, $3, $4, $5, $6, 100, $7, $8, now(), $9, current_date)`,
        [
          id,
          e.empresa,
          sucursal,
          cuenta,
          ++numeroDeTicket,
          estado,
          sesion,
          e.gerente.personaId,
          cliente,
        ],
      );
      await c.dueno.query("alter table ticket enable trigger user");
      await c.dueno.query("commit");
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
    return id;
  };
  const sesionAbierta = async () => {
    const zona = "America/Argentina/Buenos_Aires";
    const fecha = String(
      (
        await c.filas<{ f: string }>(
          "select fecha_de_negocio(now(), $1, '00:00'::time)::text as f",
          [zona],
        )
      )[0]?.f,
    );
    await c.filas(
      "insert into jornada_de_sucursal (empresa_id, sucursal_id, fecha_negocio) values ($1, $2, $3) on conflict do nothing",
      [e.empresa, sucursal, fecha],
    );
    // La sesión la abre la persona del contexto (un disparador de la base lo exige): va con el rol de la aplicación y su contexto firmado.
    const s = await SesionDePrueba.abrir(c.propia.base, "pedernal_app", e.gerente);
    try {
      const abierta = await s.intentar(
        `insert into sesion_caja (empresa_id, caja_id, fecha_negocio, hora_de_corte, zona_horaria, abierta_en, abierta_por, clave_idempotencia, huella)
         values ($1, $2, $3, '00:00', $7, now(), $4, $5, $6) returning id`,
        [e.empresa, caja, fecha, e.gerente.personaId, randomUUID(), "a".repeat(64), zona],
      );
      if (!abierta.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(abierta)}`);
      await s.confirmar();
      return String(abierta.rows[0]?.["id"]);
    } finally {
      await s.cerrar();
    }
  };

  // ---- cada pendiente impide ------------------------------------------------------------------
  it("(9) una orden de compra en BORRADOR impide, con un solo motivo, y no cambia nada; anulada la orden, anonimiza", async () => {
    const proveedor = await persona(["PROVEEDOR"]);
    const id = await orden(proveedor, false);
    expect(impedida(await anonimizar(proveedor))).toEqual([
      { modulo: "compras", motivo: PENDIENTES },
    ]);
    await intacta(proveedor);
    await c.filas(
      "update orden_de_compra set estado = 'ANULADA', anulada_por = $3, motivo_de_anulacion = 'Prueba' where id = $1 and empresa_id = $2",
      [id, e.empresa, e.gerente.personaId],
    );
    expect((await anonimizar(proveedor)).ok).toBe(true);
    expect(await estadoDe(proveedor)).toBe("ANONIMIZADA");
  });

  it("(1) una orden de compra PEDIDA impide; cerrada o anulada ya no", async () => {
    const proveedor = await persona(["PROVEEDOR"]);
    const id = await orden(proveedor, true);
    expect(impedida(await anonimizar(proveedor))).toEqual([
      { modulo: "compras", motivo: PENDIENTES },
    ]);
    await intacta(proveedor);
    await c.filas(
      "update orden_de_compra set estado = 'ANULADA', anulada_por = $3, motivo_de_anulacion = 'Prueba' where id = $1 and empresa_id = $2",
      [id, e.empresa, e.gerente.personaId],
    );
    expect((await anonimizar(proveedor)).ok).toBe(true);
  });

  // (2), (3), (6) y (8) NO tienen fuente propia: viven en el libro de saldos y las cubre «saldo distinto de cero» (decisión de Padre, 06/12/2026). Una prueba por caso lo demuestra.
  it.each([
    [
      "(2) un anticipo o pago a cuenta sin aplicar",
      "A_PAGAR",
      "CREDITO_A_FAVOR",
      ORIGEN_DEL_PAGO_A_CUENTA,
    ],
    [
      "(6) una factura sin pagar",
      "A_PAGAR",
      "CARGO_DE_FACTURA_DE_COMPRA",
      ORIGEN_DEL_CARGO_DE_FACTURA,
    ],
    [
      "(6) un gasto sin pagar",
      "A_PAGAR",
      "CARGO_DE_FACTURA_DE_COMPRA",
      ORIGEN_DEL_CARGO_DE_FACTURA,
    ],
    [
      "(8) un reintegro con crédito abierto",
      "A_PAGAR",
      "REINTEGRO_DE_PROVEEDOR",
      ORIGEN_DEL_REINTEGRO,
    ],
    [
      "(3) una venta a cuenta sin cobrar",
      "A_COBRAR",
      "CARGO_DE_VENTA_A_CUENTA",
      ORIGEN_DEL_CARGO_DE_VENTA,
    ],
  ] as const)(
    "%s impide, cubierto por el saldo del libro, y no cambia nada",
    async (_nombre, sentido, clase, origen) => {
      const parte = await persona();
      await asentar(parte, { sentido, clase, origen });
      expect(impedida(await anonimizar(parte))).toContainEqual({
        modulo: "saldos_de_partes",
        motivo: "SALDO_DISTINTO_DE_CERO",
      });
      await intacta(parte);
    },
  );

  it("(4) un ticket EMITIDO del cliente impide; uno COBRADO sin caja abierta no", async () => {
    const cliente = await persona(["CUSTOMER"]);
    await ticket(cliente, "EMITIDO", null);
    expect(impedida(await anonimizar(cliente))).toEqual([{ modulo: "ventas", motivo: PENDIENTES }]);
    await intacta(cliente);
    const otro = await persona(["CUSTOMER"]);
    await ticket(otro, "COBRADO", null);
    expect((await anonimizar(otro)).ok).toBe(true);
  });

  it("(5) un ticket del cliente en una sesión de caja que no se cerró impide (SUPUESTO, DEC-CLI-002: se deriva por el ticket)", async () => {
    const cliente = await persona(["CUSTOMER"]);
    await ticket(cliente, "COBRADO", await sesionAbierta());
    expect(impedida(await anonimizar(cliente))).toEqual([{ modulo: "caja", motivo: PENDIENTES }]);
    await intacta(cliente);
  });

  it("sin pendientes anonimiza, y lo pendiente de OTRA persona o de otra empresa no la frena", async () => {
    const libre = await persona();
    const otra = await persona();
    await orden(otra, false);
    expect((await anonimizar(libre)).ok).toBe(true);
    expect(await estadoDe(libre)).toBe("ANONIMIZADA");
    const ajena = await persona();
    const otraEmpresa = await c.escenario();
    const parteAjena = valorDe(
      await c.casos.crearParte(otraEmpresa.operador, {
        idempotencia: nuevoId(),
        naturaleza: "JURIDICA",
        nombre: nombreUnico("Ajena"),
        documento: { tipo: "CUIT", numero: cuitUnico() },
        roles: ["PROVEEDOR"],
      }),
    ).parteId;
    await c.filas(
      "insert into orden_de_compra (id, empresa_id, proveedor_id, clave_idempotencia, huella, creado_por) values ($1, $2, $3, $4, $5, $6)",
      [
        randomUUID(),
        otraEmpresa.empresa,
        parteAjena,
        randomUUID(),
        "a".repeat(64),
        otraEmpresa.gerente.personaId,
      ],
    );
    expect((await anonimizar(ajena)).ok).toBe(true);
  });

  // ---- repetir --------------------------------------------------------------------------------
  it("repetir un pedido impedido da lo mismo las dos veces y no deja rastro", async () => {
    const proveedor = await persona(["PROVEEDOR"]);
    await orden(proveedor, false);
    const primero = impedida(await anonimizar(proveedor));
    const segundo = impedida(await anonimizar(proveedor));
    expect(segundo).toEqual(primero);
    await intacta(proveedor);
  });
});
