import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { ventasDeLosCobrosDeLaComposicion } from "../../src/composicion/ventas-de-los-cobros";
import { armarExportarCajaDelDia } from "../../src/modulos/caja/casos-de-uso/exportar-caja-del-dia";
import { REGLAS_DE_CAJA, armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import {
  cobrarComoVentas,
  crearMundoDeCobro,
  entradaDeCobro,
  importe,
  origenNuevo,
  type MundoDeCobro,
} from "./caja-cobrar-apoyo";
import {
  armarCierreConCaja,
  conteoDe,
  cerrarElDia,
  empezarElCierre,
  jornadaConCobros,
  ticketsFalsos,
  type CobroDePrueba,
  type OpcionesDeJornada,
} from "./caja-cierre-del-dia-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * La descarga de la caja del día contra la base real (lo que se lee; el archivo se arma aparte): coincide con el Cierre del día, permisos, aislamiento, un día ya cerrado, repetición (dos
 * descargas iguales dejan dos registros de auditoría y no tocan la caja), concurrencia con un cobro y tope.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("caja: exportación de la caja del día", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let cierre: ReturnType<typeof armarCierreConCaja>;
  const tickets = ticketsFalsos();

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    caja = armarCaja(entorno, REGLAS_DE_CAJA, tickets);
    cierre = armarCierreConCaja(entorno, tickets);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const COBROS: readonly CobroDePrueba[] = [
    { medio: "EFECTIVO", importe: "1000.10" },
    { medio: "TARJETA_DEBITO", cuenta: "terminal", importe: "500.25" },
  ];
  const mundo = (opciones = {}) => crearMundoDeCobro(entornoBase, dueno, caja, opciones);
  const listo = (m: MundoDeCobro, opciones: OpcionesDeJornada = {}) =>
    jornadaConCobros(entorno, caja, m, COBROS, { tickets, ...opciones });
  const auditorias = async (m: MundoDeCobro) =>
    (
      await dueno.query<{ despues: Record<string, unknown> }>(
        "select despues from auditoria_empresa where empresa_id = $1 and accion = 'CAJA_DEL_DIA_EXPORTADA'",
        [m.empresa],
      )
    ).rows;
  const cajaDe = async (m: MundoDeCobro) =>
    (
      await dueno.query<{ n: string; total: string | null }>(
        "select count(*)::text as n, sum(importe)::text as total from movimiento_caja where empresa_id = $1",
        [m.empresa],
      )
    ).rows;

  it("coincide con la conciliación del Cierre del día y trae los movimientos, con el día abierto y ya cerrado", async () => {
    const m = await mundo();
    const j = await listo(m);
    const abierto = await caja.casos.exportarCajaDelDia(j.ctx(30), j.entrada);
    const pantalla = await caja.consultas.conciliacionDeLaJornada(j.ctx(30), j.entrada);
    if (!abierto.ok || !pantalla.ok) throw new Error("se esperaba ok");
    // Con todas las cajas cerradas y sin conteo ciego, el archivo dice lo mismo que la pantalla.
    expect(abierto.valor.conciliacion).toEqual(pantalla.valor);
    expect(abierto.valor.fechaDeNegocio).toBe(j.fecha);

    await empezarElCierre(cierre, j);
    expect((await cerrarElDia(cierre, j)).ok).toBe(true);
    const cerrado = await caja.casos.exportarCajaDelDia(j.ctx(90), j.entrada);
    if (!cerrado.ok) throw new Error(JSON.stringify(cerrado.error));
    expect(cerrado.valor.conciliacion.estadoDeLaJornada).toBe("CERRADA");
    expect(cerrado.valor.conciliacion.lineas.map((l) => l.registrado?.monto).sort()).toEqual(
      pantalla.valor.lineas.map((l) => l.registrado.monto).sort(),
    );
  });

  it("permisos: el operador no descarga, y no queda auditado", async () => {
    const m = await mundo({ rol: "OPERADOR", asignarALaSucursal: true });
    const j = await listo(m);
    expect(codigoDe(await caja.casos.exportarCajaDelDia(j.ctx(30), j.entrada))).toBe("SIN_PERMISO");
    expect(await auditorias(m)).toHaveLength(0);
  });

  it("aislamiento: con la sucursal de otra empresa no sale ningún dato de ella", async () => {
    const a = await mundo();
    const j = await listo(a);
    const b = await mundo();
    const otra = await caja.casos.exportarCajaDelDia(conAhora(b.ctx(), j.ctx(30).ahora), j.entrada);
    if (otra.ok) {
      expect(otra.valor.conciliacion.lineas).toEqual([]);
      expect(otra.valor.movimientos).toEqual([]);
    }
    expect(await auditorias(a)).toHaveLength(0);
  });

  it("una fecha mal formada se rechaza", async () => {
    const m = await mundo();
    const j = await listo(m);
    expect(
      codigoDe(
        await caja.casos.exportarCajaDelDia(j.ctx(30), {
          sucursalId: m.sucursal,
          fechaDeNegocio: "",
        }),
      ),
    ).toBe("FECHA_INVALIDA");
  });

  it("I6: exportar dos veces el mismo día da lo mismo, deja dos registros de auditoría sin los datos y no cambia la caja", async () => {
    const m = await mundo();
    const j = await listo(m);
    const antes = await cajaDe(m);
    const [uno, dos] = await Promise.all([
      caja.casos.exportarCajaDelDia(j.ctx(30), j.entrada),
      caja.casos.exportarCajaDelDia(j.ctx(30), j.entrada),
    ]);
    expect(uno.ok).toBe(true);
    expect(dos).toEqual(uno);
    const registros = await auditorias(m);
    expect(registros).toHaveLength(2);
    expect(Object.keys(registros[0]?.despues ?? {}).sort()).toEqual([
      "fechaDeNegocio",
      "filasDeCobros",
      "filasDeMovimientos",
      "filasDeResumen",
      "sucursal",
    ]);
    expect(await cajaDe(m)).toEqual(antes);
  });

  it("concurrencia: un cobro a la vez que la descarga deja una foto entera, la de antes o la de después", async () => {
    const m = await mundo();
    const j = await listo(m, { sinCerrar: true });
    const [salida, cobrado] = await Promise.all([
      caja.casos.exportarCajaDelDia(j.ctx(30), j.entrada),
      cobrarComoVentas(
        entorno,
        conAhora(j.ctx(30), new Date(instanteLocal(1, "11:00").getTime())),
        entradaDeCobro(m, {
          origen: origenNuevo("otro.tipo"),
          medioDePagoId: m.medios["EFECTIVO"],
          cuentaDeCobroId: null,
          importe: importe("200.00"),
        }),
      ),
    ]);
    expect(cobrado.ok).toBe(true);
    if (!salida.ok) throw new Error(JSON.stringify(salida.error));
    const efectivo = salida.valor.conciliacion.lineas.find((l) => l.medioTipo === "EFECTIVO");
    // Fondo 1000 + 1000,10, con o sin el cobro nuevo: registrado y cobrado cambian juntos.
    expect([
      ["2000.10", "1000.10"],
      ["2200.10", "1200.10"],
    ]).toContainEqual([efectivo?.registrado?.monto, efectivo?.cobrado?.monto]);
    expect(salida.valor.fechaDeNegocio).toBe(j.fecha);
  });

  /** El interruptor lo cambia la pantalla de configuración: acá lo pone el dueño de la base, sin el disparador que exige la persona del contexto. */
  const encenderConteoCiego = async (m: MundoDeCobro) => {
    await dueno.query(
      "alter table interruptor_de_empresa disable trigger interruptor_de_empresa_alta",
    );
    try {
      await dueno.query(
        "insert into interruptor_de_empresa (empresa_id, clave, numero, encendido, cambiado_por) values ($1, 'conteo_ciego', 1, true, $2)",
        [m.empresa, m.persona],
      );
    } finally {
      await dueno.query(
        "alter table interruptor_de_empresa enable trigger interruptor_de_empresa_alta",
      );
    }
  };
  const efectivoExportado = async (j: Awaited<ReturnType<typeof listo>>) => {
    const r = await caja.casos.exportarCajaDelDia(j.ctx(40), j.entrada);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.conciliacion.lineas.find((l) => l.medioTipo === "EFECTIVO");
  };

  it("con una caja sin cerrar no hay conteo: «Declarado» y «Diferencia» vacíos y «Sin declarar», nunca un faltante", async () => {
    const m = await mundo();
    const j = await listo(m, { sinCerrar: true });
    expect(await efectivoExportado(j)).toMatchObject({
      registrado: { monto: "2000.10" },
      declarado: null,
      diferencia: null,
      estadoDeConteo: "SIN_DATO",
    });
  });

  it("conteo ciego: sin confirmar no sale lo esperado (abierta ni contando); confirmado el conteo, sale", async () => {
    const m = await mundo();
    await encenderConteoCiego(m);
    const j = await listo(m, { sinCerrar: true });
    const oculto = { registrado: null, cobrado: null, devuelto: null, diferencia: null };
    expect(await efectivoExportado(j)).toMatchObject(oculto);
    // La hoja «Cobros» tampoco: sumando sus importes se sacaría lo esperado.
    const ciegos = await caja.casos.exportarCajaDelDia(j.ctx(30), j.entrada);
    if (!ciegos.ok) throw new Error(JSON.stringify(ciegos.error));
    expect(ciegos.valor.cobros.map((c) => c.importe)).toEqual([null, null]);
    const cierre = await caja.casos.iniciarCierre(j.ctx(31), { sesionId: j.sesionId });
    if (!cierre.ok) throw new Error(JSON.stringify(cierre.error));
    expect(await efectivoExportado(j)).toMatchObject(oculto);
    const conteo = await caja.casos.declararConteo(j.ctx(32), {
      sesionId: j.sesionId,
      intento: claveNueva(),
      declaracionesVistas: 0,
      conteo: conteoDe("2000.00"),
      otros: [
        {
          medioDePagoId: m.medios.TARJETA_DEBITO,
          cuentaDeCobroId: m.cuentas.terminal,
          contado: pesos("500.25"),
        },
      ],
    });
    if (!conteo.ok) throw new Error(JSON.stringify(conteo.error));
    expect(await efectivoExportado(j)).toMatchObject({
      registrado: { monto: "2000.10" },
      cobrado: { monto: "1000.10" },
      declarado: null,
      diferencia: null,
    });
  });

  it("lo devuelto no es anulado: sale en «Devuelto», una sola vez, y «Anulado» queda en no", async () => {
    const m = await mundo();
    const j = await listo(m, { sinCerrar: true });
    const origen = j.origenes[0] as { tipo: string; id: string };
    const devuelto = await caja.casos.devolverDinero(j.ctx(31), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      cobranzaId: origen.id,
      lineas: [
        {
          medioDePagoId: m.medios.EFECTIVO,
          cuentaDeCobroId: null,
          importe: pesos("1000.10"),
        },
      ],
      motivo: "Se canceló",
    });
    if (!devuelto.ok) throw new Error(JSON.stringify(devuelto.error));
    const r = await caja.casos.exportarCajaDelDia(j.ctx(40), j.entrada);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    const cobro = r.valor.cobros.find((c) => c.cobro.origen.id === origen.id);
    expect(cobro?.cobro.movimientoAnulado).toBe(false);
    expect(cobro?.devuelto).toEqual(importe("1000.10"));
    expect(r.valor.cobros.filter((c) => c.devuelto !== null)).toHaveLength(1);
  });

  it("tope: por encima no sale un archivo cortado ni queda auditado", async () => {
    const m = await mundo();
    const j = await listo(m);
    const exportar = armarExportarCajaDelDia(
      {
        transacciones: entorno,
        reglas: REGLAS_DE_CAJA,
        tickets,
        ventasDeLosCobros: ventasDeLosCobrosDeLaComposicion,
      },
      1,
    );
    expect(codigoDe(await exportar(j.ctx(30), j.entrada))).toBe(
      "EXPORTACION_DE_CAJA_DEMASIADO_GRANDE",
    );
    expect(await auditorias(m)).toHaveLength(0);
  });
});
