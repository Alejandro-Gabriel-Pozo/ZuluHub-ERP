import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import { crearConsultaDePlatosCompartidosAnulados } from "../../src/modulos/ventas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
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
 * DEC-SAL-027: el plato compartido. Anular la parte de una cuenta no avisa a cocina ni toca el stock mientras quede otra parte; la cocina se entera al anular la última. El stock del plato lo descuenta UNA vez la
 * primera cuenta que lo cobra, sea cual sea la parte y el orden. Contra la base real, con repeticiones y con dos personas a la vez.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("salón: plato compartido", () => {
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

  /** Una mesa dividida en dos: una gaseosa compartida y una entera para cada cuenta (100 cada una: cada cuenta suma 150). Hay 10 en existencia. */
  const dividida = async () => {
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
    const lineas = [nuevoId(), nuevoId(), nuevoId()] as const;
    for (const lineaId of lineas) {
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
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: cuenta,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const cuentas = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: cuenta,
        partes: 2,
        asignaciones: [
          { lineaId: lineas[0], forma: "COMPARTIDO", partes: [1, 2] },
          { lineaId: lineas[1], forma: "ENTERO", parte: 1 },
          { lineaId: lineas[2], forma: "ENTERO", parte: 2 },
        ],
        sucursalDeTrabajo: e.sucursal,
      }),
    ).cuentas.map((c) => c.cuentaId) as [string, string];
    const [uno, dos] = cuentas;
    const parte = async (cuentaId: string, compartida: boolean) =>
      (
        await m.filas<{ id: string }>(
          `select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE' and importe_fijo is ${compartida ? "not " : ""}null`,
          [cuentaId],
        )
      )[0]?.id as string;
    return {
      e,
      caja,
      deposito,
      gaseosa,
      mesaId,
      uno,
      dos,
      parteUno: await parte(uno, true),
      parteDos: await parte(dos, true),
      propiaUno: await parte(uno, false),
    };
  };
  type Mundo = Awaited<ReturnType<typeof dividida>>;

  const anular = ({ e }: Mundo, cuentaId: string, lineaId: string, avisoId = nuevoId()) =>
    m.salon.anularItemEnviado(e.gerente, {
      cuentaId,
      lineaId,
      cantidad: "1",
      motivo: "se arrepintió",
      destino: "VOLVIO_O_NO_SE_PREPARO",
      avisoId,
    });
  const cobrar = ({ e, caja }: Mundo, cuentaId: string, total: string) =>
    m.salon.cobrarMesa(e.gerente, {
      sucursalDeTrabajo: e.sucursal,
      claveIdempotencia: nuevaClave(),
      cuentaId,
      ejemplarId: nuevoId(),
      totalEsperado: monto(total),
      cobro: {
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios["EFECTIVO"] as string,
            cuentaDeCobroId: null,
            importe: monto(total),
          },
        ],
      },
    });
  const avisos = (w: Mundo) =>
    m.contar("select count(*) as n from aviso_de_anulacion where cuenta_id = any($1::uuid[])", [
      [w.uno, w.dos],
    ]);
  const existencia = (w: Mundo) => existenciaDe(m.dueno, w.deposito, w.gaseosa.articulo);

  it("anular la parte que era la «del stock» no avisa a cocina ni imprime, y la otra cuenta descuenta el plato una vez", async () => {
    const w = await dividida();
    const avisoId = nuevoId();
    const hecho = valorDe(await anular(w, w.uno, w.parteUno, avisoId));
    expect(hecho).toMatchObject({ trabajoId: "", yaExistia: false, quedan: "0.0000" });
    // Repetir (doble clic o reintento) devuelve lo hecho sin escribir.
    expect(valorDe(await anular(w, w.uno, w.parteUno, avisoId))).toMatchObject({
      yaExistia: true,
      trabajoId: "",
    });
    expect(await avisos(w)).toBe(0);
    valorDe(await cobrar(w, w.uno, "100.00"));
    expect(await existencia(w)).toBe("9.0000");
    valorDe(await cobrar(w, w.dos, "150.00"));
    // La entera de cada cuenta y el compartido una sola vez: 3 gaseosas.
    expect(await existencia(w)).toBe("7.0000");
  });

  it.each([
    ["primero la cuenta 1", 0],
    ["primero la cuenta 2", 1],
  ])("sin anular nada, %s: el compartido sale una sola vez", async (_, primera) => {
    const w = await dividida();
    const orden = primera === 0 ? [w.uno, w.dos] : [w.dos, w.uno];
    valorDe(await cobrar(w, orden[0] as string, "150.00"));
    expect(await existencia(w)).toBe("8.0000");
    valorDe(await cobrar(w, orden[1] as string, "150.00"));
    expect(await existencia(w)).toBe("7.0000");
  });

  it("anular todas las partes: la cocina se entera recién con la última, una sola vez, y el plato no se descuenta", async () => {
    const w = await dividida();
    valorDe(await anular(w, w.uno, w.parteUno));
    expect(await avisos(w)).toBe(0);
    const avisoId = nuevoId();
    const ultima = valorDe(await anular(w, w.dos, w.parteDos, avisoId));
    expect(ultima.trabajoId).not.toBe("");
    expect(valorDe(await anular(w, w.dos, w.parteDos, avisoId))).toMatchObject({
      yaExistia: true,
    });
    expect(await avisos(w)).toBe(1);
    valorDe(await cobrar(w, w.uno, "100.00"));
    valorDe(await cobrar(w, w.dos, "100.00"));
    expect(await existencia(w)).toBe("8.0000");
  });

  it("dos personas anulan las dos partes a la vez: un solo aviso a cocina", async () => {
    const w = await dividida();
    const r = await Promise.all([anular(w, w.uno, w.parteUno), anular(w, w.dos, w.parteDos)]);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    expect(await avisos(w)).toBe(1);
  });

  it("dos personas cobran las dos cuentas a la vez: el compartido sale una sola vez (cruzadas de verdad, 20 rondas)", async () => {
    for (let ronda = 0; ronda < 20; ronda++) {
      const w = await dividida();
      const orden = ronda % 2 === 0 ? [w.uno, w.dos] : [w.dos, w.uno];
      // La barrera obliga a que las dos transacciones hayan leído antes de que cualquiera escriba.
      m.armarBarrera(2);
      let r;
      try {
        r = await Promise.all(orden.map((cuentaId) => cobrar(w, cuentaId, "150.00")));
      } finally {
        m.soltarBarrera();
      }
      expect(
        r.map((x) => x.ok),
        `ronda ${ronda}`,
      ).toEqual([true, true]);
      // La entera de cada cuenta y el compartido una sola vez: 10 − 3.
      expect(await existencia(w), `ronda ${ronda}`).toBe("7.0000");
    }
  });

  it("anular en parte la parte de un compartido se rechaza sin escribir", async () => {
    const w = await dividida();
    const r = await m.salon.anularItemEnviado(w.e.gerente, {
      cuentaId: w.uno,
      lineaId: w.parteUno,
      cantidad: "0.5",
      motivo: "se arrepintió",
      destino: "VOLVIO_O_NO_SE_PREPARO",
      avisoId: nuevoId(),
    });
    expect(r.ok).toBe(false);
    expect(await avisos(w)).toBe(0);
    expect(
      await m.contar(
        "select count(*) as n from linea_cuenta where id = $1 and estado = 'VIGENTE'",
        [w.parteUno],
      ),
    ).toBe(1);
  });

  it("anular el último plato de una cuenta dividida sigue rechazado aunque sea la parte de un compartido (DEC-SAL-023)", async () => {
    const w = await dividida();
    valorDe(await anular(w, w.uno, w.propiaUno));
    const r = await anular(w, w.uno, w.parteUno);
    expect(r.ok).toBe(false);
  });

  it("cerrar sin consumo una cuenta con la parte de un compartido: no avisa por esa parte y la otra cuenta descuenta el plato", async () => {
    const w = await dividida();
    const vistas = (
      await m.filas<{ id: string }>(
        "select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE'",
        [w.uno],
      )
    ).map((l) => l.id);
    const cerrada = valorDe(
      await m.salon.cerrarSinConsumo(w.e.gerente, {
        cuentaId: w.uno,
        motivo: "se fueron",
        lineasVistas: vistas,
        sucursalDeTrabajo: w.e.sucursal,
        destino: "VOLVIO_O_NO_SE_PREPARO",
      }),
    );
    // Solo la gaseosa propia de la cuenta avisa; la compartida sigue en la otra.
    expect(cerrada.avisos).toHaveLength(1);
    valorDe(await cobrar(w, w.dos, "150.00"));
    expect(await existencia(w)).toBe("8.0000");
  });

  it("si se anula el ticket de la primera cuenta, la segunda al cobrarse descuenta el plato", async () => {
    const w = await dividida();
    valorDe(await cobrar(w, w.uno, "150.00"));
    expect(await existencia(w)).toBe("8.0000");
    const t = (
      await m.filas<{ id: string; ejemplar: string }>(
        "select t.id, e.id as ejemplar from ticket t join ticket_ejemplar e on e.ticket_id = t.id and e.numero_de_ejemplar = t.ejemplar_vigente where t.cuenta_id = $1",
        [w.uno],
      )
    )[0];
    valorDe(
      await m.casos.anularTicket(w.e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: t?.id as string,
        ejemplarBaseId: t?.ejemplar as string,
        ejemplarNuevoId: nuevoId(),
        motivo: "se cargó mal",
        sucursalDeTrabajo: w.e.sucursal,
        cajaId: w.caja.cajaId,
      }),
    );
    expect(await existencia(w)).toBe("10.0000");
    valorDe(await cobrar(w, w.dos, "150.00"));
    expect(await existencia(w)).toBe("8.0000");
  });

  const anularElTicket = async (w: Mundo, cuentaId: string, pedido?: Record<string, string>) => {
    const [t] = await m.filas<{ id: string; ejemplar: string }>(
      "select t.id, e.id as ejemplar from ticket t join ticket_ejemplar e on e.ticket_id = t.id and e.numero_de_ejemplar = t.ejemplar_vigente where t.cuenta_id = $1",
      [cuentaId],
    );
    const datos = pedido ?? {
      claveIdempotencia: nuevaClave(),
      ticketId: t?.id as string,
      ejemplarBaseId: t?.ejemplar as string,
      ejemplarNuevoId: nuevoId(),
      motivo: "se cargó mal",
      sucursalDeTrabajo: w.e.sucursal,
      cajaId: w.caja.cajaId,
    };
    return { datos, hecho: await m.casos.anularTicket(w.e.gerente, datos as never) };
  };
  /** Las dos cuentas cobradas: 3 gaseosas descontadas (dos propias y una compartida). */
  const cobradas = async (primera: "uno" | "dos") => {
    const w = await dividida();
    const orden = primera === "uno" ? [w.uno, w.dos] : [w.dos, w.uno];
    for (const c of orden) valorDe(await cobrar(w, c, "150.00"));
    expect(await existencia(w)).toBe("7.0000");
    return w;
  };

  it.each([
    ["la que descontó el plato", "uno", "uno"],
    ["la que no lo descontó", "uno", "dos"],
    ["la que descontó, cobrando primero la 2", "dos", "dos"],
    ["la que no lo descontó, cobrando primero la 2", "dos", "uno"],
  ] as const)(
    "anular una mitad con la otra cobrada (%s): vuelve solo lo propio; anular después la otra devuelve el resto",
    async (_, primera, anulada) => {
      const w = await cobradas(primera);
      const [a, b] = anulada === "uno" ? [w.uno, w.dos] : [w.dos, w.uno];
      const primeraAnulacion = await anularElTicket(w, a);
      valorDe(primeraAnulacion.hecho);
      // El compartido sigue vendido en la otra cuenta: queda descontado, una sola vez.
      expect(await existencia(w)).toBe("8.0000");
      // Repetir (doble clic o reintento) no devuelve dos veces.
      expect(valorDe((await anularElTicket(w, a, primeraAnulacion.datos)).hecho)).toMatchObject({
        yaExistia: true,
      });
      expect(await existencia(w)).toBe("8.0000");
      valorDe((await anularElTicket(w, b)).hecho);
      expect(await existencia(w)).toBe("10.0000");
    },
  );

  it("dos personas anulan las dos mitades a la vez: el plato vuelve una sola vez", async () => {
    const w = await cobradas("uno");
    const juntas = await Promise.all([anularElTicket(w, w.uno), anularElTicket(w, w.dos)]);
    for (const r of juntas) valorDe(r.hecho);
    expect(await existencia(w)).toBe("10.0000");
  });

  it("anular la mitad cobrada que descontó mientras otra persona cobra la otra: queda descontado el plato una sola vez", async () => {
    const w = await dividida();
    valorDe(await cobrar(w, w.uno, "150.00"));
    const [anulada, cobrada] = await Promise.all([
      anularElTicket(w, w.uno),
      cobrar(w, w.dos, "150.00"),
    ]);
    valorDe(anulada.hecho);
    valorDe(cobrada);
    // La entera de la cuenta 2 y el compartido.
    expect(await existencia(w)).toBe("8.0000");
  });

  it.each([
    ["se perdió", "SE_PERDIO", "8.0000"],
    ["volvió o no se preparó", "VOLVIO_O_NO_SE_PREPARO", "9.0000"],
  ] as const)(
    "anulado el ticket que descontó y después la última mitad (%s): el plato sale a lo sumo una vez",
    async (_, destino, queda) => {
      const w = await dividida();
      valorDe(await cobrar(w, w.uno, "150.00"));
      valorDe((await anularElTicket(w, w.uno)).hecho);
      expect(await existencia(w)).toBe("10.0000");
      const avisoId = nuevoId();
      const pedido = {
        cuentaId: w.dos,
        lineaId: w.parteDos,
        cantidad: "1",
        motivo: "se arrepintió",
        destino,
        avisoId,
      };
      valorDe(await m.salon.anularItemEnviado(w.e.gerente, pedido));
      // Repetir (doble clic o reintento) no descuenta otra vez.
      valorDe(await m.salon.anularItemEnviado(w.e.gerente, pedido));
      // Perdido: sale el plato una vez. Si volvió, no sale. Lo que falta de la cuenta 2 (su gaseosa) todavía no se cobró.
      expect(await existencia(w)).toBe(destino === "SE_PERDIO" ? "9.0000" : "10.0000");
      valorDe(await cobrar(w, w.dos, "100.00"));
      expect(await existencia(w)).toBe(queda);
    },
  );

  const casos = () =>
    crearConsultaDePlatosCompartidosAnulados({
      transacciones: m.entorno,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  const listados = async (w: Mundo, fecha?: string) => {
    const [k] = await m.filas<{ fecha: string }>(
      "select fecha_negocio::text as fecha from ticket_correccion where empresa_id = $1 limit 1",
      [w.e.empresa],
    );
    return casos().platosCompartidosAnulados(w.e.gerente, {
      sucursalId: w.e.sucursal,
      fecha: fecha ?? (k?.fecha as string),
    });
  };

  it("el listado: un ticket anulado con la otra mitad en pie figura una vez; anulada también la otra, ya no", async () => {
    const w = await cobradas("uno");
    valorDe((await anularElTicket(w, w.uno)).hecho);
    expect(valorDe(await listados(w))).toEqual([
      expect.objectContaining({
        ticketId: expect.any(String) as string,
        producto: expect.any(String) as string,
      }),
    ]);
    // Otro día no lo muestra.
    expect(valorDe(await listados(w, "2020-01-01"))).toEqual([]);
    valorDe((await anularElTicket(w, w.dos)).hecho);
    expect(valorDe(await listados(w))).toEqual([]);
  });

  it("el listado: con la otra mitad todavía sin cobrar también figura", async () => {
    const w = await dividida();
    valorDe(await cobrar(w, w.uno, "150.00"));
    valorDe((await anularElTicket(w, w.uno)).hecho);
    expect(valorDe(await listados(w))).toHaveLength(1);
  });

  it("el listado: otra empresa no lo ve, ni pidiendo esa sucursal", async () => {
    const w = await cobradas("uno");
    valorDe((await anularElTicket(w, w.uno)).hecho);
    const ajena = await m.escenario();
    const propia = await listados(w);
    expect(valorDe(propia)).toHaveLength(1);
    const [k] = await m.filas<{ fecha: string }>(
      "select fecha_negocio::text as fecha from ticket_correccion where empresa_id = $1 limit 1",
      [w.e.empresa],
    );
    const pedido = { sucursalId: w.e.sucursal, fecha: k?.fecha as string };
    // El gerente ajeno tiene alcance «todas» en SU empresa: la sucursal ajena no le trae nada, porque todo filtra por empresa.
    expect(valorDe(await casos().platosCompartidosAnulados(ajena.gerente, pedido))).toEqual([]);
    expect(
      (
        await casos().platosCompartidosAnulados(w.e.operador, {
          ...pedido,
          sucursalId: w.e.otraSucursal,
        })
      ).ok,
    ).toBe(false);
  });

  it("una mitad cobrada y la otra anulada antes de cobrarse: ni vuelve el plato entero ni se descuenta dos veces", async () => {
    const w = await dividida();
    valorDe(await cobrar(w, w.uno, "150.00"));
    valorDe(await anular(w, w.dos, w.parteDos));
    expect(await existencia(w)).toBe("8.0000");
    valorDe(await cobrar(w, w.dos, "100.00"));
    expect(await existencia(w)).toBe("7.0000");
    // Y anular después el ticket que sí tenía su mitad devuelve el plato con lo propio.
    valorDe((await anularElTicket(w, w.uno)).hecho);
    expect(await existencia(w)).toBe("9.0000");
  });

  it("sin depósito de venta, el plato compartido queda pendiente una vez y sigue mientras otra cuenta lo tenga cobrado", async () => {
    const w = await dividida();
    await m.dueno.query("update deposito set de_venta = false where id = $1", [w.deposito]);
    valorDe(await cobrar(w, w.uno, "150.00"));
    valorDe(await cobrar(w, w.dos, "150.00"));
    const pendientes = () =>
      m.filas<{ n: string }>(
        `select count(*) as n from auditoria_empresa a where a.empresa_id = $1 and a.accion = 'STOCK_NO_DESCONTADO'
           and not exists (select 1 from auditoria_empresa r where r.empresa_id = a.empresa_id and r.accion = 'STOCK_SIN_DESCONTAR_RESUELTO'
             and r.entidad_id = a.entidad_id and r.despues ->> 'renglon' = a.despues ->> 'renglon')`,
        [w.e.empresa],
      );
    // El compartido una vez, más la gaseosa propia de cada cuenta.
    expect(Number((await pendientes())[0]?.n)).toBe(3);
    valorDe((await anularElTicket(w, w.uno)).hecho);
    // Se cierra la propia de la cuenta 1; el compartido sigue (lo tiene cobrado la 2) junto con la propia de la 2.
    expect(Number((await pendientes())[0]?.n)).toBe(2);
    valorDe((await anularElTicket(w, w.dos)).hecho);
    expect(Number((await pendientes())[0]?.n)).toBe(0);
    expect(await existencia(w)).toBe("10.0000");
  });
});
