import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearLecturaDeUnCliente } from "../../src/modulos/fiscal/persistencia/lecturas-de-un-cliente";
import type { FiltroDeClientes } from "../../src/modulos/fiscal/persistencia/lecturas-de-un-cliente";
import type { FiscalDb } from "../../src/modulos/fiscal/publico";
import { empresaId, sucursalId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa } from "./entorno";
import {
  confirmarDueno,
  crearEscenario,
  datosDeComprobante,
  insertarComprobante,
  viaDueno,
  viaDuenoDirecto,
  type Escenario,
} from "./facturacion-apoyo";
import { crearPuntoDeVenta } from "./fiscal-apoyo";
import { SesionDePrueba } from "./sesiones";

/**
 * La lectura de los comprobantes de UN cliente (`crearLecturaDeUnCliente`), contra una base real, con el rol real y su RLS. Qué prueba: (1) filtra por la parte receptora y por las sucursales que se le dan
 * (A sí, B no); (2) otra empresa que tiene el MISMO id de cliente no aparece, ni siquiera pidiéndole a la lectura su empresa; (3) sin sucursales no lee nada; (4) los DESCARTADO no se listan; (5) el
 * orden y la paginación por clave `(creado_en, id)` no repiten ni saltean filas; (6) un cliente sin comprobantes da vacío.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

type FilaCruda = Readonly<{ id: string; sucursal_id: string; creado_en_texto: string }>;

describe.skipIf(base === null)(
  "comprobantes de un cliente: sucursales, empresa, orden y páginas",
  () => {
    let dueno: pg.Client;
    let e: Escenario;
    let ajena: Escenario;
    let sucursalB = "";
    let puntoDeVentaB = "";
    const CLIENTE = randomUUID();
    const OTRO_CLIENTE = randomUUID();
    const ids = new Map<string, string>();

    async function crear(
      clave: string,
      escenario: Escenario,
      creadoEn: string,
      cambios: Record<string, unknown>,
    ) {
      const datos = datosDeComprobante(escenario, cambios);
      await dueno.query("begin");
      // El disparador se apaga antes de escribir nada: con eventos diferidos pendientes la base no deja alterar la tabla.
      await dueno.query("alter table comprobante disable trigger comprobante_cambio");
      const r = await insertarComprobante(viaDueno(dueno), datos);
      if (!r.ok) {
        await dueno.query("rollback");
        throw new Error(`no se pudo crear ${clave}: ${r.mensaje}`);
      }
      await dueno.query("update comprobante set creado_en = $2 where id = $1", [
        datos["id"],
        creadoEn,
      ]);
      await dueno.query("set constraints all immediate");
      await dueno.query("alter table comprobante enable trigger comprobante_cambio");
      const c = await confirmarDueno(dueno);
      if (!c.ok) throw new Error(`no se pudo confirmar ${clave}: ${c.mensaje}`);
      ids.set(clave, datos["id"] as string);
    }

    beforeAll(async () => {
      dueno = new pg.Client({ connectionString: base!.dueno });
      await dueno.connect();
      e = await crearEscenario(dueno);
      ajena = await crearEscenario(dueno);
      // La sucursal B de la MISMA empresa, con su propio punto de venta: el comprobante toma la sucursal de su punto de venta.
      sucursalB = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Sucursal B') returning id",
          [e.empresa],
        )
      ).rows[0]!.id;
      puntoDeVentaB = await crearPuntoDeVenta(dueno, e, {
        numero: 2,
        sucursal: sucursalB,
        domicilio: e.domicilio,
        activo: true,
      });
      const delCliente = { receptor_parte_id: CLIENTE };
      const enB = { punto_de_venta_id: puntoDeVentaB, punto_de_venta_numero: 2 };
      await crear("a-1", e, "2026-10-10T12:00:00.000000Z", delCliente);
      await crear("a-2", e, "2026-10-11T12:00:00.000000Z", delCliente);
      await crear("b-1", e, "2026-10-12T12:00:00.000000Z", { ...delCliente, ...enB });
      await crear("a-otro-cliente", e, "2026-10-13T12:00:00.000000Z", {
        receptor_parte_id: OTRO_CLIENTE,
      });
      await crear("a-sin-cliente", e, "2026-10-13T13:00:00.000000Z", {});
      await crear("a-descartado", e, "2026-10-14T12:00:00.000000Z", delCliente);
      // Otra empresa con el MISMO id de cliente: jamás debe verse desde la primera.
      await crear("ajena-1", ajena, "2026-10-15T12:00:00.000000Z", delCliente);
      const descartado = await viaDuenoDirecto(dueno)(
        "update comprobante set estado = 'DESCARTADO', motivo_descarte = 'prueba' where id = $1",
        [ids.get("a-descartado")],
      );
      if (!descartado.ok) throw new Error(`no se pudo descartar: ${descartado.mensaje}`);
      await dueno.query("analyze comprobante");
    });
    afterAll(async () => {
      await dueno.end();
    });

    /** Corre la lectura REAL con el rol de la app: se toma el SQL que arma y se lo corre con el contexto de la empresa (la RLS real filtra). */
    async function leer(
      filtro: Partial<FiltroDeClientes> & Pick<FiltroDeClientes, "sucursalIds">,
      opciones: { empresaDeLaLectura?: string; empresaDelContexto?: string } = {},
    ): Promise<{ filas: FilaCruda[]; consultas: number }> {
      const capturadas: { sql: string; parametros: unknown[] }[] = [];
      const pool = new pg.Pool({ connectionString: base!.app });
      const db = new Kysely<FiscalDb>({
        dialect: new PostgresDialect({ pool }),
        log: (ev) => {
          if (ev.level === "query") {
            capturadas.push({ sql: ev.query.sql, parametros: [...ev.query.parameters] });
          }
        },
      });
      const sesion = await SesionDePrueba.abrir(
        base!,
        "pedernal_app",
        comoEmpresa(empresaId(opciones.empresaDelContexto ?? e.empresa)),
      );
      try {
        await crearLecturaDeUnCliente(db)
          .listarDeUnCliente(empresaId(opciones.empresaDeLaLectura ?? e.empresa), {
            parteId: CLIENTE,
            despuesDe: null,
            limite: 50,
            ...filtro,
          })
          .catch(() => undefined);
        const q = capturadas[0];
        if (q === undefined) return { filas: [], consultas: 0 };
        const r = await sesion.directo(q.sql, q.parametros);
        if (!r.ok) throw new Error(`falló la consulta de prueba: ${r.mensaje}`);
        return { filas: r.rows as unknown as FilaCruda[], consultas: capturadas.length };
      } finally {
        await sesion.deshacer();
        await db.destroy();
      }
    }
    const SUCURSALES = () => [sucursalId(e.sucursal), sucursalId(sucursalB)];
    const idsDe = (filas: readonly FilaCruda[]) => filas.map((f) => f.id);
    const de = (...claves: string[]) => claves.map((c) => ids.get(c) as string);

    it("trae las facturas del cliente de las sucursales dadas, las más nuevas primero, cada una con su sucursal", async () => {
      const { filas } = await leer({ sucursalIds: SUCURSALES() });
      expect(idsDe(filas)).toEqual(de("b-1", "a-2", "a-1"));
      expect(filas.map((f) => f.sucursal_id)).toEqual([sucursalB, e.sucursal, e.sucursal]);
    });

    it("solo las sucursales que se le dan: con la A, la B no entra aunque el cliente tenga facturas en las dos", async () => {
      expect(idsDe((await leer({ sucursalIds: [sucursalId(e.sucursal)] })).filas)).toEqual(
        de("a-2", "a-1"),
      );
      expect(idsDe((await leer({ sucursalIds: [sucursalId(sucursalB)] })).filas)).toEqual(
        de("b-1"),
      );
    });

    it("sin sucursales no lee nada (ni siquiera arma la consulta): una lista vacía nunca es «todas»", async () => {
      expect(await leer({ sucursalIds: [] })).toEqual({ filas: [], consultas: 0 });
    });

    it("no mezcla clientes ni trae las facturas sin cliente: otro cliente ve solo las suyas", async () => {
      const otro = await leer({ sucursalIds: SUCURSALES(), parteId: OTRO_CLIENTE });
      expect(idsDe(otro.filas)).toEqual(de("a-otro-cliente"));
      expect((await leer({ sucursalIds: SUCURSALES() })).filas.map((f) => f.id)).not.toContain(
        ids.get("a-sin-cliente"),
      );
    });

    it("otra empresa con el mismo id de cliente no aparece, ni pidiéndole a la lectura su empresa ni con sus sucursales", async () => {
      const propia = await leer({ sucursalIds: SUCURSALES() });
      expect(idsDe(propia.filas)).not.toContain(ids.get("ajena-1"));
      // La lectura pide la empresa ajena y su sucursal, pero el contexto es el de la primera empresa: la RLS no deja pasar nada.
      const ajenaVistaDesdeLaPropia = await leer(
        { sucursalIds: [sucursalId(ajena.sucursal)] },
        { empresaDeLaLectura: ajena.empresa },
      );
      expect(ajenaVistaDesdeLaPropia.filas).toEqual([]);
      // Y la propia pidiendo la sucursal ajena tampoco ve nada de la ajena.
      const conSucursalAjena = await leer({
        sucursalIds: [...SUCURSALES(), sucursalId(ajena.sucursal)],
      });
      expect(idsDe(conSucursalAjena.filas)).toEqual(de("b-1", "a-2", "a-1"));
    });

    it("no lista los descartados (nunca existieron para ARCA)", async () => {
      expect(idsDe((await leer({ sucursalIds: SUCURSALES() })).filas)).not.toContain(
        ids.get("a-descartado"),
      );
    });

    it("pagina por la clave (creado_en, id): una fila de más avisa que sigue y las páginas no repiten ni saltean", async () => {
      const primera = await leer({ sucursalIds: SUCURSALES(), limite: 2 });
      // La lectura pide una fila de más para saber si hay otra página.
      expect(primera.filas).toHaveLength(3);
      const pagina1 = primera.filas.slice(0, 2);
      const ultima = pagina1[1]!;
      const segunda = await leer({
        sucursalIds: SUCURSALES(),
        limite: 2,
        despuesDe: { creadoEn: ultima.creado_en_texto, id: ultima.id as never },
      });
      expect(segunda.filas).toHaveLength(1);
      expect([...idsDe(pagina1), ...idsDe(segunda.filas)]).toEqual(de("b-1", "a-2", "a-1"));
    });

    it("un cliente sin comprobantes da una lista vacía", async () => {
      expect((await leer({ sucursalIds: SUCURSALES(), parteId: randomUUID() })).filas).toEqual([]);
    });
  },
);
