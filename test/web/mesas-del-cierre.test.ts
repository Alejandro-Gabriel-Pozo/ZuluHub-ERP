import { describe, expect, it, vi } from "vitest";
import { mesasDelCierre } from "../../src/composicion/mesas-del-cierre";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { referenciasDelDetalle } from "../../src/modulos/ventas/dominio/detalle-del-control";
import { err, ok, type Resultado } from "../../src/primitivas/resultado/resultado";

/** Qué mesas nombra el cierre del día: las de las cuentas abiertas (las que impiden cerrar), con las referencias tal como las arma ventas. */
type Dependencias = Parameters<typeof mesasDelCierre>[0];

const exigir = <T>(r: Resultado<T, unknown>): T => {
  if (!r.ok) throw new Error("rechazo");
  return r.valor;
};

function armar(respuesta: unknown) {
  const numerosDeMesaDeCuentas = vi.fn(() => Promise.resolve(respuesta));
  const d = {
    consultasDeVentas: () => ({ listarTickets: () => Promise.reject(new Error("no se pide")) }),
    consultasDeSalon: () => ({ numerosDeMesaDeCuentas }),
  } as unknown as Dependencias;
  const leer = (referencias: readonly string[], clave = "ventas.cuentas_abiertas") =>
    mesasDelCierre(d, {} as ContextoOperativo, {
      sucursalId: "s1",
      fechaDeNegocio: "2026-12-24",
      cobradoContraTicket: [],
      controles: [{ clave, referencias }],
      exigir,
    });
  return { numerosDeMesaDeCuentas, leer };
}

const referencias = referenciasDelDetalle(
  "ventas.cuenta",
  [
    { numero: null, id: "cuenta-a", datos: "1.00" },
    { numero: null, id: "cuenta-b", datos: "2.00" },
  ],
  50,
);

describe("mesasDelCierre: las mesas con cuenta abierta", () => {
  it("pide las cuentas de las referencias y devuelve los números ordenados y sin repetir", async () => {
    const a = armar(
      ok([
        { cuentaId: "cuenta-b", numero: 12 },
        { cuentaId: "cuenta-a", numero: 4 },
        { cuentaId: "cuenta-c", numero: 4 },
      ]),
    );
    expect((await a.leer(referencias)).mesasAbiertas).toEqual([4, 12]);
    expect(a.numerosDeMesaDeCuentas).toHaveBeenCalledWith(
      {},
      { sucursalId: "s1", cuentaIds: ["cuenta-a", "cuenta-b"] },
    );
  });

  it("si salón no las da, el cierre sigue sin nombrarlas", async () => {
    const a = armar(err("SIN_PERMISO"));
    expect((await a.leer(referencias)).mesasAbiertas).toEqual([]);
  });

  it("sin cuentas abiertas, u otro control, o una referencia de otra cosa, no pregunta nada", async () => {
    const a = armar(ok([]));
    await a.leer([]);
    await a.leer(referencias, "ventas.anulaciones");
    await a.leer(["ventas.ticket:t1"]);
    expect(a.numerosDeMesaDeCuentas).not.toHaveBeenCalled();
  });
});
