import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ejecutarCargaDeMateriasPrimas,
  type PuertosDeLaCargaDeMateriasPrimas,
} from "../../scripts/ejecutar-cargar-materias-primas-de-cliente";
import type {
  CasosDeLaCargaDeMateriasPrimas,
  ConsultasDeLaCargaDeMateriasPrimas,
} from "../../scripts/cargar-materias-primas-de-cliente";

/**
 * La corrida de la carga de materias primas con puertos simulados: el pedido se revisa ANTES de tocar la base, la frase de «aplicar» lleva el prefijo de la empresa, el login efímero se cierra
 * SIEMPRE (también si la carga se cae) y ningún secreto sale en el informe. De punta a punta con la base real: `test/integracion/corrida-de-carga-de-materias-primas.test.ts`.
 */
const RUTA = "scripts/clientes/hdn-materias-primas.json";
const ARCHIVO = readFileSync(join(import.meta.dirname, "../..", RUTA), "utf8");
const CADENA = "postgres://dueno:clave-del-dueno@host-del-hotel.example/hotel";
const ROL = "postgres://carga_tmp_0123456789abcdef:clave-del-rol@host-del-hotel.example/hotel";
const CLAVE = `7:${"ab".repeat(32)}`;
const EMPRESA = "a1b2c3d4-0000-4000-8000-000000000001";
const ENTORNO = {
  PEDERNAL_DB_MIGRACIONES: CADENA,
  PEDERNAL_HOST_DE_LA_BASE: "host-del-hotel.example",
};

type Registro = {
  llamadas: string[];
  abiertos: string[];
  cerrados: string[];
  cerrarCatalogo: number;
};

function puertos(
  opciones: { problema?: "SIN_EMPRESA"; armarLanza?: boolean; claveVigente?: string | null } = {},
) {
  const r: Registro = { llamadas: [], abiertos: [], cerrados: [], cerrarCatalogo: 0 };
  const p: PuertosDeLaCargaDeMateriasPrimas = {
    leerIdentidad: () => {
      r.llamadas.push("leerIdentidad");
      return Promise.resolve(
        opciones.problema === undefined
          ? {
              ok: true as const,
              identidad: {
                empresaId: EMPRESA,
                tenantId: "t",
                marcaId: "00000000-0000-4000-8000-0000000000aa",
                persona: { id: "00000000-0000-4000-8000-0000000000bb", rol: "GERENTE" as const },
                sucursales: [],
              },
            }
          : { ok: false as const, problema: opciones.problema },
      );
    },
    leerClave: () => {
      r.llamadas.push("leerClave");
      return Promise.resolve(opciones.claveVigente === undefined ? CLAVE : opciones.claveVigente);
    },
    abrirRol: () => {
      r.llamadas.push("abrirRol");
      r.abiertos.push("carga_tmp_0123456789abcdef");
      return Promise.resolve({ rol: "carga_tmp_0123456789abcdef", cadena: ROL });
    },
    cerrarRol: (_c, rol) => {
      r.cerrados.push(rol);
      return Promise.resolve();
    },
    armarCatalogo: () => {
      r.llamadas.push("armarCatalogo");
      if (opciones.armarLanza === true) throw new Error(`se cayó con ${CADENA} y ${ROL}`);
      return {
        casos: {
          crearProductoRapido: () =>
            Promise.resolve({ ok: true, valor: { productoId: "x", yaExistia: false } }),
          controlarArticulo: () =>
            Promise.resolve({ ok: true, valor: { articuloId: "x", yaExistia: false } }),
        } as unknown as CasosDeLaCargaDeMateriasPrimas,
        consultas: {
          listarProductos: () =>
            Promise.resolve({ ok: true, valor: { productos: [], siguiente: null } }),
          verProducto: () => Promise.resolve({ ok: true, valor: null }),
          controlDeStockDelProducto: () =>
            Promise.resolve({ ok: true, valor: { controlado: false } }),
        } as unknown as ConsultasDeLaCargaDeMateriasPrimas,
        cerrar: () => {
          r.cerrarCatalogo += 1;
          return Promise.resolve();
        },
      };
    },
  };
  return { p, r };
}

async function correr(
  argumentos: string[],
  opciones: Parameters<typeof puertos>[0] & {
    entorno?: Record<string, string | undefined>;
    archivo?: string;
  } = {},
) {
  const { p, r } = puertos(opciones);
  const salida: string[] = [];
  const errores: string[] = [];
  const codigo = await ejecutarCargaDeMateriasPrimas({
    argumentos,
    entorno: opciones.entorno ?? ENTORNO,
    leerArchivo: () => opciones.archivo ?? ARCHIVO,
    puertos: p,
    info: (l) => salida.push(l),
    error: (l) => errores.push(l),
    comando: (l) => salida.push(l),
  });
  return { codigo, r, texto: [...salida, ...errores].join("\n"), errores: errores.join("\n") };
}
const VER = ["cliente-hdn", "ver", RUTA];
const APLICAR = ["cliente-hdn", "aplicar", RUTA, "--empresa=a1b2c3d4"];

describe("el pedido se revisa antes de tocar la base (salida 2, ningún puerto)", () => {
  it.each<[string, string[]]>([
    ["sin argumentos", []],
    ["un cliente fuera de la lista", ["cliente-otro", "ver", RUTA]],
    ["producción", ["produccion", "ver", RUTA]],
    ["un modo desconocido", ["cliente-hdn", "borrar", RUTA]],
    ["aplicar sin la empresa de la frase", ["cliente-hdn", "aplicar", RUTA]],
    [
      "una empresa que no son 8 dígitos hexadecimales",
      ["cliente-hdn", "aplicar", RUTA, "--empresa=xyz"],
    ],
    ["una bandera desconocida", [...VER, "--incluir-propuestas"]],
    ["dos veces la empresa", [...APLICAR, "--empresa=a1b2c3d4"]],
    ["otro archivo del mismo cliente", ["cliente-hdn", "ver", "scripts/clientes/hdn-carta.json"]],
    ["una ruta con el directorio de arriba", ["cliente-hdn", "ver", `../${RUTA}`]],
  ])("%s", async (_n, argumentos) => {
    const { codigo, r } = await correr(argumentos);
    expect(codigo).toBe(2);
    expect(r.llamadas).toEqual([]);
  });

  it("falta la cadena o el host: se nombran las variables y no se hace nada", async () => {
    const { codigo, r, errores } = await correr(VER, {
      entorno: { PEDERNAL_DB_MIGRACIONES: CADENA },
    });
    expect(codigo).toBe(2);
    expect(errores).toContain("PEDERNAL_HOST_DE_LA_BASE");
    expect(r.llamadas).toEqual([]);
  });

  it("el host de la cadena no es el declarado (candado de host)", async () => {
    const { codigo, r, texto } = await correr(VER, {
      entorno: { ...ENTORNO, PEDERNAL_HOST_DE_LA_BASE: "otro-host.example" },
    });
    expect(codigo).toBe(2);
    expect(r.llamadas).toEqual([]);
    expect(texto).not.toContain("clave-del-dueno");
  });

  it("un archivo que no es JSON, o que no cumple la lista de lo permitido, no se carga", async () => {
    for (const archivo of ["{no es json", JSON.stringify({ productos: [{ nombre: "x" }] })]) {
      const { codigo, r } = await correr(VER, { archivo });
      expect(codigo).toBe(2);
      expect(r.llamadas).toEqual([]);
    }
  });
});

describe("la corrida", () => {
  it("«ver» lee, abre el login efímero, informa y lo borra; no firma nada de más", async () => {
    const { codigo, r, texto } = await correr(VER);
    expect(codigo).toBe(0);
    expect(r.abiertos).toHaveLength(1);
    expect(r.cerrados).toEqual(r.abiertos);
    expect(r.cerrarCatalogo).toBe(1);
    expect(texto).toContain(
      `${String((JSON.parse(ARCHIVO) as { productos: unknown[] }).productos.length)} productos`,
    );
    expect(texto).toContain("LISTO: no se cambió nada.");
  });

  it("«aplicar» con la frase de la empresa carga y cierra el login", async () => {
    const { codigo, r, texto } = await correr(APLICAR);
    expect(codigo).toBe(0);
    expect(r.cerrados).toEqual(r.abiertos);
    expect(texto).toContain("las materias primas quedaron cargadas");
  });

  it("«aplicar» con la frase de OTRA empresa no abre ningún login ni escribe", async () => {
    const { codigo, r } = await correr(["cliente-hdn", "aplicar", RUTA, "--empresa=ffffffff"]);
    expect(codigo).toBe(1);
    expect(r.abiertos).toEqual([]);
    expect(r.llamadas).not.toContain("armarCatalogo");
  });

  it("sin empresa, sin persona que pueda cargar o sin clave de contexto: se frena sin abrir login", async () => {
    for (const o of [
      { problema: "SIN_EMPRESA" as const },
      { claveVigente: null },
      { claveVigente: "mala" },
    ]) {
      const { codigo, r } = await correr(VER, o);
      expect(codigo).toBe(1);
      expect(r.abiertos).toEqual([]);
    }
  });

  it("si la carga se cae, el login se borra igual, el código es 1 y ningún secreto sale", async () => {
    const { codigo, r, texto } = await correr(APLICAR, { armarLanza: true });
    expect(codigo).toBe(1);
    expect(r.cerrados).toEqual(r.abiertos);
    for (const secreto of ["clave-del-dueno", "clave-del-rol", "ab".repeat(32)]) {
      expect(texto).not.toContain(secreto);
    }
  });

  it("si no se puede borrar el login, la corrida falla aunque la carga haya salido bien", async () => {
    const { p } = puertos();
    const errores: string[] = [];
    const codigo = await ejecutarCargaDeMateriasPrimas({
      argumentos: VER,
      entorno: ENTORNO,
      leerArchivo: () => ARCHIVO,
      puertos: { ...p, cerrarRol: () => Promise.reject(new Error("no se pudo")) },
      info: () => undefined,
      error: (l) => errores.push(l),
      comando: () => undefined,
    });
    expect(codigo).toBe(1);
    expect(errores.join("\n")).toContain("no se pudo borrar el login efímero");
  });

  it("en GitHub Actions enmascara la clave y la cadena del login antes de usarlas", async () => {
    const { texto } = await correr(VER, { entorno: { ...ENTORNO, GITHUB_ACTIONS: "true" } });
    expect(texto).toContain(`::add-mask::${CLAVE}`);
    expect(texto).toContain(`::add-mask::${ROL}`);
  });
});
