import { supabase } from '@/services/supabase/supabase';
import {
  DomesticLeague,
  DomesticLeagueMatch,
  DomesticLeagueTeam,
} from '../../business/domesticLeagues';
import LeaguesClient from './LeaguesClient';

export const dynamic = 'force-dynamic';

export default async function LeaguesPage() {
  // 1. Fetch compact list of domestic leagues + international teams catalog for syncing
  const [leaguesRes, intlTeamsRes] = await Promise.all([
    supabase
      .from('domestic_leagues')
      .select('*')
      .order('country', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('teams')
      .select(`
        id,
        current_name,
        countries (
          name
        )
      `)
      .order('current_name', { ascending: true }),
  ]);

  const { data: leaguesData, error: leaguesErr } = leaguesRes;
  if (leaguesErr) {
    console.error('Error obteniendo ligas domésticas:', leaguesErr);
  }
  if (intlTeamsRes.error) {
    console.error('Error obteniendo clubes internacionales:', intlTeamsRes.error);
  }

  const internationalTeams = (intlTeamsRes.data || []).map((t: any) => ({
    id: t.id as number,
    current_name: t.current_name as string,
    country_name: Array.isArray(t.countries)
      ? (t.countries[0]?.name as string) || ''
      : (t.countries?.name as string) || '',
  }));

  const initialError = leaguesErr ? leaguesErr.message : null;
  const leagues: DomesticLeague[] = ((leaguesData || []) as DomesticLeague[]).sort((a, b) => {
    const orderA = a.display_order ?? 999;
    const orderB = b.display_order ?? 999;
    if (orderA !== orderB) return orderA - orderB;
    return a.country.localeCompare(b.country) || a.name.localeCompare(b.name);
  });
  const initialLeague = leagues[0] || null;

  let initialTeams: DomesticLeagueTeam[] = [];
  let initialMatches: DomesticLeagueMatch[] = [];

  // 2. Fetch ONLY the first league's teams & matches (~30 KB)
  if (initialLeague) {
    const [teamsRes, matchesRes] = await Promise.all([
      supabase
        .from('domestic_league_teams')
        .select('*')
        .eq('league_id', initialLeague.id)
        .order('name', { ascending: true }),
      supabase
        .from('domestic_league_matches')
        .select('*')
        .eq('league_id', initialLeague.id)
        .order('round', { ascending: true })
        .order('match_date', { ascending: true })
        .order('id', { ascending: true }),
    ]);

    if (teamsRes.error) console.error('Error obteniendo equipos de liga:', teamsRes.error);
    if (matchesRes.error) console.error('Error obteniendo partidos de liga:', matchesRes.error);

    initialTeams = (teamsRes.data || []) as DomesticLeagueTeam[];
    initialMatches = (matchesRes.data || []) as DomesticLeagueMatch[];
  }

  return (
    <LeaguesClient
      initialLeagues={leagues}
      initialTeams={initialTeams}
      initialMatches={initialMatches}
      internationalTeams={internationalTeams}
      initialError={initialError}
    />
  );
}
