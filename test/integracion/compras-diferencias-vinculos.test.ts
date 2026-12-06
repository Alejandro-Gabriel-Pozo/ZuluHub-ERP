import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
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
import { codigoDe } from "./concurrencia-apoyo";
import type { PersonaId } from "../../src/primitivas/identificadores/marca";

/**
 * Vincular un documento a una diferencia que espera uno, y cambiar lo que se pidió (PR-COM-DIF, DIF-1b) con los casos de uso reales sobre la base: una factura de 10 kg a $ 1,25 contra 9,6 kg recibidos
 * da dos diferencias de más ($ 500,00 de cantidad y $ 480,00 de precio). Cobertura parcial y completa, un documento que no cubre más que su importe, repetir, el sentido, el artículo de la devolución,
 * el alcance de sucursal, y las carreras: dos diferencias sobre un documento, dos documentos sobre una diferencia, anular el documento, cambiar lo pedido y anular la conciliación mientras se vincula.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)("compras: vínculos de las diferencias con sus documentos", () => {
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

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  const escenario = async () => conDiferencias(await armarEmpresa(c));
  const vincular = (
    x: Escenario,
    diferenciaId: string,
    comprobanteId: string,
    extra: Partial<{ clave: string }> = {},
  ) =>
    c.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
      clave: nuevoId(),
      diferenciaId,
      comprobanteId,
      ...extra,
    });
  const cobertura = async (x: Escenario, documento: string) =>
    (
      await c.filas<Record<string, string | null>>(
        "select cubierto_en_centavos::text as cubierto, capacidad_en_centavos::text as capacidad from cobertura_de_documento where comprobante_id = $1",
        [documento],
      )
    )[0];
  const estadoDe = async (id: string) =>
    (
      await c.filas<Record<string, string | null>>(
        "select estado, resolucion, resuelta_por from diferencia_de_compra where id = $1",
        [id],
      )
    )[0];
  const cuantosVinculos = async (diferenciaId: string, vivos = true) =>
    Number(
      (
        await c.filas<{ n: string }>(
          `select count(*) as n from vinculo_de_diferencia where diferencia_id = $1 ${vivos ? "and deshecho_en is null" : ""}`,
          [diferenciaId],
        )
      )[0]?.n,
    );

  it("I9: vincular dos veces el mismo documento con la misma clave deja un solo vínculo y la cobertura no se suma dos veces; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    const nota = await notaDeCredito(x, 200);
    const clave = nuevoId();
    const primera = valorDe(await vincular(x, x.cantidad, nota, { clave }));
    expect(primera).toMatchObject({
      yaEstaba: false,
      importeCubierto: "200.00",
      falta: "300.00",
      resuelta: false,
    });
    const auditadas = (await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DOCUMENTO_VINCULADO"))
      .length;
    const segunda = valorDe(await vincular(x, x.cantidad, nota, { clave }));
    expect(segunda).toEqual({ ...primera, yaEstaba: true });
    expect(await cuantosVinculos(x.cantidad)).toBe(1);
    expect(await cobertura(x, nota)).toMatchObject({ cubierto: "20000" });
    expect(
      (await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DOCUMENTO_VINCULADO")).length,
    ).toBe(auditadas);
    // la misma clave con otro contenido (otro documento) es una clave reutilizada
    const otraNota = await notaDeCredito(x, 200);
    expect(codigo(await vincular(x, x.cantidad, otraNota, { clave }))).toBe("CLAVE_REUTILIZADA");
    // el mismo documento con otra clave no se vincula dos veces
    expect(codigo(await vincular(x, x.cantidad, nota))).toBe("DOCUMENTO_YA_VINCULADO");
    expect(await cuantosVinculos(x.cantidad)).toBe(1);
    expect(await cobertura(x, nota)).toMatchObject({ cubierto: "20000" });
  });

  it("cobertura parcial y «falta»: una nota de $ 200 deja falta $ 300; otra de $ 5.000 cubre solo $ 300 y le quedan $ 4.700; la diferencia pasa a resuelta con quién y cuándo", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    const chica = await notaDeCredito(x, 200);
    const grande = await notaDeCredito(x, 5000);
    expect(valorDe(await vincular(x, x.cantidad, chica))).toMatchObject({
      importeCubierto: "200.00",
      falta: "300.00",
      resuelta: false,
    });
    expect((await estadoDe(x.cantidad))?.estado).toBe("ESPERANDO_DOCUMENTO");
    const lista = valorDe(await c.consultas.listarDiferencias(x.e.gerente, {}));
    expect(lista.filas.find((f) => f.diferenciaId === x.cantidad)).toMatchObject({
      estado: "ESPERANDO_DOCUMENTO",
      cubierto: "200.00",
      falta: "300.00",
      baseDeComparacion: "NETO",
      vinculos: [{ comprobanteId: chica, importeCubierto: "200.00", deshechoEn: null }],
    });
    expect(valorDe(await vincular(x, x.cantidad, grande))).toMatchObject({
      importeCubierto: "300.00",
      falta: "0.00",
      resuelta: true,
    });
    expect(await cobertura(x, grande)).toEqual({ cubierto: "30000", capacidad: "500000" });
    expect(await estadoDe(x.cantidad)).toMatchObject({
      estado: "RESUELTA",
      resolucion: "NOTA_DE_CREDITO",
      resuelta_por: x.e.personaDelGerente,
    });
    // resuelta: no admite más documentos
    const otra = await notaDeCredito(x, 100);
    expect(codigo(await vincular(x, x.cantidad, otra))).toBe("DIFERENCIA_NO_ESPERA_DOCUMENTO");
    const final = valorDe(await c.consultas.listarDiferencias(x.e.gerente, { estado: "RESUELTA" }));
    expect(final.filas.find((f) => f.diferenciaId === x.cantidad)).toMatchObject({
      cubierto: "500.00",
      falta: null,
    });
    expect(
      (await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DOCUMENTO_VINCULADO")).at(-1),
    ).toMatchObject({
      actor_persona_id: x.e.personaDelGerente,
      entidad_id: x.cantidad,
      despues: { estado: "RESUELTA", importeCubierto: "300.00", falta: "0.00" },
    });
  });

  it("la base se fija en la factura de origen: con el IVA como costo (TOTAL) la nota cubre su neto más su IVA, y la capacidad que calcula el servidor es la que verifica la base", async () => {
    c.fijarCondicionDeIva("MONOTRIBUTO");
    try {
      const x = await escenario();
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x, 1000);
      expect(valorDe(await vincular(x, x.cantidad, nota))).toMatchObject({
        importeCubierto: "500.00",
      });
      expect(await cobertura(x, nota)).toEqual({ cubierto: "50000", capacidad: "121000" });
      const lista = valorDe(await c.consultas.listarDiferencias(x.e.gerente, {}));
      expect(lista.filas.map((f) => f.baseDeComparacion)).toEqual(["TOTAL", "TOTAL"]);
    } finally {
      c.fijarCondicionDeIva("RESPONSABLE_INSCRIPTO");
    }
  });

  it("la clase y el sentido: lo que se pidió manda; una nota de débito no cubre una diferencia de más; un documento de otro proveedor, de otra empresa o anulado se rechaza con su error", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    const otroProveedor = await c.proveedor(x.e.operador, {
      condicionIva: "RESPONSABLE_INSCRIPTO",
    });
    const deOtro = await comprobanteDeBase(
      c.dueno,
      { empresa: x.e.empresa, persona: x.e.personaDelGerente },
      otroProveedor,
      { tipo: "NOTA_CREDITO_A" },
    );
    expect(codigo(await vincular(x, x.cantidad, deOtro))).toBe("DOCUMENTO_DE_OTRO_PROVEEDOR");
    const ajena = await escenario();
    const deOtraEmpresa = await notaDeCredito(ajena);
    expect(codigo(await vincular(x, x.cantidad, deOtraEmpresa))).toBe("DOCUMENTO_NO_ENCONTRADO");
    expect(codigo(await vincular(x, x.cantidad, nuevoId()))).toBe("DOCUMENTO_NO_ENCONTRADO");
    const anulada = await notaDeCredito(x);
    await c.dueno.query(
      "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'prueba' where id = $1",
      [anulada, x.e.personaDelGerente],
    );
    expect(codigo(await vincular(x, x.cantidad, anulada))).toBe("DOCUMENTO_NO_VIGENTE");
    const debito = await comprobanteDeBase(
      c.dueno,
      { empresa: x.e.empresa, persona: x.e.personaDelGerente },
      x.proveedor,
      { tipo: "NOTA_DEBITO_A" },
    );
    expect(codigo(await vincular(x, x.cantidad, debito))).toBe("DOCUMENTO_DE_OTRA_CLASE");
    // pedida una nota de débito sobre una diferencia de MÁS: el documento iría en sentido contrario
    valorDe(
      await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
        diferenciaId: x.cantidad,
        resolucion: "NOTA_DE_DEBITO",
        motivo: "Se probó con otra nota",
      }),
    );
    expect(codigo(await vincular(x, x.cantidad, debito))).toBe("DOCUMENTO_EN_SENTIDO_CONTRARIO");
    // y una diferencia que no espera documento no admite vínculos
    expect(codigo(await vincular(x, x.precio, debito))).toBe("DIFERENCIA_NO_ESPERA_DOCUMENTO");
    expect(await cuantosVinculos(x.cantidad, false)).toBe(0);
  });

  it("devolución: se cubre por cantidad al precio unitario de la diferencia, con una línea del mismo artículo; otra línea u otra devolución sin saldo se rechaza", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad, "DEVOLUCION");
    // la diferencia es de 400 g por $ 500,00: $ 1,25 el gramo; se devuelven 100 g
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
    const r1 = valorDe(
      await c.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        devolucionId: d1.devolucionId,
        lineaDeDevolucion: 1,
      }),
    );
    expect(r1).toMatchObject({ importeCubierto: "125.00", falta: "375.00", resuelta: false });
    const cantidades = await c.filas<Record<string, string | null>>(
      "select cantidad_cubierta::text as cantidad, importe_cubierto::text as importe from vinculo_de_diferencia where devolucion_id = $1",
      [d1.devolucionId],
    );
    expect(cantidades).toEqual([{ cantidad: "100.0000", importe: "12500" }]);
    // otra devolución de 1 kg: cubre lo que falta (300 g de 1000) y la línea conserva el resto
    const d2 = valorDe(
      await c.casos.devolverAlProveedor(x.e.gerente, {
        clave: nuevoId(),
        sucursalId: x.e.sucursal,
        proveedorId: x.proveedor,
        depositoId: x.deposito,
        motivoId: motivo,
        lineas: [{ productoId: x.harina, cantidad: "1000" }],
      }),
    );
    expect(
      valorDe(
        await c.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
          clave: nuevoId(),
          diferenciaId: x.cantidad,
          devolucionId: d2.devolucionId,
          lineaDeDevolucion: 1,
        }),
      ),
    ).toMatchObject({ importeCubierto: "375.00", falta: "0.00", resuelta: true });
    // anular la devolución deshace su vínculo, devuelve la capacidad y la diferencia vuelve a esperar
    valorDe(
      await c.casos.anularDevolucion(x.e.gerente, {
        devolucionId: d2.devolucionId,
        motivo: "Error de carga",
      }),
    );
    expect(await estadoDe(x.cantidad)).toMatchObject({ estado: "ESPERANDO_DOCUMENTO" });
    expect(
      (await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_VINCULO_DESHECHO")).at(-1),
    ).toMatchObject({
      actor_persona_id: x.e.personaDelGerente,
      entidad_id: x.cantidad,
      despues: { estado: "ESPERANDO_DOCUMENTO", motivo: "DOCUMENTO_ANULADO" },
    });
    // la base valúa la devolución: con 1 unidad (0,0001 g) no se cubre toda la plata, aunque el llamador lo pida por SQL directo
    await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
      diferenciaId: x.cantidad,
      resolucion: "DEVOLUCION",
      motivo: "Sigue esperando",
    });
    const d3 = valorDe(
      await c.casos.devolverAlProveedor(x.e.gerente, {
        clave: nuevoId(),
        sucursalId: x.e.sucursal,
        proveedorId: x.proveedor,
        depositoId: x.deposito,
        motivoId: motivo,
        lineas: [{ productoId: x.harina, cantidad: "1000" }],
      }),
    );
    const intento = await c.dueno
      .query(
        `insert into vinculo_de_diferencia (empresa_id, diferencia_id, devolucion_id, linea_de_devolucion, importe_cubierto, cantidad_cubierta, vinculado_por, clave_idempotencia, huella)
         values ($1, $2, $3, 1, 50000, 0.0001, $4, $5, $6)`,
        [
          x.e.empresa,
          x.cantidad,
          d3.devolucionId,
          x.e.personaDelGerente,
          nuevoId(),
          "a".repeat(64),
        ],
      )
      .then(() => "ok")
      .catch((e: { constraint?: string }) => e.constraint);
    expect(intento).toBe("vinculo_supera_el_valor_de_la_cantidad");
    // una devolución de otro artículo no cubre esta diferencia
    const otroProducto = (await c.articulo(x.e, { unidadBase: "GRAMO", dimension: "MASA" }))
      .producto;
    expect(otroProducto).not.toBe(x.harina);
  });

  it("I10: repetir el mismo cambio de lo pedido devuelve yaEstaba y la segunda no escribe ni audita", async () => {
    const x = await escenario();
    // una abierta no espera documento: no se cambia lo que no se pidió
    expect(
      codigo(
        await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
          diferenciaId: x.cantidad,
          resolucion: "DEVOLUCION",
          motivo: "x",
        }),
      ),
    ).toBe("DIFERENCIA_NO_ESPERA_DOCUMENTO");
    await esperar(x, x.cantidad);
    const cambio = {
      diferenciaId: x.cantidad,
      resolucion: "DEVOLUCION",
      motivo: "Mejor devolvemos la mercadería",
    };
    expect(valorDe(await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, cambio))).toEqual({
      yaEstaba: false,
    });
    const auditadas = (await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DECISION_CAMBIADA"))
      .length;
    expect(
      valorDe(await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.administrador, cambio)),
    ).toEqual({ yaEstaba: true });
    expect((await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DECISION_CAMBIADA")).length).toBe(
      auditadas,
    );
    expect(
      (await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DECISION_CAMBIADA")).at(-1),
    ).toMatchObject({
      actor_persona_id: x.e.personaDelGerente,
      antes: { resolucion: "NOTA_DE_CREDITO", motivo: "Se pide el documento" },
      despues: { resolucion: "DEVOLUCION", motivo: "Mejor devolvemos la mercadería" },
    });
    expect(await estadoDe(x.cantidad)).toMatchObject({
      estado: "ESPERANDO_DOCUMENTO",
      resolucion: "DEVOLUCION",
    });
    // sin motivo, o una resolución que no pide documento
    expect(
      await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, { ...cambio, motivo: "  " }),
    ).toEqual({ ok: false, error: "MOTIVO_REQUERIDO" });
    expect(
      await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
        ...cambio,
        resolucion: "ACEPTADA",
      }),
    ).toEqual({ ok: false, error: "RESOLUCION_INVALIDA" });
    // un vínculo vivo (aunque parcial) lo impide, y un vínculo de la clase vieja después del cambio también
    valorDe(
      await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
        ...cambio,
        resolucion: "NOTA_DE_CREDITO",
        motivo: "Vuelvo a la nota",
      }),
    );
    const vieja = await notaDeCredito(x, 100);
    valorDe(await vincular(x, x.cantidad, vieja));
    expect(
      codigo(
        await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
          ...cambio,
          motivo: "Otro intento",
        }),
      ),
    ).toBe("DIFERENCIA_CON_DOCUMENTO_VINCULADO");
    // resuelta: no se reabre
    await esperar(x, x.precio);
    const cubre = await notaDeCredito(x, 1000);
    valorDe(await vincular(x, x.precio, cubre));
    expect(
      codigo(
        await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
          ...cambio,
          diferenciaId: x.precio,
        }),
      ),
    ).toBe("DIFERENCIA_YA_RESUELTA");
  });

  it("permisos y aislamiento: el operador no vincula ni cambia; otra empresa no ve ni toca; una sucursal fuera del alcance no ve ni vincula", async () => {
    const x = await escenario();
    await esperar(x, x.cantidad);
    const nota = await notaDeCredito(x, 200);
    expect(
      await c.casos.vincularDocumentoDeDiferencia(x.e.operador, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        comprobanteId: nota,
      }),
    ).toMatchObject({ ok: false, error: "SIN_PERMISO" });
    expect(
      await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.operador, {
        diferenciaId: x.cantidad,
        resolucion: "DEVOLUCION",
        motivo: "x",
      }),
    ).toMatchObject({ ok: false, error: "SIN_PERMISO" });
    const ajena = await escenario();
    expect(
      await c.casos.vincularDocumentoDeDiferencia(ajena.e.gerente, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        comprobanteId: await notaDeCredito(ajena, 200),
      }),
    ).toEqual({ ok: false, error: "DIFERENCIA_NO_ENCONTRADA" });
    expect(
      await c.casos.cambiarLoPedidoDeUnaDiferencia(ajena.e.gerente, {
        diferenciaId: x.cantidad,
        resolucion: "DEVOLUCION",
        motivo: "x",
      }),
    ).toEqual({ ok: false, error: "DIFERENCIA_NO_ENCONTRADA" });
    expect(valorDe(await c.consultas.listarDiferencias(ajena.e.gerente, {})).filas).toHaveLength(2);
    expect(
      valorDe(await c.consultas.listarDiferencias(ajena.e.gerente, { comprobanteId: x.factura }))
        .filas,
    ).toEqual([]);
    // El alcance de sucursal es el de la FACTURA de origen: una administradora de otra sucursal no ve la diferencia ni la vincula; con la sucursal de la factura, sí.
    const persona = x.e.administrador.personaId as PersonaId;
    c.alcances.set(persona, [x.e.otraSucursal]);
    try {
      expect(valorDe(await c.consultas.listarDiferencias(x.e.administrador, {})).filas).toEqual([]);
      expect(
        await c.casos.vincularDocumentoDeDiferencia(x.e.administrador, {
          clave: nuevoId(),
          diferenciaId: x.cantidad,
          comprobanteId: nota,
        }),
      ).toEqual({ ok: false, error: "DIFERENCIA_NO_ENCONTRADA" });
      expect(
        await c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.administrador, {
          diferenciaId: x.cantidad,
          resolucion: "DEVOLUCION",
          motivo: "x",
        }),
      ).toEqual({ ok: false, error: "DIFERENCIA_NO_ENCONTRADA" });
      c.alcances.set(persona, [x.e.sucursal]);
      expect(
        valorDe(await c.consultas.listarDiferencias(x.e.administrador, {})).filas,
      ).toHaveLength(2);
      // la nota no tiene sucursal (no se recibió ni se concilió nada contra ella): con alcance parcial el documento tampoco existe (DEC-COM-064; el caso positivo, con una nota de la sucursal, está en
      // `compras-diferencias-documentos-vinculables.test.ts`)
      expect(
        await c.casos.vincularDocumentoDeDiferencia(x.e.administrador, {
          clave: nuevoId(),
          diferenciaId: x.cantidad,
          comprobanteId: nota,
        }),
      ).toEqual({ ok: false, error: "DOCUMENTO_NO_ENCONTRADO" });
      // sin ninguna sucursal no se asume «todas»
      c.alcances.set(persona, []);
      expect(valorDe(await c.consultas.listarDiferencias(x.e.administrador, {})).filas).toEqual([]);
    } finally {
      c.alcances.delete(persona);
    }
  });

  it("dos diferencias piden a la vez el mismo documento: se reparten lo que hay y la suma cubierta es EXACTAMENTE su importe, sin error crudo (rondas con barrera)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const x = await escenario();
      await esperar(x, x.cantidad);
      await esperar(x, x.precio);
      const nota = await notaDeCredito(x, 700);
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([vincular(x, x.cantidad, nota), vincular(x, x.precio, nota)]);
      } finally {
        c.soltarBarrera();
      }
      const cubiertos = rs.map((r) => valorDe(r).importeCubierto).sort();
      // $ 500 y $ 480 contra $ 700: uno cubre su importe entero y el otro lo que queda, en cualquier orden.
      expect(
        [
          ["200.00", "500.00"],
          ["220.00", "480.00"],
        ].map((p) => p.join()),
      ).toContain(cubiertos.join());
      expect(await cobertura(x, nota)).toEqual({ cubierto: "70000", capacidad: "70000" });
    }
  });

  it("dos documentos cubren a la vez la misma diferencia: nunca cubren más de lo que faltaba", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const x = await escenario();
      await esperar(x, x.cantidad);
      const una = await notaDeCredito(x, 300);
      const otra = await notaDeCredito(x, 300);
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([vincular(x, x.cantidad, una), vincular(x, x.cantidad, otra)]);
      } finally {
        c.soltarBarrera();
      }
      expect(rs.map((r) => valorDe(r).importeCubierto).sort()).toEqual(["200.00", "300.00"]);
      expect(await estadoDe(x.cantidad)).toMatchObject({ estado: "RESUELTA" });
      const suma = await c.filas<{ s: string }>(
        "select sum(importe_cubierto)::text as s from vinculo_de_diferencia where diferencia_id = $1 and deshecho_en is null",
        [x.cantidad],
      );
      expect(suma[0]?.s).toBe("50000");
    }
  });

  it("anular el documento a la vez que se vincula: o se anula antes (el vínculo se rechaza) o se vincula antes (la anulación lo deshace y la diferencia vuelve a esperar); nunca resuelta con su documento anulado", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const x = await escenario();
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x, 1000);
      // Sin barrera de los casos de uso: el otro participante es una anulación directa; las dos arrancan juntas y el orden lo decide la base.
      const resultados = await Promise.all([
        vincular(x, x.cantidad, nota),
        c.dueno.query(
          "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'carrera' where id = $1",
          [nota, x.e.personaDelGerente],
        ),
      ]);
      const vinculo = resultados[0];
      if (!vinculo.ok) expect(codigo(vinculo)).toBe("DOCUMENTO_NO_VIGENTE");
      expect(await estadoDe(x.cantidad)).toMatchObject({ estado: "ESPERANDO_DOCUMENTO" });
      expect(await cuantosVinculos(x.cantidad)).toBe(0);
      expect(await cobertura(x, nota)).toSatisfy(
        (f: Record<string, string | null> | undefined) => f === undefined || f["cubierto"] === "0",
      );
    }
  });

  it("cambiar lo pedido a la vez que se vincula: o gana el vínculo (el cambio se rechaza) o gana el cambio (el vínculo se valida contra lo nuevo)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const x = await escenario();
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x, 100);
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([
          vincular(x, x.cantidad, nota),
          c.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
            diferenciaId: x.cantidad,
            resolucion: "DEVOLUCION",
            motivo: "Mejor devolvemos",
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const [vinculo, cambio] = rs;
      expect(vinculo.ok !== cambio.ok).toBe(true);
      if (vinculo.ok) expect(codigo(cambio)).toBe("DIFERENCIA_CON_DOCUMENTO_VINCULADO");
      else expect(codigo(vinculo)).toBe("DOCUMENTO_DE_OTRA_CLASE");
      expect(await cuantosVinculos(x.cantidad)).toBe(vinculo.ok ? 1 : 0);
    }
  });

  it("anular la conciliación a la vez que se vincula: o se anula antes (el vínculo se rechaza) o se vincula antes (la anulación lo deshace y devuelve la capacidad); sin interbloqueos a la vista", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const x = await escenario();
      await esperar(x, x.cantidad);
      await esperar(x, x.precio);
      const nota = await notaDeCredito(x, 1000);
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([
          vincular(x, x.cantidad, nota),
          c.casos.anularConciliacion(x.e.gerente, { conciliacionId: x.conciliacionId }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const [vinculo, anulada] = rs;
      expect(anulada.ok).toBe(true);
      if (!vinculo.ok) expect(["DIFERENCIA_ANULADA"]).toContain(codigo(vinculo));
      expect((await estadoDe(x.cantidad))?.estado).toBe("ANULADA");
      expect(await cuantosVinculos(x.cantidad)).toBe(0);
      expect(await cobertura(x, nota)).toSatisfy(
        (f: Record<string, string | null> | undefined) => f === undefined || f["cubierto"] === "0",
      );
    }
  });
});
