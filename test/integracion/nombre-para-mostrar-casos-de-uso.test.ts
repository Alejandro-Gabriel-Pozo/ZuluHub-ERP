import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearTokensHmac } from "../../src/adaptadores/tokens/tokens-hmac";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeIdentidad,
  crearConsultasDeIdentidad,
  type CasosDeUsoDeIdentidad,
  type ConsultasDeIdentidad,
} from "../../src/modulos/identidad/publico";
import { personaId, type PersonaId } from "../../src/primitivas/identificadores/marca";
import {
  comoEmpresa,
  crearBaseAparte,
  crearBarrera,
  crearEntornoDePrueba,
  type TxDePrueba,
} from "./entorno";
import { crearPersonaDeBase, crearMembresiaDeBase } from "./fixtures-identidad";
import { crearApoyoDeTraspaso, type Escenario } from "./traspaso-apoyo";

/**
 * `editarNombreParaMostrar` contra una base real, con los roles limitados y el contexto firmado: quién puede, aislamiento entre empresas, repetición, versión, dos cargas a la vez y el historial
 * que deja la base. Previene: que un operador lo cambie, que se toque a alguien de otra empresa y que una carga pise a otra sin verla.
 */
const base = inject("baseDePruebas");
const LIMITE_EN_MS = 60_000;
/** Las acciones que la plataforma exige en todo rol (pisos de 0097). */
const PISOS_DE_TODO_ROL = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];

describe.skipIf(base === null)(
  "editarNombreParaMostrar contra una base real",
  { timeout: LIMITE_EN_MS },
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entorno: ReturnType<typeof crearEntornoDePrueba>;
    let dueno: pg.Client;
    let casos: CasosDeUsoDeIdentidad;
    let consultas: ConsultasDeIdentidad;
    let apoyo: ReturnType<typeof crearApoyoDeTraspaso>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entorno = crearEntornoDePrueba(propia.base, 10);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      apoyo = crearApoyoDeTraspaso(entorno, dueno);
      casos = crearCasosDeUsoDeIdentidad<TxDePrueba>({
        transacciones: entorno,
        tokens: crearTokensHmac(randomBytes(32)),
        reglas: REGLAS_DE_EMPRESA,
      });
      consultas = crearConsultasDeIdentidad({ transacciones: entorno, reglas: REGLAS_DE_EMPRESA });
    }, LIMITE_EN_MS);
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    }, LIMITE_EN_MS);

    const estado = async (e: Escenario, persona: PersonaId) =>
      (
        await dueno.query<{ nombre_para_mostrar: string | null; version: number }>(
          "select nombre_para_mostrar, version from membresia where empresa_id = $1 and persona_id = $2",
          [e.empresa, persona],
        )
      ).rows[0];
    const historial = async (e: Escenario) =>
      (
        await dueno.query<Record<string, unknown>>(
          `select actor_persona_id, entidad_id, antes, despues from auditoria_empresa
            where empresa_id = $1 and accion = 'NOMBRE_PARA_MOSTRAR_CAMBIADO' order by id`,
          [e.empresa],
        )
      ).rows;
    const editar = (
      ctx: Escenario["ctx"],
      persona: PersonaId,
      nombre: string,
      versionEsperada: number,
    ) => casos.editarNombreParaMostrar(ctx, { personaId: persona, nombre, versionEsperada });

    /** Un miembro con un rol propio con esas acciones. */
    const conRolPropio = async (e: Escenario, acciones: readonly string[]) => {
      const rol = randomUUID();
      await dueno.query(
        "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
        [rol, e.empresa, `r-${rol}`],
      );
      await dueno.query(
        "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
        [e.empresa, rol, [...PISOS_DE_TODO_ROL, ...acciones], e.gerente],
      );
      const p = await crearPersonaDeBase(dueno);
      await crearMembresiaDeBase(dueno, e.empresa, p.id, "OPERADOR");
      await dueno.query("alter table membresia disable trigger membresia_cambio");
      await dueno.query(
        "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
        [e.empresa, p.id, rol],
      );
      await dueno.query("alter table membresia enable trigger membresia_cambio");
      return { id: personaId(p.id), ctx: comoEmpresa(e.empresa, personaId(p.id)) };
    };

    it("gerente y administrador lo cargan a cualquiera, incluido el gerente y uno mismo, con historial y sin espacios de más", async () => {
      const e = await apoyo.escenario();
      const admin = await apoyo.miembro(e, "ADMINISTRADOR");
      const operador = await apoyo.miembro(e, "OPERADOR");

      expect(await editar(e.ctx, operador.id, "  Ana   Paz ", 1)).toEqual({
        ok: true,
        valor: { cambiado: true },
      });
      expect(await editar(admin.ctx, e.gerente, "Jefe", 1)).toEqual({
        ok: true,
        valor: { cambiado: true },
      });
      expect(await editar(admin.ctx, admin.id, "Yo", 1)).toEqual({
        ok: true,
        valor: { cambiado: true },
      });
      expect(await estado(e, operador.id)).toEqual({ nombre_para_mostrar: "Ana Paz", version: 2 });
      expect((await historial(e))[0]).toEqual({
        actor_persona_id: e.gerente,
        entidad_id: operador.id,
        antes: { nombreParaMostrar: null },
        despues: { nombreParaMostrar: "Ana Paz" },
      });
      const miembros = await consultas.listarMiembros(e.ctx);
      expect(miembros.ok && miembros.valor.find((m) => m.personaId === e.gerente)).toMatchObject({
        nombreParaMostrar: "Jefe",
        version: 2,
      });
    });

    it("el operador no puede, ni el propio; un rol propio solo con el permiso", async () => {
      const e = await apoyo.escenario();
      const operador = await apoyo.miembro(e, "OPERADOR");
      const sin = await conRolPropio(e, ["usuarios.ver"]);
      const con = await conRolPropio(e, ["usuarios.editar_nombre"]);

      for (const ctx of [operador.ctx, sin.ctx]) {
        expect(await editar(ctx, operador.id, "Ana", 1)).toEqual({
          ok: false,
          error: "SIN_PERMISO",
        });
      }
      expect(await estado(e, operador.id)).toEqual({ nombre_para_mostrar: null, version: 1 });
      expect(await historial(e)).toEqual([]);
      // Alcance parcial (sin sucursales): no toca a quien tiene alcance total.
      expect(await editar(con.ctx, e.gerente, "Jefe", 1)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await editar(con.ctx, operador.id, "Ana", 1)).toEqual({
        ok: true,
        valor: { cambiado: true },
      });
    });

    it("con alcance parcial no toca a quien trabaja en una sucursal que no es suya", async () => {
      const e = await apoyo.escenario();
      const norte = await apoyo.sucursalExtra(e, "Norte");
      const operador = await apoyo.miembro(e, "OPERADOR");
      await apoyo.asignarDeBase(e, operador.id, norte);
      const con = await conRolPropio(e, ["usuarios.editar_nombre"]);
      await apoyo.asignarDeBase(e, con.id, e.sucursal);

      expect(await editar(con.ctx, operador.id, "Ana", 1)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(await historial(e)).toEqual([]);
    });

    it("una persona de otra empresa es como una inexistente, y no se escribe", async () => {
      const a = await apoyo.escenario();
      const b = await apoyo.escenario();
      const deB = await apoyo.miembro(b, "OPERADOR");
      expect(await editar(a.ctx, deB.id, "Intruso", 1)).toEqual({
        ok: false,
        error: "MEMBRESIA_NO_ENCONTRADA",
      });
      expect(await estado(b, deB.id)).toEqual({ nombre_para_mostrar: null, version: 1 });
      expect(await historial(b)).toEqual([]);
    });

    it("un miembro apagado no se edita; una forma inválida no se guarda", async () => {
      const e = await apoyo.escenario();
      const apagado = await apoyo.miembro(e, "OPERADOR", false);
      const operador = await apoyo.miembro(e, "OPERADOR");
      expect(await editar(e.ctx, apagado.id, "Ana", 1)).toEqual({
        ok: false,
        error: "MEMBRESIA_INACTIVA",
      });
      expect(await editar(e.ctx, operador.id, "a".repeat(41), 1)).toEqual({
        ok: false,
        error: "NOMBRE_PARA_MOSTRAR_INVALIDO",
      });
      expect(await historial(e)).toEqual([]);
    });

    it("repetir el mismo nombre no escribe ni deja otro rastro, aunque llegue con la versión vieja", async () => {
      const e = await apoyo.escenario();
      const operador = await apoyo.miembro(e, "OPERADOR");
      await editar(e.ctx, operador.id, "Ana", 1);
      expect(await editar(e.ctx, operador.id, " Ana ", 1)).toEqual({
        ok: true,
        valor: { cambiado: false },
      });
      expect(await estado(e, operador.id)).toEqual({ nombre_para_mostrar: "Ana", version: 2 });
      expect(await historial(e)).toHaveLength(1);
    });

    it("con una versión vieja y otro valor no pisa; vacío borra el nombre y queda en el historial", async () => {
      const e = await apoyo.escenario();
      const operador = await apoyo.miembro(e, "OPERADOR");
      await editar(e.ctx, operador.id, "Ana", 1);
      expect(await editar(e.ctx, operador.id, "Otro", 1)).toEqual({
        ok: false,
        error: "EDICION_DESACTUALIZADA",
      });
      expect(await editar(e.ctx, operador.id, "", 2)).toEqual({
        ok: true,
        valor: { cambiado: true },
      });
      expect(await estado(e, operador.id)).toEqual({ nombre_para_mostrar: null, version: 3 });
      expect((await historial(e))[1]).toMatchObject({
        antes: { nombreParaMostrar: "Ana" },
        despues: { nombreParaMostrar: null },
      });
    });

    it("dos cargas a la vez sobre la misma versión: queda una, la otra se entera y hay un solo rastro", async () => {
      const e = await apoyo.escenario();
      const operador = await apoyo.miembro(e, "OPERADOR");
      const llegar = crearBarrera(2);
      let pendientes = 2;
      const enCarrera = crearCasosDeUsoDeIdentidad<TxDePrueba>({
        transacciones: {
          ...entorno,
          ejecutar: (opciones, trabajo) =>
            entorno.ejecutar(opciones, async (tx) => {
              await tx.membresias.obtener(e.empresa, operador.id);
              // Solo el primer intento de cada una espera a la otra: el reintento no.
              if (pendientes-- > 0) await llegar();
              return trabajo(tx);
            }),
        },
        tokens: crearTokensHmac(randomBytes(32)),
        reglas: REGLAS_DE_EMPRESA,
      });
      const cargar = (nombre: string) =>
        enCarrera.editarNombreParaMostrar(e.ctx, {
          personaId: operador.id,
          nombre,
          versionEsperada: 1,
        });

      const resultados = await Promise.all([cargar("Uno"), cargar("Dos")]);

      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.filter((r) => !r.ok)).toEqual([
        { ok: false, error: "EDICION_DESACTUALIZADA" },
      ]);
      expect((await estado(e, operador.id))?.version).toBe(2);
      expect(await historial(e)).toHaveLength(1);
    });
  },
);
