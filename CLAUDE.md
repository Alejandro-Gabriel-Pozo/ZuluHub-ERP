# Pedernal ERP: instrucciones para agentes

Idioma: español rioplatense. El dueño define el negocio y no programa; la calidad técnica es responsabilidad del ingeniero.
Las decisiones están en el repositorio de documentos (ADR 001 a 008 y casos de uso) y en `arquitectura/decisiones/registro/`.

## 1. Autoridad y estado de cada regla

Si dos instrucciones chocan, gana la de número menor. Si igual no se resuelve, frená y devolvé una pregunta al orquestador.

1. Restricciones de seguridad y de plataforma que no admiten excepción (secretos, producción, aislamiento entre empresas).
2. Excepciones de seguridad que el dueño autorizó expresamente y quedaron registradas (lista cerrada; hoy, las de producción en §2).
3. Decisiones de negocio del dueño, registradas (`arquitectura/decisiones/registro/`; actas literales en `arquitectura/decisiones/autorizaciones-del-dueno.md`). Una posterior reemplaza a una anterior solo si el dueño sabía que la cambiaba (§3, «Quién decide»).
4. Esta guía y los documentos de detalle a los que remite.
5. La arquitectura que ya está en el código y en `test/arquitectura/`.
6. Las convenciones del código vecino.

Una decisión de negocio no levanta una restricción de seguridad: solo la levanta una excepción registrada como tal.

Cada regla lleva UNA etiqueta:
**[BLOQUEA: prueba]** un chequeo mecánico falla si se la rompe, entera; **[PROCESO]** es regla humana, sin chequeo;
**[PROCESO; evidencia: prueba]** es humana, y una prueba comprueba solo la parte que se nombra; **[DEUDA]** se mide pero no bloquea todavía (presupuesto por archivo que solo baja, vence en 90 días como máximo).
Una regla nueva se justifica por el fallo que previene y trae su chequeo; la historia (fechas, PR, quién la pidió) va al registro, no acá.

El detalle, los casos reales y lo que cada chequeo NO ve están en `arquitectura/operaciones/limites-de-los-chequeos.md`: leé la sección antes de tocar esa área.

## 2. No negociables

- **[PROCESO; evidencia: `gitleaks`] Secretos.** Nunca se escriben valores acá ni en el repo (`.env`, claves, cadenas de conexión). Las maneja el dueño en Vercel y Neon; el código solo declara y valida nombres.
- **[BLOQUEA: `workflows-y-neon.test.ts`] Producción: los workflows.** Solo los workflows de `CON_CADENA_DEL_DUENO` (esa prueba) pueden usar la cadena del dueño de una base; todo otro la tiene prohibida. La lista y el detalle por workflow viven SOLO en `arquitectura/operaciones/workflows-de-cliente.md`.
  Ningún workflow distinto de `migrar.yml` y de las excepciones de abajo escribe en una rama `production` de Neon (Pedernal `frosty-pond-14815728`; Hoteles del Neuquen `withered-mode-13099736`), y ninguno crea, borra, resetea o restaura sus ramas o snapshots, salvo la rama de respaldo que crea `migrar.yml`. **Todo lo que no está autorizado está prohibido.**
  - `migrar.yml`: única vía de migraciones a producción; con aprobación del dueño y snapshot previo obligatorio (si no se puede crear, no se migra).
  - Workflows de cliente: pueden escribir solo en la base del cliente dedicado Hoteles del Neuquen (Environment `cliente-hdn`), nunca en `frosty-pond-14815728` ni en `flat-flower-36030007`, y solo lo que fija la prueba propia de cada uno.
  - `cargar-entorno.yml`, solo con el Environment `produccion` (DEC-CI-012): a mano, desde `main`, con la frase `CARGAR PRODUCCION` y la aprobación del dueño en cada corrida. Instala en la base la clave de contexto y carga en Vercel las variables que falten, sin sobrescribir.
    Con la casilla «dar login a los roles», además, da LOGIN a los roles de la aplicación con contraseñas nuevas que escribe en Vercel, BORRA de Vercel las variables que la aplicación prohíbe y corre `migrar --preparar-roles`; solo con esa casilla se corta antes si hay migraciones pendientes. No es vía de migraciones: esa sigue siendo solo `migrar.yml`.
    No usa `NEON_API_KEY` (no toca ramas ni snapshots) y comparte el grupo de concurrencia con `migrar.yml`. Su opción `cliente-hdn` NO tiene excepción: no se usa.
  - `respaldar-cliente.yml`: copia de SOLO LECTURA; puede leer además la producción de Pedernal con su frase `RESPALDAR PRODUCCION`. `probar-restauracion-de-cliente.yml` no usa la cadena del dueño ni Neon: restaura solo en un Postgres descartable del runner.
  - Los de cliente se corren a mano, desde `main`, con su frase y con la aprobación del dueño en cada corrida; no migran, no usan `NEON_API_KEY` ni tocan ramas o snapshots. Un cliente nuevo con base propia no hereda ninguna excepción: se pide al dueño.
- **[PROCESO; evidencia: `workflows-y-neon.test.ts` no ve el uso del MCP por una sesión] Producción: las sesiones.** Ninguna sesión ni herramienta (incluido el MCP de Neon) ejecuta SQL de escritura contra `production` ni crea, borra, resetea o restaura sus ramas o snapshots; usan Neon en solo lectura o contra `preview`.
  Borrar o resetear una rama de Neon y restaurar (a un instante o desde un snapshot) lo hace solo el dueño, en la consola. Si tu trabajo necesita producción, frená y devolvé una pregunta al orquestador: ninguna sesión tiene autorización para escribir en producción.
- **[PROCESO; evidencia: `lista-de-permitidos.test.ts` solo cubre la validación de datos] Todo nace cerrado (denegar por defecto).** Nada se habilita sin declararlo, autorizarlo y dejar rastro; ante un error o una duda el sistema cierra (fail closed).
  La validación de un dato declara lo que se PERMITE (conjunto, largo, forma), nunca lo que se prohíbe: lo que nadie pensó en prohibir pasa. Las capacidades son opt-in, con el mínimo privilegio.
  Un módulo «en desarrollo» no da permisos a nadie; sin sucursal elegida nunca se asume «todas»; la barra que no puede leer permisos no muestra la entrada. Eximidos con lista exacta: `set-cookie.ts` y `saneamiento.ts` de ARCA; uno nuevo requiere aprobación del dueño. Lo que el chequeo no ve está en el encabezado de `lista-de-permitidos-apoyo.ts`.
- **[PROCESO; evidencia: reglas de `arquitectura/lint-dinero.cjs` contra conversiones forzadas de los tipos de dinero] Dinero.** Nunca `number` para importes: texto decimal en la frontera (ADR-006), moneda explícita y redondeo definido.
- **[PROCESO] Cambios de datos.** Todo cambio de datos: transacción, idempotencia, aislamiento por empresa y auditoría en la misma transacción.
- **[BLOQUEA: `reglas.test.ts`] Capas.** La herramienta de acceso a datos solo se importa en `src/adaptadores/postgres` y `src/modulos/*/persistencia`. Los dominios no importan Zod, React ni Next. Entre módulos se entra solo por `publico.ts`.
- **[PROCESO] Migraciones.** SQL revisado; avisar antes de cualquier cambio destructivo.
- **[BLOQUEA: `uuid-v7-tablas-nuevas.test.ts`] UUID v7 en tablas nuevas, nunca retroactivo.** Desde la migración 0180, un `CREATE TABLE` con columna `id uuid` usa `DEFAULT uuidv7()`. Las anteriores no se tocan, y nunca se reescribe el id de una fila que ya existe (rompe toda referencia hacia ella).
  Cambiar el `DEFAULT` de una tabla existente no entra en esta regla: es una decisión aparte.
- **[PROCESO] Interfaz sobria.** No agregues textos, etiquetas, avisos ni ayudas visuales por iniciativa propia: usá primero textos ya
  aprobados y, si el control comunica el motivo con su estado y un texto existente, no dupliques la indicación. Ante la ambigüedad, el cambio mínimo,
  reversible y con menos texto, con el supuesto asentado y confirmación antes de ampliar. Una pantalla terminada no se modifica porque muestre una
  acción que el servidor rechazará: mientras valide bien, devuelve el motivo al intentarla, sin replicar reglas del backend ni trabajo por cada
  combinación de estado, sucursal y permiso; solo se toca ante confusión importante, acción peligrosa o mejora explícita de la entrega. Mensaje genérico
  («esta acción no está permitida», «algo ocurrió») antes que uno por acción; lo específico solo si importa.

## 3. Cómo trabajar

- **[PROCESO] No supongas.** Si el pedido es ambiguo o falta información, no decidas: devolvé las **preguntas pendientes** al orquestador y seguí solo con lo que no depende de la respuesta.
  Se pregunta lo que cambia qué se construye, cómo se comporta, los datos, el dinero, los permisos, los textos que ve el cliente o la prioridad. Lo puramente interno sigue la convención que ya existe; si no hay convención y la elección tiene consecuencias, se pregunta.
  Si no podés frenar (y no es una regla de negocio: «Quién decide»), elegí la opción más chica y reversible y marcala **SUPUESTO** con cuánto cuesta revertirla: el orquestador la trata como pregunta pendiente.
- **[PROCESO] Quién decide.** Previene: construir como decidido por el dueño algo que no decidió, o volver a preguntarle lo que ya respondió.
  - Antes de proponer una regla, buscá si el dueño ya la decidió y citá fecha y fuente.
  - Separá siempre «lo decidió el dueño» de «supuesto» o «recomendación». Un supuesto no pasa a ser decisión porque nadie lo contestó.
  - Si dos decisiones se contradicen, vale la última SOLO si el dueño sabía que cambiaba la anterior; si no está claro, preguntale con las dos citas.
  - Una regla de la norma no se convierte sola en un bloqueo del sistema.
  - La sesión no decide por el negocio: si falta una regla de negocio, devolvé la pregunta con opciones y no la construyas. Lo técnico (que no se duplique plata, permisos en el servidor, datos separados por empresa) sí lo resuelve sola.
- **[PROCESO] Negocio vs aplicación.** Antes de preguntar al dueño, clasificá: lo del NEGOCIO (política de operación que se ve en el momento: cómo se salda un saldo a favor, qué impresora usa, cuántos mozos) se DISEÑA FLEXIBLE y se documenta;
  solo se pregunta lo de la APLICACIÓN (qué se construye, modelo de datos, dinero que la app impone, permisos, textos al cliente).
  Va flexible solo si la app permite cualquiera de las opciones sin imponer ninguna; si tiene que imponer una, se pregunta con las opciones y no se construye («Quién decide»).
- **[PROCESO] Alcance cerrado.** Se hace solo lo pedido; lo que no está en la lista no se hace. Si ves algo más (mejora, riesgo, deuda), anotalo en «Hallazgos aparte» sin tocarlo. Entre quedarse corto y agrandar, quedarse corto.
- **[PROCESO] Cambios mínimos.** Cambios mínimos y enfocados; no inventar librerías ni APIs; avisar antes de sumar una dependencia.
- **[BLOQUEA: `fuente-unica.test.ts`, `fuente-unica-limites-de-division.test.ts`; lo que estas pruebas no ven es PROCESO] Una regla, un lugar.** Un mismo límite o cálculo no se escribe en dos lugares. Antes de crear una función, regla o constante, buscá si ya tiene dueño (registro de contratos, `primitivas/`, el `publico.ts` del módulo).
  El largo máximo y el conjunto permitido de un dato viven una vez, en su primitiva; dominio, esquemas, pantallas y PDF la importan. Los topes de dividir la cuenta viven en `src/primitivas/cuentas/limites-de-division.ts`.
  Una abstracción se extrae cuando dos módulos reales la necesitan (ADR-014), no antes. Lo existente que no cumple es deuda con presupuesto por archivo.
- **[BLOQUEA: `decisiones-familias.test.ts`, `decisiones-cuota.test.ts`] Decisiones.** Toda decisión nueva lleva su familia: `DEC-<FAM>-<NNN>`, con contador por familia (lista cerrada en `arquitectura/decisiones/familias.json`).
  Un PR agrega como máximo 5 decisiones de negocio (`DINERO`, `PERMISOS`, `COMERCIAL`) y 10 técnicas pendientes de OK, desde la fecha de `arquitectura/decisiones/cuota.json` (`vigente_desde`); `npm run decisiones:verificar --base` falla si se pasa.
  Si se pasa: preguntar al dueño antes de construir, reusar una decisión existente o pedir su excepción (id, fecha y fuente en `excepciones`).
- **[PROCESO; evidencia: `reglas.test.ts`] Justificar cada regla, abstracción y convención.** Se justifica por la ambigüedad que elimina, la categoría concreta de fallos que previene o el costo de agregarla después. La justificación es verificable (un chequeo que falla si se la quita)
  y va junto a la regla, en una línea. Una regla nueva de arquitectura trae su violación inyectada en `test/arquitectura/reglas.test.ts`. Al cerrar un tramo, revisá las reglas que sumaste: si perdieron su motivo, se eliminan o se simplifican.

## 4. Textos y pantallas

Las listas de pendientes `alcanzabilidad.json` (entradas `huerfana`), `paginas-sin-ficha.json` y `paginas-sin-recorrido.json` (en `arquitectura/pantallas/`) tienen `vence` ≤ 90 días y una cuenta máxima fija en su prueba que solo baja. Fallan: una entrada vencida, una que ya no corresponde (ya tiene acceso, ficha o recorrido, o apunta a algo que no existe) y una nueva sin cubrir.

- **[DEUDA; objetivo] Textos y pantallas declarados.** Todo texto que ve el cliente se declara en `src/capacidades/vocabulario/catalogo-*.ts` con `usos` y `fuente` (un `DEC-` aceptado, o `HEREDADO` solo para la línea base); toda pantalla tiene su ficha en `src/capacidades/pantallas/`.
  Hoy `declaracion-de-pantallas.test.ts` mide y NO bloquea, ni lo existente ni lo nuevo: por eso rige para todo texto o pantalla nuevo como regla de proceso, y se activa por tramos (la ficha por página sí bloquea, abajo).
  Fuente aceptable: una decisión del dueño, o la aceptación del orquestador (filas 173 de textos y 174 de pantallas) asentada en un DEC con `quien: "padre"`. Lo que cambie dinero, permisos, un texto fiscal o legal,
  contradiga una decisión, sea una palabra de negocio nueva o una función de negocio nueva va al dueño. «Lo aprobó el backend» no es fuente. Sin fuente verificable no se agrega: va a preguntas pendientes. Plantilla del inventario: `arquitectura/pantallas/LEEME.md`.
- **[BLOQUEA: `campos-con-dato.test.ts`] Sin dato registrado no hay campo.** Todo campo de entrada de `apps/web` y `apps/plataforma` es un componente de campo con la prop `dato`, y ese dato está en `src/capacidades/datos/registro.ts`.
  Un `<input>`, `<textarea>` o `<select>` crudo, o sus evasiones (`createElement`, `innerHTML`, alias, tag dinámico), fallan. Lo existente es deuda con vencimiento (`campos-sin-dato--*` en `arquitectura/deuda/registro.json`).
- **[BLOQUEA: `alcanzabilidad.test.ts`] Alcanzabilidad.** Toda página tiene una fila de menú o un enlace desde otro archivo, o figura en `arquitectura/pantallas/alcanzabilidad.json` como `entrada` (se llega desde afuera, con motivo) o `huerfana` (deuda con motivo).
- **[BLOQUEA: `ficha-obligatoria.test.ts`] Ficha por página.** Toda página figura en los `archivos` de una ficha, o en `arquitectura/pantallas/paginas-sin-ficha.json` (pendiente).
- **[BLOQUEA: `recorrido-por-pantalla.test.ts`] Recorrido por pantalla.** Toda página a la que apunta una función `CON_PANTALLA` la visita un recorrido real (`test/recorrido/*.recorrido.ts`), o está en `arquitectura/pantallas/paginas-sin-recorrido.json` (deuda: vence en 90 días y la cuenta solo baja).
  Un PR que agrega una capacidad de usuario trae su recorrido (menú → función).
- **[BLOQUEA: `funciones-con-pantalla.test.ts`] Registro de funciones.** Todo caso de uso o consulta declarado (cada `DECLARACIONES…` de `src/`) figura en `arquitectura/pantallas/funciones.json` como `CON_PANTALLA` (con su `ruta`) o `SOLO_SERVIDOR` (con motivo, tramo y `vence` ≤ 90 días).
  Lo que ya no tenía pantalla al activarse la regla es `SOLO_SERVIDOR` con `legada: true`: deuda cuya cuenta por área es exacta y solo baja (`arquitectura/deuda/funciones-sin-pantalla.json`).

## 5. Antes de entregar

- **[PROCESO; evidencia: `previo.test.ts` fija los pasos y su orden] Flujo de `previo`.** `npm run previo` (con `npm run previo -- <módulo>` si no infiere el módulo del diff) corta en la primera falla, en este orden: formato, código muerto (knip), arquitectura, arquitectura contra la base, tipos y lint (a la vez si la máquina tiene memoria), composición, `test/arquitectura` y las pruebas del diff, incluidas las de integración de los módulos que consumen un contrato que cambiaste.
  - Si el PR todavía no corrió `previo`: 1) traé la integración con merge; 2) corré `previo`; 3) empujá.
  - **Sin repetir `previo` después de reintegrar:** si el PR ya corrió `previo` completo y `main` avanzó, 1) traé la integración; 2) NO repitas `previo`; 3) empujá; 4) el CI valida el merge. Se corren solo las pruebas puntuales de los archivos con conflicto y se avisa en el PR.
  - **Excepción de tiempo:** si el último paso de `previo` (`vitest related`, las pruebas del diff) pasa de 20 minutos, se puede empujar con todos los pasos anteriores en verde y dejar que el CI corra esas pruebas, avisándolo en la descripción del PR con lo que sí se corrió.
  - El gate completo (`npm run gate`) lo corre el CI; local, solo para reproducir una falla del CI.
- **[PROCESO] Apps.** Si tocás `apps/web/ui`: `npm run test:componentes` (Chromium real: axe, foco y envío; el CI lo corre en el job `componentes`; con un Chromium propio, `PEDERNAL_NAVEGADOR=<ruta del ejecutable>`).
  Si tocás `apps/web`: `npm run test:recorrido` (app real, Chromium y Postgres; necesita `npm run build:web`). Previene: un `Boton` sin `"use client"` rompe «Emitir» en el navegador (React #441) y ninguna prueba unitaria lo ve.
- **[BLOQUEA: `pruebas-sin-azar.test.ts`] Pruebas sin azar:** no afirmar `.not.toMatch(/1000|…/)` ni `.not.toContain("77")` sobre un `JSON.stringify(...)` (los UUID al azar lo rompen); se miran las claves o un valor exacto.
- **[BLOQUEA: `topes-de-tiempo.test.ts`] Topes de tiempo:** las pruebas que recorren archivos o lanzan procesos corren con 60 s de tope (`test/integracion/topes.ts`).
- **[BLOQUEA: `grupos-de-mutacion.test.ts`] Mutación por nivel:** todo grupo de `arquitectura/mutacion/*.json` declara su `nivel`; el umbral sale de `arquitectura/niveles-de-mutacion.json` (DINERO_EXACTO 100 %, CRITICO 95 %, SERVIDOR 80 %, PANTALLA 60 %). Un grupo nuevo sin nivel falla.
- **[BLOQUEA: `relajaciones-de-pruebas.test.ts`] Recortes de pruebas:** todo recorte (copias de Estabilidad, umbrales menores que 100 %, sin carga, concurrencia con dos actores) figura en `arquitectura/deuda/relajaciones-de-pruebas.json` con quién lo decidió, motivo, condición para restaurarlo y revisión en 90 días como máximo.

## 6. CI y rama principal

El detalle de los workflows y los controles está en `arquitectura/operaciones/ci.md` (incluye qué cae en cada nivel de mutación, los datos con lectores medidos, los reintentos y el aviso de la nocturna): leelo antes de tocar el CI o un archivo de datos que una prueba lee.

- **[BLOQUEA: `planificar-ci-liviano.test.ts`, `evaluar-gate.test.ts`] CI liviano solo hacia la rama de integración (DEC-CI-013).** Un PR hacia `integracion/2026-12` corre lo estático, el guardián, la seguridad y las pruebas completas; la web solo si el cambio la toca; de la mutación solo los grupos `DINERO_EXACTO` que el cambio alcanza, sin Estabilidad ni CodeQL.
  El PR final de esa rama a `main` corre todo. Un PR de otra rama hacia `main` nunca es liviano. Previene: gastar todo el CI en cada PR que se acumula.
- **[PROCESO] No se cambia la base de un PR.** El «Gate» verde del CI liviano queda en el commit y GitHub no vuelve a correr al cambiar la base. Si hubo que cambiarla, pasá el PR a borrador y volvé a marcarlo listo antes de mergear.
  El orquestador lo verifica al mergear: no mergea con un evento `base_ref_changed` (`issues/{n}/events`) posterior al último «Gate» verde.
- **[PROCESO; evidencia: `parar-la-linea.test.ts` comprueba que la nocturna exista y que esta guía la nombre] Parar la línea.** Si la nocturna de `main` (`ci.yml`, `schedule` 06:17 UTC: corre todo) está roja, no se mergea producto hasta que esté verde o explicada;
  el orquestador la mira cada mañana, y también la de la rama de integración (`nocturna-de-integracion.yml`; con esa roja no se mergea hacia la rama ni el PR final). GitHub dispara ese `schedule` con demora: las corridas salieron entre las 14:35 y las
  18:09 UTC (media tarde), no a las 06:17; cuenta la más reciente que haya terminado. Un PR en borrador no entra en esta cuenta.
- **[BLOQUEA: el Gate del CI] Borradores.** Un PR en borrador corre solo lo rápido y su Gate FALLA mientras sea borrador; al marcarlo «listo para revisión» corre todo. `compat-con-main` es check requerido de `main`.
- **[BLOQUEA: `reintento-por-runner-caido.test.ts`] Reintentos.** Solo se reintenta, una vez, un fallo inequívoco de infraestructura (runner caído, red al preparar el job); nunca una falla de prueba.
- **[PROCESO] Mergeá explícito.** Los PR que tocan workflows, `CLAUDE.md`, `ci.yml`, `.gitleaks.toml` o la maquinaria del guardián solo se mergean con el «mergeá» explícito del dueño.

## 7. Infraestructura

- Vercel: proyecto `pedernal-erp` (equipo `alepozod`), funciones en `gru1`, carpeta raíz `apps/web` (Next, npm workspaces). Vercel lee `apps/web/vercel.json`. El despliegue sigue deshabilitado (`git.deploymentEnabled: false`) hasta que el dueño apruebe el primer despliegue
  [BLOQUEA: `vercel-json.test.ts`]. La compilación nunca migra. Guía de puesta en marcha: `apps/web/PRIMER-DESPLIEGUE.md`.
- Neon: producción Pedernal y base del hotel (ids en §2); preview y desarrollo = `flat-flower-36030007`, rama `preview` (su rama `production` vieja tiene datos de prueba y no es la de los clientes). Región `aws-sa-east-1`, Postgres 18.
  La rama `production` de Pedernal hoy NO está protegida (exige plan pago); al pasar a un plan pago: protegerla antes del primer cliente real.
