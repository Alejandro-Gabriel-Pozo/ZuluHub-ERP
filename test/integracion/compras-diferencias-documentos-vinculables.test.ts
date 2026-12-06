import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { comprobanteDeBase } from "./compras-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armar as armarEmpresa,
  conDiferencias,
  esperar,
  notaDeCredito,
  type Escenario,
} from "./compras-diferencias-apoyo";
import { motivoDeRechazo } from "./compras-devoluciones-apoyo";
import type { PersonaId } from "../../src/primitivas/identificadores/marca";

/**
 * El selector de «Vincular» y los datos para mostrar de la lista (PR-COM-DIF, DIF-2a) con los casos de uso y las consultas reales sobre la base: ofrece lo que la base aceptaría vincular (mismo proveedor,
 * vigente, de la clase pedida, con saldo), nunca lo de otra empresa, y respeta el permiso y el alcance de sucursal. Además `resolverDiferencia` ahora respeta el alcance de sucursal (como la lista,
 * vincular y cambiar lo pedido): fuera de él la diferencia no existe y no se escribe nada.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)("compras: documentos vinculables y alcance al resolver", () => {
  let c: MontajeDeCompras;
  let motivo: string;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    motivo = await motivoDeRechazo(c.dueno);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const escenario = async () => conDiferencias(await armarEmpresa(c));
  const candidatos = async (x: Escenario, diferenciaId: string) =>
    valorDe(await c.consultas.listarDocumentosVinculables(x.e.gerente, { diferenciaId }));

  it("ofrece las notas de crédito vigentes del proveedor con lo que les queda; lo que cubre un vínculo se descuenta y una nota sin saldo desaparece", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    const chica = await notaDeCredito(x, 200);
    const grande = await notaDeCredito(x, 5000);
    const antes = await candidatos(x, x.cantidad);
    expect(antes.resolucion).toBe("NOTA_DE_CREDITO");
    expect(antes.documentos.map((d) => (d.tipo === "COMPROBANTE" ? d.comprobanteId : ""))).toEqual(
      expect.arrayContaining([chica, grande]),
    );
    const de = (docs: typeof antes.documentos, id: string) =>
      docs.find((d) => d.tipo === "COMPROBANTE" && d.comprobanteId === id);
    expect(de(antes.documentos, chica)).toMatchObject({
      clase: "NOTA_DE_CREDITO",
      leQueda: "200.00",
    });
    expect(de(antes.documentos, grande)).toMatchObject({ leQueda: "5000.00" });
    // la chica cubre $ 200,00 de los $ 500,00: le quedan $ 0,00 y deja de ofrecerse; la grande sigue entera
    valorDe(
      await c.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        comprobanteId: chica,
      }),
    );
    const despues = await candidatos(x, x.cantidad);
    expect(de(despues.documentos, chica)).toBeUndefined();
    expect(de(despues.documentos, grande)).toMatchObject({ leQueda: "5000.00" });
    // la misma grande, vista desde la otra diferencia de la misma factura (también pide nota): la ofrece con lo que le queda tras cubrir $ 300,00 a la primera
    await esperar(x, x.precio);
    valorDe(
      await c.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        comprobanteId: grande,
      }),
    );
    const desdePrecio = await candidatos(x, x.precio);
    expect(de(desdePrecio.documentos, grande)).toMatchObject({ leQueda: "4700.00" });
  });

  it("no ofrece lo que la base rechazaría: la clase equivocada, otro proveedor, otra empresa, la factura de origen ni un documento anulado", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    const valida = await notaDeCredito(x, 300);
    const debito = await comprobanteDeBase(
      c.dueno,
      { empresa: x.e.empresa, persona: x.e.personaDelGerente },
      x.proveedor,
      { tipo: "NOTA_DEBITO_A" },
    );
    const otroProveedor = await c.proveedor(x.e.operador, {
      condicionIva: "RESPONSABLE_INSCRIPTO",
    });
    const deOtro = await comprobanteDeBase(
      c.dueno,
      { empresa: x.e.empresa, persona: x.e.personaDelGerente },
      otroProveedor,
      { tipo: "NOTA_CREDITO_A" },
    );
    const ajena = await escenario();
    const deOtraEmpresa = await notaDeCredito(ajena, 300);
    const anulada = await notaDeCredito(x, 300);
    await c.dueno.query(
      "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'prueba' where id = $1",
      [anulada, x.e.personaDelGerente],
    );
    const ids = (await candidatos(x, x.cantidad)).documentos.map((d) =>
      d.tipo === "COMPROBANTE" ? d.comprobanteId : "",
    );
    expect(ids).toContain(valida);
    for (const fuera of [debito, deOtro, deOtraEmpresa, anulada, x.factura]) {
      expect(ids).not.toContain(fuera);
    }
  });

  it("devolución: ofrece las líneas del mismo artículo con lo que les queda por cubrir y no ofrece una diferencia que no espera nada", async () => {
    const x = await escenario();
    // abierta: no hay nada que ofrecer
    expect((await candidatos(x, x.cantidad)).documentos).toEqual([]);
    await esperar(x, x.cantidad, "DEVOLUCION");
    const d1 = valorDe(
      await c.casos.devolverAlProveedor(x.e.gerente, {
        clave: nuevoId(),
        sucursalId: x.e.sucursal,
        proveedorId: x.proveedor,
        depositoId: x.deposito,
        motivoId: motivo,
        lineas: [{ productoId: x.harina, cantidad: "100" }],
      }),
    );
    const antes = await candidatos(x, x.cantidad);
    expect(antes.documentos).toEqual([
      expect.objectContaining({
        tipo: "DEVOLUCION",
        devolucionId: d1.devolucionId,
        linea: 1,
        cantidadQueQueda: "100.0000",
      }),
    ]);
    valorDe(
      await c.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        devolucionId: d1.devolucionId,
        lineaDeDevolucion: 1,
      }),
    );
    // la línea ya cubrió todo lo que tenía: no se ofrece más
    expect((await candidatos(x, x.cantidad)).documentos).toEqual([]);
    // una devolución anulada tampoco
    const d2 = valorDe(
      await c.casos.devolverAlProveedor(x.e.gerente, {
        clave: nuevoId(),
        sucursalId: x.e.sucursal,
        proveedorId: x.proveedor,
        depositoId: x.deposito,
        motivoId: motivo,
        lineas: [{ productoId: x.harina, cantidad: "50" }],
      }),
    );
    expect(
      (await candidatos(x, x.cantidad)).documentos.map((d) =>
        d.tipo === "DEVOLUCION" ? d.devolucionId : "",
      ),
    ).toEqual([d2.devolucionId]);
    await c.dueno.query(
      "update devolucion_a_proveedor set estado = 'ANULADA', anulada_por = $2, anulada_en = now(), motivo_de_anulacion = 'prueba' where id = $1",
      [d2.devolucionId, x.e.personaDelGerente],
    );
    expect((await candidatos(x, x.cantidad)).documentos).toEqual([]);
  });

  it("permisos y aislamiento: el operador recibe SIN_PERMISO; otra empresa y un identificador inventado reciben el genérico, sin filtrar nada", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    await notaDeCredito(x, 200);
    expect(
      await c.consultas.listarDocumentosVinculables(x.e.operador, { diferenciaId: x.cantidad }),
    ).toMatchObject({ ok: false, error: "SIN_PERMISO" });
    const ajena = await escenario();
    expect(
      await c.consultas.listarDocumentosVinculables(ajena.e.gerente, { diferenciaId: x.cantidad }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(
      await c.consultas.listarDocumentosVinculables(x.e.gerente, { diferenciaId: nuevoId() }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(
      await c.consultas.listarDocumentosVinculables(x.e.gerente, { diferenciaId: "no-es-un-id" }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
  });

  it("alcance de sucursal: quien no alcanza la factura de origen no ve la diferencia ni sus candidatos y no puede resolverla; sin ninguna sucursal no se asume «todas»", async () => {
    const x = await escenario();
    const persona = x.e.administrador.personaId as PersonaId;
    c.alcances.set(persona, [x.e.otraSucursal]);
    try {
      expect(
        await c.consultas.listarDocumentosVinculables(x.e.administrador, {
          diferenciaId: x.cantidad,
        }),
      ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
      // resolver desde una sucursal ajena: la diferencia «no existe» y no se escribe nada
      expect(
        await c.casos.resolverDiferencia(x.e.administrador, {
          diferenciaId: x.cantidad,
          resolucion: "ACEPTADA",
          motivo: "Intento desde otra sucursal",
        }),
      ).toEqual({ ok: false, error: "DIFERENCIA_NO_ENCONTRADA" });
      const intacta = await c.filas<Record<string, string | null>>(
        "select estado, resolucion from diferencia_de_compra where id = $1",
        [x.cantidad],
      );
      expect(intacta).toEqual([{ estado: "ABIERTA", resolucion: null }]);
      c.alcances.set(persona, []);
      expect(
        await c.casos.resolverDiferencia(x.e.administrador, {
          diferenciaId: x.cantidad,
          resolucion: "ACEPTADA",
          motivo: "Sin ninguna sucursal",
        }),
      ).toEqual({ ok: false, error: "DIFERENCIA_NO_ENCONTRADA" });
      // con la sucursal de la factura sí resuelve
      c.alcances.set(persona, [x.e.sucursal]);
      expect(
        valorDe(
          await c.casos.resolverDiferencia(x.e.administrador, {
            diferenciaId: x.cantidad,
            resolucion: "ACEPTADA",
            motivo: "Desde la sucursal de la factura",
          }),
        ),
      ).toEqual({ yaEstaba: false });
    } finally {
      c.alcances.delete(persona);
    }
  });

  it("la lista trae lo que hace falta para mostrarla: proveedor, número de factura y la línea con su unidad (nunca solo identificadores)", async () => {
    const x = await escenario();
    const filas = valorDe(await c.consultas.listarDiferencias(x.e.gerente, {})).filas;
    expect(filas).toHaveLength(2);
    for (const f of filas) {
      expect(f.proveedorNombre).toEqual(expect.any(String));
      expect(f.numeroDeFactura).toEqual(expect.any(Number));
      expect(f.puntoDeVentaDeFactura).toEqual(expect.any(Number));
      expect(f.descripcionDeLaLinea).toEqual(expect.any(String));
      expect(f.unidadDeLaLinea).toEqual(expect.any(String));
    }
  });
});
