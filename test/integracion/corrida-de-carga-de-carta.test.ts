import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, describe, expect, inject, it, vi } from "vitest";
import {
  ejecutarCargaDeCarta,
  type PuertosDeLaCarga,
} from "../../scripts/ejecutar-cargar-carta-de-cliente";
import { puertosReales } from "../../scripts/puertos-de-la-carga-de-carta";
import { dondeFigura } from "./donde-figura";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase } from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";

/**
 * La corrida completa de «Cargar carta de cliente», de punta a punta y con los puertos REALES: identidad leída con la cadena del dueño, login efímero creado y borrado, y los casos de uso del
 * catálogo firmados con la persona. Es lo más parecido al workflow que se puede correr acá.
 *
 * Los logins se miden POR LO QUE ESTA CORRIDA ABRE, no contando roles del clúster. `pg_roles` es del clúster entero y no de la base de cada prueba: otros archivos de integración corren en paralelo contra el mismo Postgres
 * y crean y borran sus propios `carga_tmp_*` (`rol-efimero-de-carga.test.ts`, otras corridas de esta misma prueba), así que contar `carga_tmp_%` daba 1 a 5 en el CI sin que esta corrida hubiera abierto ninguno
 * («expected '5' to be '0'»: Gate de main d556718d y Estabilidad de #801). Acá se envuelve `abrirRol` y se anotan los nombres que ESTA corrida abrió: «no abre ningún login» es «`abrirRol` no se llamó nunca»
 * y «cierra su login» es «ninguno de los roles que abrió sigue existiendo».
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 240_000 });

const RUTA = "scripts/clientes/hdn-carta.json";
const CARTA_REAL = readFileSync(join(import.meta.dirname, "../..", RUTA), "utf8");

describe.skipIf(base === null)("corrida de la carga de la carta, de punta a punta", () => {
  const abiertas: Array<() => Promise<void>> = [];
  afterAll(async () => {
    for (const cerrar of abiertas) await cerrar();
  });

  const montar = async (opciones: { conGerente?: boolean; conModulo?: boolean } = {}) => {
    if (base === null) throw new Error("sin base");
    const propia = await crearBaseAparte(base);
    const dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const entorno = crearEntornoDePrueba(propia.base, 4);
    abiertas.push(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    });
    const e = await crearEmpresaActiva(entorno);
    let gerente = "";
    if (opciones.conGerente !== false) {
      const g = await crearPersonaDeBase(dueno);
      gerente = g.id;
      await dueno.query("update persona set usuario_auth_id = $2 where id = $1", [
        g.id,
        randomUUID(),
      ]);
      await crearMembresiaDeBase(dueno, e.empresa, g.id, "GERENTE");
    }
    if (opciones.conModulo !== false) {
      await dueno.query(
        "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'catalogo')",
        [e.empresa],
      );
      // ...y en el plan del cliente: activado sin plan queda en solo lectura.
      const plan = await crearPlanPublicado(dueno, { modulos: ["catalogo"] });
      await asignarPlan(dueno, e.tenant, plan.version);
    }
    const lineas: string[] = [];
    const errores: string[] = [];
    // Lo que ESTA corrida abrió: cuántas veces pidió un login y los nombres de los que se crearon (ver el encabezado del archivo).
    const abiertos: string[] = [];
    let aperturas = 0;
    const conRegistro = (puertos: PuertosDeLaCarga): PuertosDeLaCarga => ({
      ...puertos,
      abrirRol: async (cadena) => {
        aperturas += 1;
        const rol = await puertos.abrirRol(cadena);
        abiertos.push(rol.rol);
        return rol;
      },
    });
    const correr = (
      modo: "ver" | "aplicar",
      extra: {
        banderas?: string[];
        archivo?: string;
        contenido?: string;
        puertos?: PuertosDeLaCarga;
        entorno?: Record<string, string>;
      } = {},
    ) =>
      ejecutarCargaDeCarta({
        argumentos: [
          "cliente-hdn",
          modo,
          extra.archivo ?? RUTA,
          ...(extra.banderas ?? (modo === "aplicar" ? [`--empresa=${e.empresa.slice(0, 8)}`] : [])),
        ],
        entorno: {
          PEDERNAL_DB_MIGRACIONES: propia.base.dueno,
          PEDERNAL_HOST_DE_LA_BASE: new URL(propia.base.dueno).hostname,
          GITHUB_RUN_ID: "123456",
          ...extra.entorno,
        },
        leerArchivo: () => extra.contenido ?? CARTA_REAL,
        puertos: conRegistro(extra.puertos ?? puertosReales(() => undefined)),
        info: (l) => lineas.push(l),
        error: (l) => errores.push(l),
        comando: () => undefined,
      });
    const contar = async (tabla: string) =>
      Number(
        (
          await dueno.query<{ n: string }>(
            `select count(*) as n from ${tabla} where empresa_id = $1`,
            [e.empresa],
          )
        ).rows[0]?.n,
      );
    /** Cuántos de los logins que ESTA corrida abrió siguen existiendo (los de otros archivos no cuentan). */
    const rolesTemporales = async () =>
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from pg_roles where rolname = any($1::text[])",
          [abiertos],
        )
      ).rows[0]?.n;
    return {
      correr,
      lineas,
      errores,
      contar,
      rolesTemporales,
      /** Cuántas veces esta corrida pidió abrir un login (0 = no abrió ninguno). */
      aperturas: () => aperturas,
      dueno,
      empresa: e.empresa,
      gerente,
      cadena: propia.base.dueno,
    };
  };

  it("`ver` no escribe nada, informa el run de GitHub y la hora de Argentina, y no deja ningún login", async () => {
    const m = await montar();
    const antes = await m.contar("producto");
    expect(await m.correr("ver")).toBe(0);
    expect(await m.contar("producto")).toBe(antes);
    // «ver» abre UN login y lo cierra: la medición no es vacía (si no abriera ninguno, «ninguno queda» no probaría nada).
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    const texto = m.lineas.join("\n");
    expect(texto).toContain("corrida de GitHub 123456");
    expect(texto).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00 \(hora de Argentina\)/);
    expect(texto).toContain("Login efímero borrado y verificado");
    expect(texto).toContain("«ver» también crea y borra este login (un rol de la base)");
    expect(texto).not.toContain("NO_CARGADA");
    expect(texto).toContain("1 sucursal(es)");
  });

  it("`aplicar` carga la carta REAL del hotel (135 productos) y repetirla no cambia nada; el login efímero se borra siempre", async () => {
    const m = await montar();
    const codigo = await m.correr("aplicar");
    expect(codigo).toBe(0);
    expect(await m.contar("producto")).toBe(135);
    expect(await m.contar("seccion_de_vidriera")).toBe(14);
    expect(await m.contar("familia_de_producto")).toBe(9);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    const despues = [
      await m.contar("producto"),
      await m.contar("precio_de_venta"),
      await m.contar("auditoria_empresa"),
    ];
    expect(await m.correr("aplicar")).toBe(0);
    expect([
      await m.contar("producto"),
      await m.contar("precio_de_venta"),
      await m.contar("auditoria_empresa"),
    ]).toEqual(despues);
    const mapa = m.lineas.find((l) => l.startsWith("{"));
    expect(mapa).toBeDefined();
    expect(
      Object.keys(JSON.parse(mapa ?? "{}") as object).some((k) => k.startsWith("producto:")),
    ).toBe(true);
  });

  it("lo que carga el script NO figura como hecho por el gerente: la auditoría queda como del sistema, con el origen", async () => {
    const m = await montar();
    const antes = await dondeFigura(m.dueno, m.gerente);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await dondeFigura(m.dueno, m.gerente)).toEqual(antes);
    const filas = await m.dueno.query<{ actor: string | null; origen: string | null; n: number }>(
      "select actor_persona_id as actor, despues->>'_origen' as origen, count(*)::int as n from auditoria_empresa where empresa_id = $1 and accion = 'PRODUCTO_CREADO' group by 1, 2",
      [m.empresa],
    );
    expect(filas.rows).toEqual([{ actor: null, origen: "CARGA_POR_SCRIPT", n: 135 }]);
  });

  it("dos corridas a la vez no duplican nada y las dos cierran su login", async () => {
    const m = await montar();
    const [a, b] = await Promise.all([m.correr("aplicar"), m.correr("aplicar")]);
    expect([a, b].every((x) => x === 0 || x === 1)).toBe(true);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.contar("producto")).toBe(135);
    expect(await m.rolesTemporales()).toBe("0");
  });

  it("sin el módulo catálogo activo se detiene sin escribir nada y cierra el login", async () => {
    const m = await montar({ conModulo: false });
    expect(await m.correr("aplicar")).toBe(1);
    expect(await m.contar("producto")).toBe(0);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    expect(m.lineas.join("\n")).toContain("FALLA");
  });

  it("sin un gerente con usuario vinculado no abre ni un login y no escribe nada", async () => {
    const m = await montar({ conGerente: false });
    expect(await m.correr("aplicar")).toBe(1);
    expect(await m.contar("producto")).toBe(0);
    expect(m.aperturas()).toBe(0);
    expect(await m.rolesTemporales()).toBe("0");
    expect(m.errores.join("\n")).toContain("GERENTE o ADMINISTRADOR");
  });

  it("si falla a mitad, el login igual se borra y la carga se retoma sin duplicar", async () => {
    const m = await montar();
    const reales = puertosReales(() => undefined);
    let llamadas = 0;
    const cortados: PuertosDeLaCarga = {
      ...reales,
      armarCatalogo: (datos) => {
        const c = reales.armarCatalogo(datos);
        return {
          ...c,
          casos: {
            ...c.casos,
            cambiarPrecio: (contexto, entrada) => {
              llamadas += 1;
              if (llamadas === 5) throw new Error("se cortó la luz");
              return c.casos.cambiarPrecio(contexto, entrada);
            },
          },
        };
      },
    };
    expect(await m.correr("aplicar", { puertos: cortados })).toBe(1);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    expect(await m.contar("producto")).toBe(135);
    // Ningún producto quedó visible a medias: ninguno tiene sección todavía.
    expect(
      Number(
        (
          await m.dueno.query<{ n: string }>(
            "select count(*) as n from producto where empresa_id = $1 and seccion_de_vidriera_id is not null",
            [m.empresa],
          )
        ).rows[0]?.n,
      ),
    ).toBe(0);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.contar("producto")).toBe(135);
  });

  it.each([
    ["un archivo que no es el del cliente", { archivo: "scripts/clientes/otro-carta.json" }],
    ["una ruta fuera de scripts/clientes", { archivo: "../secreto.json" }],
    ["un JSON roto", { contenido: "{" }],
    [
      "una carta fuera de la lista de permitidos",
      { contenido: JSON.stringify({ version: 1, moneda: "USD", secciones: [], productos: [] }) },
    ],
    [
      "un host que no es el declarado",
      { entorno: { PEDERNAL_HOST_DE_LA_BASE: "otro-host.example" } },
    ],
    ["sin la cadena del dueño", { entorno: { PEDERNAL_DB_MIGRACIONES: "" } }],
  ])("%s: sale con 2, no toca la base y no abre ningún login", async (_nombre, extra) => {
    const m = await montar();
    expect(await m.correr("aplicar", extra)).toBe(2);
    expect(await m.contar("producto")).toBe(0);
    expect(m.aperturas()).toBe(0);
    expect(await m.rolesTemporales()).toBe("0");
  });

  it("un cliente que no está en la lista cerrada o un modo desconocido: sale con 2", async () => {
    const m = await montar();
    const base2 = (argumentos: string[]) =>
      ejecutarCargaDeCarta({
        argumentos,
        entorno: {
          PEDERNAL_DB_MIGRACIONES: m.cadena,
          PEDERNAL_HOST_DE_LA_BASE: new URL(m.cadena).hostname,
        },
        leerArchivo: () => CARTA_REAL,
        puertos: puertosReales(() => undefined),
        info: () => undefined,
        error: () => undefined,
        comando: () => undefined,
      });
    expect(await base2(["cliente-otro", "aplicar", "scripts/clientes/otro-carta.json"])).toBe(2);
    expect(await base2(["cliente-hdn", "borrar", RUTA])).toBe(2);
    expect(await base2(["cliente-hdn", "aplicar", RUTA, "--cualquiera"])).toBe(2);
    expect(await base2(["cliente-hdn", "aplicar"])).toBe(2);
  });

  it("no imprime la cadena del dueño ni la clave de contexto ni la clave del login efímero", async () => {
    const m = await montar();
    await m.correr("aplicar");
    const todo = [...m.lineas, ...m.errores].join("\n");
    const clave = await (
      await import("../../src/adaptadores/postgres/contexto-firmado")
    ).leerClaveDeContextoVigente(m.cadena);
    expect(todo).not.toContain(m.cadena);
    expect(todo).not.toContain(new URL(m.cadena).password || "contraseña-vacía-imposible");
    expect(todo).not.toContain(clave ?? "sin-clave");
    expect(todo).not.toContain((clave ?? ":").split(":")[1] ?? "sin-secreto");
  });

  it("`aplicar` sin el prefijo de la empresa sale con 2; con uno que no es el de la base, con 1: no abre ningún login ni escribe nada", async () => {
    const m = await montar();
    expect(await m.correr("aplicar", { banderas: [] })).toBe(2);
    expect(await m.correr("aplicar", { banderas: ["--empresa=zzzzzzzz"] })).toBe(2);
    expect(await m.correr("aplicar", { banderas: ["--empresa=00000000"] })).toBe(1);
    expect(m.errores.join("\n")).toContain("la frase de confirmación no es la de esta base");
    expect(await m.contar("producto")).toBe(0);
    expect(m.aperturas()).toBe(0);
    expect(await m.rolesTemporales()).toBe("0");
    expect(m.lineas.join("\n")).not.toContain("Login efímero abierto");
  });

  it("el informe dice qué persona firmó, el commit, el id de la corrida y el prefijo de empresa que hay que escribir", async () => {
    const m = await montar();
    expect(await m.correr("ver", { entorno: { GITHUB_SHA: "0123456789abcdef0123" } })).toBe(0);
    const texto = m.lineas.join("\n");
    expect(texto).toMatch(/persona [0-9a-f-]{36}/);
    expect(texto).toContain("commit 0123456789ab");
    expect(texto).toContain(`empresa ${m.empresa.slice(0, 8)}`);
    expect(texto).toContain("corrida de GitHub 123456");
  });
});
