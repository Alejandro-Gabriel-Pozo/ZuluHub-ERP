import { sql, type Kysely } from "kysely";
import type { EstadoDeEmpresa, EstadoDeTenant } from "../../../contexto/estados";
import { empresaId, sucursalId, tenantId } from "../../../primitivas/identificadores/marca";
import { fueraDeLaCartaPor } from "../dominio/carta-publica";
import type { CartaLeida, ProductoLeido } from "../dominio/carta-publicada";
import { productoId } from "../dominio/identificadores";
import { caraDeCarta, logoDeCarta, modeloDeCarta, portadaDeCarta } from "./filas-de-carta";
import { FORMA_DE_UUID } from "./filas";
import type { CatalogoDb } from "./esquema";
import { leerLasFamiliasDeLaCarta } from "./lector-publico-de-familias";
import { leerLosConjuntosDeLaCarta } from "./lector-de-conjuntos-de-la-carta";
import { leerProductosParaLaCarta } from "./productos-para-la-carta";

/** Las tres tablas que la carta pública mira y no son del catálogo (0044: columnas exactas). */
export type PublicoDeCartaDb = {
  empresa: { id: string; tenant_id: string; estado: string };
  tenant: { id: string; estado: string; marca_id: string };
  sucursal: { id: string; empresa_id: string; activa: boolean };
  /** 0077: solo el color y la empresa (la política deja ver la fila de la empresa de la carta pedida). */
  identidad_de_vidriera_de_empresa: { empresa_id: string; color_principal: string | null };
};

/**
 * La lectura de la puerta pública de una carta (carta real §4): SOLO LECTURA, con el rol `pedernal_publico` y dentro de UNA transacción de foto fija. Sin contexto
 * firmado: lo que se ve lo deciden los `GRANT` por columna y las políticas de 0043 y 0044, que miran `app.codigo_de_carta`. Trae FILAS; qué sale y a qué precio lo
 * decide `armarVidrieraPublicada` (pura). Cada consulta lleva su lista de columnas explícita: el rol no puede leer nada fuera de lo otorgado y una columna que se
 * agregue acá sin otorgarla falla en las pruebas.
 */
export interface LecturaPublicaDeCartas {
  /** `null` si el código no es de una carta en línea (también si su sucursal está cerrada): la misma respuesta para todo, sin oráculo. */
  porCodigo(codigo: string, ahora: Date): Promise<CartaLeida | null>;
  /**
   * Los códigos de las cartas EN LÍNEA de UNA empresa (la dueña del host dedicado que la puerta ya resolvió), ordenados por nombre y de a lo sumo `tope` (0096). Son CANDIDATAS: el
   * llamador confirma cada una con `porCodigo` (sucursal abierta, empresa que opera, plan que deja servirla) antes de mostrarla. Una empresa que no tiene la forma de un id no lee
   * nada y no toca la base. Con la política de 0096 ausente devuelve lista vacía (falla cerrado).
   */
  codigosDeLaEmpresa(empresa: string, tope: number): Promise<readonly string[]>;
  /**
   * El código de la carta EN LÍNEA con ese nombre de dirección (0123) dentro del alcance del host: la marca y, si el host es de una empresa, esa empresa (`null` = host de la marca). Sólo un
   * candidato: el llamador lo confirma con `porCodigo`. Ids que no tienen la forma de un id no leen nada y no tocan la base. Con la política de 0123 ausente devuelve `null` (falla cerrado).
   */
  codigoDeLaDireccion(
    alcance: Readonly<{ marcaId: string; empresaId: string | null }>,
    nombre: string,
  ): Promise<string | null>;
}

const COMO_ESTADO_DE_EMPRESA: readonly EstadoDeEmpresa[] = [
  "PROVISIONING",
  "ACTIVE",
  "SUSPENDED",
  "CANCELLED",
  "DELETING",
];
const COMO_ESTADO_DE_TENANT: readonly EstadoDeTenant[] = ["ACTIVE", "SUSPENDED"];

/** Lo que la base guarda y el dominio no conoce es una falla, no un dato: nunca se sirve a ciegas. */
function estadoDe<E extends string>(permitidos: readonly E[], texto: string): E {
  const estado = permitidos.find((e) => e === texto);
  if (estado === undefined) throw new RangeError(`estado inválido en la base: ${texto}`);
  return estado;
}

export function crearLecturaPublicaDeCartas(db: {
  withTables<T extends object>(): Kysely<T & CatalogoDb & PublicoDeCartaDb>;
}): LecturaPublicaDeCartas {
  const k = db.withTables<object>();
  return {
    async codigosDeLaEmpresa(empresa, tope) {
      if (!FORMA_DE_UUID.test(empresa)) return [];
      const id = empresa.toLowerCase();
      // La empresa del host: desde acá y hasta el final de la transacción, la política de 0096 deja ver solo las cartas EN LÍNEA de ESA empresa. El `where` repite la empresa y el estado.
      await sql`select set_config('app.empresa_del_host', ${id}, true)`.execute(k);
      const filas = await k
        .selectFrom("vidriera_publica")
        .select(["codigo"])
        .where("empresa_id", "=", id)
        .where("estado", "=", "EN_LINEA")
        .orderBy("nombre")
        .orderBy("id")
        .limit(tope)
        .execute();
      return filas.map((f) => f.codigo);
    },
    async codigoDeLaDireccion(alcance, nombre) {
      if (!FORMA_DE_UUID.test(alcance.marcaId)) return null;
      if (alcance.empresaId !== null && !FORMA_DE_UUID.test(alcance.empresaId)) return null;
      const marca = alcance.marcaId.toLowerCase();
      const empresa = alcance.empresaId === null ? "" : alcance.empresaId.toLowerCase();
      // Las tres variables valen hasta el final de la transacción; la política de 0123 compara contra ellas (sin subconsultas) y el `where` repite el nombre. Se vuelven a vaciar al terminar: una conexión
      // que se reuse no hereda el alcance de esta visita.
      await sql`select set_config('app.marca_del_host', ${marca}, true), set_config('app.empresa_del_nombre', ${empresa}, true), set_config('app.nombre_de_carta', ${nombre}, true)`.execute(
        k,
      );
      try {
        const fila = await k
          .selectFrom("vidriera_publica")
          .select(["codigo"])
          .where("nombre_de_direccion", "=", nombre)
          .where("estado", "=", "EN_LINEA")
          .executeTakeFirst();
        return fila?.codigo ?? null;
      } finally {
        await sql`select set_config('app.marca_del_host', '', true), set_config('app.empresa_del_nombre', '', true), set_config('app.nombre_de_carta', '', true)`.execute(
          k,
        );
      }
    },
    async porCodigo(codigo, ahora) {
      // El código de la visita: desde acá y hasta el final de la transacción, las políticas dejan ver solo esa carta (y solo si está en línea).
      await sql`select set_config('app.codigo_de_carta', ${codigo}, true)`.execute(k);
      const cartaFila = await k
        .selectFrom("vidriera_publica")
        .select([
          "id",
          "empresa_id",
          "sucursal_id",
          "codigo",
          "nombre",
          "rubro",
          "lugar",
          "mensaje_de_portada",
          "nombre_de_direccion",
          "estado",
          "modelo",
          "cara",
          "color_propio",
          "logo_proveedor",
          "logo_cuenta",
          "logo_id_publico",
          "logo_version",
          "logo_extension",
          "portada_proveedor",
          "portada_cuenta",
          "portada_id_publico",
          "portada_version",
          "portada_extension",
          "red_instagram",
          "red_whatsapp",
          "red_ubicacion",
          "red_facebook",
        ])
        .where("codigo", "=", codigo)
        .executeTakeFirst();
      if (cartaFila === undefined) return null;
      const empresa = cartaFila.empresa_id;
      const sucursal = await k
        .selectFrom("sucursal")
        .select(["id", "activa"])
        .where("id", "=", cartaFila.sucursal_id)
        .where("empresa_id", "=", empresa)
        .executeTakeFirst();
      const empresaFila = await k
        .selectFrom("empresa")
        .select(["id", "tenant_id", "estado"])
        .where("id", "=", empresa)
        .executeTakeFirst();
      if (sucursal === undefined || empresaFila === undefined) return null;
      const tenantFila = await k
        .selectFrom("tenant")
        .select(["id", "estado", "marca_id"])
        .where("id", "=", empresaFila.tenant_id)
        .executeTakeFirst();
      if (tenantFila === undefined) return null;

      // Las cuentas ACTIVAS de la empresa de esta carta (la política del rol público deja ver solo esas): de otras, un logo no se muestra.
      const cuentasDeImagen = await k
        .selectFrom("cuenta_de_imagen_declarada")
        .select(["cuenta"])
        .where("empresa_id", "=", empresa)
        .where("proveedor", "=", "CLOUDINARY")
        .where("estado", "=", "ACTIVA")
        .orderBy("cuenta")
        .execute();
      const identidadDeLaEmpresa = await k
        .selectFrom("identidad_de_vidriera_de_empresa")
        .select(["color_principal"])
        .where("empresa_id", "=", empresa)
        .executeTakeFirst();

      const secciones = await k
        .selectFrom("seccion_de_vidriera")
        .select(["id", "nombre", "activa", "orden_de_renglones"])
        .where("empresa_id", "=", empresa)
        .orderBy("orden")
        // El rol público no lee `nombre_clave` (0044): el desempate es el mismo que el de gestión (`nombre_clave` = el nombre en minúsculas), con `id` si aun así empatan.
        .orderBy(sql`lower(nombre)`)
        .orderBy("id")
        .execute();
      const todasLasFilas = await k
        .selectFrom("producto")
        .select([
          "id",
          "nombre",
          "descripcion_en_vidriera",
          "seccion_de_vidriera_id",
          "activo",
          "clase_de_uso",
          "tipo",
        ])
        .select([
          "foto_proveedor",
          "foto_cuenta",
          "foto_id_publico",
          "foto_version",
          "foto_extension",
          "foto_visible",
        ])
        .where("empresa_id", "=", empresa)
        .orderBy("nombre_clave")
        .orderBy("id")
        .execute();
      // Las promociones (clase CONJUNTO, 0212) se leen aparte, por lote; los productos de siempre, como siempre.
      const productosFilas = todasLasFilas.filter((p) => p.clase_de_uso !== "CONJUNTO");
      const filasDePromociones = todasLasFilas.filter((p) => p.clase_de_uso === "CONJUNTO");
      const familias = await leerLasFamiliasDeLaCarta(k, empresa, productosFilas);
      const disponibilidad = (
        await k
          .selectFrom("disponibilidad_de_producto")
          .select(["producto_id", "sucursal_id", "oculto", "fuera_de_vidriera"])
          .where("empresa_id", "=", empresa)
          .execute()
      ).map((d) => ({
        productoId: productoId(d.producto_id),
        sucursalId: d.sucursal_id === null ? null : sucursalId(d.sucursal_id),
        oculto: d.oculto,
        fueraDeCarta: d.fuera_de_vidriera,
      }));

      // Lo oculto o fuera de la carta en esta sucursal no se mira más (ni sus grupos ni sus precios): la regla es la única de `fueraDeLaCartaPor` (que incluye a `ocultoPor`).
      const sucursalDeLaCarta = sucursalId(cartaFila.sucursal_id);
      const visibles = productosFilas.filter(
        (p) =>
          fueraDeLaCartaPor(
            disponibilidad.filter((d) => d.productoId === p.id),
            sucursalDeLaCarta,
          ) === null,
      );
      // El lugar guardado de cada producto suelto (0081: el rol público lee `empresa_id`, `producto_id` y `orden`, y la política solo los de la empresa de esta carta en línea).
      const lugares = new Map(
        (
          await k
            .selectFrom("lugar_en_vidriera_de_producto")
            .select(["producto_id", "orden"])
            .where("empresa_id", "=", empresa)
            .execute()
        ).map((l) => [l.producto_id, l.orden] as const),
      );
      const conSeccion = visibles.filter(
        (p): p is (typeof visibles)[number] & { seccion_de_vidriera_id: string } =>
          p.seccion_de_vidriera_id !== null,
      );
      const platos: ProductoLeido[] = (
        await leerProductosParaLaCarta(k, {
          empresa,
          sucursal: cartaFila.sucursal_id,
          ahora,
          filas: conSeccion,
        })
      ).map(({ fila, leido }) => ({
        ...leido,
        seccionId: fila.seccion_de_vidriera_id,
        lugarEnLaCarta: lugares.get(fila.id) ?? null,
      }));
      // Las promociones prendidas en esta carta cuyos platos están todos a la vista (E8-T10, PR-E3): se suman como un plato más.
      const promociones = await leerLosConjuntosDeLaCarta(k, {
        empresa,
        sucursal: cartaFila.sucursal_id,
        ahora,
        filas: filasDePromociones,
        // Un servicio no entra en una promoción: no cuenta para «queda algún plato de la sección».
        visibles: conSeccion
          .filter((p) => p.tipo !== "SERVICIO")
          .map((p) => ({ productoId: p.id, seccionId: p.seccion_de_vidriera_id })),
      });
      const productos: ProductoLeido[] = [...platos, ...promociones];
      return {
        carta: {
          id: cartaFila.id,
          codigo: cartaFila.codigo,
          nombre: cartaFila.nombre,
          rubro: cartaFila.rubro,
          lugar: cartaFila.lugar,
          mensajeDePortada: cartaFila.mensaje_de_portada,
          nombreDeDireccion: cartaFila.nombre_de_direccion,
          estado: estadoDe(["EN_LINEA", "FUERA_DE_LINEA"] as const, cartaFila.estado),
          sucursalId: sucursalDeLaCarta,
          modelo: modeloDeCarta(cartaFila.modelo),
          cara: caraDeCarta(cartaFila.cara),
          colorPropio: cartaFila.color_propio,
          logo: logoDeCarta(cartaFila),
          portada: portadaDeCarta(cartaFila),
          redes: {
            instagram: cartaFila.red_instagram,
            whatsapp: cartaFila.red_whatsapp,
            ubicacion: cartaFila.red_ubicacion,
            facebook: cartaFila.red_facebook,
          },
        },
        colorDeLaEmpresa: identidadDeLaEmpresa?.color_principal ?? null,
        cuentasDeImagen: cuentasDeImagen.map((c) => c.cuenta),
        sucursalActiva: sucursal.activa,
        empresaId: empresaId(empresa),
        tenantId: tenantId(tenantFila.id),
        marcaId: tenantFila.marca_id,
        estadoDeLaEmpresa: estadoDe(COMO_ESTADO_DE_EMPRESA, empresaFila.estado),
        estadoDelTenant: estadoDe(COMO_ESTADO_DE_TENANT, tenantFila.estado),
        secciones: secciones.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          activa: s.activa,
          ordenDeRenglones: s.orden_de_renglones === "A_MANO" ? "A_MANO" : "ALFABETICO",
        })),
        productos,
        disponibilidad,
        familias,
      };
    },
  };
}
