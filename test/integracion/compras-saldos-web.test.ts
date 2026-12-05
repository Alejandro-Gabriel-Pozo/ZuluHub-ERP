import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  ajustarElSaldo,
  anularUnAjusteDeSaldo,
  cargarLaCuentaDeUnProveedor,
  cargarLosProveedoresConSaldo,
  type DependenciasDeSaldosDeProveedoresWeb,
} from "../../src/composicion/saldos-de-proveedores-web";
import {
  crearCuentaDelProveedor,
  type DependenciasDeCuentaDelProveedor,
} from "../../src/composicion/cuenta-del-proveedor";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { err, ok } from "../../src/primitivas/resultado/resultado";
import { nuevoId } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, lecturas, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * Compras CP-5b: las pantallas de saldos de proveedores sobre la base real y conexiones reales (la lista, la cuenta de un proveedor, «Ajustar saldo» y anular un ajuste). IDEMPOTENCIA (el mismo envío dos veces, también a la vez:
 * UN ajuste y UNA auditoría; anular dos veces: UN espejo; lo repetido vuelve como `yaExistia`, no como error), CONCURRENCIA (dos ajustes distintos a la vez suman), ATOMICIDAD (un rechazo no deja nada a medias), autorización (el
 * operador y el gerente de una sola sucursal, rechazados antes de leer aunque manden el pedido), aislamiento entre empresas, lista de permitidos (un campo de más no llega), quién y cuándo (el correo, nunca el id; la hora de Argentina)
 * y el desglose por sucursal, que suma el saldo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

/** El dato de una respuesta de la pantalla (`{ ok, dato }`); un rechazo es un error de la prueba. */
function dato<T>(r: Respuesta<T>): T {
  if (!r.ok) throw new Error(`la respuesta fue un rechazo: ${JSON.stringify(r.error)}`);
  return r.dato;
}
const esGenerico = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
/** Sin permiso el servidor rechaza; la pantalla lo ve como el genérico (o el código del guard, según la capa): nunca un texto por motivo. */
const sinPermiso = (r: unknown) =>
  expect(r).toMatchObject({
    ok: false,
    error: {
      codigo: expect.stringMatching(/^(COMPRAS_ACCION_NO_PERMITIDA|SIN_PERMISO)$/) as unknown,
    },
  });

describe.skipIf(base === null)("composición web: los saldos de proveedores", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeSaldosDeProveedoresWeb;
  let l: ReturnType<typeof lecturas>;
  /** Lo que contesta identidad en cada prueba: por defecto, un correo por persona. */
  let identidad: "CORREOS" | "SIN_PERMISO" | "FALLA" = "CORREOS";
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
          Promise.resolve(
            identidad === "SIN_PERMISO"
              ? err("SIN_PERMISO" as const)
              : identidad === "FALLA"
                ? err("ENTRADA_INVALIDA" as const)
                : ok(new Map(ids.map((id) => [personaId(id), correoDe(id)] as const))),
          ),
      }),
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const pedido = (m: MundoDePagos, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    direccion: "DEBEMOS_MAS",
    importe: "1000.00",
    motivo: "Diferencia de inventario con el proveedor",
    ...extra,
  });
  const ajustes = (m: MundoDePagos) =>
    l.cuantos(
      "asiento_de_saldo",
      "empresa_id = $1 and clase = 'AJUSTE_DE_SALDO' and naturaleza = 'ORIGINAL'",
      [m.e.empresa],
    );
  const espejos = (m: MundoDePagos) =>
    l.cuantos(
      "asiento_de_saldo",
      "empresa_id = $1 and clase = 'AJUSTE_DE_SALDO' and naturaleza = 'ANULACION'",
      [m.e.empresa],
    );
  const auditorias = async (m: MundoDePagos, accion: string) =>
    (await c.auditoria(m.e.empresa, accion)).length;
  const nada = async (m: MundoDePagos) =>
    expect([
      await ajustes(m),
      await espejos(m),
      await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO"),
      await auditorias(m, "AJUSTE_DE_SALDO_ANULADO"),
    ]).toEqual([0, 0, 0, 0]);

  it("IDEMPOTENCIA: el mismo ajuste dos veces es UN ajuste; la segunda vuelve como «ya estaba», no como error", async () => {
    const m = await armarMundo(c);
    const p = pedido(m);
    const primero = dato(await ajustarElSaldo(d, m.e.gerente, p));
    const segundo = dato(await ajustarElSaldo(d, m.e.gerente, p));
    expect(primero).toMatchObject({ yaExistia: false });
    expect(segundo).toMatchObject({ yaExistia: true, ajusteId: primero.ajusteId });
    expect(await ajustes(m)).toBe(1);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(1);
    expect(await l.saldo(m)).toBe("1000.00");
  });

  it("CONCURRENCIA: tres envíos a la vez con la misma clave dejan UN ajuste y UNA auditoría", async () => {
    const m = await armarMundo(c);
    const p = pedido(m);
    const rs = await Promise.all([
      ajustarElSaldo(d, m.e.gerente, p),
      ajustarElSaldo(d, m.e.gerente, p),
      ajustarElSaldo(d, m.e.gerente, p),
    ]);
    const ids = new Set(rs.filter((r) => r.ok).map((r) => (r.ok ? r.dato.ajusteId : "")));
    expect(ids.size).toBe(1);
    expect(rs.filter((r) => r.ok && !r.dato.yaExistia)).toHaveLength(1);
    expect(await ajustes(m)).toBe(1);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(1);
  });

  it("CONCURRENCIA: dos ajustes distintos a la vez sobre el mismo proveedor entran los dos y el saldo es la suma exacta", async () => {
    const m = await armarMundo(c);
    const rs = await Promise.all([
      ajustarElSaldo(d, m.e.gerente, pedido(m, { importe: "100.10" })),
      ajustarElSaldo(d, m.e.gerente, pedido(m, { importe: "200.20", direccion: "DEBEMOS_MENOS" })),
    ]);
    for (const r of rs) dato(r);
    expect(await ajustes(m)).toBe(2);
    expect(await l.saldo(m)).toBe("-100.10");
  });

  it("la misma clave con otro contenido es el genérico y no escribe un segundo ajuste", async () => {
    const m = await armarMundo(c);
    const p = pedido(m);
    dato(await ajustarElSaldo(d, m.e.gerente, p));
    esGenerico(await ajustarElSaldo(d, m.e.gerente, { ...p, importe: "999.00" }));
    expect(await ajustes(m)).toBe(1);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_REGISTRADO")).toBe(1);
  });

  it("el motivo es siempre obligatorio: sin motivo, con motivo en blanco o sin el campo, el genérico y nada queda", async () => {
    const m = await armarMundo(c);
    esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, { motivo: "" })));
    esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, { motivo: "   " })));
    const { motivo: _motivo, ...sinMotivo } = pedido(m);
    void _motivo;
    esGenerico(await ajustarElSaldo(d, m.e.gerente, sinMotivo));
    await nada(m);
  });

  it("LISTA DE PERMITIDOS: un campo de más (empresa, sucursal suelta, saldo) hace inválido el pedido y no queda nada", async () => {
    const m = await armarMundo(c);
    for (const extra of [
      { empresaId: nuevoId() },
      { sucursalId: m.e.sucursal },
      { saldo: "0.00" },
      { moneda: "USD" },
    ]) {
      esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, extra)));
    }
    esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, { direccion: "OTRA" })));
    esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, { importe: "-5.00" })));
    esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, { clave: "no-es-uuid" })));
    esGenerico(await ajustarElSaldo(d, m.e.gerente, "texto"));
    await nada(m);
  });

  it("ANULAR: el original queda con su motivo y quién; el espejo lo apunta; el saldo vuelve al de antes; anular dos veces deja UN espejo (también a la vez)", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "1000.00", "1210.00");
    const a = dato(await ajustarElSaldo(d, m.e.gerente, pedido(m, { importe: "75.00" })));
    expect(await l.saldo(m)).toBe("1285.00");
    esGenerico(
      await anularUnAjusteDeSaldo(d, m.e.gerente, {
        clave: nuevoId(),
        ajusteId: a.ajusteId,
        motivo: "",
      }),
    );
    expect(await espejos(m)).toBe(0);
    const clave = nuevoId();
    const pedidoDeAnular = { clave, ajusteId: a.ajusteId, motivo: "Se cargó por error" };
    const rs = await Promise.all([
      anularUnAjusteDeSaldo(d, m.e.gerente, pedidoDeAnular),
      anularUnAjusteDeSaldo(d, m.e.gerente, pedidoDeAnular),
      anularUnAjusteDeSaldo(d, m.e.administrador, {
        clave: nuevoId(),
        ajusteId: a.ajusteId,
        motivo: "Otra persona anula a la vez",
      }),
    ]);
    // Una sola anulación entra; el mismo pedido repetido es éxito; la otra clave perdió la carrera y es el genérico.
    expect(await espejos(m)).toBe(1);
    expect(await auditorias(m, "AJUSTE_DE_SALDO_ANULADO")).toBe(1);
    expect(rs.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    expect(await l.saldo(m)).toBe("1210.00");
    // Otra clave sobre un ajuste ya anulado: el genérico; el mismo pedido otra vez: éxito (`yaExistia`).
    esGenerico(
      await anularUnAjusteDeSaldo(d, m.e.gerente, {
        clave: nuevoId(),
        ajusteId: a.ajusteId,
        motivo: "Otra vez",
      }),
    );
    const repetido = await anularUnAjusteDeSaldo(d, m.e.gerente, pedidoDeAnular);
    if (repetido.ok) expect(repetido.dato.yaExistia).toBe(true);
    expect(await espejos(m)).toBe(1);

    // La cuenta: el original sigue visible, con «anulado» solo él; el espejo dice a quién anula y no lleva la marca; nada se puede anular dos veces.
    const cuenta = dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
    const original = cuenta.movimientos.find((x) => x.asientoId === a.ajusteId);
    const espejo = cuenta.movimientos.find((x) => x.naturaleza === "ANULACION");
    expect(original).toMatchObject({
      clase: "AJUSTE_DE_SALDO",
      importe: "75.00",
      detalle: "Diferencia de inventario con el proveedor",
      anulado: true,
      anulable: false,
      anula: null,
    });
    expect(espejo).toMatchObject({
      importe: "-75.00",
      anulado: false,
      anulable: false,
      anula: { clase: "AJUSTE_DE_SALDO", importe: "75.00" },
    });
    expect(espejo?.anula?.registradoEnArgentina).toBe(original?.registradoEnArgentina);
    expect(cuenta.movimientos.filter((x) => x.anulable)).toEqual([]);
    expect(cuenta.saldo).toBe("1210.00");
  });

  it("LA CUENTA: cifras, facturas a pagar, estado de cuenta con el correo (nunca el id) y la hora de Argentina, y el desglose por sucursal suma el saldo", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "1000.00", "1210.00");
    const a = dato(
      await ajustarElSaldo(
        d,
        m.e.gerente,
        pedido(m, {
          importe: "100.00",
          reparto: [
            { sucursalId: m.e.sucursal, porcentaje: "60" },
            { sucursalId: m.e.otraSucursal, porcentaje: "40" },
          ],
        }),
      ),
    );
    const cuenta = dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
    expect(cuenta).toMatchObject({
      proveedorId: m.proveedor,
      debemos: "1310.00",
      aFavor: "0.00",
      saldo: "1310.00",
    });
    expect(cuenta.facturas).toHaveLength(1);
    expect(cuenta.facturas[0]).toMatchObject({
      total: "1210.00",
      pendiente: "1210.00",
      vencida: false,
    });
    const ajuste = cuenta.movimientos.find((x) => x.asientoId === a.ajusteId);
    expect(ajuste).toMatchObject({
      clase: "AJUSTE_DE_SALDO",
      registradoPorCorreo: correoDe(m.e.personaDelGerente),
      anulable: true,
      saldoAcumulado: "1310.00",
    });
    // La hora de Argentina (UTC-3) y el motivo del ajuste.
    expect(ajuste?.registradoEnArgentina).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?-03:00$/,
    );
    // Quién: el correo; el id de la persona no sale en ningún movimiento (se miran las claves, no el texto).
    for (const mov of cuenta.movimientos) {
      expect(Object.keys(mov)).not.toContain("registradoPor");
      expect(Object.keys(mov)).not.toContain("registradoEn");
    }
    // El desglose por sucursal suma exactamente el saldo; el 60/40 se ve.
    const suma = cuenta.sucursales.reduce((s, x) => s + BigInt(x.saldo.replace(".", "")), 0n);
    expect(suma).toBe(BigInt(cuenta.saldo.replace(".", "")));
    expect(cuenta.sucursales.find((x) => x.sucursalId === m.e.otraSucursal)?.saldo).toBe("40.00");
    expect(cuenta.debemos === cuenta.saldo).toBe(true);
  });

  it("QUIÉN: si identidad no deja ver a las personas, la cuenta sale igual con el correo en null; cualquier otro fallo de identidad se rechaza", async () => {
    const m = await armarMundo(c);
    dato(await ajustarElSaldo(d, m.e.gerente, pedido(m)));
    identidad = "SIN_PERMISO";
    try {
      const cuenta = dato(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor));
      expect(cuenta.movimientos.map((x) => x.registradoPorCorreo)).toEqual([null]);
      identidad = "FALLA";
      expect((await cargarLaCuentaDeUnProveedor(d, m.e.gerente, m.proveedor)).ok).toBe(false);
    } finally {
      identidad = "CORREOS";
    }
  });

  it("LA LISTA: el proveedor con saldo aparece con lo que se le debe; solo los de la empresa; un campo de más en el pedido es el genérico", async () => {
    const m = await armarMundo(c);
    const ajena = await armarMundo(c);
    await gastoDe(c, m, "1000.00", "1210.00");
    dato(await ajustarElSaldo(d, ajena.e.gerente, pedido(ajena)));
    const lista = dato(await cargarLosProveedoresConSaldo(d, m.e.gerente, {}));
    expect(lista.proveedores.map((p) => p.proveedorId)).toEqual([m.proveedor]);
    expect(lista.proveedores[0]).toMatchObject({ aPagar: "1210.00", aFavor: "0.00", vencidas: 0 });
    esGenerico(await cargarLosProveedoresConSaldo(d, m.e.gerente, { empresaId: nuevoId() }));
    esGenerico(await cargarLosProveedoresConSaldo(d, m.e.gerente, { orden: "PESO" }));
  });

  it("AUTORIZACIÓN: el operador no puede ver la lista ni la cuenta ni ajustar ni anular, aunque mande el pedido, y no queda nada", async () => {
    const m = await armarMundo(c);
    const a = dato(await ajustarElSaldo(d, m.e.gerente, pedido(m)));
    sinPermiso(await cargarLosProveedoresConSaldo(d, m.e.operador, {}));
    sinPermiso(await cargarLaCuentaDeUnProveedor(d, m.e.operador, m.proveedor));
    sinPermiso(await ajustarElSaldo(d, m.e.operador, pedido(m)));
    sinPermiso(
      await anularUnAjusteDeSaldo(d, m.e.operador, {
        clave: nuevoId(),
        ajusteId: a.ajusteId,
        motivo: "No debería poder",
      }),
    );
    expect(await ajustes(m)).toBe(1);
    expect(await espejos(m)).toBe(0);
  });

  it("ALCANCE: el gerente de una sola sucursal se rechaza antes de leer y de escribir; la deuda es de la empresa", async () => {
    const m = await armarMundo(c);
    const a = dato(await ajustarElSaldo(d, m.e.gerente, pedido(m)));
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      esGenerico(await cargarLosProveedoresConSaldo(d, m.e.administrador, {}));
      esGenerico(await cargarLaCuentaDeUnProveedor(d, m.e.administrador, m.proveedor));
      esGenerico(await ajustarElSaldo(d, m.e.administrador, pedido(m)));
      esGenerico(
        await anularUnAjusteDeSaldo(d, m.e.administrador, {
          clave: nuevoId(),
          ajusteId: a.ajusteId,
          motivo: "Con alcance de una sucursal",
        }),
      );
    } finally {
      c.alcances.delete(persona);
    }
    expect(await ajustes(m)).toBe(1);
    expect(await espejos(m)).toBe(0);
  });

  it("AISLAMIENTO: un proveedor de otra empresa y uno que no existe dan lo mismo (sin distinguirse); no se puede ajustar ni anular lo ajeno", async () => {
    const m = await armarMundo(c);
    const ajena = await armarMundo(c);
    const deLaAjena = dato(await ajustarElSaldo(d, ajena.e.gerente, pedido(ajena)));
    // Leer: el genérico, también con un id mal escrito.
    for (const proveedor of [ajena.proveedor, nuevoId(), "x"]) {
      esGenerico(await cargarLaCuentaDeUnProveedor(d, m.e.gerente, proveedor));
    }
    // Escribir: «proveedor no encontrado» (el texto que compras ya tiene) igual para el ajeno y el inexistente; un id mal escrito, el genérico.
    const noEncontrado = { ok: false, error: { codigo: "COMPRAS_PROVEEDOR_NO_ENCONTRADO" } };
    expect(
      await ajustarElSaldo(d, m.e.gerente, pedido(m, { proveedorId: ajena.proveedor })),
    ).toMatchObject(noEncontrado);
    expect(
      await ajustarElSaldo(d, m.e.gerente, pedido(m, { proveedorId: nuevoId() })),
    ).toMatchObject(noEncontrado);
    esGenerico(await ajustarElSaldo(d, m.e.gerente, pedido(m, { proveedorId: "x" })));
    esGenerico(
      await anularUnAjusteDeSaldo(d, m.e.gerente, {
        clave: nuevoId(),
        ajusteId: deLaAjena.ajusteId,
        motivo: "Es de otra empresa",
      }),
    );
    expect(await ajustes(m)).toBe(0);
    expect(await ajustes(ajena)).toBe(1);
    expect(await espejos(ajena)).toBe(0);
  });

  it("ATOMICIDAD: un reparto que no suma 100 o una sucursal que no existe es el genérico y no deja ni el ajuste ni la auditoría", async () => {
    const m = await armarMundo(c);
    esGenerico(
      await ajustarElSaldo(
        d,
        m.e.gerente,
        pedido(m, {
          reparto: [
            { sucursalId: m.e.sucursal, porcentaje: "60" },
            { sucursalId: m.e.otraSucursal, porcentaje: "30" },
          ],
        }),
      ),
    );
    esGenerico(
      await ajustarElSaldo(
        d,
        m.e.gerente,
        pedido(m, { reparto: [{ sucursalId: nuevoId(), porcentaje: "100" }] }),
      ),
    );
    await nada(m);
    expect(await l.saldo(m)).toBe("0.00");
  });
});
