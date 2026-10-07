import type { Area, Role } from './roles';

// Catálogo de funções (38) — mesma ordem do PO. Função é RÓTULO: nunca concede privilégio.
// 'nivel' é só sugestão, aplicada apenas por admin. Áreas null = sem restrição (ou a confirmar).
export interface Funcao { ordem: number; nome: string; nivel: Role; area: Area | null; ministerio?: string }

export const FUNCOES: Funcao[] = [
  { ordem: 1, nome: "Responsável Regional", nivel: 'regional_coordinator', area: null },
  { ordem: 2, nome: "Ecônomo Regional", nivel: 'regional_coordinator', area: 'financeiro' },
  { ordem: 3, nome: "Animador Apostólico Regional", nivel: 'regional_coordinator', area: 'apostolico' },
  { ordem: 4, nome: "Animador Formativo Regional", nivel: 'regional_coordinator', area: 'formativo' },
  { ordem: 5, nome: "Responsável Local", nivel: 'mission_coordinator', area: null },
  { ordem: 6, nome: "Ecônomo Local", nivel: 'mission_coordinator', area: 'financeiro' },
  { ordem: 7, nome: "CAP (Coordenador Apostólico)", nivel: 'mission_coordinator', area: 'apostolico' },
  { ordem: 8, nome: "Formador Comunitário CVida", nivel: 'mission_coordinator', area: 'formativo' },
  { ordem: 9, nome: "Coord. Colegiado CAL", nivel: 'mission_coordinator', area: 'formativo' },
  { ordem: 10, nome: "Coord. Providência", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Providência" },
  { ordem: 11, nome: "Coord. Financeiro", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Financeiro" },
  { ordem: 12, nome: "Coord. Jurídico", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Jurídico" },
  { ordem: 13, nome: "Coord. Estrutura do Centro de Evang.", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Estrutura do Centro de Evang." },
  { ordem: 14, nome: "Coord. Setores Produtivos (Lanchonete/Livraria)", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Setores Produtivos (Lanchonete/Livraria)" },
  { ordem: 15, nome: "Coord. Benfeitor da Paz", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Benfeitor da Paz" },
  { ordem: 16, nome: "Coord. Comunhão de Bens", nivel: 'sector_coordinator', area: 'financeiro', ministerio: "Comunhão de Bens" },
  { ordem: 17, nome: "Coord. Liturgia", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Liturgia" },
  { ordem: 18, nome: "Coord. Artes (Música, Teatro, Dança)", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Artes (Música, Teatro, Dança)" },
  { ordem: 19, nome: "Coord. Eventos", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Eventos" },
  { ordem: 20, nome: "Coord. Comunicação", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Comunicação" },
  { ordem: 21, nome: "Coord. Pastoreio", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Pastoreio" },
  { ordem: 22, nome: "Coord. Centro de Evangelização", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Centro de Evangelização" },
  { ordem: 23, nome: "Coord. PJJ", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "PJJ" },
  { ordem: 24, nome: "Coord. Primeiro Anúncio", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Primeiro Anúncio" },
  { ordem: 25, nome: "Coord. Evangelização de Rua", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Evangelização de Rua" },
  { ordem: 26, nome: "Coord. Oração e Aconselhamento", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Oração e Aconselhamento" },
  { ordem: 27, nome: "Coord. Servos de Seminário", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Servos de Seminário" },
  { ordem: 28, nome: "Coord. Intercessão", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Intercessão" },
  { ordem: 29, nome: "Coord. Promoção Humana", nivel: 'sector_coordinator', area: 'apostolico', ministerio: "Promoção Humana" },
  { ordem: 30, nome: "Secretaria Vocacional", nivel: 'sector_coordinator', area: null },
  { ordem: 31, nome: "Secretaria Comunitária", nivel: 'sector_coordinator', area: null },
  { ordem: 32, nome: "Formador Comunitário CAL", nivel: 'sector_coordinator', area: 'formativo' },
  { ordem: 33, nome: "Coord. Casa CVida", nivel: 'sector_coordinator', area: null },
  { ordem: 34, nome: "Coord. Alimentação CVida", nivel: 'sector_coordinator', area: null },
  { ordem: 35, nome: "Ecônomo Casa CVida", nivel: 'sector_coordinator', area: 'financeiro' },
  { ordem: 36, nome: "Pastor Grupo de Oração", nivel: 'sector_coordinator', area: null },
  { ordem: 37, nome: "Núcleo", nivel: 'user', area: null },
  { ordem: 38, nome: "Membro", nivel: 'user', area: null },
];

/** Os 20 ministérios (ordem 10–29) usados como catálogo de ministérios do EvanSh. */
export const MINISTERIOS = FUNCOES.filter((f) => f.ministerio).map((f) => ({ ordem: f.ordem, nome: f.ministerio as string, area: f.area as Area }));

export function funcaoPorNome(nome?: string | null): Funcao | undefined {
  return FUNCOES.find((f) => f.nome === nome);
}
