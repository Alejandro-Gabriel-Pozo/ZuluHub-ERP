import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeCambiarCapacidad,
  leerElPedidoDeCrearArmado,
  leerElPedidoDeCrearCama,
  leerElPedidoDeEditarArmado,
  leerElPedidoDeEditarCama,
  leerElPedidoDeLosArmadosDeLaHabitacion,
  leerElPedidoDeUnaCama,
  leerElPedidoDeUnArmado,
  leerElPedidoDeCrearHabitacion,
  leerElPedidoDeCrearTipo,
  leerElPedidoDeDarDeBaja,
  leerElPedidoDeEditarHabitacion,
  leerElPedidoDeEditarTipo,
  leerElPedidoDeMoverHabitacion,
  leerElPedidoDeUnaHabitacion,
  leerElPedidoDeUnTipo,
} from "./entradas-de-reservas";
import { leerElPedidoDeCrearBloqueo, leerElPedidoDeUnBloqueo } from "./entradas-de-bloqueos";

const UNO = "11111111-1111-4111-8111-111111111111";
const DOS = "22222222-2222-4222-8222-222222222222";
const CAPACIDAD = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "0",
  maximoCunas: "1",
};
const CAPACIDAD_LEIDA = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 0,
  maximoCunas: 1,
};

describe("entradas de reservas", () => {
  it("crear un tipo: lee solo lo declarado y la capacidad como números; la sucursal o la empresa del pedido se descartan", () => {
    const r = leerElPedidoDeCrearTipo({
      claveDeCreacion: UNO,
      nombre: "Doble",
      encuadre: "HOSPEDAJE",
      ...CAPACIDAD,
      sucursalId: DOS,
      empresaId: DOS,
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: UNO,
        nombre: "Doble",
        encuadre: "HOSPEDAJE",
        capacidad: CAPACIDAD_LEIDA,
      },
    });
  });

  it("una capacidad sin forma de número es CAPACIDAD_INVALIDA; lo demás sin forma, el pedido inválido", () => {
    for (const malo of ["", "a", "123", "-1", "1.5", " 1", undefined]) {
      expect(
        leerElPedidoDeCrearTipo({
          claveDeCreacion: UNO,
          nombre: "Doble",
          encuadre: "HOSPEDAJE",
          ...CAPACIDAD,
          plazas: malo,
        }),
      ).toEqual({ ok: false, error: "CAPACIDAD_INVALIDA" });
    }
    expect(
      leerElPedidoDeCrearTipo({
        claveDeCreacion: "no",
        nombre: "Doble",
        encuadre: "HOSPEDAJE",
        ...CAPACIDAD,
      }),
    ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    expect(
      leerElPedidoDeCrearTipo({
        claveDeCreacion: UNO,
        nombre: "Doble",
        encuadre: "hospedaje",
        ...CAPACIDAD,
      }),
    ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    expect(leerElPedidoDeCrearTipo(null)).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });

  it("editar, desactivar y reactivar un tipo llevan la versión vista", () => {
    expect(
      leerElPedidoDeEditarTipo({
        tipoId: UNO,
        versionEsperada: 3,
        nombre: "Suite",
        encuadre: "LOCACION",
      }),
    ).toEqual({
      ok: true,
      valor: { tipoId: UNO, versionEsperada: 3, nombre: "Suite", encuadre: "LOCACION" },
    });
    expect(leerElPedidoDeUnTipo({ tipoId: UNO, versionEsperada: 2, activa: true })).toEqual({
      ok: true,
      valor: { tipoId: UNO, versionEsperada: 2 },
    });
    expect(leerElPedidoDeUnTipo({ tipoId: UNO })).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });

  it("cambiar la capacidad: la fecha aaaa-mm-dd y los seis números", () => {
    expect(
      leerElPedidoDeCambiarCapacidad({
        claveDeCreacion: UNO,
        tipoId: DOS,
        vigenteDesde: "2026-12-20",
        ...CAPACIDAD,
      }),
    ).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: UNO,
        tipoId: DOS,
        vigenteDesde: "2026-12-20",
        capacidad: CAPACIDAD_LEIDA,
      },
    });
    expect(
      leerElPedidoDeCambiarCapacidad({
        claveDeCreacion: UNO,
        tipoId: DOS,
        vigenteDesde: "20/12/2026",
        ...CAPACIDAD,
      }),
    ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
  });

  it("habitaciones: crear con horas HH:MM, editar, cambiar de tipo, dar de baja y reactivar", () => {
    expect(
      leerElPedidoDeCrearHabitacion({
        claveDeCreacion: UNO,
        nombre: "101",
        tipoId: DOS,
        horaEntrada: "14:00",
        horaSalida: "10:00",
        sucursalId: DOS,
      }),
    ).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: UNO,
        nombre: "101",
        tipoId: DOS,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      },
    });
    expect(
      leerElPedidoDeCrearHabitacion({
        claveDeCreacion: UNO,
        nombre: "101",
        tipoId: DOS,
        horaEntrada: "14",
        horaSalida: "10:00",
      }),
    ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    expect(
      leerElPedidoDeEditarHabitacion({
        habitacionId: UNO,
        versionEsperada: 1,
        nombre: "102",
        horaEntrada: "13:00",
        horaSalida: "09:00",
      }),
    ).toMatchObject({ ok: true, valor: { habitacionId: UNO, versionEsperada: 1, nombre: "102" } });
    expect(
      leerElPedidoDeMoverHabitacion({
        claveDeCreacion: UNO,
        habitacionId: DOS,
        tipoId: UNO,
        vigenteDesde: "2026-12-20",
      }),
    ).toEqual({
      ok: true,
      valor: { claveDeCreacion: UNO, habitacionId: DOS, tipoId: UNO, vigenteDesde: "2026-12-20" },
    });
    expect(
      leerElPedidoDeDarDeBaja({ habitacionId: UNO, versionEsperada: 4, desde: "2026-12-31" }),
    ).toEqual({
      ok: true,
      valor: { habitacionId: UNO, versionEsperada: 4, desde: "2026-12-31" },
    });
    expect(leerElPedidoDeDarDeBaja({ habitacionId: UNO, versionEsperada: 4 })).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
    expect(leerElPedidoDeUnaHabitacion({ habitacionId: UNO, versionEsperada: 4 })).toEqual({
      ok: true,
      valor: { habitacionId: UNO, versionEsperada: 4 },
    });
  });

  it("bloqueos: crear lee la clave, la habitación, las dos fechas aaaa-mm-dd y el motivo; levantar, solo el id", () => {
    expect(
      leerElPedidoDeCrearBloqueo({
        claveDeCreacion: UNO,
        habitacionId: DOS,
        desde: "2026-12-20",
        hasta: "2026-12-23",
        motivo: "Pintura",
        sucursalId: "ajena",
        empresaId: "ajena",
      }),
    ).toEqual({
      ok: true,
      valor: {
        claveDeCreacion: UNO,
        habitacionId: DOS,
        desde: "2026-12-20",
        hasta: "2026-12-23",
        motivo: "Pintura",
        reservasAceptadas: [],
      },
    });
    const conReservas = (reservasAceptadas: string) =>
      leerElPedidoDeCrearBloqueo({
        claveDeCreacion: UNO,
        habitacionId: DOS,
        desde: "2026-12-20",
        hasta: "2026-12-23",
        motivo: "Pintura",
        reservasAceptadas,
      });
    expect(conReservas(`${UNO},${DOS}`)).toMatchObject({
      ok: true,
      valor: { reservasAceptadas: [UNO, DOS] },
    });
    expect(conReservas("")).toMatchObject({ ok: true, valor: { reservasAceptadas: [] } });
    expect(conReservas("si")).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    for (const malo of [
      { desde: "20/12/2026" },
      { hasta: "" },
      { habitacionId: "x" },
      { claveDeCreacion: undefined },
      { motivo: undefined },
    ]) {
      expect(
        leerElPedidoDeCrearBloqueo({
          claveDeCreacion: UNO,
          habitacionId: DOS,
          desde: "2026-12-20",
          hasta: "2026-12-23",
          motivo: "Pintura",
          ...malo,
        }),
        JSON.stringify(malo),
      ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    }
    expect(leerElPedidoDeUnBloqueo({ bloqueoId: UNO, versionEsperada: 3 })).toEqual({
      ok: true,
      valor: { bloqueoId: UNO },
    });
    expect(leerElPedidoDeUnBloqueo({ bloqueoId: "no" })).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });

  it("armados: crear lee la clave, el nombre, las plazas (de uno o dos dígitos, como número) y las camas; nada más", () => {
    expect(
      leerElPedidoDeCrearArmado({
        claveDeCreacion: UNO,
        nombre: "Doble twin",
        plazas: "2",
        camaIds: [DOS],
        empresaId: "ajena",
        activo: "no",
      }),
    ).toEqual({
      ok: true,
      valor: { claveDeCreacion: UNO, nombre: "Doble twin", plazas: 2, camaIds: [DOS] },
    });
    for (const malo of [
      { plazas: "" },
      { plazas: "100" },
      { plazas: "-1" },
      { plazas: "2.5" },
      { camaIds: ["no"] },
      { camaIds: DOS },
      { camaIds: undefined },
      { claveDeCreacion: "x" },
      { nombre: undefined },
    ]) {
      expect(
        leerElPedidoDeCrearArmado({
          claveDeCreacion: UNO,
          nombre: "Doble twin",
          plazas: "2",
          camaIds: [],
          ...malo,
        }),
        JSON.stringify(malo),
      ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    }
  });

  it("armados: editar lee el id, la versión que se vio, el nombre y las camas; activar o desactivar, solo el id y la versión", () => {
    expect(
      leerElPedidoDeEditarArmado({
        armadoId: UNO,
        versionEsperada: 3,
        nombre: "Single",
        camaIds: [],
        plazas: "9",
      }),
    ).toEqual({
      ok: true,
      valor: { armadoId: UNO, versionEsperada: 3, nombre: "Single", camaIds: [] },
    });
    expect(leerElPedidoDeEditarArmado({ armadoId: UNO, nombre: "Single", camaIds: [] })).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
    expect(leerElPedidoDeUnArmado({ armadoId: UNO, versionEsperada: 2, nombre: "x" })).toEqual({
      ok: true,
      valor: { armadoId: UNO, versionEsperada: 2 },
    });
    expect(leerElPedidoDeUnArmado({ armadoId: "no", versionEsperada: 2 })).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });

  it("camas: crear, editar y cambiar de estado leen solo sus claves", () => {
    expect(
      leerElPedidoDeCrearCama({
        claveDeCreacion: UNO,
        nombre: "Twin",
        descripcion: "2 camas individuales",
        empresaId: "ajena",
      }),
    ).toEqual({
      ok: true,
      valor: { claveDeCreacion: UNO, nombre: "Twin", descripcion: "2 camas individuales" },
    });
    expect(leerElPedidoDeCrearCama({ claveDeCreacion: UNO, nombre: "Twin" })).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
    expect(
      leerElPedidoDeEditarCama({
        camaId: UNO,
        versionEsperada: 5,
        nombre: "Twin",
        descripcion: "x",
      }),
    ).toEqual({
      ok: true,
      valor: { camaId: UNO, versionEsperada: 5, nombre: "Twin", descripcion: "x" },
    });
    expect(leerElPedidoDeUnaCama({ camaId: UNO, versionEsperada: 1, otro: 1 })).toEqual({
      ok: true,
      valor: { camaId: UNO, versionEsperada: 1 },
    });
    expect(leerElPedidoDeUnaCama({ camaId: UNO })).toEqual({
      ok: false,
      error: "PEDIDO_INVALIDO",
    });
  });

  it("armados de una habitación: la habitación y el conjunto final de armados (puede ser vacío); nada más", () => {
    expect(
      leerElPedidoDeLosArmadosDeLaHabitacion({
        habitacionId: UNO,
        armadoIds: [DOS],
        sucursalId: "ajena",
      }),
    ).toEqual({ ok: true, valor: { habitacionId: UNO, armadoIds: [DOS] } });
    expect(leerElPedidoDeLosArmadosDeLaHabitacion({ habitacionId: UNO, armadoIds: [] })).toEqual({
      ok: true,
      valor: { habitacionId: UNO, armadoIds: [] },
    });
    for (const malo of [{ armadoIds: ["no"] }, { armadoIds: undefined }, { habitacionId: "x" }]) {
      expect(
        leerElPedidoDeLosArmadosDeLaHabitacion({ habitacionId: UNO, armadoIds: [], ...malo }),
        JSON.stringify(malo),
      ).toEqual({ ok: false, error: "PEDIDO_INVALIDO" });
    }
  });
});

describe("entrada de bloqueos con hora y sin fin", () => {
  const base = {
    claveDeCreacion: "0199a0a0-0000-7000-8000-000000000001",
    habitacionId: "0199a0a0-0000-7000-8000-000000000002",
    desde: "2026-12-15",
    motivo: "Arreglo",
  };

  it("lee las horas y «sin fin»; sin fin no pide «hasta», y sin «sin fin» es obligatorio", () => {
    expect(
      leerElPedidoDeCrearBloqueo({
        ...base,
        hasta: "2026-12-15",
        horaDesde: "10:00",
        horaHasta: "16:00",
      }),
    ).toMatchObject({ ok: true, valor: { horaDesde: "10:00", horaHasta: "16:00" } });
    expect(leerElPedidoDeCrearBloqueo({ ...base, sinFin: true })).toMatchObject({
      ok: true,
      valor: { sinFin: true },
    });
    for (const malo of [base, { ...base, sinFin: false }, { ...base, hasta: "" }]) {
      expect(leerElPedidoDeCrearBloqueo(malo), JSON.stringify(malo)).toEqual({
        ok: false,
        error: "PEDIDO_INVALIDO",
      });
    }
  });
});
