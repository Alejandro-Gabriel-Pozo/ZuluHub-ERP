import { describe, expect, it } from "vitest";
import {
  entradaDeAjustarSaldo,
  entradaDeAnularAjuste,
  entradaDeAnularReintegro,
  entradaDeProveedoresConSaldo,
  entradaDeRegistrarReintegro,
} from "./entradas-de-saldos-de-proveedores";

const CLAVE = "0b0b0b0b-1111-4222-8333-444444444444";
const PROVEEDOR = "0c0c0c0c-1111-4222-8333-444444444444";
const SUCURSAL = "0e0e0e0e-1111-4222-8333-444444444444";
const AJUSTE = "0d0d0d0d-1111-4222-8333-444444444444";
const ajuste = {
  clave: CLAVE,
  proveedorId: PROVEEDOR,
  direccion: "DEBEMOS_MAS",
  importe: "1000.00",
  motivo: "Diferencia de inventario",
};

describe("la frontera de la lista de proveedores con saldo", () => {
  it("sin orden pedido, no manda ninguno (el servidor usa el suyo)", () => {
    expect(entradaDeProveedoresConSaldo({})).toEqual({ ok: true, valor: {} });
  });

  it("toma solo un orden de la lista cerrada", () => {
    for (const orden of ["SALDO", "VENCIDAS", "NOMBRE"]) {
      expect(entradaDeProveedoresConSaldo({ orden })).toEqual({ ok: true, valor: { orden } });
    }
    expect(entradaDeProveedoresConSaldo({ orden: "PESO" }).ok).toBe(false);
  });

  it("la empresa y cualquier otro campo no existen: un campo de más lo invalida", () => {
    expect(entradaDeProveedoresConSaldo({ empresaId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeProveedoresConSaldo({ soloConVencidas: true }).ok).toBe(false);
    expect(entradaDeProveedoresConSaldo("texto").ok).toBe(false);
    expect(entradaDeProveedoresConSaldo(null).ok).toBe(false);
  });
});

describe("la frontera de «Ajustar saldo»", () => {
  it("toma solo los campos declarados", () => {
    expect(entradaDeAjustarSaldo(ajuste)).toEqual({ ok: true, valor: ajuste });
  });

  it("el reparto viaja como vino, con «sin sucursal» como null", () => {
    const reparto = [
      { sucursalId: SUCURSAL, porcentaje: "60" },
      { sucursalId: null, porcentaje: "40" },
    ];
    expect(entradaDeAjustarSaldo({ ...ajuste, reparto })).toEqual({
      ok: true,
      valor: { ...ajuste, reparto },
    });
  });

  it("la dirección es una de las dos; cualquier otra es inválida", () => {
    for (const direccion of ["DEBEMOS_MAS", "DEBEMOS_MENOS"]) {
      expect(entradaDeAjustarSaldo({ ...ajuste, direccion }).ok).toBe(true);
    }
    for (const direccion of ["", "debemos_mas", "OTRA", 1, null]) {
      expect(entradaDeAjustarSaldo({ ...ajuste, direccion }).ok).toBe(false);
    }
  });

  it("la empresa, la sucursal suelta, el saldo y la moneda no son campos: un campo de más lo invalida", () => {
    for (const de_mas of [
      { empresaId: PROVEEDOR },
      { sucursalId: SUCURSAL },
      { saldo: "0.00" },
      { moneda: "ARS" },
    ]) {
      expect(entradaDeAjustarSaldo({ ...ajuste, ...de_mas }).ok).toBe(false);
    }
  });

  it("la clave y el proveedor son UUID; el importe y el motivo viajan como texto (los valida el dominio)", () => {
    expect(entradaDeAjustarSaldo({ ...ajuste, clave: "no-es-uuid" }).ok).toBe(false);
    expect(entradaDeAjustarSaldo({ ...ajuste, proveedorId: "x" }).ok).toBe(false);
    expect(entradaDeAjustarSaldo({ ...ajuste, importe: 1000 }).ok).toBe(false);
    expect(entradaDeAjustarSaldo({ ...ajuste, motivo: 5 }).ok).toBe(false);
    expect(entradaDeAjustarSaldo({ ...ajuste, motivo: "x".repeat(1001) }).ok).toBe(false);
    const { motivo: _motivo, ...sinMotivo } = ajuste;
    void _motivo;
    expect(entradaDeAjustarSaldo(sinMotivo).ok).toBe(false);
  });

  it("el reparto no pasa de 20 filas y cada una lleva sucursal (o null) y porcentaje", () => {
    const fila = { sucursalId: SUCURSAL, porcentaje: "5" };
    expect(entradaDeAjustarSaldo({ ...ajuste, reparto: Array(20).fill(fila) }).ok).toBe(true);
    expect(entradaDeAjustarSaldo({ ...ajuste, reparto: Array(21).fill(fila) }).ok).toBe(false);
    expect(entradaDeAjustarSaldo({ ...ajuste, reparto: [{ porcentaje: "100" }] }).ok).toBe(false);
    expect(
      entradaDeAjustarSaldo({ ...ajuste, reparto: [{ sucursalId: "x", porcentaje: "100" }] }).ok,
    ).toBe(false);
    expect(
      entradaDeAjustarSaldo({
        ...ajuste,
        reparto: [{ sucursalId: SUCURSAL, porcentaje: "100", de_mas: 1 }],
      }).ok,
    ).toBe(false);
  });
});

describe("la frontera de anular un ajuste", () => {
  it("toma la clave, el ajuste y el motivo", () => {
    const pedido = { clave: CLAVE, ajusteId: AJUSTE, motivo: "Se cargó por error" };
    expect(entradaDeAnularAjuste(pedido)).toEqual({ ok: true, valor: pedido });
  });

  it("un campo de más (el proveedor, la empresa) o un id mal escrito lo invalida", () => {
    const pedido = { clave: CLAVE, ajusteId: AJUSTE, motivo: "Error" };
    expect(entradaDeAnularAjuste({ ...pedido, proveedorId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeAnularAjuste({ ...pedido, empresaId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeAnularAjuste({ ...pedido, ajusteId: "x" }).ok).toBe(false);
    expect(entradaDeAnularAjuste({ ...pedido, clave: "x" }).ok).toBe(false);
    const { motivo: _motivo, ...sinMotivo } = pedido;
    void _motivo;
    expect(entradaDeAnularAjuste(sinMotivo).ok).toBe(false);
  });
});

describe("la frontera de «Recuperar saldo a favor»", () => {
  const credito = { tipo: "PAGO_A_CUENTA", id: AJUSTE, orden: 1 };
  const reintegro = {
    clave: CLAVE,
    proveedorId: PROVEEDOR,
    fecha: "2026-12-05",
    medio: "TRANSFERENCIA",
    importe: "30000.00",
    credito,
    motivo: "El proveedor devolvió el anticipo",
  };

  it("toma solo los campos declarados", () => {
    expect(entradaDeRegistrarReintegro(reintegro)).toEqual({ ok: true, valor: reintegro });
  });

  it("el saldo es de un tipo de la lista cerrada, con su id y su orden de 1 a 1000", () => {
    for (const tipo of ["PAGO_A_CUENTA", "NOTA_DE_CREDITO", "AJUSTE_DE_SALDO"]) {
      expect(entradaDeRegistrarReintegro({ ...reintegro, credito: { ...credito, tipo } }).ok).toBe(
        true,
      );
    }
    for (const malo of [
      { ...credito, tipo: "RETENCION" },
      { ...credito, tipo: "" },
      { ...credito, id: "x" },
      { ...credito, orden: 0 },
      { ...credito, orden: 1001 },
      { ...credito, orden: 1.5 },
      { ...credito, orden: "1" },
      { ...credito, importe: "10.00" },
      null,
      "texto",
    ]) {
      expect(entradaDeRegistrarReintegro({ ...reintegro, credito: malo }).ok).toBe(false);
    }
    const { credito: _credito, ...sinCredito } = reintegro;
    void _credito;
    expect(entradaDeRegistrarReintegro(sinCredito).ok).toBe(false);
  });

  it("con efectivo (CP-4b) toma la caja y el motivo del movimiento de caja; sin ellos no viaja ninguno de los dos", () => {
    const conCaja = {
      ...reintegro,
      medio: "EFECTIVO",
      cajaId: PROVEEDOR,
      motivoDeCaja: "Reintegro del proveedor",
    };
    expect(entradaDeRegistrarReintegro(conCaja)).toEqual({ ok: true, valor: conCaja });
    const soloCaja = entradaDeRegistrarReintegro({ ...reintegro, cajaId: PROVEEDOR });
    expect(soloCaja).toEqual({ ok: true, valor: { ...reintegro, cajaId: PROVEEDOR } });
    expect(entradaDeRegistrarReintegro({ ...reintegro, cajaId: "x" }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, cajaId: 5 }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, motivoDeCaja: 5 }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, motivoDeCaja: "x".repeat(1001) }).ok).toBe(
      false,
    );
    const sin = entradaDeRegistrarReintegro(reintegro);
    expect(sin.ok && Object.keys(sin.valor).sort()).toEqual(Object.keys(reintegro).sort());
  });

  it("un campo de más (la empresa, la persona, la sucursal, varios medios) o un id mal escrito lo invalida", () => {
    expect(entradaDeRegistrarReintegro({ ...reintegro, empresaId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, sucursalId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, medios: [] }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, proveedorId: "x" }).ok).toBe(false);
    expect(entradaDeRegistrarReintegro({ ...reintegro, clave: "x" }).ok).toBe(false);
    for (const campo of ["fecha", "medio", "importe", "motivo"]) {
      expect(entradaDeRegistrarReintegro({ ...reintegro, [campo]: 5 }).ok, campo).toBe(false);
      expect(
        entradaDeRegistrarReintegro({ ...reintegro, [campo]: "x".repeat(1001) }).ok,
        campo,
      ).toBe(false);
    }
  });
});

describe("la frontera de anular un reintegro", () => {
  it("toma la clave, el reintegro y el motivo", () => {
    const pedido = { clave: CLAVE, reintegroId: AJUSTE, motivo: "Se cargó por error" };
    expect(entradaDeAnularReintegro(pedido)).toEqual({ ok: true, valor: pedido });
  });

  it("un campo de más (el proveedor, la empresa) o un id mal escrito lo invalida", () => {
    const pedido = { clave: CLAVE, reintegroId: AJUSTE, motivo: "Error" };
    expect(entradaDeAnularReintegro({ ...pedido, proveedorId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeAnularReintegro({ ...pedido, empresaId: PROVEEDOR }).ok).toBe(false);
    expect(entradaDeAnularReintegro({ ...pedido, ajusteId: AJUSTE }).ok).toBe(false);
    expect(entradaDeAnularReintegro({ ...pedido, reintegroId: "x" }).ok).toBe(false);
    expect(entradaDeAnularReintegro({ ...pedido, clave: "x" }).ok).toBe(false);
    const { motivo: _motivo, ...sinMotivo } = pedido;
    void _motivo;
    expect(entradaDeAnularReintegro(sinMotivo).ok).toBe(false);
  });
});
