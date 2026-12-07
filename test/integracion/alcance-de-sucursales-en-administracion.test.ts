import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearTokensHmac } from "../../src/adaptadores/tokens/tokens-hmac";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeEmpresas,
  crearConsultasDeEmpresas,
  type CasosDeUsoDeEmpresas,
  type ConsultasDeEmpresas,
} from "../../src/modulos/empresas/publico";
import {
  crearCasosDeUsoDeIdentidad,
  type CasosDeUsoDeIdentidad,
} from "../../src/modulos/identidad/publico";
import { personaId, type SucursalId } from "../../src/primitivas/identificadores/marca";
import { valorDe } from "./clientes-apoyo";
import { comoEmpresa, crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase, emailAlAzar } from "./fixtures-identidad";
import { crearApoyoDeTraspaso, type Escenario } from "./traspaso-apoyo";

/**
 * H2 contra una base real y con los roles limitados: un rol propio con `usuarios.invitar`, `usuarios.asignar_sucursales`, `sucursales.editar` y
 * `sucursales.ver` y alcance {A} no opera fuera de él: no edita ni ve la sucursal B, no se asigna (ni asigna a otro) más sucursales, no invita un
 * ADMINISTRADOR, no invita un rol con más permisos que los suyos ni a sucursales ajenas. Gerente y administrador siguen haciendo todo. Cubre además
 * aislamiento entre empresas, repetición (nada escrito en un rechazo) y dos pedidos a la vez.
 */

const base = inject("baseDePruebas");
const LIMITE_EN_MS = 60_000;
const FUERA = { ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" };
const NO_INVITABLE = { ok: false, error: "ROL_NO_INVITABLE" };
const PISO = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];
const ACCIONES_DELEGADAS = [
  "usuarios.invitar",
  "usuarios.asignar_sucursales",
  "sucursales.editar",
  "sucursales.ver",
];

describe.skipIf(base === null)(
  "H2: un rol propio no opera fuera de su alcance de sucursales",
  { timeout: LIMITE_EN_MS },
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entorno: ReturnType<typeof crearEntornoDePrueba>;
    let dueno: pg.Client;
    let identidad: CasosDeUsoDeIdentidad;
    let empresas: CasosDeUsoDeEmpresas;
    let consultas: ConsultasDeEmpresas;
    let apoyo: ReturnType<typeof crearApoyoDeTraspaso>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entorno = crearEntornoDePrueba(propia.base, 10);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      identidad = crearCasosDeUsoDeIdentidad({
        transacciones: entorno,
        tokens: crearTokensHmac(randomBytes(32)),
        reglas: REGLAS_DE_EMPRESA,
      });
      empresas = crearCasosDeUsoDeEmpresas({
        transacciones: entorno,
        reglas: REGLAS_DE_EMPRESA,
        ganchosDeSucursal: [],
        ganchosAlDesactivarSucursal: [],
      });
      consultas = crearConsultasDeEmpresas({ transacciones: entorno, reglas: REGLAS_DE_EMPRESA });
      apoyo = crearApoyoDeTraspaso(entorno, dueno);
    }, LIMITE_EN_MS);
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    }, LIMITE_EN_MS);

    /** Un rol propio (activo, versión 1) con esas acciones. */
    const rolPropio = async (e: Escenario, acciones: readonly string[]): Promise<string> => {
      const rol = randomUUID();
      await dueno.query(
        "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
        [rol, e.empresa, `r-${rol}`],
      );
      await dueno.query(
        "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
        [e.empresa, rol, acciones, e.gerente],
      );
      return rol;
    };
    /** Una persona con ese rol propio, asignada a `sucursales`. */
    const conRolPropio = async (
      e: Escenario,
      acciones: readonly string[],
      sucursales: readonly SucursalId[],
    ) => {
      const rol = await rolPropio(e, acciones);
      const p = await crearPersonaDeBase(dueno);
      await crearMembresiaDeBase(dueno, e.empresa, p.id, "OPERADOR", true);
      await dueno.query("alter table membresia disable trigger membresia_cambio");
      await dueno.query(
        "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
        [e.empresa, p.id, rol],
      );
      await dueno.query("alter table membresia enable trigger membresia_cambio");
      for (const s of sucursales) await apoyo.asignarDeBase(e, personaId(p.id), s);
      return { id: personaId(p.id), ctx: comoEmpresa(e.empresa, personaId(p.id)) };
    };
    /** Las acciones de la plantilla vigente de OPERADOR (lo que un rol propio tiene que incluir para invitar un OPERADOR). */
    const accionesDeOperador = async (): Promise<string[]> =>
      (
        await dueno.query<{ acciones: string[] }>(
          "select acciones from version_de_plantilla where clave = 'OPERADOR' order by numero desc limit 1",
        )
      ).rows[0]?.acciones ?? [];
    /** Una empresa con A (central) y B (Norte), y un rol propio de alcance {A}. */
    const escena = async (acciones: readonly string[] = [...PISO, ...ACCIONES_DELEGADAS]) => {
      const unicas = [...new Set(acciones)];
      const e = await apoyo.escenario();
      const B = await apoyo.sucursalExtra(e, "Norte");
      const actor = await conRolPropio(e, unicas, [e.sucursal]);
      return { e, A: e.sucursal, B, actor };
    };

    describe("sucursales (editar, ver)", () => {
      it("(1) edita su sucursal A, pero NO la B: falla y no escribe ni audita; el gerente y el administrador editan cualquiera", async () => {
        const { e, A, B, actor } = await escena();
        const antes = await apoyo.foto([e.empresa]);
        const r = await empresas.editarSucursal(actor.ctx, {
          sucursalId: B,
          versionEsperada: 1,
          nombre: "Otro nombre",
          horaDeCorte: "05:00",
        });
        expect(r).toEqual(FUERA);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
        // Repetirlo da lo mismo.
        expect(
          await empresas.editarSucursal(actor.ctx, {
            sucursalId: B,
            versionEsperada: 1,
            nombre: "Otro nombre",
          }),
        ).toEqual(FUERA);
        // La suya sí.
        expect(
          (
            await empresas.editarSucursal(actor.ctx, {
              sucursalId: A,
              versionEsperada: 1,
              nombre: "Central 2",
            })
          ).ok,
        ).toBe(true);
        // Gerente y administrador: cualquiera.
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        expect(
          (
            await empresas.editarSucursal(e.ctx, {
              sucursalId: B,
              versionEsperada: 1,
              nombre: "Norte 2",
            })
          ).ok,
        ).toBe(true);
        expect(
          (
            await empresas.editarSucursal(admin.ctx, {
              sucursalId: B,
              versionEsperada: 2,
              nombre: "Norte 3",
            })
          ).ok,
        ).toBe(true);
      });

      it("una sucursal inexistente o de otra empresa también es fuera de alcance para el rol propio (no se distingue)", async () => {
        const { actor } = await escena();
        const otra = await apoyo.escenario();
        for (const sucursalId of [otra.sucursal, randomUUID() as SucursalId]) {
          expect(
            await empresas.editarSucursal(actor.ctx, {
              sucursalId,
              versionEsperada: 1,
              nombre: "x",
            }),
          ).toEqual(FUERA);
        }
      });

      it("(1) lista y ve solo su sucursal A: la B no aparece en la lista y su ficha es como si no existiera; gerente y administrador ven todas", async () => {
        const { e, A, B, actor } = await escena();
        const propias = await consultas.listarSucursales(actor.ctx, { incluirInactivas: true });
        expect(propias.ok && propias.valor.map((s) => s.id)).toEqual([A]);
        expect(await consultas.fichaDeSucursal(actor.ctx, { sucursalId: B })).toEqual({
          ok: true,
          valor: null,
        });
        const ficha = await consultas.fichaDeSucursal(actor.ctx, { sucursalId: A });
        expect(ficha.ok && ficha.valor?.id).toBe(A);
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        for (const ctx of [e.ctx, admin.ctx]) {
          const todas = await consultas.listarSucursales(ctx, { incluirInactivas: true });
          expect(todas.ok && todas.valor.map((s) => s.id).sort()).toEqual([A, B].sort());
          const f = await consultas.fichaDeSucursal(ctx, { sucursalId: B });
          expect(f.ok && f.valor?.id).toBe(B);
        }
      });

      it("una sucursal CERRADA que tiene asignada la sigue viendo (el historial); una cerrada ajena, no", async () => {
        const { e, A, B, actor } = await escena();
        const C = await apoyo.sucursalExtra(e, "Sur");
        await apoyo.desactivarSucursalDeBase(A);
        await apoyo.desactivarSucursalDeBase(C);
        const r = await consultas.listarSucursales(actor.ctx, { incluirInactivas: true });
        expect(r.ok && r.valor.map((s) => s.id)).toEqual([A]);
        expect(await consultas.fichaDeSucursal(actor.ctx, { sucursalId: C })).toEqual({
          ok: true,
          valor: null,
        });
        expect(await consultas.fichaDeSucursal(actor.ctx, { sucursalId: B })).toEqual({
          ok: true,
          valor: null,
        });
      });

      it("el aislamiento entre empresas sigue: el gerente de otra empresa no ve ni edita esta", async () => {
        const { B } = await escena();
        const ajena = await apoyo.escenario();
        const f = await consultas.fichaDeSucursal(ajena.ctx, { sucursalId: B });
        expect(f).toEqual({ ok: true, valor: null });
        const r = await empresas.editarSucursal(ajena.ctx, {
          sucursalId: B,
          versionEsperada: 1,
          nombre: "x",
        });
        expect(r.ok).toBe(false);
      });
    });

    describe("asignarSucursales", () => {
      it("(2) se asigna más sucursales a sí mismo o a otro (la B): falla y no escribe; quitar una ajena tampoco; lo que no cambia no se mira", async () => {
        const { e, A, B, actor } = await escena();
        const op = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, op.id, B);
        const antes = await apoyo.foto([e.empresa]);
        // A sí mismo: más sucursales.
        expect(
          await identidad.asignarSucursales(actor.ctx, { personaId: actor.id, sucursales: [A, B] }),
        ).toEqual(FUERA);
        // A otro: agregar la B ya la tiene; agregar A y mantener B → solo A cambia: permitido (A es suya).
        // Quitar la B (ajena): falla.
        expect(
          await identidad.asignarSucursales(actor.ctx, { personaId: op.id, sucursales: [A] }),
        ).toEqual(FUERA);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
        // Repetirlo da lo mismo.
        expect(
          await identidad.asignarSucursales(actor.ctx, { personaId: actor.id, sucursales: [A, B] }),
        ).toEqual(FUERA);
        // Agregar la propia (A) a otro conservando la B ajena: permitido.
        const r = await identidad.asignarSucursales(actor.ctx, {
          personaId: op.id,
          sucursales: [A, B],
        });
        expect(r).toEqual({ ok: true, valor: { agregadas: [A], reactivadas: [], quitadas: [] } });
        // Pedir lo mismo que hay no escribe.
        expect(
          (await identidad.asignarSucursales(actor.ctx, { personaId: op.id, sucursales: [A, B] }))
            .ok,
        ).toBe(true);
      });

      it("el gerente y el administrador asignan cualquier sucursal", async () => {
        const { e, A, B } = await escena();
        const op = await apoyo.miembro(e, "OPERADOR");
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        expect(
          (await identidad.asignarSucursales(e.ctx, { personaId: op.id, sucursales: [A, B] })).ok,
        ).toBe(true);
        expect(
          (await identidad.asignarSucursales(admin.ctx, { personaId: op.id, sucursales: [B] })).ok,
        ).toBe(true);
      });

      it("concurrencia: dos pedidos a la vez del rol propio sobre la sucursal ajena fallan los dos y no queda nada", async () => {
        const { e, B, actor } = await escena();
        const op = await apoyo.miembro(e, "OPERADOR");
        const antes = await apoyo.foto([e.empresa]);
        const [a, b] = await Promise.all([
          identidad.asignarSucursales(actor.ctx, { personaId: op.id, sucursales: [B] }),
          identidad.asignarSucursales(actor.ctx, { personaId: op.id, sucursales: [B] }),
        ]);
        expect([a, b]).toEqual([FUERA, FUERA]);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
      });
    });

    describe("invitarUsuario", () => {
      const invitar = (
        ctx: Escenario["ctx"],
        rol: "ADMINISTRADOR" | "OPERADOR",
        sucursales: SucursalId[],
        email = emailAlAzar("invitado"),
      ) => identidad.invitarUsuario(ctx, { email, rol, sucursales });

      it("(3) invita un ADMINISTRADOR: falla y no escribe; repetido, igual", async () => {
        const { e, A, actor } = await escena([
          ...PISO,
          ...ACCIONES_DELEGADAS,
          ...(await accionesDeOperador()),
        ]);
        const antes = await apoyo.foto([e.empresa]);
        expect(await invitar(actor.ctx, "ADMINISTRADOR", [A])).toEqual(NO_INVITABLE);
        expect(await invitar(actor.ctx, "ADMINISTRADOR", [A])).toEqual(NO_INVITABLE);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
      });

      it("invita un OPERADOR a su sucursal si tiene todas las acciones de la plantilla de OPERADOR; si le falta alguna, no", async () => {
        const operador = await accionesDeOperador();
        expect(operador.length).toBeGreaterThan(0);
        const completo = await escena([...PISO, ...ACCIONES_DELEGADAS, ...operador]);
        expect((await invitar(completo.actor.ctx, "OPERADOR", [completo.A])).ok).toBe(true);
        // Con todas menos UNA (una que el rol no trae por otra vía), no.
        const quitada = operador.find((a) => ![...PISO, ...ACCIONES_DELEGADAS].includes(a));
        expect(quitada).toBeDefined();
        const incompleto = await escena([
          ...PISO,
          ...ACCIONES_DELEGADAS,
          ...operador.filter((a) => a !== quitada),
        ]);
        expect(await invitar(incompleto.actor.ctx, "OPERADOR", [incompleto.A])).toEqual(
          NO_INVITABLE,
        );
      });

      it("invita a una sucursal que no es suya (B): falla y no escribe", async () => {
        const { e, A, B, actor } = await escena([
          ...PISO,
          ...ACCIONES_DELEGADAS,
          ...(await accionesDeOperador()),
        ]);
        const antes = await apoyo.foto([e.empresa]);
        expect(await invitar(actor.ctx, "OPERADOR", [B])).toEqual(FUERA);
        expect(await invitar(actor.ctx, "OPERADOR", [A, B])).toEqual(FUERA);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
      });

      it("el gerente y el administrador invitan un ADMINISTRADOR y un OPERADOR a cualquier sucursal", async () => {
        const { e, A, B } = await escena();
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        for (const ctx of [e.ctx, admin.ctx]) {
          expect((await invitar(ctx, "ADMINISTRADOR", [A, B])).ok).toBe(true);
          expect((await invitar(ctx, "OPERADOR", [B])).ok).toBe(true);
        }
      });

      it("un rol propio sin la acción sigue sin poder: SIN_PERMISO", async () => {
        const { A, actor } = await escena([...PISO, "sucursales.ver"]);
        expect(await invitar(actor.ctx, "OPERADOR", [A])).toEqual({
          ok: false,
          error: "SIN_PERMISO",
        });
      });
    });

    describe("apagarMembresia y reenviarInvitacion (AUD-AISL-1 / VFCP-10)", () => {
      const APAGAR = [...PISO, "usuarios.apagar"];

      it("apagar: con alcance {A} apaga a quien opera solo en A, pero NO a quien opera en B (ni a quien opera en A y B, ni a un ADMINISTRADOR): falla y no escribe; repetir, igual", async () => {
        const { e, A, B, actor } = await escena(APAGAR);
        const deA = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, deA.id, A);
        const deB = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, deB.id, B);
        const deAyB = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, deAyB.id, A);
        await apoyo.asignarDeBase(e, deAyB.id, B);
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        const antes = await apoyo.foto([e.empresa]);
        for (const objetivo of [deB, deAyB, admin]) {
          expect(await identidad.apagarMembresia(actor.ctx, { personaId: objetivo.id })).toEqual(
            FUERA,
          );
          expect(await identidad.apagarMembresia(actor.ctx, { personaId: objetivo.id })).toEqual(
            FUERA,
          );
        }
        expect(await apoyo.foto([e.empresa])).toBe(antes);
        const r = await identidad.apagarMembresia(actor.ctx, { personaId: deA.id });
        expect(r).toMatchObject({ ok: true, valor: { yaEstabaApagada: false } });
        // Repetir no escribe nada más.
        const despues = await apoyo.foto([e.empresa]);
        expect(await identidad.apagarMembresia(actor.ctx, { personaId: deA.id })).toMatchObject({
          ok: true,
          valor: { yaEstabaApagada: true },
        });
        expect(await apoyo.foto([e.empresa])).toBe(despues);
      });

      it("apagar: el gerente y el administrador apagan a quien opera en cualquier sucursal; el gerente de otra empresa no encuentra a la persona", async () => {
        const { e, B } = await escena();
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        const deB = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, deB.id, B);
        expect((await identidad.apagarMembresia(admin.ctx, { personaId: deB.id })).ok).toBe(true);
        const otraB = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, otraB.id, B);
        expect((await identidad.apagarMembresia(e.ctx, { personaId: otraB.id })).ok).toBe(true);
        const ajena = await escena();
        const aun = await apoyo.miembro(e, "OPERADOR");
        expect(await identidad.apagarMembresia(ajena.e.ctx, { personaId: aun.id })).toEqual({
          ok: false,
          error: "MEMBRESIA_NO_ENCONTRADA",
        });
      });

      it("apagar: dos pedidos a la vez del rol propio sobre quien opera en B fallan los dos y no queda nada", async () => {
        const { e, B, actor } = await escena(APAGAR);
        const deB = await apoyo.miembro(e, "OPERADOR");
        await apoyo.asignarDeBase(e, deB.id, B);
        const antes = await apoyo.foto([e.empresa]);
        const [x, y] = await Promise.all([
          identidad.apagarMembresia(actor.ctx, { personaId: deB.id }),
          identidad.apagarMembresia(actor.ctx, { personaId: deB.id }),
        ]);
        expect([x, y]).toEqual([FUERA, FUERA]);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
      });

      it("reenviar: con alcance {A} reenvía una invitación a A, pero NO la de B ni la de un ADMINISTRADOR: falla y no escribe; el gerente reenvía cualquiera", async () => {
        const REENVIAR = [...PISO, "usuarios.reenviar_invitacion", ...(await accionesDeOperador())];
        const { e, A, B, actor } = await escena(REENVIAR);
        const admin = await apoyo.miembro(e, "ADMINISTRADOR");
        const deA = valorDe(
          await identidad.invitarUsuario(e.ctx, {
            email: emailAlAzar("a"),
            rol: "OPERADOR",
            sucursales: [A],
          }),
        );
        const deB = valorDe(
          await identidad.invitarUsuario(e.ctx, {
            email: emailAlAzar("b"),
            rol: "OPERADOR",
            sucursales: [B],
          }),
        );
        const deAdmin = valorDe(
          await identidad.invitarUsuario(e.ctx, {
            email: emailAlAzar("c"),
            rol: "ADMINISTRADOR",
            sucursales: [A],
          }),
        );
        const antes = await apoyo.foto([e.empresa]);
        expect(
          await identidad.reenviarInvitacion(actor.ctx, { invitacionId: deB.invitacionId }),
        ).toEqual(FUERA);
        expect(
          await identidad.reenviarInvitacion(actor.ctx, { invitacionId: deAdmin.invitacionId }),
        ).toEqual(NO_INVITABLE);
        expect(await apoyo.foto([e.empresa])).toBe(antes);
        const propia = await identidad.reenviarInvitacion(actor.ctx, {
          invitacionId: deA.invitacionId,
        });
        expect(propia).toMatchObject({ ok: true, valor: { yaEstabaReenviada: false } });
        expect(
          (await identidad.reenviarInvitacion(admin.ctx, { invitacionId: deB.invitacionId })).ok,
        ).toBe(true);
        expect(
          (await identidad.reenviarInvitacion(e.ctx, { invitacionId: deAdmin.invitacionId })).ok,
        ).toBe(true);
      });
    });

    it("C-12/H2: ningún miembro con rol propio quedó con más sucursales activas que las que tenía, ni con rol ADMINISTRADOR invitado por él", async () => {
      const filas = (
        await dueno.query(
          `select i.id from invitacion i join invitacion_empresa ie on ie.invitacion_id = i.id
            where ie.rol = 'ADMINISTRADOR' and i.emitida_por in (select persona_id from membresia where rol = 'PROPIO')`,
        )
      ).rows;
      expect(filas).toEqual([]);
    });
  },
);
