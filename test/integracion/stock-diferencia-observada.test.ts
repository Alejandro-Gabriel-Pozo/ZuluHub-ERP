import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type {
  DiferenciaObservada,
  FilaDeDiferenciaObservada,
} from "../../src/modulos/stock/publico";
import type { BaseDePruebas } from "./global";
import { escribirMovimiento } from "./stock-apoyo";
import {
  montarStock,
  nuevoId,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";
import { conReloj, contarEn, hace } from "./stock-conteo-hora-apoyo";

/**
 * La «diferencia observada» por ingrediente, depósito y período (PR-STK-OBS, DEC-STK-022) contra una base real: los escenarios de CONSULTA del
 * brief (§7 bis: 6, 9, 10a a 10d, 11, 12, 13, 17 a 19, la frontera de las 04:00 y la concurrencia), el permiso `costos.ver` decidido en el servidor,
 * el aislamiento entre empresas y sucursales, y que la consulta NO escribe nada. Los números de cálculo exactos viven en las pruebas puras
 * (`dominio/diferencia-observada.test.ts`); acá se arma el libro de verdad: compras y conteos por los casos de uso, ventas y producción con SQL del
 * dueño (lo escriben otros módulos), cada cosa con su hora. El reloj de cada paso es `hace(minutos)` desde `AHORA_DE_PRUEBA` (09:00 en Argentina
 * del 11/10/2026); el corte del día es a las 04:00 (`hace(-300)`).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const b = (): BaseDePruebas => {
  if (base === null) throw new Error("sin base de pruebas");
  return base;
};

const DIA = "2026-10-11";

describe.skipIf(base === null)("stock: diferencia observada (consulta)", () => {
  let c: MontajeDeStock;
  let e: EscenarioDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(b());
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una compra con costo, por el caso de uso, a la hora `minutos`. */
  const compra = async (
    m: EscenarioDeStock,
    dep: string,
    producto: string,
    cantidad: string,
    minutos: number,
    costo: string | null = "9",
    unidadId = "UNIDAD",
  ) =>
    valorDe(
      await c.casos.registrarEntrada(conReloj(m.gerente, hace(minutos)), {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        renglones: [
          {
            productoId: producto,
            cantidad,
            unidadId,
            ...(costo === null ? {} : { costoUnitario: costo }),
          },
        ],
      }),
    );

  /** Un movimiento de otro módulo (venta, producción, devolución al proveedor) escrito con SQL del dueño, con su hora exacta. */
  const delLibro = async (
    m: EscenarioDeStock,
    datos: Readonly<{
      dep: string;
      articulo: string;
      cantidad: string;
      minutos: number;
      motivo: string;
      composicion?: string;
    }>,
  ): Promise<string> => {
    const clase = datos.cantidad.startsWith("-") ? "SALIDA" : "ENTRADA";
    const origen =
      datos.motivo === "VENTA"
        ? { tipo: "EJEMPLAR_DE_TICKET", id: nuevoId() }
        : datos.motivo === "DEVOLUCION_A_PROVEEDOR"
          ? { tipo: "DEVOLUCION_A_PROVEEDOR", id: nuevoId() }
          : { tipo: "TRANSFORMACION", id: nuevoId() };
    await c.dueno.query("begin");
    try {
      const escrito = await escribirMovimiento(
        async (texto, parametros) => {
          const r = await c.dueno.query(texto, parametros);
          return { ok: true, filas: r.rowCount ?? 0, rows: r.rows as Record<string, unknown>[] };
        },
        m.empresa,
        {
          clase,
          motivo: datos.motivo,
          deposito: datos.dep,
          persona: m.personaDelGerente,
          accion:
            datos.motivo === "VENTA"
              ? "cuentas.cerrar"
              : datos.motivo === "DEVOLUCION_A_PROVEEDOR"
                ? "stock.registrar_salida"
                : "transformaciones.cerrar",
          origen,
          hechoEn: hace(datos.minutos).toISOString(),
          ...(datos.motivo === "VENTA" ? { fechaDeNegocio: DIA } : {}),
          renglones: [
            {
              articulo: datos.articulo,
              cantidad: datos.cantidad,
              ...(datos.composicion === undefined ? {} : { composicion: datos.composicion }),
            },
          ],
        },
      );
      if (!escrito.resultado.ok)
        throw new Error(`la base rechazó el movimiento: ${JSON.stringify(escrito.resultado)}`);
      await c.dueno.query("commit");
      return escrito.id;
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
  };

  /** La anulación de una venta (la escribe ventas al anular el ticket): el espejo exacto, con SQL del dueño. */
  const anularVenta = async (
    m: EscenarioDeStock,
    datos: Readonly<{
      dep: string;
      articulo: string;
      cantidad: string;
      minutos: number;
      venta: string;
    }>,
  ): Promise<void> => {
    await c.dueno.query("begin");
    try {
      const escrito = await escribirMovimiento(
        async (texto, parametros) => {
          const r = await c.dueno.query(texto, parametros);
          return { ok: true, filas: r.rowCount ?? 0, rows: r.rows as Record<string, unknown>[] };
        },
        m.empresa,
        {
          clase: "ANULACION",
          motivo: "ANULACION",
          deposito: datos.dep,
          persona: m.personaDelGerente,
          accion: "stock.anular",
          anulaA: datos.venta,
          detalle: "Ticket anulado",
          hechoEn: hace(datos.minutos).toISOString(),
          renglones: [{ articulo: datos.articulo, cantidad: datos.cantidad }],
        },
      );
      if (!escrito.resultado.ok)
        throw new Error(`la base rechazó la anulación: ${JSON.stringify(escrito.resultado)}`);
      await c.dueno.query("commit");
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
  };

  /** Un conteo completo de un artículo: se abre, se cuenta con hora `minutos` y se aplica un minuto después (con motivo si hay diferencia). */
  const contar = async (
    m: EscenarioDeStock,
    dep: string,
    producto: string,
    cantidad: string,
    minutos: number,
    motivo?: "MERMA" | "DEVOLUCION_DE_CLIENTE",
    unidadId = "UNIDAD",
  ): Promise<string> => {
    const reloj = conReloj(m.gerente, hace(minutos));
    const id = valorDe(
      await c.casos.abrirConteo(reloj, { id: nuevoId(), depositoId: dep }),
    ).conteoId;
    valorDe(
      await contarEn(c, reloj, id, producto, cantidad, { contadoEn: hace(minutos), unidadId }),
    );
    valorDe(
      await c.aplicarConteo(
        conReloj(m.gerente, hace(minutos + 1)),
        id,
        motivo === undefined ? undefined : [{ productoId: producto, motivo }],
      ),
    );
    return id;
  };

  const consulta = (
    quien: ContextoOperativo,
    entrada: Readonly<{ sucursalId: string; depositoId?: string; desde?: string; hasta?: string }>,
  ) =>
    c.consultas.diferenciaObservadaPorIngrediente(quien, {
      desde: DIA,
      hasta: DIA,
      ...entrada,
    });

  const lista = async (
    quien: ContextoOperativo,
    entrada: Parameters<typeof consulta>[1],
  ): Promise<readonly FilaDeDiferenciaObservada[]> => {
    const r: DiferenciaObservada = valorDe(await consulta(quien, entrada));
    if (r.estado !== "LISTA") throw new Error(`rechazada: ${r.motivo}`);
    expect(r.moneda).toBe("ARS");
    return r.filas;
  };

  const filaDe = async (m: EscenarioDeStock, dep: string, articulo: string) => {
    const filas = await lista(m.gerente, { sucursalId: m.sucursal, depositoId: dep });
    const fila = filas.find((f) => f.articuloId === articulo);
    if (fila === undefined) throw new Error("sin fila");
    return fila;
  };

  /** La base del brief en chico: inicial 10, compras 40, ventas 30 (teórico 20). Devuelve el depósito y el artículo. */
  const libroBase = async (
    m: EscenarioDeStock,
    contadoFinal: string,
    motivo?: "MERMA" | "DEVOLUCION_DE_CLIENTE",
  ) => {
    const dep = await c.deposito(m);
    const a = await c.articulo(m);
    await compra(m, dep, a.producto, "10", -200);
    await contar(m, dep, a.producto, "10", -190);
    await compra(m, dep, a.producto, "40", -180);
    await delLibro(m, {
      dep,
      articulo: a.articulo,
      cantidad: "-30",
      minutos: -170,
      motivo: "VENTA",
    });
    await contar(m, dep, a.producto, contadoFinal, -100, motivo);
    return { dep, ...a };
  };

  it("prueba 1 (cierra solo): dado un libro con compra, venta y dos conteos, cuando se consulta, entonces el faltante coincide con la diferencia del conteo", async () => {
    const { dep, articulo } = await libroBase(e, "18", "MERMA");
    const fila = await filaDe(e, dep, articulo);
    expect(fila.estado).toBe("CON_DATO");
    expect(fila.motivo).toBeNull();
    expect(fila.periodos).toHaveLength(1);
    expect(fila.periodos[0]).toMatchObject({
      existenciaInicial: "10.0000",
      comprasNetas: "40.0000",
      consumoTeorico: "30.0000",
      existenciaTeoricaFinal: "20.0000",
      contadaFinal: "18.0000",
      faltante: "2.0000",
      porcentaje: "6.7",
      valor: "18.00",
      libroCambioDespuesDelConteo: false,
      ventasSinReceta: null,
      fechaDesde: DIA,
      fechaHasta: DIA,
      duracionDias: 0,
    });
    const diferencia = await c.filas<{ diferencia_bruta: string }>(
      "select diferencia_bruta::text from conteo_diferencia where articulo_id = $1 order by contado_en desc limit 1",
      [articulo],
    );
    // Una sola conversión de signo: el faltante es la diferencia del conteo con el signo dado vuelta.
    expect(diferencia[0]?.diferencia_bruta).toBe("-2.0000");
    expect(fila.posicionEnRanking).not.toBeNull();
  });

  it("escenario 6 y 19: dado un artículo con un solo conteo en un depósito y dos en otro, entonces el primero dice «faltan conteos» con todo vacío y el otro no lo completa", async () => {
    const m = await c.escenario();
    const cocina = await c.deposito(m);
    const camara = await c.deposito(m);
    const a = await c.articulo(m);
    await compra(m, cocina, a.producto, "10", -200);
    await compra(m, camara, a.producto, "5", -200);
    await contar(m, cocina, a.producto, "10", -190);
    await contar(m, camara, a.producto, "5", -185);
    await contar(m, cocina, a.producto, "10", -100);
    const filas = await lista(m.gerente, { sucursalId: m.sucursal });
    const deCocina = filas.find((f) => f.depositoId === cocina);
    const deCamara = filas.find((f) => f.depositoId === camara);
    expect(deCocina?.estado).toBe("CON_DATO");
    expect(deCocina?.periodos).toHaveLength(1);
    expect(deCamara).toMatchObject({
      estado: "SIN_DATO_SUFICIENTE",
      motivo: "FALTAN_CONTEOS",
      periodos: [],
      tendencia: null,
      factorObservado: null,
      recetaReal: null,
      posicionEnRanking: null,
    });
    // Sin ningún conteo también: solo compras y ventas.
    const sinConteo = await c.articulo(m);
    await compra(m, cocina, sinConteo.producto, "10", -60);
    const otra = (await lista(m.gerente, { sucursalId: m.sucursal })).find(
      (f) => f.articuloId === sinConteo.articulo,
    );
    expect(otra?.estado).toBe("SIN_DATO_SUFICIENTE");
  });

  it("escenario 10a: dado una compra parcialmente anulada, entonces las compras son netas y el faltante es cero", async () => {
    const dep = await c.deposito(e);
    const a = await c.articulo(e);
    await compra(e, dep, a.producto, "10", -200);
    await contar(e, dep, a.producto, "10", -190);
    const anulable = await compra(e, dep, a.producto, "10", -180);
    await compra(e, dep, a.producto, "30", -175);
    valorDe(
      await c.casos.anularMovimiento(conReloj(e.gerente, hace(-170)), {
        clave: nuevoId(),
        movimientoId: anulable.movimientoId,
        detalle: "Cargada dos veces",
      }),
    );
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-30",
      minutos: -160,
      motivo: "VENTA",
    });
    await contar(e, dep, a.producto, "10", -100);
    const p = (await filaDe(e, dep, a.articulo)).periodos[0];
    expect(p).toMatchObject({
      comprasNetas: "30.0000",
      consumoTeorico: "30.0000",
      faltante: "0.0000",
    });
  });

  it("anulaciones de venta restan del consumo teórico (prueba 4)", async () => {
    const dep = await c.deposito(e);
    const a = await c.articulo(e);
    await compra(e, dep, a.producto, "50", -200);
    await contar(e, dep, a.producto, "50", -190);
    const venta = await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-30",
      minutos: -180,
      motivo: "VENTA",
    });
    await anularVenta(e, { dep, articulo: a.articulo, cantidad: "30", minutos: -170, venta });
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-10",
      minutos: -160,
      motivo: "VENTA",
    });
    await contar(e, dep, a.producto, "40", -100);
    const p = (await filaDe(e, dep, a.articulo)).periodos[0];
    expect(p).toMatchObject({
      consumoTeorico: "10.0000",
      ajustesManualesNetos: "0.0000",
      faltante: "0.0000",
    });
  });

  it("escenario 10b: dado una devolución al proveedor, entonces las compras son netas", async () => {
    const dep = await c.deposito(e);
    const a = await c.articulo(e);
    await compra(e, dep, a.producto, "10", -200);
    await contar(e, dep, a.producto, "10", -190);
    await compra(e, dep, a.producto, "40", -180);
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-5",
      minutos: -175,
      motivo: "DEVOLUCION_A_PROVEEDOR",
    });
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-30",
      minutos: -170,
      motivo: "VENTA",
    });
    await contar(e, dep, a.producto, "15", -100);
    const p = (await filaDe(e, dep, a.articulo)).periodos[0];
    expect(p).toMatchObject({ comprasNetas: "35.0000", faltante: "0.0000" });
  });

  it("escenario 10c: dado un ajuste manual en el período, entonces el faltante es cero y el ajuste se muestra aparte", async () => {
    const dep = await c.deposito(e);
    const a = await c.articulo(e);
    await compra(e, dep, a.producto, "10", -200);
    await contar(e, dep, a.producto, "10", -190);
    await compra(e, dep, a.producto, "40", -180);
    valorDe(
      await c.casos.ajustar(conReloj(e.gerente, hace(-175)), {
        clave: nuevoId(),
        depositoId: dep,
        detalle: "Corrección",
        renglones: [
          { productoId: a.producto, cantidad: "2", unidadId: "UNIDAD", sentido: "RESTA" },
        ],
      }),
    );
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-30",
      minutos: -170,
      motivo: "VENTA",
    });
    await contar(e, dep, a.producto, "18", -100);
    const p = (await filaDe(e, dep, a.articulo)).periodos[0];
    expect(p).toMatchObject({
      ajustesManualesNetos: "-2.0000",
      faltante: "0.0000",
      comprasNetas: "40.0000",
    });
  });

  it("escenario 10d: dado una compra cargada en kilos de un artículo en gramos, entonces cuenta en gramos y el resultado es el mismo", async () => {
    const dep = await c.deposito(e);
    const a = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    await compra(e, dep, a.producto, "10000", -200, "0.009", "GRAMO");
    await contar(e, dep, a.producto, "10000", -190, undefined, "GRAMO");
    // El costo se declara solo en la unidad de stock: la compra en kilos va sin costo.
    await compra(e, dep, a.producto, "40", -180, null, "KILOGRAMO");
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-30000",
      minutos: -170,
      motivo: "VENTA",
    });
    await contar(e, dep, a.producto, "18000", -100, "MERMA", "GRAMO");
    const fila = await filaDe(e, dep, a.articulo);
    expect(fila.unidadId).toBe("GRAMO");
    expect(fila.periodos[0]).toMatchObject({
      comprasNetas: "40000.0000",
      faltante: "2000.0000",
      porcentaje: "6.7",
    });
  });

  it("escenario 11: dado producción en el período, entonces el consumo de producción entra al teórico, lo producido aparte y no aparece ningún «consumo real»", async () => {
    const dep = await c.deposito(e);
    const a = await c.articulo(e);
    await compra(e, dep, a.producto, "20", -200);
    await contar(e, dep, a.producto, "20", -190);
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "-8",
      minutos: -180,
      motivo: "CONSUMO_DE_TRANSFORMACION",
    });
    await delLibro(e, {
      dep,
      articulo: a.articulo,
      cantidad: "3",
      minutos: -175,
      motivo: "PRODUCTO_DE_TRANSFORMACION",
    });
    await contar(e, dep, a.producto, "15", -100);
    const fila = await filaDe(e, dep, a.articulo);
    expect(fila.periodos[0]).toMatchObject({
      consumoTeorico: "8.0000",
      produccionNeta: "3.0000",
      faltante: "0.0000",
      afectaVariasRecetas: false,
    });
    const claves = [...Object.keys(fila), ...Object.keys(fila.periodos[0] ?? {})];
    expect(claves.filter((k) => /real|causa/i.test(k))).toEqual(["recetaReal"]);
  });

  it("escenario 9: las ventas sin receta vienen vacías (no calculables) y la venta con receta marca su versión", async () => {
    const dep = await c.deposito(e);
    const carne = await c.articulo(e);
    const plato = await c.articulo(e, { clase: "VENDIBLE" });
    valorDe(
      await c.casos.guardarComposicion(e.gerente, {
        productoId: plato.producto,
        versionEsperada: 0,
        rinde: "1",
        componentes: [{ productoId: carne.producto, cantidad: "2", unidadId: "UNIDAD" }],
      }),
    );
    const receta = (
      await c.filas<{ id: string }>(
        "select id from composicion where producto_id = $1 order by numero desc limit 1",
        [plato.producto],
      )
    )[0]?.id as string;
    await compra(e, dep, carne.producto, "50", -200);
    await contar(e, dep, carne.producto, "50", -190);
    await delLibro(e, {
      dep,
      articulo: carne.articulo,
      cantidad: "-20",
      minutos: -180,
      motivo: "VENTA",
      composicion: receta,
    });
    await contar(e, dep, carne.producto, "29", -100, "MERMA");
    const p = (await filaDe(e, dep, carne.articulo)).periodos[0];
    expect(p).toMatchObject({
      ventasSinReceta: null,
      consumoTeorico: "20.0000",
      faltante: "1.0000",
      recetaCambio: false,
      afectaVariasRecetas: false,
    });
  });

  it("escenario 17 y 18: dado un traspaso entre dos depósitos de la sucursal, entonces cada fila muestra su traspaso aparte, sin sumar depósitos, y la Cámara sin consumo tiene valor sin porcentaje", async () => {
    const m = await c.escenario();
    const cocina = await c.deposito(m);
    const camara = await c.deposito(m);
    const a = await c.articulo(m);
    await compra(m, cocina, a.producto, "4", -250);
    await compra(m, camara, a.producto, "20", -250);
    await contar(m, cocina, a.producto, "4", -240);
    await contar(m, camara, a.producto, "20", -230);
    await compra(m, camara, a.producto, "40", -220);
    valorDe(
      await c.casos.transferir(conReloj(m.gerente, hace(-210)), {
        clave: nuevoId(),
        origenId: camara,
        destinoId: cocina,
        renglones: [{ productoId: a.producto, cantidad: "6", unidadId: "UNIDAD" }],
      }),
    );
    await delLibro(m, {
      dep: cocina,
      articulo: a.articulo,
      cantidad: "-8",
      minutos: -200,
      motivo: "VENTA",
    });
    await contar(m, cocina, a.producto, "2", -150);
    await contar(m, camara, a.producto, "53", -140, "MERMA");
    const filas = await lista(m.gerente, { sucursalId: m.sucursal });
    const deCocina = filas.find((f) => f.depositoId === cocina);
    const deCamara = filas.find((f) => f.depositoId === camara);
    expect(filas.filter((f) => f.articuloId === a.articulo)).toHaveLength(2);
    expect(deCocina?.periodos[0]).toMatchObject({
      traspasosNetos: "6.0000",
      comprasNetas: "0.0000",
      consumoTeorico: "8.0000",
      faltante: "0.0000",
    });
    expect(deCamara?.periodos[0]).toMatchObject({
      traspasosNetos: "-6.0000",
      comprasNetas: "40.0000",
      consumoTeorico: "0.0000",
      existenciaTeoricaFinal: "54.0000",
      faltante: "1.0000",
      porcentaje: null,
      sinConsumoParaComparar: true,
      valor: "9.00",
    });
    // Pedir la Cocina devuelve solo esa fila.
    const soloCocina = await lista(m.gerente, { sucursalId: m.sucursal, depositoId: cocina });
    expect(new Set(soloCocina.map((f) => f.depositoId))).toEqual(new Set([cocina]));
  });

  it("frontera de las 04:00: un conteo de cierre a las 03:59 es del día anterior y uno a las 04:01 del día; los movimientos se cortan por su instante", async () => {
    const m = await c.escenario();
    const antes = await c.deposito(m);
    const despues = await c.deposito(m);
    const a = await c.articulo(m);
    // El corte de la jornada de la sucursal: 04:00 (el escenario la crea con 00:00).
    await c.dueno.query("update sucursal set hora_de_corte = '04:00' where id = $1", [m.sucursal]);
    for (const dep of [antes, despues]) {
      await compra(m, dep, a.producto, "10", -420);
      await contar(m, dep, a.producto, "10", -410);
      await delLibro(m, {
        dep,
        articulo: a.articulo,
        cantidad: "-1",
        minutos: -302,
        motivo: "VENTA",
      });
    }
    await contar(m, antes, a.producto, "9", -301);
    await delLibro(m, {
      dep: despues,
      articulo: a.articulo,
      cantidad: "-1",
      minutos: -300,
      motivo: "VENTA",
    });
    await contar(m, despues, a.producto, "8", -299);
    const del11 = await lista(m.gerente, { sucursalId: m.sucursal });
    expect(del11.find((f) => f.depositoId === antes)?.estado).toBe("SIN_DATO_SUFICIENTE");
    expect(del11.find((f) => f.depositoId === despues)?.periodos[0]).toMatchObject({
      fechaHasta: DIA,
      consumoTeorico: "2.0000",
      faltante: "0.0000",
    });
    const del10 = await lista(m.gerente, {
      sucursalId: m.sucursal,
      desde: "2026-10-10",
      hasta: "2026-10-10",
    });
    expect(del10.find((f) => f.depositoId === antes)?.periodos[0]).toMatchObject({
      fechaHasta: "2026-10-10",
      consumoTeorico: "1.0000",
    });
    expect(del10.find((f) => f.depositoId === despues)?.estado).toBe("SIN_DATO_SUFICIENTE");
  });

  it("escenario 13 y prueba 6: el operador recibe «no permitido» del servidor; gerente y administrador ven el valor", async () => {
    const { dep, articulo } = await libroBase(e, "18", "MERMA");
    expect(await consulta(e.operador, { sucursalId: e.sucursal, depositoId: dep })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    for (const quien of [e.gerente, e.administrador]) {
      const filas = await lista(quien, { sucursalId: e.sucursal, depositoId: dep });
      expect(filas.find((f) => f.articuloId === articulo)?.periodos[0]?.valor).toBe("18.00");
    }
  });

  it("escenario 12 y prueba 7: aislamiento por empresa y por sucursal, depósito ajeno rechazado y alcance vacío sin nada", async () => {
    const m = await c.escenario();
    const otra = await c.escenario();
    const deCentro = await c.deposito(m);
    const deNorte = await c.deposito({ empresa: m.empresa, sucursal: m.otraSucursal });
    const a = await c.articulo(m);
    for (const dep of [deCentro, deNorte]) {
      await compra(m, dep, a.producto, "10", -200);
      await contar(m, dep, a.producto, "10", -190);
      await contar(m, dep, a.producto, "10", -100);
    }
    // Quien tiene solo Centro no ve Norte (lista vacía) y no ve la fila de Norte dentro de Centro.
    const centro = await lista(m.administradorDeUnaSucursal, { sucursalId: m.sucursal });
    expect(centro.map((f) => f.depositoId)).toEqual([deCentro]);
    expect(await lista(m.administradorDeUnaSucursal, { sucursalId: m.otraSucursal })).toEqual([]);
    // El gerente ve cada sucursal en su vista, por separado.
    expect(
      (await lista(m.gerente, { sucursalId: m.otraSucursal })).map((f) => f.depositoId),
    ).toEqual([deNorte]);
    // Un depósito de otra sucursal, inexistente o de otra empresa se rechaza.
    for (const depositoId of [deNorte, nuevoId(), await c.deposito(otra)]) {
      expect(valorDe(await consulta(m.gerente, { sucursalId: m.sucursal, depositoId }))).toEqual({
        estado: "RECHAZADA",
        motivo: "DEPOSITO_AJENO",
      });
    }
    // Otra empresa no aparece nunca, ni pidiendo su sucursal.
    expect(await lista(m.gerente, { sucursalId: otra.sucursal })).toEqual([]);
    expect(await lista(otra.gerente, { sucursalId: m.sucursal })).toEqual([]);
    // Alcance vacío: no ve nada.
    c.alcances.set(m.administrador.personaId as string, []);
    try {
      expect(await lista(m.administrador, { sucursalId: m.sucursal })).toEqual([]);
    } finally {
      c.alcances.delete(m.administrador.personaId as string);
    }
  });

  it("una entrada mal formada se rechaza sin leer nada", async () => {
    const mal = [
      { sucursalId: "no-es-un-id" },
      { sucursalId: e.sucursal, depositoId: "x" },
      { sucursalId: e.sucursal, desde: "2026-13-01" },
      { sucursalId: e.sucursal, desde: "2026-10-12", hasta: "2026-10-11" },
      { sucursalId: e.sucursal, hasta: "11/10/2026" },
    ];
    for (const entrada of mal) {
      expect(valorDe(await consulta(e.gerente, entrada))).toEqual({
        estado: "RECHAZADA",
        motivo: "ENTRADA_INVALIDA",
      });
    }
  });

  it("prueba 9: la consulta no escribe nada (receta, libro, costos y conteos quedan iguales)", async () => {
    await libroBase(e, "18", "MERMA");
    const tablas = [
      "composicion",
      "componente_de_composicion",
      "movimiento_de_stock",
      "renglon_de_movimiento",
      "saldo_de_stock",
      "costo_de_renglon",
      "costo_de_articulo",
      "conteo_fisico",
      "conteo_registro",
      "conteo_diferencia",
      "auditoria_empresa",
    ];
    const foto = async () => {
      const cuentas: number[] = [];
      for (const t of tablas)
        cuentas.push(
          await c.contar(`select count(*) as n from ${t} where empresa_id = $1`, [e.empresa]),
        );
      return cuentas;
    };
    const costos = () =>
      c.filas(
        "select articulo_id, deposito_id, costo_unitario::text, cantidad_valorizada::text from costo_de_articulo where empresa_id = $1 order by 1, 2",
        [e.empresa],
      );
    const antes = await foto();
    const costosAntes = await costos();
    await lista(e.gerente, { sucursalId: e.sucursal });
    await lista(e.administrador, { sucursalId: e.sucursal });
    expect(await foto()).toEqual(antes);
    expect(await costos()).toEqual(costosAntes);
  });

  it("prueba 8: leer mientras se registra una venta y se aplica un conteo da una foto entera (antes o después, nunca mezcla) y repetir sin cambios da lo mismo", async () => {
    const m = await c.escenario();
    const dep = await c.deposito(m);
    const a = await c.articulo(m);
    await compra(m, dep, a.producto, "10", -200);
    await contar(m, dep, a.producto, "10", -190);
    await compra(m, dep, a.producto, "40", -180);
    await delLibro(m, {
      dep,
      articulo: a.articulo,
      cantidad: "-30",
      minutos: -170,
      motivo: "VENTA",
    });
    await contar(m, dep, a.producto, "20", -150);
    const pedir = () => lista(m.gerente, { sucursalId: m.sucursal, depositoId: dep });
    const antes = await pedir();
    expect(await pedir()).toEqual(antes);
    const [durante] = await Promise.all([
      pedir(),
      (async () => {
        await delLibro(m, {
          dep,
          articulo: a.articulo,
          cantidad: "-5",
          minutos: -140,
          motivo: "VENTA",
        });
        await contar(m, dep, a.producto, "14", -100, "MERMA");
      })(),
    ]);
    const despues = await pedir();
    expect(despues).not.toEqual(antes);
    expect(despues[0]?.periodos).toHaveLength(2);
    expect(despues[0]?.periodos[1]).toMatchObject({ consumoTeorico: "5.0000", faltante: "1.0000" });
    // Una foto entera: el resultado leído a la vez es el de antes o el de después (o el intermedio coherente: la venta sin el conteo, que no
    // cambia ningún período porque el período nuevo recién existe con el conteo aplicado).
    expect([JSON.stringify(antes), JSON.stringify(despues)]).toContain(JSON.stringify(durante));
    expect(await pedir()).toEqual(despues);
  });
});
