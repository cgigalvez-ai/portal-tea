# GitHub, Claude y portabilidad de PORTAL TEA

## Qué se está migrando

El propietario necesita continuar el desarrollo con Claude/Copilot y conservar
el código en GitHub personal privado. No pidió cambiar Altina y todavía no
conoce si la política corporativa permite la API de OpenAI. Mantener esa
integración sin modificaciones durante el traspaso.

La propiedad `private: true` de package.json impide publicación accidental en
npm; no determina la visibilidad de un repositorio GitHub. Verificar PRIVADO en
GitHub antes de subir. La cuenta personal no demuestra autorización corporativa
para alojar código/datos: el propietario debe usar el entorno permitido.

El conector disponible en esta sesión identifica la cuenta `cgigalvez-ai`.
Nombre propuesto del repositorio: `portal-tea`. Su existencia/publicación solo
se confirma después de una operación remota exitosa, no por este documento.

## Tres operaciones diferentes

1. Traspaso de contexto: CLAUDE.md, AGENTS.md y documentación de proyecto.
2. Versionado/sincronización de código: Git local y repositorio privado GitHub.
3. Portabilidad de ejecución: adaptar dependencias del backend a otro SO o
   alojarlo de forma segura y acceder desde navegador. No está resuelta por Git.

El frontend se puede desarrollar en otra máquina con Node/dependencias. El
backend actual NO arranca completo en Windows/Linux: session-store.mjs rechaza
plataformas distintas de darwin. No afirmar que clonar ya habilita acreditaciones.

## Preparación incluida

- `.gitignore`: excluye entorno privado, credenciales conocidas, SQLite,
  node_modules, dist, informes/capturas tmp/output y configuración local de IA.
- `.gitattributes`: finales LF para código/texto y binarios preservados.
- `.nvmrc` y `.node-version`: referencia Node 22.23.5; no cambian el Node global.
- `CLAUDE.md`: instrucciones persistentes de continuidad para Claude Code.
- `.github/copilot-instructions.md`: contexto para el otro asistente permitido.
- `docs/project-handoff.md`: estado funcional y pendientes en texto versionable.

## Qué no debe subirse

`.env.server.local`, JSON OAuth/servicio privados, tokens, cookies, enlaces de
sesión, API keys, bases SQLite/copias, exportaciones de Google, PDFs emitidos,
evidencias reales, capturas de registros o node_modules. Los fixtures deben
contener datos de prueba, no expedientes reales.

`.gitignore` no detecta todos los secretos ni elimina un secreto ya comprometido.
Antes del primer commit/push revisar la lista candidata y patrones de secreto.
Si se filtró algo, revocar/rotar y limpiar historial; no basta borrar el archivo.

## Apertura en otro equipo

Clonar el repositorio privado con una cuenta autorizada. Preferir carpeta de
desarrollo local fuera de sincronización OneDrive/iCloud/Dropbox para `.git` y
dependencias. Usar Git para transferir cambios entre equipos.

```sh
git clone <URL_PRIVADA_DEL_REPOSITORIO>
cd portal-tea
node --version
npm ci --include=optional
npm test
npm run lint
npm run format:check
npm run build
npm run dev
```

`npm run dev` inicia solo frontend. No confirma funcionamiento de Google,
prevalidación, revisión ni acreditación. Instalar Node 22.23.5 con el mecanismo
autorizado del equipo. No copiar node_modules desde Mac. Los comandos de CI
deberán probarse de verdad en cada SO; este traspaso no afirma validación Windows.

Abrir carpeta en Claude Code y pedirle leer CLAUDE.md y los handoffs. Para una
conversación web sin acceso al clon, proporcionar esos archivos por un canal
permitido; tener un archivo en GitHub no concede acceso automático al asistente.
La memoria privada del chat anterior no migra por clonar; se conserva aquí el
contexto del proyecto, sin claves ni sesión del propietario.

## Trabajo posterior para backend portable

| Área                 | Estado actual                          | Trabajo mínimo por definir                                                                                      |
| -------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Sesión Google        | Llavero macOS y helper Swift           | Puerto de almacén seguro con implementación Windows/Linux o custodia en servidor aprobado; nunca fallback plano |
| Datos persistentes   | Application Support de Mac y namespace | Directorio explícito seguro por entorno; respaldo y continuidad del registro canónico                           |
| Certificados         | SQLite local transaccional             | Conservar atomicidad/contador/bytes; no sustituir por contar filas Sheets                                       |
| Arranque             | Selección de Node y ruta privada Unix  | Selección/errores y terminación de procesos compatibles, con pruebas en destino                                 |
| PDF nativo           | @napi-rs/canvas por plataforma         | Instalar binario del destino y ejecutar check:pdf, incluyendo manual grande                                     |
| Cola Altina/escritor | Un proceso con estado en memoria       | Mantener escritor único; diseñar coordinación si se alojan varias instancias                                    |
| OAuth/orígenes       | Callback localhost y portal local      | Definir TLS, callback, cookies/CSRF e identidad del despliegue antes de publicar                                |

Opciones a decidir: desarrollo local del backend por SO o un backend alojado
aprobado y accesible desde ambos sistemas. No crear infraestructura de pago ni
debilitar controles automáticamente para lograr compatibilidad.

## Rutina de trabajo con Git

```sh
git status
git pull --ff-only
git switch -c cambio/descripcion
# Cambiar solo alcance autorizado y ejecutar comprobaciones.
git diff
git add <archivos-revisados>
git commit -m "Descripción concreta del cambio"
git push -u origin cambio/descripcion
```

Si hay cambios locales, no usar reset --hard ni sobrescribirlos para hacer pull.
Resolver conflictos conscientemente. No desarrollar en dos equipos sin subir y
traer cambios; Git no sincroniza automáticamente el archivo que está editando.

## Fuentes verificadas para la preparación

- [Contexto de proyecto en Claude Code](https://code.claude.com/docs/en/memory).
- [Subir código local a GitHub](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github).

La fuente de verdad de portabilidad sigue siendo el código de este repositorio.
