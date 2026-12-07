import { PrecampaignSummarySchema, type PrecampaignSummary } from '@r2027/shared';
import { useJournal } from '../api/hooks';
import { carton } from '../components/ui';
import { formatEuros, formatShare } from '../labels';

// Sprint final (phase 27) : ce que l'équipe a fait de septembre au début du sprint, lu dans le
// journal (événement « precampagne_simulee »). Une simulation du moteur, présentée comme telle.

const share = (value: number | null) =>
  value === null ? '—' : formatShare(Math.round(value * 10_000));

export function PrecampaignSummaryView({ summary }: { summary: PrecampaignSummary }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-xs">Semaines menées</dt>
        <dd className="font-bold tabular-nums">{summary.semaines}</dd>
      </div>
      <div>
        <dt className="text-xs">Cartes jouées</dt>
        <dd className="font-bold tabular-nums">{summary.actions}</dd>
      </div>
      <div>
        <dt className="text-xs">Sondage</dt>
        <dd className="font-bold tabular-nums">
          {share(summary.sondage.avant)} → {share(summary.sondage.apres)}
        </dd>
      </div>
      <div>
        <dt className="text-xs">Parrainages engagés</dt>
        <dd className="font-bold tabular-nums">{summary.parrainages}</dd>
      </div>
      <div>
        <dt className="text-xs">Départements implantés</dt>
        <dd className="font-bold tabular-nums">{summary.departementsImplantes}</dd>
      </div>
      <div>
        <dt className="text-xs">Dépenses</dt>
        <dd className="font-bold tabular-nums">{formatEuros(summary.budgetDepenseCentimes)}</dd>
      </div>
    </dl>
  );
}

export function PrecampaignCard({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const journal = useJournal(gameId);
  const entry = journal.data?.pages
    .flatMap((page) => page.entries)
    .find((e) => e.type === 'precampagne_simulee');
  const parsed = entry ? PrecampaignSummarySchema.safeParse(entry.details) : null;
  return (
    <section aria-labelledby="titre-precampagne" className={`${carton} space-y-2 p-3 sm:p-4`}>
      <h2 id="titre-precampagne" className="font-display text-lg font-extrabold">
        Sprint final : votre équipe vous passe la main
      </h2>
      <p className="text-sm">
        De septembre à mi-février, votre équipe a mené la campagne avec les mêmes règles que vos
        adversaires. <strong>Simulation du jeu</strong>, pas des faits réels.
      </p>
      {parsed?.success && <PrecampaignSummaryView summary={parsed.data} />}
      {journal.isPending && <p className="text-sm">Chargement du bilan de l’équipe…</p>}
      <button type="button" onClick={onClose} className="min-h-11 text-sm font-bold underline">
        À vous de jouer
      </button>
    </section>
  );
}
