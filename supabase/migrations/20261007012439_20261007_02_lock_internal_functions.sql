/*
# Restringe funções auxiliares de autorização

1. Segurança
- Remove o privilégio EXECUTE herdado de PUBLIC das funções SECURITY DEFINER.
- Mantém apenas a execução autenticada necessária às políticas RLS e à atualização administrativa protegida.
*/

REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM anon;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.can_access_mission(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_access_mission(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_access_mission(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.update_user_access(uuid, text, uuid, uuid, uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_user_access(uuid, text, uuid, uuid, uuid, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_user_access(uuid, text, uuid, uuid, uuid, boolean) TO authenticated;
