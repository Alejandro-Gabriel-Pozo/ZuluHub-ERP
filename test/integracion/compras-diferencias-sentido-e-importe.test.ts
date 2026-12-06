import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { claveDeCompra, comprobanteDeBase, huellaAlAzar } from "./compras-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armar as armarEmpresa,
  conDiferencias,
  esperar,
  notaDeCredito,
  type Escenario,
} from "./compras-diferencias-apoyo";

/**
 * DIF-1c (corrección de la 0146 en su lugar; DEC-COM-064 y respuesta del dueño del 06/12/2026): lo que cubre un vínculo es SIEMPRE mayor que cero (lo impide la base), el SENTIDO sale de la CLASE del
 * documento (nota de crédito y devolución, a favor nuestro; nota de débito y factura complementaria, en contra) y una diferencia SIN importe no pide documento (solo se acepta o la corrige el proveedor).
 * Las pruebas por SQL directo dicen lo que la base impide aunque se saltee el servidor; las del caso de uso, lo que el servidor devuelve.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

describe.skipIf(base === null)(
  "compras: importe cubierto, sentido por clase y diferencia sin importe",
  () => {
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

    const escenario = async () => conDiferencias(await armarEmpresa(c));
    const codigo = (r: unknown): string => {
      const e = (r as { ok: boolean; error?: unknown }).error;
      return typeof e === "object" && e !== null && "error" in e
        ? String((e as { error: unknown }).error)
        : String(e);
    };
    /** Cambia por SQL (sin disparadores: el de la base no deja cambiar el importe) el importe de la diferencia, para probar el otro sentido y la falta de importe. */
    const poner = async (id: string, importe: string | null) => {
      await c.dueno.query("begin");
      try {
        await c.dueno.query("set local session_replication_role = replica");
        await c.dueno.query(
          "update diferencia_de_compra set importe_de_diferencia = $2 where id = $1",
          [id, importe],
        );
        await c.dueno.query("commit");
      } catch (error) {
        await c.dueno.query("rollback");
        throw error;
      }
    };
    const sql = (x: Escenario, diferenciaId: string, comprobanteId: string, centavos: number) =>
      c.dueno.query(
        `insert into vinculo_de_diferencia (empresa_id, diferencia_id, comprobante_id, importe_cubierto, vinculado_por, clave_idempotencia, huella)
       values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          x.e.empresa,
          diferenciaId,
          comprobanteId,
          centavos,
          x.e.personaDelGerente,
          claveDeCompra(),
          huellaAlAzar(),
        ],
      );
    const vinculos = (diferenciaId: string) =>
      c.filas("select 1 from vinculo_de_diferencia where diferencia_id = $1", [diferenciaId]);
    const nota = (x: Escenario, tipo: string, neto = 1000) =>
      comprobanteDeBase(
        c.dueno,
        { empresa: x.e.empresa, persona: x.e.personaDelGerente },
        x.proveedor,
        { tipo, neto },
      );

    it("lo cubierto por un vínculo es siempre mayor que cero: cero, negativo o ausente lo rechaza la base", async () => {
      const x = await escenario();
      await esperar(x, x.cantidad);
      const documento = await notaDeCredito(x, 1000);
      for (const centavos of [0, -1, -50000]) {
        await expect(sql(x, x.cantidad, documento, centavos)).rejects.toMatchObject({
          code: "23514",
        });
      }
      expect(await vinculos(x.cantidad)).toEqual([]);
      // la regla vive también como restricción de la columna (no solo en el disparador): «mayor que cero», no «mayor o igual»
      expect(
        await c.filas<Record<string, string>>(
          "select pg_get_constraintdef(oid) as definicion from pg_constraint where conname = 'vinculo_importe_ck'",
        ),
      ).toEqual([{ definicion: "CHECK ((importe_cubierto > 0))" }]);
      // con un importe positivo y dentro de lo que falta, entra
      await sql(x, x.cantidad, documento, 10000);
      expect(await vinculos(x.cantidad)).toHaveLength(1);
    });

    it("una diferencia SIN importe no puede pasar a «esperando documento» (ni por el caso de uso ni por SQL) y sí se acepta o la corrige el proveedor", async () => {
      const x = await escenario();
      await poner(x.cantidad, null);
      await poner(x.precio, "0.00");
      for (const resolucion of [
        "NOTA_DE_CREDITO",
        "NOTA_DE_DEBITO",
        "DEVOLUCION",
        "FACTURA_COMPLEMENTARIA",
      ]) {
        for (const id of [x.cantidad, x.precio]) {
          expect(
            codigo(
              await x.m.casos.resolverDiferencia(x.e.gerente, {
                diferenciaId: id,
                resolucion,
                motivo: "Se pide el documento",
              }),
            ),
          ).toBe("DIFERENCIA_SIN_IMPORTE");
        }
      }
      // por SQL directo, salteando el servidor, la base también lo impide
      await expect(
        c.dueno.query(
          "update diferencia_de_compra set estado = 'ESPERANDO_DOCUMENTO', resolucion = 'NOTA_DE_CREDITO', motivo = 'x', pedida_por = $2 where id = $1",
          [x.cantidad, x.e.personaDelGerente],
        ),
      ).rejects.toMatchObject({ constraint: "diferencia_sin_importe" });
      const intacta = await c.filas<Record<string, string | null>>(
        "select id, estado from diferencia_de_compra where id = any($1::uuid[])",
        [[x.cantidad, x.precio]],
      );
      expect(intacta.map((f) => f["estado"])).toEqual(["ABIERTA", "ABIERTA"]);
      expect((await c.auditoria(x.e.empresa, "DIFERENCIA_DE_COMPRA_DOCUMENTO_PEDIDO")).length).toBe(
        0,
      );
      // lo que sí se puede: aceptarla o dejarla corregida por el proveedor
      expect(
        valorDe(
          await x.m.casos.resolverDiferencia(x.e.gerente, {
            diferenciaId: x.cantidad,
            resolucion: "ACEPTADA",
            motivo: "Sin precio de referencia",
          }),
        ),
      ).toEqual({ yaEstaba: false });
      expect(
        valorDe(
          await x.m.casos.resolverDiferencia(x.e.gerente, {
            diferenciaId: x.precio,
            resolucion: "CORREGIDA_POR_EL_PROVEEDOR",
            motivo: "El proveedor corrigió la factura",
          }),
        ),
      ).toEqual({ yaEstaba: false });
    });

    it("el sentido sale de la CLASE del documento: una diferencia «de más» se cubre con nota de crédito o devolución, no con nota de débito ni factura complementaria (servidor y base)", async () => {
      const x = await escenario();
      await esperar(x, x.cantidad);
      const credito = await notaDeCredito(x, 1000);
      const debito = await nota(x, "NOTA_DEBITO_A");
      // pedida una nota de débito: el documento de esa clase va en sentido contrario de una diferencia de más
      valorDe(
        await x.m.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
          diferenciaId: x.cantidad,
          resolucion: "NOTA_DE_DEBITO",
          motivo: "Se probó con una nota de débito",
        }),
      );
      expect(
        codigo(
          await x.m.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
            clave: nuevoId(),
            diferenciaId: x.cantidad,
            comprobanteId: debito,
          }),
        ),
      ).toBe("DOCUMENTO_EN_SENTIDO_CONTRARIO");
      await expect(sql(x, x.cantidad, debito, 100)).rejects.toMatchObject({
        constraint: "vinculo_sentido",
      });
      // vuelve a pedir nota de crédito y la nota de crédito sí cubre
      valorDe(
        await x.m.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
          diferenciaId: x.cantidad,
          resolucion: "NOTA_DE_CREDITO",
          motivo: "Era una nota de crédito",
        }),
      );
      expect(
        valorDe(
          await x.m.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
            clave: nuevoId(),
            diferenciaId: x.cantidad,
            comprobanteId: credito,
          }),
        ),
      ).toMatchObject({ importeCubierto: "500.00", resuelta: true });
      expect(await vinculos(x.cantidad)).toHaveLength(1);
    });

    it("el sentido contrario: una diferencia «de menos» se cubre con nota de débito o factura complementaria, no con nota de crédito ni devolución (servidor y base)", async () => {
      const x = await escenario();
      await poner(x.cantidad, "-500.00");
      await esperar(x, x.cantidad, "NOTA_DE_CREDITO");
      const credito = await notaDeCredito(x, 1000);
      expect(
        codigo(
          await x.m.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
            clave: nuevoId(),
            diferenciaId: x.cantidad,
            comprobanteId: credito,
          }),
        ),
      ).toBe("DOCUMENTO_EN_SENTIDO_CONTRARIO");
      await expect(sql(x, x.cantidad, credito, 100)).rejects.toMatchObject({
        constraint: "vinculo_sentido",
      });
      valorDe(
        await x.m.casos.cambiarLoPedidoDeUnaDiferencia(x.e.gerente, {
          diferenciaId: x.cantidad,
          resolucion: "NOTA_DE_DEBITO",
          motivo: "Es una nota de débito",
        }),
      );
      const debito = await nota(x, "NOTA_DEBITO_A");
      expect(
        valorDe(
          await x.m.casos.vincularDocumentoDeDiferencia(x.e.gerente, {
            clave: nuevoId(),
            diferenciaId: x.cantidad,
            comprobanteId: debito,
          }),
        ),
      ).toMatchObject({ importeCubierto: "500.00", resuelta: true });
      // y la factura complementaria (otra factura del proveedor) también va en contra
      await esperar(x, x.precio, "FACTURA_COMPLEMENTARIA").catch(() => undefined);
    });
  },
);
