import { describe, expect, it } from "vitest";
import { errorDeCodigo } from "../capacidades/experiencia/respuesta";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  accionDeReservas,
  accionDeReservasDeLaEmpresa,
  respuestaGenericaDeReservas,
  traducirErrorAlModificarLaEstadia,
  traducirErrorAlBloquearPorHoras,
  traducirErrorDeReservas,
} from "./errores-de-reservas";

const GENERICO = { codigo: "CATALOGO_ACCION_NO_PERMITIDA" };

describe("traducirErrorDeReservas", () => {
  it("solo cinco textos propios: tipo y habitación repetidos, la capacidad, «ya cargado» (capacidad o tipo del mismo día) y la habitación ocupada esas noches", () => {
    expect(traducirErrorDeReservas("TIPO_YA_EXISTE")).toEqual({
      codigo: "RESERVAS_TIPO_YA_EXISTE",
    });
    expect(traducirErrorDeReservas("HABITACION_YA_EXISTE")).toEqual({
      codigo: "RESERVAS_HABITACION_YA_EXISTE",
    });
    expect(traducirErrorDeReservas("CAPACIDAD_INVALIDA")).toEqual({
      codigo: "RESERVAS_CAPACIDAD_INVALIDA",
    });
    expect(traducirErrorDeReservas("CAPACIDAD_YA_CARGADA")).toEqual({
      codigo: "RESERVAS_YA_CARGADO",
    });
    expect(traducirErrorDeReservas("TIPO_YA_ASIGNADO")).toEqual({ codigo: "RESERVAS_YA_CARGADO" });
    expect(traducirErrorDeReservas("RECURSO_OCUPADO")).toEqual({
      codigo: "RESERVAS_HABITACION_OCUPADA",
    });
  });

  it("el horario que ya terminó se dice solo al bloquear por horas; en los demás lugares sigue el genérico", () => {
    expect(traducirErrorAlBloquearPorHoras("FECHA_EN_EL_PASADO")).toEqual({
      codigo: "RESERVAS_BLOQUEO_HORARIO_TERMINADO",
    });
    expect(traducirErrorAlBloquearPorHoras("RECURSO_OCUPADO")).toEqual({
      codigo: "RESERVAS_HABITACION_OCUPADA",
    });
    expect(traducirErrorDeReservas("FECHA_EN_EL_PASADO")).toEqual(GENERICO);
  });

  it("levantar un bloqueo que ya terminó lo dice", () => {
    expect(traducirErrorDeReservas("BLOQUEO_TERMINADO")).toEqual({
      codigo: "RESERVAS_BLOQUEO_TERMINADO",
    });
  });

  it("lo demás es el genérico; los motivos del guard y el defecto de la base pasan sin cambios", () => {
    for (const e of [
      "VERSION_DESACTUALIZADA",
      "TIPO_NO_ENCONTRADO",
      "HABITACION_NO_ENCONTRADA",
      "FECHA_EN_EL_PASADO",
      "CLAVE_REUTILIZADA",
      // Armados y camas (DEC-RES-040): ningún texto propio, todo lo suyo es el genérico.
      "ARMADO_YA_EXISTE",
      "CAMA_YA_EXISTE",
      "ARMADO_NO_ENCONTRADO",
      "CAMA_NO_ENCONTRADA",
      "ARMADO_INACTIVO",
      "CAMA_INACTIVA",
      "PLAZAS_INVALIDAS",
      "DESCRIPCION_INVALIDA",
      "ARMADO_EXCEDE_EL_TIPO",
      "ARMADO_EN_USO_EN_LA_HABITACION",
      "toString",
      "constructor",
    ]) {
      expect(traducirErrorDeReservas(e)).toEqual(GENERICO);
    }
    expect(traducirErrorDeReservas("SIN_PERMISO")).toBe("SIN_PERMISO");
    expect(traducirErrorDeReservas("MODULO_EN_DESARROLLO")).toBe("MODULO_EN_DESARROLLO");
    const defecto = { tipo: "RESTRICCION_DESCONOCIDA" };
    expect(traducirErrorDeReservas(defecto)).toBe(defecto);
  });
});

describe("traducirErrorAlModificarLaEstadia (DEC-RES-049)", () => {
  it("la versión vieja sale con el aviso ya aprobado «Los datos cambiaron…» (no el genérico); lo demás, como el resto de Reservas", () => {
    expect(traducirErrorAlModificarLaEstadia("VERSION_DESACTUALIZADA")).toEqual({
      codigo: "FISCAL_VERSION_DESACTUALIZADA",
    });
    expect(traducirErrorDeReservas("VERSION_DESACTUALIZADA")).toEqual(GENERICO);
    for (const e of [
      "RECURSO_OCUPADO",
      "ESTADIA_CERRADA",
      "ESTADIA_CON_OTRO_CLIENTE",
      "TITULAR_INVALIDO",
    ]) {
      expect(traducirErrorAlModificarLaEstadia(e)).toEqual(traducirErrorDeReservas(e));
    }
  });
});

describe("accionDeReservas", () => {
  const registrados: string[] = [];
  const respuesta = {
    registrar: (d: string) => registrados.push(d),
    azar: () => new Uint8Array(4),
  };
  const leer = (crudo: unknown) =>
    typeof crudo === "object" && crudo !== null && "n" in crudo
      ? ok((crudo as { n: number }).n)
      : err(
          typeof crudo === "object" && crudo !== null && "capacidad" in crudo
            ? "CAPACIDAD_INVALIDA"
            : "PEDIDO_INVALIDO",
        );
  const GENERICA = respuestaGenericaDeReservas();
  const correr = (
    sucursal: string,
    crudo: unknown,
    hacer: () => Promise<Resultado<number, unknown> | null> = () => Promise.resolve(ok(1)),
  ) => {
    let corrio = false;
    const r = accionDeReservas(
      respuesta,
      sucursal,
      crudo,
      leer,
      () => {
        corrio = true;
        return hacer();
      },
      (n: number) => ({ n }),
    );
    return r.then((x) => ({ r: x, corrio }));
  };

  it("sin sucursal de trabajo cierra con el genérico y no corre nada", async () => {
    expect(await correr("", { n: 1 })).toEqual({ r: GENERICA, corrio: false });
  });

  it("un pedido sin forma es el genérico; una capacidad sin forma, su texto propio; ninguno corre", async () => {
    expect(await correr("s", { x: 1 })).toEqual({ r: GENERICA, corrio: false });
    expect(await correr("s", { capacidad: "abc" })).toEqual({
      r: { ok: false, error: errorDeCodigo("RESERVAS_CAPACIDAD_INVALIDA") },
      corrio: false,
    });
  });

  it("`null` (no es de la sucursal) es el genérico; un éxito sale presentado; un rechazo, traducido y con su motivo en el registro", async () => {
    expect((await correr("s", { n: 1 }, () => Promise.resolve(null))).r).toEqual(GENERICA);
    expect((await correr("s", { n: 1 })).r).toEqual({ ok: true, dato: { n: 1 } });
    registrados.length = 0;
    expect((await correr("s", { n: 1 }, () => Promise.resolve(err("TIPO_YA_EXISTE")))).r).toEqual({
      ok: false,
      error: errorDeCodigo("RESERVAS_TIPO_YA_EXISTE"),
    });
    expect(registrados).toEqual(["[rechazo] modulo=reservas interno=TIPO_YA_EXISTE"]);
  });

  it("con su propio traductor (modificar una habitación), el rechazo sale traducido por ese", async () => {
    const r = await accionDeReservas(
      respuesta,
      "s",
      { n: 1 },
      leer,
      () => Promise.resolve(err("VERSION_DESACTUALIZADA")),
      (n: number) => ({ n }),
      traducirErrorAlModificarLaEstadia,
    );
    expect(r).toEqual({ ok: false, error: errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA") });
  });

  it("una excepción sale sin detalle y con referencia", async () => {
    const { r } = await correr("s", { n: 1 }, () => Promise.reject(new Error("la base cayó")));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.values(r.error)).not.toContain("la base cayó");
    expect(r.error.codigo).not.toBe("RESERVAS_TIPO_YA_EXISTE");
  });
});

describe("accionDeReservasDeLaEmpresa", () => {
  const respuesta = { registrar: () => undefined, azar: () => new Uint8Array(4) };
  const leer = (crudo: unknown) =>
    typeof crudo === "object" && crudo !== null && "n" in crudo
      ? ok((crudo as { n: number }).n)
      : err("PEDIDO_INVALIDO");

  it("no pide sucursal (el catálogo es de la empresa): corre y presenta; un pedido sin forma es el genérico y no corre", async () => {
    let corridas = 0;
    const hacer = () => {
      corridas += 1;
      return Promise.resolve(ok(7));
    };
    const presentar = (n: number) => ({ n });
    expect(await accionDeReservasDeLaEmpresa(respuesta, { n: 1 }, leer, hacer, presentar)).toEqual({
      ok: true,
      dato: { n: 7 },
    });
    expect(await accionDeReservasDeLaEmpresa(respuesta, { x: 1 }, leer, hacer, presentar)).toEqual(
      respuestaGenericaDeReservas(),
    );
    expect(corridas).toBe(1);
  });

  it("un rechazo del módulo sale como el genérico", async () => {
    const r = await accionDeReservasDeLaEmpresa(
      respuesta,
      { n: 1 },
      leer,
      () => Promise.resolve(err("ARMADO_YA_EXISTE")),
      (n: number) => ({ n }),
    );
    expect(r).toEqual({ ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
  });
});

describe("la salida con saldo sin cobrar", () => {
  it("el cobro que pasa lo directo dice hasta cuánto se puede cobrar", () => {
    expect(traducirErrorDeReservas({ codigo: "COBRO_SUPERA_LO_DIRECTO", directo: "0.00" })).toEqual(
      {
        codigo: "RESERVAS_COBRO_FACTURADO_A_CUENTA",
        parametros: { saldo: "0.00" },
      },
    );
  });

  it("sale con su importe o, para quien no ve cuentas, sin él", () => {
    expect(traducirErrorDeReservas({ codigo: "SALIDA_CON_SALDO", saldo: "200.00" })).toEqual({
      codigo: "RESERVAS_SALIDA_SALDO_CAMBIO",
      parametros: { saldo: "200.00" },
    });
    expect(traducirErrorDeReservas({ codigo: "SALIDA_CON_SALDO", saldo: null })).toEqual({
      codigo: "RESERVAS_SALIDA_CON_SALDO",
    });
  });
});
