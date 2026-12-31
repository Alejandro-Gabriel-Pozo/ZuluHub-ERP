import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCobroDeReservas } from "../../src/composicion/cobro-de-reservas";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { emitirFacturaDeEstadia } from "../../src/composicion/factura-de-estadia";
import { emitirFacturaDeRetencion } from "../../src/composicion/factura-de-retencion";
import { emitirFacturaDeSena } from "../../src/composicion/factura-de-sena";
import { crearResolucionDeSenaDeReservas } from "../../src/composicion/resolucion-de-sena-de-reservas";
import { previsualizarFacturaDeEstadia } from "../../src/composicion/vista-previa-de-la-factura-de-estadia";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearConsultasDeFacturacion } from "../../src/modulos/fiscal/consultas/consultas";
import type { ComprobanteId } from "../../src/modulos/fiscal/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import type { Transacciones } from "../../src/puertos/transacciones";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { comoEmpresa } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
} from "./facturacion-casos-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { escenarioFacturable, receptorConsumidorFinal } from "./ventas-facturar-apoyo";
import { FECHA_DE_NEGOCIO, nuevoId, valorDe } from "./ventas-apoyo";

/**
 * FOTO FIJA DE LA FACTURA DEL HOTEL (dueño, 31/12/2026): lo que hoy dice cada factura de alojamiento, escrito LITERAL (texto, cantidad, importe, IVA y total), para que mover las frases fuera
 * del módulo fiscal no cambie ni una letra ni un centavo sin que esta prueba falle. Si falla, el cambio de texto es de negocio: se pregunta antes de tocar lo esperado.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

/** La consulta de impresión pide la marca de la empresa, que el entorno de pruebas no trae: una fija. */
const conMarca = (t: Transacciones<TxDeApp>) => ({
  ejecutar: <T, E>(
    opciones: Parameters<typeof t.ejecutar>[0],
    trabajo: (tx: TxDeApp) => Promise<Resultado<T, E>>,
  ) =>
    t.ejecutar(opciones, (tx: TxDeApp) =>
      trabajo({
        ...tx,
        marca: {
          deLaEmpresa: () =>
            Promise.resolve({
              nombreDeFantasia: "Hotel de Ejemplo",
              logoUrl: null,
              colorPrincipal: "#000000",
            }),
        },
      }),
    ),
});

describe.skipIf(base === null)("foto fija: el comprobante emitido y lo que llega al PDF", () => {
  let m: MundoDeSalon;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, {
      conexiones: 16,
      cuentaCorriente: true,
      habitaciones: true,
      facturacion: true,
    });
    h = ayudantesDeHabitaciones(m);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const dependencias = () => ({
    transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
    reglas: m.reglas,
  });
  const dia = (n: number) => {
    const r = sumarDiasCiviles(FECHA_DE_NEGOCIO as never, n);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };

  async function escenario() {
    const e = await escenarioFacturable(m);
    await m.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
      [e.empresa, "2020-01-01T00:00:00Z"],
    );
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const alFacturar: ContextoOperativo = {
      ...e.gerente,
      ahora: new Date(ahoraDeLaCorrida().getTime() + 60_000),
    };
    const falsa = new EmisionFalsa();
    const cobrarSena = async (estadiaId: string, monto: string) =>
      valorDe(
        await crearCobroDeReservas(dependencias()).registrarCobroDeEstadia(e.gerente, {
          id: randomUUID(),
          estadiaId,
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios.EFECTIVO as string,
              cuentaDeCobroId: null,
              importe: { moneda: "ARS", monto },
            },
          ],
        }),
      ).cobroId;
    const comunes = (estadiaId: string) => ({
      facturacionId: randomUUID(),
      estadiaId,
      sucursalId: e.sucursal,
      puntoDeVentaId: e.pv,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
    });
    /** Autoriza en la ARCA falsa y devuelve lo que la hoja impresa dice del comprobante (sin número, fecha ni CAE). */
    const autorizarEImprimir = async (comprobanteId: string) => {
      const entorno = crearEntornoDeFacturacion(m.propia.base, 2);
      try {
        const casos = casosDeFacturacion(
          entorno,
          { HOMOLOGACION: falsa, PRODUCCION: falsa },
          new RelojDePrueba(alFacturar.ahora),
        );
        await casos.validarComprobante(
          {
            ...comoEmpresa(e.gerente.empresaId, null),
            personaId: null,
            marcaDeEntrada: null,
            ahora: alFacturar.ahora,
          },
          { comprobanteId: comprobanteId as ComprobanteId },
        );
        const modelo = valorDe(
          await crearConsultasDeFacturacion({
            transacciones: conMarca(entorno as never),
            reglas: m.reglas,
          }).modeloDeImpresion(alFacturar, { comprobanteId: comprobanteId as ComprobanteId }),
        );
        return {
          rotulo: modelo.fiscal.rotulo,
          letra: modelo.fiscal.letra,
          renglones: modelo.renglones.map((r) => ({
            descripcion: r.descripcion,
            cantidad: r.cantidad,
            precioUnitario: r.precioUnitario,
            importe: r.importe,
          })),
          total: modelo.totales.total,
          transparencia: modelo.transparenciaFiscal?.ivaContenido,
        };
      } finally {
        await entorno.cerrar();
      }
    };
    return { e, alFacturar, cobrarSena, comunes, autorizarEImprimir };
  }

  it("seña, y saldo con consumo y la seña descontada: la vista previa dice lo mismo que se emite y que se imprime", async () => {
    const p = await escenario();
    const habitacionId = await h.habitacion(p.e.gerente, p.e.sucursal);
    const estadiaId = randomUUID();
    valorDe(
      await h.casos.crearEstadia(p.e.gerente, {
        id: estadiaId,
        habitacionId,
        entrada: FECHA_DE_NEGOCIO,
        salida: dia(2),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
        precio: { id: randomUUID(), productoId: p.e.producto, total: "2000" },
      }),
    );
    const parte = await m.dueno.query<{ id: string }>(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por, documento_tipo, documento_numero)
       values (gen_random_uuid(), $1, gen_random_uuid(), 'HUMANA', 'Ana Pérez', $2, 'DNI', '30111222') returning id`,
      [p.e.empresa, p.e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [p.e.empresa, parte.rows[0]?.id],
    );
    valorDe(
      await h.casos.vincularEstadiaConCliente(p.e.gerente, {
        estadiaId,
        parteId: parte.rows[0]?.id as string,
      }),
    );
    valorDe(await h.casos.registrarEntrada(p.e.gerente, { estadiaId }));
    // El nombre del producto de la prueba cambia entre corridas: el consumo se factura con su nombre, así que se fija.
    await m.dueno.query("update producto set nombre = 'Agua mineral' where id = $1", [
      p.e.producto,
    ]);
    valorDe(
      await m.casos.venderALaHabitacion(p.e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: p.e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: p.e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        estadiaId,
      }),
    );
    const luego = { ...p.e.gerente, ahora: new Date(p.e.gerente.ahora.getTime() + 2 * 86_400_000) };
    const precio = valorDe(await h.consultas.precioDeLaEstadia(luego, { estadiaId }));
    valorDe(
      await h.casos.pasarNochesALaCuenta(luego, {
        id: randomUUID(),
        estadiaId,
        renglonIds: precio.renglones.map((r) => r.id),
      }),
    );
    const cargos = await m.filas("select id, origen from cargo_de_folio where estadia_id = $1", [
      estadiaId,
    ]);
    const consumo = cargos.find((c) => c["origen"] === "CONSUMO")?.["id"] as string;

    const cobroId = await p.cobrarSena(estadiaId, "500.00");
    const sena = valorDe(
      await emitirFacturaDeSena(dependencias(), p.alFacturar, {
        ...p.comunes(estadiaId),
        cobroId,
        alicuota: "21",
      }),
    );
    expect(await p.autorizarEImprimir(sena.comprobanteId)).toEqual({
      rotulo: "FACTURA",
      letra: "B",
      renglones: [
        {
          descripcion: "Seña de la estadía del 09/11 al 11/11/2026",
          cantidad: "1.0000",
          precioUnitario: "500.000000",
          importe: "500.00",
        },
      ],
      total: "500.00",
      transparencia: { rotulo: "IVA Contenido", porAlicuota: [{ alicuota: "21", iva: "86.78" }] },
    });

    const tiposElegidos = { [FECHA_DE_NEGOCIO]: "Doble", [dia(1)]: "Doble" };
    const elegido = { noches: [FECHA_DE_NEGOCIO, dia(1)], consumos: [consumo], tiposElegidos };
    const previa = valorDe(
      await previsualizarFacturaDeEstadia(dependencias(), p.alFacturar, {
        estadiaId,
        sucursalId: p.e.sucursal,
        receptor: receptorConsumidorFinal(),
        ...elegido,
      }),
    );
    expect({
      renglones: previa.renglones,
      total: previa.total,
      descontado: previa.descontado.map((d) => d.importe),
    }).toEqual({
      renglones: [
        {
          alicuota: "21",
          cantidad: "2.0000",
          descripcion: "Noche de alojamiento, 1 habitación tipo Doble, del 09/11 al 11/11/2026",
          importe: "1500.00",
          precioUnitario: "750.000000",
        },
        {
          alicuota: "21",
          cantidad: "1.0000",
          descripcion: "Agua mineral",
          importe: "1000.00",
          precioUnitario: "1000.000000",
        },
      ],
      total: "2500.00",
      descontado: ["500.00"],
    });
    const emitida = valorDe(
      await emitirFacturaDeEstadia(dependencias(), p.alFacturar, {
        ...p.comunes(estadiaId),
        ...elegido,
        sinElClientePropuesto: true,
      }),
    );
    const hoja = await p.autorizarEImprimir(emitida.comprobanteId as string);
    // Vista previa = emitido = impreso.
    expect(hoja.renglones.map((r) => [r.descripcion, r.importe])).toEqual(
      previa.renglones.map((r) => [r.descripcion, r.importe]),
    );
    expect(hoja.total).toBe(previa.total);
    expect(hoja).toEqual({
      rotulo: "FACTURA",
      letra: "B",
      renglones: [
        {
          descripcion: "Noche de alojamiento, 1 habitación tipo Doble, del 09/11 al 11/11/2026",
          cantidad: "2.0000",
          precioUnitario: "750.000000",
          importe: "1500.00",
        },
        {
          descripcion: "Agua mineral",
          cantidad: "1.0000",
          precioUnitario: "1000.000000",
          importe: "1000.00",
        },
      ],
      total: "2500.00",
      transparencia: { rotulo: "IVA Contenido", porAlicuota: [{ alicuota: "21", iva: "433.88" }] },
    });
  });

  it("penalidad por cancelación: la factura por lo retenido", async () => {
    const p = await escenario();
    const estadiaId = await h.estadia(p.e.gerente, p.e.sucursal, { entrar: false });
    valorDe(
      await h.casos.pactarPrecio(p.e.gerente, {
        id: randomUUID(),
        estadiaId,
        productoId: p.e.producto,
        total: "200",
      }),
    );
    const cobroId = await p.cobrarSena(estadiaId, "100.00");
    valorDe(await h.casos.cancelarEstadia(p.e.gerente, { estadiaId, motivo: "No viaja" }));
    const resolucionId = randomUUID();
    valorDe(
      await crearResolucionDeSenaDeReservas(dependencias()).resolverSenaDeEstadia(p.e.gerente, {
        id: resolucionId,
        estadiaId,
        cobroId,
        tipo: "RETENCION",
        importe: { moneda: "ARS", monto: "80.00" },
        motivo: "Cancelación tardía",
      }),
    );
    const factura = valorDe(
      await emitirFacturaDeRetencion(dependencias(), p.alFacturar, {
        ...p.comunes(estadiaId),
        resolucionId,
        alicuota: "21",
      }),
    );
    expect(await p.autorizarEImprimir(factura.comprobanteId)).toEqual({
      rotulo: "FACTURA",
      letra: "B",
      renglones: [
        {
          descripcion: "Penalidad por cancelación de la estadía del 09/11 al 11/11/2026",
          cantidad: "1.0000",
          precioUnitario: "80.000000",
          importe: "80.00",
        },
      ],
      total: "80.00",
      transparencia: { rotulo: "IVA Contenido", porAlicuota: [{ alicuota: "21", iva: "13.88" }] },
    });
  });
});
