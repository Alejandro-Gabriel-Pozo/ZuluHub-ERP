import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, describe, expect, inject, it, vi } from "vitest";
import {
  ejecutarCargaDeMateriasPrimas,
  type PuertosDeLaCargaDeMateriasPrimas,
} from "../../scripts/ejecutar-cargar-materias-primas-de-cliente";
import { puertosRealesDeMateriasPrimas } from "../../scripts/puertos-de-la-carga-de-materias-primas";
import { dondeFigura } from "./donde-figura";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase } from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";

/**
 * La corrida completa de «Cargar las materias primas de un cliente», de punta a punta y con los puertos REALES: identidad leída con la cadena del dueño, login efímero creado y borrado, y los casos de
 * uso del catálogo y del stock firmados con la persona. Es lo más parecido al workflow que se puede correr acá. Mismo molde que `corrida-de-carga-de-carta.test.ts`: los logins se miden POR LO QUE ESTA
 * CORRIDA ABRE (envolviendo `abrirRol`), no contando roles del clúster, que comparten otros archivos que corren en paralelo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 240_000 });

const RUTA = "scripts/clientes/hdn-materias-primas.json";
const ARCHIVO_REAL = readFileSync(join(import.meta.dirname, "../..", RUTA), "utf8");
const REALES = (JSON.parse(ARCHIVO_REAL) as { productos: { clase: string; unidadBase: string }[] })
  .productos;
const TOTAL = REALES.length;
/** Cuántos productos del archivo tienen cada valor de un campo, como lo cuenta Postgres (texto, orden por valor). */
const cuentas = (campo: "clase" | "unidadBase") =>
  [...new Set(REALES.map((p) => p[campo]))]
    .sort()
    .map((v) => [v, String(REALES.filter((p) => p[campo] === v).length)] as const);

describe.skipIf(base === null)("corrida de la carga de materias primas, de punta a punta", () => {
  const abiertas: Array<() => Promise<void>> = [];
  afterAll(async () => {
    for (const cerrar of abiertas) await cerrar();
  });

  const montar = async (opciones: { conGerente?: boolean; modulos?: string[] } = {}) => {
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
    const modulos = opciones.modulos ?? ["catalogo", "stock"];
    for (const modulo of modulos) {
      await dueno.query("insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2)", [
        e.empresa,
        modulo,
      ]);
    }
    // ...y en el plan del cliente: activado sin plan queda en solo lectura.
    const plan = await crearPlanPublicado(dueno, { modulos });
    await asignarPlan(dueno, e.tenant, plan.version);

    const lineas: string[] = [];
    const errores: string[] = [];
    const abiertos: string[] = [];
    let aperturas = 0;
    const conRegistro = (
      puertos: PuertosDeLaCargaDeMateriasPrimas,
    ): PuertosDeLaCargaDeMateriasPrimas => ({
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
        puertos?: PuertosDeLaCargaDeMateriasPrimas;
        entorno?: Record<string, string>;
      } = {},
    ) =>
      ejecutarCargaDeMateriasPrimas({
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
        leerArchivo: () => extra.contenido ?? ARCHIVO_REAL,
        puertos: conRegistro(extra.puertos ?? puertosRealesDeMateriasPrimas(() => undefined)),
        info: (l) => lineas.push(l),
        error: (l) => errores.push(l),
        comando: () => undefined,
      });
    const contar = async (consulta: string) =>
      Number((await dueno.query<{ n: string }>(consulta, [e.empresa])).rows[0]?.n);
    const productos = () => contar("select count(*) as n from producto where empresa_id = $1");
    const articulos = () =>
      contar("select count(*) as n from articulo_de_stock where empresa_id = $1 and activo");
    const huellas = async () => [
      await productos(),
      await articulos(),
      await contar("select count(*) as n from auditoria_empresa where empresa_id = $1"),
    ];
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
      productos,
      articulos,
      huellas,
      rolesTemporales,
      aperturas: () => aperturas,
      dueno,
      empresa: e.empresa,
      gerente,
      cadena: propia.base.dueno,
    };
  };

  it("`ver` no escribe nada, informa el run de GitHub y la hora de Argentina, y no deja ningún login", async () => {
    const m = await montar();
    expect(await m.correr("ver")).toBe(0);
    expect(await m.productos()).toBe(0);
    expect(await m.articulos()).toBe(0);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    const texto = m.lineas.join("\n");
    expect(texto).toContain("corrida de GitHub 123456");
    expect(texto).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00 \(hora de Argentina\)/);
    expect(texto).toContain("Stock: disponible");
    expect(texto).toContain("Login efímero borrado y verificado");
  });

  it("`aplicar` carga las materias primas REALES del archivo (la cuenta sale de él), controladas, con su unidad; repetirla no cambia nada; nada figura a nombre del gerente", async () => {
    const m = await montar();
    const antesDeCargar = await dondeFigura(m.dueno, m.gerente);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await dondeFigura(m.dueno, m.gerente)).toEqual(antesDeCargar);
    expect(await m.productos()).toBe(TOTAL);
    expect(await m.articulos()).toBe(TOTAL);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");

    const porClase = await m.dueno.query<{ clase_de_uso: string; falta: boolean; n: string }>(
      "select clase_de_uso, falta_completar as falta, count(*) as n from producto where empresa_id = $1 group by 1, 2 order by 1",
      [m.empresa],
    );
    expect(porClase.rows).toEqual(
      cuentas("clase").map(([clase, n]) => ({ clase_de_uso: clase, falta: true, n })),
    );
    const unidades = await m.dueno.query<{ unidad_base_id: string; n: string }>(
      "select unidad_base_id, count(*) as n from producto where empresa_id = $1 group by 1 order by 1",
      [m.empresa],
    );
    expect(unidades.rows).toEqual(
      cuentas("unidadBase").map(([unidad, n]) => ({ unidad_base_id: unidad, n })),
    );

    const despues = await m.huellas();
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.huellas()).toEqual(despues);

    const actores = await m.dueno.query<{ actor: string | null; origen: string | null }>(
      "select distinct actor_persona_id as actor, despues->>'_origen' as origen from auditoria_empresa where empresa_id = $1 and accion = 'PRODUCTO_CREADO'",
      [m.empresa],
    );
    expect(actores.rows).toEqual([{ actor: null, origen: "CARGA_POR_SCRIPT" }]);
    const mapa = m.lineas.find((l) => l.startsWith("{"));
    expect(Object.keys(JSON.parse(mapa ?? "{}") as object)).toHaveLength(TOTAL);
  });

  it("dos corridas a la vez no duplican nada y las dos cierran su login", async () => {
    const m = await montar();
    const [a, b] = await Promise.all([m.correr("aplicar"), m.correr("aplicar")]);
    expect([a, b].every((x) => x === 0 || x === 1)).toBe(true);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.productos()).toBe(TOTAL);
    expect(await m.articulos()).toBe(TOTAL);
    expect(m.aperturas()).toBe(3);
    expect(await m.rolesTemporales()).toBe("0");
  });

  it("sin el módulo de stock carga SOLO el catálogo, lo dice y sale bien; cuando se enciende, repetir lo termina", async () => {
    const m = await montar({ modulos: ["catalogo"] });
    expect(await m.correr("ver")).toBe(0);
    expect(m.lineas.join("\n")).toContain("Stock: NO disponible");
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.productos()).toBe(TOTAL);
    expect(await m.articulos()).toBe(0);
    expect(m.lineas.join("\n")).toContain("solo se carga el catálogo");
    expect(await m.rolesTemporales()).toBe("0");

    // El dueño enciende el stock y repite: no duplica productos y los deja controlados.
    await m.dueno.query("insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'stock')", [
      m.empresa,
    ]);
    const tenant = await m.dueno.query<{ tenant_id: string }>(
      "select tenant_id from empresa where id = $1",
      [m.empresa],
    );
    const plan = await crearPlanPublicado(m.dueno, { modulos: ["catalogo", "stock"] });
    await asignarPlan(m.dueno, tenant.rows[0]?.tenant_id ?? "", plan.version);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.productos()).toBe(TOTAL);
    expect(await m.articulos()).toBe(TOTAL);
  });

  it("sin el módulo catálogo se detiene sin escribir nada y cierra el login", async () => {
    const m = await montar({ modulos: [] });
    expect(await m.correr("aplicar")).toBe(1);
    expect(await m.productos()).toBe(0);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    expect(m.lineas.join("\n")).toContain("FALLA");
  });

  it("sin un gerente con usuario vinculado no abre ni un login y no escribe nada", async () => {
    const m = await montar({ conGerente: false });
    expect(await m.correr("aplicar")).toBe(1);
    expect(await m.productos()).toBe(0);
    expect(m.aperturas()).toBe(0);
    expect(await m.rolesTemporales()).toBe("0");
    expect(m.errores.join("\n")).toContain("GERENTE o ADMINISTRADOR");
  });

  it("si se corta entre el alta y el control, el login igual se borra y repetir completa sin duplicar", async () => {
    const m = await montar();
    const reales = puertosRealesDeMateriasPrimas(() => undefined);
    let llamadas = 0;
    const cortados: PuertosDeLaCargaDeMateriasPrimas = {
      ...reales,
      armarCatalogo: (datos) => {
        const c = reales.armarCatalogo(datos);
        return {
          ...c,
          casos: {
            ...c.casos,
            controlarArticulo: (contexto, entrada) => {
              llamadas += 1;
              if (llamadas === 5) throw new Error("se cortó la luz");
              return c.casos.controlarArticulo(contexto, entrada);
            },
          },
        };
      },
    };
    expect(await m.correr("aplicar", { puertos: cortados })).toBe(1);
    expect(m.aperturas()).toBe(1);
    expect(await m.rolesTemporales()).toBe("0");
    // Todos los productos ya están (el alta va antes que el control) y solo 4 están controlados.
    expect(await m.productos()).toBe(TOTAL);
    expect(await m.articulos()).toBe(4);
    expect(await m.correr("aplicar")).toBe(0);
    expect(await m.productos()).toBe(TOTAL);
    expect(await m.articulos()).toBe(TOTAL);
  });

  it("un nombre que ya existe con otro id es un rechazo: no se escribe NADA y sale con 1", async () => {
    const m = await montar();
    // Se da de alta «ACEITE DE OLIVA ARBEQUINA» por la misma puerta con otro id, como lo haría la pantalla.
    const reales = puertosRealesDeMateriasPrimas(() => undefined);
    const preparar: PuertosDeLaCargaDeMateriasPrimas = {
      ...reales,
      armarCatalogo: (datos) => {
        const c = reales.armarCatalogo(datos);
        return {
          ...c,
          casos: {
            ...c.casos,
            crearProductoRapido: (contexto, entrada) =>
              c.casos.crearProductoRapido(contexto, { ...entrada, id: randomUUID() }),
            // El control del producto con el id sembrado no existe: se saltea (solo se prepara el choque de nombre).
            controlarArticulo: () =>
              Promise.resolve({
                ok: true as const,
                valor: { articuloId: randomUUID(), yaExistia: false },
              }),
          },
        };
      },
    };
    const uno = JSON.stringify({
      productos: [
        {
          n: 1,
          nombre: "ACEITE DE OLIVA ARBEQUINA",
          rubro: "Aceites y grasas",
          clase: "MATERIA_PRIMA",
          tipoDeControl: "Volumen",
          unidadBase: "LITRO",
          variantes: [],
        },
      ],
    });
    expect(await m.correr("aplicar", { puertos: preparar, contenido: uno })).toBe(0);
    expect(await m.productos()).toBe(1);
    // Ahora el archivo real choca por nombre con ese producto de otro id.
    const antes = await m.huellas();
    expect(await m.correr("aplicar")).toBe(1);
    expect(await m.huellas()).toEqual(antes);
    expect(m.lineas.join("\n")).toContain("ya hay un producto con ese nombre y otro id");
    expect(await m.rolesTemporales()).toBe("0");
  });

  it.each([
    [
      "un archivo que no es el del cliente",
      { archivo: "scripts/clientes/otro-materias-primas.json" },
    ],
    ["una ruta fuera de scripts/clientes", { archivo: "../secreto.json" }],
    ["un JSON roto", { contenido: "{" }],
    [
      "un archivo fuera de la lista de permitidos",
      { contenido: JSON.stringify({ productos: [{ nombre: "x" }] }) },
    ],
    [
      "un host que no es el declarado",
      { entorno: { PEDERNAL_HOST_DE_LA_BASE: "otro-host.example" } },
    ],
    ["sin la cadena del dueño", { entorno: { PEDERNAL_DB_MIGRACIONES: "" } }],
  ])("%s: sale con 2, no toca la base y no abre ningún login", async (_nombre, extra) => {
    const m = await montar();
    expect(await m.correr("aplicar", extra)).toBe(2);
    expect(await m.productos()).toBe(0);
    expect(m.aperturas()).toBe(0);
    expect(await m.rolesTemporales()).toBe("0");
  });

  it("`aplicar` sin el prefijo de la empresa sale con 2; con uno que no es el de la base, con 1: no abre ningún login ni escribe nada", async () => {
    const m = await montar();
    expect(await m.correr("aplicar", { banderas: [] })).toBe(2);
    expect(await m.correr("aplicar", { banderas: ["--empresa=zzzzzzzz"] })).toBe(2);
    expect(await m.correr("aplicar", { banderas: ["--empresa=00000000"] })).toBe(1);
    expect(m.errores.join("\n")).toContain("la frase de confirmación no es la de esta base");
    expect(await m.productos()).toBe(0);
    expect(m.aperturas()).toBe(0);
    expect(await m.rolesTemporales()).toBe("0");
  });

  it("no imprime la cadena del dueño ni la clave de contexto", async () => {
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
});
