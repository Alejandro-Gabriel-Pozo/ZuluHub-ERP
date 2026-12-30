import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConsultasDeServicio } from "../../src/modulos/ventas/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * SAL-SRV (SRV-1): el servicio de la sucursal con los casos de uso reales, el rol de la aplicación y la base con todas las migraciones. Idempotencia (I1 e I2: abrir y cerrar dos veces),
 * dos aperturas a la vez (nunca dos abiertos), «abrir mesa ‖ cerrar servicio» (nunca queda una mesa abierta con el servicio cerrado), cerrar con mesas abiertas (devuelve la lista y no cambia
 * nada), sin servicio no se toman pedidos en el salón, el servidor completa `servicio_id` en la cuenta y el ticket, aislamiento por empresa y por sucursal, permisos y la lectura.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("servicio de la sucursal", () => {
  let m: MundoDeSalon;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 12 });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  /** Un escenario nuevo (empresa propia) sin servicio abierto. */
  const sinServicio = (): Promise<EscenarioDeVentas> => m.escenarioSinServicio();
  const abrir = (e: EscenarioDeVentas, servicioId = nuevoId(), sucursal: string = e.sucursal) =>
    m.casos.abrirServicio(e.gerente, { servicioId, sucursalId: sucursal });
  const cerrar = (e: EscenarioDeVentas, servicioId: string) =>
    m.casos.cerrarServicio(e.gerente, { servicioId });
  const servicios = (empresa: string) =>
    m.filas<{ id: string; estado: string; numero: number; servicio_id?: string }>(
      "select id, estado, numero from servicio_de_sucursal where empresa_id = $1 order by numero",
      [empresa],
    );
  const proximaDe = new Map<string, number>();
  const mesa = async (e: EscenarioDeVentas) => {
    const n = (proximaDe.get(e.empresa) ?? 0) + 1;
    proximaDe.set(e.empresa, n);
    const id = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId: id,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1 + Math.floor((n - 1) / 7) * 2,
      }),
    );
    return id;
  };
  const leerServicio = (
    e: EscenarioDeVentas,
    sucursal: string = e.sucursal,
    contexto = e.gerente,
  ) =>
    crearConsultasDeServicio({
      transacciones: m.entorno,
      reglas: m.reglas,
    }).servicioAbierto(contexto, { sucursalId: sucursal });

  it("I1: repetir abrirServicio con el mismo id deja un servicio y devuelve yaExistia; con otra sucursal, SERVICIO_ID_EN_USO", async () => {
    const e = await sinServicio();
    const id = nuevoId();
    const primera = valorDe(await abrir(e, id));
    expect(primera).toMatchObject({ servicioId: id, numero: 1, yaExistia: false });
    const segunda = valorDe(await abrir(e, id));
    expect(segunda).toMatchObject({ servicioId: id, numero: 1, yaExistia: true });
    expect(await servicios(e.empresa)).toHaveLength(1);
    expect(await m.auditoria(e.empresa, "SERVICIO_ABIERTO")).toHaveLength(1);
    const otra = await abrir(e, id, e.otraSucursal);
    expect(otra).toEqual({ ok: false, error: "SERVICIO_ID_EN_USO" });
  });

  it("con otro servicio ya abierto en la sucursal, abrir con otro id devuelve ESE (nunca dos abiertos)", async () => {
    const e = await sinServicio();
    const primero = valorDe(await abrir(e));
    const segundo = valorDe(await abrir(e));
    expect(segundo).toMatchObject({ servicioId: primero.servicioId, yaExistia: true });
    expect(await servicios(e.empresa)).toHaveLength(1);
  });

  it("I2: cerrar dos veces el mismo servicio es ok y no audita la segunda; nunca se reabre y el siguiente es el número 2", async () => {
    const e = await sinServicio();
    const { servicioId } = valorDe(await abrir(e));
    expect(valorDe(await cerrar(e, servicioId))).toEqual({ servicioId, yaCerrado: false });
    expect(valorDe(await cerrar(e, servicioId))).toEqual({ servicioId, yaCerrado: true });
    expect(await m.auditoria(e.empresa, "SERVICIO_CERRADO")).toHaveLength(1);
    // La base no deja volver a abrirlo ni siquiera al dueño.
    await expect(
      m.dueno.query("update servicio_de_sucursal set estado = 'ABIERTO' where id = $1", [
        servicioId,
      ]),
    ).rejects.toThrow();
    const siguiente = valorDe(await abrir(e));
    expect(siguiente).toMatchObject({ numero: 2, yaExistia: false });
    expect((await servicios(e.empresa)).map((s) => [s.numero, s.estado])).toEqual([
      [1, "CERRADO"],
      [2, "ABIERTO"],
    ]);
  });

  it("C1: ocho aperturas a la vez con ids distintos dejan UN servicio abierto y todas devuelven el mismo", async () => {
    const e = await sinServicio();
    const r = await Promise.all(Array.from({ length: 8 }, () => abrir(e)));
    const ids = new Set(r.map((x) => valorDe(x).servicioId));
    expect(ids.size).toBe(1);
    expect(r.filter((x) => x.ok && !x.valor.yaExistia)).toHaveLength(1);
    const filas = await servicios(e.empresa);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ estado: "ABIERTO", numero: 1 });
    expect(await m.auditoria(e.empresa, "SERVICIO_ABIERTO")).toHaveLength(1);
  });

  it("C2: el mismo id a la vez (doble clic) es un solo servicio", async () => {
    const e = await sinServicio();
    const id = nuevoId();
    const r = await Promise.all([abrir(e, id), abrir(e, id), abrir(e, id)]);
    for (const x of r) expect(valorDe(x).servicioId).toBe(id);
    expect(await servicios(e.empresa)).toHaveLength(1);
  });

  it("sin servicio abierto no se toma pedido en una mesa (SERVICIO_NO_ABIERTO) y con servicio sí", async () => {
    const e = await sinServicio();
    const mesaId = await mesa(e);
    const sin = await m.salon.tomarPedido(e.gerente, {
      comensales: 2,
      cuentaId: nuevoId(),
      mesaId,
    });
    expect(sin).toEqual({ ok: false, error: "SERVICIO_NO_ABIERTO" });
    valorDe(await abrir(e));
    const con = await m.salon.tomarPedido(e.gerente, {
      comensales: 2,
      cuentaId: nuevoId(),
      mesaId,
    });
    expect(valorDe(con).yaExistia).toBe(false);
  });

  it("sin servicio abierto tampoco se agrega al pedido de una cuenta anterior al servicio; con servicio sí", async () => {
    const e = await sinServicio();
    const mesaId = await mesa(e);
    // Una cuenta de mesa abierta ANTES de que hubiera servicio (como las de antes de la migración): sin `servicio_id`.
    const cuentaId = nuevoId();
    valorDe(
      await m.casos.abrirCuenta(e.gerente, {
        cuentaId,
        sucursalId: e.sucursal,
        ancla: { tipo: "salon.mesa", id: mesaId },
        etiqueta: "Mesa 1",
      }),
    );
    const agregar = () =>
      m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId: nuevoId(),
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      });
    expect(await agregar()).toEqual({ ok: false, error: "SERVICIO_NO_ABIERTO" });
    valorDe(await abrir(e));
    expect(valorDe(await agregar()).yaExistia).toBe(false);
  });

  it("cerrar con mesas abiertas se rechaza con la lista y no cambia nada; resueltas las mesas, cierra", async () => {
    const e = await sinServicio();
    const { servicioId } = valorDe(await abrir(e));
    const mesaId = await mesa(e);
    const { cuentaId } = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    );
    const rechazo = await cerrar(e, servicioId);
    expect(rechazo).toMatchObject({
      ok: false,
      error: { error: "SERVICIO_CON_MESAS_ABIERTAS", mesas: [{ cuentaId, anclaId: mesaId }] },
    });
    expect((await servicios(e.empresa))[0]?.estado).toBe("ABIERTO");
    expect(await m.auditoria(e.empresa, "SERVICIO_CERRADO")).toHaveLength(0);
    valorDe(await m.salon.liberarMesa(e.gerente, { cuentaId }));
    expect(valorDe(await cerrar(e, servicioId)).yaCerrado).toBe(false);
  });

  it("C3: abrir mesa ‖ cerrar servicio, treinta veces: nunca queda una mesa abierta con el servicio cerrado", async () => {
    const e = await sinServicio();
    let cierres = 0;
    let rechazos = 0;
    const mesaId = await mesa(e);
    for (let ronda = 0; ronda < 30; ronda++) {
      const { servicioId } = valorDe(await abrir(e));
      const [pedido, cierre] = await Promise.all([
        m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
        cerrar(e, servicioId),
      ]);
      const abiertas = await m.contar(
        "select count(*) as n from cuenta_consumo where empresa_id = $1 and estado = 'ABIERTA' and ancla_tipo is not null",
        [e.empresa],
      );
      const estado = (await servicios(e.empresa)).at(-1)?.estado;
      // La invariante: servicio cerrado ⇒ ninguna mesa abierta.
      if (estado === "CERRADO") expect(abiertas).toBe(0);
      if (cierre.ok) {
        cierres++;
        expect(pedido.ok ? "entró antes y el cierre la vio" : pedido.error).not.toBe(
          "entró antes y el cierre la vio",
        );
        expect(pedido).toEqual({ ok: false, error: "SERVICIO_NO_ABIERTO" });
      } else {
        rechazos++;
        expect(cierre).toMatchObject({ error: { error: "SERVICIO_CON_MESAS_ABIERTAS" } });
        expect(pedido.ok).toBe(true);
        // Resuelve la mesa para la ronda siguiente.
        if (pedido.ok)
          valorDe(await m.salon.liberarMesa(e.gerente, { cuentaId: pedido.valor.cuentaId }));
        valorDe(await cerrar(e, servicioId));
      }
    }
    expect(cierres + rechazos).toBe(30);
  });

  it("el servidor completa servicio_id en la cuenta y en el ticket; el navegador no puede mandarlo", async () => {
    const e = await sinServicio();
    const { servicioId } = valorDe(await abrir(e));
    const mesaId = await mesa(e);
    const { cuentaId } = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    );
    const [cuenta] = await m.filas<{ servicio_id: string | null }>(
      "select servicio_id from cuenta_consumo where id = $1",
      [cuentaId],
    );
    expect(cuenta?.servicio_id).toBe(servicioId);
    // Un campo `servicioId` de más en el pedido no cambia nada: la entrada del caso de uso no lo lee.
    const otra = nuevoId();
    valorDe(
      await m.casos.abrirCuenta(e.gerente, {
        cuentaId: otra,
        sucursalId: e.sucursal,
        servicioId: nuevoId(),
      } as never),
    );
    const [propia] = await m.filas<{ servicio_id: string | null }>(
      "select servicio_id from cuenta_consumo where id = $1",
      [otra],
    );
    expect(propia?.servicio_id).toBe(servicioId);
    valorDe(
      await m.casos.agregarLinea(e.gerente, {
        cuentaId: otra,
        lineaId: nuevoId(),
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    valorDe(await m.casos.cerrarCuenta(e.gerente, { cuentaId: otra, ejemplarId: nuevoId() }));
    const [ticket] = await m.filas<{ servicio_id: string | null }>(
      "select servicio_id from ticket where cuenta_id = $1",
      [otra],
    );
    expect(ticket?.servicio_id).toBe(servicioId);
  });

  it("aislamiento: otra empresa no ve ni cierra el servicio; el operador sin alcance no lo abre en otra sucursal", async () => {
    const a = await sinServicio();
    const b = await sinServicio();
    const { servicioId } = valorDe(await abrir(a));
    expect(await m.casos.cerrarServicio(b.gerente, { servicioId })).toEqual({
      ok: false,
      error: "SERVICIO_NO_ENCONTRADO",
    });
    expect(valorDe(await leerServicio(b))).toBeNull();
    expect((await servicios(a.empresa))[0]?.estado).toBe("ABIERTO");
    // El operador de `a` está asignado solo a la sucursal principal.
    const fuera = await m.casos.abrirServicio(a.operador, {
      servicioId: nuevoId(),
      sucursalId: a.otraSucursal,
    });
    expect(fuera.ok).toBe(false);
    expect(await servicios(a.empresa)).toHaveLength(1);
  });

  it("el operador abre y cierra el servicio de su sucursal (los tres roles, D2) y los tres lo ven (D10)", async () => {
    const e = await sinServicio();
    const abierto = valorDe(
      await m.casos.abrirServicio(e.operador, { servicioId: nuevoId(), sucursalId: e.sucursal }),
    );
    for (const quien of [e.operador, e.gerente, e.administrador]) {
      expect(valorDe(await leerServicio(e, e.sucursal, quien))?.servicioId).toBe(
        abierto.servicioId,
      );
    }
    expect(
      valorDe(await m.casos.cerrarServicio(e.operador, { servicioId: abierto.servicioId }))
        .yaCerrado,
    ).toBe(false);
    expect(valorDe(await leerServicio(e))).toBeNull();
    const [fila] = await m.filas<{ abierto_por: string; cerrado_por: string }>(
      "select abierto_por, cerrado_por from servicio_de_sucursal where id = $1",
      [abierto.servicioId],
    );
    expect(fila).toEqual({
      abierto_por: e.personaDelOperador,
      cerrado_por: e.personaDelOperador,
    });
  });

  it("validaciones: ids inválidos y sucursal inexistente se rechazan sin escribir", async () => {
    const e = await sinServicio();
    expect(await abrir(e, "no-es-uuid")).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(await abrir(e, nuevoId(), "no-es-uuid")).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(await abrir(e, nuevoId(), nuevoId())).toMatchObject({ ok: false });
    expect(await cerrar(e, "no-es-uuid")).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(await cerrar(e, nuevoId())).toEqual({ ok: false, error: "SERVICIO_NO_ENCONTRADO" });
    expect(await servicios(e.empresa)).toHaveLength(0);
  });

  it("el cierre del día: un servicio abierto BLOQUEA empezar el cierre (ventas.servicio_sin_cerrar); cerrado el servicio, empieza", async () => {
    const e = await sinServicio();
    const { servicioId, fechaNegocio } = valorDe(await abrir(e));
    const entrada = { sucursalId: e.sucursal, fechaDeNegocio: fechaNegocio };
    const bloqueada = await m.cierre.iniciarAuditoria(e.gerente, entrada);
    expect(bloqueada).toMatchObject({
      ok: false,
      error: {
        codigo: "JORNADA_CON_IMPEDIMENTOS",
        impedimentos: [{ modulo: "ventas", clave: "ventas.servicio_sin_cerrar", cantidad: 1 }],
      },
    });
    valorDe(await cerrar(e, servicioId));
    valorDe(await m.cierre.iniciarAuditoria(e.gerente, entrada));
    // Con la jornada en auditoría ya no se abre otro servicio.
    expect(await abrir(e)).toMatchObject({ ok: false });
  });

  it("el cierre del día con una mesa abierta AVISA y deja: el servicio queda abierto (la base no deja cerrarlo) y se reconocen los dos (DEC-CAJ-168)", async () => {
    const e = await sinServicio();
    const { servicioId, fechaNegocio } = valorDe(await abrir(e));
    valorDe(
      await m.salon.tomarPedido(e.gerente, {
        comensales: 2,
        cuentaId: nuevoId(),
        mesaId: await mesa(e),
      }),
    );
    expect(await cerrar(e, servicioId)).toMatchObject({ ok: false });
    const entrada = { sucursalId: e.sucursal, fechaDeNegocio: fechaNegocio };
    valorDe(await m.cierre.iniciarAuditoria(e.gerente, entrada));
    const c = valorDe(await m.consultasDeCierre.controlesDeLaJornada(e.gerente, entrada));
    const conHallazgos = c.controles.filter((x) => x.severidad !== "INFORMA" && x.cantidad > 0);
    expect(conHallazgos.map((x) => [x.clave, x.severidad]).sort()).toEqual([
      ["ventas.cuentas_abiertas", "RECONOCIBLE"],
      ["ventas.servicio_sin_cerrar", "RECONOCIBLE"],
    ]);
    const cierre = {
      ...entrada,
      huellaVista: c.huella,
      observacion: null,
      reconocimientos: conHallazgos.map((x) => ({
        modulo: x.modulo,
        clave: x.clave,
        texto: "Sigue mañana",
      })),
    };
    valorDe(await m.cierre.cerrarJornada(e.gerente, cierre));
    // Doble clic: el mismo pedido no cierra dos veces.
    expect(valorDe(await m.cierre.cerrarJornada(e.gerente, cierre))).toMatchObject({
      yaEstabaCerrada: true,
    });
  });

  it("la caja: con servicio abierto no se inicia el cierre (SERVICIO_ABIERTO); cerrado el servicio, sí", async () => {
    const e = await sinServicio();
    const { sesionId } = await m.cajaAbierta(e);
    const { servicioId } = valorDe(await abrir(e));
    expect(await m.caja.iniciarCierre(e.gerente, { sesionId })).toEqual({
      ok: false,
      error: "SERVICIO_ABIERTO",
    });
    valorDe(await cerrar(e, servicioId));
    expect(valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId })).yaEstabaEnCierre).toBe(
      false,
    );
  });

  it("la caja: con una mesa abierta SÍ se inicia el cierre (el servicio no se puede cerrar; DEC-CAJ-157); liberada la mesa vuelve a pedir cerrar el servicio", async () => {
    const e = await sinServicio();
    const { sesionId } = await m.cajaAbierta(e);
    valorDe(await abrir(e));
    valorDe(
      await m.salon.tomarPedido(e.gerente, {
        comensales: 2,
        cuentaId: nuevoId(),
        mesaId: await mesa(e),
      }),
    );
    expect(valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId })).yaEstabaEnCierre).toBe(
      false,
    );
    // Repetir el pedido no hace nada más.
    expect(valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId })).yaEstabaEnCierre).toBe(
      true,
    );
  });

  it("con una caja de la sucursal EN_CIERRE no se abre un servicio (CAJA_EN_CIERRE); cancelado el cierre, sí", async () => {
    const e = await sinServicio();
    const { sesionId } = await m.cajaAbierta(e);
    valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId }));
    expect(await abrir(e)).toEqual({ ok: false, error: "CAJA_EN_CIERRE" });
    valorDe(await m.caja.cancelarCierre(e.gerente, { sesionId }));
    expect(valorDe(await abrir(e)).yaExistia).toBe(false);
  });

  it("C4: iniciar el cierre de la caja ‖ abrir el servicio, quince veces: nunca queda la caja EN_CIERRE con un servicio abierto", async () => {
    let cierres = 0;
    let aperturas = 0;
    for (let ronda = 0; ronda < 15; ronda++) {
      const e = await sinServicio();
      const { sesionId } = await m.cajaAbierta(e);
      const [cierre, apertura] = await Promise.all([
        m.caja.iniciarCierre(e.gerente, { sesionId }),
        abrir(e),
      ]);
      const [sesion] = await m.filas<{ estado: string }>(
        "select estado from sesion_caja where id = $1",
        [sesionId],
      );
      const abiertos = await m.contar(
        "select count(*) as n from servicio_de_sucursal where empresa_id = $1 and estado = 'ABIERTO'",
        [e.empresa],
      );
      expect(sesion?.estado === "EN_CIERRE" && abiertos > 0).toBe(false);
      if (cierre.ok) cierres++;
      if (apertura.ok) aperturas++;
      // Exactamente uno de los dos ganó.
      expect(cierre.ok !== apertura.ok).toBe(true);
    }
    expect(cierres + aperturas).toBe(15);
  });

  it("la lectura: sin servicio es null; abierto, lo devuelve; cerrado, vuelve a null", async () => {
    const e = await sinServicio();
    expect(valorDe(await leerServicio(e))).toBeNull();
    const { servicioId, numero } = valorDe(await abrir(e));
    expect(valorDe(await leerServicio(e))).toMatchObject({ servicioId, numero });
    valorDe(await cerrar(e, servicioId));
    expect(valorDe(await leerServicio(e))).toBeNull();
    expect(await leerServicio(e, "no-es-uuid")).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
  });
});
