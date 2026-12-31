import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { ok } from "../../src/primitivas/resultado/resultado";
import {
  NOMBRES_RESERVADOS_DE_DIRECCION,
  tieneFormaDeNombreDeDireccion,
} from "../../src/primitivas/texto/nombre-de-direccion-de-carta";
import {
  REDES_DE_CARTA,
  redDeCartaDesdeTexto,
  type RedDeCarta,
} from "../../src/primitivas/texto/redes-de-la-vidriera";
import { deLaEmpresa, deLaMarca } from "../utilidades/alcance-del-host";
import { cartaDeBase, cuentaDeImagenDeBase } from "./carta-publica-apoyo";
import { MARCA_DEL_HOST, adaptadorReal, montarEnsayo } from "./carta-publica-lectura-apoyo";
import { montarCatalogo, valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";
import { agotadaEnElResultado, perdedorAceptable, repetirSiAgotada } from "./concurrencia-apoyo";
import { crearBaseAparte } from "./entorno";
import type { BaseDePruebas } from "./global";
import { sufijoUnico } from "./unicos";
import { crearMarca, crearMundoDeMarca, marcaPrincipal } from "./marcas-apoyo";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * 0123 (nombre de la dirección), 0124 (portada) y 0125 (redes) de la carta contra una base real y por los casos de uso de verdad: el espejo de las reglas con el código, los permisos por columna, el disparador
 * de la marca, la unicidad por marca, el guardado (validación, auditoría, idempotencia, concurrencia, permiso), la lectura pública por nombre (aislamiento entre marcas y empresas) y las reversiones.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const CARPETA = join(import.meta.dirname, "../../migraciones");
const REVERSION = (archivo: string) => join(CARPETA, "reversiones", archivo);

const PORTADA = {
  proveedor: "CLOUDINARY",
  cuenta: "mi-cuenta_1",
  idPublico: "portadas/casa-central",
  version: "1731700001",
  extension: "jpg",
} as const;
const REDES = {
  instagram: "https://www.instagram.com/mi.hotel",
  whatsapp: "542991234567",
  ubicacion: "https://maps.app.goo.gl/AbCd1234",
  facebook: "https://www.facebook.com/mi.hotel",
} as const;
const SIN_REDES = { instagram: null, whatsapp: null, ubicacion: null, facebook: null } as const;

describe.skipIf(base === null)(
  "nombre de la dirección, portada y redes de la carta (0123 a 0125)",
  () => {
    let c: Awaited<ReturnType<typeof montarCatalogo>>;
    beforeAll(async () => {
      if (base !== null) c = await montarCatalogo(base);
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const sql = async (texto: string, p: unknown[] = []): Promise<Record<string, unknown>[]> =>
      (await c.dueno.query<Record<string, unknown>>(texto, p)).rows;
    const nueva = (e: EscenarioDeCatalogo, extra: Record<string, unknown> = {}) => ({
      id: randomUUID(),
      sucursalId: e.sucursal,
      nombre: "Parador El Ensayo",
      estado: "FUERA_DE_LINEA" as const,
      ...extra,
    });
    const nombreAlAzar = () => `n${sufijoUnico()}`;
    const fila = async (id: string) =>
      (
        await sql(
          `select nombre_de_direccion, marca_id::text as marca_id, portada_cuenta, portada_id_publico, red_instagram, red_whatsapp, red_ubicacion, red_facebook, version::text as version
           from vidriera_publica where id = $1`,
          [id],
        )
      )[0];

    describe("el espejo con el código", () => {
      it("nombre_de_direccion_valido coincide con la forma y los reservados del código, caso por caso", async () => {
        const casos = [
          "abc",
          "mi-hotel",
          "ab",
          "",
          "x".repeat(21),
          "x".repeat(22),
          "-abc",
          "abc-",
          "ab--cd",
          "Mi-Hotel",
          "mi hotel",
          "mi_hotel",
          "mi.hotel",
          "hotél",
          "abc\n",
          "a1b",
          "404",
          "404a",
          ...NOMBRES_RESERVADOS_DE_DIRECCION,
          "portales",
          "s",
          "_next",
          "favicon.ico",
          "aGD6JLL9SFT82W9bSN1byw",
        ];
        for (const t of casos) {
          const esperado =
            tieneFormaDeNombreDeDireccion(t) && !NOMBRES_RESERVADOS_DE_DIRECCION.includes(t);
          const [r] = await sql("select nombre_de_direccion_valido($1) as ok", [t]);
          expect(r?.ok, JSON.stringify(t)).toBe(esperado);
        }
        expect((await sql("select nombre_de_direccion_valido(null) as ok"))[0]?.ok).toBe(false);
      });

      it("la lista de reservados de la base es EXACTAMENTE la del código (ni una más ni una menos)", async () => {
        const [r] = await sql(
          "select pg_get_functiondef('nombre_de_direccion_valido(text)'::regprocedure) as def",
        );
        // La base guarda el texto de la función tal cual se escribió: `NOT IN ('portal', 'api', …)`.
        const lista = /NOT IN \(([^)]*)\)/.exec(String(r?.def));
        const enLaBase = (lista?.[1] ?? "").split(",").map((n) => n.trim().replaceAll("'", ""));
        expect(enLaBase.sort()).toEqual([...NOMBRES_RESERVADOS_DE_DIRECCION].sort());
      });

      it("red_de_carta_valida coincide con redDeCartaDesdeTexto en cada red, caso por caso (el código normaliza el WhatsApp antes: acá se compara con el valor ya normalizado)", async () => {
        const casos: Record<RedDeCarta, string[]> = {
          INSTAGRAM: [
            "https://instagram.com/mi.hotel",
            "https://www.instagram.com/mi_hotel/",
            "https://www.instagram.com/mi-hotel?igsh=abc123",
            "http://instagram.com/mi",
            "https://instagram.com.malo.com/mi",
            "https://user@instagram.com/mi",
            "https://instagram.com:8080/mi",
            "https://instagram.com/mi#frag",
            "https://instagram.com/",
            "https://instagram.com/mi/otro",
            `https://instagram.com/mi?${"a".repeat(100)}`,
            `https://instagram.com/mi?${"a".repeat(101)}`,
            "https://instagram.com/mi\n",
            "",
          ],
          FACEBOOK: [
            "https://www.facebook.com/mi.hotel",
            "https://m.facebook.com/mi-hotel/",
            "https://fb.com/mi.hotel",
            "https://facebook.com/profile.php?id=100012345",
            "https://facebook.com.evil.com/mi",
            "https://web.facebook.com/mi",
            "https://facebook.com/",
            "http://facebook.com/mi",
          ],
          UBICACION: [
            "https://maps.app.goo.gl/AbCd1234",
            "https://maps.app.goo.gl/ab",
            "https://goo.gl/maps/AbCd1234",
            "https://www.google.com/maps/place/Hotel/@-38.95,-68.06,17z",
            "https://google.com/maps?q=Neuquen",
            "https://google.com/maps",
            "https://www.google.com/mapsx@evil",
            "https://maps.google.com/?q=-38.95,-68.06",
            "https://maps.google.com.evil.com/x",
            "https://www.google.com/search?q=x",
            `https://www.google.com/maps/${"a".repeat(255)}`,
            `https://www.google.com/maps/${"a".repeat(256)}`,
            "https://maps.google.com/ q",
          ],
          WHATSAPP: [
            "5492991234567",
            "12345678",
            "1234567",
            "1".repeat(15),
            "1".repeat(16),
            "+5492991234567",
            "54 9 299",
            "https://wa.me/5492991234567",
            "123456７8",
            "",
          ],
        };
        for (const red of REDES_DE_CARTA) {
          for (const t of casos[red]) {
            const enElCodigo = redDeCartaDesdeTexto(red, t);
            // La normalización del código (recortar espacios, quitar separadores del teléfono) no existe en la base: se compara sólo cuando el código acepta el texto TAL CUAL.
            const esperado = enElCodigo.ok && enElCodigo.valor === t;
            const [r] = await sql("select red_de_carta_valida($1, $2) as ok", [red, t]);
            expect(r?.ok, `${red} ${JSON.stringify(t)}`).toBe(esperado);
          }
        }
        expect((await sql("select red_de_carta_valida('INSTAGRAM', null) as ok"))[0]?.ok).toBe(
          false,
        );
        expect((await sql("select red_de_carta_valida('OTRA', 'x') as ok"))[0]?.ok).toBe(false);
      });
    });

    describe("la base: restricciones, marca y unicidad por marca", () => {
      it("el disparador fija `marca_id` desde la empresa SIEMPRE, mande lo que mande quien escribe (alta y cambio), y nada la puede escribir a mano", async () => {
        const principal = await marcaPrincipal(c.dueno);
        const otra = await crearMarca(c.dueno);
        const mundo = await crearMundoDeMarca(c.dueno, { marca: principal });
        const id = randomUUID();
        await sql(
          `insert into vidriera_publica (id, empresa_id, sucursal_id, codigo, nombre, estado, marca_id) values ($1, $2, $3, $4, 'Casa', 'EN_LINEA', $5)`,
          [id, mundo.empresa, mundo.sucursal, `c${randomUUID().replaceAll("-", "")}`, otra],
        );
        expect((await fila(id))?.marca_id).toBe(principal);
        await sql("update vidriera_publica set marca_id = $2 where id = $1", [id, otra]);
        expect((await fila(id))?.marca_id).toBe(principal);
        // Con nombre, la marca es la de la empresa; una carta sin marca no puede tener nombre (la restricción lo cubre aun si el disparador faltara).
        await sql("update vidriera_publica set nombre_de_direccion = 'mi-casa' where id = $1", [
          id,
        ]);
        expect(await fila(id)).toMatchObject({
          nombre_de_direccion: "mi-casa",
          marca_id: principal,
        });
        const defs = await sql(
          `select conname from pg_constraint where conrelid = 'vidriera_publica'::regclass and conname = 'vidriera_publica_nombre_con_marca_ck'`,
        );
        expect(defs).toHaveLength(1);
      });

      it("el nombre es ÚNICO por marca (dos empresas de la misma marca no lo comparten) y se puede repetir en otra marca", async () => {
        const principal = await marcaPrincipal(c.dueno);
        const otra = await crearMarca(c.dueno);
        const nombre = nombreAlAzar();
        const una = await crearMundoDeMarca(c.dueno, { marca: principal });
        const dos = await crearMundoDeMarca(c.dueno, { marca: principal });
        const ajena = await crearMundoDeMarca(c.dueno, { marca: otra });
        const cartaUna = await cartaDeBase(c.dueno, una.empresa, una.sucursal);
        const cartaDos = await cartaDeBase(c.dueno, dos.empresa, dos.sucursal);
        const cartaAjena = await cartaDeBase(c.dueno, ajena.empresa, ajena.sucursal);
        await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
          cartaUna.id,
          nombre,
        ]);
        await expect(
          c.dueno.query("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
            cartaDos.id,
            nombre,
          ]),
        ).rejects.toMatchObject({
          code: "23505",
          constraint: "vidriera_publica_nombre_de_direccion_uk",
        });
        await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
          cartaAjena.id,
          nombre,
        ]);
        // Quitar el nombre libera la dirección.
        await sql("update vidriera_publica set nombre_de_direccion = null where id = $1", [
          cartaUna.id,
        ]);
        await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
          cartaDos.id,
          nombre,
        ]);
        expect((await fila(cartaDos.id))?.nombre_de_direccion).toBe(nombre);
      });

      it("la base rechaza un nombre inválido, una portada a medias y una red mal escrita (aunque se salteen el código)", async () => {
        const mundo = await crearMundoDeMarca(c.dueno, { marca: await marcaPrincipal(c.dueno) });
        const { id } = await cartaDeBase(c.dueno, mundo.empresa, mundo.sucursal);
        const malos: [string, unknown[], string][] = [
          ["nombre_de_direccion = $2", ["Portal"], "vidriera_publica_nombre_de_direccion_ck"],
          ["nombre_de_direccion = $2", ["portal"], "vidriera_publica_nombre_de_direccion_ck"],
          ["nombre_de_direccion = $2", ["ab"], "vidriera_publica_nombre_de_direccion_ck"],
          ["nombre_de_direccion = $2", ["x".repeat(22)], "vidriera_publica_nombre_de_direccion_ck"],
          ["nombre_de_direccion = $2", ["mi_hotel"], "vidriera_publica_nombre_de_direccion_ck"],
          ["portada_proveedor = $2", ["CLOUDINARY"], "vidriera_publica_portada_ck"],
          // Con sólo la cuenta, el disparador de las cuentas declaradas frena antes que la restricción de las cinco partes.
          ["portada_cuenta = $2", ["mi-cuenta_1"], "vidriera_publica_portada_cuenta_declarada"],
          ["red_instagram = $2", ["https://evil.com/mi"], "vidriera_publica_red_instagram_ck"],
          ["red_whatsapp = $2", ["+54 299"], "vidriera_publica_red_whatsapp_ck"],
          [
            "red_ubicacion = $2",
            ["https://google.com.evil.com/maps"],
            "vidriera_publica_red_ubicacion_ck",
          ],
          ["red_facebook = $2", ["http://facebook.com/mi"], "vidriera_publica_red_facebook_ck"],
        ];
        for (const [asignacion, valores, restriccion] of malos)
          await expect(
            c.dueno.query(`update vidriera_publica set ${asignacion} where id = $1`, [
              id,
              ...valores,
            ]),
            asignacion + JSON.stringify(valores),
          ).rejects.toMatchObject({ code: "23514", constraint: restriccion });
        // Lo bueno entra.
        await sql(
          `update vidriera_publica set red_instagram = $2, red_whatsapp = $3, red_ubicacion = $4, red_facebook = $5 where id = $1`,
          [id, REDES.instagram, REDES.whatsapp, REDES.ubicacion, REDES.facebook],
        );
        expect(await fila(id)).toMatchObject({ red_whatsapp: REDES.whatsapp });
      });
    });

    describe("el guardado (rol real de la aplicación)", () => {
      const declarar = (e: EscenarioDeCatalogo, cuenta: string) =>
        cuentaDeImagenDeBase(c.dueno, e.empresa, e.personaDelGerente, cuenta);

      it("guarda nombre, portada y redes; audita el antes y el después; repetir lo mismo no escribe ni audita (idempotencia)", async () => {
        const e = await c.escenario();
        await declarar(e, PORTADA.cuenta);
        const nombre = nombreAlAzar();
        const pedido = nueva(e, { nombreDeDireccion: nombre, portada: PORTADA, redes: REDES });
        const primera = valorDe(await c.casos.guardarCartaPublica(e.gerente, pedido));
        expect(primera).toMatchObject({ version: 1, yaExistia: false });
        expect(await fila(pedido.id)).toMatchObject({
          nombre_de_direccion: nombre,
          portada_cuenta: PORTADA.cuenta,
          portada_id_publico: PORTADA.idPublico,
          red_instagram: REDES.instagram,
          red_whatsapp: REDES.whatsapp,
          red_ubicacion: REDES.ubicacion,
          red_facebook: REDES.facebook,
        });
        // El mismo pedido otra vez (clic doble, reintento): lo ya guardado, sin otra auditoría.
        expect(valorDe(await c.casos.guardarCartaPublica(e.gerente, pedido))).toEqual({
          ...primera,
          yaExistia: true,
        });
        expect((await c.auditoria(e.empresa, "CARTA_PUBLICA_CREADA")).length).toBe(1);
        // Editar sólo una red: versión nueva y la auditoría con el antes y el después.
        const editada = valorDe(
          await c.casos.guardarCartaPublica(e.gerente, {
            ...pedido,
            redes: { ...REDES, instagram: "https://www.instagram.com/otro" },
            versionEsperada: 1,
          }),
        );
        expect(editada).toMatchObject({ version: 2, yaExistia: false });
        const [auditada] = await c.auditoria(e.empresa, "CARTA_PUBLICA_EDITADA");
        expect(auditada).toMatchObject({
          antes: { nombreDeDireccion: nombre, redes: REDES, portada: PORTADA },
          despues: {
            nombreDeDireccion: nombre,
            redes: { ...REDES, instagram: "https://www.instagram.com/otro" },
            portada: PORTADA,
          },
        });
        // La misma edición con la versión vieja (otra pestaña): no pisa nada.
        expect(
          await c.casos.guardarCartaPublica(e.gerente, {
            ...pedido,
            redes: { ...REDES, instagram: "https://www.instagram.com/tercero" },
            versionEsperada: 1,
          }),
        ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
        expect((await fila(pedido.id))?.red_instagram).toBe("https://www.instagram.com/otro");
      });

      it("una portada con una cuenta que la empresa no declaró la anota sola (como el logo); en una cuenta retirada se rechaza; y la base lo repite aunque el servidor se olvide", async () => {
        const e = await c.escenario();
        const pedido = nueva(e, { portada: PORTADA });
        const creada = valorDe(await c.casos.guardarCartaPublica(e.gerente, pedido));
        const cuentas = await sql(
          "select cuenta, estado from cuenta_de_imagen_declarada where empresa_id = $1",
          [e.empresa],
        );
        expect(cuentas).toEqual([{ cuenta: PORTADA.cuenta, estado: "ACTIVA" }]);
        // El repositorio solo (sin el caso de uso): una cuenta fantasma la frena la base.
        const directo = await c.entorno.ejecutar({ contexto: e.gerente }, async (tx) =>
          ok(
            await tx.cartasPublicas.actualizar(e.empresaId, creada.cartaId, creada.version, {
              nombre: "Parador El Ensayo",
              rubro: null,
              lugar: null,
              mensajeDePortada: null,
              estado: "FUERA_DE_LINEA",
              modelo: "LISTA",
              cara: null,
              colorPropio: null,
              logo: null,
              nombreDeDireccion: null,
              portada: { ...PORTADA, cuenta: "fantasma" },
              redes: SIN_REDES,
            }),
          ),
        );
        expect(directo).toMatchObject({
          ok: false,
          error: { tipo: "Check", restriccion: "vidriera_publica_portada_cuenta_declarada" },
        });
        expect((await fila(creada.cartaId))?.portada_cuenta).toBe(PORTADA.cuenta);
      });

      it("lo inválido se rechaza sin escribir ni auditar: nombre, portada y cada red", async () => {
        const e = await c.escenario();
        const rechazos: [Record<string, unknown>, string][] = [
          [{ nombreDeDireccion: "Portal" }, "NOMBRE_DE_DIRECCION_INVALIDO"],
          [{ nombreDeDireccion: "portal" }, "NOMBRE_DE_DIRECCION_INVALIDO"],
          [{ nombreDeDireccion: "ab" }, "NOMBRE_DE_DIRECCION_INVALIDO"],
          [{ nombreDeDireccion: "mi hotel" }, "NOMBRE_DE_DIRECCION_INVALIDO"],
          [{ portada: { ...PORTADA, proveedor: "OTRO" } }, "PORTADA_DE_CARTA_INVALIDA"],
          [{ portada: { ...PORTADA, extension: "svg" } }, "PORTADA_DE_CARTA_INVALIDA"],
          [
            { portada: "https://res.cloudinary.com/c/image/upload/v1/i.png" },
            "PORTADA_DE_CARTA_INVALIDA",
          ],
          [{ redes: { instagram: "https://evil.com/mi" } }, "RED_DE_CARTA_INVALIDA"],
          [{ redes: { whatsapp: "123" } }, "RED_DE_CARTA_INVALIDA"],
          [{ redes: { ubicacion: "https://www.google.com/search?q=x" } }, "RED_DE_CARTA_INVALIDA"],
          [{ redes: { facebook: "http://facebook.com/mi" } }, "RED_DE_CARTA_INVALIDA"],
        ];
        for (const [extra, error] of rechazos)
          expect(
            await c.casos.guardarCartaPublica(e.gerente, nueva(e, extra)),
            JSON.stringify(extra),
          ).toEqual({ ok: false, error });
        expect(
          (await sql("select 1 from vidriera_publica where empresa_id = $1", [e.empresa])).length,
        ).toBe(0);
        expect((await c.auditoria(e.empresa, "CARTA_PUBLICA_CREADA")).length).toBe(0);
      });

      it("sin el permiso de editar (operador) nada de esto se guarda", async () => {
        const e = await c.escenario();
        const pedido = nueva(e, { nombreDeDireccion: nombreAlAzar(), redes: REDES });
        expect((await c.casos.guardarCartaPublica(e.operador, pedido)).ok).toBe(false);
        expect(
          (await sql("select 1 from vidriera_publica where id = $1", [pedido.id])).length,
        ).toBe(0);
      });

      it("un nombre que ya tiene OTRA empresa de la misma marca se rechaza y no escribe nada; liberado, se puede tomar", async () => {
        const a = await c.escenario();
        const b = await c.escenario();
        const nombre = nombreAlAzar();
        const de_a = nueva(a, { nombreDeDireccion: nombre });
        valorDe(await c.casos.guardarCartaPublica(a.gerente, de_a));
        const de_b = nueva(b, { nombreDeDireccion: nombre });
        expect(await c.casos.guardarCartaPublica(b.gerente, de_b)).toEqual({
          ok: false,
          error: "NOMBRE_DE_DIRECCION_EN_USO",
        });
        expect((await sql("select 1 from vidriera_publica where id = $1", [de_b.id])).length).toBe(
          0,
        );
        expect((await c.auditoria(b.empresa, "CARTA_PUBLICA_CREADA")).length).toBe(0);
        valorDe(
          await c.casos.guardarCartaPublica(a.gerente, {
            ...de_a,
            nombreDeDireccion: null,
            versionEsperada: 1,
          }),
        );
        valorDe(await c.casos.guardarCartaPublica(b.gerente, de_b));
        expect((await fila(de_b.id))?.nombre_de_direccion).toBe(nombre);
      });

      it("concurrencia: dos empresas piden el MISMO nombre a la vez: una lo recibe y la otra NOMBRE_DE_DIRECCION_EN_USO; nunca las dos", async () => {
        const firme = <R extends { readonly ok: boolean }>(trabajo: () => Promise<R>) =>
          repetirSiAgotada(trabajo, { esAgotada: (r) => agotadaEnElResultado(r as never) });
        for (let ronda = 0; ronda < 6; ronda++) {
          const a = await c.escenario();
          const b = await c.escenario();
          const nombre = nombreAlAzar();
          const pa = nueva(a, { nombreDeDireccion: nombre });
          const pb = nueva(b, { nombreDeDireccion: nombre });
          c.armarBarrera(2);
          let resultados;
          try {
            resultados = await Promise.all([
              firme(() => c.casos.guardarCartaPublica(a.gerente, pa)),
              firme(() => c.casos.guardarCartaPublica(b.gerente, pb)),
            ]);
          } finally {
            c.soltarBarrera();
          }
          perdedorAceptable(resultados, {
            esperados: ["NOMBRE_DE_DIRECCION_EN_USO"],
            contexto: `ronda ${ronda}`,
          });
          expect(
            resultados.filter((r) => r.ok),
            `ronda ${ronda}`,
          ).toHaveLength(1);
          const dueños = await sql(
            "select count(*)::int as n from vidriera_publica where nombre_de_direccion = $1",
            [nombre],
          );
          expect(dueños[0]?.n, `ronda ${ronda}`).toBe(1);
        }
      });

      it("concurrencia: el MISMO alta dos veces a la vez deja UNA carta con su nombre (idempotencia por id)", async () => {
        const firme = <R extends { readonly ok: boolean }>(trabajo: () => Promise<R>) =>
          repetirSiAgotada(trabajo, { esAgotada: (r) => agotadaEnElResultado(r as never) });
        const e = await c.escenario();
        const pedido = nueva(e, { nombreDeDireccion: nombreAlAzar(), redes: REDES });
        const resultados = await Promise.all([
          firme(() => c.casos.guardarCartaPublica(e.gerente, pedido)),
          firme(() => c.casos.guardarCartaPublica(e.gerente, pedido)),
        ]);
        expect(resultados.every((r) => r.ok)).toBe(true);
        expect(resultados.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
        expect((await c.auditoria(e.empresa, "CARTA_PUBLICA_CREADA")).length).toBe(1);
      });
    });

    describe("la lectura pública (rol real)", () => {
      it("por nombre: la carta EN LÍNEA de la marca del host, y nada más (otra marca, empresa distinta del host dedicado, fuera de línea, sin nombre, malformado)", async () => {
        const en = await montarEnsayo(c);
        const { vidriera, publicas } = adaptadorReal(c);
        try {
          const nombre = nombreAlAzar();
          await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
            en.carta1.id,
            nombre,
          ]);
          const principal = await marcaPrincipal(c.dueno);
          expect(principal).toBe(MARCA_DEL_HOST);
          // Host de la marca: la encuentra; el nombre no distingue mayúsculas porque ni siquiera se busca (no tiene la forma).
          expect(await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), nombre)).toBe(
            en.carta1.codigo,
          );
          expect(
            await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), nombre.toUpperCase()),
          ).toBeNull();
          // Host dedicado a ESA empresa: la encuentra; dedicado a OTRA empresa de la marca: no.
          expect(
            await vidriera.codigoDeLaDireccion(deLaEmpresa(MARCA_DEL_HOST, en.e.empresa), nombre),
          ).toBe(en.carta1.codigo);
          const otra = await crearMundoDeMarca(c.dueno, { marca: principal });
          expect(
            await vidriera.codigoDeLaDireccion(deLaEmpresa(MARCA_DEL_HOST, otra.empresa), nombre),
          ).toBeNull();
          // Host de OTRA marca: no (ni siquiera sabe que existe).
          const marcaAjena = await crearMarca(c.dueno);
          expect(await vidriera.codigoDeLaDireccion(deLaMarca(marcaAjena), nombre)).toBeNull();
          expect(
            await vidriera.codigoDeLaDireccion(deLaEmpresa(marcaAjena, en.e.empresa), nombre),
          ).toBeNull();
          // Un nombre que no existe, el de otra carta sin nombre, y lo que no tiene la forma de un nombre.
          expect(
            await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), "no-existe"),
          ).toBeNull();
          for (const malo of [
            "",
            "ab",
            "-x-",
            "x".repeat(22),
            "mi hotel",
            "'; drop table vidriera_publica; --",
            en.carta1.codigo,
          ])
            expect(
              await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), malo),
              JSON.stringify(malo),
            ).toBeNull();
          // Fuera de línea: la misma respuesta que un nombre inexistente.
          await sql("update vidriera_publica set estado = 'FUERA_DE_LINEA' where id = $1", [
            en.carta1.id,
          ]);
          expect(await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), nombre)).toBeNull();
          await sql("update vidriera_publica set estado = 'EN_LINEA' where id = $1", [
            en.carta1.id,
          ]);
          expect(await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), nombre)).toBe(
            en.carta1.codigo,
          );
          // Quitado el nombre, deja de resolverse (y el código sigue andando).
          await sql("update vidriera_publica set nombre_de_direccion = null where id = $1", [
            en.carta1.id,
          ]);
          expect(await vidriera.codigoDeLaDireccion(deLaMarca(MARCA_DEL_HOST), nombre)).toBeNull();
          expect(
            (await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), en.carta1.codigo))?.codigo,
          ).toBe(en.carta1.codigo);
        } finally {
          await publicas.cerrar();
        }
      });

      it("DEC-CAT-052: la lectura por código trae el nombre de dirección VIGENTE (reemplazado o quitado, el de ahora) y solo por la puerta que sirve la carta", async () => {
        const en = await montarEnsayo(c);
        const { vidriera, publicas } = adaptadorReal(c);
        try {
          const leer = async (host = deLaMarca(MARCA_DEL_HOST)) =>
            await vidriera.porCodigo(host, en.carta1.codigo);
          expect((await leer())?.nombreDeDireccion).toBeNull();
          const primero = nombreAlAzar();
          await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
            en.carta1.id,
            primero,
          ]);
          expect((await leer())?.nombreDeDireccion).toBe(primero);
          // Reemplazado: el de ahora.
          const segundo = nombreAlAzar();
          await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
            en.carta1.id,
            segundo,
          ]);
          expect((await leer())?.nombreDeDireccion).toBe(segundo);
          // Violación inyectada: por el host dedicado de OTRA empresa o de otra marca no se lee la carta, así que su nombre tampoco sale.
          const otra = await crearMundoDeMarca(c.dueno, { marca: MARCA_DEL_HOST });
          expect(await leer(deLaEmpresa(MARCA_DEL_HOST, otra.empresa))).toBeNull();
          expect(await leer(deLaMarca(await crearMarca(c.dueno)))).toBeNull();
          // Quitado: vuelve a null (y la carta sigue andando por código).
          await sql("update vidriera_publica set nombre_de_direccion = null where id = $1", [
            en.carta1.id,
          ]);
          const sinNombre = await leer();
          expect(sinNombre?.codigo).toBe(en.carta1.codigo);
          expect(sinNombre?.nombreDeDireccion).toBeNull();
        } finally {
          await publicas.cerrar();
        }
      });

      it("el rol público sin las variables no ve ninguna carta por nombre (cierra), y sus variables no quedan puestas para la siguiente transacción", async () => {
        const en = await montarEnsayo(c);
        await sql("update vidriera_publica set nombre_de_direccion = $2 where id = $1", [
          en.carta1.id,
          nombreAlAzar(),
        ]);
        const publico = new pg.Client({ connectionString: c.propia.base.publico });
        await publico.connect();
        try {
          await publico.query("begin read only");
          expect((await publico.query("select id from vidriera_publica")).rowCount).toBe(0);
          // Con el nombre pero sin la marca (o con una marca que no es): nada.
          await publico.query("select set_config('app.nombre_de_carta', 'cualquiera', true)");
          expect((await publico.query("select id from vidriera_publica")).rowCount).toBe(0);
          await publico.query("select set_config('app.marca_del_host', $1, true)", [randomUUID()]);
          expect((await publico.query("select id from vidriera_publica")).rowCount).toBe(0);
          await publico.query("commit");
          // La misma conexión, otra transacción: las variables locales no sobrevivieron.
          await publico.query("begin read only");
          expect(
            (
              await publico.query<{ v: string }>(
                "select current_setting('app.nombre_de_carta', true) as v",
              )
            ).rows[0]?.v ?? "",
          ).toBe("");
          await publico.query("commit");
        } finally {
          await publico.end();
        }
      });

      it("la carta pública lleva la portada (sólo si su cuenta está activa) y las redes tal como están guardadas", async () => {
        const en = await montarEnsayo(c);
        const { vidriera, publicas } = adaptadorReal(c);
        try {
          const host = deLaMarca(MARCA_DEL_HOST);
          const sinNada = await vidriera.porCodigo(host, en.carta1.codigo);
          expect(sinNada?.identidad.portada).toBeNull();
          expect(sinNada?.redes).toEqual(SIN_REDES);
          await cuentaDeImagenDeBase(c.dueno, en.e.empresa, en.e.personaDelGerente, PORTADA.cuenta);
          await sql(
            `update vidriera_publica set portada_proveedor = 'CLOUDINARY', portada_cuenta = $2, portada_id_publico = $3, portada_version = $4, portada_extension = $5,
                  red_instagram = $6, red_whatsapp = $7, red_ubicacion = $8, red_facebook = $9 where id = $1`,
            [
              en.carta1.id,
              PORTADA.cuenta,
              PORTADA.idPublico,
              PORTADA.version,
              PORTADA.extension,
              REDES.instagram,
              REDES.whatsapp,
              REDES.ubicacion,
              REDES.facebook,
            ],
          );
          const con = await vidriera.porCodigo(host, en.carta1.codigo);
          expect(con?.identidad.portada).toEqual(PORTADA);
          expect(con?.redes).toEqual(REDES);
          // Retirada la cuenta, la portada no se muestra ni se trae; las redes siguen.
          await sql(
            "update cuenta_de_imagen_declarada set estado = 'RETIRADA', motivo_de_retiro = 'prueba', retirada_por = $2 where empresa_id = $1",
            [en.e.empresa, en.e.personaDelGerente],
          );
          const sinCuenta = await vidriera.porCodigo(host, en.carta1.codigo);
          expect(sinCuenta?.identidad.portada).toBeNull();
          expect(sinCuenta?.redes).toEqual(REDES);
          // La carta 2 (otra sucursal) no hereda nada.
          expect((await vidriera.porCodigo(host, en.carta2.codigo))?.redes).toEqual(SIN_REDES);
        } finally {
          await publicas.cerrar();
        }
      });
    });

    describe("las reversiones", () => {
      it("0125, 0124 y 0123 frenan con datos cargados, sin datos quitan todo, se pueden repetir y se pueden volver a aplicar", async () => {
        const otra = await crearBaseAparte(base as BaseDePruebas);
        const cl = new pg.Client({ connectionString: otra.base.dueno });
        await cl.connect();
        await revertirElRenombre(cl);
        try {
          const correr = async (archivo: string) => {
            const script = await readFile(archivo, "utf8");
            await cl.query("begin");
            try {
              await cl.query(script);
              await cl.query("commit");
            } catch (error) {
              await cl.query("rollback");
              throw error;
            }
          };
          const existeColumna = async (columna: string) =>
            (
              await cl.query(
                "select 1 from information_schema.columns where table_name = 'carta_publica' and column_name = $1",
                [columna],
              )
            ).rowCount === 1;
          const registrada = async (nombre: string) =>
            (await cl.query("select 1 from migracion where nombre = $1", [nombre])).rowCount;
          const principal = await marcaPrincipal(cl);
          const mundo = await crearMundoDeMarca(cl, { marca: principal });
          const { id } = await cartaDeBase(cl, mundo.empresa, mundo.sucursal);
          await cuentaDeImagenDeBase(cl, mundo.empresa, mundo.persona, PORTADA.cuenta);

          const casos = [
            {
              reversion: "0125_revertir_redes_de_la_carta.sql",
              migracion: "0125_redes_de_la_carta.sql",
              columna: "red_instagram",
              cargar: "update carta_publica set red_whatsapp = '5492991234567' where id = $1",
              descargar: "update carta_publica set red_whatsapp = null where id = $1",
            },
            {
              reversion: "0124_revertir_portada_de_la_carta.sql",
              migracion: "0124_portada_de_la_carta.sql",
              columna: "portada_cuenta",
              cargar: `update carta_publica set portada_proveedor = 'CLOUDINARY', portada_cuenta = '${PORTADA.cuenta}', portada_id_publico = 'p/x', portada_version = '1', portada_extension = 'jpg' where id = $1`,
              descargar: `update carta_publica set portada_proveedor = null, portada_cuenta = null, portada_id_publico = null, portada_version = null, portada_extension = null where id = $1`,
            },
            {
              reversion: "0123_revertir_nombre_de_direccion_de_la_carta.sql",
              migracion: "0123_nombre_de_direccion_de_la_carta.sql",
              columna: "nombre_de_direccion",
              cargar: "update carta_publica set nombre_de_direccion = 'mi-casa' where id = $1",
              descargar: "update carta_publica set nombre_de_direccion = null where id = $1",
            },
          ];
          for (const caso of casos) {
            expect(await registrada(caso.migracion), caso.migracion).toBe(1);
            await cl.query(caso.cargar, [id]);
            await expect(correr(REVERSION(caso.reversion)), caso.reversion).rejects.toMatchObject({
              code: "55000",
            });
            expect(await existeColumna(caso.columna), `${caso.reversion} frenada`).toBe(true);
            expect(await registrada(caso.migracion), `${caso.reversion} frenada`).toBe(1);
            await cl.query(caso.descargar, [id]);
            await correr(REVERSION(caso.reversion));
            await correr(REVERSION(caso.reversion));
            expect(await existeColumna(caso.columna), caso.reversion).toBe(false);
            expect(await registrada(caso.migracion), caso.reversion).toBe(0);
          }
          // Todo quitado: ni columnas, ni funciones, ni disparadores, ni la política por nombre.
          for (const objeto of [
            "nombre_de_direccion_valido(text)",
            "red_de_carta_valida(text,text)",
            "carta_publica_fijar_marca()",
            "carta_publica_portada_declarada()",
          ])
            expect(
              (
                await cl.query<{ f: string | null }>("select to_regprocedure($1)::text as f", [
                  objeto,
                ])
              ).rows[0]?.f,
              objeto,
            ).toBeNull();
          expect(
            (
              await cl.query(
                "select 1 from pg_policies where policyname = 'carta_publica_publico_leer_por_nombre'",
              )
            ).rowCount,
          ).toBe(0);
          expect(await existeColumna("marca_id")).toBe(false);
          // Volver a aplicar en orden funciona, y aplicar dos veces seguidas no cambia nada (idempotente).
          for (const archivo of [
            "0123_nombre_de_direccion_de_la_carta.sql",
            "0124_portada_de_la_carta.sql",
            "0125_redes_de_la_carta.sql",
          ]) {
            const script = await readFile(join(CARPETA, archivo), "utf8");
            for (let vez = 0; vez < 2; vez++) {
              await cl.query("begin");
              await cl.query(script);
              await cl.query("commit");
            }
          }
          expect(await existeColumna("nombre_de_direccion")).toBe(true);
          expect(await existeColumna("portada_cuenta")).toBe(true);
          expect(await existeColumna("red_whatsapp")).toBe(true);
          await cl.query("update carta_publica set nombre_de_direccion = 'mi-casa' where id = $1", [
            id,
          ]);
          const marca = await cl.query<{ m: string }>(
            "select marca_id::text as m from carta_publica where id = $1",
            [id],
          );
          expect(marca.rows[0]?.m).toBe(principal);
        } finally {
          await cl.end();
          await otra.destruir();
        }
      });
    });
  },
);
