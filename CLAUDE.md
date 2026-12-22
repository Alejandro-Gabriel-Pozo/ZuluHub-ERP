# Pedernal ERP: instrucciones para trabajar en este repositorio

Idioma: español rioplatense. El dueño define el negocio y no programa; la calidad técnica es responsabilidad
del ingeniero. Las decisiones están en el repositorio de documentos (ADR 001 a 008 y casos de uso).

## Antes de entregar

- Antes de entregar, solo comprobaciones rápidas locales: `npm run typecheck`, `npm run format:check`, `npm run lint`, `npm run analizar:muerto` (knip),
  `npm run arquitectura` (y sus controles contra la rama base y las pruebas de `test/arquitectura`, que ese comando no corre), las pruebas de composición
  (`src/composicion`) y las pruebas de lo que tocaste, incluidas las de integración de los módulos que
  consumen un contrato que cambiaste (campo obligatorio, error nuevo, firma). Todo eso lo corre, cortando en la primera falla, **`npm run previo`** (los pasos baratos que más fallan primero; tipos y lint a la vez si la máquina tiene 14 GB o más, y de a uno si no)
  (con `npm run previo -- <módulo>` si no puede inferir el módulo del diff); antes de empujar, traé la integración con merge y corrélo de nuevo. El gate completo
  (`npm run gate`) lo corre el CI; local, solo para reproducir una falla del CI. Motivo: el gate completo local tarda unos 20 minutos y repite lo que ya corre el CI
  (dueño, 17/11/2026, «4.-si»). `previo` (dueño, 26/11/2026, «Sí a las dos, a tu recomendación») previene las 26 ejecuciones rojas del CI en dos días por olvido local
  (knip, arquitectura o composición no corridas: #612 en 4 rondas, #621, #603) y los choques entre PR en paralelo (#619 contra una prueba nueva de #617). Chequeo:
  `test/arquitectura/previo.test.ts` (falla si falta el script o alguno de esos pasos, con una violación inyectada por cada uno).
  **Excepción de tiempo (dueño, 26/11/2026, «Si»):** si el último paso de `previo` (`vitest related`, las pruebas del diff) pasa de 20 minutos, se puede empujar con todos los pasos
  anteriores en verde y dejar que el CI corra esas pruebas, avisándolo en la descripción del PR con lo que sí se corrió. Se reintegra la integración solo si hay conflicto o si lo que entró
  toca los archivos propios (el CI corre sobre el resultado del merge). Previene: las vueltas largas de `previo` y las reintegraciones reiniciaban 20 minutos o más por PR. Chequeo: `previo.test.ts`
  afirma que los pasos fijos van siempre antes de las pruebas del diff, así que la excepción solo puede alcanzar a ese último tramo; que se avise en el PR es proceso, no un test.
  **Sin repetir `previo` después de reintegrar (dueño, 26/11/2026):** si un PR ya corrió `previo` completo, no se repite después de traer la integración; se empuja directo, el CI hace el resto y solo se corren las pruebas puntuales de los archivos con conflicto. Previene: las reintegraciones reiniciaban 20 minutos o más por PR. Chequeo: proceso (se avisa en el PR); `previo.test.ts` solo afirma que `CLAUDE.md` lleva la regla.
- Cambios mínimos y enfocados; no inventar librerías ni APIs; avisar antes de sumar una dependencia.
- La mutación exige 100 % en el cálculo puro de dinero, 95 % en lo crítico, 80 % en servidor y dominio y 60 % en las pantallas (ver «Mutación por nivel»); un grupo nuevo declara su `nivel`.
- Si tocás `apps/web/ui`, corré también `npm run test:componentes` (Chromium real: axe, foco y envío; el CI lo corre en el job
  `componentes`). Un entorno que ya trae su propio Chromium lo indica con `PEDERNAL_NAVEGADOR=<ruta del ejecutable>`.
- Si tocás `apps/web`, corré también `npm run test:recorrido` (app real, Chromium y Postgres; necesita `npm run build:web` hecho). Previene: un `Boton`
  sin `"use client"` rompe «Emitir» en el navegador (React #441) y ninguna prueba unitaria lo ve; lo cubre el job `recorrido` del Gate.
- Una regla nueva de arquitectura trae su violación inyectada en `test/arquitectura/reglas.test.ts`.
- **CI liviano RETIRADO (dueño, 25/11/2026; retirado el 27/11/2026).** El CI liviano (un PR hacia `integracion/modulos-v2` sin mutación, Estabilidad ni CodeQL, y con la web solo si el cambio la tocaba) existió mientras
  la rama de integración recibía PR de muchas sesiones en paralelo. La rama se RETIRÓ con el PR final (#641, 26/11/2026): los PR van a `main` con su mutación por grafo, la web siempre y CodeQL en todos; la corrida
  NOCTURNA de `main` (el `schedule` de `ci.yml`, 06:17 UTC) corre TODO (toda la mutación, 12 copias de Estabilidad, componentes y recorrido; CodeQL, semanal). Su relajación quedó RESTAURADA en
  `arquitectura/deuda/relajaciones-de-pruebas.json` (`ci-liviano-en-pr-a-integracion`). Previene: que el recorte vuelva sin que nadie lo decida. Chequeo: `test/arquitectura/planificar-ci-liviano.test.ts` (nunca sale el perfil
  `liviano`) y `relajaciones-de-pruebas.test.ts` (el registro dice lo que hace el código y `codeql.yml` corre en todos los PR).
- **Parar la línea (dueño, 17/11/2026, ampliada el 25/11/2026; reescrita el 26/11/2026 al retirar la integración).** Si la nocturna de `main` (`ci.yml`, `schedule` 06:17 UTC: mutación
  completa, incluido el guardián, y 12 copias de Estabilidad) está roja, no se mergea producto hasta que esté verde o explicada; el orquestador la mira cada mañana
  (`gh run list --workflow ci.yml --event schedule --branch main --limit 1`). GitHub dispara ese `schedule` con 8 a 12 horas de demora: las corridas del 22 al 26/11/2026 salieron entre las 14:35 y las
  18:09 UTC (media tarde), no a las 06:17; la corrida que cuenta cada mañana es la de la tarde anterior, y por eso se mira la más reciente que haya terminado. Previene: un fallo del guardián o de la mutación que los PR ya no corren (solo la nocturna lo ve) quede escondido bajo
  merges nuevos. Chequeo: `test/arquitectura/guardian-en-pr.test.ts` (que la nocturna corra todo) y `test/arquitectura/parar-la-linea.test.ts` (que `ci.yml` tenga el `schedule` diario y que no haya una nocturna de integración que
  se dispare sola sobre una rama que ya no existe); que el orquestador la mire es proceso, no un test. Un pull request en borrador no entra en esta cuenta: su Gate falla hasta que se lo marca listo (ver «Borradores, compatibilidad con `main` y reintento del CI»).
  **La nocturna avisa (dueño, 19/12/2026, «Sí, siempre que la corrida nocturna avise cuando falla y no falle en silencio»).** `aviso-de-nocturna-roja.yml` abre un issue, o comenta en el abierto, cuando el `schedule` del CI en `main` no termina en verde, y menciona y asigna al dueño. No cubre que GitHub no dispare el `schedule`: la mirada de la mañana sigue. Previene: una nocturna roja que falla en silencio. Chequeo: `test/arquitectura/aviso-de-nocturna-roja.test.ts`.
- **Borradores, compatibilidad con `main` y reintento del CI (dueño, 01/12/2026, «Si»).** Un pull request en BORRADOR corre solo lo rápido (estático, guardián, seguridad, flujos, dependencias y el plan de mutación); las pruebas con Postgres, Estabilidad, la mutación, la web, los
  componentes y el recorrido llevan `if: github.event.pull_request.draft != true`, y el Gate FALLA mientras el pull request sea borrador (nunca «verde» ni mergeable sin que lo pesado haya corrido); al marcarlo «listo para revisión» (`ready_for_review`) corre todo.
  `compat-con-main.yml` publica el estado «compat-con-main» (lo rápido de arquitectura sobre el merge con la `main` de hoy) en cada pull request listo, al empujar y cada vez que `main` avanza. Verifica en un job con solo `contents: read`, sin token ni caché (corre código del pull request) y publica desde OTRO job sin checkout (un pull request no puede falsificar estados); el dueño lo suma como check requerido en el ruleset de `main`.
  `reintento-por-runner-caido.yml` reintenta UNA vez (`gh run rerun --failed`) un CI fallido en su intento 1 solo si todos los jobs fallidos propios tienen «The hosted runner lost communication» o «received a shutdown signal»; nunca por una prueba. Previene: ~una hora de máquina por push a un
  borrador, un choque con `main` que nadie ve hasta mergear (#681 contra el PR de stock valorizado, 30/11/2026) y un PR rojo por una máquina caída que alguien reintenta a mano. Chequeo: `gate-coincide-con-ci.test.ts`, `evaluar-gate.test.ts`, `compat-con-main.test.ts` y `reintento-por-runner-caido.test.ts`, con una violación inyectada por caso.
- **Pruebas sin azar (dueño, 01/12/2026, «Si»).** Una prueba no afirma `.not.toMatch(/1000|…/)` ni `.not.toContain("77")` sobre un texto de `JSON.stringify(...)`: los UUID al azar del mismo JSON contienen esos dígitos de vez en cuando y la prueba falla sin que nada cambie (#681, 30/11/2026); se miran las
  claves (`Object.keys`) o un valor exacto. Lo existente es deuda con presupuesto por archivo que solo baja y vence en 90 días como máximo (`arquitectura/deuda/pruebas-sin-azar.json`). Chequeo: `test/arquitectura/pruebas-sin-azar.test.ts`, con una violación inyectada por caso.
  Los catálogos congelados (`src/capacidades/vocabulario/congelado/` y `src/capacidades/modulos/congelado/`) son un archivo por parte y por módulo, no una línea con todo: dos pull requests que tocan módulos distintos no chocan (se regeneran con `ACTUALIZAR_CONGELADO=1`, ver el encabezado de cada `catalogo.partes.test.ts`).
- **Topes de tiempo de las pruebas que recorren archivos (dueño, 01/12/2026, «Si»).** Toda prueba de `test/arquitectura/` e `test/integracion/`, y cualquier otra que lista el repositorio o lanza un proceso (`globSync`, `readdirSync`, `execFileSync`…), corre con 60 s de tope en vez de los 5 s de vitest
  (`test/integracion/topes.ts`, que lo aplica a cada archivo antes de correrlo); una pasada con los runners saturados no la rompe (`menu-por-areas > ningún archivo de la web la nombra` midió 5.054 y 5.307 ms el 01/12/2026, rompió el CI de `main` y bloqueó `compat-con-main` dos veces). Un colgado real sigue fallando, a los 60 s.
  Chequeo: `test/arquitectura/topes-de-tiempo.test.ts` (violación inyectada por cada API que recorre y la comprobación sobre todas las pruebas reales).
- **Datos con lectores medidos en el plan de la mutación (dueño, 01/12/2026, «Si» a las medidas 1 a 3 de reducir el costo del CI).** Un pull request que solo cambia un archivo de datos (`arquitectura/pantallas/funciones.json`, `arquitectura/deuda/*.json`, el registro de decisiones, los catálogos congelados, workflows que no son `ci.yml`) ya no corre los 145 grupos por «lo que el grafo no explica»:
  corre solo los grupos de las pruebas que LEEN ese dato, según `arquitectura/lecturas-de-datos.json`, que sale de una MEDICIÓN (`arquitectura/trazar-lecturas.cjs` anota qué abre cada prueba y `arquitectura/verificar-lecturas-de-datos.cjs` lo compara; en el job `pruebas` de cada pull request, al terminar la corrida, `test/integracion/lecturas-de-datos-global.ts`
  falla si una prueba abrió un dato no declarado). Se regenera con la suite de Node entera (`NODE_OPTIONS="--require ./arquitectura/trazar-lecturas.cjs" TRAZA_SALIDA=/tmp/traza.tsv PEDERNAL_SIN_INTEGRACION=1 npx vitest run --project node` y `node arquitectura/verificar-lecturas-de-datos.cjs --escribir /tmp/traza.tsv`). Sigue corriendo TODO (fail-closed): un dato que el mapa no declara, un dato borrado, el código y los contratos del guardián,
  los grupos de mutación y sus niveles, `package-lock.json` y `ci.yml`. Un cambio de código del guardián dispara el guardián; uno del dominio del dinero, su grupo. Medido sobre los 13 pull requests del 01/12/2026: 9.134 → 5.116 min declarados de mutación (−44 %); lo que un PR deja de correr lo corre la nocturna de `main`.
  Previene: ~4.000 min de máquina por día en grupos que un archivo de datos no puede cambiar. Chequeo: `test/arquitectura/lecturas-de-datos.test.ts` y `test/arquitectura/planificar-mutacion-datos.test.ts` (violación inyectada por caso).
- **Reintentos de la infraestructura del CI (dueño, 01/12/2026).** `reintento-por-runner-caido.yml` reintenta UNA vez también un job que falló SOLO en un paso de preparación (preparar el job, checkout, Node, instalación, Chromium) con «Connection timed out», «Temporary failure in name resolution» o «TLS handshake timeout» en su log; los jobs que instalan Playwright configuran antes `apt` con reintentos y tope de espera
  (`apt-con-reintentos`); `compat-con-main` no verifica en el push a `main` los pull requests de dependabot (se verifican solo en el suyo). Previene: tres rojos de `apt` en un día y ~40 min de máquina por merge. Chequeo: `reintento-por-runner-caido.test.ts`, `apt-con-reintentos.test.ts` y `compat-con-main.test.ts`.
- **Relajaciones de pruebas (dueño, 25/11/2026).** El cliente tendrá 1 o 2 personas operando por sucursal como máximo, así que se corre menos de lo que el CI
  podría correr, con un contador: todo recorte de pruebas (copias de Estabilidad en un PR, umbrales de mutación
  menores que 100 %, sin pruebas de carga ni volumen, concurrencia con dos actores) figura en `arquitectura/deuda/relajaciones-de-pruebas.json` con quién lo decidió, el motivo, la condición
  para restaurarlo y su vencimiento de revisión (≤ 90 días). La nocturna de `main` corre TODO (todas las copias y todos los grupos de mutación) y es lo que respalda lo que un PR recorta.
  Previene: recortes del CI que nadie recuerda ni revisa cuando cambia la escala. Chequeo: `test/arquitectura/relajaciones-de-pruebas.test.ts` (una violación inyectada por caso).
- **Mutación por nivel (dueño, 25/11/2026).** Todo grupo de `arquitectura/mutacion/*.json` declara su `nivel` y el umbral de mutación sale de `arquitectura/niveles-de-mutacion.json`:
  DINERO_EXACTO 100 % (solo el cálculo puro de dinero: importes, redondeo, prorrateo y moneda; rutas `dinero_exacto` de `arquitectura/rutas-sensibles-de-mutacion.json`), CRITICO 95 % (permisos y
  autorización, aislamiento entre empresas, rol público, base de datos y migraciones, fiscal, secretos, costos, el resto del dinero y el guardián; lo que muta `rutas` del mismo archivo TIENE que
  serlo, y el código de `apps/web` que arma pedidos con dinero o cantidades hacia el servidor también), SERVIDOR 80 % (el resto de servidor y dominio) y PANTALLA 60 % (solo grupos con todos sus
  archivos en `apps/web/ui`: el servidor ya decide permisos, validación y dinero). Falta de nivel, DINERO_EXACTO con umbral menor que 100, un grupo de dinero puro que no es DINERO_EXACTO o una
  pantalla con archivos fuera de `apps/web/ui` fallan; en el registro de relajaciones figura cada nivel con umbral menor que 100 (y el 100 % no lleva entrada). Un grupo nuevo sin nivel falla.
  Previene: matar el último mutante de una pantalla con la misma exigencia que el cálculo de un importe. Chequeo: `test/arquitectura/grupos-de-mutacion.test.ts` y `relajaciones-de-pruebas.test.ts`.

## Reglas que no se negocian

- **Commits y pull requests sin líneas de atribución a Claude (dueño, 19/11/2026).** No se agregan `Co-Authored-By: Claude…`, `Claude-Session: …`, «Generated with Claude Code» ni enlaces de sesión en el mensaje de un commit ni en la descripción de un pull request, aunque la herramienta lo sugiera: esta regla del repositorio manda. Previene: ruido en el historial y en las descripciones. Sin chequeo mecánico: es regla de proceso.
- **Variables de entorno y secretos: nunca se escriben valores acá.** Las maneja el dueño en Vercel y Neon.
  El código solo declara y valida nombres.
- Dinero: nunca `number` para importes; texto decimal en la frontera (ADR-006).
- La herramienta de acceso a datos solo se importa en `src/adaptadores/postgres` y `src/modulos/*/persistencia`.
- Los dominios no importan Zod, React ni Next. Entre módulos se entra solo por `publico.ts`.
- Todo cambio de datos: transacción, idempotencia, aislamiento por empresa, auditoría en la misma transacción.
- Migraciones: SQL revisado; avisar antes de cualquier cambio destructivo.
- No hacer commit de `.env`, claves ni cadenas de conexión.
- **Ninguna sesión escribe en la base `production` (dueño, 2026-11-16, «respaldos A»).** Ningún agente, sesión, herramienta (incluido el MCP
  de Neon) ni workflow distinto de `migrar.yml` ejecuta SQL de escritura contra la rama `production` de un proyecto de producción de Neon (Pedernal `frosty-pond-14815728` y Hoteles del Neuquen
  `withered-mode-13099736`) ni crea, borra, resetea o restaura ramas o snapshots de esos proyectos. Borrar o resetear una rama de Neon y restaurar (a un instante o desde un snapshot) lo hace solo
  el dueño, en la consola. Las migraciones llegan a producción solo por `migrar.yml`, con su aprobación y con un **snapshot previo
  obligatorio** (si no se puede crear, no se migra). Las sesiones usan Neon en solo lectura o contra `preview`. Previene: el MCP de Neon
  estaba conectado en modo escritura (borrar proyecto, resetear, restaurar y SQL; medido el 16/11/2026) y la única cerradura era esta frase; y
  una migración destructiva en producción sin punto de retorno. Chequeo: `test/arquitectura/` (tramo T3) falla si un workflow fuera de la
  lista exacta usa `NEON_API_KEY` o `PEDERNAL_DB_DUENO_DIRECTA`, o si alguno llama a borrar, resetear o restaurar de la API de Neon, con
  violación inyectada por cada caso. Lo que **no** puede chequear: el uso del MCP por una sesión (es regla de proceso; la cerradura real es la
  rama protegida de Neon, que bloquea borrar y resetear pero no el SQL ni la restauración).
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
  `desplegar-cliente.yml` (que usa la cadena solo para mirar que la base esté al día y despliega la web del cliente o, con la superficie `consola` y su frase `DESPLEGAR CONSOLA CLIENTE-<CODIGO>`, su consola de plataforma dedicada, con un token de Vercel propio de esa consola) `reemitir-invitacion-de-cliente.yml` (que reemite la invitación del primer gerente: escribe en la base del hotel
  con el login temporal del rol de plataforma, **además escribe un secreto de invitaciones nuevo en el proyecto de Vercel del cliente, pisando el anterior, y despliega la web**) y `ajustar-perillas-de-cliente.yml` (que enciende las perillas del plan del hotel con el login temporal del rol de plataforma:
  solo **inserciones** de ajustes, «la última decisión manda», reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `activar-modulos-de-cliente.yml` (que agrega módulos al plan y a la empresa del hotel y enciende perillas INTERRUPTOR con el login temporal del rol de plataforma: solo **inserciones** y solo con casos de uso de plataforma existentes; los módulos salen de una lista cerrada calculada del catálogo (los `disponible` no obligatorios) y las perillas son todas las INTERRUPTOR del catálogo menos una lista cerrada de excepciones en el código (hoy vacía; `facturar_antes_de_cobrar` entra por decisión del dueño, 10/12/2026), nunca los límites; modos `ver` sin escribir, `aplicar` y `desactivar` con módulos elegidos y `todo`, cada uno con su frase; con auditoría de plataforma y de la empresa) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) y `respaldar-cliente.yml` (**séptimo, dueño, 13/12/2026, «Si confirmo respaldar cliente»**: copia de seguridad a demanda, de SOLO LECTURA; abre una transacción `REPEATABLE READ READ ONLY`, exporta su foto con `pg_export_snapshot` y arma el manifiesto [filas y huella por tabla] DENTRO de esa misma transacción; `pg_dump` vuelca esa misma foto; una restauración de control en un `postgres:18` descartable del runner recalcula el manifiesto y lo compara, y si no coincide no cifra ni sube nada; cifra siempre con `gpg --symmetric AES256` antes de entregar la copia, por artefacto de la corrida y, opcional, a un bucket privado de Cloudflare R2; sin `NEON_API_KEY` ni `NEON_PROJECT_ID`: no crea, borra, resetea ni restaura ramas o snapshots) y `cargar-entorno-consola-de-cliente.yml` (**octavo, dueño, 14/12/2026, «Si»; DEC-CI-004**: pone en marcha la consola de plataforma del hotel en SOLO LECTURA, en `consola-hdn.pedernal.com.ar` y el proyecto de Vercel `pedernal-plataforma-hdn`; da login con vigencia de 90 días **solo** a `pedernal_plataforma_lectura` y a `pedernal_autenticacion_plataforma` —**nunca** a `pedernal_plataforma`, que sigue sin login: si lo tuviera, no se carga nada— e instala una clave de contexto propia de la consola; escribe sus variables en Vercel sin que nadie vea ningún valor; modos `ver` sin escribir y `aplicar` con su frase `CARGAR CONSOLA CLIENTE-HDN`; su única DDL es `ALTER ROLE … LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` sobre esos dos roles; sin `NEON_API_KEY` ni snapshot) y `cargar-materias-primas-de-cliente.yml` (**noveno, dueño, 16/12/2026, «si tiene mi mergea» y «cuando este verde mergees, asi puedo correr el CI»; DEC-CAT-068**: carga las materias primas del hotel con los casos de uso del catálogo y del stock (`crearProductoRapido` y `controlarArticulo`); mismo patrón que la carta: la cadena del dueño solo LEE la identidad y crea y borra el login efímero `carga_tmp_<hex>`, miembro de `pedernal_app`, que escribe solo por los casos de uso y a nombre de la persona del contexto; modos `ver` sin escribir y `aplicar` con su frase `CARGAR MATERIAS PRIMAS CLIENTE-HDN` + los 8 primeros dígitos del id de la empresa; solo agrega: lo ya cargado se saltea y un nombre repetido con otro id se rechaza sin escribir; sin `NEON_API_KEY` ni snapshot; sus cerraduras las fija `workflow-cargar-materias-primas-de-cliente.test.ts`) pueden usar `PEDERNAL_DB_DUENO_DIRECTA` de **un solo** ambiente:
  `cliente-hdn`, la base del cliente dedicado Hoteles del Neuquen (`withered-mode-13099736`), **nunca** `flat-flower-36030007` ni `frosty-pond-14815728`. **Ampliación para el respaldo (dueño, 14/12/2026, «Si lo apruebo y mergear...»; DEC-CI-003):** `respaldar-cliente.yml`, y SOLO él, puede usar además la `PEDERNAL_DB_DUENO_DIRECTA` del Environment `produccion` (Pedernal, `frosty-pond-14815728`; el mismo de `migrar.yml`), con su frase `RESPALDAR PRODUCCION`, en SOLO LECTURA (contra el origen solo `SELECT`, `SHOW`, la transacción `READ ONLY` y `pg_dump`/`pg_dumpall --roles-only`, con `default_transaction_read_only=on`), sin `NEON_API_KEY` ni `NEON_PROJECT_ID` aunque ese Environment los tenga, cada ambiente bajo su propio prefijo en R2 y en el mismo grupo de concurrencia que `migrar.yml`; `probar-restauracion-de-cliente.yml` acepta `produccion` (frase `PROBAR RESTAURACION PRODUCCION`) sin cadena del dueño ni Neon, restaurando solo en el `postgres:18` descartable. Los otros ocho workflows de cliente (alta, desplegar, reemitir, ajustar perillas, activar módulos, cargar carta, cargar materias primas y cargar el entorno de la consola) siguen **nunca** con `flat-flower-36030007` ni `frosty-pond-14815728`. Previene: una copia de producción que escriba en el origen, que toque Neon, que pise o borre las copias del hotel, o que se sume `produccion` a un workflow que escribe. Chequeo: `workflow-respaldar-cliente.test.ts`, `workflow-probar-restauracion-de-cliente.test.ts` y `workflows-y-neon.test.ts`. Solo a mano, desde `main`, con su frase y **con la aprobación del dueño en cada
  corrida** (revisores obligatorios del Environment). No migran (eso sigue siendo solo de `migrar.yml`), no tienen `NEON_API_KEY` y por eso no crean, borran, resetean ni restauran ramas o snapshots; el alta
  no toma snapshot previo (vale para una base recién migrada y sin datos reales). Mismo chequeo: la lista `CON_CADENA_DEL_DUENO` de `workflows-y-neon.test.ts` sigue siendo exacta (con estos nueve nombres de cliente y
  ninguno más; la prueba fija además que son exactamente nueve; `workflow-activar-modulos-de-cliente.test.ts` fija las cerraduras del sexto, con una violación inyectada por cada una; `workflow-cargar-carta-de-cliente.test.ts` fija las cerraduras del quinto, con una violación inyectada por cada una, y `rol-efimero-de-carga.test.ts` la lista exacta de DDL: solo `CREATE ROLE` y `DROP ROLE` de un rol `carga_tmp_<hex>` miembro de `pedernal_app`, sin superusuario, `BYPASSRLS` ni crear roles, y ninguna otra DDL; la firma con ese login la acota `FORMA_DEL_ROL_DE_CARGA` en `contexto-firmado.ts`) y `workflow-alta-y-despliegue-de-cliente.test.ts` fija sus cerraduras. `workflow-respaldar-cliente.test.ts` fija las cerraduras del séptimo (solo lectura, sin `NEON_API_KEY`, mismo grupo de concurrencia que `migrar.yml`, secretos de R2 y la frase sin imprimir), con una violación inyectada por cada una. `workflow-cargar-entorno-consola-de-cliente.test.ts` fija las del octavo (cliente de la lista cerrada, modos y frase, Environment del cliente, secretos de lista exacta y solo por `env:`, base al día, candado de host, los dos únicos roles con login y la DDL exacta), con una violación inyectada por cada una. Previene: abrir el rol que escribe en la base del hotel por la puerta de una consola de solo lectura, o una consola colgada del dominio del cliente. Un cliente nuevo con base propia no hereda esta excepción: se pide al dueño.
- **Todo nace cerrado (denegar por defecto).** Nada se habilita sin declararlo, autorizarlo y dejar rastro; ante un error o una duda el
  sistema cierra (fail closed). Las capacidades son opt-in, con el mínimo privilegio y lista blanca: solo pasa lo declarado. Ejemplos: un
  módulo «en desarrollo» no da permisos a nadie; sin sucursal elegida nunca se asume «todas»; la barra que no puede leer permisos no
  muestra la entrada. La validación de un dato declara lo que se PERMITE (conjunto, largo, forma), nunca lo que se prohíbe: lo que nadie pensó en
  prohibir pasa (caso real: `/\p{Cc}/u` en `datos-fiscales.ts` solo rechaza controles y deja pasar invisibles y `<>`). Chequeo:
  `test/arquitectura/lista-de-permitidos.test.ts`, con una violación inyectada por cada forma (`lista-de-permitidos-evasiones.test.ts` y
  `reglas.test.ts`); lo existente es deuda con vencimiento (`validacion-de-datos--*` en `arquitectura/deuda/registro.json`) y presupuesto por
  archivo que solo baja (`arquitectura/deuda/validacion-de-datos.json`). Lo que no puede analizar cuenta (fail-closed). Límites que NO ve: la lista completa, con el ejemplo que pasa
  de cada uno, vive UNA vez, en el encabezado de `test/arquitectura/lista-de-permitidos-apoyo.ts` (es una alarma para errores honestos, no un
  límite de seguridad; lo que ahí figura como límite es deuda a anotar si aparece en el código). No mira las pruebas (`*.test.*`, `test/`): usan estas expresiones como ejemplo. Los formatos de máquinas de terceros
  (`set-cookie.ts`, `saneamiento.ts` de ARCA) están eximidos con lista exacta y cuenta exacta en la prueba (dueño, 2026-11-06, pregunta directa al orquestador; constancia en
  `11-especificaciones/decisiones-del-dueno-2026-11.md` del repo de docs; un archivo nuevo en esa categoría requiere aprobación del dueño).
- **Alcanzabilidad de pantallas (dueño, 27/11/2026, reglas de pantallas, regla a).** Toda página de `apps/web` y `apps/plataforma` tiene una fila de menú o un enlace (`href`, `redirect` de otra página, ruta armada por un helper) desde otro archivo, o figura en
  `arquitectura/pantallas/alcanzabilidad.json` como `entrada` (se llega desde afuera, con motivo) o `huerfana` (deuda con motivo y `vence` ≤ 90 días, cuenta máxima fija en la prueba que solo baja). Una ruta declarada en una constante que nadie usa, y `revalidatePath`, no son un enlace.
  Una página nueva sin acceso, una huérfana que ya tiene acceso o ya no existe, y una vencida fallan. Previene: pantallas terminadas a las que nadie llega (27/11/2026: cuentas de fotos de la carta en línea). Chequeo: `test/arquitectura/alcanzabilidad.test.ts`, con una violación inyectada por caso.
  No ve: que el enlace esté visible para quien tiene permiso, ni enlaces armados con partes calculadas.
- **Ficha obligatoria por página (dueño, fila 174; reglas de pantallas, regla c).** Toda página de `apps/web` y `apps/plataforma` figura en los `archivos` de una ficha (`FICHA_DE_…` de `src/capacidades/pantallas/ficha-de-*.ts`), o en
  `arquitectura/pantallas/paginas-sin-ficha.json` como pendiente (`vence` ≤ 90 días, cuenta máxima fija en la prueba que solo baja). Una página nueva sin ficha, una pendiente que ya tiene ficha y una vencida fallan.
  Previene: pantallas sin ficha, que ninguna regla mide (30/11/2026: 71 de 152 páginas). Chequeo: `test/arquitectura/ficha-obligatoria.test.ts`, con una violación inyectada por caso. No ve: que la ficha sea completa (la prueba de cada ficha en `test/web/`);
  P1 a P4 de `declaracion-de-pantallas` siguen sin exigirse porque las fichas reales no tienen la forma de `FichaDePantalla` (hallazgo aparte).
- **Un recorrido por pantalla con funciones (dueño, 27/11/2026, reglas de pantallas, regla d: «hecho»).** Toda página a la que apunta una función `CON_PANTALLA` de `arquitectura/pantallas/funciones.json` la visita un recorrido real
  (`test/recorrido/*.recorrido.ts`), o está en `arquitectura/pantallas/paginas-sin-recorrido.json` (`vence` ≤ 90 días, cuenta máxima fija en la prueba que solo baja). Como la cuenta no sube, un PR que agrega una capacidad de usuario trae su recorrido (menú → función) o falla.
  Previene: «hecho» sin comprobar de punta a punta que se llega a la función. Chequeo: `test/arquitectura/recorrido-por-pantalla.test.ts`, con una violación inyectada por caso. No ve: que el recorrido parta del menú ni que ejercite la función (lo revisa quien lo lee).
- **Sin dato registrado no hay campo (dueño, 2026-11-05).** Todo campo de entrada de `apps/web` y `apps/plataforma` es un componente de
  campo con la prop `dato`, y ese dato está en `src/capacidades/datos/registro.ts` (primitiva, propósitos con fuente, consumidores, quién
  lo pone, qué necesita). Un `<input>`, `<textarea>` o `<select>` crudo, un campo sin dato o con un dato no registrado, un consumidor no
  declarado, un dato sin consumidor y sus evasiones (cualquier aparición de `createElement`/`jsx`/`innerHTML`/`dangerouslySetInnerHTML` y afines, alias del componente, tag dinámico o fuera de la lista de permitidos) fallan, en todo el código de las apps, tests incluidos; lo
  existente que no cumple es deuda con vencimiento (`campos-sin-dato--*` en `arquitectura/deuda/registro.json`) y con presupuesto por archivo que
  solo baja (`arquitectura/deuda/campos-sin-dato.json`), no una excepción silenciosa. Previene: la primitiva del CUIT existía y el campo de documento de
  «Emitir» no la usaba (el CUIT quedó escrito como nombre). Chequeo: `test/arquitectura/campos-con-dato.test.ts`, con una violación
  inyectada por cada caso.
- **Registro de funciones (dueño, 27/11/2026, reglas de pantallas, regla b).** Todo caso de uso o consulta declarado (cada constante exportada `DECLARACIONES…` de `src/`) figura en `arquitectura/pantallas/funciones.json` como `CON_PANTALLA`
  (`ruta` de una página que existe, `web:/s/app/caja`) o `SOLO_SERVIDOR` (`motivo`, `tramo` previsto y `vence` ≤ 90 días). Lo nuevo sin declarar, una ruta inexistente, un vencimiento vencido o pasado de 90 días y una declaración de algo que ya no existe fallan.
  Lo que al activarse la regla no tenía pantalla entra como `SOLO_SERVIDOR` con `legada: true`: deuda con cuenta por área en `arquitectura/deuda/funciones-sin-pantalla.json` que es exacta y solo baja (la suma máxima está fija en la prueba).
  Previene: servidor «hecho» sin que nadie sepa que falta la pantalla (27/11/2026: 95 funciones sin pantalla ni declaración, el portal entero sin cablear). Chequeo: `test/arquitectura/funciones-con-pantalla.test.ts`, con una violación inyectada por caso.
  No ve: que la `ruta` declarada de verdad llame a la función (lo cubren las reglas de alcanzabilidad y de recorrido).
- **Decisiones por familia (dueño, 25/11/2026).** Toda decisión NUEVA del registro (`arquitectura/decisiones/registro/`) lleva el código de su familia: `DEC-<FAM>-<NNN>` (p. ej. `DEC-SAL-001`),
  con el contador POR FAMILIA: la sesión dueña de la familia toma el siguiente número de SU familia, así dos PR de familias distintas nunca eligen el mismo id. Las familias son una lista
  cerrada en `arquitectura/decisiones/familias.json` (ANO, CAT, CCL, CI, COM, DOM, FIS, IDE, PRO, SAL, STK, VEN; una familia nueva se agrega ahí, en un PR); las `DEC-NNNN` anteriores al `corte`
  (26/11/2026) siguen válidas sin renumerar y desde el corte una decisión nueva con el formato viejo falla. Toda cita (`SUPUESTO … (DEC-SAL-001)`, `fuente: { decision }`, ids de la cuota)
  admite los dos formatos. Previene: los choques de numeración entre sesiones en paralelo (medidos el 25/11/2026: 0962/0963 y 1066/1074–1077). Chequeo: `test/arquitectura/decisiones-familias.test.ts`
  (familia inexistente, id repetido, formato roto, formato viejo después del corte) y `npm run decisiones:verificar`.
- **Cuota de decisiones por PR (dueño, 2026-11-11).** Un PR agrega como máximo 5 decisiones de negocio (`DINERO`, `PERMISOS`, `COMERCIAL`) y 10
  técnicas pendientes de OK, desde la fecha de `arquitectura/decisiones/cuota.json` (`vigente_desde`); `npm run decisiones:verificar --base` falla si se pasa.
  Si se pasa: preguntar al dueño antes de construir, reusar una decisión existente o pedir su excepción (id, fecha y fuente en `excepciones`). Previene:
  sesiones que acumulan decisiones sin consultar (94 pendientes el 11/11/2026). Chequeo: `test/arquitectura/decisiones-cuota.test.ts`.
- **Interfaz sobria (dueño, 2026-10-30).** No agregues textos, etiquetas, avisos ni ayudas visuales por iniciativa propia: usá primero textos ya
  aprobados y, si el control comunica el motivo con su estado y un texto existente, no dupliques la indicación. Ante la ambigüedad, el cambio mínimo,
  reversible y con menos texto, con el supuesto asentado y confirmación antes de ampliar. Una pantalla terminada no se modifica porque muestre una
  acción que el servidor rechazará: mientras valide bien, devuelve el motivo al intentarla, sin replicar reglas del backend ni trabajo por cada
  combinación de estado, sucursal y permiso; solo se toca ante confusión importante, acción peligrosa o mejora explícita de la entrega. Mensaje genérico
  («esta acción no está permitida», «algo ocurrió») antes que uno por acción; lo específico solo si importa.
- **UUID v7 en tablas nuevas, nunca retroactivo (dueño, 13/12/2026, «Si vamos con esas dos cosas, uuidv7 y lo del object.keys»).** Desde la migración 0180
  (incluida), un `CREATE TABLE` que agrega una columna `id uuid` usa `DEFAULT uuidv7()` en vez de `DEFAULT gen_random_uuid()`; las migraciones anteriores a
  0180 no se tocan. «Nunca retroactivo» es sobre el VALOR de un id ya emitido: reescribir el id de una fila que ya existe rompe toda referencia hacia ella y
  es un cambio destructivo que nadie pidió, así que no se hace, nunca. Esta regla no toca ni opina sobre el `DEFAULT` de una columna de una tabla YA
  existente (cambiar el default de una columna es metadata de catálogo, no reescribe ninguna fila ni valor ya asignado): si en algún momento se decide un
  barrido de ese tipo, es una decisión y un chequeo aparte, con su propia cita del dueño, no una lectura implícita de esta regla. Motivo real (no es por la
  prueba sin azar del punto 2, que es una regla distinta en esta misma fecha): v7 ordena por tiempo, lo que mejora la localidad del índice en una tabla que
  crece mucho (reservas, caja) y evita reacomodos de página; Postgres 18 (el que ya usamos) trae `uuidv7()` nativo, sin extensión. Hoy ningún caso de uso en
  TypeScript genera el id de una tabla nueva con `crypto.randomUUID()` antes de insertar (se verificó buscando el uso en `src/`: solo aparece en pruebas de
  reloj/azar, no en un caso de uso real) — la base en SQL sigue siendo la única fuente del id de alta; si en el futuro un caso de uso TS generara el id de
  una tabla nueva en código antes de insertar, tendría que usar un generador v7 ahí también, pero esta regla no tiene hoy nada que comprobar de ese lado.
  Previene: colar una tabla nueva con el id al azar de siempre justo cuando se decidió dejar de hacerlo, con el reacomodo de página que eso trae en una
  tabla que crece mucho. Chequeo: `test/arquitectura/uuid-v7-tablas-nuevas.test.ts`, con una violación inyectada (una migración 0180 con `CREATE TABLE` en
  `gen_random_uuid()` tiene que romper el test) y los no-casos (una migración anterior al corte, un `ALTER TABLE`, una columna que no es `id`).

## Cómo trabajan los agentes: no suponer y alcance cerrado

Decisión del dueño, 2026-10-28. Previene que se construya algo que nadie pidió o que se decida en su nombre. Caso real: un proyecto
anterior cargó funciones y campos de más porque la necesidad y el alcance no estaban definidos, y otro caso acá: la consola de
plataforma tuvo en el menú «Dominios» y «Soporte» sin pantalla aprobada.

- **No supongas.** Si el pedido es ambiguo o falta información, no decidas: devolvé la lista de **preguntas pendientes** al orquestador,
  que se las traduce al dueño. Frená esa parte y seguí solo con lo que no depende de la respuesta.
- **Se pregunta lo que cambia** qué se construye, cómo se comporta, los datos, el dinero, los permisos, los textos que ve el cliente o la
  prioridad. Lo puramente interno (nombre de una función privada, en qué archivo va) sigue la convención que ya existe; si no hay
  convención y la elección tiene consecuencias, se pregunta.
- **Negocio vs aplicación (dueño, 2026-11-25).** Antes de preguntar al dueño, clasificá: ¿es del NEGOCIO (política de operación que se ve en el momento: cómo se salda un saldo a favor, qué impresora usa, cuándo cambia el emisor fiscal, cuántos mozos) o de la APLICACIÓN (qué se construye, modelo de datos, dinero que la app impone, permisos, textos al cliente)? Solo se pregunta lo segundo; lo primero se DISEÑA FLEXIBLE (soporta las variantes razonables, manual con registro o configurable) y se documenta. Previene: frenar al dueño con preguntas de negocio y construir políticas rígidas que el negocio no pidió. Sin chequeo mecánico: es regla de proceso (caso real: 25/11/2026, nota de crédito después del pago y emisor fiscal).
- **Alcance cerrado.** Se hace solo lo pedido. Lo que no está en la lista no se hace: si ves algo más (mejora, riesgo, deuda), anotalo
  en «Hallazgos aparte» sin tocarlo. Entre quedarse corto y agrandar, quedarse corto.
- **Una regla, un lugar.** Antes de crear una función, una regla o una constante, buscá si ya tiene dueño (registro de contratos,
  `primitivas/`, el `publico.ts` del módulo). Un mismo límite o cálculo no se escribe en dos lugares. El largo máximo y el conjunto permitido de un dato viven una
  vez, en su primitiva; dominio, esquemas, pantallas y PDF los importan, y la base solo los copia con una prueba que falla si difieren (caso real: la
  auditoría de columnas halló 37 con la regla en dos lugares y 6 que ya no coincidían). Chequeo: `test/arquitectura/fuente-unica.test.ts` (una
  constante `LARGO_MAXIMO_…` repetida, o su número escrito a mano donde ya la tiene a mano; lo existente, con el mismo presupuesto y la misma
  deuda que arriba; la copia en la base la comprobará el espejo de la base, trabajo aparte). Cuenta el número de una constante `LARGO_…` de una
  primitiva escrito en cualquier archivo (`.max(254)`, `maxLength={254}`, `.slice(0, 254)`, `{1,254}`) y el mismo límite con otro nombre o privado.
  Límites que NO ve (con ejemplo): el número de una constante que no es de una primitiva en un archivo que no la nombra (`motivo.length > 200`
  en `resincronizar-y-ambiente.ts`), una lista de caracteres permitidos repetida en dos archivos y un número calculado (`2 * 150`).
  Los límites de dividir la cuenta (10 por ítems, 12 por porcentaje; dueño, 14/11/2026) viven en `src/primitivas/cuentas/limites-de-division.ts`; escribir su número a mano junto a «parte» o «cuenta» falla en
  `test/arquitectura/fuente-unica-limites-de-division.test.ts` (previene el tope desfasado entre dominio, pantalla y base; la base la compara `test/integracion/salon-division-limites.test.ts`).
- **Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados.** Todo texto que ve el cliente se declara en
  `src/capacidades/vocabulario/catalogo-*.ts` con `usos` (qué función o dato lo consume) y `fuente` (un `DEC-` aceptado, o `HEREDADO` solo para la
  línea base); toda pantalla, con su ficha en `src/capacidades/pantallas/` (botones, modales, campos con su dato, estados y textos). **Fuente
  aceptable:** (a) una fila del dueño citada en un DEC; (b) por delegación del 15/11 (`decisiones-del-dueno-2026-11.md`, fila 173 para textos y
  fila 174 para pantallas), el orquestador acepta o rechaza un **inventario de textos** o una **ficha de pantalla** (plantilla abajo) y lo asienta
  en un DEC con `quien: "padre"` y esa fila en `donde`. El orquestador lleva al dueño lo que cambie dinero, permisos, un texto fiscal o legal,
  contradiga una decisión anterior, sea una palabra de negocio nueva sin parecido aprobado o agregue una función de negocio nueva. «Lo aprobó el
  backend» sigue sin ser fuente. Caso real: los textos de tipos de documento de la pantalla del detalle del facturador figuraban como «aprobados
  por el backend»; la fuente real era la grabación de ARCA (`test/utilidades/arca-grabaciones/corrida1/012-FEParamGetTiposDoc-respuesta-http200.xml`)
  y hubo que buscarla después. Sin fuente verificable no se agrega: va a preguntas pendientes.
  Estado del chequeo: hoy `test/arquitectura/declaracion-de-pantallas.test.ts` **mide** (R1 a R4 de textos y P1 a P4 de pantallas; informe en
  `arquitectura/declaraciones/informe.json`) y no falla por lo existente; los campos `usos` y `fuente` son opcionales. Lo que se exija (clave
  nueva sin `usos` ni `fuente`, valor repetido, texto escrito a mano en `apps/`, ficha por pantalla) se activa en los tramos siguientes con deuda
  con vencimiento y presupuesto por archivo que solo baja; esta regla se actualiza entonces. Previene: palabras duplicadas o sin dueño (61 textos
  repetidos y 413 sin consumidor al 15/11) y pantallas con texto o botones que nadie declaró.
  Plantilla que entrega la sesión para que el orquestador acepte o rechace. Textos: `Clave | Texto | Dónde se ve | Función o dato que lo
consume | Fuente | ¿Cambia dinero, permisos, fiscal o una decisión previa?` (la última columna decide si lo acepta el orquestador o va al dueño).
  Pantallas: pasos y campos (cada uno con su dato), botones (texto, acción de permiso, qué hacen y qué pasa sin permiso), modales, estados y textos
  propios, cada uno con su fuente.
- Si no podés frenar porque el resto depende de la respuesta, elegí la opción más chica y reversible, marcala **SUPUESTO** en el informe
  con cuánto cuesta revertirla, y no la entregues como definitiva: el orquestador la trata como pregunta pendiente.

## Justificar cada regla, abstracción y convención

Fuente: `01-vision/reglas-transversales.md` §8 del repositorio de documentos. El sistema lo construye y mantiene una IA: una regla sin motivo se
obedece igual, se acumula y compite con otras.

- Toda regla, abstracción o convención nueva se justifica por **la ambigüedad que elimina**, **la categoría concreta de fallos que
  previene** o **el coste significativo de agregarla después** (datos, aislamiento, auditoría, idempotencia, migraciones).
- La justificación es **verificable**: nombra el fallo y hay un chequeo mecánico que falla si se la quita (regla de arquitectura con su
  violación inyectada, prueba, debilitamiento propio detectado). Si no se puede chequear en general, se documenta al menos un caso real.
- La justificación va **junto a la regla**, en una línea con el fallo que previene. Sin ensayos.
- Antes de crear una abstracción o pieza común, verificá si otro módulo ya la tiene; se extrae cuando dos módulos reales la necesitan
  (ADR-014), no antes. Si el módulo vecino ya resolvió algo, se reutiliza.
- Al cerrar un tramo, revisá las reglas que sumaste: si perdió su motivo o quedó cubierta por otra, se elimina o se simplifica.

## Infraestructura

- Vercel: proyecto `pedernal-erp` (equipo `alepozod`), región de funciones `gru1`, carpeta raíz del proyecto `apps/web`
  (Next, npm workspaces; el CI la compila sin secretos). Vercel lee `apps/web/vercel.json`. El despliegue sigue
  deshabilitado (`git.deploymentEnabled: false`) hasta que el dueño apruebe el primer despliegue: una prueba
  (`test/arquitectura/vercel-json.test.ts`) falla si se enciende sin cambiar a propósito su constante. La compilación
  nunca migra: las migraciones las aplica el workflow manual `migrar.yml`, con la aprobación del dueño. La guía de
  puesta en marcha es `apps/web/PRIMER-DESPLIEGUE.md`.
- Neon: **producción** = proyecto `frosty-pond-14815728` (organización `Pedernal`), rama `production` (hoy NO protegida: la protección exige un plan pago de Neon; el dueño la activará al pasar a Launch, antes del primer cliente real; mientras tanto la cerradura es el workflow `migrar.yml`, que solo lista y crea ramas, y la prueba `test/arquitectura/workflows-y-neon.test.ts`; al pasar a un plan pago: proteger la rama `production`), región `aws-sa-east-1`, Postgres 18.
  **Preview y desarrollo** = proyecto `flat-flower-36030007`, rama `preview` (su rama `production` vieja tiene datos de prueba y no es la de los clientes).
- Neon, base del hotel: proyecto «Hoteles del Neuquen» `withered-mode-13099736`, rama `production` (el mismo Environment `cliente-hdn` de `migrar.yml`). Mismas reglas que la producción de Pedernal: snapshot previo obligatorio antes de migrar y ninguna sesión escribe en su rama `production` (ver «Reglas que no se negocian»).
