import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { TRABAJO_CARGAR_FACTURA_A_CUENTA } from "../../src/composicion/barrido-de-facturas-a-cuenta";
import { armarConexiones, type Conexiones } from "../../src/composicion/conexiones";
import { armarTrabajos } from "../../src/composicion/trabajos";
import {
  crearManejadorDeCargarFacturaACuenta,
  encolarFacturasACuenta,
} from "../../src/composicion/facturas-a-cuenta";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
} from "./facturacion-casos-apoyo";
import { ajustarPerilla, asignarPlan, crearPlanPublicado } from "./marcas-apoyo";

/**
 * El reintento diario de una factura a cuenta cuyo trabajo de carga quedó FALLIDO, con la composición real (barrido, manejador, permisos y perillas leídos de la base). ARCA es siempre falsa.
 * Los trabajos se corren a mano: se ejecuta el manejador y el dueño de la base deja la fila como la dejaría la cola tras agotar los intentos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const PISOS_DE_LA_PLATAFORMA = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];
const MODULOS = ["cuenta_corriente", "facturacion", "clientes"];
const UN_DIA = 24 * 60;

export function casosDeReintentoDiario(): void {
  describe.skipIf(base === null)("reintento diario de las facturas a cuenta", () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let entorno: ReturnType<typeof crearEntornoDeFacturacion>;
    let conexiones: Conexiones;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entorno = crearEntornoDeFacturacion(propia.base, 8);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      const fuente = {
        PEDERNAL_CLAVE_CONTEXTO: `${propia.base.clave.kid}:${propia.base.clave.secreto.toString("hex")}`,
        PEDERNAL_DB_APP: propia.base.app,
        PEDERNAL_DB_TRABAJOS: propia.base.trabajos,
      };
      conexiones = armarConexiones({ fuente: () => fuente, registrar: () => undefined });
    });
    afterAll(async () => {
      if (base === null) return;
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    });

    const filas = async (texto: string, p: unknown[] = []) =>
      (await dueno.query<Record<string, unknown>>(texto, p)).rows;

    async function preparar() {
      const e = await crearEscenarioDeCasos(dueno, propia.base);
      // Mediodía de Argentina de MAÑANA: siempre después de todo lo que la base fecha con la hora real (datos fiscales, plan, perillas, trabajos), se corra a la hora que se corra; sumar un día cambia siempre el día
      // civil y el reloj, que no avanza solo, no cruza la medianoche a mitad de la prueba.
      const manana = new Date();
      manana.setUTCDate(manana.getUTCDate() + 1);
      manana.setUTCHours(15, 0, 0, 0);
      expect(manana.getTime()).toBeGreaterThan(Date.now() + 3_600_000);
      const reloj = new RelojDePrueba(manana);
      const casos = casosDeFacturacion(
        entorno,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        reloj,
      );
      const [empresa] = await filas("select tenant_id from empresa where id = $1", [e.empresa]);
      const tenant = empresa?.["tenant_id"] as string;
      const { version } = await crearPlanPublicado(dueno, { modulos: MODULOS, perillas: {} });
      await asignarPlan(dueno, tenant, version, { desdeSegundos: -30 });
      for (const modulo of MODULOS) {
        await dueno.query(
          "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
          [e.empresa, modulo],
        );
      }
      const persona = e.como(reloj.ahora()).personaId as string;
      const [parte] = await filas(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por)
       values (gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Agencia', $2) returning id`,
        [e.empresa, persona],
      );
      const cliente = parte?.["id"] as string;
      await dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
        [e.empresa, cliente],
      );
      await dueno.query("begin");
      await dueno.query("set local session_replication_role = replica");
      await dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '1000000.00', gen_random_uuid(), repeat('a', 64), $3)`,
        [e.empresa, cliente, persona],
      );
      await dueno.query("commit");

      const emitida = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { receptorParteId: cliente, condicionDeVenta: ["CUENTA_CORRIENTE"] }),
      );
      if (!emitida.ok) throw new Error(JSON.stringify(emitida.error));
      const factura = emitida.valor.comprobanteId;
      const validada = await casos.validarComprobante(e.sistema(reloj.ahora()), {
        comprobanteId: factura,
      });
      expect(validada.ok).toBe(true);

      const encender = async (encendida = true) => {
        await ajustarPerilla(dueno, tenant, "corte_de_cargo_de_facturas", "20200101");
        await ajustarPerilla(dueno, tenant, "cargar_facturas_a_cuenta", encendida ? "1" : "0");
      };
      const barrer = async () =>
        (await encolarFacturasACuenta(conexiones, [empresaId(e.empresa)], reloj.ahora())).encoladas;
      const trabajos = () =>
        filas(
          "select clave_idempotencia as clave, estado, ultimo_error as error from trabajo where empresa_id = $1 and tipo = $2 order by clave_idempotencia",
          [e.empresa, TRABAJO_CARGAR_FACTURA_A_CUENTA],
        );
      /** Corre los trabajos pendientes de la empresa y los deja como la cola tras el último intento. */
      const correr = async () => {
        const pendientes = await filas(
          "update trabajo set estado = 'EN_CURSO' where empresa_id = $1 and tipo = $2 and estado = 'PENDIENTE' returning id, datos",
          [e.empresa, TRABAJO_CARGAR_FACTURA_A_CUENTA],
        );
        for (const t of pendientes) {
          const r = await crearManejadorDeCargarFacturaACuenta(conexiones)(
            { empresaId: e.empresa, datos: t["datos"] } as never,
            reloj.ahora(),
          );
          await dueno.query("update trabajo set estado = $2, ultimo_error = $3 where id = $1", [
            t["id"],
            r.tipo === "HECHO" ? "HECHO" : "FALLIDO",
            r.tipo === "HECHO" ? null : r.error,
          ]);
        }
      };
      const cargos = () =>
        filas(
          "select count(*)::int as n from asiento_de_saldo where parte_id = $1 and clase = 'CARGO_DE_FACTURA_A_CUENTA'",
          [cliente],
        ).then(([f]) => f?.["n"]);
      const suspender = () =>
        dueno.query(
          "update cuenta_del_cliente set estado = 'SUSPENDIDA', motivo_de_suspension = 'prueba' where empresa_id = $1 and parte_id = $2",
          [e.empresa, cliente],
        );
      // El cliente de la prueba no tiene CUIT: reactivar, como el alta, va sin los disparadores.
      const reactivar = async () => {
        await dueno.query("begin");
        await dueno.query("set local session_replication_role = replica");
        await dueno.query(
          "update cuenta_del_cliente set estado = 'HABILITADA', motivo_de_suspension = null where empresa_id = $1 and parte_id = $2",
          [e.empresa, cliente],
        );
        await dueno.query("commit");
      };
      const membresiaComo = async (rol: string, rolPropio: string | null) => {
        await dueno.query("alter table membresia disable trigger membresia_cambio");
        await dueno.query(
          "update membresia set rol = $3, rol_propio_id = $4 where empresa_id = $1 and persona_id = $2",
          [e.empresa, persona, rol, rolPropio],
        );
        await dueno.query("alter table membresia enable trigger membresia_cambio");
      };
      const quitarPermiso = async () => {
        const [antes] = await filas(
          "select rol, rol_propio_id from membresia where empresa_id = $1 and persona_id = $2",
          [e.empresa, persona],
        );
        const rol = randomUUID();
        await dueno.query(
          "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
          [rol, e.empresa, `sin-cuenta ${rol}`],
        );
        await dueno.query(
          "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
          [e.empresa, rol, [...PISOS_DE_LA_PLATAFORMA, "comprobantes.emitir_manual"], persona],
        );
        await membresiaComo("PROPIO", rol);
        return () =>
          membresiaComo(antes?.["rol"] as string, antes?.["rol_propio_id"] as string | null);
      };
      /** Deja los trabajos de esos tipos fechados hace 40 días (fuera de la ventana del cron). */
      const envejecer = (...tipos: string[]) =>
        dueno.query(
          "update trabajo set creado_en = now() - interval '40 days' where empresa_id = $1 and tipo = any($2::text[])",
          [e.empresa, tipos],
        );
      return {
        envejecer,
        factura,
        reloj,
        encender,
        barrer,
        correr,
        trabajos,
        cargos,
        suspender,
        reactivar,
        quitarPermiso,
      };
    }

    it("suspendida sigue sin cargar; al reactivar, el reintento del día siguiente la carga una vez", async () => {
      const p = await preparar();
      await p.encender();
      await p.suspender();
      expect(await p.barrer()).toBe(1);
      await p.correr();
      expect(await p.trabajos()).toMatchObject([{ estado: "FALLIDO", error: "CUENTA_SUSPENDIDA" }]);

      // El mismo día: un solo reintento, aunque el barrido pase varias veces y a la vez.
      const dos = await Promise.all([p.barrer(), p.barrer()]);
      expect(dos[0] + dos[1]).toBe(1);
      await p.correr();
      expect(await p.barrer()).toBe(0);
      expect(await p.trabajos()).toHaveLength(2);
      expect(await p.cargos()).toBe(0);

      await p.reactivar();
      expect(await p.barrer()).toBe(0);
      p.reloj.avanzar(UN_DIA);
      expect(await p.barrer()).toBe(1);
      // Con el reintento vivo no se encola otro, ni siquiera otro día.
      p.reloj.avanzar(UN_DIA);
      expect(await p.barrer()).toBe(0);
      await p.correr();
      expect(await p.cargos()).toBe(1);

      p.reloj.avanzar(UN_DIA);
      expect(await p.barrer()).toBe(0);
      expect(await p.cargos()).toBe(1);
    });

    it("el día del reintento es el de Argentina, no el de UTC", async () => {
      const p = await preparar();
      await p.encender();
      await p.suspender();
      await p.barrer();
      await p.correr();
      expect(await p.barrer()).toBe(1);
      await p.correr();
      // 15:00 UTC + 11 h = 02:00 UTC del día siguiente: en Argentina todavía es el mismo día.
      p.reloj.avanzar(11 * 60);
      expect(await p.barrer()).toBe(0);
      p.reloj.avanzar(60);
      expect(await p.barrer()).toBe(1);
    });

    it("con el permiso quitado se reintenta y no carga; al devolverlo se carga", async () => {
      const p = await preparar();
      await p.encender();
      const devolver = await p.quitarPermiso();
      await p.barrer();
      await p.correr();
      expect(await p.barrer()).toBe(1);
      await p.correr();
      expect(await p.trabajos()).toMatchObject([
        { estado: "FALLIDO", error: "SIN_PERMISO" },
        { estado: "FALLIDO", error: "SIN_PERMISO" },
      ]);
      expect(await p.cargos()).toBe(0);

      await devolver();
      p.reloj.avanzar(UN_DIA);
      await p.barrer();
      await p.correr();
      expect(await p.cargos()).toBe(1);
    });

    it("con la carga apagada no encola nada, ni nuevas ni reintentos", async () => {
      const p = await preparar();
      await p.encender(false);
      expect(await p.barrer()).toBe(0);
      expect(await p.trabajos()).toEqual([]);

      await p.encender();
      await p.suspender();
      await p.barrer();
      await p.correr();
      await p.encender(false);
      p.reloj.avanzar(UN_DIA);
      expect(await p.barrer()).toBe(0);
      expect(await p.trabajos()).toHaveLength(1);
    });

    describe("el cron, con una empresa que dejó de facturar", () => {
      const FISCAL = "fiscal.validar_comprobante";
      const cron = (ahora: Date) => armarTrabajos(conexiones).encolarReconciliaciones(ahora);
      const conCargaFallida = async () => {
        const p = await preparar();
        await p.encender();
        await p.suspender();
        await p.barrer();
        await p.correr();
        await p.envejecer(FISCAL);
        await p.reactivar();
        p.reloj.avanzar(UN_DIA);
        return p;
      };

      it("la carga fallida se reintenta igual, dos pasadas a la vez no duplican y otra sin pendientes no se toca", async () => {
        const p = await conCargaFallida();
        const otra = await preparar();
        await otra.encender();
        await otra.envejecer(FISCAL);
        await Promise.all([cron(p.reloj.ahora()), cron(p.reloj.ahora())]);
        expect(await p.trabajos()).toHaveLength(2);
        await p.correr();
        expect(await p.cargos()).toBe(1);
        await cron(p.reloj.ahora());
        await p.correr();
        expect(await p.cargos()).toBe(1);
        expect(await otra.trabajos()).toEqual([]);
        expect(await otra.cargos()).toBe(0);
      });

      it("sin trabajos de carga en los últimos 30 días la empresa deja de barrerse", async () => {
        const p = await conCargaFallida();
        await p.envejecer(TRABAJO_CARGAR_FACTURA_A_CUENTA);
        const antes = await p.trabajos();
        await cron(p.reloj.ahora());
        expect(await p.trabajos()).toEqual(antes);
        expect(await p.cargos()).toBe(0);
      });
    });

    it("el reintento de una empresa no toca a otra", async () => {
      const p = await preparar();
      const otra = await preparar();
      for (const x of [p, otra]) {
        await x.encender();
        await x.suspender();
        await x.barrer();
        await x.correr();
      }
      const antes = await otra.trabajos();
      await p.reactivar();
      await otra.reactivar();
      expect(await p.barrer()).toBe(1);
      await p.correr();
      expect(await p.cargos()).toBe(1);
      expect(await otra.cargos()).toBe(0);
      expect(await otra.trabajos()).toEqual(antes);
    });
  });
}
