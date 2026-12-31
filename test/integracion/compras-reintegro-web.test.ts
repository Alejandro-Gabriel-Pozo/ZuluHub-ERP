import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  anularUnReintegro,
  cargarLaCuentaDeUnProveedor,
  registrarUnReintegro,
  type DependenciasDeSaldosDeProveedoresWeb,
} from "../../src/composicion/saldos-de-proveedores-web";
import {
  crearCuentaDelProveedor,
  type DependenciasDeCuentaDelProveedor,
} from "../../src/composicion/cuenta-del-proveedor";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  lecturas,
  pagoACuenta,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";

/**
 * Compras CP-4a: la pantalla de «Recuperar saldo a favor» sobre la base real y conexiones reales (la cuenta con sus saldos reintegrables, registrar un reintegro y anularlo). IDEMPOTENCIA (el mismo envío dos veces, también a la vez:
 * UN reintegro y UNA auditoría; lo repetido vuelve como `yaExistia`, no como error), lista de permitidos (un campo de más, el efectivo, un saldo mal escrito: el genérico y nada queda), autorización (el operador, rechazado antes de
 * leer aunque mande el pedido), alcance (el gerente de una sola sucursal), aislamiento entre empresas y quién y cuándo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

function dato<T>(r: Respuesta<T>): T {
  if (!r.ok) throw new Error(`la respuesta fue un rechazo: ${JSON.stringify(r.error)}`);
  return r.dato;
}
const esGenerico = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
const sinPermiso = (r: unknown) =>
  expect(r).toMatchObject({
    ok: false,
    error: {
      codigo: expect.stringMatching(/^(COMPRAS_ACCION_NO_PERMITIDA|SIN_PERMISO)$/) as unknown,
    },
  });

describe.skipIf(base === null)("composición web: recuperar un saldo a favor", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeSaldosDeProveedoresWeb;
  let l: ReturnType<typeof lecturas>;
  const registrados: string[] = [];
  const correoDe = (id: string) => `${id.slice(0, 8)}@pruebas.test`;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
    const cuentas = crearCuentaDelProveedor({
      transacciones: c.entorno as unknown as DependenciasDeCuentaDelProveedor["transacciones"],
      reglas: c.reglas,
    });
    d = {
      lecturas: () => cuentas,
      casosDeUso: () => c.casos,
      consultasDeIdentidad: () => ({
        personasParaMostrar: (_contexto, { ids }) =>
          Promise.resolve(ok(new Map(ids.map((id) => [personaId(id), correoDe(id)] as const)))),
      }),
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const anticipo = async (m: MundoDePagos): Promise<string> => {
    const { imputaciones: _i, ...pedido } = pagoACuenta(m);
    void _i;
    return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never)).pagoId;
  };
  const pedido = (m: MundoDePagos, pagoId: string, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    fecha: "2026-10-11",
    medio: "TRANSFERENCIA",
    importe: "300.00",
    credito: { tipo: "PAGO_A_CUENTA", id: pagoId, orden: 1 },
    motivo: "El proveedor devolvió el anticipo",
    ...extra,
  });
  const cuentaDe = async (m: MundoDePagos) =>
    dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
  const cabeceras = (m: MundoDePagos) =>
    l.cuantos("reintegro_de_proveedor", "empresa_id = $1 and anula_a is null", [m.e.empresa]);
  const espejos = (m: MundoDePagos) =>
    l.cuantos("reintegro_de_proveedor", "empresa_id = $1 and anula_a is not null", [m.e.empresa]);
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const nada = async (m: MundoDePagos) =>
    expect([
      await cabeceras(m),
      await espejos(m),
      await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO"),
    ]).toEqual([0, 0, 0]);

  it("LA CUENTA: ofrece el anticipo como saldo reintegrable con lo que le queda abierto, y el reintegro vigente aparece como anulable con su id", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const antes = dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
    expect(antes.creditosReintegrables).toMatchObject([
      { tipo: "PAGO_A_CUENTA", id: a, orden: 1, importe: "1000.00", abierto: "1000.00" },
    ]);
    const r = dato(await registrarUnReintegro(d, m.e.gerente, pedido(m, a)));
    const despues = dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
    expect(despues.creditosReintegrables.map((x) => x.abierto)).toEqual(["700.00"]);
    const movimiento = despues.movimientos.find((x) => x.clase === "REINTEGRO_DE_PROVEEDOR");
    expect(movimiento).toMatchObject({
      origenTipo: "compras.reintegro",
      origenId: r.reintegroId,
      reintegroAnulable: true,
      anulable: false,
      importe: "300.00",
      registradoPorCorreo: correoDe(m.e.personaDelGerente),
    });
    expect(movimiento?.registradoEnArgentina).toMatch(/-03:00$/);
    // El aFavor baja lo reintegrado: debemos − a favor = saldo.
    expect(despues.saldo).toBe("-700.00");
  });

  it("IDEMPOTENCIA: el mismo reintegro dos veces es UN reintegro; la segunda vuelve como «ya estaba», no como error", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const p = pedido(m, a);
    const primero = dato(await registrarUnReintegro(d, m.e.gerente, p));
    const segundo = dato(await registrarUnReintegro(d, m.e.gerente, p));
    expect(primero).toMatchObject({ yaExistia: false });
    expect(segundo).toEqual({ reintegroId: primero.reintegroId, yaExistia: true });
    expect(await cabeceras(m)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
    expect(await l.saldo(m)).toBe("-700.00");
  });

  it("CONCURRENCIA: tres envíos a la vez con la misma clave dejan UN reintegro y UNA auditoría", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const p = pedido(m, a);
    const rs = await Promise.all([
      registrarUnReintegro(d, m.e.gerente, p),
      registrarUnReintegro(d, m.e.gerente, p),
      registrarUnReintegro(d, m.e.gerente, p),
    ]);
    const ids = new Set(rs.filter((r) => r.ok).map((r) => (r.ok ? r.dato.reintegroId : "")));
    expect(ids.size).toBe(1);
    expect(rs.filter((r) => r.ok && !r.dato.yaExistia)).toHaveLength(1);
    expect(await cabeceras(m)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
  });

  it("la misma clave con otro contenido es el genérico, pedir más de lo que queda lo dice, y ninguno escribe un segundo reintegro", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const p = pedido(m, a);
    dato(await registrarUnReintegro(d, m.e.gerente, p));
    esGenerico(await registrarUnReintegro(d, m.e.gerente, { ...p, importe: "301.00" }));
    expect(
      await registrarUnReintegro(d, m.e.gerente, pedido(m, a, { importe: "800.00" })),
    ).toMatchObject({ ok: false, error: { codigo: "COMPRAS_REINTEGRO_SUPERA_EL_SALDO" } });
    expect(await cabeceras(m)).toBe(1);
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(1);
  });

  it("DOS PERSONAS A LA VEZ recuperan el mismo saldo: entra una sola y la otra lee que supera lo disponible", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const rs = await Promise.all([
      registrarUnReintegro(d, m.e.gerente, pedido(m, a, { importe: "800.00" })),
      registrarUnReintegro(d, m.e.gerente, pedido(m, a, { importe: "800.00" })),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toMatchObject({
      error: { codigo: "COMPRAS_REINTEGRO_SUPERA_EL_SALDO" },
    });
    expect(await cabeceras(m)).toBe(1);
  });

  it("LISTA DE PERMITIDOS: un campo de más, el efectivo, un saldo mal escrito o un motivo en blanco son el genérico y no queda nada", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    for (const extra of [
      { empresaId: nuevoId() },
      { cajaId: nuevoId() },
      { medios: [] },
      { moneda: "USD" },
      { medio: "EFECTIVO" },
      { medio: "" },
      { motivo: "" },
      { motivo: "   " },
      { importe: "-5.00" },
      { importe: "0.00" },
      { clave: "no-es-uuid" },
      { credito: { tipo: "AJUSTE_DE_SALDO", id: a, orden: 1 } },
      { credito: { tipo: "PAGO_A_CUENTA", id: a, orden: 0 } },
      { credito: { tipo: "PAGO_A_CUENTA", id: a, orden: 11 } },
    ]) {
      esGenerico(await registrarUnReintegro(d, m.e.gerente, pedido(m, a, extra)));
    }
    esGenerico(await registrarUnReintegro(d, m.e.gerente, "texto"));
    // Una fecha futura es la única que la persona puede corregir: dice que la fecha no es válida (DEC-PAN-122).
    expect(
      await registrarUnReintegro(d, m.e.gerente, pedido(m, a, { fecha: "2099-01-01" })),
    ).toMatchObject({ ok: false, error: { codigo: "COMPRAS_FECHA_INVALIDA" } });
    await nada(m);
  });

  it("ANULAR: el original queda con su motivo y quién; el saldo vuelve al de antes; anular dos veces deja UN espejo (también a la vez)", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const r = dato(await registrarUnReintegro(d, m.e.gerente, pedido(m, a)));
    esGenerico(
      await anularUnReintegro(d, m.e.gerente, {
        clave: nuevoId(),
        reintegroId: r.reintegroId,
        motivo: "",
      }),
    );
    expect(await espejos(m)).toBe(0);
    const clave = nuevoId();
    const anular = { clave, reintegroId: r.reintegroId, motivo: "Se cargó por error" };
    expect(dato(await anularUnReintegro(d, m.e.gerente, anular))).toEqual({ yaExistia: false });
    expect(dato(await anularUnReintegro(d, m.e.gerente, anular))).toEqual({ yaExistia: true });
    expect(await espejos(m)).toBe(1);
    expect(await l.saldo(m)).toBe("-1000.00");
    expect(await auditorias(m, "REINTEGRO_DE_PROVEEDOR_ANULADO")).toBe(1);
    // Con otra clave, ya estaba anulado: el genérico.
    esGenerico(
      await anularUnReintegro(d, m.e.gerente, {
        clave: nuevoId(),
        reintegroId: r.reintegroId,
        motivo: "Otra vez",
      }),
    );
    // El original y su anulación se ven en el estado de cuenta: el original ya no se ofrece para anular.
    const cuenta = dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
    const delReintegro = cuenta.movimientos.filter((x) => x.clase === "REINTEGRO_DE_PROVEEDOR");
    expect(delReintegro.map((x) => [x.naturaleza, x.anulado, x.reintegroAnulable])).toEqual([
      ["ORIGINAL", true, false],
      ["ANULACION", false, false],
    ]);
    expect(cuenta.creditosReintegrables.map((x) => x.abierto)).toEqual(["1000.00"]);
    // Dos anulaciones a la vez de otro reintegro: UNA sola.
    const otro = dato(await registrarUnReintegro(d, m.e.gerente, pedido(m, a)));
    const rs = await Promise.all([
      anularUnReintegro(d, m.e.gerente, {
        clave: nuevoId(),
        reintegroId: otro.reintegroId,
        motivo: "Error",
      }),
      anularUnReintegro(d, m.e.gerente, {
        clave: nuevoId(),
        reintegroId: otro.reintegroId,
        motivo: "Error",
      }),
    ]);
    expect(rs.filter((x) => x.ok)).toHaveLength(1);
    expect(await espejos(m)).toBe(2);
  });

  it("AUTORIZACIÓN: el operador no ve la cuenta ni registra ni anula, aunque mande el pedido, y no queda nada", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    sinPermiso(await registrarUnReintegro(d, m.e.operador, pedido(m, a)));
    sinPermiso(await cargarLaCuentaDeUnProveedor(d, m.e.operador, m.proveedor));
    const r = dato(await registrarUnReintegro(d, m.e.gerente, pedido(m, a)));
    sinPermiso(
      await anularUnReintegro(d, m.e.operador, {
        clave: nuevoId(),
        reintegroId: r.reintegroId,
        motivo: "Error",
      }),
    );
    expect(await cabeceras(m)).toBe(1);
    expect(await espejos(m)).toBe(0);
  });

  it("ALCANCE: el gerente de una sola sucursal se rechaza antes de leer y de escribir; la deuda es de la empresa", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      sinPermiso(await cargarLaCuentaDeUnProveedor(d, m.e.administrador, m.proveedor));
      esGenerico(await registrarUnReintegro(d, m.e.administrador, pedido(m, a)));
    } finally {
      c.alcances.delete(persona);
    }
    expect(await cabeceras(m)).toBe(0);
  });

  it("AISLAMIENTO: el saldo y el reintegro de otra empresa no se tocan ni se ven", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const a = await anticipo(m);
    const mio = dato(await registrarUnReintegro(d, m.e.gerente, pedido(m, a)));
    esGenerico(await registrarUnReintegro(d, otra.e.gerente, pedido(otra, a)));
    // El proveedor de otra empresa es «no encontrado» (uno de los textos propios de compras): no se distingue de uno inexistente.
    expect(await registrarUnReintegro(d, otra.e.gerente, pedido(m, a))).toMatchObject({
      ok: false,
      error: { codigo: "COMPRAS_PROVEEDOR_NO_ENCONTRADO" },
    });
    esGenerico(
      await anularUnReintegro(d, otra.e.gerente, {
        clave: nuevoId(),
        reintegroId: mio.reintegroId,
        motivo: "Error",
      }),
    );
    esGenerico(await cargarLaCuentaDeUnProveedor(d, otra.e.gerente, m.proveedor));
    expect(await cabeceras(m)).toBe(1);
    expect(await cabeceras(otra)).toBe(0);
    expect(await espejos(m)).toBe(0);
  });

  it("EN EFECTIVO (CP-4b): la pantalla manda la caja y el rótulo del movimiento; el efectivo entra a esa caja, una sola vez aunque se envíe dos veces, y una caja de más o de menos se rechaza con el genérico", async () => {
    const m = await armarMundo(c);
    const a = await anticipo(m);
    const caja = await c.cajaAbierta(m.e, "5000.00");
    const efectivoDeLaCaja = async () =>
      (
        await c.filas<{ t: string }>(
          "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
          [caja.sesionId],
        )
      )[0]?.t;
    const clave = nuevoId();
    const enEfectivo = (extra: Record<string, unknown> = {}) =>
      pedido(m, a, {
        clave,
        medio: "EFECTIVO",
        cajaId: caja.cajaId,
        motivoDeCaja: "Reintegro del proveedor",
        ...extra,
      });
    const r = dato(await registrarUnReintegro(d, m.e.gerente, enEfectivo()));
    expect(dato(await registrarUnReintegro(d, m.e.gerente, enEfectivo()))).toEqual({
      reintegroId: r.reintegroId,
      yaExistia: true,
    });
    expect(await efectivoDeLaCaja()).toBe("5300.00");
    // Sin caja con efectivo, o una caja con otro medio, o sin el rótulo: el genérico y nada queda.
    const antes = await cabeceras(m);
    esGenerico(
      await registrarUnReintegro(
        d,
        m.e.gerente,
        enEfectivo({ clave: nuevoId(), cajaId: undefined }),
      ),
    );
    esGenerico(
      await registrarUnReintegro(d, m.e.gerente, enEfectivo({ clave: nuevoId(), medio: "QR" })),
    );
    esGenerico(
      await registrarUnReintegro(
        d,
        m.e.gerente,
        enEfectivo({ clave: nuevoId(), motivoDeCaja: undefined }),
      ),
    );
    esGenerico(
      await registrarUnReintegro(
        d,
        m.e.gerente,
        enEfectivo({ clave: nuevoId(), sucursalId: m.e.sucursal }),
      ),
    );
    expect(await cabeceras(m)).toBe(antes);
    expect(await efectivoDeLaCaja()).toBe("5300.00");
    // Anular saca la plata de la misma sesión.
    dato(
      await anularUnReintegro(d, m.e.gerente, {
        clave: nuevoId(),
        reintegroId: r.reintegroId,
        motivo: "Se cargó mal",
      }),
    );
    expect(await efectivoDeLaCaja()).toBe("5000.00");
  });

  it("ANULAR UNA NOTA CON REINTEGRO (decisión del dueño, 05/12): no se bloquea, pide motivo y la cuenta muestra lo que queda a cargo de la empresa", async () => {
    const m = await armarMundo(c);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    valorDe(
      await c.casos.configurarCompras(m.e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }),
    );
    const harina = (await c.articulo(m.e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    valorDe(await c.casos.agregarPuntoDeVenta(m.e.gerente, { parteId: m.proveedor, numero: 5 }));
    const factura = valorDe(
      await c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-10",
          lineas: [
            { productoId: harina, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" },
          ],
          totalSegunFactura: "1210.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    ).comprobanteId;
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: factura,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    const nota = valorDe(
      await c.casos.registrarNotaDeCredito(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        facturaId: factura,
        nota: {
          tipo: "NOTA_CREDITO_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-11-10",
          importes: [{ alicuota: "0", neto: "605.00" }],
          totalSegunNota: "605.00",
        },
      }),
    ).comprobanteId;
    dato(
      await registrarUnReintegro(
        d,
        m.e.gerente,
        pedido(m, nota, {
          importe: "605.00",
          credito: { tipo: "NOTA_DE_CREDITO", id: nota, orden: 1 },
        }),
      ),
    );
    expect((await cuentaDe(m)).saldo).toBe("0.00");
    // Sin motivo no se anula: la nota sigue vigente y la cuenta no cambia.
    const sinMotivo = await c.casos.anularNotaDeCredito(m.e.gerente, {
      comprobanteId: nota,
      motivo: "",
    });
    expect(sinMotivo.ok).toBe(false);
    expect((await cuentaDe(m)).saldo).toBe("0.00");
    // Con motivo se anula aunque tenga un reintegro (no se bloquea).
    valorDe(
      await c.casos.anularNotaDeCredito(m.e.gerente, {
        comprobanteId: nota,
        motivo: "La nota se cargó contra otra factura",
      }),
    );
    const despues = await cuentaDe(m);
    // Lo que el proveedor devolvió ya no tiene crédito que lo respalde: queda a cargo de la empresa («Debemos») y a la vista.
    expect(despues.saldo).toBe("605.00");
    expect(despues.movimientos.find((x) => x.clase === "REINTEGRO_DE_PROVEEDOR")).toMatchObject({
      importe: "605.00",
      reintegroAnulable: true,
    });
    c.apagarPerillas();
  });
});
