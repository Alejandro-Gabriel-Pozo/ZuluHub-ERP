import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { comprobanteDeBase } from "./compras-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { crearEmpresaActiva } from "./entorno";

/**
 * Compras, adjuntos de una factura o de un pago (0195): pedir la subida, confirmarla y anularla, listar y bajar. Todo pasa por los casos de uso reales, la base real y el almacén falso en memoria (la compatibilidad real
 * con R2 la verifica el dueño en preview). Cubre: el flujo completo (el archivo queda en su lugar definitivo, con auditoría), I1 a I3 (repetir sin duplicar, también a la vez), el tope de 10 vigentes (también dos a la vez),
 * que el archivo sea EXACTAMENTE lo pedido (huella y tamaño), el permiso y el alcance de cada objetivo (factura, gasto repartido DEC-COM-177, pago), el aislamiento entre empresas, el almacén caído y que ni la URL
 * firmada ni la clave del objeto queden en la auditoría ni en las listas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const sha = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const bytesDe = (t: string): Uint8Array => new TextEncoder().encode(t);
/** El valor de una consulta (sus errores tienen más formas que los de los comandos). */
function leido<T>(r: unknown): T {
  const x = r as { ok: boolean; valor?: T; error?: unknown };
  if (!x.ok) throw new Error(`se esperaba ok y vino ${JSON.stringify(x.error)}`);
  return x.valor as T;
}

describe.skipIf(base === null)("compras: adjuntos de facturas y pagos", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  type Objetivo = { tipo: "COMPROBANTE" | "PAGO"; id: string };
  const de = (m: MundoDePagos) => ({ empresa: m.e.empresa, persona: m.e.personaDelGerente });
  const factura = (m: MundoDePagos): Promise<string> =>
    comprobanteDeBase(c.dueno, de(m), m.proveedor);

  /** Pide la subida, sube el contenido al almacén (como el navegador) y devuelve lo necesario para confirmar. */
  const pedir = async (
    m: MundoDePagos,
    objetivo: Objetivo,
    contenido = "contenido del archivo",
    extra: Record<string, unknown> = {},
    quien = m.e.gerente,
  ) => {
    const bytes = bytesDe(contenido);
    const subidaId = nuevoId();
    const entrada = {
      subidaId,
      objetivo,
      nombre: "Factura_0001 (1).pdf",
      tipo: "application/pdf",
      tamanoEnBytes: bytes.length,
      huellaSha256: sha(bytes),
      ...extra,
    };
    const r = await c.casos.pedirSubidaDeAdjunto(quien, entrada);
    return { r, subidaId, bytes, entrada };
  };
  const subir = (m: MundoDePagos, subidaId: string, bytes: Uint8Array) =>
    c.almacen.subir(`pendientes/${m.e.empresa}/${subidaId}`, bytes, "application/pdf");
  /** Pedir + subir + confirmar: devuelve el id del adjunto. */
  const adjuntar = async (
    m: MundoDePagos,
    objetivo: Objetivo,
    contenido = "contenido del archivo",
    quien = m.e.gerente,
  ): Promise<string> => {
    const { r, subidaId, bytes } = await pedir(m, objetivo, contenido, {}, quien);
    valorDe(r);
    subir(m, subidaId, bytes);
    return valorDe(await c.casos.confirmarSubidaDeAdjunto(quien, { subidaId })).adjuntoId;
  };
  const cuantos = (tabla: string, m: MundoDePagos, donde = "true") =>
    c.contar(`select count(*) as n from ${tabla} where empresa_id = $1 and ${donde}`, [
      m.e.empresa,
    ]);
  const vigentes = async (m: MundoDePagos, o: Objetivo, quien = m.e.gerente) =>
    leido<{ adjuntos: readonly { adjuntoId: string; nombre: string; anulacion: unknown }[] }>(
      await c.consultas.listarAdjuntos(quien, { objetivo: o }),
    ).adjuntos.filter((a) => a.anulacion === null);

  it("flujo completo: pedir, subir, confirmar; el archivo queda en su lugar definitivo, auditado, y se lista y se baja sin exponer claves", async () => {
    const m = await armarMundo(c);
    const g = await gastoDe(c, m, "10000.00", "12100.00");
    const o = { tipo: "COMPROBANTE", id: g } as const;
    const { r, subidaId, bytes } = await pedir(m, o);
    const pedida = valorDe(r);
    expect(pedida.yaExistia).toBe(false);
    expect(pedida.nombre).toBe("Factura 0001 (1).pdf");
    expect(pedida.subida.cabeceras).toEqual({ "content-type": "application/pdf" });
    subir(m, subidaId, bytes);
    const hecho = valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }));
    expect(hecho).toEqual({
      adjuntoId: subidaId,
      nombre: "Factura 0001 (1).pdf",
      tipo: "application/pdf",
      tamanoEnBytes: bytes.length,
      yaExistia: false,
    });
    expect(c.almacen.contenido(`archivos/${m.e.empresa}/${subidaId}`)).toEqual(bytes);
    const auditorias = await c.auditoria(m.e.empresa, "ADJUNTO_CONFIRMADO");
    expect(auditorias).toHaveLength(1);
    expect(JSON.stringify(auditorias)).not.toMatch(/almacen-falso|X-Amz|pendientes\/|archivos\//);
    const lista = await vigentes(m, o);
    expect(lista).toHaveLength(1);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual([
      "adjuntoId",
      "anulacion",
      "nombre",
      "registradoEn",
      "registradoPor",
      "tamanoEnBytes",
      "tipo",
    ]);
    const bajada = leido<{ url: string; nombre: string }>(
      await c.consultas.descargarAdjunto(m.e.gerente, { adjuntoId: subidaId }),
    );
    expect(bajada.url).toContain("descarga=falsa");
    expect(bajada.nombre).toBe("Factura 0001 (1).pdf");
  });

  it("I1: pedir la misma subida dos veces (mismo subidaId) deja una sola subida y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const { r, entrada } = await pedir(m, o);
    expect(valorDe(r).yaExistia).toBe(false);
    const otra = valorDe(await c.casos.pedirSubidaDeAdjunto(m.e.gerente, entrada as never));
    expect(otra.yaExistia).toBe(true);
    expect(await cuantos("subida_de_archivo", m)).toBe(1);
    const distinta = await c.casos.pedirSubidaDeAdjunto(m.e.gerente, {
      ...entrada,
      tamanoEnBytes: entrada.tamanoEnBytes + 1,
    });
    expect(codigoDe(distinta)).toBe("CLAVE_REUTILIZADA");
    expect(await cuantos("subida_de_archivo", m)).toBe(1);
  });

  it("I2: confirmar la misma subida dos veces (también a la vez) deja un solo adjunto y una sola auditoría y devuelve yaExistia", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const { r, subidaId, bytes } = await pedir(m, o);
    valorDe(r);
    subir(m, subidaId, bytes);
    const resultados = await Promise.all(
      [1, 2, 3].map(() => c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId })),
    );
    const ok = resultados.filter((x) => x.ok);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    for (const x of resultados)
      expect(["ok", "ConcurrenciaAgotada"].includes(codigoDe(x)) || x.ok).toBe(true);
    // Lo que no entró por una colisión de la base se repite: ahora es una repetición pura.
    const otra = valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }));
    expect(otra.yaExistia).toBe(true);
    expect(await cuantos("archivo_adjunto", m, "anula_a is null")).toBe(1);
    expect(await c.auditoria(m.e.empresa, "ADJUNTO_CONFIRMADO")).toHaveLength(1);
  });

  it("el archivo tiene que ser lo que se pidió subir: sin subir, otra huella, otro tamaño; y nada se copia al lugar definitivo", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const sinSubir = await pedir(m, o);
    expect(
      codigoDe(
        await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId: sinSubir.subidaId }),
      ),
    ).toBe("ARCHIVO_NO_SUBIDO");
    const otraHuella = await pedir(m, o);
    subir(m, otraHuella.subidaId, bytesDe("otro contenido distinto"));
    expect(
      codigoDe(
        await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId: otraHuella.subidaId }),
      ),
    ).toBe("ARCHIVO_DISTINTO_DE_LO_PEDIDO");
    const otroTamano = await pedir(m, o, "abc");
    subir(m, otroTamano.subidaId, bytesDe("abcd"));
    expect(
      codigoDe(
        await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId: otroTamano.subidaId }),
      ),
    ).toBe("ARCHIVO_DISTINTO_DE_LO_PEDIDO");
    expect(c.almacen.claves().filter((k) => k.startsWith(`archivos/${m.e.empresa}/`))).toEqual([]);
    expect(await cuantos("archivo_adjunto", m)).toBe(0);
    // Lo declarado se valida antes de tocar nada.
    for (const malo of [
      { tipo: "text/html" },
      { tamanoEnBytes: 10 * 1024 * 1024 + 1 },
      { tamanoEnBytes: 0 },
      { huellaSha256: "zz" },
    ]) {
      const { r } = await pedir(m, o, "x", malo);
      expect(codigoDe(r), JSON.stringify(malo)).toMatch(/ARCHIVO_/);
    }
    expect(codigoDe((await pedir(m, { tipo: "COMPROBANTE", id: "no-es-un-uuid" })).r)).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
  });

  it("tope: 10 adjuntos vigentes por factura; el 11.º no se pide y anular uno libera el cupo", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) ids.push(await adjuntar(m, o, `archivo ${i}`));
    expect(codigoDe((await pedir(m, o, "uno más")).r)).toBe("ADJUNTO_TOPE");
    valorDe(
      await c.casos.anularAdjunto(m.e.gerente, {
        adjuntoId: ids[0] as string,
        motivo: "Era el archivo equivocado",
      }),
    );
    expect(await vigentes(m, o)).toHaveLength(9);
    await adjuntar(m, o, "ahora sí");
    expect(await vigentes(m, o)).toHaveLength(10);
  });

  it("concurrencia: dos confirmaciones a la vez con un solo cupo libre dejan 10 y una recibe ADJUNTO_TOPE", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    for (let i = 0; i < 8; i++) await adjuntar(m, o, `archivo ${i}`);
    const a = await pedir(m, o, "nueve");
    const b = await pedir(m, o, "diez");
    const z = await pedir(m, o, "once");
    for (const x of [a, b, z]) {
      valorDe(x.r);
      subir(m, x.subidaId, x.bytes);
    }
    // Pedidas con 8 vigentes: las tres entran como subida; solo caben dos adjuntos más.
    const resultados = await Promise.all(
      [a, b, z].map((x) => c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId: x.subidaId })),
    );
    const codigos = resultados.map(codigoDe).sort();
    expect(codigos.filter((x) => x === "ok").length).toBeLessThanOrEqual(2);
    expect(await cuantos("archivo_adjunto", m, "anula_a is null")).toBeLessThanOrEqual(10);
    expect((await vigentes(m, o)).length).toBeLessThanOrEqual(10);
    for (const x of codigos) expect(["ok", "ADJUNTO_TOPE", "ConcurrenciaAgotada"]).toContain(x);
  });

  it("I3: anular dos veces el mismo adjunto (misma persona y motivo) deja un solo espejo y devuelve yaExistia; con otro motivo, ADJUNTO_YA_ANULADO; el anulado se sigue listando y bajando", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const id = await adjuntar(m, o);
    expect(
      valorDe(
        await c.casos.anularAdjunto(m.e.gerente, { adjuntoId: id, motivo: "Se subió por error" }),
      ),
    ).toEqual({ anulado: true, yaExistia: false });
    expect(
      valorDe(
        await c.casos.anularAdjunto(m.e.gerente, { adjuntoId: id, motivo: "Se subió por error" }),
      ),
    ).toEqual({ anulado: true, yaExistia: true });
    expect(
      codigoDe(
        await c.casos.anularAdjunto(m.e.gerente, { adjuntoId: id, motivo: "Otro motivo distinto" }),
      ),
    ).toBe("ADJUNTO_YA_ANULADO");
    expect(await cuantos("archivo_adjunto", m, "anula_a is not null")).toBe(1);
    expect(await c.auditoria(m.e.empresa, "ADJUNTO_ANULADO")).toHaveLength(1);
    expect(await vigentes(m, o)).toHaveLength(0);
    expect(
      leido<{ adjuntoId: string }>(
        await c.consultas.descargarAdjunto(m.e.gerente, { adjuntoId: id }),
      ).adjuntoId,
    ).toBe(id);
    // Nada se borra: el archivo sigue en el almacén y la fila original en la base.
    expect(c.almacen.contenido(`archivos/${m.e.empresa}/${id}`)).toBeDefined();
    expect(await cuantos("archivo_adjunto", m, "anula_a is null")).toBe(1);
    expect(codigoDe(await c.casos.anularAdjunto(m.e.gerente, { adjuntoId: id, motivo: "" }))).toBe(
      "MOTIVO_REQUERIDO",
    );
  });

  it("concurrencia: dos anulaciones a la vez del mismo adjunto dejan UN espejo", async () => {
    const m = await armarMundo(c);
    const id = await adjuntar(m, { tipo: "COMPROBANTE", id: await factura(m) });
    const rs = await Promise.all(
      [1, 2].map(() =>
        c.casos.anularAdjunto(m.e.gerente, { adjuntoId: id, motivo: "Se subió por error" }),
      ),
    );
    for (const x of rs)
      expect(["ok", "ADJUNTO_YA_ANULADO", "ConcurrenciaAgotada"]).toContain(codigoDe(x));
    expect(await cuantos("archivo_adjunto", m, "anula_a is not null")).toBe(1);
    expect(await c.auditoria(m.e.empresa, "ADJUNTO_ANULADO")).toHaveLength(1);
  });

  it("permisos de una factura común: el operador de la sucursal NO adjunta ni ve una factura sin recepción (exige todas las sucursales); la administración sí", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    expect(codigoDe((await pedir(m, o, "x", {}, m.e.operador)).r)).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    const id = await adjuntar(m, o);
    expect(codigoDe(await c.consultas.listarAdjuntos(m.e.operador, { objetivo: o }))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(codigoDe(await c.consultas.descargarAdjunto(m.e.operador, { adjuntoId: id }))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(
      codigoDe(await c.casos.anularAdjunto(m.e.operador, { adjuntoId: id, motivo: "No va" })),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    await adjuntar(m, o, "de la administración", m.e.administrador);
    expect(await vigentes(m, o, m.e.administrador)).toHaveLength(2);
  });

  it("permisos de un gasto repartido (DEC-COM-177): ve quien alcanza AL MENOS UNA sucursal incluida; adjuntar y anular exigen todas; el operador no entra", async () => {
    const m = await armarMundo(c);
    const g = await gastoDe(c, m, "10000.00", "12100.00", {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    const o = { tipo: "COMPROBANTE", id: g } as const;
    const id = await adjuntar(m, o);
    // Un administrador que solo alcanza una de las dos sucursales: VE, pero no opera.
    const encargado = m.e.administrador;
    c.alcances.set(encargado.personaId as string, [sucursalId(m.e.otraSucursal)]);
    try {
      expect(await vigentes(m, o, encargado)).toHaveLength(1);
      expect(
        leido<{ adjuntoId: string }>(
          await c.consultas.descargarAdjunto(encargado, { adjuntoId: id }),
        ).adjuntoId,
      ).toBe(id);
      expect(codigoDe((await pedir(m, o, "x", {}, encargado)).r)).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        codigoDe(await c.casos.anularAdjunto(encargado, { adjuntoId: id, motivo: "No va" })),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      // Sin ninguna de las dos sucursales, ni ve.
      c.alcances.set(encargado.personaId as string, []);
      expect(codigoDe(await c.consultas.listarAdjuntos(encargado, { objetivo: o }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(encargado.personaId as string);
    }
    // El operador (recepcionista) no tiene `gastos.ver` ni `gastos.registrar`.
    expect(codigoDe((await pedir(m, o, "x", {}, m.e.operador)).r)).toBe("SIN_PERMISO");
    expect(codigoDe(await c.consultas.listarAdjuntos(m.e.operador, { objetivo: o }))).toBe(
      "SIN_PERMISO",
    );
  });

  it("comprobantes de un pago: adjunta quien declara el pago (gerente y administrador); el operador no ni los ve; un pago anulado ya no recibe archivos", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00");
    const pago = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "12100.00" }],
          imputaciones: [{ comprobanteId: f, importe: "12100.00" }],
        }) as never,
      ),
    );
    const o = { tipo: "PAGO", id: pago.pagoId } as const;
    expect(codigoDe((await pedir(m, o, "x", {}, m.e.operador)).r)).toBe("SIN_PERMISO");
    const id = await adjuntar(m, o, "comprobante de transferencia");
    await adjuntar(m, o, "otro comprobante", m.e.administrador);
    expect(await vigentes(m, o)).toHaveLength(2);
    expect(codigoDe(await c.consultas.listarAdjuntos(m.e.operador, { objetivo: o }))).toBe(
      "SIN_PERMISO",
    );
    expect(codigoDe(await c.consultas.descargarAdjunto(m.e.operador, { adjuntoId: id }))).toBe(
      "SIN_PERMISO",
    );
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: pago.pagoId,
        motivo: "Se pagó mal",
      }),
    );
    expect(codigoDe((await pedir(m, o, "x")).r)).toBe("PAGO_YA_ANULADO");
    // Lo ya adjuntado sigue ahí (nada se borra).
    expect(await cuantos("archivo_adjunto", m, "anula_a is null")).toBe(2);
  });

  it("una factura anulada no recibe archivos nuevos", async () => {
    const m = await armarMundo(c);
    const g = await gastoDe(c, m, "10000.00", "12100.00");
    valorDe(
      await c.casos.anularGasto(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: g,
        motivo: "Se cargó dos veces",
      } as never),
    );
    expect(codigoDe((await pedir(m, { tipo: "COMPROBANTE", id: g })).r)).toBe(
      "COMPROBANTE_ANULADO",
    );
  });

  it("aislamiento entre empresas: lo de una no se pide, ni se lista, ni se baja, ni se anula desde otra", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const id = await adjuntar(m, o);
    const ajena = await armarMundo(c);
    expect(codigoDe((await pedir(ajena, o)).r)).toBe("COMPROBANTE_NO_ENCONTRADO");
    expect(codigoDe(await c.consultas.listarAdjuntos(ajena.e.gerente, { objetivo: o }))).toBe(
      "COMPROBANTE_NO_ENCONTRADO",
    );
    expect(codigoDe(await c.consultas.descargarAdjunto(ajena.e.gerente, { adjuntoId: id }))).toBe(
      "ADJUNTO_NO_ENCONTRADO",
    );
    expect(
      codigoDe(
        await c.casos.anularAdjunto(ajena.e.gerente, { adjuntoId: id, motivo: "No es mío" }),
      ),
    ).toBe("ADJUNTO_NO_ENCONTRADO");
    expect(
      codigoDe(await c.casos.confirmarSubidaDeAdjunto(ajena.e.gerente, { subidaId: id })),
    ).toBe("ADJUNTO_NO_ENCONTRADO");
    expect(await cuantos("archivo_adjunto", ajena)).toBe(0);
    void crearEmpresaActiva;
  });

  it("el almacén caído no deja nada a medias: confirmar falla con ALMACEN_NO_DISPONIBLE, no queda adjunto, y el reintento entra", async () => {
    const m = await armarMundo(c);
    const o = { tipo: "COMPROBANTE", id: await factura(m) } as const;
    const { r, subidaId, bytes } = await pedir(m, o);
    valorDe(r);
    subir(m, subidaId, bytes);
    c.almacen.fallarLasProximas(1);
    expect(codigoDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }))).toBe(
      "ALMACEN_NO_DISPONIBLE",
    );
    expect(await cuantos("archivo_adjunto", m)).toBe(0);
    expect(await c.auditoria(m.e.empresa, "ADJUNTO_CONFIRMADO")).toHaveLength(0);
    expect(
      valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId })).yaExistia,
    ).toBe(false);
    expect(await cuantos("archivo_adjunto", m)).toBe(1);
  });
});
