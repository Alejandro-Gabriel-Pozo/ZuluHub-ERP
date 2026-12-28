import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearConsultasDeComandas,
  type TxDeConsultasDeComandas,
} from "../../src/modulos/comandas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { cuitUnico, nombreUnico } from "./unicos";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * El papel de la cuenta SIEMPRE cierra (DEC-VEN-162): total = pagado + cuenta corriente + cargado a la habitación + falta pagar. Previene: una parte cargada a una habitación o cerrada sin
 * cobrar que salga como «Pagado», y un papel cuya suma no coincide con el total ni con el ticket.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const monto = (v: string) => ({ moneda: "ARS", monto: v });

describe.skipIf(base === null)("salón: la precuenta cierra", () => {
  let m: MundoDeSalon;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;
  let proxima = 0;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 16, cuentaCorriente: true, habitaciones: true });
    h = ayudantesDeHabitaciones(m);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una mesa con una línea por cada cantidad pedida, enviada a cocina. */
  const mesa = async (e: EscenarioDeVentas, cantidades: readonly string[]) => {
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
        fila: 1,
      }),
    );
    const cuenta = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineas: string[] = [];
    for (const cantidad of cantidades) {
      const lineaId = nuevoId();
      lineas.push(lineaId);
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId: cuenta,
          lineaId,
          productoId: e.producto,
          opcionIds: [],
          cantidad,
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
    return { cuenta, lineas };
  };

  const clienteConCuenta = async (e: EscenarioDeVentas) => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, e.empresa, nombreUnico("Cliente"), cuitUnico(), e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, id],
    );
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [e.empresa, id, nuevaClave(), "0".repeat(64), e.gerente.personaId],
    );
    return id;
  };

  const imprimir = async (e: EscenarioDeVentas, cuentaId: string) =>
    valorDe(
      await m.salon.imprimirCuenta(e.gerente, {
        cuentaId,
        claveIdempotencia: nuevaClave(),
        sucursalDeTrabajo: e.sucursal,
      }),
    ).precuentaId;
  const documento = (e: EscenarioDeVentas, precuentaId: string) =>
    crearConsultasDeComandas({
      transacciones: m.entorno as unknown as Transacciones<TxDeConsultasDeComandas>,
      reglas: m.reglas,
    }).documentoParaImprimir(e.gerente, {
      documentoTipo: "PRECUENTA",
      documentoId: precuentaId,
      sucursalDeTrabajo: e.sucursal,
    });
  const papelDe = async (e: EscenarioDeVentas, precuentaId: string) =>
    valorDe(await documento(e, precuentaId)).lineas.map((l) => l.texto.trim());
  /** Los renglones de abajo del papel en centavos: rótulo e importe (el rótulo largo puede ir en su propio renglón). */
  const pie = (papel: readonly string[]) =>
    [
      ...papel
        .join(" ")
        .replace(/\s+/g, " ")
        .matchAll(
          /(Total|Pagado|Cuenta corriente|Cargado a la habitación .+?|Falta pagar) (\d[\d.]*,\d{2})/g,
        ),
    ].map((r) => [r[1] as string, Number((r[2] as string).replace(/[.,]/g, ""))] as const);

  it("partes cobrada, a cuenta corriente, a dos habitaciones y sin cobrar: cada una en su renglón y la suma da el total", async () => {
    const e = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const cliente = await clienteConCuenta(e);
    const [una, otra] = [
      await h.estadia(e.gerente, e.sucursal),
      await h.estadia(e.gerente, e.sucursal),
    ];
    const a = await mesa(e, ["1", "1", "1", "1", "1"]);
    const partes = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: a.cuenta,
        partes: 5,
        asignaciones: a.lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i + 1,
        })),
        sucursalDeTrabajo: e.sucursal,
      }),
    ).cuentas.map((c) => c.cuentaId) as [string, string, string, string, string];
    const comun = { sucursalDeTrabajo: e.sucursal, totalEsperado: monto("1000.00") };
    valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        ...comun,
        claveIdempotencia: nuevaClave(),
        cuentaId: partes[0],
        ejemplarId: nuevoId(),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto("1000.00"),
            },
          ],
        },
      }),
    );
    valorDe(
      await m.salon.cerrarMesaACuenta(e.gerente, {
        ...comun,
        cuentaId: partes[1],
        ejemplarId: nuevoId(),
        clienteId: cliente,
      }),
    );
    for (const [cuentaId, estadiaId] of [
      [partes[2], una],
      [partes[3], otra],
    ] as const) {
      valorDe(
        await m.salon.cerrarMesaALaHabitacion(e.gerente, {
          ...comun,
          cuentaId,
          ejemplarId: nuevoId(),
          estadiaId,
        }),
      );
    }

    const renglones = pie(await papelDe(e, await imprimir(e, a.cuenta)));
    const habitaciones = renglones.filter(([r]) => r.startsWith("Cargado a la habitación"));
    expect(habitaciones.map(([, v]) => v)).toEqual([100_000, 100_000]);
    expect(renglones.filter(([r]) => !r.startsWith("Cargado"))).toEqual([
      ["Total", 500_000],
      ["Pagado", 100_000],
      ["Cuenta corriente", 100_000],
      ["Falta pagar", 100_000],
    ]);
    const total = renglones.find(([r]) => r === "Total")?.[1];
    expect(renglones.filter(([r]) => r !== "Total").reduce((s, [, v]) => s + v, 0)).toBe(total);
  });

  it("precio que no da exacto: cantidad e importe en cada renglón, sin «c/u», y la suma es el total del papel y el del ticket", async () => {
    const e = await m.escenario();
    const caja = await m.cajaAbierta(e);
    await m.precio({
      empresa: e.empresa,
      producto: e.producto,
      precio: "100.125",
      desde: "2026-06-01T00:00:00Z",
    });
    const a = await mesa(e, ["3", "3"]);
    const papel = await papelDe(e, await imprimir(e, a.cuenta));
    expect(papel.join(" ")).not.toContain("c/u");
    const importes = papel.flatMap((l) => {
      const r = /^3 .*\s(\d+,\d{2})$/.exec(l);
      return r ? [Number((r[1] as string).replace(",", ""))] : [];
    });
    expect(importes).toHaveLength(2);
    const suma = importes.reduce((s, v) => s + v, 0);
    expect(pie(papel)).toEqual([["Total", suma]]);
    const escrito = `${String(Math.trunc(suma / 100))}.${String(suma % 100).padStart(2, "0")}`;
    const venta = valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId: a.cuenta,
        ejemplarId: nuevoId(),
        totalEsperado: monto(escrito),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto(escrito),
            },
          ],
        },
      }),
    );
    expect(
      await m.filas<{ total: string }>("select total::text as total from ticket where id = $1", [
        venta.ticketId,
      ]),
    ).toEqual([{ total: escrito }]);
  });

  it("una precuenta guardada con un dato que no se puede escribir no saca papel a medias: responde que el papel no se arma", async () => {
    const e = await m.escenario();
    const a = await mesa(e, ["1"]);
    const buena = await imprimir(e, a.cuenta);
    const mala = randomUUID();
    await m.dueno.query(
      `insert into precuenta select (jsonb_populate_record(p, jsonb_build_object(
         'id', $2::uuid, 'numero', p.numero + 1, 'clave', gen_random_uuid()::text,
         'foto', jsonb_set(p.foto, '{partes,0,lineas,0,importe}', '"roto"')))).*
       from precuenta p where p.id = $1`,
      [buena, mala],
    );
    expect(await documento(e, mala)).toEqual({
      ok: false,
      error: "PAPEL_DE_LA_CUENTA_NO_SE_ARMA",
    });
  });
});
