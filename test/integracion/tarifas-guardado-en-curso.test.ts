import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "./catalogo-apoyo";
import { crearMundoDeGuardado, dia, id, valor } from "./tarifas-guardado-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Qué puede hacer recepción y otra persona de Tarifas MIENTRAS se guarda un cambio grande. El guardado se frena de verdad en la base (un disparador de prueba espera un candado
 * que solo suelta la prueba), a mitad de la escritura o mientras la base verifica al confirmar.
 * Previene: recepción frenada por un guardado de Tarifas, precios a medias a la vista y un segundo guardado que pisa al primero o falla sin decir por qué.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(base === null)("tarifas: con un guardado grande en curso", () => {
  const g0 = crearMundoDeGuardado();
  beforeAll(async () => {
    if (base !== null) await g0.preparar(base);
  });
  afterAll(() => g0.cerrar());

  it("mientras se vincula, recepción cotiza, reserva y pacta sin esperar", async () => {
    const e = await g0.escena();
    const g = await g0.frenado(e.destino, () =>
      g0.tarifas.vincularTarifa(g0.mundo.ctx(), g0.pedidoDeVincular(e)),
    );
    try {
      expect(await g0.recepcion(e)).toEqual({ cotizado: "50000.00", pactado: "50000.00" });
    } finally {
      await g.soltar();
    }
    expect(valor(await g.resultado).yaExistia).toBe(false);
  });

  it("mientras se cambia un precio en una tarifa vinculada, recepción cotiza y pacta con el precio ANTERIOR; después, con el nuevo", async () => {
    const e = await g0.escena();
    valor(await g0.tarifas.vincularTarifa(g0.mundo.ctx(), g0.pedidoDeVincular(e)));
    const version = await g0.versionDe(e.tarifa.id);
    const g = await g0.frenado(e.destino, () =>
      g0.tarifas.cargarValores(g0.mundo.ctx(), {
        tarifaId: e.tarifa.id,
        versionEsperada: version,
        valores: [e.celda("60000")],
      }),
    );
    try {
      expect(await g0.recepcion(e)).toEqual({ cotizado: "50000.00", pactado: "50000.00" });
    } finally {
      await g.soltar();
    }
    valor(await g.resultado);
    const despues = valor(
      await g0.consultas.cotizar(g0.mundo.ctx(), {
        tarifaId: e.tarifa.id,
        categoriaId: e.categoria,
        entrada: dia(5),
        salida: dia(6),
        adultos: 2,
        menores: 0,
      }),
    );
    expect(despues.estado === "COTIZADA" && despues.cotizacion.total).toBe("60000.00");
  });

  it("mientras la base confirma que se quita un concepto, recepción cotiza y pacta con el precio ANTERIOR", async () => {
    const e = await g0.escena();
    const extra = await productoDeBase(g0.dueno, g0.mundo.empresa, {
      nombre: nombreUnico("Extra"),
    });
    const agregado = valor(
      await g0.tarifas.agregarConcepto(g0.mundo.ctx(), {
        id: id(),
        tarifaId: e.tarifa.id,
        versionEsperada: e.tarifa.version,
        productoId: extra,
        rol: "ADICIONAL",
        cobro: "POR_CANTIDAD_DE_ADULTOS",
        incluido: false,
      }),
    );
    const conPrecio = valor(
      await g0.tarifas.cargarValores(g0.mundo.ctx(), {
        tarifaId: e.tarifa.id,
        versionEsperada: agregado.tarifa.version,
        valores: [{ ...e.celda("10000"), productoId: extra }],
      }),
    ).tarifa;
    valor(
      await g0.tarifas.vincularTarifa(
        g0.mundo.ctx(),
        g0.pedidoDeVincular({ ...e, tarifa: conPrecio }),
      ),
    );
    const versionEsperada = await g0.versionDe(e.tarifa.id);
    const g = await g0.frenado(
      e.destino,
      () =>
        g0.tarifas.quitarConcepto(g0.mundo.ctx(), {
          tarifaId: e.tarifa.id,
          versionEsperada,
          conceptoId: agregado.concepto.id,
        }),
      "AL_CONFIRMAR",
    );
    try {
      expect(await g0.recepcion(e)).toEqual({ cotizado: "60000.00", pactado: "60000.00" });
    } finally {
      await g.soltar();
    }
    expect(valor(await g.resultado).yaEstaba).toBe(false);
  });

  it("otra persona que guarda la misma tarifa recibe que hay un guardado en curso, sin escribir nada; al reintentar después, que la tarifa cambió", async () => {
    const e = await g0.escena();
    const g = await g0.frenado(e.destino, () =>
      g0.tarifas.vincularTarifa(g0.mundo.ctx(), g0.pedidoDeVincular(e)),
    );
    const edicion = {
      tarifaId: e.tarifa.id,
      versionEsperada: e.tarifa.version,
      nombre: nombreUnico("Otro nombre"),
      redondeo: "100",
    };
    try {
      expect(await g0.tarifas.editarTarifa(g0.mundo.ctx(), edicion)).toEqual({
        ok: false,
        error: "TARIFA_EN_GUARDADO",
      });
    } finally {
      await g.soltar();
    }
    valor(await g.resultado);
    expect(await g0.tarifas.editarTarifa(g0.mundo.ctx(), edicion)).toEqual({
      ok: false,
      error: "VERSION_DESACTUALIZADA",
    });
    expect(
      await g0.contar("select count(*) as n from tarifa where nombre = $1", [edicion.nombre]),
    ).toBe(0);
  });
});
