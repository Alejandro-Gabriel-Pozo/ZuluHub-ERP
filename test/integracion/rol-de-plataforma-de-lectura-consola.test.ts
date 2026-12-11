import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { POLITICA_DE_INTENTOS } from "../../src/capacidades/autenticacion/bloqueo-de-intentos";
import { firmarContexto } from "../../src/adaptadores/postgres/contexto-firmado";
import { armarPlataforma } from "../../src/composicion/plataforma";
import type { Contexto } from "../../src/contexto/contexto";
import { adminPlataformaId } from "../../src/primitivas/identificadores/marca";
import { ADMIN_DE_PRUEBA, EMAIL_DE_ADMIN_DE_PRUEBA } from "./admins-de-prueba";
import {
  levantarProveedorLocal,
  Navegador,
  type ProveedorLocal,
} from "./autenticacion-ingreso-apoyo";
import {
  HOST_DE_LA_CONSOLA as HOST,
  altaDeAdmin,
  armarPlataformaDePrueba,
  codigoDeLaAplicacion,
  otroNavegadorConLaSesion,
  usarFechaQuietaDeTotp,
  type AdminDePrueba,
  type PlataformaDePrueba,
} from "./autenticacion-plataforma-apoyo";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { plataformaEn } from "./soporte-datos";

/**
 * H-5a: la consola armada con el LOGIN DE SOLO LECTURA (`pedernal_plataforma_lectura`, 0164), de punta a punta contra una base real. Con la composición real
 * (`armarPlataforma`, el ingreso y la librería de autenticación) y el login real, no con apoyos:
 *  - la puerta firma el contexto con el login de su cadena: lee lo mismo que con el login de escritura, y un token firmado para un login no sirve en la sesión del otro;
 *  - el ingreso (segundo sitio que arma la conexión de plataforma) también anda con ese login;
 *  - CONDICIÓN DE SEGURIDAD de Padre (10/12/2026): con el login de lectura la constancia `SEGUNDO_FACTOR_BLOQUEADO` NO se puede escribir (no se da INSERT), y aun así N fallos
 *    bloquean al intento N+1 y el bloqueo dura hasta su vencimiento. Falla que previene: reintentar el código del segundo factor sin límite (fuerza bruta).
 * La clave del login de lectura la da la preparación global (el rol es del clúster).
 */

const base = inject("baseDePruebas");
const claveDeLectura = inject("claveDeLectura");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const LECTURA = "pedernal_plataforma_lectura";
const MINUTO = 60_000;
const AHORA_EN_S = () => Math.floor(Date.now() / 1000);

describe.skipIf(base === null || claveDeLectura === null)(
  "H-5a: la consola con el login de solo lectura",
  () => {
    usarFechaQuietaDeTotp();
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let proveedor: ProveedorLocal;
    let urlDeLectura: string;
    let deLectura: PlataformaDePrueba;

    beforeAll(async () => {
      if (base === null || claveDeLectura === null) return;
      vi.stubEnv("NODE_ENV", "production");
      proveedor = await levantarProveedorLocal();
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      const u = new URL(propia.base.dueno);
      u.username = LECTURA;
      u.password = claveDeLectura;
      urlDeLectura = u.toString();
      await crearEmpresaActiva(crearEntornoDePrueba(propia.base));
      deLectura = armarPlataformaDePrueba(propia.base, proveedor, {
        urlDePlataforma: urlDeLectura,
        rolDeSesion: LECTURA,
      });
    });
    afterAll(async () => {
      if (base === null || claveDeLectura === null) return;
      expect(proveedor.intentosExternos(), "nada salió a internet").toEqual([]);
      await deLectura.cerrar();
      await dueno.end();
      await propia.destruir();
      await proveedor.cerrar();
      vi.unstubAllEnvs();
    });

    const entornoDe = (cadena: string) => ({
      PEDERNAL_DB_PLATAFORMA: cadena,
      PEDERNAL_CLAVE_CONTEXTO: `${base?.clave.kid}:${base?.clave.secreto.toString("hex")}`,
      PEDERNAL_SECRETO_INVITACIONES: "ab".repeat(32),
    });

    it("la puerta de la consola armada con la cadena de lectura lee lo mismo que con la de escritura, y buscarAdmin encuentra al administrador", async () => {
      const deEscritura = armarPlataforma({ fuente: () => entornoDe(propia.base.plataforma) });
      const conLectura = armarPlataforma({ fuente: () => entornoDe(urlDeLectura) });
      try {
        const contexto = plataformaEn(new Date());
        const esperado = await deEscritura
          .consultasDePlataforma()
          .listarEmpresas(contexto, { limite: 100 });
        const obtenido = await conLectura
          .consultasDePlataforma()
          .listarEmpresas(contexto, { limite: 100 });
        expect(JSON.stringify(esperado)).toContain("razon");
        expect(obtenido).toEqual(esperado);
        const admin = await conLectura.buscarAdmin(EMAIL_DE_ADMIN_DE_PRUEBA, new Date());
        expect(admin).not.toBeNull();
      } finally {
        await deEscritura.cerrar();
        await conLectura.cerrar();
      }
    });

    it("un token firmado para un login no sirve en la sesión del otro: cero filas, en los dos sentidos", async () => {
      const contexto: Contexto = {
        tipo: "PLATAFORMA",
        actor: { tipo: "ADMIN", id: adminPlataformaId(ADMIN_DE_PRUEBA) },
        ahora: new Date(),
      };
      const contar = async (url: string, token: string) => {
        const c = new pg.Client({ connectionString: url });
        await c.connect();
        try {
          await c.query("begin");
          await c.query("select set_config('app.ctx', $1, true)", [token]);
          const r = await c.query<{ n: number }>("select count(*)::int as n from empresa");
          return r.rows[0]?.n;
        } finally {
          await c.query("rollback");
          await c.end();
        }
      };
      const deLecturaFirmado = firmarContexto(base!.clave, contexto, AHORA_EN_S(), LECTURA);
      const deEscrituraFirmado = firmarContexto(base!.clave, contexto, AHORA_EN_S());
      expect(await contar(urlDeLectura, deLecturaFirmado)).toBeGreaterThan(0);
      expect(await contar(propia.base.plataforma, deEscrituraFirmado)).toBeGreaterThan(0);
      expect(await contar(propia.base.plataforma, deLecturaFirmado)).toBe(0);
      expect(await contar(urlDeLectura, deEscrituraFirmado)).toBe(0);
    });

    describe("el segundo factor con la consola armada con el rol de lectura", () => {
      const pedir = (n: Navegador, ruta: string, cuerpo: unknown) =>
        n.pedir(deLectura.autenticacion, HOST, "POST", ruta, { cuerpo });
      const malo = (n: Navegador) =>
        otroNavegadorConLaSesion(n, HOST).pedir(
          deLectura.autenticacion,
          HOST,
          "POST",
          "/api/auth/two-factor/verify-totp",
          { cuerpo: { code: "000000" } },
        );
      const usuarioId = async (admin: AdminDePrueba) =>
        (
          await dueno.query<{ id: string }>(
            `select id from autenticacion."user" where email = $1`,
            [admin.email],
          )
        ).rows[0]?.id as string;
      const fallos = async (admin: AdminDePrueba) =>
        Number(
          (
            await dueno.query<{ n: string }>(
              `select count(*) as n from autenticacion.intento_segundo_factor where usuario_id = $1`,
              [await usuarioId(admin)],
            )
          ).rows[0]?.n,
        );
      const constanciasDeBloqueo = async (admin: AdminDePrueba) =>
        (
          await dueno.query(
            `select 1 from auditoria_plataforma where accion = 'SEGUNDO_FACTOR_BLOQUEADO' and entidad_id = $1`,
            [admin.adminId],
          )
        ).rowCount;

      /** Un administrador con el TOTP ya enrolado y una sesión nueva sin segundo factor, TODO por la consola con el rol de lectura. */
      async function enroladoYConSesionNueva() {
        const admin = await altaDeAdmin(dueno);
        const primero = new Navegador();
        const r = await primero.ingresarConGoogle(deLectura.autenticacion, HOST, proveedor, admin);
        expect(r.ubicacion).toBe("/");
        const alta = (await pedir(primero, "/api/auth/two-factor/enable", {})).json() as {
          secreto: string;
        };
        const verificado = await pedir(primero, "/api/auth/two-factor/verify-totp", {
          code: codigoDeLaAplicacion(alta.secreto),
        });
        expect(verificado.estado).toBe(200);
        const nuevo = new Navegador();
        await nuevo.ingresarConGoogle(deLectura.autenticacion, HOST, proveedor, admin);
        return { admin, alta, nuevo };
      }

      it("con el rol de lectura la constancia del bloqueo NO se puede escribir, y aun así N fallos bloquean al intento N+1 y el bloqueo dura hasta su vencimiento", async () => {
        const { admin, alta, nuevo } = await enroladoYConSesionNueva();
        const N = POLITICA_DE_INTENTOS.maximo;

        // La escritura de la constancia FALLA con el rol de lectura (no se le da INSERT): lo comprueba la base, no un supuesto.
        const c = new pg.Client({ connectionString: urlDeLectura });
        await c.connect();
        try {
          await c.query("begin");
          await c.query("set transaction read write");
          await expect(
            c.query(
              `insert into auditoria_plataforma (actor, accion, entidad, entidad_id) values ('sistema', 'SEGUNDO_FACTOR_BLOQUEADO', 'admin', $1)`,
              [admin.adminId],
            ),
          ).rejects.toMatchObject({ code: "42501" });
        } finally {
          await c.query("rollback");
          await c.end();
        }

        for (let i = 1; i <= N; i++) {
          const r = await malo(nuevo);
          expect(r.estado, `fallo ${i}`).toBe(401);
        }
        // El intento N+1 está bloqueado...
        const bloqueado = await malo(nuevo);
        expect(bloqueado.estado).toBe(429);
        expect((bloqueado.json() as { codigo: string }).codigo).toBe("demasiados_intentos");
        // ...aunque la constancia no se haya escrito (y el motivo quedó en el registro del servidor, sin datos sensibles).
        expect(await constanciasDeBloqueo(admin)).toBe(0);
        const registro = deLectura.registros.join("\n");
        expect(registro).toContain("no se pudo auditar el bloqueo del segundo factor");
        expect(registro).not.toContain(admin.email);
        expect(registro).not.toContain("000000");
        // El bloqueo vive en la tabla de intentos de la librería: N filas del usuario, y los pedidos bloqueados no suman.
        expect(await fallos(admin)).toBe(N);

        // Durante el bloqueo ni el código correcto entra.
        const correcto = await pedir(
          otroNavegadorConLaSesion(nuevo, HOST),
          "/api/auth/two-factor/verify-totp",
          { code: codigoDeLaAplicacion(alta.secreto, new Date(), 1) },
        );
        expect(correcto.estado).toBe(429);

        // Dura hasta su vencimiento: a los 14 minutos sigue bloqueado; a los 16 se libera y un acierto entra.
        const id = await usuarioId(admin);
        await dueno.query(
          `update autenticacion.intento_segundo_factor set fallo_en = fallo_en - interval '14 minutes' where usuario_id = $1`,
          [id],
        );
        expect((await malo(nuevo)).estado).toBe(429);
        await dueno.query(
          `update autenticacion.intento_segundo_factor set fallo_en = fallo_en - interval '2 minutes' where usuario_id = $1`,
          [id],
        );
        const entra = await pedir(
          otroNavegadorConLaSesion(nuevo, HOST),
          "/api/auth/two-factor/verify-totp",
          { code: codigoDeLaAplicacion(alta.secreto, new Date(), 1) },
        );
        expect(entra.estado).toBe(200);
        expect(POLITICA_DE_INTENTOS.bloqueoEnMs).toBe(15 * MINUTO);
      });
    });
  },
);
