import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { devolucionesQueSePuedenCubrir, registrarLaNota } from "../../src/composicion/notas-web";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { motivoDeRechazo } from "./compras-devoluciones-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { acepta, conAppDe } from "./fiscal-apoyo";
import { esperarBloqueo } from "./sesiones";
import { nivelDeBase } from "./stock-apoyo";
import { crearBaseAparte, cuitUnico } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { numeroUnico } from "./unicos";

/**
 * «Nota de crédito pendiente» (0221, DEC-COM-222), con base real: la devolución sin recepción separada nace pendiente; la nota que la cubre la resuelve en la misma transacción; anular la nota la
 * devuelve a pendiente; repetir no duplica; dos notas a la vez sobre la misma devolución: gana una. Las devoluciones sin marca nunca salen pendientes y la marca no se puede cambiar.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("devolución pendiente de nota de crédito", () => {
  let c: MontajeDeCompras;
  let motivo: string;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    motivo = await motivoDeRechazo(c.dueno);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una compra de 10 kg con su factura A (sin recepción separada) y una devolución de 1 kg de esa compra. */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    await nivelDeBase(c.dueno, e.empresa, "PERMITIR");
    valorDe(
      await c.casos.configurarCompras(e.gerente, { nivel: "CON_COMPROBANTE", versionEsperada: 1 }),
    );
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const compra = valorDe(
      await c.casos.registrarCompraConFactura(e.operador, {
        clave: nuevoId(),
        sucursalId: e.sucursal,
        proveedorId: proveedor,
        depositoId: deposito,
        renglones: [
          {
            productoId: producto,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "10",
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1000",
          },
        ],
        factura: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-10",
          lineas: [{ renglon: 1, cantidadFacturada: "10000", precioNeto: "1", alicuota: "21" }],
          totalSegunFactura: "12100.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    );
    const factura = compra.comprobanteId as string;
    const recepcionId = compra.recepcionId;
    const devolver = async () =>
      valorDe(
        await c.casos.devolverAlProveedor(e.gerente, {
          clave: nuevoId(),
          sucursalId: e.sucursal,
          proveedorId: proveedor,
          depositoId: deposito,
          motivoId: motivo,
          lineas: [{ productoId: producto, cantidad: "1000", recepcionId, lineaDeRecepcion: 1 }],
        }),
      ).devolucionId;
    return { e, proveedor, factura, recepcionId, devolver };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  const nota = () => ({
    tipo: "NOTA_CREDITO_A",
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha: "2026-10-20",
    importes: [{ alicuota: "21", neto: "1000.00" }],
    totalSegunNota: "1210.00",
  });
  const cargar = (
    m: M,
    devoluciones: readonly string[],
    pedido = { clave: nuevoId(), nota: nota() },
  ) =>
    c.casos.registrarNotaDeCredito(m.e.gerente, {
      ...pedido,
      proveedorId: m.proveedor,
      facturaId: m.factura,
      devoluciones,
    });
  const pendiente = async (m: M, devolucionId: string) => {
    const r = await c.consultas.obtenerDevolucion(m.e.gerente, { devolucionId });
    if (!r.ok || r.valor === null) throw new Error("no se pudo leer la devolución");
    return r.valor.notaPendiente;
  };
  const vinculos = (m: M) =>
    c.contar("select count(*) as n from devolucion_cubierta_por_nota where empresa_id = $1", [
      m.e.empresa,
    ]);
  const notas = (m: M) =>
    c.contar(
      "select count(*) as n from comprobante_de_proveedor where empresa_id = $1 and clase = 'NOTA_DE_CREDITO'",
      [m.e.empresa],
    );
  const web = () => ({
    casosDeUso: () => c.casos,
    consultas: () => c.consultas,
    respuesta: { registrar: () => undefined },
  });

  it("nace pendiente, la nota que la cubre la resuelve y anular la nota la vuelve a dejar pendiente", async () => {
    const m = await armar();
    const devolucion = await m.devolver();
    expect(await pendiente(m, devolucion)).toBe(true);
    const ofrecidas = await devolucionesQueSePuedenCubrir(web(), m.e.gerente, m.factura);
    expect(ofrecidas.ok && ofrecidas.dato.map((d) => d.devolucionId)).toEqual([devolucion]);
    const cargada = valorDe(await cargar(m, [devolucion]));
    expect(await pendiente(m, devolucion)).toBe(false);
    valorDe(
      await c.casos.anularNotaDeCredito(m.e.gerente, {
        comprobanteId: cargada.comprobanteId,
        motivo: "Se cargó mal",
      }),
    );
    expect(await pendiente(m, devolucion)).toBe(true);
    // Anulada la nota, otra la puede cubrir.
    valorDe(await cargar(m, [devolucion]));
    expect(await pendiente(m, devolucion)).toBe(false);
  });

  it("la misma nota dos veces (también a la vez) deja un solo vínculo y no da error", async () => {
    const m = await armar();
    const devolucion = await m.devolver();
    const pedido = { clave: nuevoId(), nota: nota() };
    const dos = await Promise.all([
      cargar(m, [devolucion], pedido),
      cargar(m, [devolucion], pedido),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(codigoDe(await cargar(m, [devolucion], pedido))).toBe("ok");
    expect(await vinculos(m)).toBe(1);
    expect(await notas(m)).toBe(1);
  });

  it("la misma clave con otras devoluciones tildadas es otro pedido: se rechaza y no agrega vínculos", async () => {
    const m = await armar();
    const primera = await m.devolver();
    const segunda = await m.devolver();
    const pedido = { clave: nuevoId(), nota: nota() };
    valorDe(await cargar(m, [primera], pedido));
    expect(codigoDe(await cargar(m, [primera, segunda], pedido))).toBe("CLAVE_REUTILIZADA");
    expect(codigoDe(await cargar(m, [], pedido))).toBe("CLAVE_REUTILIZADA");
    expect(await vinculos(m)).toBe(1);
    expect(await pendiente(m, segunda)).toBe(true);
  });

  it("dos notas distintas a la vez sobre la misma devolución: gana una y la otra no se carga", async () => {
    const m = await armar();
    const devolucion = await m.devolver();
    c.armarBarrera(2);
    let dos;
    try {
      dos = await Promise.all([cargar(m, [devolucion]), cargar(m, [devolucion])]);
    } finally {
      c.soltarBarrera();
    }
    expect(dos.map((r) => codigoDe(r)).sort()).toEqual(["DEVOLUCION_YA_CUBIERTA", "ok"]);
    expect(await vinculos(m)).toBe(1);
    expect(await notas(m)).toBe(1);
  });

  // 0233 (hallazgo N4 de Usuario 0): anular una devolución que una nota vigente cubre devolvía el stock y dejaba el descuento.
  const anular = (m: M, devolucionId: string) =>
    c.casos.anularDevolucion(m.e.gerente, { devolucionId, motivo: "Se cargó mal" });
  const estadoDe = async (devolucionId: string) =>
    (
      await c.filas<{ estado: string }>("select estado from devolucion_a_proveedor where id = $1", [
        devolucionId,
      ])
    )[0]?.estado;
  const movimientos = (m: M) =>
    c.contar("select count(*) as n from movimiento_de_stock where empresa_id = $1", [m.e.empresa]);

  it("cubierta por una nota vigente no se anula (ni stock ni auditoría); anulada la nota, sí, y repetir no escribe", async () => {
    const m = await armar();
    const devolucion = await m.devolver();
    const cargada = valorDe(await cargar(m, [devolucion]));
    const antes = await movimientos(m);
    expect(codigoDe(await anular(m, devolucion))).toBe("DEVOLUCION_CUBIERTA_POR_NOTA");
    expect(await estadoDe(devolucion)).toBe("CONFIRMADA");
    expect(await movimientos(m)).toBe(antes);
    expect(await c.auditoria(m.e.empresa, "DEVOLUCION_ANULADA")).toHaveLength(0);
    valorDe(
      await c.casos.anularNotaDeCredito(m.e.gerente, {
        comprobanteId: cargada.comprobanteId,
        motivo: "Se cargó mal",
      }),
    );
    expect(valorDe(await anular(m, devolucion))).toEqual({ yaEstaba: false });
    expect(valorDe(await anular(m, devolucion))).toEqual({ yaEstaba: true });
    expect(await estadoDe(devolucion)).toBe("ANULADA");
    expect(await movimientos(m)).toBeGreaterThan(antes);
  });

  it("la cadena entera (DEC-COM-283): devolución → la nota que la cubre → el pago que la descontó; cada rechazo dice adónde ir y al volver se puede", async () => {
    const m = await armar();
    const devolucion = await m.devolver();
    const cargada = valorDe(await cargar(m, [devolucion]));
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: m.factura,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    const anularLaNota = () =>
      c.casos.anularNotaDeCredito(m.e.gerente, {
        comprobanteId: cargada.comprobanteId,
        motivo: "Se cargó mal",
      });
    // 1: la devolución manda a la nota (la consulta dice de qué factura).
    expect(codigoDe(await anular(m, devolucion))).toBe("DEVOLUCION_CUBIERTA_POR_NOTA");
    const ficha = await c.consultas.obtenerDevolucion(m.e.gerente, { devolucionId: devolucion });
    expect(ficha.ok && ficha.valor?.facturaDeLaNotaId).toBe(m.factura);
    // 2: la nota manda al pago, que está en la ficha de la compra de esa factura.
    expect(codigoDe(await anularLaNota())).toBe("NOTA_DE_CREDITO_CON_PAGO");
    const notasDeEsa = await c.consultas.notasDeLaFactura(m.e.gerente, { facturaId: m.factura });
    expect(notasDeEsa.ok && notasDeEsa.valor?.recepcionId).toBe(m.recepcionId);
    // 3: anulado el pago, se anula la nota y después la devolución.
    const [pago] = await c.filas<{ id: string }>(
      "select id from pago_de_comprobante where comprobante_id = $1",
      [m.factura],
    );
    valorDe(
      await c.casos.anularPago(m.e.gerente, { pagoId: pago?.id ?? "", motivo: "Para corregir" }),
    );
    valorDe(await anularLaNota());
    expect(valorDe(await anular(m, devolucion))).toEqual({ yaEstaba: false });
  });

  it("con dos facturas sobre la misma compra, solo lleva a la compra cuya ficha muestra ESA factura", async () => {
    const m = await armar();
    const compraDe = async () => {
      const r = await c.consultas.notasDeLaFactura(m.e.gerente, { facturaId: m.factura });
      return r.ok ? r.valor?.recepcionId : "no se leyó";
    };
    expect(await compraDe()).toBe(m.recepcionId);
    // Una segunda factura, posterior, sobre la misma compra: la ficha de esa compra muestra la nueva.
    const otra = nuevoId();
    await c.dueno.query("begin");
    await c.dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
         iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por, registrado_en)
       select $1, empresa_id, proveedor_id, clase, tipo, punto_de_venta, $2, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total, credito_fiscal_computable,
         total_calculado, total_segun_factura, proveedor_razon_social, nivel, $3, huella, registrado_por, registrado_en + interval '1 minute'
         from comprobante_de_proveedor where id = $4`,
      [otra, numeroUnico(), nuevoId(), m.factura],
    );
    await c.dueno.query(
      `insert into linea_de_comprobante (empresa_id, comprobante_id, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea, recepcion_id, linea_de_recepcion)
       select empresa_id, $1, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea, recepcion_id, linea_de_recepcion
         from linea_de_comprobante where comprobante_id = $2`,
      [otra, m.factura],
    );
    await c.dueno.query("commit");
    expect(await compraDe()).toBeNull();
  });

  it("anular la devolución y cargar la nota que la cubre a la vez: gana una sola", async () => {
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const m = await armar();
      const devolucion = await m.devolver();
      c.armarBarrera(2);
      let dos;
      try {
        dos = await Promise.all([anular(m, devolucion), cargar(m, [devolucion])]);
      } finally {
        c.soltarBarrera();
      }
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      const anulada = (await estadoDe(devolucion)) === "ANULADA";
      expect(anulada).toBe(dos[0].ok);
      expect(await vinculos(m)).toBe(anulada ? 0 : 1);
      expect(await notas(m)).toBe(anulada ? 0 : 1);
    }
  });

  it("en la base, con dos conexiones: el segundo espera al primero y ve lo que hizo, en los dos órdenes", async () => {
    const m = await armar();
    const quien = { empresa: m.e.empresa, persona: m.e.personaDelGerente };
    const sql = (devolucion: string, nota: string) => ({
      cubrir: [
        "insert into devolucion_cubierta_por_nota (empresa_id, devolucion_id, nota_id, registrado_por) values ($1, $2, $3, $4)",
        [quien.empresa, devolucion, nota, quien.persona],
      ] as const,
      // El bloqueo que toma la aplicación antes de anular, y la anulación.
      tomar: [
        "select id from devolucion_a_proveedor where id = $1 for no key update",
        [devolucion],
      ] as const,
      anular: [
        "update devolucion_a_proveedor set estado = 'ANULADA', anulada_por = $2, motivo_de_anulacion = 'Se cargó mal' where id = $1",
        [devolucion, quien.persona],
      ] as const,
    });
    const suelta = async () => valorDe(await cargar(m, [])).comprobanteId;

    // Primero se cubre; la anulación espera y queda rechazada.
    const uno = sql(await m.devolver(), await suelta());
    await conAppDe(c.propia.base, quien, async (s1) => {
      await conAppDe(c.propia.base, quien, async (s2) => {
        acepta(await s1.intentar(uno.cubrir[0], [...uno.cubrir[1]]));
        acepta(await s2.intentar(uno.tomar[0], [...uno.tomar[1]]));
        const segunda = s2.directo(uno.anular[0], [...uno.anular[1]]);
        expect(await esperarBloqueo(c.dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(await segunda).toMatchObject({
          ok: false,
          restriccion: "devolucion_cubierta_por_nota_vigente",
        });
      });
    });

    // Primero se anula; cubrir espera y queda rechazado.
    const dos = sql(await m.devolver(), await suelta());
    await conAppDe(c.propia.base, quien, async (s1) => {
      await conAppDe(c.propia.base, quien, async (s2) => {
        acepta(await s1.intentar(dos.tomar[0], [...dos.tomar[1]]));
        acepta(await s1.intentar(dos.anular[0], [...dos.anular[1]]));
        const segunda = s2.directo(dos.cubrir[0], [...dos.cubrir[1]]);
        expect(await esperarBloqueo(c.dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(await segunda).toMatchObject({
          ok: false,
          restriccion: "devolucion_cubierta_devolucion_vigente",
        });
      });
    });
  });

  it("0233: la reversión quita la regla, se puede volver a aplicar, y la consulta de control encuentra lo que quedó mal", async () => {
    const leerSql = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
    const reversion = await leerSql(
      "reversiones/0233_revertir_devolucion_cubierta_no_se_anula.sql",
    );
    const migracion = await leerSql("0233_devolucion_cubierta_no_se_anula.sql");
    const control = await readFile(
      "arquitectura/consultas-de-control/compras-devoluciones-anuladas-con-nota.sql",
      "utf8",
    );
    const m = await armar();
    const devolucion = await m.devolver();
    valorDe(await cargar(m, [devolucion]));
    const mal = async () =>
      (await c.dueno.query<{ empresa_id: string }>(control)).rows.filter(
        (f) => f.empresa_id === m.e.empresa,
      ).length;
    expect(await mal()).toBe(0);
    await c.dueno.query(`begin; ${reversion}; commit;`);
    try {
      // Sin la regla (como estaba antes de 0233) la base deja anularla: es lo que la consulta detecta.
      await c.dueno.query(
        "update devolucion_a_proveedor set estado = 'ANULADA', anulada_por = $2, motivo_de_anulacion = 'Antes de 0233' where id = $1",
        [devolucion, m.e.personaDelGerente],
      );
      expect(await mal()).toBe(1);
      await c.dueno.query("begin");
      await expect(c.dueno.query(reversion)).rejects.toThrow(/0233 no está aplicada/);
      await c.dueno.query("rollback");
    } finally {
      await c.dueno.query(`begin; ${migracion}; commit;`);
    }
    await c.dueno.query("begin");
    await expect(c.dueno.query(migracion)).rejects.toThrow(/0233 ya está aplicada/);
    await c.dueno.query("rollback");
  });

  it("si una devolución no sirve (inexistente o de otra empresa) no se carga la nota; el empleado no puede", async () => {
    const m = await armar();
    const otra = await armar();
    const ajena = await otra.devolver();
    expect(codigoDe(await cargar(m, [nuevoId()]))).toBe("DEVOLUCION_NO_ENCONTRADA");
    expect(codigoDe(await cargar(m, [ajena]))).toBe("DEVOLUCION_NO_ENCONTRADA");
    const r = await registrarLaNota(web(), m.e.operador, "CREDITO", {
      clave: nuevoId(),
      facturaId: m.factura,
      nota: nota(),
      devoluciones: [ajena],
    });
    expect(r.ok).toBe(false);
    expect(await notas(m)).toBe(0);
    expect(await vinculos(m)).toBe(0);
  });

  it("en tres vías la devolución no se marca (el dueño pidió la marca solo sin recepción separada)", async () => {
    const m = await armar();
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    valorDe(
      await c.casos.configurarCompras(m.e.gerente, { nivel: "TRES_VIAS", versionEsperada: 2 }),
    );
    expect(await pendiente(m, await m.devolver())).toBe(false);
  });

  it("la reversión frena si hay devoluciones marcadas; sin datos, revierte y se puede volver a aplicar", async () => {
    const m = await armar();
    await m.devolver();
    const leerSql = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
    const reversion = await leerSql("reversiones/0221_revertir_devolucion_cubierta_por_nota.sql");
    await c.dueno.query("begin");
    await expect(c.dueno.query(reversion)).rejects.toThrow(/no se revierte sin decisión/);
    await c.dueno.query("rollback");

    const propia = await crearBaseAparte(base as NonNullable<typeof base>);
    const dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    try {
      await dueno.query(`begin; ${reversion}; commit;`);
      const hay = async () =>
        (
          (
            await dueno.query(
              "select to_regclass('public.devolucion_cubierta_por_nota') is not null as h",
            )
          ).rows[0] as { h: boolean }
        ).h;
      expect(await hay()).toBe(false);
      await dueno.query(
        `begin; ${await leerSql("0221_devolucion_cubierta_por_nota.sql")}; commit;`,
      );
      expect(await hay()).toBe(true);
    } finally {
      await dueno.end();
      await propia.destruir();
    }
  });

  it("la marca no se cambia (ni la app ni el dueño de la base) y sin marca nunca figura pendiente", async () => {
    const m = await armar();
    const devolucion = await m.devolver();
    await expect(
      c.dueno.query("update devolucion_a_proveedor set nota_pendiente = false where id = $1", [
        devolucion,
      ]),
    ).rejects.toThrow(/solo cambia su estado/);
    const { rows } = await c.dueno.query(
      "select has_column_privilege('pedernal_app', 'devolucion_a_proveedor', 'nota_pendiente', 'UPDATE') as u",
    );
    expect((rows[0] as { u: boolean }).u).toBe(false);
    // Como las ya cargadas antes de 0221: sin marca, nunca pendiente.
    await c.dueno.query("begin");
    await c.dueno.query("set local session_replication_role = replica");
    await c.dueno.query("update devolucion_a_proveedor set nota_pendiente = false where id = $1", [
      devolucion,
    ]);
    await c.dueno.query("commit");
    expect(await pendiente(m, devolucion)).toBe(false);
  });
});
