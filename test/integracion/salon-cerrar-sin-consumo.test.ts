import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import { verLasCerradasSinConsumo } from "../../src/composicion/cerradas-sin-consumo-web";
import type { Transacciones } from "../../src/puertos/transacciones";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_STOCK,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
} from "./ventas-apoyo";

/**
 * DEC-SAL-021 y migración 0249: «Cerrar cuenta sin consumo», contra la base real. Permiso propio, sucursal y empresa; registra lo que no se cobró y avisa a cocina lo enviado; mueve stock solo si se dice que se perdió; libera la mesa si era
 * la última; repetirlo o dos personas a la vez dejan un registro; contra agregar o cobrar pasa una sola; la base no deja registrar una cuenta abierta, cobrada o por otro importe.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

/** Las sentencias sueltas de un guion SQL, como las separa psql: por `;`, sin cortar dentro de un bloque `$$…$$` y sin las líneas de comentario. */
const sentenciasDe = (sql: string): readonly string[] =>
  sql
    .replace(/^\s*--.*$/gm, "")
    .split(/(\$\$[\s\S]*?\$\$|;)/)
    .reduce<string[]>(
      (partes, trozo) =>
        trozo === ";"
          ? [...partes, ""]
          : [...partes.slice(0, -1), `${partes.at(-1) ?? ""}${trozo}`],
      [""],
    )
    .filter((sentencia) => sentencia.trim() !== "");

describe.skipIf(base === null)("salón: cerrar una cuenta sin consumo", () => {
  let m: MundoDeSalon;
  let stock: CasosDeUsoDeStock;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { stock: true });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const deposito = await depositoDeBase(m.dueno, e, { deVenta: true });
    const gaseosa = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: gaseosa.producto,
      precio: "100",
      desde: "2026-01-01T00:00:00Z",
    });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: deposito,
        motivo: "COMPRA",
        renglones: [{ productoId: gaseosa.producto, cantidad: "10", unidadId: "UNIDAD" }],
      }),
    );
    return { e, caja, deposito, gaseosa };
  };
  type Mundo = Awaited<ReturnType<typeof mundo>>;

  /** Una mesa con `n` gaseosas enviadas, cada una en su línea. */
  const mesa = async ({ e, gaseosa }: Mundo, n: number) => {
    const numero = ++proxima;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((numero - 1) % 7) * 2,
        fila: 1,
      }),
    );
    const cuenta = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineas: string[] = [];
    for (let i = 0; i < n; i++) {
      const lineaId = nuevoId();
      lineas.push(lineaId);
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId: cuenta,
          lineaId,
          productoId: gaseosa.producto,
          opcionIds: [],
          cantidad: "1",
        }),
      );
    }
    if (n > 0) {
      valorDe(
        await m.salon.enviarACocina(e.gerente, {
          envioId: nuevoId(),
          cuentaId: cuenta,
          claveIdempotencia: nuevaClave(),
        }),
      );
    }
    return { cuenta, lineas };
  };
  const vigentes = async (cuenta: string) =>
    (
      await m.filas<{ id: string }>(
        "select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE' order by posicion",
        [cuenta],
      )
    ).map((l) => l.id);
  const cerrar = async (
    { e }: Mundo,
    cuentaId: string,
    lineasVistas?: readonly string[],
    contexto = e.gerente,
    destino: string | undefined = "VOLVIO_O_NO_SE_PREPARO",
  ) =>
    m.salon.cerrarSinConsumo(contexto, {
      cuentaId,
      destino,
      motivo: "se fueron sin comer",
      lineasVistas: lineasVistas ?? (await vigentes(cuentaId)),
      sucursalDeTrabajo: e.sucursal,
    });
  const registros = (cuentaId: string) =>
    m.filas<{ importe: string; motivo: string }>(
      "select importe::text as importe, motivo from cuenta_cerrada_sin_consumo where cuenta_id = $1",
      [cuentaId],
    );
  const estado = async (cuentaId: string) =>
    (
      await m.filas<{ estado: string }>("select estado from cuenta_consumo where id = $1", [
        cuentaId,
      ])
    )[0]?.estado;
  const cobrar = async ({ e, caja }: Mundo, cuentaId: string) =>
    valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId,
        ejemplarId: nuevoId(),
        totalEsperado: monto("100.00"),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto("100.00"),
            },
          ],
        },
      }),
    );

  const dividir = async (w: Mundo, cuenta: string, lineas: readonly string[]) =>
    valorDe(
      await m.salon.dividirCuenta(w.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: cuenta,
        partes: 2,
        asignaciones: lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i === 0 ? 1 : 2,
        })),
        sucursalDeTrabajo: w.e.sucursal,
      }),
    ).cuentas.map((c) => c.cuentaId) as [string, string];

  it("mesa sin dividir: registra lo que no se cobró, avisa lo enviado, anula la cuenta, no mueve stock y la mesa queda libre", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    const sinEnviar = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(w.e.gerente, {
        cuentaId: a.cuenta,
        lineaId: sinEnviar,
        productoId: w.gaseosa.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    const r = valorDe(await cerrar(w, a.cuenta));
    expect(r.yaExistia).toBe(false);
    expect(r.avisos).toHaveLength(2);
    expect(await estado(a.cuenta)).toBe("ANULADA");
    expect(await vigentes(a.cuenta)).toEqual([]);
    expect(await registros(a.cuenta)).toEqual([
      { importe: "300.00", motivo: "se fueron sin comer" },
    ]);
    expect(await existenciaDe(m.dueno, w.deposito, w.gaseosa.articulo)).toBe("10.0000");
    expect(
      await m.contar(
        "select count(*) as n from auditoria_empresa where accion = 'CUENTA_CERRADA_SIN_CONSUMO' and entidad_id = $1",
        [a.cuenta],
      ),
    ).toBe(1);
    expect(
      await m.contar(
        "select count(*) as n from cuenta_consumo where empresa_id = $1 and estado = 'ABIERTA'",
        [w.e.empresa],
      ),
    ).toBe(0);
  });

  const perder = (w: Mundo, cuenta: string, lineas: readonly string[]) =>
    cerrar(w, cuenta, lineas, w.e.gerente, "SE_PERDIO");

  it("con lo enviado hay que decir qué pasó: sin respuesta (o con otra cosa) no se cierra, no se avisa y no se mueve stock", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    for (const destino of [undefined, "CUALQUIERA"]) {
      expect(
        await m.salon.cerrarSinConsumo(w.e.gerente, {
          cuentaId: a.cuenta,
          motivo: "se fueron",
          lineasVistas: a.lineas,
          sucursalDeTrabajo: w.e.sucursal,
          destino,
        }),
      ).toEqual({ ok: false, error: "CUENTA_CAMBIO" });
    }
    expect(await estado(a.cuenta)).toBe("ABIERTA");
    expect(await vigentes(a.cuenta)).toEqual(a.lineas);
    expect(await registros(a.cuenta)).toEqual([]);
    expect(await existenciaDe(m.dueno, w.deposito, w.gaseosa.articulo)).toBe("10.0000");
  });

  it("lo que se perdió se descuenta del stock una sola vez, aunque lleguen dos cierres a la vez y otro después", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    const r = await Promise.all([perder(w, a.cuenta, a.lineas), perder(w, a.cuenta, a.lineas)]);
    expect(r.filter((x) => x.ok && !x.valor.yaExistia)).toHaveLength(1);
    expect(valorDe(await perder(w, a.cuenta, a.lineas)).yaExistia).toBe(true);
    expect(await existenciaDe(m.dueno, w.deposito, w.gaseosa.articulo)).toBe("8.0000");
  });

  it("con solo el permiso de cerrar sin consumo también descuenta lo perdido: es la única acción que se pide", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const delegado = await personaConRolPropio(m.dueno, {
      empresa: w.e.empresa,
      sucursal: w.e.sucursal,
      acciones: ["salon.cerrar_sin_consumo"],
      ahora: w.e.gerente.ahora,
    });
    expect((await cerrar(w, a.cuenta, a.lineas, delegado, "SE_PERDIO")).ok).toBe(true);
    expect(await existenciaDe(m.dueno, w.deposito, w.gaseosa.articulo)).toBe("9.0000");
  });

  it("sin nada enviado no se pregunta nada y el stock no se mueve", async () => {
    const w = await mundo();
    const a = await mesa(w, 0);
    const linea = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(w.e.gerente, {
        cuentaId: a.cuenta,
        lineaId: linea,
        productoId: w.gaseosa.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    expect(
      (
        await m.salon.cerrarSinConsumo(w.e.gerente, {
          cuentaId: a.cuenta,
          motivo: "se fueron",
          lineasVistas: [linea],
          sucursalDeTrabajo: w.e.sucursal,
        })
      ).ok,
    ).toBe(true);
    expect(await existenciaDe(m.dueno, w.deposito, w.gaseosa.articulo)).toBe("10.0000");
  });

  it("repetir cerrarSinConsumo devuelve yaExistia: un registro, un aviso por plato enviado y la cuenta anulada una vez", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    const primero = valorDe(await cerrar(w, a.cuenta, a.lineas));
    const otra = valorDe(await cerrar(w, a.cuenta, a.lineas));
    expect(otra.yaExistia).toBe(true);
    expect(primero.avisos).toHaveLength(2);
    expect(otra.avisos).toEqual([]);
    expect(await registros(a.cuenta)).toHaveLength(1);
    expect(
      await m.contar("select count(*) as n from aviso_de_anulacion where cuenta_id = $1", [
        a.cuenta,
      ]),
    ).toBe(2);
  });

  it("mesa dividida: cierra la cuenta de un solo plato; la otra sigue; al cerrar la última, la mesa queda libre", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    const [uno, dos] = await dividir(w, a.cuenta, a.lineas);
    valorDe(await cerrar(w, uno));
    expect(await estado(uno)).toBe("ANULADA");
    expect(await estado(dos)).toBe("ABIERTA");
    expect(await estado(a.cuenta)).toBe("ABIERTA");
    valorDe(await cerrar(w, dos));
    expect(await estado(a.cuenta)).toBe("ANULADA");
    // Y la cuenta madre (la reserva) no se cierra por sí sola.
    expect((await cerrar(w, a.cuenta, [])).ok).toBe(false);
  });

  it("sin el permiso, desde otra sucursal o desde otra empresa no se cierra nada", async () => {
    const w = await mundo();
    const otraEmpresa = await mundo();
    const a = await mesa(w, 1);
    expect((await cerrar(w, a.cuenta, a.lineas, w.e.operador)).ok).toBe(false);
    expect((await cerrar(w, a.cuenta, a.lineas, otraEmpresa.e.gerente)).ok).toBe(false);
    expect(
      await m.salon.cerrarSinConsumo(w.e.gerente, {
        cuentaId: a.cuenta,
        motivo: "otra sucursal",
        lineasVistas: a.lineas,
        sucursalDeTrabajo: nuevoId(),
      }),
    ).toEqual({ ok: false, error: "CUENTA_NO_ENCONTRADA" });
    expect(await estado(a.cuenta)).toBe("ABIERTA");
    expect(await registros(a.cuenta)).toEqual([]);
  });

  it("una cuenta cobrada se rechaza; con platos distintos de los que se vieron o sin motivo, tampoco se cierra", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    expect(await cerrar(w, a.cuenta, [])).toEqual({ ok: false, error: "CUENTA_CAMBIO" });
    expect(
      await m.salon.cerrarSinConsumo(w.e.gerente, {
        cuentaId: a.cuenta,
        motivo: "   ",
        lineasVistas: a.lineas,
        sucursalDeTrabajo: w.e.sucursal,
      }),
    ).toEqual({ ok: false, error: "MOTIVO_OBLIGATORIO" });
    expect(await registros(a.cuenta)).toEqual([]);
    await cobrar(w, a.cuenta);
    expect(await cerrar(w, a.cuenta, a.lineas)).toEqual({ ok: false, error: "CUENTA_CERRADA" });
    expect(await registros(a.cuenta)).toEqual([]);
  });

  it("dos personas cierran a la vez: queda un solo registro y un aviso por plato", async () => {
    const w = await mundo();
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const a = await mesa(w, 1);
      const r = await Promise.all([cerrar(w, a.cuenta, a.lineas), cerrar(w, a.cuenta, a.lineas)]);
      expect(r.filter((x) => x.ok && !x.valor.yaExistia)).toHaveLength(1);
      expect(await registros(a.cuenta)).toHaveLength(1);
      expect(
        await m.contar("select count(*) as n from aviso_de_anulacion where cuenta_id = $1", [
          a.cuenta,
        ]),
      ).toBe(1);
    }
  });

  it("cerrar mientras otra persona agrega un plato: pasa una sola", async () => {
    const w = await mundo();
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const a = await mesa(w, 1);
      const [cerrada, agregada] = await Promise.all([
        cerrar(w, a.cuenta, a.lineas),
        m.salon.agregarAlPedido(w.e.gerente, {
          cuentaId: a.cuenta,
          lineaId: nuevoId(),
          productoId: w.gaseosa.producto,
          opcionIds: [],
          cantidad: "1",
        }),
      ]);
      expect(cerrada.ok).not.toBe(agregada.ok);
    }
  });

  it("cerrar mientras otra persona cobra: pasa una sola", async () => {
    const w = await mundo();
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const a = await mesa(w, 1);
      const [cerrada, cobrada] = await Promise.all([
        cerrar(w, a.cuenta, a.lineas),
        m.salon.cobrarMesa(w.e.gerente, {
          sucursalDeTrabajo: w.e.sucursal,
          claveIdempotencia: nuevaClave(),
          cuentaId: a.cuenta,
          ejemplarId: nuevoId(),
          totalEsperado: monto("100.00"),
          cobro: {
            cajaId: w.caja.cajaId,
            cobros: [
              {
                medioDePagoId: w.caja.medios["EFECTIVO"] as string,
                cuentaDeCobroId: null,
                importe: monto("100.00"),
              },
            ],
          },
        }),
      ]);
      expect(cerrada.ok).not.toBe(cobrada.ok);
    }
  });

  it("la base no registra por otro importe ni una cuenta que queda abierta, y lo registrado no se toca ni se borra", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const alta = (importe: string) =>
      m.dueno.query(
        `insert into cuenta_cerrada_sin_consumo (empresa_id, sucursal_id, cuenta_id, jornada, importe, motivo, cerrada_por, cerrada_en)
         select empresa_id, sucursal_id, id, date '2026-01-01', $2, 'directo', abierta_por, abierta_en from cuenta_consumo where id = $1`,
        [a.cuenta, importe],
      );
    await expect(alta("1.00")).rejects.toMatchObject({
      constraint: "cuenta_cerrada_sin_consumo_importe_real",
    });
    await expect(alta("100.00")).rejects.toMatchObject({
      constraint: "cuenta_cerrada_sin_consumo_anulada",
    });
    valorDe(await cerrar(w, a.cuenta, a.lineas));
    await expect(
      m.dueno.query("update cuenta_cerrada_sin_consumo set importe = 0 where cuenta_id = $1", [
        a.cuenta,
      ]),
    ).rejects.toThrow();
    await expect(
      m.dueno.query("delete from cuenta_cerrada_sin_consumo where cuenta_id = $1", [a.cuenta]),
    ).rejects.toThrow();
  });

  it("el reporte cuenta por jornada y persona las de SU sucursal y período; sin el permiso, de otra empresa o con fechas mal, nada", async () => {
    const w = await mundo();
    const ajeno = await mundo();
    for (let i = 0; i < 2; i++) {
      const a = await mesa(w, 1);
      valorDe(await cerrar(w, a.cuenta, a.lineas));
    }
    const del = await mesa(w, 1);
    valorDe(await cerrar(w, del.cuenta, del.lineas, w.e.administrador));
    const todo = { sucursalId: w.e.sucursal, desde: "2000-01-01", hasta: "2200-01-01" };
    const reporte = valorDe(await m.consultasDeSalon.cerradasSinConsumo(w.e.gerente, todo));
    expect(reporte.map((f) => f.cuentas).sort()).toEqual([1, 2]);
    expect(new Set(reporte.map((f) => f.personaId)).size).toBe(2);
    expect(reporte.every((f) => /^\d{4}-\d{2}-\d{2}$/.test(f.dia))).toBe(true);
    expect(
      valorDe(
        await m.consultasDeSalon.cerradasSinConsumo(w.e.gerente, {
          ...todo,
          desde: "2000-01-01",
          hasta: "2000-12-31",
        }),
      ),
    ).toEqual([]);
    expect((await m.consultasDeSalon.cerradasSinConsumo(w.e.operador, todo)).ok).toBe(false);
    // Otra empresa no ve ninguna: la lectura filtra siempre por la suya.
    expect(valorDe(await m.consultasDeSalon.cerradasSinConsumo(ajeno.e.gerente, todo))).toEqual([]);
    expect(
      await m.consultasDeSalon.cerradasSinConsumo(w.e.gerente, { ...todo, desde: "ayer" }),
    ).toEqual({
      ok: false,
      error: "FILTRO_INVALIDO",
    });
    // Con las fechas al revés, primero el permiso y el alcance: quien no puede ver el reporte no distingue el período.
    const invertido = { ...todo, desde: "2026-02-02", hasta: "2026-02-01" };
    const delegado = await personaConRolPropio(m.dueno, {
      empresa: w.e.empresa,
      sucursal: w.e.sucursal,
      acciones: ["salon.cerrar_sin_consumo"],
      ahora: w.e.gerente.ahora,
    });
    expect(await m.consultasDeSalon.cerradasSinConsumo(w.e.operador, invertido)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(
      await m.consultasDeSalon.cerradasSinConsumo(delegado, {
        ...invertido,
        sucursalId: ajeno.e.sucursal,
      }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(await m.consultasDeSalon.cerradasSinConsumo(delegado, invertido)).toEqual({
      ok: false,
      error: "FECHAS_INVERTIDAS",
    });
    // El rango al revés tiene nombre propio y la pantalla recibe el período pedido para corregirlo.
    const alReves = { desde: "2026-02-02", hasta: "2026-02-01" };
    expect(
      await m.consultasDeSalon.cerradasSinConsumo(w.e.gerente, { ...todo, ...alReves }),
    ).toEqual({ ok: false, error: "FECHAS_INVERTIDAS" });
    expect(
      await verLasCerradasSinConsumo(
        {
          consultas: () => m.consultasDeSalon,
          identidad: () => ({ listarMiembros: () => Promise.reject(new Error("no se consulta")) }),
          respuesta: { registrar: () => undefined },
        },
        w.e.gerente,
        w.e.sucursal,
        alReves,
      ),
    ).toEqual({ ok: true, dato: { ...alReves, filas: [], fechasInvertidas: true } });
  });

  it("la reversión FRENA con cuentas registradas y no toca nada; sin ellas quita la tabla y sus funciones y se puede repetir", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones", "0249_revertir_cuenta_cerrada_sin_consumo.sql"),
      "utf8",
    );
    const registradas = () => m.contar("select count(*) as n from cuenta_cerrada_sin_consumo", []);
    const antes = await registradas();
    expect(antes).toBeGreaterThan(0);
    const intacto = async () => {
      expect(await registradas()).toBe(antes);
      expect(
        await m.contar(
          "select count(*) as n from pg_proc where proname like 'cuenta_cerrada_sin_consumo_%'",
          [],
        ),
      ).toBe(2);
      expect(
        await m.contar(
          "select count(*) as n from migracion where nombre = '0249_cuenta_cerrada_sin_consumo.sql'",
          [],
        ),
      ).toBe(1);
    };
    await expect(m.dueno.query(sql)).rejects.toMatchObject({ code: "55000" });
    await intacto();
    // Como la corre psql SIN «BEGIN»: cada sentencia en su propia transacción y, tras el error, sigue con la que viene.
    const fallos: unknown[] = [];
    for (const sentencia of sentenciasDe(sql)) {
      await m.dueno.query(sentencia).catch((error: unknown) => fallos.push(error));
    }
    expect(fallos).toEqual([expect.objectContaining({ code: "55000" })]);
    await intacto();
    // El caso sin filas, para poder probarlo: esta base es de la prueba y el registro no se deja borrar de otra forma.
    await m.dueno.query(
      "alter table cuenta_cerrada_sin_consumo disable trigger cuenta_cerrada_sin_consumo_solo_insercion",
    );
    await m.dueno.query("delete from cuenta_cerrada_sin_consumo");
    await m.dueno.query(sql);
    await m.dueno.query(sql);
    expect(
      await m.contar(
        "select count(*) as n from pg_class where relname = 'cuenta_cerrada_sin_consumo'",
        [],
      ),
    ).toBe(0);
  });
});
