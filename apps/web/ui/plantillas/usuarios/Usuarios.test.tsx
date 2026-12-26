import { describe, expect, it } from "vitest";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import {
  armarElEditorDeNombre,
  armarElEditorDeSucursales,
  armarLaFichaDeUsuario,
  armarLaListaDeUsuarios,
  type ListaDeUsuariosParaLaPantalla,
} from "./modelo-de-usuarios";
import { PantallaDeFichaDeUsuario } from "./PantallaDeFichaDeUsuario";
import { PantallaDeListaDeUsuarios } from "./PantallaDeListaDeUsuarios";

/**
 * «Usuarios» (tramo U1) en Chromium real: la lista sin violaciones graves de accesibilidad, el estado «Desactivado» y «Vencida» dichos con texto (no solo con color), las filas de personas como
 * enlaces a su ficha (de 48 px o más), el bloque de invitaciones ausente si no hay ninguna y la ficha de solo lectura sin botones. Las invitaciones y «Invitar» (tramo U2) están en `Invitaciones.test.tsx`.
 * Previene: un estado que solo se vea por color y una fila que no se pueda tocar en el celular.
 */
const P = (n: number) => `0b0b0b0b-1111-4222-8333-44444444444${n}`;
const lista: ListaDeUsuariosParaLaPantalla = {
  usuarios: [
    { personaId: P(1), email: "ana@lacteos.test", rol: "OPERADOR", activo: false },
    { personaId: P(2), email: "diego@lacteos.test", rol: "ADMINISTRADOR", activo: true },
    { personaId: P(3), email: "laura@lacteos.test", rol: "GERENTE", activo: true },
    { personaId: P(4), email: "sofia@lacteos.test", rol: "OPERADOR", activo: true },
  ],
  invitaciones: [
    {
      invitacionId: "i-1",
      email: "julia@lacteos.test",
      rol: "OPERADOR",
      venceEn: "2026-11-29T15:00:00.000Z",
      vencida: false,
    },
    {
      invitacionId: "i-2",
      email: "pablo@lacteos.test",
      rol: "ADMINISTRADOR",
      venceEn: "2026-11-21T15:00:00.000Z",
      vencida: true,
    },
  ],
};

const conArmazon = (titulo: string, hijo: React.ReactNode) => (
  <ArmazonDeOperacion titulo={titulo} marca="Zulú Pan" empresa="Lácteos del Sur">
    {hijo}
  </ArmazonDeOperacion>
);

describe("PantallaDeListaDeUsuarios", () => {
  it("sin violaciones graves de accesibilidad, con cada persona como enlace a su ficha y su rol traducido", async () => {
    await render(
      conArmazon("Usuarios", <PantallaDeListaDeUsuarios lista={armarLaListaDeUsuarios(lista)} />),
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const enlace = page.getByRole("link", { name: /laura@lacteos\.test/ });
    await expect.element(enlace).toBeVisible();
    await expect.element(enlace).toHaveAttribute("href", `/cuenta/usuarios/${P(3)}`);
    expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    await expect.element(enlace).toHaveTextContent("laura@lacteos.test Gerente");
    await expect
      .element(page.getByRole("link", { name: /sofia@lacteos\.test/ }))
      .toHaveTextContent("sofia@lacteos.test Empleado");
    await expect
      .element(page.getByRole("link", { name: /diego@lacteos\.test/ }))
      .toHaveTextContent("diego@lacteos.test Administrador");
  });

  it("«Desactivado» se lee como texto en la fila de la persona desactivada y en ninguna otra", async () => {
    await render(<PantallaDeListaDeUsuarios lista={armarLaListaDeUsuarios(lista)} />);
    await expect
      .element(page.getByRole("link", { name: /ana@lacteos\.test/ }))
      .toHaveTextContent("ana@lacteos.test Empleado Desactivado");
    expect(page.getByText("Desactivado").elements()).toHaveLength(1);
  });

  it("las invitaciones: encabezado, «Vence el …» en hora de Argentina, «Vencida» y «Pendiente» como texto", async () => {
    await render(<PantallaDeListaDeUsuarios lista={armarLaListaDeUsuarios(lista)} />);
    await expect.element(page.getByRole("heading", { name: "Invitaciones" })).toBeVisible();
    await expect.element(page.getByText("Empleado · Vence el 29/11/2026")).toBeVisible();
    await expect.element(page.getByText("Administrador · Vence el 21/11/2026")).toBeVisible();
    await expect.element(page.getByText("Vencida")).toBeVisible();
    await expect.element(page.getByText("Pendiente")).toBeVisible();
  });

  it("sin invitaciones no se dibuja el bloque ni su encabezado", async () => {
    await render(
      <PantallaDeListaDeUsuarios lista={armarLaListaDeUsuarios({ ...lista, invitaciones: [] })} />,
    );
    expect(page.getByRole("heading", { name: "Invitaciones" }).elements()).toHaveLength(0);
  });

  it("sin el permiso de invitar no ofrece ningún botón ni enlace de «Invitar»", async () => {
    await render(<PantallaDeListaDeUsuarios lista={armarLaListaDeUsuarios(lista)} />);
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(page.getByRole("link", { name: "Invitar" }).elements()).toHaveLength(0);
  });
});

describe("PantallaDeFichaDeUsuario", () => {
  it("muestra el rol y el estado como texto, sin botones y sin violaciones de accesibilidad", async () => {
    const ficha = armarLaFichaDeUsuario(lista.usuarios[3] as (typeof lista.usuarios)[number]);
    await render(conArmazon(ficha.email, <PantallaDeFichaDeUsuario ficha={ficha} />));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await expect.element(page.getByText("Rol")).toBeVisible();
    await expect.element(page.getByText("Empleado")).toBeVisible();
    await expect.element(page.getByText("Estado")).toBeVisible();
    await expect.element(page.getByText("Activo")).toBeVisible();
    expect(page.getByRole("main").getByRole("button").elements()).toHaveLength(0);
  });

  it("la persona desactivada figura «Desactivado» con texto", async () => {
    const ficha = armarLaFichaDeUsuario(lista.usuarios[0] as (typeof lista.usuarios)[number]);
    await render(<PantallaDeFichaDeUsuario ficha={ficha} />);
    await expect.element(page.getByText("Desactivado")).toBeVisible();
    expect(page.getByText("Activo").elements()).toHaveLength(0);
  });
});

describe("el bloque «Sucursales» de la ficha de un empleado", () => {
  const editor = armarElEditorDeSucursales([
    { id: "s-1", nombre: "Centro", marcada: true },
    { id: "s-2", nombre: "Norte", marcada: false },
  ]);
  const empleado = lista.usuarios[3] as (typeof lista.usuarios)[number];

  /** Una acción que guarda cada envío (lo que recibiría el servidor) y tarda un poco, como una de verdad. */
  function accionDePrueba() {
    const envios: string[][] = [];
    const accion: AccionDeFormulario = async (_previo, datos) => {
      envios.push(datos.getAll("sucursales").map(String));
      await new Promise((r) => setTimeout(r, 150));
      return { error: null };
    };
    return { envios, accion };
  }

  it("sin sucursales (gerente, administrador, desactivado o sin permiso) la ficha no dice nada de sucursales ni ofrece botón", async () => {
    await render(
      <PantallaDeFichaDeUsuario ficha={armarLaFichaDeUsuario(empleado)} sucursales={null} />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(page.getByText("Sucursales").elements()).toHaveLength(0);
  });

  it("dibuja una casilla por sucursal con las tildes del servidor y «Guardar», sin violaciones graves de accesibilidad", async () => {
    const { accion } = accionDePrueba();
    await render(
      conArmazon(
        empleado.email,
        <PantallaDeFichaDeUsuario
          ficha={armarLaFichaDeUsuario(empleado)}
          sucursales={{ editor, accion }}
        />,
      ),
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await expect.element(page.getByRole("group", { name: "Sucursales" })).toBeVisible();
    await expect.element(page.getByRole("checkbox", { name: "Centro" })).toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: "Norte" })).not.toBeChecked();
    const guardar = page.getByRole("button", { name: "Guardar" });
    await expect.element(guardar).toBeVisible();
    expect(guardar.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });

  it("«Guardar» manda lo tildado; destildar todo manda el conjunto vacío (envío explícito, no un campo que falta)", async () => {
    const { envios, accion } = accionDePrueba();
    // React REINICIA el formulario al terminar la acción, un rato DESPUÉS de que el botón queda libre (unos 150 ms medidos; con la máquina cargada, más). Se espera ese reinicio en vez de suponer
    // cuándo llega: antes la prueba seguía con la segunda ronda de toques y el reinicio caía en el medio (causa del intermitente «expected ['s-2'] to deeply equal []»).
    let reinicios = 0;
    const contarReinicio = () => {
      reinicios += 1;
    };
    document.addEventListener("reset", contarReinicio, true);
    try {
      await render(
        <PantallaDeFichaDeUsuario
          ficha={armarLaFichaDeUsuario(empleado)}
          sucursales={{ editor, accion }}
        />,
      );

      await page.getByRole("checkbox", { name: "Norte" }).click();
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect.poll(() => envios.length).toBe(1);
      expect(envios[0]).toEqual(["s-1", "s-2"]);
      await expect
        .poll(() =>
          page.getByRole("button", { name: "Guardar" }).element().hasAttribute("disabled"),
        )
        .toBe(false);
      await expect.poll(() => reinicios).toBe(1);
      // Lo guardado sigue a la vista: el reinicio no devuelve las casillas a como se dibujaron la primera vez.
      await expect.element(page.getByRole("checkbox", { name: "Centro" })).toBeChecked();
      await expect.element(page.getByRole("checkbox", { name: "Norte" })).toBeChecked();

      await page.getByRole("checkbox", { name: "Centro" }).click();
      await page.getByRole("checkbox", { name: "Norte" }).click();
      await page.getByRole("button", { name: "Guardar" }).click();
      await expect.poll(() => envios.length).toBe(2);
      expect(envios[1]).toEqual([]);
    } finally {
      document.removeEventListener("reset", contarReinicio, true);
    }
  });

  it("lo que se ve tildado es lo que se manda, también si un reinicio del formulario llega en medio de los toques (React lo cancela: `sinReiniciar`)", async () => {
    const { envios, accion } = accionDePrueba();
    await render(
      <PantallaDeFichaDeUsuario
        ficha={armarLaFichaDeUsuario(empleado)}
        sucursales={{ editor, accion }}
      />,
    );
    await page.getByRole("checkbox", { name: "Norte" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(() => envios.length).toBe(1);
    // El reinicio de React cae cuando cae: se lo provoca acá, en el momento que molesta (entre dos toques), para que no dependa de la velocidad de la máquina.
    await page.getByRole("checkbox", { name: "Centro" }).click();
    (document.querySelector("form") as HTMLFormElement).reset();
    await expect.element(page.getByRole("checkbox", { name: "Centro" })).not.toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: "Norte" })).toBeChecked();
    await page.getByRole("checkbox", { name: "Norte" }).click();
    await expect.element(page.getByRole("checkbox", { name: "Norte" })).not.toBeChecked();
    await expect
      .poll(() => page.getByRole("button", { name: "Guardar" }).element().hasAttribute("disabled"))
      .toBe(false);
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(() => envios.length).toBe(2);
    expect(envios[1]).toEqual([]);
  });

  it("el doble toque en «Guardar» manda un solo envío", async () => {
    const { envios, accion } = accionDePrueba();
    await render(
      <PantallaDeFichaDeUsuario
        ficha={armarLaFichaDeUsuario(empleado)}
        sucursales={{ editor, accion }}
      />,
    );
    const guardar = page.getByRole("button", { name: "Guardar" });
    await guardar.click();
    await guardar.click({ force: true });
    await new Promise((r) => setTimeout(r, 400));
    expect(envios).toHaveLength(1);
  });
});

describe("«Reactivar» en la ficha de una persona desactivada (U3, parte B)", () => {
  const desactivada = lista.usuarios[0] as (typeof lista.usuarios)[number];
  const MIRA = { personaId: "quien-mira", puedeDesactivar: true, puedeReactivar: true };

  it("es un enlace (no un botón) al formulario de invitar con el id de la persona, de 48 px o más, y no ofrece «Desactivar»; sin violaciones graves de accesibilidad", async () => {
    const ficha = armarLaFichaDeUsuario(desactivada, {}, MIRA);
    await render(conArmazon(ficha.email, <PantallaDeFichaDeUsuario ficha={ficha} />));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const enlace = page.getByRole("link", { name: "Reactivar" });
    await expect.element(enlace).toBeVisible();
    await expect
      .element(enlace)
      .toHaveAttribute("href", `/cuenta/usuarios/invitar?reactivar=${desactivada.personaId}`);
    expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    expect(page.getByRole("main").getByRole("button").elements()).toHaveLength(0);
    await expect.element(page.getByText("Desactivado")).toBeVisible();
  });

  it("sin permiso para invitar, o si la persona está activa, no hay enlace", async () => {
    await render(
      <PantallaDeFichaDeUsuario
        ficha={armarLaFichaDeUsuario(desactivada, {}, { ...MIRA, puedeReactivar: false })}
      />,
    );
    expect(page.getByRole("link", { name: "Reactivar" }).elements()).toHaveLength(0);
  });
});

describe("ficha de usuario: un solo botón lleno", () => {
  const guardarSinEnviar: AccionDeFormulario = () => Promise.resolve({ error: null });
  const sucursales = {
    editor: armarElEditorDeSucursales([{ id: "s-1", nombre: "Centro", marcada: true }]),
    accion: guardarSinEnviar,
  };
  const empleado = lista.usuarios[3] as (typeof lista.usuarios)[number];

  it("con el rol editable, el «Guardar» lleno es el del rol y el de sucursales es secundario", async () => {
    await render(
      <PantallaDeFichaDeUsuario
        ficha={armarLaFichaDeUsuario(empleado)}
        rol={{
          editor: {
            rotulo: "Rol",
            guardar: "Guardar",
            valorInicial: "r-1",
            opciones: [{ id: "r-1", etiqueta: "Cajero" }],
          } as never,
          accion: guardarSinEnviar,
        }}
        sucursales={sucursales}
      />,
    );
    const botones = page.getByRole("button", { name: "Guardar" }).elements();
    expect(botones.map((b) => b.getAttribute("data-variante"))).toEqual(["primaria", "secundaria"]);
  });

  it("«Desactivar» es secundario en la ficha, y el que confirma en el cuadro sigue siendo de peligro", async () => {
    await render(
      <PantallaDeFichaDeUsuario
        ficha={armarLaFichaDeUsuario(
          empleado,
          {},
          { personaId: "otra", puedeDesactivar: true, puedeReactivar: false },
        )}
        sucursales={sucursales}
        desactivar={() => Promise.resolve({ error: null })}
      />,
    );
    const abrir = page.getByRole("button", { name: "Desactivar" });
    await expect.element(abrir).toHaveAttribute("data-variante", "secundaria");
    expect(document.querySelector("dialog")?.open ?? false).toBe(false);
    await userEvent.click(abrir);
    const confirmar = document.querySelector('dialog button[type="submit"]');
    expect(confirmar?.getAttribute("data-variante")).toBe("peligro");
  });

  it("sin rol editable, el de sucursales es el lleno", async () => {
    await render(
      <PantallaDeFichaDeUsuario ficha={armarLaFichaDeUsuario(empleado)} sucursales={sucursales} />,
    );
    await expect
      .element(page.getByRole("button", { name: "Guardar" }))
      .toHaveAttribute("data-variante", "primaria");
  });
});

describe("el campo «Nombre para mostrar» de la ficha", () => {
  const empleado = lista.usuarios[3] as (typeof lista.usuarios)[number];

  it("muestra lo guardado, envía lo escrito y no admite más largo que la primitiva; sin violaciones de accesibilidad", async () => {
    const envios: unknown[] = [];
    const accion: AccionDeFormulario = (_previo, datos) => {
      envios.push(datos.get("nombre"));
      return Promise.resolve({ error: null });
    };
    const ficha = armarLaFichaDeUsuario(empleado);
    await render(
      conArmazon(
        ficha.email,
        <PantallaDeFichaDeUsuario
          ficha={ficha}
          nombre={{ editor: armarElEditorDeNombre({ nombre: "Ana", version: 2 }), accion }}
        />,
      ),
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const campo = page.getByRole("textbox", { name: "Nombre para mostrar" });
    await expect.element(campo).toHaveValue("Ana");
    await expect.element(campo).toHaveAttribute("maxlength", "40");
    await userEvent.fill(campo, "Ana Paz");
    await userEvent.click(page.getByRole("button", { name: "Guardar" }));
    await expect.poll(() => envios).toEqual(["Ana Paz"]);
    // El formulario no se reinicia al terminar: queda lo escrito. Se mira DESPUÉS de que llegó la respuesta (el botón vuelve a estar libre).
    await expect.element(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
    await new Promise((r) => setTimeout(r, 100));
    await expect.element(campo).toHaveValue("Ana Paz");
    // Y en la forma en que queda guardado: sin espacios de más.
    await userEvent.fill(campo, "  Ana   Sol ");
    await userEvent.click(page.getByRole("button", { name: "Guardar" }));
    await expect.element(campo).toHaveValue("Ana Sol");
  });

  it("sin él la ficha no tiene campo", async () => {
    await render(<PantallaDeFichaDeUsuario ficha={armarLaFichaDeUsuario(empleado)} />);
    expect(page.getByRole("textbox").elements()).toHaveLength(0);
  });
});
