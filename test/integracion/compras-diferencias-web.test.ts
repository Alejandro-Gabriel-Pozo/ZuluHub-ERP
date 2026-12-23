import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cambiarLoPedido,
  fichaDeLaDiferencia,
  listarLasDiferencias,
  resolverLaDiferencia,
  vincularElDocumento,
} from "../../src/composicion/diferencias-web";
import { nuevoId } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armar, conDiferencias, esperar, notaDeCredito } from "./compras-diferencias-apoyo";

/**
 * «Diferencias de compra» por la composición web y con base real: la lista por estado, que resolver dos veces (también dos personas a la vez) queda UNA vez con UNA auditoría, que otra resolución después no pisa la
 * primera, y que ni quien no tiene permiso ni otra empresa ven o resuelven.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("diferencias de compra: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const dependencias = () => ({
    casosDeUso: () => c.casos,
    consultas: () => c.consultas,
    respuesta: { registrar: () => undefined },
  });
  const conDos = async () => conDiferencias(await armar(c));
  type X = Awaited<ReturnType<typeof conDos>>;
  const lista = async (x: X, parametros: unknown = {}) => {
    const r = await listarLasDiferencias(dependencias(), x.e.gerente, parametros);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.dato;
  };
  const resueltas = (x: X) =>
    c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'DIFERENCIA_DE_COMPRA_RESUELTA'",
      [x.e.empresa],
    );

  it("sin parámetros lista las abiertas; por estado, las de ese estado", async () => {
    const x = await conDos();
    const abiertas = await lista(x);
    expect(abiertas.estado).toBe("ABIERTA");
    expect(abiertas.diferencias.map((d) => d.diferenciaId).sort()).toEqual(
      [x.cantidad, x.precio].sort(),
    );
    expect(abiertas.diferencias.every((d) => d.proveedorNombre !== null)).toBe(true);
    expect((await lista(x, { estado: "RESUELTA" })).diferencias).toEqual([]);
    for (const parametros of [{ estado: "OTRA" }, { despues: "x" }]) {
      expect((await listarLasDiferencias(dependencias(), x.e.gerente, parametros)).ok).toBe(false);
    }
  });

  it("doble toque y dos personas a la vez: una resolución, una auditoría; otra distinta no la pisa", async () => {
    const x = await conDos();
    const pedido = { diferenciaId: x.precio, resolucion: "ACEPTADA", motivo: "Precio conversado" };
    const dos = await Promise.all([
      resolverLaDiferencia(dependencias(), x.e.gerente, pedido),
      resolverLaDiferencia(dependencias(), x.e.administrador, pedido),
    ]);
    expect(dos.map((r) => (r.ok ? r.dato.yaEstaba : null)).sort()).toEqual([false, true]);
    expect(await resolverLaDiferencia(dependencias(), x.e.gerente, pedido)).toEqual({
      ok: true,
      dato: { yaEstaba: true },
    });
    const otra = { ...pedido, resolucion: "CORREGIDA_POR_EL_PROVEEDOR" };
    expect((await resolverLaDiferencia(dependencias(), x.e.gerente, otra)).ok).toBe(false);
    expect(await resueltas(x)).toBe(1);
    expect((await lista(x)).diferencias.map((d) => d.diferenciaId)).toEqual([x.cantidad]);
    expect((await lista(x, { estado: "RESUELTA" })).diferencias).toMatchObject([
      { diferenciaId: x.precio, resolucion: "ACEPTADA", motivo: "Precio conversado" },
    ]);
  });

  it("la que pide un documento queda esperando", async () => {
    const x = await conDos();
    const pedido = { diferenciaId: x.cantidad, resolucion: "NOTA_DE_CREDITO", motivo: "Se pide" };
    expect((await resolverLaDiferencia(dependencias(), x.e.gerente, pedido)).ok).toBe(true);
    expect((await lista(x, { estado: "ESPERANDO_DOCUMENTO" })).diferencias).toHaveLength(1);
    expect(await resueltas(x)).toBe(0);
  });

  it("el empleado, otra empresa, sin resolución, sin motivo o con un campo de más no resuelven", async () => {
    const x = await conDos();
    const otra = await armar(c);
    expect((await listarLasDiferencias(dependencias(), x.e.operador, {})).ok).toBe(false);
    const ajena = await listarLasDiferencias(dependencias(), otra.e.gerente, {});
    expect(ajena.ok ? ajena.dato.diferencias : null).toEqual([]);
    const pedido = { diferenciaId: x.precio, resolucion: "ACEPTADA", motivo: "Está bien" };
    for (const [quien, crudo] of [
      [x.e.operador, pedido],
      [otra.e.gerente, pedido],
      [x.e.gerente, { ...pedido, resolucion: "" }],
      [x.e.gerente, { ...pedido, motivo: " " }],
      [x.e.gerente, { ...pedido, empresaId: otra.e.empresa }],
    ] as const) {
      expect((await resolverLaDiferencia(dependencias(), quien, crudo)).ok).toBe(false);
    }
    expect((await lista(x)).diferencias).toHaveLength(2);
  });

  const vinculosVivos = (x: X) =>
    c.contar(
      "select count(*) as n from vinculo_de_diferencia where empresa_id = $1 and deshecho_en is null",
      [x.e.empresa],
    );
  const esperando = async () => {
    const x = await conDos();
    await esperar(x, x.cantidad);
    const nota = await notaDeCredito(x, 1000);
    return { x, nota, documento: `comprobante:${nota}` };
  };

  it("la ficha ofrece la nota; vincularla dos veces a la vez con la misma clave es UN vínculo y resuelve", async () => {
    const { x, nota, documento } = await esperando();
    const ficha = await fichaDeLaDiferencia(dependencias(), x.e.gerente, x.cantidad);
    if (!ficha.ok) throw new Error(JSON.stringify(ficha.error));
    expect(ficha.dato.diferencia).toMatchObject({ estado: "ESPERANDO_DOCUMENTO", falta: "500.00" });
    expect(ficha.dato.documentos).toMatchObject([{ tipo: "COMPROBANTE", comprobanteId: nota }]);
    const pedido = { clave: nuevoId(), diferenciaId: x.cantidad, documento };
    const dos = await Promise.all([
      vincularElDocumento(dependencias(), x.e.gerente, pedido),
      vincularElDocumento(dependencias(), x.e.gerente, pedido),
    ]);
    expect(dos.map((r) => (r.ok ? r.dato.resuelta : null))).toEqual([true, true]);
    expect(await vinculosVivos(x)).toBe(1);
    // Otra clave sobre lo ya resuelto no agrega nada.
    expect(
      (await vincularElDocumento(dependencias(), x.e.gerente, { ...pedido, clave: nuevoId() })).ok,
    ).toBe(false);
    expect(await vinculosVivos(x)).toBe(1);
  });

  it("cambiar lo pedido: repetir no escribe; con un documento vinculado se rechaza; vincular y cambiar a la vez deja uno solo", async () => {
    const { x, documento } = await esperando();
    const cambio = { diferenciaId: x.cantidad, resolucion: "DEVOLUCION", motivo: "Se devuelve" };
    expect(await cambiarLoPedido(dependencias(), x.e.gerente, cambio)).toEqual({
      ok: true,
      dato: { yaEstaba: false },
    });
    expect(await cambiarLoPedido(dependencias(), x.e.administrador, cambio)).toEqual({
      ok: true,
      dato: { yaEstaba: true },
    });
    const otro = { ...cambio, resolucion: "NOTA_DE_CREDITO" };
    await cambiarLoPedido(dependencias(), x.e.gerente, otro);
    const [vinculo, segundoCambio] = await Promise.all([
      vincularElDocumento(dependencias(), x.e.gerente, {
        clave: nuevoId(),
        diferenciaId: x.cantidad,
        documento,
      }),
      cambiarLoPedido(dependencias(), x.e.administrador, cambio),
    ]);
    expect([vinculo.ok, segundoCambio.ok].filter(Boolean)).toHaveLength(1);
    expect(await vinculosVivos(x)).toBe(vinculo.ok ? 1 : 0);
  });

  it("vincular y cambiar: ni el empleado, ni otra empresa, ni un documento mal escrito", async () => {
    const { x, documento } = await esperando();
    const otra = await armar(c);
    const pedido = { clave: nuevoId(), diferenciaId: x.cantidad, documento };
    for (const [quien, crudo] of [
      [x.e.operador, pedido],
      [otra.e.gerente, pedido],
      [x.e.gerente, { ...pedido, documento: "comprobante" }],
      [x.e.gerente, { ...pedido, documento: `devolucion:${nuevoId()}:0` }],
      [x.e.gerente, { ...pedido, empresaId: otra.e.empresa }],
    ] as const) {
      expect((await vincularElDocumento(dependencias(), quien, crudo)).ok).toBe(false);
    }
    for (const quien of [x.e.operador, otra.e.gerente]) {
      expect((await fichaDeLaDiferencia(dependencias(), quien, x.cantidad)).ok).toBe(false);
      expect(
        (
          await cambiarLoPedido(dependencias(), quien, {
            diferenciaId: x.cantidad,
            resolucion: "DEVOLUCION",
            motivo: "No",
          })
        ).ok,
      ).toBe(false);
    }
    expect(await vinculosVivos(x)).toBe(0);
  });
});
