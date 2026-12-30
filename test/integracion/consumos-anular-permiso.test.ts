import { randomUUID } from "node:crypto";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { ayudantesDeHabitaciones } from "./consumos-apoyo";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { crearPersonaDeBase } from "./fixtures-identidad";
import { baseConMigraciones, carpetaCon } from "./marcas-apoyo";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { sufijoUnico } from "./unicos";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * El permiso de anular un consumo de habitación (DEC-AUD-014) y la 0271. Previene: que quien tiene «corregir tickets» pero no este permiso saque un consumo de la cuenta de un huésped; que
 * el permiso se le pida a un ticket que no es de habitación; y que al migrar un rol propio que hoy anula deje de poder.
 */
const base = inject("baseDePruebas");
const MIGRACION = new URL(
  "../../migraciones/0271_anular_consumo_de_habitacion.sql",
  import.meta.url,
);
const REVERSION = new URL(
  "../../migraciones/reversiones/0271_revertir_anular_consumo_de_habitacion.sql",
  import.meta.url,
);
vi.setConfig({ testTimeout: 180_000 });

/** Los permisos que todo rol propio lleva sí o sí (pisos de la plataforma). */
const PISOS = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];
const error = (r: Readonly<{ ok: boolean; error?: unknown }>) => (r.ok ? null : r.error);

describe.skipIf(base === null)("anular un consumo de habitación: permiso propio", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let h: ReturnType<typeof ayudantesDeHabitaciones>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 8, habitaciones: true });
    h = ayudantesDeHabitaciones(m);
    e = await m.escenario();
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const consumo = async () => {
    const estadiaId = await h.estadia(e.gerente, e.sucursal);
    return valorDe(
      await m.casos.venderALaHabitacion(e.gerente, {
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [{ lineaId: nuevoId(), productoId: e.producto, opcionIds: [], cantidad: "1" }],
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
        estadiaId,
      }),
    );
  };
  const conAcciones = (acciones: readonly string[]) =>
    personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones,
      ahora: e.gerente.ahora,
    });
  const pedido = (venta: { ticketId: string; ejemplarId: string }) => ({
    ticketId: venta.ticketId,
    ejemplarBaseId: venta.ejemplarId,
    ejemplarNuevoId: nuevoId(),
    motivo: "Cargado a otra mesa",
    claveIdempotencia: nuevaClave(),
    sucursalDeTrabajo: e.sucursal,
  });
  const inversos = (ticketId: string) =>
    m.contar(
      "select count(*) as n from cargo_de_folio where ticket_id = $1 and anula_cargo_id is not null",
      [ticketId],
    );

  it("con «corregir tickets» solo, se rechaza y no escribe; con el permiso, anula una sola vez", async () => {
    const venta = await consumo();
    const sin = await conAcciones(["ventas.ver", "tickets.corregir"]);
    const rechazo = await m.casos.anularTicket(sin, pedido(venta));
    expect(rechazo.ok).toBe(false);
    expect(await inversos(venta.ticketId)).toBe(0);
    expect(await m.filas("select estado from ticket where id = $1", [venta.ticketId])).toEqual([
      { estado: "EMITIDO" },
    ]);

    const con = await conAcciones(["ventas.ver", "tickets.corregir", "consumos.anular"]);
    const uno = pedido(venta);
    expect(valorDe(await m.casos.anularTicket(con, uno)).yaExistia).toBe(false);
    expect(valorDe(await m.casos.anularTicket(con, uno)).yaExistia).toBe(true);
    expect(await inversos(venta.ticketId)).toBe(1);
    // Sin el permiso tampoco se repite la respuesta de una anulación ya hecha.
    expect(error(await m.casos.anularTicket(sin, uno))).not.toBeNull();
  });

  it("la 0271 agrega el permiso a los roles propios que hoy anulan, una sola vez, y se revierte", async () => {
    const propia = await crearBaseAparte(base!, { migrar: true });
    const dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const entorno = crearEntornoDePrueba(propia.base);
    // Los roles son del servidor entero, no de la base: se borra al terminar.
    const sinEvadir = `duenio_${sufijoUnico()}`;
    try {
      const { empresa } = await crearEmpresaActiva(entorno);
      const persona = (await crearPersonaDeBase(dueno)).id;
      const rol = async (acciones: string[]) => {
        const id = randomUUID();
        await dueno.query(
          "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
          [id, empresa, id],
        );
        await dueno.query(
          `insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en)
           values ($1, $2, 1, $3::text[], $4, now() - interval '1 day')`,
          [empresa, id, [...PISOS, ...acciones], persona],
        );
        return id;
      };
      const anula = await rol(["tickets.corregir", "ventas.ver"]);
      const noAnula = await rol(["ventas.ver"]);
      // La base ya trae la 0271 aplicada (sin roles propios no hizo nada): se la saca del registro para aplicarla de nuevo.
      await dueno.query("delete from migracion where nombre like '0271%'");

      // El dueño de la base en Neon NO evade RLS: sin soltar la fuerza, la migración no vería ninguna fila y no haría nada, sin error.
      await dueno.query(`create role ${sinEvadir} nosuperuser nobypassrls`);
      await dueno.query(`alter table version_de_rol owner to ${sinEvadir}`);
      await dueno.query(`alter table piso_de_plataforma owner to ${sinEvadir}`);
      await dueno.query(`grant usage on schema public to ${sinEvadir}`);
      await dueno.query(
        `grant execute on function clave_de_accion_valida(text), claves_de_accion_validas(text[]), incumplimiento_de_pisos(text[]) to ${sinEvadir}`,
      );
      const aplicar = async () => {
        await dueno.query("begin");
        await dueno.query(`set local role ${sinEvadir}`);
        await dueno.query(await readFile(MIGRACION, "utf8"));
        await dueno.query("reset role");
        await dueno.query(
          "insert into migracion (nombre, checksum) values ('0271_anular_consumo_de_habitacion.sql', 'x') on conflict do nothing",
        );
        await dueno.query("commit");
      };
      await aplicar();
      await aplicar();
      const versiones = async (id: string) =>
        (
          await dueno.query<{ numero: number; acciones: string[]; creado_por: string }>(
            "select numero, acciones, creado_por from version_de_rol where rol_id = $1 order by numero",
            [id],
          )
        ).rows;
      expect(await versiones(anula)).toHaveLength(2);
      expect((await versiones(anula))[1]).toEqual({
        numero: 2,
        acciones: ["consumos.anular", ...PISOS, "tickets.corregir", "ventas.ver"],
        creado_por: persona,
      });
      expect(await versiones(noAnula)).toHaveLength(1);

      await dueno.query("begin");
      await dueno.query(await readFile(REVERSION, "utf8"));
      await dueno.query("commit");
      expect(await versiones(anula)).toHaveLength(1);
      expect(
        (await dueno.query("select 1 from migracion where nombre like '0271%'")).rowCount,
      ).toBe(0);
    } finally {
      await entorno.cerrar();
      await dueno.end();
      await propia.destruir();
      const admin = new pg.Client({ connectionString: base!.admin });
      await admin.connect();
      await admin.query(`drop role if exists ${sinEvadir}`);
      await admin.end();
    }
  });

  it("con el ejecutor real: si falla después de soltar la fuerza de RLS no queda nada hecho; y al aplicar, la fecha de la versión es la del registro", async () => {
    const todas = (await readdir(new URL("../../migraciones/", import.meta.url)))
      .filter((n) => n.endsWith(".sql"))
      .sort();
    const MIA = "0271_anular_consumo_de_habitacion.sql";
    const previas = todas.filter((n) => n < MIA);
    const previa = await baseConMigraciones(base!, previas);
    const rota = await carpetaCon(previas);
    const sana = await carpetaCon([...previas, MIA]);
    const entorno = crearEntornoDePrueba(previa.aparte.base);
    try {
      await sembrarMarcaPrincipalDePrueba(previa.aparte.base.dueno);
      const { empresa } = await crearEmpresaActiva(entorno);
      const persona = (await crearPersonaDeBase(previa.cliente)).id;
      const rol = randomUUID();
      await previa.cliente.query(
        "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
        [rol, empresa, rol],
      );
      await previa.cliente.query(
        `insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en)
         values ($1, $2, 1, $3::text[], $4, now() - interval '1 day')`,
        [empresa, rol, [...PISOS, "tickets.corregir"], persona],
      );
      const forzadas = async () =>
        (
          await previa.cliente.query<{ relname: string; relforcerowsecurity: boolean }>(
            "select relname, relforcerowsecurity from pg_class where relname in ('version_de_rol', 'piso_de_plataforma') order by relname",
          )
        ).rows;
      const estado = async () =>
        (
          await previa.cliente.query<{ versiones: string; registrada: boolean }>(
            `select (select count(*) from version_de_rol where rol_id = $1) as versiones,
                    exists (select 1 from migracion where nombre = $2) as registrada`,
            [rol, MIA],
          )
        ).rows[0];

      // La falla va DESPUÉS de soltar la fuerza y de insertar, antes de restituirla.
      const sql = await readFile(MIGRACION, "utf8");
      const marca = "ALTER TABLE piso_de_plataforma FORCE ROW LEVEL SECURITY;";
      expect(sql).toContain(marca);
      await writeFile(join(rota, MIA), sql.replace(marca, `SELECT 1 / 0;\n${marca}`));
      await expect(aplicarMigraciones(previa.aparte.base.dueno, rota)).rejects.toThrow(
        /division by zero/,
      );
      const lasDos = [
        { relname: "piso_de_plataforma", relforcerowsecurity: true },
        { relname: "version_de_rol", relforcerowsecurity: true },
      ];
      expect(await forzadas()).toEqual(lasDos);
      expect(await estado()).toEqual({ versiones: "1", registrada: false });

      await aplicarMigraciones(previa.aparte.base.dueno, sana);
      expect(await forzadas()).toEqual(lasDos);
      expect(await estado()).toEqual({ versiones: "2", registrada: true });
      const coincide = await previa.cliente.query(
        `select 1 from version_de_rol v join migracion m on m.nombre = $2 and m.aplicada_en = v.creado_en
          where v.rol_id = $1 and v.numero = 2`,
        [rol, MIA],
      );
      expect(coincide.rowCount).toBe(1);

      await previa.cliente.query("begin");
      await previa.cliente.query(await readFile(REVERSION, "utf8"));
      await previa.cliente.query("commit");
      expect(await estado()).toEqual({ versiones: "1", registrada: false });
    } finally {
      await entorno.cerrar();
      await rm(rota, { recursive: true, force: true });
      await rm(sana, { recursive: true, force: true });
      await previa.cerrar();
    }
  });
});
