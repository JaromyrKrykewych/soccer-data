import { supabase } from '@/services/supabase/supabase';
import AccessListClient, { DbTeamOption } from './AccessListClient';

export const dynamic = 'force-dynamic';

export default async function AccessListPage() {
  const { data: dbTeams, error } = await supabase
    .from('teams')
    .select(`
      id,
      current_name,
      countries (
        id,
        name
      )
    `)
    .order('current_name', { ascending: true });

  if (error) {
    console.error('Error al obtener equipos para Access List:', error);
  }

  const teams: DbTeamOption[] = (dbTeams || []).map((t: any) => ({
    id: t.id,
    current_name: t.current_name,
    country_name: Array.isArray(t.countries)
      ? t.countries[0]?.name || ''
      : t.countries?.name || '',
  }));

  return <AccessListClient dbTeams={teams} />;
}
