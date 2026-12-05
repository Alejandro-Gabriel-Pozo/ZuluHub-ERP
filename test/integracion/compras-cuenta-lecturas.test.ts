import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";
import {
  crearCuentaDelProveedor,
  type DependenciasDeCuentaDelProveedor,
} from "../../src/composicion/cuenta-del-proveedor";

/**
 * Compras CP-5, las lecturas de la cuenta de los proveedores (proveedoresConSaldo, estadoDeCuentaDelProveedor, facturasAPagarDelProveedor y saldoPorSucursalDelProveedor): paridad con el libro (`aPagar − aFavor = saldo`, la suma del
 * desglose por sucursal es el saldo, el saldo es facturas − pagos + ajustes, una factura pagada no aparece), «vencida» se marca y no bloquea nada (con el borde del día de Argentina), quién y cuándo en el estado de cuenta, y solo
 * gerente y administrador con alcance sobre TODAS leen saldos (el operador y el gerente de una sola sucursal, rechazados antes de leer; otra empresa, «no encontrado»).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: las lecturas de la cuenta de los proveedores", () => {
  let c: MontajeDeCompras;
  let l: ReturnType<typeof lecturas>;
  let cuentas: ReturnType<typeof crearCuentaDelProveedor>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
    cuentas = crearCuentaDelProveedor({
      transacciones: c.entorno as unknown as DependenciasDeCuentaDelProveedor["transacciones"],
      reglas: c.reglas,
    });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Otro proveedor de la misma empresa, listo para cargarle gastos. */
  const otroProveedor = async (m: MundoDePagos): Promise<MundoDePagos> => {
    const proveedor = await c.proveedor(m.e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(m.e.gerente, { parteId: proveedor, numero: 5 }));
    return { ...m, proveedor, cuit: cuitUnico() };
  };
  const ajustar = (m: MundoDePagos, extra: Record<string, unknown> = {}) =>
    c.casos.ajustarSaldoDeProveedor(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      direccion: "DEBEMOS_MAS",
      importe: "50.00",
      motivo: "Diferencia con el proveedor",
      ...extra,
    } as never);
  const en = (m: MundoDePagos, ahora: string) => ({ ...m.e.gerente, ahora: new Date(ahora) });
  const sumaDe = (textos: readonly string[]): bigint =>
    textos.reduce((s, t) => s + BigInt(t.replace(".", "")), 0n);

  it("PARIDAD: aPagar − aFavor = saldo; la suma del desglose por sucursal es el saldo; el saldo es facturas − pagos − anticipos + ajustes; una factura pagada no aparece en «a pagar»", async () => {
    const m = await armarMundo(c);
    const f1 = await gastoDe(c, m, "1000.00", "1210.00", {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "70" },
        { sucursalId: m.e.otraSucursal, porcentaje: "30" },
      ],
    });
    const f2 = await gastoDe(c, m, "500.00", "605.00", { vencimientoDePago: "2026-12-31" });
    const pagada = await gastoDe(c, m, "100.00", "121.00");
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
          imputaciones: [{ comprobanteId: f1, importe: "500.00" }],
        }) as never,
      ),
    );
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "121.00" }],
          imputaciones: [{ comprobanteId: pagada, importe: "121.00" }],
        }) as never,
      ),
    );
    valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
        sucursalIds: [m.e.sucursal],
      } as never),
    );
    valorDe(await ajustar(m, { importe: "50.00" }));
    valorDe(await ajustar(m, { direccion: "DEBEMOS_MENOS", importe: "20.00" }));
    // 1210 + 605 + 121 − 500 − 121 − 100 + 50 − 20 = 1245
    expect(await l.saldo(m)).toBe("1245.00");
    const cuenta = valorDe(
      await cuentas.cuentaDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    expect(cuenta).not.toBeNull();
    expect(cuenta?.aPagar.unidades).toBe(
      cuenta ? cuenta.saldo.unidades + cuenta.aFavor.unidades : 0n,
    );
    const facturas = valorDe(
      await cuentas.facturasAPagarDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    expect(facturas?.facturas.map((f) => f.comprobanteId)).toEqual([f1, f2]);
    expect(facturas?.facturas.map((f) => f.pendiente)).toEqual(["710.00", "605.00"]);
    expect(facturas?.facturas.map((f) => f.total)).toEqual(["1210.00", "605.00"]);
    expect(facturas?.otrosCargos).toBe("50.00");
    expect(facturas?.aPagar).toBe("1365.00");
    expect(
      sumaDe([...(facturas?.facturas.map((f) => f.pendiente) ?? []), facturas?.otrosCargos ?? "0"]),
    ).toBe(sumaDe([facturas?.aPagar ?? "0"]));
    const desglose = valorDe(
      await cuentas.saldoPorSucursalDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    expect(desglose?.saldo).toBe("1245.00");
    expect(sumaDe(desglose?.sucursales.map((s) => s.saldo) ?? [])).toBe(sumaDe(["1245.00"]));
    // Un saldo negativo por sucursal (a favor en esa sucursal) es posible y sale con su signo.
    const ordenadas = (desglose?.sucursales ?? []).map((s) => s.sucursalId);
    expect(
      [...ordenadas].sort((a, b) => (a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)),
    ).toEqual(ordenadas);
    const estado = valorDe(
      await cuentas.estadoDeCuentaDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    expect(estado?.recortado).toBe(false);
    expect(estado?.movimientos.at(-1)?.saldoAcumulado).toBe("1245.00");
    expect(sumaDe(estado?.movimientos.map((x) => x.importe) ?? [])).toBe(sumaDe(["1245.00"]));
  });

  it("«VENCIDA» no bloquea nada y respeta el borde del día de Argentina: a las 23:30 del 20/11 no está vencida; a las 00:30 del 21/11 sí, y se puede pagar, cargar otra y una nota", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-11-20" });
    const leer = async (ahora: string) =>
      valorDe(
        await cuentas.facturasAPagarDelProveedor(en(m, ahora), { proveedorId: m.proveedor }),
      )?.facturas.map((x) => x.vencida);
    expect(await leer("2026-11-21T02:30:00Z")).toEqual([false]); // 23:30 del 20/11 en Argentina
    expect(await leer("2026-11-21T03:30:00Z")).toEqual([true]); // 00:30 del 21/11
    const lista = async (ahora: string) =>
      valorDe(await cuentas.proveedoresConSaldo(en(m, ahora))).proveedores.find(
        (p) => p.proveedorId === m.proveedor,
      );
    expect(await lista("2026-11-21T02:30:00Z")).toMatchObject({ vencidas: 0, vencido: "0.00" });
    expect(await lista("2026-11-21T03:30:00Z")).toMatchObject({
      vencidas: 1,
      vencido: "1210.00",
      aPagar: "1210.00",
    });
    // Vencida no bloquea: se puede pagar a cuenta, registrar otra factura y cargar una nota de débito.
    valorDe(
      await c.casos.declararPagoACuenta(
        en(m, "2026-11-21T03:30:00Z"),
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "200.00" }],
          imputaciones: [{ comprobanteId: f, importe: "200.00" }],
        }) as never,
      ),
    );
    await gastoDe(c, m, "100.00", "121.00", { vencimientoDePago: "2027-12-31" });
    valorDe(
      await c.casos.registrarNotaDeDebito(en(m, "2026-11-21T03:30:00Z"), {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        facturaId: f,
        nota: {
          tipo: "NOTA_DEBITO_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-11-10",
          importes: [{ alicuota: "0", neto: "30.00" }],
          totalSegunNota: "30.00",
        },
      } as never),
    );
    valorDe(await ajustar(m));
    // La vencida primero; después la que vence en 2027; la nota de débito (que no vence) al final.
    expect(await leer("2026-11-21T03:30:00Z")).toEqual([true, false, false]);
    expect(
      valorDe(
        await cuentas.facturasAPagarDelProveedor(en(m, "2026-11-21T03:30:00Z"), {
          proveedorId: m.proveedor,
        }),
      )?.otrosCargos,
    ).toBe("50.00");
  });

  it("LA LISTA: debemos, a favor y cuántas vencidas por proveedor; solo los que tienen algo; orden por saldo, vencidas o nombre; filtro de vencidas; uno dado de baja sigue; nada de otra empresa", async () => {
    const m = await armarMundo(c);
    const b = await otroProveedor(m);
    const d = await otroProveedor(m);
    const sinMovimientos = await otroProveedor(m);
    const ajena = await armarMundo(c);
    await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-10-20" });
    await gastoDe(c, m, "500.00", "605.00", { vencimientoDePago: "2026-10-21" });
    await gastoDe(c, b, "100.00", "121.00", { vencimientoDePago: "2027-12-31" });
    valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: d.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "300.00" }],
      } as never),
    );
    valorDe(await c.clientes.desactivarParte(m.e.gerente, { parteId: d.proveedor }));
    await gastoDe(c, ajena, "100.00", "121.00");
    const hoy = en(m, "2026-11-21T15:00:00Z");
    const lista = valorDe(await cuentas.proveedoresConSaldo(hoy));
    expect(lista.alDia).toBe("2026-11-21");
    expect(lista.incompleta).toBe(false);
    const ids = lista.proveedores.map((p) => p.proveedorId);
    expect(ids).toHaveLength(3);
    expect(ids).toEqual(expect.arrayContaining([m.proveedor, b.proveedor, d.proveedor]));
    expect(ids).not.toContain(sinMovimientos.proveedor);
    expect(ids).not.toContain(ajena.proveedor);
    const por = (id: string) => lista.proveedores.find((p) => p.proveedorId === id);
    expect(por(m.proveedor)).toMatchObject({
      aPagar: "1815.00",
      aFavor: "0.00",
      saldo: "1815.00",
      vencido: "1815.00",
      vencidas: 2,
    });
    expect(por(b.proveedor)).toMatchObject({ aPagar: "121.00", saldo: "121.00", vencidas: 0 });
    expect(por(d.proveedor)).toMatchObject({
      aPagar: "0.00",
      aFavor: "300.00",
      saldo: "-300.00",
      vencidas: 0,
    });
    for (const p of lista.proveedores) {
      expect(sumaDe([p.aPagar])).toBe(sumaDe([p.saldo]) + sumaDe([p.aFavor]));
    }
    const orden = async (o: "SALDO" | "VENCIDAS" | "NOMBRE", soloConVencidas?: boolean) =>
      valorDe(
        await cuentas.proveedoresConSaldo(hoy, { orden: o, soloConVencidas }),
      ).proveedores.map((p) => p.proveedorId);
    expect(await orden("SALDO")).toEqual([m.proveedor, b.proveedor, d.proveedor]);
    expect((await orden("VENCIDAS"))[0]).toBe(m.proveedor);
    const porNombre = lista.proveedores
      .map((p) => ({ id: p.proveedorId, nombre: p.nombre ?? "" }))
      .sort((x, y) => (x.nombre < y.nombre ? -1 : x.nombre > y.nombre ? 1 : 0))
      .map((p) => p.id);
    expect(await orden("NOMBRE")).toEqual(porNombre);
    expect(await orden("SALDO", true)).toEqual([m.proveedor]);
    expect(codigoDe(await cuentas.proveedoresConSaldo(hoy, { orden: "OTRO" as never }))).toBe(
      "ORDEN_INVALIDO",
    );
    // El proveedor dado de baja sigue teniendo cuenta: se ve su estado, su desglose y sus facturas.
    expect(
      valorDe(await cuentas.saldoPorSucursalDelProveedor(hoy, { proveedorId: d.proveedor }))?.saldo,
    ).toBe("-300.00");
  });

  it("EL ESTADO DE CUENTA: cada movimiento con quién, cuándo y su saldo corrido; el ajuste anulado sigue con su motivo y el espejo lo apunta; el rango recorta las líneas pero no el saldo", async () => {
    const m = await armarMundo(c);
    await gastoDe(c, m, "1000.00", "1210.00");
    const ajuste = valorDe(await ajustar(m, { importe: "75.00", motivo: "Cuenta vieja" }));
    valorDe(
      await c.casos.anularAjusteDeSaldo(m.e.administrador, {
        clave: nuevoId(),
        ajusteId: ajuste.ajusteId,
        motivo: "Se cargó mal",
      }),
    );
    const estado = valorDe(
      await cuentas.estadoDeCuentaDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    expect(estado?.total).toBe(3);
    const [cargo, original, espejo] = estado?.movimientos ?? [];
    expect(cargo).toMatchObject({ clase: "CARGO_DE_FACTURA_DE_COMPRA", saldoAcumulado: "1210.00" });
    expect(original).toMatchObject({
      asientoId: ajuste.ajusteId,
      clase: "AJUSTE_DE_SALDO",
      naturaleza: "ORIGINAL",
      importe: "75.00",
      saldoAcumulado: "1285.00",
      detalle: "Cuenta vieja",
      registradoPor: m.e.personaDelGerente,
      anulado: true,
      anula: null,
    });
    expect(cargo).toMatchObject({ anulado: false, anula: null });
    expect(Number.isNaN(Date.parse(original?.registradoEn ?? ""))).toBe(false);
    // La hora de Argentina es el mismo instante tres horas antes, con su desfase.
    expect(Math.floor(Date.parse(original?.registradoEnArgentina ?? "") / 1000)).toBe(
      Math.floor(Date.parse(original?.registradoEn ?? "") / 1000),
    );
    expect(original?.registradoEnArgentina).toMatch(/-03:00$/);
    expect(espejo).toMatchObject({
      clase: "AJUSTE_DE_SALDO",
      naturaleza: "ANULACION",
      importe: "-75.00",
      saldoAcumulado: "1210.00",
      detalle: "Se cargó mal",
      registradoPor: m.e.administrador.personaId,
      // La marca «anulado» va solo en el original; el registro que anula identifica a quién anula.
      anulado: false,
      anula: {
        asientoId: ajuste.ajusteId,
        clase: "AJUSTE_DE_SALDO",
        importe: "75.00",
        registradoEn: original?.registradoEn,
        registradoEnArgentina: original?.registradoEnArgentina,
      },
    });
    // El rango recorta las líneas, no el saldo corrido.
    const hoy = new Date().toISOString().slice(0, 10);
    const recortado = valorDe(
      await cuentas.estadoDeCuentaDelProveedor(m.e.gerente, {
        proveedorId: m.proveedor,
        desde: "2999-01-01",
      }),
    );
    expect(recortado?.movimientos).toEqual([]);
    const desdeHoy = valorDe(
      await cuentas.estadoDeCuentaDelProveedor(m.e.gerente, {
        proveedorId: m.proveedor,
        desde: hoy,
        hasta: hoy,
      }),
    );
    expect(desdeHoy?.movimientos.at(-1)?.saldoAcumulado ?? "1210.00").toBe("1210.00");
    for (const fecha of ["2026-13-01", "mañana", "2026-2-3"]) {
      expect(
        codigoDe(
          await cuentas.estadoDeCuentaDelProveedor(m.e.gerente, {
            proveedorId: m.proveedor,
            desde: fecha,
          }),
        ),
      ).toBe("FECHA_INVALIDA");
    }
  });

  it("AUTORIZACIÓN Y AISLAMIENTO: el operador y el gerente de una sola sucursal se rechazan antes de leer; un proveedor de otra empresa, que no existe o que no es proveedor es null", async () => {
    const m = await armarMundo(c);
    const ajena = await armarMundo(c);
    await gastoDe(c, m, "1000.00", "1210.00");
    const cliente = valorDe(
      await c.clientes.crearParte(m.e.gerente, {
        idempotencia: nuevoId(),
        naturaleza: "JURIDICA",
        nombre: "Cliente sin rol de proveedor",
        roles: ["CUSTOMER"],
      }),
    );
    type Lectura = () => Promise<Parameters<typeof codigoDe>[0]>;
    const pedidos = (quien: typeof m.e.gerente, proveedorId = m.proveedor): readonly Lectura[] => [
      () => cuentas.proveedoresConSaldo(quien),
      () => cuentas.estadoDeCuentaDelProveedor(quien, { proveedorId }),
      () => cuentas.facturasAPagarDelProveedor(quien, { proveedorId }),
      () => cuentas.saldoPorSucursalDelProveedor(quien, { proveedorId }),
    ];
    // El operador (aun con un proveedor que no existe) recibe lo mismo: sin permiso, antes de leer.
    for (const leer of pedidos(m.e.operador, nuevoId()))
      expect(codigoDe(await leer())).toBe("SIN_PERMISO");
    for (const leer of pedidos(m.e.operador)) expect(codigoDe(await leer())).toBe("SIN_PERMISO");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      for (const leer of pedidos(m.e.administrador)) {
        expect(codigoDe(await leer())).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      }
    } finally {
      c.alcances.delete(persona);
    }
    for (const leer of pedidos(m.e.administrador).slice(1)) {
      const r = await leer();
      expect(r.ok).toBe(true);
    }
    for (const otro of [ajena.proveedor, nuevoId(), cliente.parteId]) {
      for (const leer of pedidos(m.e.gerente, otro).slice(1)) {
        expect(valorDe(await leer())).toBeNull();
      }
    }
    const propia = valorDe(await cuentas.proveedoresConSaldo(m.e.gerente));
    expect(propia.proveedores.map((p) => p.proveedorId)).toEqual([m.proveedor]);
    expect(
      codigoDe(await cuentas.estadoDeCuentaDelProveedor(m.e.gerente, { proveedorId: "x" })),
    ).toBe("IDENTIFICADOR_INVALIDO");
  });
});
