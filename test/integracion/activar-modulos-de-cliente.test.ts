import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  activarModulosDeCliente,
  listaCerradaDeModulos,
  type ModoDeModulos,
} from "../../scripts/ejecutar-activar-modulos-de-cliente";
import { altaDeCliente, modulosDisponibles } from "../../scripts/ejecutar-alta-de-cliente";
import { armarCasosDeLaLista } from "../../scripts/ejecutar-caso-desde-archivo";
import { ejecutarCreacionDelPrimerAdmin } from "../../scripts/ejecutar-crear-primer-admin";
import { ejecutorDeCasos } from "../../scripts/ejecutar-preparar-empresa-de-pruebas";
import { leerEstadoDeModulos } from "../../src/adaptadores/postgres/estado-de-modulos";
import { leerEstadoDePerillas } from "../../src/adaptadores/postgres/estado-de-perillas";
import { CATALOGO_DE_PERILLAS } from "../../src/capacidades/planes/perillas";
import { armarPlataforma } from "../../src/composicion/plataforma";
import { crearBaseAparte, cuitUnico } from "./entorno";

/**
 * Activar módulos de un cliente contra Postgres REAL y los casos de plataforma REALES (el rol de plataforma de verdad, sin casos falsos): el alta del hotel se hace SIN el módulo (como pasó el 27/11/2026), después
 * `ver` no escribe, `aplicar` publica y asigna el plan nuevo (rige desde mañana) sin activar, repetir y dos corridas a la vez no duplican nada, al llegar el día `aplicar` activa el módulo en la empresa y
 * `desactivar` lo vuelve atrás sin tocar el plan. El reloj no se adelanta: la asignación «ya rige» moviendo su vigencia en la base, como hace la prueba del alta con la marca.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 240_000 });

const ADMIN = "admin.modulos@ejemplo.test";
const GERENTE = "gerente.modulos@ejemplo.test";
const HEX = "cd34".repeat(16);
const MODULO = "venta_sin_emision";
// El hotel quedó sin estos módulos en el alta (y los que dependen de `caja`): la selección pide caja y venta_sin_emision.
const FUERA_DEL_ALTA = [MODULO, "caja", "ventas", "comandas", "salon"];
const SELECCION = "caja,venta_sin_emision";

describe.skipIf(base === null)("activar módulos de un cliente de punta a punta", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base, { sinMarcaDePrueba: true });
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  it("alta sin el módulo → ver → aplicar (plan nuevo programado) → repetir y concurrencia → rige → aplicar activa → desactivar", async () => {
    if (base === null) return;
    const clave = `${String(propia.base.clave.kid)}:${propia.base.clave.secreto.toString("hex")}`;
    const entorno = {
      PEDERNAL_DB_MIGRACIONES: propia.base.dueno,
      PEDERNAL_DB_PLATAFORMA: propia.base.plataforma,
      PEDERNAL_CLAVE_CONTEXTO: clave,
      PEDERNAL_SECRETO_INVITACIONES: HEX,
      PEDERNAL_HOSTS_PROTEGIDOS: "consola.e2e.test,web.e2e.test",
      PEDERNAL_HOST_DE_LA_BASE: new URL(propia.base.dueno).hostname,
      PEDERNAL_ALTA_DE_CLIENTE: JSON.stringify({
        adminEmail: ADMIN,
        emailGerente: GERENTE,
        cuit: cuitUnico(),
        razonSocial: "Hotel de Prueba SA",
        nombreDeTenant: "hotel-de-prueba-modulos",
      }),
    };
    const archivoReal = (
      await import("../../scripts/clientes/hdn.json", { with: { type: "json" } })
    ).default as { dominios: Array<{ host: string }>; plan: Record<string, unknown> };
    const archivo = {
      ...archivoReal,
      // El alta corre ANTES de que el módulo exista en el plan: todos los disponibles menos los que se piden (y los que dependen de ellos).
      plan: {
        ...archivoReal.plan,
        modulos: modulosDisponibles().filter((m) => !FUERA_DEL_ALTA.includes(m)),
      },
      dominios: archivoReal.dominios.map((d, i) => ({
        ...d,
        host: `${i === 0 ? "app" : "carta"}.e2e-modulos.test`,
      })),
    };

    const salida: string[] = [];
    const conPlataforma = async <T>(
      trabajo: (p: ReturnType<typeof armarPlataforma>) => Promise<T>,
    ) => {
      const plataforma = armarPlataforma({ fuente: () => entorno });
      try {
        return await trabajo(plataforma);
      } finally {
        await plataforma.cerrar();
      }
    };
    const alta = await conPlataforma((plataforma) =>
      altaDeCliente({
        ambiente: "cliente-hdn",
        entorno,
        leerDatosDelCliente: () => archivo,
        sembrarAdmin: (email, s) =>
          ejecutarCreacionDelPrimerAdmin({
            argumentos: [email],
            entorno,
            info: s.info,
            error: s.error,
          }),
        ejecutarCaso: ejecutorDeCasos({
          entorno,
          ahora: () => new Date(),
          buscarAdmin: plataforma.buscarAdmin,
          casos: armarCasosDeLaLista(plataforma),
        }),
        info: (l) => salida.push(l),
        error: (l) => salida.push(`ERR ${l}`),
        comando: () => undefined,
        esperar: async () => {
          await dueno.query("set session_replication_role = replica");
          await dueno.query(
            "update version_de_marca set vigente_desde = confirmada_en - interval '30 seconds' where estado = 'CONFIRMADA' and vigente_desde > now()",
          );
          await dueno.query("set session_replication_role = origin");
        },
      }),
    );
    expect(alta, salida.join("\n")).toBe(0);

    const n = async (sql: string) => Number(((await dueno.query(sql)).rows[0] as { n: string }).n);
    const versiones = () => n("select count(*) as n from version_de_plan");
    const asignaciones = () => n("select count(*) as n from plan_de_tenant");
    const activos = (modulo: string = MODULO) =>
      n(`select count(*) as n from modulo_de_empresa where modulo = '${modulo}' and activo`);
    expect(await activos()).toBe(0);
    expect(await versiones()).toBe(1);

    const correr = (modo: ModoDeModulos, seleccion: string | undefined = SELECCION) =>
      conPlataforma((plataforma) =>
        activarModulosDeCliente({
          ambiente: "cliente-hdn",
          modo,
          seleccion,
          entorno,
          leerEstado: leerEstadoDeModulos,
          leerEstadoDePerillas,
          ejecutarCaso: ejecutorDeCasos({
            entorno,
            ahora: () => new Date(),
            buscarAdmin: plataforma.buscarAdmin,
            casos: armarCasosDeLaLista(plataforma),
          }),
          info: (l) => salida.push(l),
          error: (l) => salida.push(`ERR ${l}`),
          comando: () => undefined,
        }),
      );
    const auditorias = () =>
      n(
        "select count(*) as n from auditoria_plataforma where accion in ('PLAN_BORRADOR_GUARDADO','PLAN_VERSION_PUBLICADA','PLAN_ASIGNADO','MODULO_ACTIVADO','MODULO_DESACTIVADO')",
      );

    // ver: no escribe nada.
    const auditoriasAntes = await auditorias();
    expect(await correr("ver", undefined), salida.join("\n")).toBe(0);
    expect(await versiones()).toBe(1);
    expect(await asignaciones()).toBe(1);
    expect(await auditorias()).toBe(auditoriasAntes);

    // aplicar, dos a la vez: queda UNA versión nueva, UNA asignación programada, y el módulo todavía no se activa (el plan nuevo rige desde mañana).
    const [uno, otro] = await Promise.all([correr("aplicar"), correr("aplicar")]);
    expect([uno, otro].includes(0), salida.join("\n")).toBe(true);
    expect(await correr("aplicar"), salida.join("\n")).toBe(0);
    expect(await versiones()).toBe(2);
    expect(await asignaciones()).toBe(2);
    expect(await activos()).toBe(0);
    const nueva = (
      await dueno.query<{ modulos: string[]; estado: string; numero: number }>(
        "select modulos, estado, numero from version_de_plan where numero = 2",
      )
    ).rows[0];
    expect(nueva?.estado).toBe("PUBLICADA");
    expect(nueva?.modulos).toContain(MODULO);
    expect(
      (
        await dueno.query<{ futura: boolean }>(
          "select vigente_desde > now() as futura from plan_de_tenant where numero = 2",
        )
      ).rows[0]?.futura,
    ).toBe(true);
    // Auditoría de plataforma: quién y cuándo de cada paso.
    expect(
      (
        await dueno.query<{ accion: string }>(
          "select accion from auditoria_plataforma where accion in ('PLAN_BORRADOR_GUARDADO','PLAN_VERSION_PUBLICADA','PLAN_ASIGNADO') order by accion",
        )
      ).rows.map((r) => r.accion),
    ).toEqual(
      expect.arrayContaining(["PLAN_BORRADOR_GUARDADO", "PLAN_VERSION_PUBLICADA", "PLAN_ASIGNADO"]),
    );

    // El día llega: el plan nuevo rige.
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      "update plan_de_tenant set vigente_desde = creado_en - interval '30 seconds' where numero = 2",
    );
    await dueno.query("set session_replication_role = origin");

    // aplicar activa el módulo; dos a la vez y repetir lo dejan activo UNA sola vez y sin duplicados.
    const [a, b] = await Promise.all([correr("aplicar"), correr("aplicar")]);
    expect([a, b].includes(0), salida.join("\n")).toBe(true);
    expect(await correr("aplicar"), salida.join("\n")).toBe(0);
    expect(await activos()).toBe(1);
    expect(await n(`select count(*) as n from modulo_de_empresa where modulo = '${MODULO}'`)).toBe(
      1,
    );
    expect(await versiones()).toBe(2);
    expect(await asignaciones()).toBe(2);
    const auditoriasActivo = await auditorias();
    expect(await correr("aplicar")).toBe(0);
    expect(await auditorias()).toBe(auditoriasActivo);

    // desactivar lo vuelve atrás sin tocar el plan; activar de nuevo funciona (otra clave por su versión).
    expect(await correr("desactivar", MODULO), salida.join("\n")).toBe(0);
    expect(await activos()).toBe(0);
    expect(await activos("caja")).toBe(1);
    expect(await versiones()).toBe(2);
    expect(await asignaciones()).toBe(2);
    expect(await correr("desactivar", MODULO)).toBe(0);
    expect(await correr("aplicar"), salida.join("\n")).toBe(0);
    expect(await activos()).toBe(1);
    // Una selección que no sirve no escribe nada (un módulo de afuera de la lista cerrada).
    const antes = await auditorias();
    expect(await correr("aplicar", "no_existe")).toBe(2);
    expect(await correr("aplicar", "administracion")).toBe(2);
    expect(await auditorias()).toBe(antes);

    // Modo «todo»: lo que falta de módulos y todas las perillas INTERRUPTOR (menos la excepción y lo que el plan ya trae), sin elegir nada; completa lo que falta en cada corrida.
    const ajustes = () => n("select count(*) as n from ajuste_de_perilla");
    const interruptores = Object.entries(CATALOGO_DE_PERILLAS)
      .filter(([, d]) => d.tipo === "INTERRUPTOR")
      .map(([k]) => k)
      .filter(
        (p) =>
          // El plan del hotel ya trae encendidas las dos de la carta (hdn.json): no se ajustan.
          !["vidriera_por_qr", "vidriera_modelo_libro"].includes(p),
      );
    expect(await ajustes()).toBe(0);
    // «todo» con selección se rechaza sin escribir.
    expect(await correr("todo", MODULO)).toBe(2);
    expect(await ajustes()).toBe(0);
    const [t1, t2] = await Promise.all([correr("todo", ""), correr("todo", "")]);
    expect([t1, t2].includes(0), salida.join("\n")).toBe(true);
    expect(await correr("todo", ""), salida.join("\n")).toBe(0);
    expect(await versiones()).toBe(3);
    expect(await asignaciones()).toBe(3);
    expect(await ajustes()).toBe(interruptores.length);
    const encendidas = (
      await dueno.query<{ perilla: string; valor: string }>(
        "select perilla, valor from ajuste_de_perilla order by perilla",
      )
    ).rows;
    expect(encendidas.map((a) => a.perilla).sort()).toEqual([...interruptores].sort());
    expect(encendidas.every((a) => a.valor === "1")).toBe(true);
    // Los límites no se tocan; la perilla de cobro entra (decisión del dueño).
    expect(encendidas.some((a) => a.perilla === "facturar_antes_de_cobrar")).toBe(true);
    expect(encendidas.some((a) => a.perilla === "cajas_por_sucursal")).toBe(false);

    // Llega el día: el plan con todos los módulos rige y la corrida siguiente los activa a todos (sin tocar de nuevo las perillas).
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      "update plan_de_tenant set vigente_desde = creado_en - interval '30 seconds' where numero = 3",
    );
    await dueno.query("set session_replication_role = origin");
    expect(await correr("todo", ""), salida.join("\n")).toBe(0);
    expect(await n("select count(*) as n from modulo_de_empresa where activo")).toBe(
      listaCerradaDeModulos().length,
    );
    expect(await ajustes()).toBe(interruptores.length);
    // Repetir no cambia nada.
    const auditoriasTodo = await auditorias();
    expect(await correr("todo", "")).toBe(0);
    expect(await auditorias()).toBe(auditoriasTodo);
    expect(await ajustes()).toBe(interruptores.length);
    // El diagnóstico no escribe.
    expect(await correr("ver", ""), salida.join("\n")).toBe(0);
    expect(await auditorias()).toBe(auditoriasTodo);
  });
});
