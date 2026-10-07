// Níveis de acesso do EvanSh. A fonte de verdade é o banco (RLS + trigger em
// migration_evansh_niveis.sql); este arquivo só espelha as regras para a interface.

export type Role = 'admin' | 'coordinator' | 'leader' | 'member';

export const ROLE_LEVEL: Record<Role, number> = {
  admin: 3,        // Administrador Global
  coordinator: 2,  // Coordenador de Regional
  leader: 1,       // Responsável de Missão
  member: 0,       // Missionário
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrador Global',
  coordinator: 'Coordenador de Regional',
  leader: 'Responsável de Missão',
  member: 'Missionário',
};

export function normalizeRole(role?: string | null): Role {
  return role && role in ROLE_LEVEL ? (role as Role) : 'member';
}

export function roleLevel(role?: string | null): number {
  return ROLE_LEVEL[normalizeRole(role)];
}

/** Admin atribui qualquer cargo; os demais só atribuem cargos ESTRITAMENTE abaixo do seu. */
export function canAssignRole(actor?: string | null, target?: string | null): boolean {
  const a = normalizeRole(actor);
  if (a === 'admin') return true;
  return roleLevel(target) < roleLevel(a);
}
