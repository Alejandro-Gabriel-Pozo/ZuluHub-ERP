import { describe, expect, it } from "vitest";
import {
  armarElPedidoDeAbrir,
  armarElPedidoDeCerrar,
  cursorDeLaDireccion,
  quePintaLaFranja,
  rutaDeMasServicios,
  rutaDeMasTickets,
  rutaDelServicio,
} from "./modelo-del-servicio";

/** El modelo del servicio: rutas, pedidos y cursor de la dirección. El cursor mal formado NO se descarta (el servidor lo rechaza): nunca se muestra la primera página como si fuera la pedida. */
describe("modelo del servicio", () => {
  it("las rutas llevan el id escapado y el cursor se lee de vuelta", () => {
    expect(rutaDelServicio("a b")).toBe("/ventas/servicios/a%20b");
    const cursor = { abiertoEn: "2026-11-30T23:30:00.000Z", id: "id-1" };
    const ruta = rutaDeMasServicios(cursor);
    const valor = new URL(ruta, "http://x").searchParams.get("despues") ?? "";
    expect(cursorDeLaDireccion(valor)).toEqual({ instante: cursor.abiertoEn, id: "id-1" });
    const rutaT = rutaDeMasTickets("s-1", { emitidoEn: "2026-11-30T23:30:00.000Z", id: "t-1" });
    expect(rutaT.startsWith("/ventas/servicios/s-1?despues=")).toBe(true);
  });

  it("sin cursor es undefined; uno mal formado queda vacío para que el servidor lo rechace", () => {
    expect(cursorDeLaDireccion(undefined)).toBeUndefined();
    expect(cursorDeLaDireccion("sin-barra")).toEqual({ instante: "", id: "" });
    expect(cursorDeLaDireccion("a|b|c")).toEqual({ instante: "", id: "" });
    expect(cursorDeLaDireccion(["x|y", "z"])).toEqual({ instante: "x", id: "y" });
    expect(cursorDeLaDireccion([])).toEqual({ instante: "", id: "" });
  });

  it("los pedidos llevan solo lo necesario", () => {
    expect(armarElPedidoDeAbrir("clave-1")).toEqual({ claveDeIdempotencia: "clave-1" });
    expect(armarElPedidoDeCerrar("s-1")).toEqual({ servicioId: "s-1" });
  });

  it("con soloParaAbrir (la mesa) la franja sale solo sin servicio abierto; abierto o con la lectura fallida no sale nada", () => {
    const abierto = {
      servicioId: "s-1",
      numero: 3,
      fechaNegocio: "2026-12-10",
      abiertoEn: "2026-12-10T12:00:00.000Z",
      abiertoPor: null,
    };
    expect(quePintaLaFranja({ ok: true, dato: null }, true)).toBe("FRANJA");
    expect(quePintaLaFranja({ ok: true, dato: abierto }, true)).toBe("NADA");
    expect(quePintaLaFranja({ ok: false }, true)).toBe("NADA");
  });

  it("sin soloParaAbrir (salón y venta rápida) nada cambia: la franja con o sin servicio y el error si la lectura falla", () => {
    const abierto = {
      servicioId: "s-1",
      numero: 3,
      fechaNegocio: "2026-12-10",
      abiertoEn: "2026-12-10T12:00:00.000Z",
      abiertoPor: null,
    };
    expect(quePintaLaFranja({ ok: true, dato: null }, false)).toBe("FRANJA");
    expect(quePintaLaFranja({ ok: true, dato: abierto }, false)).toBe("FRANJA");
    expect(quePintaLaFranja({ ok: false }, false)).toBe("ERROR");
  });
});
