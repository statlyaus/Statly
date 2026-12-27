'use client';

import { buttonStyles } from '@/components/ui/controlStyles';

import { formatDate, type CompetitionSettingsPanelProps } from './competitionSettingsModel';
import { CompetitionDeadlineForm } from './CompetitionDeadlineForm';
import { CompetitionFixtureEditor } from './CompetitionFixtureEditor';
import { CompetitionRulesForm } from './CompetitionRulesForm';
import { useCompetitionSettings } from './useCompetitionSettings';

export function CompetitionSettingsPanel(props: CompetitionSettingsPanelProps): React.JSX.Element {
  const settings = useCompetitionSettings(props);
  const { snapshot, rules, message, isLoading, isPublished, canManage, preflightSummary } =
    settings;

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading competition settings.</div>;
  }

  if (!snapshot || !rules) {
    return (
      <div className="space-y-3 text-sm">
        <p role="status" aria-live="polite" className="text-destructive-text">
          {message ?? 'Competition settings are unavailable.'}
        </p>
        <button
          type="button"
          onClick={() => void settings.loadSnapshot()}
          className={buttonStyles()}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <section
      id="competition-rules"
      aria-labelledby="competition-rules-title"
      className="scroll-mt-6 border border-border bg-card p-5 max-md:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="competition-rules-title" className="heading-card text-foreground">
            Competition rules
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{preflightSummary}</p>
        </div>
        <span
          aria-label={`Competition status: ${snapshot.status}`}
          className="rounded-sm border border-border bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground"
        >
          {snapshot.status === 'PENDING' ? 'Published but pending' : snapshot.status}
        </span>
      </div>

      {message ? (
        <p role="status" aria-live="polite" className="mt-4 text-sm text-foreground">
          {message}
        </p>
      ) : null}

      <CompetitionRulesForm settings={settings} snapshot={snapshot} rules={rules} />

      {isPublished ? (
        <div className="mt-6 space-y-4 border-t border-border pt-4 text-sm text-muted-foreground">
          <p>
            Fixture version {snapshot.fixtureVersion} was published{' '}
            {formatDate(snapshot.publishedAt)}. Rules are read-only after publication.
          </p>
          {canManage ? <CompetitionDeadlineForm settings={settings} snapshot={snapshot} /> : null}
          <CompetitionFixtureEditor settings={settings} snapshot={snapshot} />
        </div>
      ) : null}
    </section>
  );
}
