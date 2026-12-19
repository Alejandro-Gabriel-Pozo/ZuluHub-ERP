import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCompensacion } from "../../src/composicion/compensacion";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  anularAsientoEnTx,
  registrarAsientoEnTx,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ok } from "../../src/primitivas/resultado/resultado";
import { ARS } from "../../src/primitivas/dinero/moneda";
import type { Transacciones } from "../../src/puertos/transacciones";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  montarVentas,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * C (DEC-CCL-023; dueño, 18/12/2026; migración 0211): la compensación entre las dos cuentas de una misma parte (cliente y proveedor), factura contra factura, total o parcial, con una base real y por la composición.
 * Cubre: la compensación total y la parcial con varias facturas por lado, la IDEMPOTENCIA (la misma clave en serie y a la vez; otro contenido con la misma clave se rechaza), la CONCURRENCIA (dos compensaciones a la vez
 * sobre la misma factura que juntas pasan lo pendiente: una falla y no deja nada a medias), la ATOMICIDAD (si falla el segundo lado no queda el primero), que los dos lados cuadren, las facturas de otra parte, de otro lado o
 * de otra empresa, el permiso, la anulación (los dos espejos, repetible, y una sola vez), las cerraduras de la base (una factura compensada no se anula antes que su compensación; una compensación no se anula de un solo
 * lado; la fila no puede citar asientos que no son los suyos) y la reversión. NO corre sin Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const pesos = (monto: string) => ({ moneda: "ARS", monto });
const ars = (t: string) => importeDesdeTexto(ARS, t);

describe.skipIf(base === null)("cuenta corriente: compensar las cuentas de una parte (C)", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let casos: ReturnType<typeof crearCompensacion>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    otra = await m.escenario();
    casos = crearCompensacion({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    });
  });
  afterAll(async () => {
    if (base === null) return;
    await m.cerrar();
  });

  /** Una parte que es cliente Y proveedor (EPEN). */
  const parte = async (de: EscenarioDeVentas = e): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, de.empresa, `Parte ${sufijoUnico()}`, cuitUnico(), de.gerente.personaId],
    );
    for (const rol of ["CUSTOMER", "PROVEEDOR"]) {
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, $3, true)",
        [de.empresa, id, rol],
      );
    }
    return id;
  };
  /** Un cargo del libro de `importe` pesos: lo que la parte le debe a la empresa (A_COBRAR) o lo que la empresa le debe a ella (A_PAGAR). */
  const cargo = async (
    parteId: string,
    lado: "A_COBRAR" | "A_PAGAR",
    importe: string,
    de: EscenarioDeVentas = e,
    sucursal: string = de.sucursal,
  ): Promise<string> => {
    const r = await m.entorno.ejecutar({ contexto: de.gerente }, async (tx) =>
      registrarAsientoEnTx(tx as unknown as TxDeApp, de.gerente, {
        parteId,
        sentido: lado,
        clase: lado === "A_COBRAR" ? "CARGO_DE_VENTA_A_CUENTA" : "CARGO_DE_FACTURA_DE_COMPRA",
        importe: ars(importe),
        origen: { tipo: "pruebas.cargo", id: randomUUID(), orden: 1 },
        venceEl: null,
        clave: randomUUID(),
        hechoEn: de.gerente.ahora,
        distribucion: [{ centroDeCosto: sucursal, importe: ars(importe) }],
      }),
    );
    if (!r.ok) throw new Error(`no se pudo cargar: ${JSON.stringify(r.error)}`);
    return r.valor.asientoId;
  };
  const pendiente = async (asientoId: string): Promise<string> =>
    (
      await m.filas<{ p: string }>(
        "select (tope - importe_imputado)::text as p from saldo_de_asiento where asiento_id = $1",
        [asientoId],
      )
    )[0]?.p as string;
  const pedido = (
    parteId: string,
    aCobrar: ReadonlyArray<readonly [string, string]>,
    aPagar: ReadonlyArray<readonly [string, string]>,
    o: Partial<{ clave: string; importe: string; referencia: string | null }> = {},
  ) => ({
    claveDeIdempotencia: o.clave ?? randomUUID(),
    parteId,
    importe: pesos(o.importe ?? aCobrar.reduce((s, [, i]) => s + Number(i), 0).toFixed(2)),
    referencia: o.referencia === undefined ? null : o.referencia,
    aCobrar: aCobrar.map(([cargoId, importe]) => ({ cargoId, importe: pesos(importe) })),
    aPagar: aPagar.map(([cargoId, importe]) => ({ cargoId, importe: pesos(importe) })),
  });
  const compensar = (ped: ReturnType<typeof pedido>, contexto: ContextoOperativo = e.gerente) =>
    casos.compensarCuentas(contexto, ped);
  const resultado = (r: { ok: boolean }) =>
    r.ok ? "ok" : (r as unknown as { error: unknown }).error;
  const contar = (tabla: string, de: EscenarioDeVentas = e, donde = "true") =>
    m.contar(`select count(*) as n from ${tabla} where empresa_id = $1 and ${donde}`, [de.empresa]);

  it("compensa una factura contra otra por el total: dos asientos COMPENSACION, imputados, y las dos facturas quedan saldadas", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar = await cargo(p, "A_PAGAR", "1000.00");
    const clave = randomUUID();
    const r = await compensar(
      pedido(p, [[cobrar, "1000.00"]], [[pagar, "1000.00"]], { clave, referencia: "Acta 12/2026" }),
    );
    expect(resultado(r)).toBe("ok");
    expect(await pendiente(cobrar)).toBe("0.00");
    expect(await pendiente(pagar)).toBe("0.00");
    const asientos = await m.filas<{ sentido: string; importe: string; origen_orden: number }>(
      "select sentido, importe::text, origen_orden from asiento_de_saldo where empresa_id = $1 and clase = 'COMPENSACION' and parte_id = $2 order by origen_orden",
      [e.empresa, p],
    );
    expect(asientos).toEqual([
      { sentido: "A_COBRAR", importe: "-1000.00", origen_orden: 1 },
      { sentido: "A_PAGAR", importe: "-1000.00", origen_orden: 2 },
    ]);
    const filas = await m.filas<{ referencia: string; importe: string }>(
      "select referencia, importe::text from compensacion_de_saldo where empresa_id = $1 and clave = $2",
      [e.empresa, clave],
    );
    expect(filas).toEqual([{ referencia: "Acta 12/2026", importe: "1000.00" }]);
    expect(
      await contar(
        "auditoria_empresa",
        e,
        "accion = 'cuenta_corriente.compensacion_registrada' and entidad_id = '" + clave + "'",
      ),
    ).toBe(1);
  });

  it("parcial y con varias facturas por lado: baja lo pendiente de cada una por lo elegido y deja el resto abierto", async () => {
    const p = await parte();
    const c1 = await cargo(p, "A_COBRAR", "1000.00");
    const c2 = await cargo(p, "A_COBRAR", "500.00");
    const g1 = await cargo(p, "A_PAGAR", "1500.00");
    const r = await compensar(
      pedido(
        p,
        [
          [c1, "600.00"],
          [c2, "400.00"],
        ],
        [[g1, "1000.00"]],
      ),
    );
    expect(resultado(r)).toBe("ok");
    expect(await pendiente(c1)).toBe("400.00");
    expect(await pendiente(c2)).toBe("100.00");
    expect(await pendiente(g1)).toBe("500.00");
  });

  it("IDEMPOTENCIA: la misma compensación dos veces deja un asiento por lado, sus imputaciones y una sola fila", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "700.00");
    const pagar = await cargo(p, "A_PAGAR", "700.00");
    const ped = pedido(p, [[cobrar, "700.00"]], [[pagar, "700.00"]]);
    const primera = await compensar(ped);
    const segunda = await compensar(ped);
    expect(primera.ok && primera.valor.yaExistia).toBe(false);
    expect(segunda.ok && segunda.valor.yaExistia).toBe(true);
    expect(
      await contar("asiento_de_saldo", e, `clase = 'COMPENSACION' and parte_id = '${p}'`),
    ).toBe(2);
    expect(await contar("compensacion_de_saldo", e, `parte_id = '${p}'`)).toBe(1);
    expect(await contar("imputacion_de_saldo", e, `parte_id = '${p}' and importe > 0`)).toBe(2);
    expect(await pendiente(cobrar)).toBe("0.00");
  });

  it("la misma clave con otro contenido se rechaza (CLAVE_REUTILIZADA) y no escribe nada", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "700.00");
    const pagar = await cargo(p, "A_PAGAR", "700.00");
    const clave = randomUUID();
    expect(
      resultado(await compensar(pedido(p, [[cobrar, "300.00"]], [[pagar, "300.00"]], { clave }))),
    ).toBe("ok");
    expect(
      resultado(await compensar(pedido(p, [[cobrar, "400.00"]], [[pagar, "400.00"]], { clave }))),
    ).toBe("CLAVE_REUTILIZADA");
    expect(await pendiente(cobrar)).toBe("400.00");
  });

  it("CONCURRENCIA: el mismo pedido a la vez deja una sola compensación y los dos ven ok", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "900.00");
    const pagar = await cargo(p, "A_PAGAR", "900.00");
    const ped = pedido(p, [[cobrar, "900.00"]], [[pagar, "900.00"]]);
    const [a, b] = await Promise.all([compensar(ped), compensar(ped)]);
    expect(a.ok && b.ok).toBe(true);
    expect(await contar("compensacion_de_saldo", e, `parte_id = '${p}'`)).toBe(1);
    expect(
      await contar("asiento_de_saldo", e, `clase = 'COMPENSACION' and parte_id = '${p}'`),
    ).toBe(2);
    expect(await pendiente(cobrar)).toBe("0.00");
  });

  it("CONCURRENCIA: dos compensaciones distintas sobre la misma factura que juntas pasan lo pendiente: una gana, la otra falla y no deja nada a medias", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar1 = await cargo(p, "A_PAGAR", "700.00");
    const pagar2 = await cargo(p, "A_PAGAR", "700.00");
    const [a, b] = await Promise.all([
      compensar(pedido(p, [[cobrar, "700.00"]], [[pagar1, "700.00"]])),
      compensar(pedido(p, [[cobrar, "700.00"]], [[pagar2, "700.00"]])),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await pendiente(cobrar)).toBe("300.00");
    expect(await contar("compensacion_de_saldo", e, `parte_id = '${p}'`)).toBe(1);
    expect(
      await contar("asiento_de_saldo", e, `clase = 'COMPENSACION' and parte_id = '${p}'`),
    ).toBe(2);
    const pagadas = [await pendiente(pagar1), await pendiente(pagar2)].sort();
    expect(pagadas).toEqual(["0.00", "700.00"]);
  });

  it("ATOMICIDAD: si el segundo lado no alcanza, no queda ni el primero", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar = await cargo(p, "A_PAGAR", "500.00");
    const r = await compensar(pedido(p, [[cobrar, "1000.00"]], [[pagar, "1000.00"]]));
    expect(r.ok).toBe(false);
    expect(await pendiente(cobrar)).toBe("1000.00");
    expect(await pendiente(pagar)).toBe("500.00");
    expect(
      await contar("asiento_de_saldo", e, `clase = 'COMPENSACION' and parte_id = '${p}'`),
    ).toBe(0);
    expect(await contar("compensacion_de_saldo", e, `parte_id = '${p}'`)).toBe(0);
  });

  it("los dos lados tienen que sumar el importe: de otro modo se rechaza sin escribir", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar = await cargo(p, "A_PAGAR", "1000.00");
    expect(
      resultado(
        await compensar(
          pedido(p, [[cobrar, "1000.00"]], [[pagar, "999.99"]], { importe: "1000.00" }),
        ),
      ),
    ).toBe("LADOS_DESIGUALES");
    expect(
      resultado(await compensar(pedido(p, [], [[pagar, "10.00"]], { importe: "10.00" }))),
    ).toBe("LINEAS_INVALIDAS");
    expect(
      await contar("asiento_de_saldo", e, `clase = 'COMPENSACION' and parte_id = '${p}'`),
    ).toBe(0);
  });

  it("una factura de otra parte, del otro lado, inexistente o de otra empresa no se compensa", async () => {
    const p = await parte();
    const q = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "100.00");
    const pagar = await cargo(p, "A_PAGAR", "100.00");
    const deQ = await cargo(q, "A_COBRAR", "100.00");
    const ajena = await cargo(await parte(otra), "A_COBRAR", "100.00", otra);
    expect(resultado(await compensar(pedido(p, [[deQ, "100.00"]], [[pagar, "100.00"]])))).toBe(
      "PARTES_DISTINTAS",
    );
    expect(resultado(await compensar(pedido(p, [[pagar, "100.00"]], [[pagar, "100.00"]])))).toBe(
      "CARGO_NO_ENCONTRADO",
    );
    expect(
      resultado(await compensar(pedido(p, [[randomUUID(), "100.00"]], [[pagar, "100.00"]]))),
    ).toBe("CARGO_NO_ENCONTRADO");
    expect(resultado(await compensar(pedido(p, [[ajena, "100.00"]], [[pagar, "100.00"]])))).toBe(
      "CARGO_NO_ENCONTRADO",
    );
    expect(await pendiente(cobrar)).toBe("100.00");
    expect(await contar("asiento_de_saldo", e, `clase = 'COMPENSACION'`)).toBe(
      await contar("asiento_de_saldo", e, `clase = 'COMPENSACION' and anula_a is null`),
    );
  });

  it("la referencia usa solo los caracteres permitidos", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "100.00");
    const pagar = await cargo(p, "A_PAGAR", "100.00");
    expect(
      resultado(
        await compensar(
          pedido(p, [[cobrar, "100.00"]], [[pagar, "100.00"]], { referencia: "<script>" }),
        ),
      ),
    ).toBe("REFERENCIA_INVALIDA");
    expect(await pendiente(cobrar)).toBe("100.00");
  });

  it("PERMISOS: un operador no compensa y no se escribe nada", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "100.00");
    const pagar = await cargo(p, "A_PAGAR", "100.00");
    const r = await compensar(pedido(p, [[cobrar, "100.00"]], [[pagar, "100.00"]]), e.operador);
    expect(resultado(r)).toBe("SIN_PERMISO");
    expect(await pendiente(cobrar)).toBe("100.00");
    const admin = await compensar(
      pedido(p, [[cobrar, "100.00"]], [[pagar, "100.00"]]),
      e.administrador,
    );
    expect(resultado(admin)).toBe("ok");
  });

  it("ANULAR: los dos espejos vuelven abiertas las facturas; repetir con la misma clave no escribe y otra clave dice que ya estaba anulada", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "800.00");
    const pagar = await cargo(p, "A_PAGAR", "800.00");
    const clave = randomUUID();
    expect(
      resultado(await compensar(pedido(p, [[cobrar, "800.00"]], [[pagar, "800.00"]], { clave }))),
    ).toBe("ok");
    const anulacion = randomUUID();
    const entrada = {
      claveDeIdempotencia: anulacion,
      compensacionId: clave,
      motivo: "Error de carga",
    };
    const primera = await casos.anularCompensacion(e.gerente, entrada);
    const repetida = await casos.anularCompensacion(e.gerente, entrada);
    expect(primera.ok && primera.valor.yaExistia).toBe(false);
    expect(repetida.ok && repetida.valor.yaExistia).toBe(true);
    expect(await pendiente(cobrar)).toBe("800.00");
    expect(await pendiente(pagar)).toBe("800.00");
    expect(
      await contar(
        "asiento_de_saldo",
        e,
        `clase = 'COMPENSACION' and parte_id = '${p}' and anula_a is not null`,
      ),
    ).toBe(2);
    const otraVez = await casos.anularCompensacion(e.gerente, {
      ...entrada,
      claveDeIdempotencia: randomUUID(),
    });
    expect(resultado(otraVez)).toBe("ASIENTO_YA_ANULADO");
    expect(
      resultado(
        await casos.anularCompensacion(e.gerente, { ...entrada, compensacionId: randomUUID() }),
      ),
    ).toBe("COMPENSACION_NO_ENCONTRADA");
    expect(resultado(await casos.anularCompensacion(e.operador, entrada))).toBe("SIN_PERMISO");
  });

  it("ANULAR respeta el alcance de sucursal: con alcance parcial se rechaza sin dejar nada a medias; con alcance completo, anula", async () => {
    // Un actor con alcance PARCIAL: las mismas transacciones, pero `sucursalesDelActor` dice que solo opera en la sucursal principal (la base no tiene hoy un rol que compense y no opere en todas).
    const solo = [e.sucursal];
    const conAlcanceParcial = crearCompensacion({
      transacciones: {
        ejecutar: (configuracion: never, trabajo: (tx: TxDeApp) => never) =>
          m.entorno.ejecutar(configuracion, (tx) =>
            trabajo({
              ...(tx as unknown as TxDeApp),
              autorizacion: {
                ...(tx as unknown as TxDeApp).autorizacion,
                sucursalesDelActor: () => Promise.resolve(solo),
              },
            }),
          ),
      } as unknown as Transacciones<TxDeApp>,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    });
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "500.00");
    const pagar = await cargo(p, "A_PAGAR", "500.00", e, e.otraSucursal);
    const clave = randomUUID();
    expect(
      resultado(await compensar(pedido(p, [[cobrar, "500.00"]], [[pagar, "500.00"]], { clave }))),
    ).toBe("ok");
    // Compensar ya lo exigía: con ese alcance no se ve la otra sucursal.
    expect(
      resultado(
        await conAlcanceParcial.compensarCuentas(
          e.gerente,
          pedido(p, [[cobrar, "100.00"]], [[pagar, "100.00"]]),
        ),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    const entrada = {
      claveDeIdempotencia: randomUUID(),
      compensacionId: clave,
      motivo: "Se anula",
    };
    expect(resultado(await conAlcanceParcial.anularCompensacion(e.gerente, entrada))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(await pendiente(cobrar)).toBe("0.00");
    expect(await pendiente(pagar)).toBe("0.00");
    expect(
      await contar(
        "asiento_de_saldo",
        e,
        `clase = 'COMPENSACION' and parte_id = '${p}' and anula_a is not null`,
      ),
    ).toBe(0);
    expect(resultado(await casos.anularCompensacion(e.gerente, entrada))).toBe("ok");
    expect(await pendiente(cobrar)).toBe("500.00");
    expect(await pendiente(pagar)).toBe("500.00");
  });

  it("después de anular, las mismas facturas se pueden volver a compensar (con otra clave)", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "300.00");
    const pagar = await cargo(p, "A_PAGAR", "300.00");
    const clave = randomUUID();
    await compensar(pedido(p, [[cobrar, "300.00"]], [[pagar, "300.00"]], { clave }));
    await casos.anularCompensacion(e.gerente, {
      claveDeIdempotencia: randomUUID(),
      compensacionId: clave,
      motivo: "Se carga de nuevo",
    });
    expect(resultado(await compensar(pedido(p, [[cobrar, "300.00"]], [[pagar, "300.00"]])))).toBe(
      "ok",
    );
    expect(await pendiente(cobrar)).toBe("0.00");
  });

  it("CERRADURA: una factura compensada no se anula antes que su compensación", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "400.00");
    const pagar = await cargo(p, "A_PAGAR", "400.00");
    expect(resultado(await compensar(pedido(p, [[cobrar, "400.00"]], [[pagar, "400.00"]])))).toBe(
      "ok",
    );
    const r = await m.entorno.ejecutar({ contexto: e.gerente }, (tx) =>
      anularAsientoEnTx(tx as unknown as TxDeApp, e.gerente, {
        asientoId: cobrar,
        detalle: "Se anula la factura",
        clave: randomUUID(),
      }),
    );
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain("compensacion_no_se_deshace_suelta");
    expect(await pendiente(cobrar)).toBe("0.00");
  });

  it("CERRADURA: una compensación no se anula de un solo lado", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "400.00");
    const pagar = await cargo(p, "A_PAGAR", "400.00");
    const clave = randomUUID();
    expect(
      resultado(await compensar(pedido(p, [[cobrar, "400.00"]], [[pagar, "400.00"]], { clave }))),
    ).toBe("ok");
    const [lado] = await m.filas<{ id: string }>(
      "select asiento_a_cobrar_id as id from compensacion_de_saldo where empresa_id = $1 and clave = $2",
      [e.empresa, clave],
    );
    const r = await m.entorno.ejecutar({ contexto: e.gerente }, (tx) =>
      anularAsientoEnTx(tx as unknown as TxDeApp, e.gerente, {
        asientoId: lado?.id as string,
        detalle: "Solo un lado",
        clave: randomUUID(),
      }),
    );
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain("compensacion_se_anula_entera");
    expect(await pendiente(cobrar)).toBe("0.00");
    expect(
      await contar(
        "asiento_de_saldo",
        e,
        `clase = 'COMPENSACION' and parte_id = '${p}' and anula_a is not null`,
      ),
    ).toBe(0);
  });

  it("CERRADURA: la fila de la compensación no puede citar asientos que no son los suyos", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "100.00");
    const pagar = await cargo(p, "A_PAGAR", "100.00");
    const r = await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) => {
      await (tx as unknown as TxDeApp).compensaciones.insertar({
        empresa: e.gerente.empresaId,
        clave: randomUUID(),
        parteId: p,
        importe: ars("100.00"),
        referencia: null,
        huella: "a".repeat(64),
        asientoACobrarId: cobrar,
        asientoAPagarId: pagar,
        registradaPor: e.gerente.personaId as never,
        registradaEn: e.gerente.ahora,
      });
      return ok(null);
    });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain("compensacion_asiento_valido");
  });

  it("la reversión 0211 frena si hay compensaciones", async () => {
    const texto = await readFile(
      join(
        import.meta.dirname,
        "../../migraciones/reversiones/0211_revertir_compensacion_entre_cuentas.sql",
      ),
      "utf8",
    );
    const intento = await m.dueno.query(texto).then(
      () => "revirtio",
      (error: { code?: string }) => error.code ?? "?",
    );
    expect(intento).toBe("55000");
    expect(await contar("compensacion_de_saldo")).toBeGreaterThan(0);
  });
});
