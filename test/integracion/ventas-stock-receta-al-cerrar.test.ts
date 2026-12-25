import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { anularLineaEnTx, copiarLineaEnTx } from "../../src/modulos/ventas/publico";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_STOCK,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * B3 (dueño, 18/12/2026): la receta se mira al CERRAR la cuenta. Un plato que no tenía artículo ni receta cuando se agregó la línea y la recibe con la cuenta abierta descuenta al
 * cerrar, con la versión de receta vigente en ese momento (`composicion_id` del renglón). Lo que se prueba: el descuento y su versión, la venta sin receta que pasa sin descontar,
 * las copias COMPARTIDAS que no se reintentan, el clic doble y los dos cierres simultáneos (una sola salida), el cierre contra la carga de la receta (ninguna salida a medias) y que
 * anular el ticket devuelve exactamente lo descontado.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 900_000 });

describe.skipIf(base === null)("ventas con stock: la receta se mira al cerrar (B3)", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { stock: true, conexiones: 16 });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una empresa con su depósito de venta, un insumo con 100 en existencia y un plato SIN receta. */
  const mundoNuevo = async () => {
    const e = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    const insumo = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA" });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        renglones: [{ productoId: insumo.producto, cantidad: "100", unidadId: "UNIDAD" }],
      }),
    );
    return { e, dep, insumo };
  };
  const platoSinReceta = (e: EscenarioDeVentas) => m.productoVendible(e.empresa, "500");
  const guardarReceta = async (
    e: EscenarioDeVentas,
    plato: string,
    insumo: string,
    cantidad: string,
    versionEsperada: number,
  ) =>
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada,
        rinde: "1",
        componentes: [{ productoId: insumo, cantidad, unidadId: "UNIDAD" }],
      }),
    );
  const abrirConLinea = async (
    e: EscenarioDeVentas,
    producto: string,
    cantidad = "1",
    contexto: ContextoOperativo = e.gerente,
  ) => {
    const cuenta = nuevoId();
    const linea = nuevoId();
    valorDe(await m.casos.abrirCuenta(contexto, { cuentaId: cuenta, sucursalId: e.sucursal }));
    valorDe(
      await m.casos.agregarLinea(contexto, {
        cuentaId: cuenta,
        lineaId: linea,
        productoId: producto,
        opcionIds: [],
        cantidad,
      }),
    );
    return { cuenta, linea };
  };
  const cerrar = (e: EscenarioDeVentas, cuenta: string, ejemplarId = nuevoId()) =>
    m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId });
  const controla = async (lineaId: string) =>
    (
      await m.filas<{ c: boolean }>("select controla_stock as c from linea_cuenta where id = $1", [
        lineaId,
      ])
    )[0]?.c;
  const salidasDe = (ejemplarId: string, clase: "SALIDA" | "ANULACION" = "SALIDA") =>
    m.filas<{ id: string; anula_a: string | null }>(
      "select id, anula_a from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = $2",
      [ejemplarId, clase],
    );
  const renglonesDe = (movimientoId: string) =>
    m.filas<{ articulo_id: string; cantidad: string; composicion_id: string | null }>(
      "select articulo_id, cantidad::text as cantidad, composicion_id from renglon_de_movimiento where movimiento_id = $1 order by articulo_id",
      [movimientoId],
    );
  /** El id de la versión de composición con ese número de un producto. */
  const versionDeReceta = async (plato: string, numero: number) =>
    (
      await m.filas<{ id: string }>(
        "select id from composicion where producto_id = $1 and numero = $2",
        [plato, numero],
      )
    )[0]?.id;
  const existencia = (dep: string, articulo: string) => existenciaDe(m.dueno, dep, articulo);

  it("una receta cargada con la cuenta abierta descuenta al cerrar con la versión vigente en ese momento", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const { cuenta, linea } = await abrirConLinea(e, plato, "2");
    expect(await controla(linea)).toBe(false);

    await guardarReceta(e, plato, insumo.producto, "3", 0);
    await guardarReceta(e, plato, insumo.producto, "4", 1);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e, cuenta, ejemplarId));

    expect(await existencia(dep, insumo.articulo)).toBe("92.0000");
    const salidas = await salidasDe(ejemplarId);
    expect(salidas).toHaveLength(1);
    const renglones = await renglonesDe((salidas[0] as { id: string }).id);
    expect(renglones).toEqual([
      {
        articulo_id: insumo.articulo,
        cantidad: "-8.0000",
        composicion_id: await versionDeReceta(plato, 2),
      },
    ]);
  });

  it("sin receta al cerrar la venta pasa y no escribe nada en el libro", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const { cuenta } = await abrirConLinea(e, plato);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e, cuenta, ejemplarId));
    expect(await salidasDe(ejemplarId)).toHaveLength(0);
    expect(await existencia(dep, insumo.articulo)).toBe("100.0000");
  });

  it("una receta que se carga DESPUÉS de cerrar no toca el ticket ya emitido", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const { cuenta } = await abrirConLinea(e, plato);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e, cuenta, ejemplarId));
    await guardarReceta(e, plato, insumo.producto, "3", 0);
    expect(await salidasDe(ejemplarId)).toHaveLength(0);
    expect(await existencia(dep, insumo.articulo)).toBe("100.0000");
  });

  it("clic doble y dos cierres simultáneos: una sola salida y la existencia baja una sola vez", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const { cuenta } = await abrirConLinea(e, plato, "1");
    await guardarReceta(e, plato, insumo.producto, "3", 0);
    const ejemplares = [nuevoId(), nuevoId()];
    const dos = await Promise.all(ejemplares.map((id) => cerrar(e, cuenta, id)));
    expect(dos.some((r) => r.ok)).toBe(true);
    const salidas = (await Promise.all(ejemplares.map((id) => salidasDe(id)))).flat();
    expect(salidas).toHaveLength(1);
    expect(await existencia(dep, insumo.articulo)).toBe("97.0000");
    // Repetir el cierre ya hecho (mismo ejemplar) no suma otra salida.
    await cerrar(e, cuenta, ejemplares[0]);
    const despues = (await Promise.all(ejemplares.map((id) => salidasDe(id)))).flat();
    expect(despues).toHaveLength(1);
    expect(await existencia(dep, insumo.articulo)).toBe("97.0000");
  });

  it("cierre contra carga de la receta a la vez: o descuenta con la versión cargada o no descuenta, nunca a medias (30 rondas)", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    let conDescuento = 0;
    let sinDescuento = 0;
    for (let ronda = 0; ronda < 30; ronda++) {
      const plato = await platoSinReceta(e);
      const { cuenta } = await abrirConLinea(e, plato);
      const ejemplarId = nuevoId();
      const antes = Number.parseFloat(await existencia(dep, insumo.articulo));
      const [cierre] = await Promise.all([
        cerrar(e, cuenta, ejemplarId),
        guardarReceta(e, plato, insumo.producto, "1", 0),
      ]);
      expect(cierre.ok).toBe(true);
      const salidas = await salidasDe(ejemplarId);
      const despues = Number.parseFloat(await existencia(dep, insumo.articulo));
      if (salidas.length === 0) {
        sinDescuento += 1;
        expect(despues).toBe(antes);
      } else {
        conDescuento += 1;
        expect(salidas).toHaveLength(1);
        expect(despues).toBe(antes - 1);
        const [r] = await renglonesDe((salidas[0] as { id: string }).id);
        expect(r?.composicion_id).toBe(await versionDeReceta(plato, 1));
      }
    }
    expect(conDescuento + sinDescuento).toBe(30);
  });

  it("anular un ticket con líneas retro-descontadas devuelve exactamente lo que descontó", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const { cuenta } = await abrirConLinea(e, plato, "2");
    await guardarReceta(e, plato, insumo.producto, "3", 0);
    const ejemplarId = nuevoId();
    const t = valorDe(await cerrar(e, cuenta, ejemplarId));
    expect(await existencia(dep, insumo.articulo)).toBe("94.0000");

    valorDe(
      await m.casos.anularTicket(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        ticketId: t.ticketId,
        ejemplarBaseId: ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Error del cajero",
      }),
    );
    const [salida] = await salidasDe(ejemplarId);
    const [anulacion] = await salidasDe(ejemplarId, "ANULACION");
    expect(anulacion?.anula_a).toBe(salida?.id);
    // La anulación es el espejo exacto: mismo artículo, misma versión de receta y la cantidad con el signo contrario.
    const descontado = await renglonesDe((salida as { id: string }).id);
    expect(descontado).toHaveLength(1);
    expect(await renglonesDe((anulacion as { id: string }).id)).toEqual(
      descontado.map((r) => ({ ...r, cantidad: r.cantidad.replace("-", "") })),
    );
    expect(await existencia(dep, insumo.articulo)).toBe("100.0000");
  });

  /** Anula la línea de origen y la copia a cuentas nuevas con los modos dados (como lo hacen unir y dividir); devuelve las cuentas destino. */
  const trasladar = async (
    e: EscenarioDeVentas,
    origen: Readonly<{ cuenta: string; linea: string }>,
    copias: ReadonlyArray<Readonly<{ modo: "COMPLETA" | "COMPARTIDA"; importeFijo?: string }>>,
  ) => {
    const persona = personaId(e.gerente.personaId as string);
    const destinos: string[] = [];
    for (let i = 0; i < copias.length; i++) {
      const destino = nuevoId();
      valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: destino, sucursalId: e.sucursal }));
      destinos.push(destino);
    }
    valorDe(
      await m.entorno.ejecutar({ contexto: e.gerente, reintentos: 20 }, async (tx) => {
        const an = await anularLineaEnTx(tx, e.gerente, persona, {
          cuentaId: origen.cuenta,
          lineaId: origen.linea,
          motivoDelSistema: "TRASLADADA",
        });
        if (!an.ok) return an;
        for (const [i, copia] of copias.entries()) {
          const hecha = await copiarLineaEnTx(tx, e.gerente, persona, {
            lineaOrigenId: origen.linea,
            cuentaDestinoId: destinos[i] as string,
            lineaNuevaId: nuevoId(),
            cantidad: "1",
            modo: copia.modo,
            ...(copia.importeFijo === undefined ? {} : { importeFijo: copia.importeFijo }),
            ...(copia.modo === "COMPARTIDA" && i > 0 ? { controlaStock: false } : {}),
          });
          if (!hecha.ok) return hecha;
        }
        return { ok: true as const, valor: null };
      }),
    );
    return destinos;
  };

  it("las copias COMPARTIDAS no se reintentan: un ítem compartido sin receta al agregarlo no se retro-descuenta en ninguna hija", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const origen = await abrirConLinea(e, plato, "1");
    await guardarReceta(e, plato, insumo.producto, "3", 0);
    const hijas = await trasladar(e, origen, [
      { modo: "COMPARTIDA", importeFijo: "250" },
      { modo: "COMPARTIDA", importeFijo: "250" },
    ]);
    for (const hija of hijas) {
      const ejemplarId = nuevoId();
      valorDe(await cerrar(e, hija, ejemplarId));
      expect(await salidasDe(ejemplarId)).toHaveLength(0);
    }
    expect(await existencia(dep, insumo.articulo)).toBe("100.0000");
  });

  it("un traslado completo sí se descuenta al cerrar la cuenta destino", async () => {
    const { e, dep, insumo } = await mundoNuevo();
    const plato = await platoSinReceta(e);
    const origen = await abrirConLinea(e, plato, "1");
    await guardarReceta(e, plato, insumo.producto, "3", 0);
    const [destino] = await trasladar(e, origen, [{ modo: "COMPLETA" }]);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e, destino as string, ejemplarId));
    expect(await salidasDe(ejemplarId)).toHaveLength(1);
    expect(await existencia(dep, insumo.articulo)).toBe("97.0000");
  });
});
