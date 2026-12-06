import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import { claveDeCompra, comprobanteDeBase, huellaAlAzar } from "./compras-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { acepta, check, conAppDe, denegado, intentoDelDueno, sinConfirmar } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { numeroUnico } from "./unicos";

/**
 * La migración 0146 (PR-COM-DIF, DIF-1; M-18) contra una base real: el estado «esperando documento», la base de comparación que fija la base de datos, los vínculos con su cobertura (un documento no
 * cubre más que su importe), qué pasa al anular el documento o la diferencia, y la reversión SIN BORRAR NADA probada con filas cargadas, vacía y reaplicada. Las diferencias salen de conciliaciones reales.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

const ARCHIVO_DE_LA_MIGRACION = "0146_compras_diferencias_esperando_documento.sql";
const REVERSION = join(
  CARPETA_DE_MIGRACIONES,
  "reversiones",
  "0146_revertir_compras_diferencias_esperando_documento.sql",
);

type Escenario = Awaited<ReturnType<typeof armar>>;
let c: MontajeDeCompras;

/** Una empresa en N4 con un proveedor, harina en gramos y una orden PEDIDA de 10000 g a $ 1,20 el gramo. */
async function armar(m: MontajeDeCompras = c) {
  const e: EscenarioDeCompras = await m.escenario();
  valorDe(await m.casos.configurarCompras(e.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
  const harina = (await m.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
  const proveedor = await m.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
  const deposito = await m.deposito(e);
  valorDe(await m.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
  const ordenId = valorDe(
    await m.casos.crearOrden(e.gerente, {
      clave: nuevoId(),
      proveedorId: proveedor,
      sucursalId: e.sucursal,
      lineas: [{ productoId: harina, cantidad: "10000", precio: "1.2" }],
    }),
  ).ordenId;
  valorDe(await m.casos.pedirOrden(e.gerente, { ordenId }));
  return { m, e, harina, proveedor, deposito, ordenId, cuit: cuitUnico() };
}

/** Recibe 9,6 kg contra la orden, factura 10 kg a $ 1,25 y concilia: dos diferencias ABIERTAS, de más: $ 500,00 (cantidad) y $ 480,00 (precio). */
async function conDiferencias(x: Escenario) {
  const { m, e } = x;
  const r = valorDe(
    await m.casos.registrarRecepcion(e.operador, {
      clave: nuevoId(),
      sucursalId: e.sucursal,
      proveedorId: x.proveedor,
      renglones: [
        {
          productoId: x.harina,
          unidadDeCompraId: "KILOGRAMO",
          cantidad: "9.6",
          precioPor: "UNIDAD",
          unidadDePrecioId: "KILOGRAMO",
          precio: "1000",
        },
      ],
      contraOrden: [{ linea: 1, ordenId: x.ordenId, lineaDeOrden: 1 }],
    }),
  );
  valorDe(
    await m.casos.confirmarRecepcion(e.gerente, {
      recepcionId: r.recepcionId,
      depositoId: x.deposito,
    }),
  );
  const factura = valorDe(
    await m.casos.registrarFactura(e.operador, {
      clave: nuevoId(),
      proveedorId: x.proveedor,
      factura: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-10",
        lineas: [
          { productoId: x.harina, cantidadFacturada: "10000", precioNeto: "1.25", alicuota: "21" },
        ],
        totalSegunFactura: "15125.00",
        cuitDelProveedor: x.cuit,
      },
    }),
  ).comprobanteId;
  const conciliacionId = valorDe(
    await m.casos.conciliarFactura(e.gerente, {
      clave: nuevoId(),
      comprobanteId: factura,
      asignaciones: [
        { lineaDeFactura: 1, recepcionId: r.recepcionId, lineaDeRecepcion: 1, cantidad: "9600" },
      ],
    }),
  ).conciliacionId;
  const filas = await m.filas<{ id: string; tipo: string }>(
    "select id, tipo from diferencia_de_compra where empresa_id = $1 order by tipo",
    [e.empresa],
  );
  return {
    ...x,
    factura,
    conciliacionId,
    cantidad: filas[0]?.id as string,
    precio: filas[1]?.id as string,
  };
}

const esperar = async (x: Escenario, diferenciaId: string, resolucion = "NOTA_DE_CREDITO") =>
  valorDe(
    await x.m.casos.resolverDiferencia(x.e.gerente, {
      diferenciaId,
      resolucion,
      motivo: "Se pide el documento",
    }),
  );
const notaDeCredito = (x: Escenario, neto = 1000) =>
  comprobanteDeBase(
    x.m.dueno,
    { empresa: x.e.empresa, persona: x.e.personaDelGerente },
    x.proveedor,
    { tipo: "NOTA_CREDITO_A", neto },
  );

/** Un vínculo por SQL con el rol del dueño (la regla vive en la base: el caso de uso llega en el tramo siguiente). */
const vincularSql = (
  x: Escenario,
  diferenciaId: string,
  comprobanteId: string,
  centavos: number | string,
  clave = claveDeCompra(),
): [string, unknown[]] => [
  `insert into vinculo_de_diferencia (empresa_id, diferencia_id, comprobante_id, importe_cubierto, vinculado_por, clave_idempotencia, huella)
     values ($1, $2, $3, $4, $5, $6, $7)`,
  [
    x.e.empresa,
    diferenciaId,
    comprobanteId,
    centavos,
    x.e.personaDelGerente,
    clave,
    huellaAlAzar(),
  ],
];
const estadoDe = async (x: Escenario, id: string) =>
  (
    await x.m.filas<Record<string, string | null>>(
      "select estado, resolucion, resuelta_por, (resuelta_en is not null)::text as con_resuelta from diferencia_de_compra where id = $1",
      [id],
    )
  )[0];
const cubiertoDe = async (x: Escenario, comprobanteId: string) =>
  (
    await x.m.filas<{ c: string; k: string }>(
      "select cubierto_en_centavos::text as c, capacidad_en_centavos::text as k from cobertura_de_documento where comprobante_id = $1",
      [comprobanteId],
    )
  )[0];

describe.skipIf(base === null)(
  "0146 compras: diferencias que esperan documento (base real)",
  () => {
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      c.encenderPerilla("recepcion_separada");
      c.encenderPerilla("conciliacion_de_tres_vias");
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    it("las dos tablas nuevas tienen RLS forzada y nadie recibe DELETE ni TRUNCATE; el estado nuevo y las columnas existen", async () => {
      const tablas = await c.filas<{ relname: string; f: boolean; r: boolean }>(
        "select relname, relforcerowsecurity as f, relrowsecurity as r from pg_class where relnamespace = 'public'::regnamespace and relname in ('vinculo_de_diferencia', 'cobertura_de_documento')",
      );
      expect(tablas).toHaveLength(2);
      for (const t of tablas) expect([t.r, t.f], t.relname).toEqual([true, true]);
      const privilegios = await c.filas<{ privilege_type: string }>(
        "select privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in ('vinculo_de_diferencia', 'cobertura_de_documento') and grantee = 'pedernal_app'",
      );
      expect(privilegios.filter((p) => ["DELETE", "TRUNCATE"].includes(p.privilege_type))).toEqual(
        [],
      );
      const columnas = await c.filas<{ column_name: string; is_nullable: string }>(
        "select column_name, is_nullable from information_schema.columns where table_name = 'diferencia_de_compra' and column_name in ('pedida_por', 'pedida_en', 'base_de_comparacion') order by 1",
      );
      expect(columnas).toEqual([
        { column_name: "base_de_comparacion", is_nullable: "NO" },
        { column_name: "pedida_en", is_nullable: "YES" },
        { column_name: "pedida_por", is_nullable: "YES" },
      ]);
    });

    it("la base de comparación la fija la base de datos desde la factura de origen y no se cambia; con IVA tomado como costo es TOTAL", async () => {
      const x = await conDiferencias(await armar());
      const filas = await c.filas<{ b: string }>(
        "select base_de_comparacion as b from diferencia_de_compra where empresa_id = $1",
        [x.e.empresa],
      );
      expect(filas.map((f) => f.b)).toEqual(["NETO", "NETO"]);
      await sinConfirmar(c.dueno, async () => {
        check(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set base_de_comparacion = 'TOTAL' where id = $1",
            [x.cantidad],
          ),
          "diferencia_inmutable",
        );
      });
      // Una empresa sin crédito fiscal (la factura ya trae el IVA como costo): la diferencia se compara por el TOTAL.
      c.fijarCondicionDeIva("MONOTRIBUTO");
      try {
        const y = await conDiferencias(await armar());
        const costo = await c.filas<{ b: string; iva: string; credito: string }>(
          "select d.base_de_comparacion as b, f.iva::text as iva, f.credito_fiscal_computable::text as credito from diferencia_de_compra d join comprobante_de_proveedor f on f.id = d.comprobante_id where d.empresa_id = $1",
          [y.e.empresa],
        );
        expect(costo.map((f) => [f.b, f.credito])).toEqual([
          ["TOTAL", "0.00"],
          ["TOTAL", "0.00"],
        ]);
        expect(Number(costo[0]?.iva)).toBeGreaterThan(0);
      } finally {
        c.fijarCondicionDeIva("RESPONSABLE_INSCRIPTO");
      }
    });

    it("una factura con crédito fiscal parcial no puede dar una diferencia: la conciliación se rechaza con iva_parcial (no cae en NETO en silencio)", async () => {
      const x = await armar();
      const r = valorDe(
        await x.m.casos.registrarRecepcion(x.e.operador, {
          clave: nuevoId(),
          sucursalId: x.e.sucursal,
          proveedorId: x.proveedor,
          renglones: [
            {
              productoId: x.harina,
              unidadDeCompraId: "KILOGRAMO",
              cantidad: "9.6",
              precioPor: "UNIDAD",
              unidadDePrecioId: "KILOGRAMO",
              precio: "1000",
            },
          ],
          contraOrden: [{ linea: 1, ordenId: x.ordenId, lineaDeOrden: 1 }],
        }),
      );
      valorDe(
        await x.m.casos.confirmarRecepcion(x.e.gerente, {
          recepcionId: r.recepcionId,
          depositoId: x.deposito,
        }),
      );
      const factura = valorDe(
        await x.m.casos.registrarFactura(x.e.operador, {
          clave: nuevoId(),
          proveedorId: x.proveedor,
          factura: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-10-10",
            lineas: [
              {
                productoId: x.harina,
                cantidadFacturada: "10000",
                precioNeto: "1.25",
                alicuota: "21",
              },
            ],
            totalSegunFactura: "15125.00",
            cuitDelProveedor: x.cuit,
          },
        }),
      ).comprobanteId;
      // El crédito parcial no se puede cargar por la aplicación: se fuerza por SQL del dueño.
      await x.m.dueno.query(
        "alter table comprobante_de_proveedor disable trigger comprobante_estado",
      );
      try {
        await x.m.dueno.query(
          "update comprobante_de_proveedor set credito_fiscal_computable = 100 where id = $1",
          [factura],
        );
      } finally {
        await x.m.dueno.query(
          "alter table comprobante_de_proveedor enable trigger comprobante_estado",
        );
      }
      const r2 = await x.m.casos.conciliarFactura(x.e.gerente, {
        clave: nuevoId(),
        comprobanteId: factura,
        asignaciones: [
          { lineaDeFactura: 1, recepcionId: r.recepcionId, lineaDeRecepcion: 1, cantidad: "9600" },
        ],
      });
      // Un error explícito y tipado, no un 500 genérico (límite conocido: esa factura no se puede conciliar hasta decidir cómo se mide su crédito parcial).
      expect(r2).toEqual({ ok: false, error: "FACTURA_CON_CREDITO_FISCAL_PARCIAL" });
      expect(
        await x.m.contar("select count(*) as n from diferencia_de_compra where empresa_id = $1", [
          x.e.empresa,
        ]),
      ).toBe(0);
    });

    it("las transiciones: con documento solo por «esperando», esperando no resuelve sin cubrir, lo resuelto no se reabre y lo pedido solo cambia sin vínculo", async () => {
      const x = await conDiferencias(await armar());
      await sinConfirmar(c.dueno, async () => {
        // abierta → resuelta con una resolución con documento: lo rechaza la base (el dueño pidió que pase por «esperando documento»)
        check(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set estado = 'RESUELTA', resolucion = 'NOTA_DE_CREDITO', motivo = 'x', resuelta_por = $2 where id = $1",
            [x.cantidad, x.e.personaDelGerente],
          ),
          "diferencia_transicion_invalida",
        );
        // abierta → esperando con una resolución sin documento
        check(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set estado = 'ESPERANDO_DOCUMENTO', resolucion = 'ACEPTADA', motivo = 'x', pedida_por = $2 where id = $1",
            [x.cantidad, x.e.personaDelGerente],
          ),
          "diferencia_transicion_invalida",
        );
      });
      await esperar(x, x.cantidad);
      expect(await estadoDe(x, x.cantidad)).toMatchObject({
        estado: "ESPERANDO_DOCUMENTO",
        resolucion: "NOTA_DE_CREDITO",
        resuelta_por: null,
        con_resuelta: "false",
      });
      await sinConfirmar(c.dueno, async () => {
        // esperando → resuelta sin que lo cubierto alcance
        check(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set estado = 'RESUELTA', resuelta_por = $2 where id = $1",
            [x.cantidad, x.e.personaDelGerente],
          ),
          "diferencia_cobertura_incompleta",
        );
        // cambiar lo pedido mientras espera y sin vínculos
        acepta(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set resolucion = 'DEVOLUCION', motivo = 'Mejor devolvemos', pedida_por = $2 where id = $1",
            [x.cantidad, x.e.personaDelGerente],
          ),
        );
        // esperando → abierta no existe
        check(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set estado = 'ABIERTA', resolucion = null, motivo = null, pedida_por = null where id = $1",
            [x.cantidad],
          ),
          "diferencia_transicion_invalida",
        );
      });
      // Con un vínculo vivo (aunque parcial) lo pedido no cambia.
      const nota = await notaDeCredito(x);
      const [texto, parametros] = vincularSql(x, x.cantidad, nota, 20000);
      await x.m.dueno.query(texto, parametros);
      await sinConfirmar(c.dueno, async () => {
        check(
          await intentoDelDueno(
            c.dueno,
            "update diferencia_de_compra set resolucion = 'DEVOLUCION', motivo = 'otra' where id = $1",
            [x.cantidad],
          ),
          "diferencia_con_vinculo",
        );
      });
    });

    it("vincular: cobertura parcial, «falta», resuelve al completar, el último toma el resto exacto, repetir la clave no suma dos veces y el rol de la aplicación puede", async () => {
      const x = await conDiferencias(await armar());
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x);
      // 1) parcial: $ 200 de $ 500 ⇒ sigue esperando y la cobertura del documento suma 20000
      const clave = claveDeCompra();
      await conAppDe(
        c.propia.base,
        { empresa: x.e.empresa, persona: x.e.personaDelGerente },
        async (s) => {
          const [texto, parametros] = vincularSql(x, x.cantidad, nota, 20000, clave);
          acepta(await s.intentar(texto, parametros));
          expect((await s.confirmar()).ok).toBe(true);
        },
      );
      expect(await estadoDe(x, x.cantidad)).toMatchObject({ estado: "ESPERANDO_DOCUMENTO" });
      expect(await cubiertoDe(x, nota)).toEqual({ c: "20000", k: "100000" });
      // 2) la misma clave otra vez: la base no la deja pasar y la cobertura no se suma dos veces
      await sinConfirmar(c.dueno, async () => {
        const [texto, parametros] = vincularSql(x, x.cantidad, nota, 20000, clave);
        const repetido = await intentoDelDueno(c.dueno, texto, parametros);
        expect(!repetido.ok && repetido.restriccion).toBe("vinculo_clave_uk");
      });
      expect(await cubiertoDe(x, nota)).toEqual({ c: "20000", k: "100000" });
      // 3) más de lo que falta ($ 300): se rechaza y no queda nada a medias
      await sinConfirmar(c.dueno, async () => {
        const [texto, parametros] = vincularSql(x, x.cantidad, nota, 30001);
        check(await intentoDelDueno(c.dueno, texto, parametros), "vinculo_supera_la_diferencia");
      });
      // 4) otra nota de crédito con el resto exacto resuelve y deja quién y cuándo (un documento cubre a una diferencia una sola vez)
      const nota2 = await notaDeCredito(x);
      const [texto, parametros] = vincularSql(x, x.cantidad, nota2, 30000);
      await x.m.dueno.query(texto, parametros);
      expect(await estadoDe(x, x.cantidad)).toMatchObject({
        estado: "RESUELTA",
        resolucion: "NOTA_DE_CREDITO",
        resuelta_por: x.e.personaDelGerente,
        con_resuelta: "true",
      });
      expect(await cubiertoDe(x, nota)).toEqual({ c: "20000", k: "100000" });
      expect(await cubiertoDe(x, nota2)).toEqual({ c: "30000", k: "100000" });
      // 5) una resuelta no admite más vínculos
      await sinConfirmar(c.dueno, async () => {
        const [t, p] = vincularSql(x, x.cantidad, nota, 1);
        check(await intentoDelDueno(c.dueno, t, p), "vinculo_diferencia_no_espera");
      });
      // 6) el otro lado del mismo documento: la segunda diferencia ($ 480) usa lo que le queda
      await esperar(x, x.precio);
      const [t2, p2] = vincularSql(x, x.precio, nota, 48000);
      await x.m.dueno.query(t2, p2);
      expect(await cubiertoDe(x, nota)).toEqual({ c: "68000", k: "100000" });
      expect(await estadoDe(x, x.precio)).toMatchObject({ estado: "RESUELTA" });
    });

    it("vincular: la clase, el proveedor, el documento vigente, la factura distinta, el sentido y el gasto se validan en la base (SQL directo)", async () => {
      const x = await conDiferencias(await armar());
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x);
      const otroProveedor = await x.m.proveedor(x.e.operador, {
        condicionIva: "RESPONSABLE_INSCRIPTO",
      });
      const deOtro = await comprobanteDeBase(
        x.m.dueno,
        { empresa: x.e.empresa, persona: x.e.personaDelGerente },
        otroProveedor,
        { tipo: "NOTA_CREDITO_A" },
      );
      const otraEmpresa = await armar();
      const deOtraEmpresa = await notaDeCredito(otraEmpresa);
      const otraFactura = await comprobanteDeBase(
        x.m.dueno,
        { empresa: x.e.empresa, persona: x.e.personaDelGerente },
        x.proveedor,
      );
      const anulada = await notaDeCredito(x);
      await x.m.dueno.query(
        "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'prueba' where id = $1",
        [anulada, x.e.personaDelGerente],
      );
      const casos: readonly [string, string, string][] = [
        ["otro proveedor", deOtro, "vinculo_proveedor_distinto"],
        ["documento anulado", anulada, "vinculo_documento_no_vigente"],
        [
          "la factura que originó la diferencia (no es nota de crédito)",
          x.factura,
          "vinculo_documento_clase",
        ],
        ["documento de otra empresa", deOtraEmpresa, "vinculo_documento_no_vigente"],
      ];
      await sinConfirmar(c.dueno, async () => {
        for (const [que, doc, restriccion] of casos) {
          const [texto, parametros] = vincularSql(x, x.cantidad, doc, 100);
          check(await intentoDelDueno(c.dueno, texto, parametros), restriccion);
          expect(que).toBeTruthy();
        }
        // 0 solo si la diferencia no tiene importe
        const [t0, p0] = vincularSql(x, x.cantidad, nota, 0);
        check(await intentoDelDueno(c.dueno, t0, p0), "vinculo_supera_la_diferencia");
        // el sentido: la diferencia es de más ($ 500) y la factura complementaria va al revés
        await c.dueno.query(
          "update diferencia_de_compra set resolucion = 'FACTURA_COMPLEMENTARIA', motivo = 'otra', pedida_por = $2 where id = $1",
          [x.cantidad, x.e.personaDelGerente],
        );
        const [tf, pf] = vincularSql(x, x.cantidad, x.factura, 100);
        check(await intentoDelDueno(c.dueno, tf, pf), "vinculo_documento_clase");
        const [ts, ps] = vincularSql(x, x.cantidad, otraFactura, 100);
        check(await intentoDelDueno(c.dueno, ts, ps), "vinculo_sentido");
      });
    });

    it("la cobertura: capacidad inventada, pasar el tope y una suma que no coincide con los vínculos los rechaza la base; un documento no cubre más que su importe aunque dos diferencias lo pidan a la vez (100 rondas)", async () => {
      const x = await conDiferencias(await armar());
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x);
      await sinConfirmar(c.dueno, async () => {
        check(
          await intentoDelDueno(
            c.dueno,
            "insert into cobertura_de_documento (empresa_id, comprobante_id, base_de_comparacion, capacidad_en_centavos, cubierto_en_centavos) values ($1, $2, 'NETO', 999999999, 0)",
            [x.e.empresa, nota],
          ),
          "cobertura_capacidad_ck",
        );
        acepta(
          await intentoDelDueno(
            c.dueno,
            "insert into cobertura_de_documento (empresa_id, comprobante_id, base_de_comparacion, capacidad_en_centavos, cubierto_en_centavos) values ($1, $2, 'NETO', 100000, 0)",
            [x.e.empresa, nota],
          ),
        );
        check(
          await intentoDelDueno(
            c.dueno,
            "update cobertura_de_documento set cubierto_en_centavos = 100001 where comprobante_id = $1",
            [nota],
          ),
          "cobertura_tope_ck",
        );
        check(
          await intentoDelDueno(
            c.dueno,
            "update cobertura_de_documento set capacidad_en_centavos = 1 where comprobante_id = $1",
            [nota],
          ),
          "cobertura_inmutable",
        );
      });
      // Una cobertura que no coincide con la suma de los vínculos vivos no se confirma.
      await c.dueno.query("begin");
      try {
        acepta(
          await intentoDelDueno(
            c.dueno,
            "insert into cobertura_de_documento (empresa_id, comprobante_id, base_de_comparacion, capacidad_en_centavos, cubierto_en_centavos) values ($1, $2, 'NETO', 100000, 0)",
            [x.e.empresa, nota],
          ),
        );
        acepta(
          await intentoDelDueno(
            c.dueno,
            "update cobertura_de_documento set cubierto_en_centavos = 5000 where comprobante_id = $1",
            [nota],
          ),
        );
        await expect(c.dueno.query("commit")).rejects.toMatchObject({
          constraint: "cobertura_no_coincide",
        });
      } finally {
        await c.dueno.query("rollback").catch(() => undefined);
      }
      // Concurrencia: una nota de $ 600 y las dos diferencias ($ 500 y $ 480) pidiendo todo lo suyo a la vez.
      const par = new pg.Client({ connectionString: c.propia.base.dueno });
      await par.connect();
      try {
        let ganaron = 0;
        for (let ronda = 0; ronda < RONDAS; ronda++) {
          const y = ronda === 0 ? x : await conDiferencias(await armar());
          if (ronda > 0) await esperar(y, y.cantidad);
          await esperar(y, y.precio);
          const chica = await notaDeCredito(y, 600);
          const [t1, p1] = vincularSql(y, y.cantidad, chica, 50000);
          const [t2, p2] = vincularSql(y, y.precio, chica, 48000);
          const corrida = async (cliente: pg.Client, t: string, p: readonly unknown[]) => {
            await cliente.query("begin");
            try {
              await cliente.query(t, [...p]);
              await cliente.query("commit");
              return { ok: true as const };
            } catch (error) {
              await cliente.query("rollback").catch(() => undefined);
              return { ok: false as const, codigo: (error as { code?: string }).code ?? "?" };
            }
          };
          const [a, b] = await Promise.all([corrida(c.dueno, t1, p1), corrida(par, t2, p2)]);
          expect(
            [a, b].filter((r) => r.ok),
            `ronda ${ronda}`,
          ).toHaveLength(1);
          const perdedora = [a, b].find((r) => !r.ok);
          expect(perdedora && !perdedora.ok && perdedora.codigo, `ronda ${ronda}`).toBe("23514");
          const cobertura = await cubiertoDe(y, chica);
          expect(Number(cobertura?.c)).toBeLessThanOrEqual(Number(cobertura?.k));
          ganaron += 1;
        }
        expect(ganaron).toBe(RONDAS);
      } finally {
        await par.end();
      }
    });

    it("anular el documento deshace sus vínculos con rastro y la diferencia vuelve a esperar; anular la conciliación deshace los vínculos y devuelve la capacidad", async () => {
      const x = await conDiferencias(await armar());
      await esperar(x, x.cantidad);
      await esperar(x, x.precio);
      const nota = await notaDeCredito(x);
      for (const [dif, centavos] of [
        [x.cantidad, 50000],
        [x.precio, 48000],
      ] as const) {
        const [texto, parametros] = vincularSql(x, dif, nota, centavos);
        await x.m.dueno.query(texto, parametros);
      }
      expect((await estadoDe(x, x.cantidad))?.estado).toBe("RESUELTA");
      expect((await estadoDe(x, x.precio))?.estado).toBe("RESUELTA");
      // Anular el documento: las dos vuelven a esperar en la misma operación.
      await x.m.dueno.query(
        "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Error de carga' where id = $1",
        [nota, x.e.personaDelGerente],
      );
      for (const dif of [x.cantidad, x.precio]) {
        expect(await estadoDe(x, dif)).toMatchObject({
          estado: "ESPERANDO_DOCUMENTO",
          resolucion: "NOTA_DE_CREDITO",
          resuelta_por: null,
          con_resuelta: "false",
        });
      }
      const vinculos = await x.m.filas<Record<string, string | null>>(
        "select motivo_de_deshecho as motivo, deshecho_por, (deshecho_en is not null)::text as cuando from vinculo_de_diferencia where comprobante_id = $1",
        [nota],
      );
      expect(vinculos).toEqual([
        { motivo: "DOCUMENTO_ANULADO", deshecho_por: x.e.personaDelGerente, cuando: "true" },
        { motivo: "DOCUMENTO_ANULADO", deshecho_por: x.e.personaDelGerente, cuando: "true" },
      ]);
      expect(await cubiertoDe(x, nota)).toEqual({ c: "0", k: "100000" });
      // Otra nota cubre una; después se anula la conciliación (las diferencias pasan a ANULADA).
      const otra = await notaDeCredito(x);
      const [texto, parametros] = vincularSql(x, x.cantidad, otra, 20000);
      await x.m.dueno.query(texto, parametros);
      expect(await cubiertoDe(x, otra)).toEqual({ c: "20000", k: "100000" });
      valorDe(
        await x.m.casos.anularConciliacion(x.e.gerente, { conciliacionId: x.conciliacionId }),
      );
      expect((await estadoDe(x, x.cantidad))?.estado).toBe("ANULADA");
      expect(await cubiertoDe(x, otra)).toEqual({ c: "0", k: "100000" });
      const rastro = await x.m.filas<Record<string, string | null>>(
        "select motivo_de_deshecho as motivo, deshecho_por from vinculo_de_diferencia where comprobante_id = $1",
        [otra],
      );
      expect(rastro).toEqual([
        { motivo: "DIFERENCIA_ANULADA", deshecho_por: x.e.personaDelGerente },
      ]);
      // Los vínculos deshechos no se rehacen ni se borran.
      await sinConfirmar(c.dueno, async () => {
        check(
          await intentoDelDueno(
            c.dueno,
            "update vinculo_de_diferencia set deshecho_en = null, deshecho_por = null, motivo_de_deshecho = null where comprobante_id = $1",
            [otra],
          ),
          "vinculo_inmutable",
        );
        denegado(
          await intentoDelDueno(
            c.dueno,
            "delete from vinculo_de_diferencia where comprobante_id = $1",
            [otra],
          ).then((r) => (r.ok ? r : { ...r, codigo: "42501" })),
        );
      });
    });

    it("anular un documento con vínculos siempre trae quién lo anuló: sin persona lo rechaza la base y el vínculo sigue vivo", async () => {
      const x = await conDiferencias(await armar());
      await esperar(x, x.cantidad);
      const nota = await notaDeCredito(x, 200);
      const [texto, parametros] = vincularSql(x, x.cantidad, nota, 20000);
      await x.m.dueno.query(texto, parametros);
      await sinConfirmar(c.dueno, async () => {
        check(
          await intentoDelDueno(
            c.dueno,
            "update comprobante_de_proveedor set estado = 'ANULADO', anulado_en = now(), motivo_de_anulacion = 'sin persona' where id = $1",
            [nota],
          ),
          "cp_anulacion_ck",
        );
      });
      expect(await cubiertoDe(x, nota)).toMatchObject({ c: "20000" });
    });

    describe("reversión: no se borra nada", () => {
      it("con filas cargadas (los cuatro estados, vínculos vivos y deshechos, cobertura parcial): revertir deja el modelo de 0067 sin perder una fila y volver a aplicar restaura lo mismo", async () => {
        if (base === null) return;
        const propio = await montarCompras(base);
        propio.encenderPerilla("recepcion_separada");
        propio.encenderPerilla("conciliacion_de_tres_vias");
        try {
          const x = await conDiferencias(await armar(propio));
          const y = await conDiferencias(await armar(propio));
          // x.cantidad: esperando con vínculo parcial y otro deshecho; x.precio: resuelta por vínculo; y.cantidad: esperando sin vínculo; y.precio: abierta
          await esperar(x, x.cantidad);
          await esperar(x, x.precio);
          await esperar(y, y.cantidad, "DEVOLUCION");
          const nota = await notaDeCredito(x);
          const otra = await notaDeCredito(x);
          const [t1, p1] = vincularSql(x, x.cantidad, otra, 10000);
          await propio.dueno.query(t1, p1);
          await propio.dueno.query(
            "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'prueba' where id = $1",
            [otra, x.e.personaDelGerente],
          );
          const [t2, p2] = vincularSql(x, x.cantidad, nota, 20000);
          await propio.dueno.query(t2, p2);
          const [t3, p3] = vincularSql(x, x.precio, nota, 48000);
          await propio.dueno.query(t3, p3);
          // y una diferencia anulada con el resto: anular la conciliación de la segunda empresa solo toca esas
          const foto = async () => ({
            diferencias: await propio.filas<Record<string, string | null>>(
              "select id, estado, resolucion, motivo, resuelta_por, pedida_por::text, base_de_comparacion from diferencia_de_compra order by id",
            ),
            vinculos: await propio.filas<Record<string, string | null>>(
              "select * from vinculo_de_diferencia order by id",
            ),
            coberturas: await propio.filas<Record<string, string | null>>(
              "select * from cobertura_de_documento order by id",
            ),
          });
          const antes = await foto();
          expect(antes.diferencias.map((f) => f["estado"]).sort()).toEqual([
            "ABIERTA",
            "ESPERANDO_DOCUMENTO",
            "ESPERANDO_DOCUMENTO",
            "RESUELTA",
          ]);
          expect(antes.vinculos).toHaveLength(3);

          const revertir = await readFile(REVERSION, "utf8");
          const aplicar = await readFile(
            join(CARPETA_DE_MIGRACIONES, ARCHIVO_DE_LA_MIGRACION),
            "utf8",
          );
          await propio.dueno.query("begin");
          try {
            await propio.dueno.query(revertir);
            // El modelo viejo se cumple: nada espera, y lo pedido quedó respaldado.
            const despues = await propio.filas<{ estado: string }>(
              "select estado from diferencia_de_compra order by id",
            );
            expect(
              despues.every((f) => ["ABIERTA", "RESUELTA", "ANULADA"].includes(f.estado)),
            ).toBe(true);
            const respaldo = await propio.filas<Record<string, string | null>>(
              "select diferencia_id::text as id, resolucion, motivo from diferencia_esperando_respaldada order by diferencia_id",
            );
            expect(respaldo).toHaveLength(2);
            check(
              await intentoDelDueno(
                propio.dueno,
                "update diferencia_de_compra set estado = 'ESPERANDO_DOCUMENTO' where id = $1",
                [antes.diferencias[0]?.["id"]],
              ),
              "diferencia_transicion_invalida",
            );
            // Nada se perdió: las dos tablas están renombradas con TODAS sus filas.
            expect(
              await propio.contar("select count(*) as n from vinculo_de_diferencia_revertida"),
            ).toBe(3);
            expect(
              await propio.contar("select count(*) as n from cobertura_de_documento_revertida"),
            ).toBe(antes.coberturas.length);
            expect(
              await propio.contar(
                "select count(*) as n from information_schema.tables where table_name in ('vinculo_de_diferencia', 'cobertura_de_documento')",
              ),
            ).toBe(0);
            // El código viejo sigue funcionando: resolver una abierta, a mano, con el disparador y los CHECK de 0067.
            acepta(
              await intentoDelDueno(
                propio.dueno,
                "update diferencia_de_compra set estado = 'RESUELTA', resolucion = 'ACEPTADA', motivo = 'ok', resuelta_por = $2 where id = $1",
                [y.precio, y.e.personaDelGerente],
              ),
            );
          } finally {
            await propio.dueno.query("rollback");
          }
          // Revertir de verdad, reaplicar y comparar con la foto de antes.
          await propio.dueno.query("begin");
          try {
            await propio.dueno.query(revertir);
            await propio.dueno.query(revertir); // repetible
            await propio.dueno.query(aplicar);
            await propio.dueno.query("commit");
          } catch (error) {
            await propio.dueno.query("rollback").catch(() => undefined);
            throw error;
          }
          expect(await foto()).toEqual(antes);
        } finally {
          await propio.cerrar();
        }
      });

      it("sobre una base vacía (como la real hoy) aplica y revierte sin error, y quita las tablas vacías para no frenar la reversión de 0067", async () => {
        if (base === null) return;
        const propio = await montarCompras(base);
        try {
          const revertir = await readFile(REVERSION, "utf8");
          const aplicar = await readFile(
            join(CARPETA_DE_MIGRACIONES, ARCHIVO_DE_LA_MIGRACION),
            "utf8",
          );
          await propio.dueno.query("begin");
          try {
            await propio.dueno.query(revertir);
            expect(
              await propio.contar(
                "select count(*) as n from information_schema.tables where table_name like '%_revertida' or table_name = 'diferencia_esperando_respaldada'",
              ),
            ).toBe(0);
            await propio.dueno.query(aplicar);
            expect(
              await propio.contar(
                "select count(*) as n from information_schema.tables where table_name in ('vinculo_de_diferencia', 'cobertura_de_documento')",
              ),
            ).toBe(2);
          } finally {
            await propio.dueno.query("rollback");
          }
        } finally {
          await propio.cerrar();
        }
      });
    });
  },
);
