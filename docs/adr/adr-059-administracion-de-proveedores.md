# ADR-059 Administración de proveedores por nodo

- Status: accepted
- Date: 2026-12-14

## Context

El contrato de capacidades del ADR-037 permite que cada proveedor tenga su propio método de autenticación. La ausencia de modelos, un ejecutable que falla y una sesión cerrada requieren acciones distintas.

## Decision

El nodo comunica las acciones disponibles y distingue los errores de versión y sesión mediante el campo opcional `check_error`. La interfaz utiliza los trabajos de administración para los tres proveedores. Cuando el adaptador requiere interacción, el nodo conecta un pseudoterminal al comando de inicio de sesión definido por el adaptador.

## Consequences

El usuario puede instalar, reintentar y autenticar desde la ficha del nodo. El navegador sigue interviniendo en las autorizaciones externas. La entrada interactiva solo se acepta mientras el trabajo correspondiente está activo y la salida del pseudoterminal se descarta al finalizar. Los nodos anteriores requieren actualización para admitir esta interacción.
