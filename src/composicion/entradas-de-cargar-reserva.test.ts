import { describe, expect, it } from "vitest";
import { leerElPedidoDeCrearReserva } from "./entradas-de-cargar-reserva";

/**
 * La entrada de «Cargar reserva» (maqueta v1, DEC-RES-043): lista de permitidos (solo las claves del esquema; empresa, persona y sucursal no se pueden mandar), la forma de cada dato (ids, fechas,
 * adultos y menores de uno o dos dígitos, hasta veinte habitaciones) y lo opcional ausente. Previene: que el navegador fije la empresa o la sucursal, un id sin forma o un precio cargado desde acá.
 */
const ID = "11111111-1111-4111-8111-111111111111";
const HAB = "22222222-2222-4222-8222-222222222222";
const ARM = "33333333-3333-4333-8333-333333333333";
const CAMA = "44444444-4444-4444-8444-444444444444";
const habitacion = (resto: Record<string, unknown> = {}) => ({
  id: ID,
  habitacionId: HAB,
  entrada: "2026-12-12",
  salida: "2026-12-14",
  armadoId: ARM,
  adultos: "2",
  menores: "0",
  ...resto,
});
const pedido = (resto: Record<string, unknown> = {}) => ({
  claveDeCreacion: ID,
  titular: "Pérez, Ana",
  habitaciones: [habitacion()],
  ...resto,
});

describe("leerElPedidoDeCrearReserva", () => {
  it("lee el pedido completo: números como números y lo opcional tal cual", () => {
    const r = leerElPedidoDeCrearReserva(
      pedido({
        telefono: "299",
        email: "a@b.com",
        documentoTipo: "DNI",
        documentoNumero: "12345678",
        nota: "Llega tarde",
        habitaciones: [
          habitacion({ camaId: CAMA, adultos: "3", menores: "12", importePactado: "10.50" }),
        ],
      }),
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: ID,
        titular: "Pérez, Ana",
        telefono: "299",
        email: "a@b.com",
        documentoTipo: "DNI",
        documentoNumero: "12345678",
        nota: "Llega tarde",
        habitaciones: [
          {
            id: ID,
            habitacionId: HAB,
            entrada: "2026-12-12",
            salida: "2026-12-14",
            armadoId: ARM,
            camaId: CAMA,
            adultos: 3,
            menores: 12,
          },
        ],
      },
    });
  });

  it("un importe que llegue no se lee: la reserva se carga sin precio", () => {
    const r = leerElPedidoDeCrearReserva(
      pedido({ habitaciones: [habitacion({ importePactado: 1500.5 })] }),
    );
    expect(r.ok && Object.keys(r.valor.habitaciones[0] ?? {})).not.toContain("importePactado");
  });

  it("lo opcional que falta queda sin dato", () => {
    const r = leerElPedidoDeCrearReserva(pedido());
    expect(r.ok && r.valor.habitaciones[0]).toMatchObject({
      camaId: undefined,
    });
    expect(r.ok && r.valor.telefono).toBeUndefined();
    expect(r.ok && r.valor.nota).toBeUndefined();
  });

  it("solo se leen las claves declaradas: la empresa, la persona, la sucursal y un campo de más no pasan", () => {
    const r = leerElPedidoDeCrearReserva(
      pedido({
        empresaId: "x",
        sucursalId: "x",
        personaId: "x",
        habitaciones: [habitacion({ estado: "FINALIZADA", sucursalId: "x" })],
      }),
    );
    expect(r.ok).toBe(true);
    const texto = JSON.stringify(r.ok ? r.valor : null);
    expect(texto).not.toContain("empresaId");
    expect(texto).not.toContain("sucursalId");
    expect(texto).not.toContain("personaId");
    expect(texto).not.toContain("FINALIZADA");
  });

  it.each([
    ["sin clave de creación", { claveDeCreacion: undefined }],
    ["clave de creación sin forma de id", { claveDeCreacion: "no-es-un-id" }],
    ["sin titular", { titular: undefined }],
    ["titular que no es texto", { titular: 7 }],
    ["sin habitaciones (la clave)", { habitaciones: undefined }],
    ["habitaciones que no es una lista", { habitaciones: "una" }],
    ["una habitación que no es un objeto", { habitaciones: ["h"] }],
    [
      "más de veinte habitaciones",
      { habitaciones: Array.from({ length: 21 }, () => habitacion()) },
    ],
    ["nota que no es texto", { nota: 5 }],
  ])("un pedido %s es inválido", (_caso, resto) => {
    expect(leerElPedidoDeCrearReserva(pedido(resto))).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });

  it.each([
    ["id de estadía sin forma", { id: "x" }],
    ["habitación sin forma de id", { habitacionId: "101" }],
    ["entrada sin forma de fecha", { entrada: "12/12/2026" }],
    ["salida vacía", { salida: "" }],
    ["armado ausente (es obligatorio en esta pantalla)", { armadoId: undefined }],
    ["armado sin forma de id", { armadoId: "doble" }],
    ["cama sin forma de id", { camaId: "twin" }],
    ["adultos de tres dígitos", { adultos: "100" }],
    ["adultos con letras", { adultos: "dos" }],
    ["adultos negativos", { adultos: "-1" }],
    ["adultos como número de JavaScript", { adultos: 2 }],
    ["menores vacíos", { menores: "" }],
  ])("una habitación con %s es inválida", (_caso, resto) => {
    expect(leerElPedidoDeCrearReserva(pedido({ habitaciones: [habitacion(resto)] }))).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });

  it("un pedido que no es un objeto es inválido", () => {
    expect(leerElPedidoDeCrearReserva(null)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    expect(leerElPedidoDeCrearReserva("x")).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });
});
