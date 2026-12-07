import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearTokensHmac } from "../../src/adaptadores/tokens/tokens-hmac";
import { crearMundoDeMarca } from "../integracion/marcas-apoyo";
import { crearInvitacionDeBase, incluirEmpresa } from "../integracion/fixtures-identidad";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Aceptar una invitación cuando ya no queda ninguna sucursal activa (AUD-PERM-1, H8; DEC-AUD-002 y 006) de punta a punta en la app REAL construida: la persona ya ingresó, abre el enlace, toca
 * «Aceptar invitación» y ve SOLO el aviso aprobado, sin botón ni explicación; no se crea la membresía ni queda aceptada. Recargar el enlace vuelve a la pantalla de siempre y el servidor la rechaza de nuevo.
 * Y la misma invitación con una sucursal que sigue activa se acepta. Lo que esta prueba ve y las de componentes y de integración no: el rechazo traducido en el navegador y la acción de servidor real.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;
const DIA = 86_400_000;
const AVISO = "Esta invitación ya no tiene sucursales activas. Pedile una nueva a quien te invitó.";

describe.skipIf(base === null)("recorrido de aceptar una invitación sin sucursales activas", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let emailDeQuienAcepta = "";

  const consulta = async <T extends Record<string, unknown>>(
    texto: string,
    parametros: unknown[],
  ) => (await mundo.mundo.dueno.query<T>(texto, parametros)).rows;

  /** Una empresa nueva con dos sucursales y una invitación vigente a quien ya ingresó, listando la primera. Devuelve el enlace. */
  const invitacionALaPrimera = async (cerrarLaPrimera: boolean) => {
    const c = mundo.mundo.dueno;
    const otra = await crearMundoDeMarca(c, { marca: mundo.mundo.marcaA });
    await c.query("insert into sucursal (empresa_id, nombre) values ($1, 'Queda abierta')", [
      otra.empresa,
    ]);
    const tokens = crearTokensHmac(Buffer.from(mundo.secretoDeInvitaciones, "hex"));
    const emitido = tokens.emitir();
    const inv = await crearInvitacionDeBase(c, {
      tenant: otra.tenant,
      id: emitido.invitacionId,
      tokenHash: emitido.tokenHash,
      email: emailDeQuienAcepta,
      emitidaEn: new Date(Date.now() - 60_000),
      venceEn: new Date(Date.now() + 3 * DIA),
    });
    await incluirEmpresa(c, inv, otra.empresa, "OPERADOR", [otra.sucursal]);
    if (cerrarLaPrimera) {
      await c.query("update sucursal set activa = false where id = $1", [otra.sucursal]);
    }
    return { enlace: `/invitacion?t=${emitido.token}`, empresa: otra.empresa, id: inv.id };
  };

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const aceptar = () => pagina.getByRole("button", { name: "Aceptar invitación" });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base);
    // Quien ya ingresó es el gerente de la empresa del mundo: se lo invita a OTRA empresa (con su mismo email).
    emailDeQuienAcepta = (
      await consulta<{ email: string }>(
        "select p.email from membresia m join persona p on p.id = m.persona_id where m.empresa_id = $1 and m.rol = 'GERENTE'",
        [mundo.empresa],
      )
    )[0]?.email as string;
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("sin sucursales activas: toca «Aceptar invitación» y ve solo el aviso, sin botón ni explicación; no se crea nada; al recargar, el servidor la rechaza de nuevo", async () => {
    const { enlace, empresa, id } = await invitacionALaPrimera(true);
    await ir(enlace);
    await aceptar().waitFor();
    await pagina.getByText(/Tocá «Aceptar invitación»/).waitFor();

    await aceptar().click();
    await pagina.getByText(AVISO).waitFor();
    expect(await aceptar().count()).toBe(0);
    expect(await pagina.getByText(/Tocá «Aceptar invitación»/).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(
      await consulta(
        "select 1 from membresia where empresa_id = $1 and persona_id in (select id from persona where email = $2)",
        [empresa, emailDeQuienAcepta],
      ),
    ).toHaveLength(0);
    expect(
      await consulta<{ estado: string }>("select estado from invitacion where id = $1", [id]),
    ).toEqual([{ estado: "PENDIENTE" }]);

    // Recargar el enlace: la pantalla de siempre; tocar de nuevo da el mismo aviso y sigue sin crearse nada.
    await ir(enlace);
    await aceptar().click();
    await pagina.getByText(AVISO).waitFor();
    expect(
      await consulta(
        "select 1 from membresia where empresa_id = $1 and persona_id in (select id from persona where email = $2)",
        [empresa, emailDeQuienAcepta],
      ),
    ).toHaveLength(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con una sucursal que sigue activa se acepta: «Listo, ya sos parte de la empresa.» y queda la membresía", async () => {
    const { enlace, empresa } = await invitacionALaPrimera(false);
    await ir(enlace);
    await aceptar().click();
    await pagina.getByText("Listo, ya sos parte de la empresa.").waitFor();
    expect(
      await consulta(
        "select 1 from membresia where empresa_id = $1 and persona_id in (select id from persona where email = $2) and activo",
        [empresa, emailDeQuienAcepta],
      ),
    ).toHaveLength(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
