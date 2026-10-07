/*
# Fechamento das funções auxiliares internas

1. Segurança
- Impede chamadas RPC anônimas às funções usadas internamente pelas políticas RLS.
- Mantém a execução autenticada necessária para que as políticas avaliem o cargo e o escopo.
*/

REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM anon;
REVOKE EXECUTE ON FUNCTION public.can_access_mission(uuid) FROM anon;
