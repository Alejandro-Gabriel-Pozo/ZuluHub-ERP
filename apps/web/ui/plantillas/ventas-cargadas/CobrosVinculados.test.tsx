import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { CobrosDelDetalle } from "./CobrosDelDetalle.cliente";
import { FormularioDeCargaDeComprobante } from "./FormularioDeCargaDeComprobante.cliente";
import type { DatosDeLaCarga, ResultadoDeLaCarga } from "./modelo-de-carga-de-comprobante";
import { textosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";
import { loQueFalta, repartir, type CobroDelSelector, type Cubierto } from "./modelo-de-cobros";
import { textosDeCobros } from "./textos-de-cobros";

/**
 * El selector de cobros (CVC-3): el reparto en centavos (nunca pasa del total ni del tope de cada cobro), «Vincular» manda cada cobro una sola vez aunque se toque dos veces, y «Desvincular» está apagado
 * hasta escribir el motivo. Previene: plata contada de más y un doble toque que manda dos pedidos.
 */

const textos = textosDeCobros();
const cobro = (cobroId: string, importe: string, numero: number): CobroDelSelector => ({
  cobroId,
  tipo: "TICKET",
  ticketNumero: numero,
  caja: "Caja 1",
  registradoEn: "2026-12-12T14:30:00.000Z",
  medioTipo: "EFECTIVO",
  medioNombre: "Efectivo",
  importe,
  disponible: importe,
  vinculadoA: null,
});
const A = cobro("11111111-1111-4111-8111-111111111111", "700.00", 1);
const B = cobro("22222222-2222-4222-8222-222222222222", "600.00", 2);

describe("el reparto de los cobros", () => {
  it("cada cobro cubre hasta lo que falta, en el orden elegido; lo que sobra no viaja", () => {
    const elegidos = [A, B, cobro("33333333-3333-4333-8333-333333333333", "5.00", 3)].map((c) => ({
      ...c,
      tope: c.importe,
    }));
    const r = repartir("1210.00", elegidos);
    expect(r.cubiertos).toEqual([
      { cobroId: A.cobroId, importeCubierto: "700.00" },
      { cobroId: B.cobroId, importeCubierto: "510.00" },
    ]);
    expect([r.suma, r.diferencia]).toEqual(["1210.00", "0.00"]);
    expect(r.porCobro.get("33333333-3333-4333-8333-333333333333")).toBe("0.00");
    expect(repartir("1000.00", [{ ...A, tope: "0.10" }]).diferencia).toBe("999.90");
    expect(loQueFalta("100.00", "150.00")).toBe("0.00");
  });
});

describe("los cobros del detalle", () => {
  // Se contesta al final de la prueba que lo manda: una acción que nunca termina deja en espera a las de las pruebas que siguen.
  let contestar: () => void = () => undefined;
  const detalle = (vinculados: Cubierto[][], quitados: string[][], conCobro = false) => (
    <CobrosDelDetalle
      cobros={conCobro ? [{ ...B, importeCubierto: "600.00", disponible: "600.00" }] : []}
      total="1210.00"
      textos={textos}
      vinculo={{
        buscar: () => Promise.resolve({ error: null, cobros: [A], siguiente: null }),
        vincular: (c) => {
          vinculados.push([...c]);
          return new Promise((resolver) => {
            contestar = () => {
              resolver({ error: null });
            };
          });
        },
      }}
      desvincular={(cobroId, motivo) => {
        quitados.push([cobroId, motivo]);
        return Promise.resolve({ error: null });
      }}
      medioDerivado={false}
      corregible
      marcarSinCobro={!conCobro}
    />
  );

  it("elegir, marcar y «Vincular» dos veces manda un solo pedido con lo que cubre", async () => {
    const vinculados: Cubierto[][] = [];
    await render(detalle(vinculados, []));
    await userEvent.click(page.getByRole("button", { name: "Elegir cobros" }));
    await userEvent.click(page.getByRole("checkbox", { name: /Ticket 1 · Caja 1/ }));
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    const vincular = page.getByRole("button", { name: "Vincular" });
    await userEvent.dblClick(vincular);
    expect(vinculados).toEqual([[{ cobroId: A.cobroId, importeCubierto: "700.00" }]]);
    await expect.element(vincular).toBeDisabled();
    contestar();
  });

  const RECHAZO = {
    codigo: "SIN_PERMISO",
    clave: "error.sin_permiso_con_nombre",
    parametros: { permiso: "Vincular cobros" },
    presentacion: "AVISO",
  } as never;

  it("tras un rechazo se desmarca todo: un cobro que se anuló no queda contado sin forma de sacarlo", async () => {
    let cobros = [A];
    await render(
      <CobrosDelDetalle
        cobros={[]}
        total="1210.00"
        textos={textos}
        vinculo={{
          buscar: () => Promise.resolve({ error: null, cobros, siguiente: null }),
          vincular: () => {
            cobros = [B];
            return Promise.resolve({ error: RECHAZO });
          },
        }}
        desvincular={null}
        medioDerivado={false}
        corregible
        marcarSinCobro
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Elegir cobros" }));
    await userEvent.click(page.getByRole("checkbox", { name: /Ticket 1 · Caja 1/ }));
    await userEvent.click(page.getByRole("button", { name: "Vincular" }));
    await expect.element(page.getByRole("checkbox", { name: /Ticket 2 · Caja 1/ })).toBeVisible();
    expect(document.body.textContent).toContain("Seleccionado: $ 0,00");
    await expect.element(page.getByRole("button", { name: "Vincular" })).toBeDisabled();
  });

  it("si el rechazo se lleva los botones (se perdió el permiso), el aviso queda a la vista", async () => {
    const pantalla = await render(detalle([], [], true));
    await userEvent.click(page.getByRole("button", { name: "Desvincular" }));
    await userEvent.fill(page.getByLabelText("Motivo"), "Era otro");
    const sinPermisos = (
      <CobrosDelDetalle
        cobros={[{ ...B, importeCubierto: "600.00", disponible: "600.00" }]}
        total="1210.00"
        textos={textos}
        vinculo={null}
        desvincular={null}
        medioDerivado={false}
        corregible
        marcarSinCobro={false}
      />
    );
    let responder: (r: { error: never }) => void = () => undefined;
    await pantalla.rerender(
      <CobrosDelDetalle
        cobros={[{ ...B, importeCubierto: "600.00", disponible: "600.00" }]}
        total="1210.00"
        textos={textos}
        vinculo={null}
        desvincular={() => new Promise((resolver) => (responder = resolver))}
        medioDerivado={false}
        corregible
        marcarSinCobro={false}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Desvincular" }));
    await pantalla.rerender(sinPermisos);
    responder({ error: RECHAZO });
    await expect
      .element(page.getByText(/Pedíselo a alguien con el permiso «Vincular cobros»/))
      .toBeVisible();
  });

  it("el único cobro de un comprobante que no se corrige dice que se anula y se carga de nuevo", async () => {
    await render(
      <CobrosDelDetalle
        cobros={[{ ...B, importeCubierto: "600.00", disponible: "600.00" }]}
        total="600.00"
        textos={textos}
        vinculo={null}
        desvincular={() => Promise.resolve({ error: null })}
        medioDerivado
        corregible={false}
        marcarSinCobro={false}
      />,
    );
    await expect
      .element(
        page.getByText("Para cambiar el único cobro, anulá el comprobante y cargalo de nuevo."),
      )
      .toBeVisible();
    expect(page.getByRole("button", { name: "Desvincular" }).elements()).toHaveLength(0);
  });

  it("«Desvincular» pide el motivo y está apagado hasta escribirlo", async () => {
    const quitados: string[][] = [];
    await render(detalle([], quitados, true));
    await userEvent.click(page.getByRole("button", { name: "Desvincular" }));
    const confirmar = page.getByRole("button", { name: "Desvincular" });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Era otro ticket");
    await userEvent.click(confirmar);
    expect(quitados).toEqual([[B.cobroId, "Era otro ticket"]]);
  });
});

const PUNTO = "44444444-4444-4444-8444-444444444444";
const DATOS: DatosDeLaCarga = {
  sucursal: { id: "99999999-9999-4999-8999-999999999999", nombre: "Centro" },
  fecha: "2026-12-12",
  puntos: [{ id: PUNTO, numero: 3, letrasPermitidas: ["B"], siguientes: [] }],
  conceptos: [
    { id: "66666666-6666-4666-8666-666666666666", nombre: "Alojamiento", alicuotaPorDefecto: "21" },
  ],
  medios: [{ id: "33333333-3333-4333-8333-333333333333", tipo: "EFECTIVO", nombre: "Efectivo" }],
};

describe("cargar con cobros", () => {
  it("elegido un cobro, el medio sale de él, se ve la diferencia y «Guardar» manda el cobro con lo que cubre; un Enter en el buscador no guarda", async () => {
    const enviados: FormData[] = [];
    await render(
      <FormularioDeCargaDeComprobante
        accion={(_previo: ResultadoDeLaCarga, datos: FormData) => {
          enviados.push(datos);
          return Promise.resolve({ error: null, guardado: { id: PUNTO } });
        }}
        buscarClientes={() => Promise.resolve({ error: null, clientes: [] })}
        buscarTickets={() => Promise.resolve({ error: null, tickets: [] })}
        buscarCobros={() => Promise.resolve({ error: null, cobros: [A], siguiente: null })}
        datos={DATOS}
        textos={textosDeLaCargaDeComprobante()}
        textosDeCobros={textos}
        rutaDeCargar="/ventas-cargadas/cargar"
      />,
    );
    await userEvent.fill(page.getByLabelText("Número", { exact: true }), "8");
    await userEvent.fill(page.getByLabelText("Importe con IVA"), "1000");
    await userEvent.click(page.getByRole("button", { name: "Elegir cobros" }));
    await userEvent.fill(page.getByLabelText("Buscar por número o importe"), "1{Enter}");
    expect(enviados).toEqual([]);
    await userEvent.click(page.getByRole("checkbox", { name: /Ticket 1 · Caja 1/ }));
    await userEvent.click(page.getByRole("button", { name: "Vincular" }));
    await expect.element(page.getByText("Sale de los cobros vinculados.")).toBeVisible();
    expect(document.body.textContent).toContain(
      "Total de la factura $ 1.000,00 · Cobros vinculados $ 700,00 · Diferencia $ 300,00",
    );
    await userEvent.click(page.getByRole("button", { name: "Guardar" }));
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.get("cobro")).toBe("COBROS");
    expect(enviados[0]?.getAll("cobroElegido")).toEqual([`${A.cobroId}|700.00`]);
  });

  it("si al guardar uno de los cobros ya no está (lo anularon), sale solo ese: lo demás y lo escrito quedan", async () => {
    let hay = [A, B];
    const revisados: (readonly string[])[] = [];
    await render(
      <FormularioDeCargaDeComprobante
        accion={() => {
          hay = [B];
          return Promise.resolve({
            error: {
              codigo: "FISCAL_VERSION_DESACTUALIZADA",
              clave: "error.fiscal_version_desactualizada",
              presentacion: "AVISO",
            } as never,
            guardado: null,
          });
        }}
        buscarClientes={() => Promise.resolve({ error: null, clientes: [] })}
        buscarTickets={() => Promise.resolve({ error: null, tickets: [] })}
        buscarCobros={(filtro) => {
          if (filtro.cobroIds !== undefined) revisados.push(filtro.cobroIds);
          return Promise.resolve({ error: null, cobros: hay, siguiente: null });
        }}
        datos={DATOS}
        textos={textosDeLaCargaDeComprobante()}
        textosDeCobros={textos}
        rutaDeCargar="/ventas-cargadas/cargar"
      />,
    );
    await userEvent.fill(page.getByLabelText("Número", { exact: true }), "8");
    await userEvent.fill(page.getByLabelText("Importe con IVA"), "2000");
    await userEvent.click(page.getByRole("button", { name: "Elegir cobros" }));
    await userEvent.click(page.getByRole("checkbox", { name: /Ticket 1 · Caja 1/ }));
    await userEvent.click(page.getByRole("checkbox", { name: /Ticket 2 · Caja 1/ }));
    await userEvent.click(page.getByRole("button", { name: "Vincular" }));
    await userEvent.click(page.getByRole("button", { name: "Guardar" }));
    await expect
      .element(page.getByText("Los datos cambiaron mientras los mirabas.", { exact: false }))
      .toBeVisible();
    expect(revisados).toEqual([[A.cobroId, B.cobroId]]);
    expect(document.body.textContent).not.toContain("Ticket 1 · Caja 1");
    expect(document.body.textContent).toContain("Ticket 2 · Caja 1");
    expect(page.getByLabelText("Número", { exact: true }).element()).toHaveValue("8");
  });
});
