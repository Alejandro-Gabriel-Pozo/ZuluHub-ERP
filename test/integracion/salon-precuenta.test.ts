import { crearConsultasDeVentas } from "../../src/modulos/ventas/publico";
import { crearMesaDelTicket } from "../../src/composicion/mesa-del-ticket";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeComandas,
  crearConsultasDeComandas,
  type DependenciasDeComandas,
  type TxDeConsultasDeComandas,
} from "../../src/modulos/comandas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { articuloDeBase } from "./stock-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * DEC-VEN-150 y migración 0261, contra la base real: la precuenta («Imprimir cuenta») y la marca «cuenta mostrada». Imprimir no cobra ni cierra nada; el doble clic es una sola impresión y dos a la vez se
 * numeran; la primera marca de cada origen no se pisa; dividir y unir la heredan; el total de la precuenta es el del ticket; otra empresa no la ve; la base no deja editar, borrar ni inventar marcas ajenas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("salón: la precuenta y la cuenta mostrada", () => {
  let m: MundoDeSalon;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const gaseosa = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: gaseosa.producto,
      precio: "100",
      desde: "2026-01-01T00:00:00Z",
    });
    return { e, caja, gaseosa };
  };
  type Mundo = Awaited<ReturnType<typeof mundo>>;

  const agregar = async ({ e, gaseosa }: Mundo, cuentaId: string) => {
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: gaseosa.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    return lineaId;
  };
  const enviar = async ({ e }: Mundo, cuentaId: string) =>
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
  /** Una mesa con `n` gaseosas de $ 100 enviadas. */
  const mesa = async (w: Mundo, n: number) => {
    const numero = ++proxima;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(w.e.gerente, {
        mesaId,
        sucursalId: w.e.sucursal,
        numero,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((numero - 1) % 7) * 2,
        fila: 1,
      }),
    );
    const cuenta = valorDe(
      await m.salon.tomarPedido(w.e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineas: string[] = [];
    for (let i = 0; i < n; i++) lineas.push(await agregar(w, cuenta));
    if (n > 0) await enviar(w, cuenta);
    return { cuenta, lineas };
  };
  const imprimir = (
    { e }: Mundo,
    cuentaId: string,
    clave: string = nuevaClave(),
    contexto = e.gerente,
  ) =>
    m.salon.imprimirCuenta(contexto, {
      cuentaId,
      claveIdempotencia: clave,
      sucursalDeTrabajo: e.sucursal,
    });
  const mostrar = ({ e }: Mundo, cuentaId: string) =>
    m.salon.registrarCuentaMostrada(e.gerente, { cuentaId, sucursalDeTrabajo: e.sucursal });
  const precuentas = (cuentaId: string) =>
    m.filas<{ numero: number; total: string; pagado: string }>(
      "select numero, total::text as total, pagado::text as pagado from precuenta where cuenta_id = $1 order by numero",
      [cuentaId],
    );
  const marcas = async (cuentaId: string) =>
    (
      await m.filas<{ origen: string }>(
        "select origen from cuenta_mostrada where cuenta_id = $1 order by origen",
        [cuentaId],
      )
    ).map((f) => f.origen);
  const papelDe = async ({ e }: Mundo, precuentaId: string) => {
    const consultas = crearConsultasDeComandas({
      transacciones: m.entorno as unknown as Transacciones<TxDeConsultasDeComandas>,
      reglas: m.reglas,
    });
    const papel = valorDe(
      await consultas.documentoParaImprimir(e.gerente, {
        documentoTipo: "PRECUENTA",
        documentoId: precuentaId,
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    return papel.lineas.map((l) => l.texto.trim());
  };
  const cobrar = async ({ e, caja }: Mundo, cuentaId: string, total: string) =>
    valorDe(
      await m.salon.cobrarMesa(e.gerente, {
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
      }),
    );
  const dividir = async (w: Mundo, cuenta: string, lineas: readonly string[], partes = 2) =>
    valorDe(
      await m.salon.dividirCuenta(w.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: cuenta,
        partes,
        asignaciones: lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: Math.min(i + 1, partes),
        })),
        sucursalDeTrabajo: w.e.sucursal,
      }),
    ).cuentas.map((c) => c.cuentaId) as [string, string, ...string[]];

  it("imprimir no cobra ni cierra nada: guarda la foto con su total, crea el trabajo y deja la cuenta como mostrada", async () => {
    const w = await mundo();
    const a = await mesa(w, 3);
    const r = valorDe(await imprimir(w, a.cuenta));
    expect(r).toMatchObject({ numero: 1, yaExistia: false });
    expect(await precuentas(a.cuenta)).toEqual([{ numero: 1, total: "300.00", pagado: "0.00" }]);
    expect(await marcas(a.cuenta)).toEqual(["IMPRESION"]);
    expect(
      await m.contar(
        "select count(*) as n from trabajo_de_impresion where documento_tipo = 'PRECUENTA' and documento_id = $1",
        [r.precuentaId],
      ),
    ).toBe(1);
    expect(
      await m.contar("select count(*) as n from ticket where cuenta_id = $1", [a.cuenta]),
    ).toBe(0);
    expect(
      await m.contar(
        "select count(*) as n from cuenta_consumo where id = $1 and estado = 'ABIERTA'",
        [a.cuenta],
      ),
    ).toBe(1);
    const papel = await papelDe(w, r.precuentaId);
    expect(papel.filter((l) => l === "No válido como factura")).toHaveLength(2);
    expect(papel.some((l) => /^Total\s+300,00$/.test(l))).toBe(true);
    expect(papel).not.toContain("Reimpresión");
    // La persona de prueba no tiene nombre cargado (solo correo): ni el renglón ni nada del correo.
    expect(papel.join("\n")).not.toMatch(/@|Atiende/);
  });

  it("doble clic en «Imprimir cuenta» deja una sola precuenta y un solo trabajo, y devuelve yaExistia", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const clave = nuevaClave();
    const dos = await Promise.all([imprimir(w, a.cuenta, clave), imprimir(w, a.cuenta, clave)]);
    const [uno, otro] = dos.map((r) => valorDe(r));
    expect(uno?.precuentaId).toBe(otro?.precuentaId);
    expect([uno?.yaExistia, otro?.yaExistia].sort()).toEqual([false, true]);
    expect(await precuentas(a.cuenta)).toHaveLength(1);
    expect(
      await m.contar("select count(*) as n from trabajo_de_impresion where documento_id = $1", [
        uno?.precuentaId,
      ]),
    ).toBe(1);
  });

  it("CONCURRENCIA: dos impresiones distintas a la vez quedan numeradas 1 y 2, y la segunda dice «Reimpresión»", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const dos = (await Promise.all([imprimir(w, a.cuenta), imprimir(w, a.cuenta)])).map((r) =>
      valorDe(r),
    );
    expect((await precuentas(a.cuenta)).map((p) => p.numero)).toEqual([1, 2]);
    const segunda = dos.find((r) => r.numero === 2);
    expect(await papelDe(w, segunda?.precuentaId ?? "")).toContain("Reimpresión");
  });

  it("«Reimpresión» solo si la cuenta es la misma: con algo agregado el papel sale sin esa palabra, aunque sea la segunda impresión", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    valorDe(await imprimir(w, a.cuenta));
    await agregar(w, a.cuenta);
    const [anterior] = await m.filas<{ hora: string }>(
      "select to_char(solicitada_en at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') as hora from precuenta where cuenta_id = $1",
      [a.cuenta],
    );
    const cambiada = valorDe(await imprimir(w, a.cuenta));
    expect(cambiada.numero).toBe(2);
    const reemplazo = (await papelDe(w, cambiada.precuentaId)).join(" ");
    expect(reemplazo).not.toContain("Reimpresión");
    expect(reemplazo).toContain(`Reemplaza a la cuenta de las ${anterior?.hora ?? ""}.`);
    const igual = valorDe(await imprimir(w, a.cuenta));
    const repetida = (await papelDe(w, igual.precuentaId)).join(" ");
    expect(repetida).toContain("Reimpresión");
    expect(repetida).not.toContain("Reemplaza");
  });

  it("CONCURRENCIA: cinco impresiones distintas a la vez, ninguna falla y quedan numeradas 1 a 5", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const cinco = await Promise.all([1, 2, 3, 4, 5].map(() => imprimir(w, a.cuenta)));
    expect(cinco.map((r) => r.ok)).toEqual([true, true, true, true, true]);
    expect((await precuentas(a.cuenta)).map((p) => p.numero)).toEqual([1, 2, 3, 4, 5]);
  });

  it("abrir la pantalla de cobro dos veces deja una sola marca, con la primera fecha", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    valorDe(await mostrar(w, a.cuenta));
    const primera = await m.filas<{ en: string }>(
      "select mostrada_en::text as en from cuenta_mostrada where cuenta_id = $1",
      [a.cuenta],
    );
    valorDe(await mostrar(w, a.cuenta));
    expect(
      await m.filas("select mostrada_en::text as en from cuenta_mostrada where cuenta_id = $1", [
        a.cuenta,
      ]),
    ).toEqual(primera);
    expect(await marcas(a.cuenta)).toEqual(["PANTALLA"]);
  });

  // Punto 16 de la auditoría (dueño, 29/12/2026, DEC-SAL-028): con la cuenta mostrada, quitar un plato sin enviar pide motivo.
  const quitar = (w: Mundo, cuentaId: string, lineaId: string, motivo?: string) =>
    crearCasosDeUsoDeComandas({
      transacciones: m.entorno as unknown as DependenciasDeComandas["transacciones"],
      reglas: m.reglas,
    }).quitarSinEnviar(w.e.gerente, {
      cuentaId,
      lineaId,
      ...(motivo === undefined ? {} : { motivo }),
    });
  const lineaDe = async (lineaId: string) =>
    (
      await m.filas<{ estado: string; motivo: string | null }>(
        "select estado, motivo_de_anulacion as motivo from linea_cuenta where id = $1",
        [lineaId],
      )
    )[0];

  const formasDeMostrar: readonly (readonly [
    string,
    (w: Mundo, cuentaId: string) => Promise<Readonly<{ ok: boolean }>>,
  ])[] = [
    ["abrir el cobro", mostrar],
    ["imprimir la cuenta", imprimir],
  ];
  it.each(formasDeMostrar)(
    "después de %s, quitar sin motivo no quita; con motivo quita una sola vez y queda escrito",
    async (_, mostrarla) => {
      const w = await mundo();
      const a = await mesa(w, 1);
      const sinEnviar = await agregar(w, a.cuenta);
      expect((await mostrarla(w, a.cuenta)).ok).toBe(true);
      expect(valorDe(await quitar(w, a.cuenta, sinEnviar))).toEqual({
        yaEstabaQuitada: false,
        faltaElMotivo: true,
      });
      expect((await lineaDe(sinEnviar))?.estado).toBe("VIGENTE");
      expect(valorDe(await quitar(w, a.cuenta, sinEnviar, "Se arrepintió"))).toEqual({
        yaEstabaQuitada: false,
      });
      expect(await lineaDe(sinEnviar)).toEqual({ estado: "ANULADA", motivo: "Se arrepintió" });
      expect(valorDe(await quitar(w, a.cuenta, sinEnviar, "Se arrepintió"))).toEqual({
        yaEstabaQuitada: true,
      });
    },
  );

  it("DOS PESTAÑAS: dos personas quitan el mismo plato con motivos distintos: se quita una vez, y a la otra le dice que ya no está", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const plato = await agregar(w, a.cuenta);
    valorDe(await mostrar(w, a.cuenta));
    const [uno, dos] = await Promise.all([
      quitar(w, a.cuenta, plato, "Se arrepintió"),
      quitar(w, a.cuenta, plato, "Cargado de más"),
    ]);
    expect([valorDe(uno).yaEstabaQuitada, valorDe(dos).yaEstabaQuitada].sort()).toEqual([
      false,
      true,
    ]);
    expect((await lineaDe(plato))?.estado).toBe("ANULADA");
    // La pestaña vieja, sin motivo, tampoco recibe un rechazo.
    expect(valorDe(await quitar(w, a.cuenta, plato))).toEqual({ yaEstabaQuitada: true });
  });

  it("el motivo no puede ser un código del sistema; sin la cuenta mostrada se quita sin pedirlo, como siempre", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    const uno = await agregar(w, a.cuenta);
    const dos = await agregar(w, a.cuenta);
    expect(valorDe(await quitar(w, a.cuenta, uno))).toEqual({ yaEstabaQuitada: false });
    expect((await lineaDe(uno))?.motivo).toBe("SIN_ENVIAR");
    valorDe(await mostrar(w, a.cuenta));
    expect((await quitar(w, a.cuenta, dos, "SIN_ENVIAR")).ok).toBe(false);
    expect((await lineaDe(dos))?.estado).toBe("VIGENTE");
  });

  it("CONCURRENCIA: imprimir y quitar sin motivo a la vez: el papel nunca queda con un plato que después se fue sin motivo", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const w = await mundo();
      const a = await mesa(w, 1);
      const sinEnviar = await agregar(w, a.cuenta);
      const [papel, quitado] = await Promise.allSettled([
        imprimir(w, a.cuenta),
        quitar(w, a.cuenta, sinEnviar),
      ]);
      const impresas = await precuentas(a.cuenta);
      const linea = await lineaDe(sinEnviar);
      // Si el papel salió con las dos gaseosas, el plato sigue: no se pudo ir sin motivo.
      if (impresas[0]?.total === "200.00")
        expect(linea?.estado, `ronda ${String(ronda)}`).toBe("VIGENTE");
      expect([papel.status, quitado.status]).toContain("fulfilled");
    }
  });

  it("si la cuenta cambió desde que se imprimió, avisa; sin cambios o sin impresión, no; y no traba el cobro", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    expect(valorDe(await mostrar(w, a.cuenta)).cambioDesdeQueSeImprimio).toBe(false);
    valorDe(await imprimir(w, a.cuenta));
    expect(valorDe(await mostrar(w, a.cuenta)).cambioDesdeQueSeImprimio).toBe(false);
    await agregar(w, a.cuenta);
    await enviar(w, a.cuenta);
    expect(valorDe(await mostrar(w, a.cuenta)).cambioDesdeQueSeImprimio).toBe(true);
    await cobrar(w, a.cuenta, "200.00");
  });

  it("el total de la precuenta es el del ticket y el del cobro; cobrar deja la marca COBRO", async () => {
    const w = await mundo();
    const a = await mesa(w, 3);
    valorDe(await imprimir(w, a.cuenta));
    const venta = await cobrar(w, a.cuenta, "300.00");
    const [p] = await precuentas(a.cuenta);
    const [t] = await m.filas<{ total: string }>(
      "select total::text as total from ticket where id = $1",
      [venta.ticketId],
    );
    const [c] = await m.filas<{ s: string }>(
      "select coalesce(sum(m.importe), 0)::text as s from cobro c join movimiento_caja m on m.id = c.movimiento_id where c.empresa_id = $1",
      [w.e.empresa],
    );
    expect([p?.total, t?.total, c?.s]).toEqual(["300.00", "300.00", "300.00"]);
    expect(await marcas(a.cuenta)).toEqual(["COBRO", "IMPRESION"]);
  });

  it("cobrada sin abrir la pantalla ni imprimir queda solo con COBRO", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    await cobrar(w, a.cuenta, "100.00");
    expect(await marcas(a.cuenta)).toEqual(["COBRO"]);
  });

  it("al dividir, cada parte hereda la marca; «Toda la mesa» muestra lo pagado y lo que falta", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    valorDe(await mostrar(w, a.cuenta));
    const [una, otra] = await dividir(w, a.cuenta, a.lineas);
    expect(await marcas(una)).toEqual(["PANTALLA"]);
    expect(await marcas(otra)).toEqual(["PANTALLA"]);
    await cobrar(w, una, "100.00");
    const r = valorDe(await imprimir(w, a.cuenta));
    expect(await precuentas(a.cuenta)).toEqual([{ numero: 1, total: "200.00", pagado: "100.00" }]);
    expect(await marcas(otra)).toEqual(["IMPRESION", "PANTALLA"]);
    const papel = await papelDe(w, r.precuentaId);
    expect(papel).toEqual(expect.arrayContaining(["Cuenta 1", "Cuenta 2"]));
    expect(papel.some((l) => /^Falta pagar\s+100,00$/.test(l))).toBe(true);
  });

  it("si cambió lo pagado, la cuenta cambió: el segundo papel de «Toda la mesa» reemplaza al primero; el de una parte dice cuál es", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    const [una, otra] = await dividir(w, a.cuenta, a.lineas);
    valorDe(await imprimir(w, a.cuenta));
    await cobrar(w, una, "100.00");
    const segunda = valorDe(await imprimir(w, a.cuenta));
    const papel = (await papelDe(w, segunda.precuentaId)).join(" ");
    expect(papel).toContain("Reemplaza a la cuenta de las");
    expect(papel).not.toContain("Reimpresión");
    const deLaParte = valorDe(await imprimir(w, otra));
    expect((await papelDe(w, deLaParte.precuentaId)).join(" ")).toMatch(/Mesa \d+ · Cuenta 2/);
  });

  /** Mesa de $ 200 dividida en dos, con la primera parte cobrada y después anulado su ticket. */
  const conUnaParteAnulada = async (w: Mundo) => {
    const a = await mesa(w, 2);
    const [una, otra] = await dividir(w, a.cuenta, a.lineas);
    const venta = await cobrar(w, una, "100.00");
    const antes = valorDe(await imprimir(w, a.cuenta));
    const [t] = await m.filas<{ e: string }>(
      "select id as e from ticket_ejemplar where ticket_id = $1",
      [venta.ticketId],
    );
    valorDe(
      await m.casos.anularTicket(w.e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: venta.ticketId,
        ejemplarBaseId: t?.e ?? "",
        ejemplarNuevoId: nuevoId(),
        motivo: "error",
        cajaId: w.caja.cajaId,
        sucursalDeTrabajo: w.e.sucursal,
      }),
    );
    return { cuenta: a.cuenta, una, otra, antes, ticketId: venta.ticketId };
  };

  it("parte pagada y después anulada: «Toda la mesa» la mostraba pagada, después no la cuenta, y el papel nuevo reemplaza", async () => {
    const w = await mundo();
    const a = await conUnaParteAnulada(w);
    const antes = (await papelDe(w, a.antes.precuentaId)).join(" ");
    expect(antes).toMatch(/Cuenta 1.*Pagado/);
    const despues = valorDe(await imprimir(w, a.cuenta));
    expect(await precuentas(a.cuenta)).toEqual([
      { numero: 1, total: "200.00", pagado: "100.00" },
      { numero: 2, total: "100.00", pagado: "0.00" },
    ]);
    const papel = (await papelDe(w, despues.precuentaId)).join(" ");
    expect(papel).not.toMatch(/Cuenta 1|Pagado|Reimpresión/);
    expect(papel).toContain("Reemplaza a la cuenta de las");
  });

  it("la parte anulada no se vuelve a cobrar: la cuenta queda CERRADA con su único ticket ANULADO", async () => {
    const w = await mundo();
    const a = await conUnaParteAnulada(w);
    const reintento = await m.salon.cobrarMesa(w.e.gerente, {
      sucursalDeTrabajo: w.e.sucursal,
      claveIdempotencia: nuevaClave(),
      cuentaId: a.una,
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
    });
    expect(reintento).toMatchObject({ ok: false, error: "CUENTA_ID_EN_USO" });
    expect(
      await m.filas<{ cuenta: string; ticket: string }>(
        "select c.estado as cuenta, t.estado as ticket from cuenta_consumo c join ticket t on t.cuenta_id = c.id where c.id = $1",
        [a.una],
      ),
    ).toEqual([{ cuenta: "CERRADA", ticket: "ANULADO" }]);
  });

  it("la ficha del ticket dice de qué mesa es (entera o parte, con o sin plato compartido), con el permiso de ventas y sin pedir el de mesas", async () => {
    const w = await mundo();
    const consultas = crearConsultasDeVentas({
      transacciones: m.entorno,
      reglas: m.reglas,
      mesaDelTicket: crearMesaDelTicket(),
    });
    const de = async (ticketId: string) =>
      valorDe(await consultas.fichaDelTicketDelDia(w.e.operador, { ticketId })).mesa;

    const entera = await mesa(w, 1);
    expect(await de((await cobrar(w, entera.cuenta, "100.00")).ticketId)).toEqual({
      forma: "ENTERA",
      conPlatoCompartido: false,
    });

    const a = await mesa(w, 2);
    const [una] = await dividir(w, a.cuenta, a.lineas);
    expect(await de((await cobrar(w, una, "100.00")).ticketId)).toEqual({
      forma: "PARTE",
      conPlatoCompartido: false,
    });

    const b = await mesa(w, 1);
    const partes = valorDe(
      await m.salon.dividirCuenta(w.e.gerente, {
        divisionId: nuevoId(),
        cuentaId: b.cuenta,
        partes: 2,
        asignaciones: [{ lineaId: b.lineas[0] as string, forma: "COMPARTIDO", partes: [1, 2] }],
        sucursalDeTrabajo: w.e.sucursal,
      }),
    ).cuentas;
    const mitad = await cobrar(w, partes[0]?.cuentaId as string, "50.00");
    expect(await de(mitad.ticketId)).toEqual({ forma: "PARTE", conPlatoCompartido: true });
  });

  /** Una mesa con UN renglón de `cantidad` gaseosas, enviado. */
  const mesaConCantidad = async (w: Mundo, cantidad: string) => {
    const { cuenta } = await mesa(w, 0);
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(w.e.gerente, {
        cuentaId: cuenta,
        lineaId,
        productoId: w.gaseosa.producto,
        opcionIds: [],
        cantidad,
      }),
    );
    await enviar(w, cuenta);
    return { cuenta, lineaId };
  };
  const textoDelPapel = async (w: Mundo, cuentaId: string) =>
    (await papelDe(w, valorDe(await imprimir(w, cuentaId)).precuentaId)).join("\n");

  it.each(["2", "3"])("con %s unidades el papel sale, con su «c/u»", async (cantidad) => {
    const w = await mundo();
    const a = await mesaConCantidad(w, cantidad);
    const papel = await textoDelPapel(w, a.cuenta);
    expect(papel).toContain("100,00 c/u");
    expect(papel).toContain(`${cantidad}00,00`);
  });

  it("mesa dividida tras anular 1 de 3: el papel de «Toda la mesa» sale con lo que queda", async () => {
    const w = await mundo();
    const a = await mesaConCantidad(w, "3");
    const anulada = valorDe(
      await m.salon.anularItemEnviado(w.e.gerente, {
        cuentaId: a.cuenta,
        lineaId: a.lineaId,
        cantidad: "1",
        motivo: "Se cayó",
        destino: "VOLVIO_O_NO_SE_PREPARO",
        avisoId: nuevoId(),
      }),
    );
    const otra = await agregar(w, a.cuenta);
    await enviar(w, a.cuenta);
    await dividir(w, a.cuenta, [anulada.lineaDelResto as string, otra]);
    const papel = await textoDelPapel(w, a.cuenta);
    expect(papel).toContain("100,00 c/u");
    expect(papel).toMatch(/Total\s+300,00/);
  });

  it("un precio con 3 decimales: el papel sale, sin «c/u» y con el importe del renglón", async () => {
    const w = await mundo();
    await m.precio({
      empresa: w.e.empresa,
      producto: w.gaseosa.producto,
      precio: "100.125",
      desde: "2026-06-01T00:00:00Z",
    });
    const a = await mesaConCantidad(w, "2");
    const papel = await textoDelPapel(w, a.cuenta);
    expect(papel).not.toContain("c/u");
    expect(papel).toContain("200,25");
  });

  const avisa = async (w: Mundo, cuentaId: string) =>
    valorDe(await mostrar(w, cuentaId)).cambioDesdeQueSeImprimio;

  it("cobrar una parte después de imprimir «Toda la mesa» no avisa en las otras; algo agregado avisa solo en esa parte", async () => {
    const w = await mundo();
    const a = await mesa(w, 3);
    const [una, otra, tercera] = await dividir(w, a.cuenta, a.lineas, 3);
    valorDe(await imprimir(w, a.cuenta));
    await cobrar(w, una, "100.00");
    expect(await avisa(w, otra)).toBe(false);
    await agregar(w, tercera as string);
    expect(await avisa(w, otra)).toBe(false);
    expect(await avisa(w, tercera as string)).toBe(true);
  });

  it("el papel propio de una parte manda si es el último: no avisa por lo cobrado en otra", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    const [una, otra] = await dividir(w, a.cuenta, a.lineas);
    valorDe(await imprimir(w, otra));
    await cobrar(w, una, "100.00");
    expect(await avisa(w, otra)).toBe(false);
    await agregar(w, otra);
    expect(await avisa(w, otra)).toBe(true);
  });

  it("anular el ticket de una parte no avisa al cobrar otra", async () => {
    const w = await mundo();
    const a = await conUnaParteAnulada(w);
    expect(await avisa(w, a.otra)).toBe(false);
  });

  it("papel impreso antes de dividir: sin cambios no avisa, ni cobrando una parte; con algo agregado sí", async () => {
    const w = await mundo();
    const a = await mesa(w, 2);
    valorDe(await imprimir(w, a.cuenta));
    const [una, otra] = await dividir(w, a.cuenta, a.lineas);
    await cobrar(w, una, "100.00");
    expect(await avisa(w, otra)).toBe(false);
    await agregar(w, otra);
    expect(await avisa(w, otra)).toBe(true);
  });

  it("al unir mesas, la cuenta destino hereda la marca de la de origen", async () => {
    const w = await mundo();
    const destino = await mesa(w, 1);
    const origen = await mesa(w, 1);
    valorDe(await imprimir(w, origen.cuenta));
    valorDe(
      await m.salon.unirMesas(w.e.gerente, {
        sucursalDeTrabajo: w.e.sucursal,
        unionId: nuevoId(),
        cuentaDestinoId: destino.cuenta,
        cuentaOrigenId: origen.cuenta,
        clave: nuevaClave(),
      }),
    );
    expect(await marcas(destino.cuenta)).toEqual(["IMPRESION"]);
  });

  it("otra empresa no puede imprimir ni marcar una cuenta ajena, y una cuenta sin platos no se imprime", async () => {
    const w = await mundo();
    const ajeno = await mundo();
    const a = await mesa(w, 1);
    const r = await imprimir(ajeno, a.cuenta);
    expect(r.ok).toBe(false);
    expect(await precuentas(a.cuenta)).toEqual([]);
    expect(await marcas(a.cuenta)).toEqual([]);
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(w.e.gerente, {
        mesaId,
        sucursalId: w.e.sucursal,
        numero: ++proxima,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((proxima - 1) % 7) * 2,
        fila: 3,
      }),
    );
    const vacia = valorDe(
      await m.salon.tomarPedido(w.e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    expect(await imprimir(w, vacia)).toEqual({ ok: false, error: "CUENTA_SIN_PLATOS" });
  });

  it("la base: no se edita ni se borra, y nadie inventa una marca heredada", async () => {
    const w = await mundo();
    const a = await mesa(w, 1);
    valorDe(await imprimir(w, a.cuenta));
    for (const sentencia of [
      "update precuenta set total = 0 where cuenta_id = $1",
      "delete from precuenta where cuenta_id = $1",
      "delete from cuenta_mostrada where cuenta_id = $1",
    ]) {
      await expect(m.dueno.query(sentencia, [a.cuenta])).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      m.dueno.query(
        `insert into cuenta_mostrada (empresa_id, cuenta_id, origen, sucursal_id, mostrada_por, mostrada_en, heredada_de)
         select empresa_id, cuenta_id, 'COBRO', sucursal_id, mostrada_por, mostrada_en, cuenta_id from cuenta_mostrada where cuenta_id = $1`,
        [a.cuenta],
      ),
    ).rejects.toMatchObject({ constraint: "cuenta_mostrada_herencia_invalida" });
  });

  it("la reversión de 0261 se niega con impresiones guardadas", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones", "0261_revertir_precuenta_y_cuenta_mostrada.sql"),
      "utf8",
    );
    await m.dueno.query("begin");
    try {
      await expect(m.dueno.query(sql)).rejects.toMatchObject({ code: "55000" });
    } finally {
      await m.dueno.query("rollback");
    }
  });
});
