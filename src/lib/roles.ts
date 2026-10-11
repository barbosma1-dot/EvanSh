// Níveis de acesso do EvanSh — IGUAIS aos do PO Shalom (e PA/Wop/Benfeitor/Portal).
// A fonte de verdade é o banco (RLS + triggers em migration_evansh_niveis.sql);
// este arquivo só espelha as regras para a interface.
//
// Hierarquia: regional_coordinator > mission_coordinator > sector_coordinator > user.
// Admin = técnico, FORA da hierarquia de funções; nenhuma função gera admin.

export type Role =
  | 'admin'
  | 'regional_coordinator'
  | 'mission_coordinator'
  | 'sector_coordinator'
  | 'user';

export type Area = 'financeiro' | 'apostolico' | 'formativo' | 'missionario';

export const ROLE_LEVEL: Record<Role, number> = {
  admin: 99, // fora da hierarquia; pode tudo
  regional_coordinator: 3,
  mission_coordinator: 2,
  sector_coordinator: 1,
  user: 0,
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrador (técnico)',
  regional_coordinator: 'Coordenador Regional',
  mission_coordinator: 'Coordenador de Missão',
  sector_coordinator: 'Coordenador de Setor',
  user: 'Usuário',
};

export const ROLE_SHORT: Record<Role, string> = {
  admin: 'Admin',
  regional_coordinator: 'Regional',
  mission_coordinator: 'Missão',
  sector_coordinator: 'Setor',
  user: 'Usuário',
};

export const AREA_LABEL: Record<Area, string> = {
  financeiro: 'Financeiro',
  apostolico: 'Apostólico',
  formativo: 'Formativo',
  missionario: 'Missionário (Comunitário)',
};

/** Aceita também os cargos antigos do EvanSh (coordinator/leader/member). */
export function normalizeRole(role?: string | null): Role {
  switch (role) {
    case 'admin':
    case 'regional_coordinator':
    case 'mission_coordinator':
    case 'sector_coordinator':
    case 'user':
      return role;
    case 'coordinator': return 'regional_coordinator';
    case 'leader': return 'mission_coordinator';
    default: return 'user';
  }
}

export function roleLevel(role?: string | null): number {
  return ROLE_LEVEL[normalizeRole(role)];
}

/** Admin atribui qualquer nível; os demais só atribuem níveis ESTRITAMENTE abaixo do seu. */
export function canAssignRole(actor?: string | null, target?: string | null): boolean {
  const a = normalizeRole(actor);
  if (a === 'admin') return true;
  const t = normalizeRole(target);
  if (t === 'admin') return false;
  return roleLevel(t) < roleLevel(a);
}
