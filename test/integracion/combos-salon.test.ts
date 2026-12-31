import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import { productoId, seccionDeCartaId } from "../../src/modulos/catalogo/dominio/identificadores";
import {
  LARGO_MAXIMO_DE_UN_DETALLE_DE_COCINA,
  MAXIMO_DE_DETALLES_DE_COCINA,
} from "../../src/primitivas/texto/detalle-de-cocina";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import { crearComboParaVender, seccionParaCombos } from "./combos-ventas-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Una promoción en la mesa (E8, 0181): se agrega con la misma puerta que un plato (`agregarPromocionAlPedido`), sale a cocina con sus componentes como detalle (DEC-COM-178)
 * y, al dividir la cuenta, cada copia lleva los mismos sellos que la línea de origen (C7: la base lo comprueba al confirmar). Previene: una promoción que la cocina recibe
 * sin saber qué preparar, o una división que la base rechaza porque la copia perdió sus componentes.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("combos: una promoción en el salón", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let combo = "";
  let proxima = 0;
  const p = { hamburguesa: "", gaseosa: "" };

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    e = await m.escenario();
    const bebidas = await seccionParaCombos(m, e.empresa, "Bebidas");
    p.hamburguesa = await m.productoVendible(e.empresa, "4000", {
      nombre: nombreAlAzarDeProducto("Hamburguesa"),
    });
    p.gaseosa = await m.productoVendible(e.empresa, "1000", {
      nombre: nombreAlAzarDeProducto("Gaseosa"),
    });
    await m.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      p.gaseosa,
      bebidas,
    ]);
    const componentes: ComponenteDeConjunto[] = [
      { tipo: "FIJO", cantidad: 1, productoId: productoId(p.hamburguesa), varianteOpcionId: null },
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 2,
        seccionDeCartaId: seccionDeCartaId(bebidas),
        platos: [],
      },
    ];
    combo = await crearComboParaVender(m, e, componentes);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const mesaConPedido = async () => {
    const n = ++proxima;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1 + Math.floor((n - 1) / 7) * 2,
      }),
    );
    return valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
  };
  const pedidoDePromocion = (cuenta: string, lineaId = nuevoId()) => ({
    cuentaId: cuenta,
    lineaId,
    productoId: combo,
    elecciones: [
      { posicion: 1, unidad: 1, opcionIds: [] },
      { posicion: 2, unidad: 1, productoId: p.gaseosa, opcionIds: [] },
      { posicion: 2, unidad: 2, productoId: p.gaseosa, opcionIds: [] },
    ],
  });
  const contar = (tabla: string, linea: string) =>
    m.contar(`select count(*) as n from ${tabla} where linea_id = $1`, [linea]);

  it("repetir agregarPromocionAlPedido con el mismo id deja una línea, sus sellos y un estado de comanda, y devuelve yaExistia", async () => {
    const cuenta = await mesaConPedido();
    const pedido = pedidoDePromocion(cuenta);
    expect(await m.salon.agregarPromocionAlPedido(e.gerente, pedido)).toMatchObject({
      ok: true,
      valor: { posicion: 1, yaExistia: false },
    });
    expect(await m.salon.agregarPromocionAlPedido(e.gerente, pedido)).toMatchObject({
      ok: true,
      valor: { posicion: 1, yaExistia: true },
    });
    expect(
      await m.contar("select count(*) as n from linea_cuenta where cuenta_id = $1", [cuenta]),
    ).toBe(1);
    expect(await contar("linea_cuenta_componente", pedido.lineaId)).toBe(3);
    expect(await contar("linea_de_comanda", pedido.lineaId)).toBe(1);
  });

  it("enviar a cocina: la promoción sale con su nombre y un detalle por componente (los iguales juntos)", async () => {
    const cuenta = await mesaConPedido();
    const pedido = pedidoDePromocion(cuenta);
    valorDe(await m.salon.agregarPromocionAlPedido(e.gerente, pedido));
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: cuenta,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const [renglon] = await m.filas<{ nombre_de_cocina: string; detalle_de_cocina: string[] }>(
      "select nombre_de_cocina, detalle_de_cocina from renglon_de_envio where linea_id = $1",
      [pedido.lineaId],
    );
    const nombres = await m.filas<{ id: string; nombre: string }>(
      "select id, nombre from producto where id = any($1)",
      [[combo, p.hamburguesa, p.gaseosa]],
    );
    const nombre = (id: string) => nombres.find((x) => x.id === id)?.nombre;
    expect(renglon).toEqual({
      nombre_de_cocina: nombre(combo),
      detalle_de_cocina: [nombre(p.hamburguesa), `2 x ${nombre(p.gaseosa) ?? ""}`],
    });
  });

  it("dividir la cuenta (entera y compartida): cada copia de la promoción lleva los mismos sellos que la origen y la base la acepta", async () => {
    const cuenta = await mesaConPedido();
    const entera = pedidoDePromocion(cuenta);
    const compartida = pedidoDePromocion(cuenta);
    valorDe(await m.salon.agregarPromocionAlPedido(e.gerente, entera));
    valorDe(await m.salon.agregarPromocionAlPedido(e.gerente, compartida));
    // Dividir exige todo enviado a cocina.
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: cuenta,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const division = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: cuenta,
        partes: 2,
        asignaciones: [
          { lineaId: entera.lineaId, forma: "ENTERO", parte: 2 },
          { lineaId: compartida.lineaId, forma: "COMPARTIDO", partes: [1, 2] },
        ],
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    const copias = await m.filas<{ linea_nueva_id: string; linea_origen_id: string }>(
      "select linea_nueva_id, linea_origen_id from linea_copiada where linea_origen_id = any($1)",
      [[entera.lineaId, compartida.lineaId]],
    );
    expect(copias).toHaveLength(3);
    const sellos = (linea: string) =>
      m.filas<{ posicion: number; unidad: number; producto_id: string; version_id: string }>(
        "select posicion, unidad, producto_id, version_id from linea_cuenta_componente where linea_id = $1 order by posicion, unidad",
        [linea],
      );
    for (const c of copias) {
      expect(await sellos(c.linea_nueva_id)).toEqual(await sellos(c.linea_origen_id));
    }
    // Las hijas suman la mesa: 5000 entera en la 2 y 2500 + 2500 de la compartida.
    expect(division.cuentas.map((x) => x.total.monto).sort()).toEqual(["2500.00", "7500.00"]);
  });

  it("los topes del detalle de cocina son los de la base (`detalle_de_cocina_valido`, 0038)", async () => {
    const [def] = await m.filas<{ d: string }>(
      "select pg_get_functiondef('public.detalle_de_cocina_valido(text[])'::regprocedure) as d",
    );
    expect(def?.d).toContain(`<= ${MAXIMO_DE_DETALLES_DE_COCINA}`);
    expect(def?.d).toContain(
      `texto_de_catalogo_valido(x, ${LARGO_MAXIMO_DE_UN_DETALLE_DE_COCINA})`,
    );
  });
});
