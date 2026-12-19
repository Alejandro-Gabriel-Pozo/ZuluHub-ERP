import { describe, expect, it } from "vitest";
import {
  armarElListadoDeUnCliente,
  direccionDeLosComprobantesDeUnCliente,
  RUTA_DE_LOS_COMPROBANTES_DE_UN_CLIENTE,
  type ResumenDeClienteParaMostrar,
} from "../../apps/web/ui/plantillas/facturacion/modelo-de-comprobantes-de-un-cliente";
import { armarElListado } from "../../apps/web/ui/plantillas/facturacion/modelo-del-listado";
import { FILTROS_POR_DEFECTO } from "../../apps/web/ui/plantillas/facturacion/filtros-del-listado";
import { conNombre, fila } from "../utilidades/listado-de-comprobantes";

/** El modelo de «comprobantes de un cliente»: el mismo listado de siempre más la sucursal de cada fila, con la página que sigue propia. */

const CLIENTE = "0192f3a4-5b6c-7d8e-9f01-aaaaaaaaaaaa";
const delCliente = (
  cambios: Parameters<typeof fila>[0],
  sucursal: string,
): ResumenDeClienteParaMostrar => ({ ...fila(cambios), sucursal: { nombre: sucursal } });

describe("la dirección", () => {
  it("lleva el cliente, y la clave de la página si la hay, bien escapada", () => {
    expect(RUTA_DE_LOS_COMPROBANTES_DE_UN_CLIENTE).toBe("/facturacion/comprobantes/por-cliente");
    expect(direccionDeLosComprobantesDeUnCliente(CLIENTE, null)).toBe(
      `/facturacion/comprobantes/por-cliente?cliente=${CLIENTE}`,
    );
    expect(direccionDeLosComprobantesDeUnCliente(CLIENTE, "2026-10-13T12:00:02.123456Z|abc")).toBe(
      `/facturacion/comprobantes/por-cliente?cliente=${CLIENTE}&despues=2026-10-13T12%3A00%3A02.123456Z%7Cabc`,
    );
  });
});

describe("el listado de un cliente", () => {
  const pagina = {
    items: [
      delCliente(conNombre("Organismo A"), "Hostería Norte"),
      delCliente({ ...conNombre("Organismo A"), numero: "00002-00000007" }, "Hostería Sur"),
    ],
    siguiente: null,
  };

  it("cada fila es la del listado por sucursal más el nombre de su sucursal, en el mismo orden", () => {
    const armado = armarElListadoDeUnCliente(pagina, CLIENTE);
    const comun = armarElListado(
      { items: pagina.items, siguiente: null },
      FILTROS_POR_DEFECTO,
    ).filas;
    expect(armado.filas).toEqual(
      comun.map((f, i) => ({ ...f, sucursal: pagina.items[i]?.sucursal.nombre })),
    );
    expect(armado.filas.map((f) => f.sucursal)).toEqual(["Hostería Norte", "Hostería Sur"]);
  });

  it("la columna de sucursal lleva el rótulo ya aprobado y las demás columnas no cambian", () => {
    const armado = armarElListadoDeUnCliente(pagina, CLIENTE);
    expect(armado.columnas.sucursal).toBe("Sucursal");
    expect(armado.columnas).toEqual({
      ...armarElListado({ items: [], siguiente: null }, FILTROS_POR_DEFECTO).columnas,
      sucursal: "Sucursal",
    });
  });

  it("sin comprobantes muestra el texto de lista vacía ya aprobado y ninguna fila", () => {
    const armado = armarElListadoDeUnCliente({ items: [], siguiente: null }, CLIENTE);
    expect(armado.filas).toEqual([]);
    expect(armado.vacio).toBe(
      armarElListado({ items: [], siguiente: null }, FILTROS_POR_DEFECTO).vacio,
    );
    expect(armado.vacio).not.toBeNull();
    expect(armado.siguiente).toBeNull();
  });

  it("con una página siguiente, el enlace vuelve a esta pantalla con el mismo cliente y no al listado de una sucursal", () => {
    const clave = "2026-10-13T12:00:02.123456Z|0192f3a4-5b6c-7d8e-9f01-234567890002";
    const armado = armarElListadoDeUnCliente({ ...pagina, siguiente: clave }, CLIENTE);
    expect(armado.siguiente?.href).toBe(direccionDeLosComprobantesDeUnCliente(CLIENTE, clave));
    expect(armado.siguiente?.texto).toBe("Página siguiente");
  });
});
