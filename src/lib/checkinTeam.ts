// Quem aparece nos painéis de check-in: Visão Geral, Performance e o seletor de
// pessoa do histórico.
//
// A regra não é só a role. sales_rep e developer entram sempre, porque o painel
// existe justamente para mostrar quem ainda NÃO registrou: sumir com quem está
// devendo esvaziaria a função dele. Manager e owner não são cobrados, então
// entram apenas quando alguém habilitou o check-in deles. Sem esse recorte a
// lista encheria de gente que nunca teria dado nenhum, e com ele o check-out que
// o gestor registra à mão passa a aparecer ao lado do de todo mundo.
//
// A aba Configurações NÃO usa esta lista: lá é preciso ver quem ainda não tem
// check-in, que é justamente onde se habilita.
import { supabase } from '@/integrations/supabase/client';

/** Roles cobradas pelo popup automático. Aparecem no painel tendo ou não registro. */
export const CHECKIN_CORE_ROLES = ['sales_rep', 'developer'] as const;

/** Roles sem obrigação de check-in. Só aparecem quando têm check-in habilitado. */
export const CHECKIN_OPTIONAL_ROLES = ['manager', 'owner'] as const;

export type CheckinRole =
  | (typeof CHECKIN_CORE_ROLES)[number]
  | (typeof CHECKIN_OPTIONAL_ROLES)[number];

export const CHECKIN_TEAM_ROLES: CheckinRole[] = [
  ...CHECKIN_CORE_ROLES,
  ...CHECKIN_OPTIONAL_ROLES,
];

export const CHECKIN_ROLE_LABELS: Record<string, string> = {
  sales_rep: 'Comercial',
  developer: 'Desenvolvedor',
  manager: 'Gestão',
  owner: 'Owner',
};

/**
 * Mapa user_id -> roles de quem entra nos painéis de check-in.
 *
 * Uma pessoa pode acumular roles (gestor que também é sales_rep); todas voltam,
 * para os filtros por cargo continuarem batendo.
 */
export async function fetchCheckinTeamRoles(): Promise<Map<string, string[]>> {
  const [rolesRes, enabledRes] = await Promise.all([
    supabase.from('user_roles').select('user_id, role').in('role', CHECKIN_TEAM_ROLES),
    supabase
      .from('daily_checkin_settings')
      .select('user_id')
      // A coluna é TEXT no banco, não boolean — daí a string.
      .eq('checkin_enabled', 'true'),
  ]);

  const comCheckin = new Set((enabledRes.data ?? []).map((s) => s.user_id));

  const porUsuario = new Map<string, string[]>();
  for (const r of rolesRes.data ?? []) {
    const atuais = porUsuario.get(r.user_id) ?? [];
    if (!atuais.includes(r.role)) atuais.push(r.role);
    porUsuario.set(r.user_id, atuais);
  }

  const core = new Set<string>(CHECKIN_CORE_ROLES);
  const elegiveis = new Map<string, string[]>();
  for (const [userId, roles] of porUsuario) {
    if (roles.some((r) => core.has(r)) || comCheckin.has(userId)) {
      elegiveis.set(userId, roles);
    }
  }
  return elegiveis;
}
