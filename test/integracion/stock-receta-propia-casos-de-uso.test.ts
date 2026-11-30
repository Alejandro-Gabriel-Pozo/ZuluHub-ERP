import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeStock,
  type CasosDeUsoDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import type { Transacciones } from "../../src/puertos/transacciones";
import { productoDeBase } from "./catalogo-apoyo";
import type { TxDePrueba } from "./entorno";
import { comoEmpresa } from "./entorno";
import {
  crearAsignacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
} from "./fixtures-identidad";
import { articuloDeBase } from "./stock-apoyo";
import { firme } from "./stock-casos-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * Receta propia por sucursal, T4: `guardarComposicionPropia` y `volverALaCentral` con la base real y los roles reales. El gerente de UNA sucursal edita la receta propia de SU sucursal (no la de otra
 * ni la central); la central la sigue editando solo quien tiene alcance sobre toda la empresa y nunca crea ni cambia una propia.
 * Previene: que una sucursal pise la receta de otra o la de la central, que un doble clic duplique versiones y que una receta propia se mezcle entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

/** Lo que todo rol propio lleva sí o sí (los pisos de la plataforma): la base no deja guardar un rol sin ellas. */
const PISOS_DE_LA_PLATAFORMA = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];
const kilos = { unidadBase: "KILOGRAMO", dimension: "MASA" } as const;

describe.skipIf(base === null)("receta propia por sucursal: casos de uso (T4)", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      stock: true,
      conexiones: 12,
      ajustarTx: (tx: TxDePrueba): TxDePrueba => ({
        ...tx,
        derechos: {
          ...tx.derechos,
          deLaEmpresa: async (contexto) => {
            const reales = await tx.derechos.deLaEmpresa(contexto);
            return {
              ...reales,
              perillas: new Map(
                [...reales.perillas].map(([perilla, valor]) => [
                  perilla,
                  perilla === "subcomposiciones" && valor.tipo === "INTERRUPTOR"
                    ? { ...valor, encendida: true }
                    : valor,
                ]),
              ),
            };
          },
        },
      }),
    });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: m.reglas,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /**
   * Una persona con un ROL PROPIO de la empresa («Gerente de sucursal») que lleva `composiciones.editar` y está asignada a UNA sola sucursal: así se arma hoy el gerente de una sucursal, sin tocar el
   * modelo de permisos (el gerente y el administrador operan en todas las sucursales; el rol propio, solo en las asignadas).
   */
  const gerenteDe = async (e: EscenarioDeVentas, sucursal: string) => {
    const p = await crearPersonaDeBase(m.dueno);
    await crearMembresiaDeBase(m.dueno, e.empresa, p.id, "OPERADOR");
    await crearAsignacionDeBase(m.dueno, e.empresa, p.id, sucursal);
    const rol = randomUUID();
    await m.dueno.query(
      "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
      [rol, e.empresa, `Gerente de sucursal ${rol}`],
    );
    await m.dueno.query(
      "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
      [e.empresa, rol, [...PISOS_DE_LA_PLATAFORMA, "composiciones.editar", "stock.ver"], p.id],
    );
    await m.dueno.query("alter table membresia disable trigger membresia_cambio");
    await m.dueno.query(
      "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
      [e.empresa, p.id, rol],
    );
    await m.dueno.query("alter table membresia enable trigger membresia_cambio");
    return { ...comoEmpresa(empresaId(e.empresa), personaId(p.id)), ahora: e.gerente.ahora };
  };
  const linea = (productoId: string, cantidad: string) => ({
    productoId,
    cantidad,
    unidadId: "KILOGRAMO",
  });

  /** Un plato con receta CENTRAL (versión 1: 0,1 kg de harina) y un gerente de cada sucursal. */
  const escenario = async () => {
    const e = await m.escenario();
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const queso = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const plato = await productoDeBase(m.dueno, e.empresa, { clase: "VENDIBLE" });
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(harina.producto, "0.1")],
      }),
    );
    const gerenteA = await gerenteDe(e, e.sucursal);
    const gerenteB = await gerenteDe(e, e.otraSucursal);
    return { e, harina, queso, plato, gerenteA, gerenteB };
  };
  const propias = (plato: string) =>
    m.filas<{ sucursal_id: string; numero: number; origen_numero: number; componentes: string }>(
      `select c.sucursal_id, c.numero, c.origen_numero,
              (select count(*) from componente_de_composicion k where k.composicion_id = c.id)::text as componentes
         from composicion c where c.producto_id = $1 and c.sucursal_id is not null order by c.sucursal_id, c.numero`,
      [plato],
    );
  const centrales = (plato: string) =>
    m.filas<{ numero: number }>(
      "select numero from composicion where producto_id = $1 and sucursal_id is null order by numero",
      [plato],
    );
  const auditadas = async (empresa: string, accion: string) =>
    (
      await m.filas<{ n: string }>(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
        [empresa, accion],
      )
    )[0]?.n;

  it("el gerente de la sucursal guarda su receta propia: versión 1 de la sucursal, nacida de la central 1; la central no cambia", async () => {
    const { e, queso, plato, gerenteA } = await escenario();
    const r = valorDe(
      await stock.guardarComposicionPropia(gerenteA, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 1,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(queso.producto, "0.5")],
      }),
    );
    expect(r).toEqual({ version: 1, yaExistia: false });
    expect(await propias(plato)).toEqual([
      { sucursal_id: e.sucursal, numero: 1, origen_numero: 1, componentes: "1" },
    ]);
    expect(await centrales(plato)).toEqual([{ numero: 1 }]);
    expect(await auditadas(e.empresa, "COMPOSICION_PROPIA_GUARDADA")).toBe("1");
  });

  it("permisos: el gerente de una sucursal no edita la de otra ni la central; un operador no edita; sin sucursal válida se rechaza", async () => {
    const { e, queso, plato, gerenteA } = await escenario();
    const pedido = (sucursalId: string) => ({
      productoId: plato,
      sucursalId,
      origenNumero: 1,
      versionEsperada: 0,
      rinde: "1",
      componentes: [linea(queso.producto, "0.5")],
    });
    expect(await stock.guardarComposicionPropia(gerenteA, pedido(e.otraSucursal))).toMatchObject({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    // La central exige alcance sobre toda la empresa.
    expect(
      await stock.guardarComposicion(gerenteA, {
        productoId: plato,
        versionEsperada: 1,
        rinde: "1",
        componentes: [linea(queso.producto, "0.5")],
      }),
    ).toMatchObject({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(await stock.guardarComposicionPropia(e.operador, pedido(e.sucursal))).toMatchObject({
      ok: false,
    });
    expect(await stock.guardarComposicionPropia(e.gerente, pedido("no-es-un-uuid"))).toMatchObject({
      ok: false,
      error: "SUCURSAL_NO_ENCONTRADA",
    });
    // Quien tiene alcance total puede escribir la propia de cualquier sucursal de SU empresa.
    expect(
      valorDe(await stock.guardarComposicionPropia(e.gerente, pedido(e.otraSucursal))),
    ).toEqual({ version: 1, yaExistia: false });
    expect(await propias(plato)).toHaveLength(1);
  });

  it("aislamiento: una sucursal de otra empresa no se acepta", async () => {
    const a = await escenario();
    const b = await escenario();
    const r = await stock.guardarComposicionPropia(a.e.gerente, {
      productoId: a.plato,
      sucursalId: b.e.sucursal,
      origenNumero: 1,
      versionEsperada: 0,
      rinde: "1",
      componentes: [linea(a.queso.producto, "0.5")],
    });
    expect(r).toMatchObject({ ok: false, error: "SUCURSAL_NO_ENCONTRADA" });
    expect(await propias(a.plato)).toHaveLength(0);
  });

  it("idempotencia: repetir guardarComposicionPropia con el mismo contenido devuelve la versión vigente con yaExistia, sin versión nueva ni auditoría", async () => {
    const { e, queso, plato, gerenteA } = await escenario();
    const pedido = {
      productoId: plato,
      sucursalId: e.sucursal,
      origenNumero: 1,
      versionEsperada: 0,
      rinde: "1",
      componentes: [linea(queso.producto, "0.5")],
    };
    expect(valorDe(await stock.guardarComposicionPropia(gerenteA, pedido))).toEqual({
      version: 1,
      yaExistia: false,
    });
    const antes = await auditadas(e.empresa, "COMPOSICION_PROPIA_GUARDADA");
    expect(valorDe(await stock.guardarComposicionPropia(gerenteA, pedido))).toEqual({
      version: 1,
      yaExistia: true,
    });
    expect(await propias(plato)).toHaveLength(1);
    expect(await auditadas(e.empresa, "COMPOSICION_PROPIA_GUARDADA")).toBe(antes);
  });

  it("concurrencia: dos guardados a la vez con la misma versión esperada: gana uno, el otro recibe COMPOSICION_DESACTUALIZADA y queda una sola versión", async () => {
    const { e, queso, harina, plato, gerenteA } = await escenario();
    const pedido = (articulo: string) => ({
      productoId: plato,
      sucursalId: e.sucursal,
      origenNumero: 1,
      versionEsperada: 0,
      rinde: "1",
      componentes: [linea(articulo, "0.5")],
    });
    const [x, y] = await Promise.all([
      firme(() => stock.guardarComposicionPropia(gerenteA, pedido(queso.producto))),
      firme(() => stock.guardarComposicionPropia(gerenteA, pedido(harina.producto))),
    ]);
    const resultados = [x, y];
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok)).toEqual([
      expect.objectContaining({ error: "COMPOSICION_DESACTUALIZADA" }),
    ]);
    expect(await propias(plato)).toHaveLength(1);
  });

  it("la central cambia mientras se edita: la propia se guarda con la versión que la persona vio; un origen mayor que la central no se acepta", async () => {
    const { e, queso, harina, plato, gerenteA } = await escenario();
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 1,
        rinde: "1",
        componentes: [linea(harina.producto, "0.2")],
      }),
    );
    const pedido = (origenNumero: number) => ({
      productoId: plato,
      sucursalId: e.sucursal,
      origenNumero,
      versionEsperada: 0,
      rinde: "1",
      componentes: [linea(queso.producto, "0.5")],
    });
    expect(await stock.guardarComposicionPropia(gerenteA, pedido(3))).toMatchObject({
      ok: false,
      error: "COMPOSICION_DESACTUALIZADA",
    });
    expect(await stock.guardarComposicionPropia(gerenteA, pedido(0))).toMatchObject({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    valorDe(await stock.guardarComposicionPropia(gerenteA, pedido(1)));
    expect(await propias(plato)).toEqual([
      { sucursal_id: e.sucursal, numero: 1, origen_numero: 1, componentes: "1" },
    ]);
    // La central siguió su camino sin tocar la propia.
    expect(await centrales(plato)).toEqual([{ numero: 1 }, { numero: 2 }]);
  });

  it("la central nunca crea ni cambia una propia: guardarla o retirarla no inserta filas de sucursal", async () => {
    const { e, queso, harina, plato, gerenteA } = await escenario();
    valorDe(
      await stock.guardarComposicionPropia(gerenteA, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 1,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(queso.producto, "0.5")],
      }),
    );
    const antes = await propias(plato);
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 1,
        rinde: "1",
        componentes: [linea(harina.producto, "0.3")],
      }),
    );
    valorDe(await stock.retirarComposicion(e.gerente, { productoId: plato, versionEsperada: 2 }));
    expect(await propias(plato)).toEqual(antes);
  });

  it("volver a la central: inserta una propia vacía nacida de la central de hoy; el historial queda y se puede volver a crear otra", async () => {
    const { e, queso, plato, gerenteA } = await escenario();
    const guardar = (versionEsperada: number, cantidad: string) =>
      stock.guardarComposicionPropia(gerenteA, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 1,
        versionEsperada,
        rinde: "1",
        componentes: [linea(queso.producto, cantidad)],
      });
    valorDe(await guardar(0, "0.5"));
    const vuelta = valorDe(
      await stock.volverALaCentral(gerenteA, {
        productoId: plato,
        sucursalId: e.sucursal,
        versionEsperada: 1,
      }),
    );
    expect(vuelta).toEqual({ version: 2, yaEstaba: false });
    expect(await propias(plato)).toEqual([
      { sucursal_id: e.sucursal, numero: 1, origen_numero: 1, componentes: "1" },
      { sucursal_id: e.sucursal, numero: 2, origen_numero: 1, componentes: "0" },
    ]);
    // Una propia nueva es la versión siguiente de la sucursal.
    expect(valorDe(await guardar(2, "0.7"))).toEqual({ version: 3, yaExistia: false });
  });

  it("volver a la central con la versión esperada vieja se rechaza; otra sucursal y un operador no pueden", async () => {
    const { e, queso, plato, gerenteA, gerenteB } = await escenario();
    valorDe(
      await stock.guardarComposicionPropia(gerenteA, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 1,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(queso.producto, "0.5")],
      }),
    );
    const pedido = { productoId: plato, sucursalId: e.sucursal, versionEsperada: 1 };
    expect(await stock.volverALaCentral(gerenteA, { ...pedido, versionEsperada: 0 })).toMatchObject(
      { ok: false, error: "COMPOSICION_DESACTUALIZADA" },
    );
    expect(await stock.volverALaCentral(gerenteB, pedido)).toMatchObject({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect(await stock.volverALaCentral(e.operador, pedido)).toMatchObject({ ok: false });
    expect(await propias(plato)).toHaveLength(1);
  });

  it("idempotencia: volver a la central dos veces es ok y no escribe ni audita la segunda; sin propia tampoco escribe", async () => {
    const { e, queso, plato, gerenteA } = await escenario();
    const pedido = { productoId: plato, sucursalId: e.sucursal, versionEsperada: 1 };
    // Sin propia: ya rige la central.
    expect(
      valorDe(await stock.volverALaCentral(gerenteA, { ...pedido, versionEsperada: 0 })),
    ).toEqual({
      version: 0,
      yaEstaba: true,
    });
    valorDe(
      await stock.guardarComposicionPropia(gerenteA, {
        productoId: plato,
        sucursalId: e.sucursal,
        origenNumero: 1,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(queso.producto, "0.5")],
      }),
    );
    expect(valorDe(await stock.volverALaCentral(gerenteA, pedido))).toEqual({
      version: 2,
      yaEstaba: false,
    });
    const antes = await auditadas(e.empresa, "COMPOSICION_VUELTA_A_LA_CENTRAL");
    expect(valorDe(await stock.volverALaCentral(gerenteA, pedido))).toEqual({
      version: 2,
      yaEstaba: true,
    });
    expect(await propias(plato)).toHaveLength(2);
    expect(await auditadas(e.empresa, "COMPOSICION_VUELTA_A_LA_CENTRAL")).toBe(antes);
  });

  it("ciclos por ámbito: una propia que cerraría un ciclo con el elaborado de la central se rechaza", async () => {
    const e = await m.escenario();
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA", ...kilos });
    const salsa = await productoDeBase(m.dueno, e.empresa, { clase: "ELABORADO", ...kilos });
    const pasta = await productoDeBase(m.dueno, e.empresa, { clase: "ELABORADO", ...kilos });
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: salsa,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(harina.producto, "1")],
      }),
    );
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: pasta,
        versionEsperada: 0,
        rinde: "1",
        componentes: [linea(salsa, "1")],
      }),
    );
    // En la sucursal, la salsa propia llevaría a la pasta, que lleva a la salsa: ciclo en el grafo de esa sucursal.
    const r = await stock.guardarComposicionPropia(e.gerente, {
      productoId: salsa,
      sucursalId: e.sucursal,
      origenNumero: 1,
      versionEsperada: 0,
      rinde: "1",
      componentes: [linea(pasta, "1")],
    });
    expect(r).toMatchObject({ ok: false, error: "CICLO_EN_LA_RECETA" });
    expect(await propias(salsa)).toHaveLength(0);
  });

  it("0117: la aplicación puede escribir SOLO las columnas de la propia (no actualizar ni borrar) y la reversión le quita el permiso sin tocar filas", async () => {
    const permiso = async (columna: string, tipo: "INSERT" | "UPDATE") =>
      (
        await m.filas<{ p: boolean }>(
          "select has_column_privilege('pedernal_app', 'composicion', $1, $2) as p",
          [columna, tipo],
        )
      )[0]?.p;
    expect(await permiso("sucursal_id", "INSERT")).toBe(true);
    expect(await permiso("origen_numero", "INSERT")).toBe(true);
    expect(await permiso("sucursal_id", "UPDATE")).toBe(false);
    expect(await permiso("origen_numero", "UPDATE")).toBe(false);
    // La reversión (en una transacción que se deshace) cierra la puerta y no toca nada más.
    await m.dueno.query("begin");
    try {
      const sql = await readFile(
        join(
          import.meta.dirname,
          "../../migraciones/reversiones/0117_revertir_receta_propia_permiso_de_escritura.sql",
        ),
        "utf8",
      );
      await m.dueno.query(sql);
      expect(
        (
          await m.dueno.query<{ p: boolean }>(
            "select has_column_privilege('pedernal_app', 'composicion', 'sucursal_id', 'INSERT') as p",
          )
        ).rows[0]?.p,
      ).toBe(false);
    } finally {
      await m.dueno.query("rollback");
    }
    expect(await permiso("sucursal_id", "INSERT")).toBe(true);
  });
});
