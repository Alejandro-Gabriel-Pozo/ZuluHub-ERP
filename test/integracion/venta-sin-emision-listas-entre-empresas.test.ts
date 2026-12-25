import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { cuitUnico, nombreDeLetrasUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Las listas por empresa de «Comprobantes de venta cargados» (puntos de venta externos, conceptos, emisores, CUIT para importar y el cliente elegido) pedidas desde OTRA empresa no
 * traen nada de la primera; la dueña sí los ve (sin eso la prueba no diría nada). Las demás consultas del módulo ya tienen su caso en las pruebas de controles, de lista y detalle,
 * de datos para cargar y de la frontera web. Previene: elegir o ver un punto, un concepto, un CUIT o un cliente de otra empresa.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "venta sin emisión: las listas no muestran lo de otra empresa",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
    let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
    let dueno: pg.Client;
    let m: MundoDeVentaSinEmision;
    let otra: MundoDeVentaSinEmision;
    let punto: string;
    let concepto: string;
    let cliente: string;
    let cuit: string;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeVentaSinEmision(propia.base, 6);
      const casos = armarCasosDeVentaSinEmision(entorno);
      consultas = armarConsultasDeVentaSinEmision(entorno);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);

      cuit = cuitUnico();
      // El CUIT del emisor principal es el de la empresa.
      await dueno.query("update empresa set cuit = $2 where id = $1", [m.empresa, cuit]);
      const alta = await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: randomUUID(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: 77,
        numerosIniciales: [],
      });
      if (!alta.ok) throw new Error(`no se pudo crear el punto: ${JSON.stringify(alta.error)}`);
      punto = alta.valor.punto.id;
      const creado = await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: randomUUID(),
        nombre: nombreDeLetrasUnico("Concepto"),
        alicuotaPorDefecto: "21",
      });
      if (!creado.ok)
        throw new Error(`no se pudo crear el concepto: ${JSON.stringify(creado.error)}`);
      concepto = (
        await dueno.query<{ id: string }>(
          "select id from concepto_de_venta_cargada where empresa_id = $1",
          [m.empresa],
        )
      ).rows[0]?.id as string;
      cliente = randomUUID();
      await dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Organismo Inventado', 'CUIT', $3, $4)`,
        [cliente, m.empresa, cuitUnico(), m.persona],
      );
      await dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')",
        [m.empresa, cliente],
      );
      await dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, estado, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', 'HABILITADA', $3, $4, $5)`,
        [m.empresa, cliente, randomUUID(), "a".repeat(64), m.persona],
      );
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    function valor<T>(r: Readonly<{ ok: true; valor: T } | { ok: false; error: unknown }>): T {
      if (!r.ok) throw new Error(`se esperaba ok y vino ${JSON.stringify(r.error)}`);
      return r.valor;
    }

    it("puntos de venta externos", async () => {
      const ids = async (mundo: MundoDeVentaSinEmision) =>
        valor(await consultas.listarPuntosDeVentaExternos(mundo.ctx(), {})).map((x) => x.punto.id);
      expect(await ids(m)).toEqual([punto]);
      expect(await ids(otra)).toEqual([]);
    });

    it("conceptos", async () => {
      const ids = async (mundo: MundoDeVentaSinEmision) =>
        valor(await consultas.listarConceptosDeVentaCargada(mundo.ctx(), {})).map((x) => x.id);
      expect(await ids(m)).toEqual([concepto]);
      expect(await ids(otra)).toEqual([]);
    });

    it("emisores para elegir", async () => {
      const ids = async (mundo: MundoDeVentaSinEmision) =>
        valor(await consultas.emisoresParaElegir(mundo.ctx())).map((x) => x.id);
      expect(await ids(m)).toEqual([m.emisor]);
      expect(await ids(otra)).toEqual([otra.emisor]);
    });

    it("CUIT para importar", async () => {
      const cuits = async (mundo: MundoDeVentaSinEmision) =>
        valor(await consultas.cuitsParaImportar(mundo.ctx()));
      expect(await cuits(m)).toEqual([cuit]);
      expect((await cuits(otra)).includes(cuit)).toBe(false);
    });

    it("el cliente elegido: el identificador de otra empresa se contesta como sin cuenta habilitada", async () => {
      expect(valor(await consultas.clienteParaCargar(m.ctx(), { clienteId: cliente })).id).toBe(
        cliente,
      );
      expect(await consultas.clienteParaCargar(otra.ctx(), { clienteId: cliente })).toEqual({
        ok: false,
        error: "CLIENTE_SIN_CUENTA_HABILITADA",
      });
    });
  },
);
