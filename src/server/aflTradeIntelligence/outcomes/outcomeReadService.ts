import type { AflDraftTradeOutcomeMetricDefinition } from '@/types/aflDraftTradeOutcomes';

export const AFL_DRAFT_TRADE_PUBLIC_OUTCOME_SCOPE = 'public-afl-draft-trade-outcomes' as const;
export const AFL_DRAFT_TRADE_OUTCOME_METRIC_REGISTRY_VERSION = 'afl-outcome-metrics-v1' as const;

export const AFL_DRAFT_TRADE_OUTCOME_METRIC_DEFINITIONS = Object.freeze([
  {
    metricDefinitionId:
      'metric-definition:4e2606c943f029f3307df7bc4dd7343dd1782922ee7a77b222710e94f4ef174f',
    metricRegistryVersion: AFL_DRAFT_TRADE_OUTCOME_METRIC_REGISTRY_VERSION,
    metric: 'games',
    label: 'AFL games',
    unit: 'games',
    description:
      'AFL premiership-season games within the player, club-custody scope, and effective-through date stated by the release.',
    comparisonBasis:
      'Recorded and observed totals are compared only when identity, competition, custody scope, and observation window match exactly.',
  },
  {
    metricDefinitionId:
      'metric-definition:d794a7691ad0c642dfcbeaa0d8e4a2e965d63f5f3916ce1a6d36c139d3822eea',
    metricRegistryVersion: AFL_DRAFT_TRADE_OUTCOME_METRIC_REGISTRY_VERSION,
    metric: 'goals',
    label: 'AFL goals',
    unit: 'goals',
    description:
      'AFL premiership-season goals within the player, club-custody scope, and effective-through date stated by the release.',
    comparisonBasis:
      'Recorded and observed totals are compared only when identity, competition, custody scope, and observation window match exactly.',
  },
  {
    metricDefinitionId:
      'metric-definition:85e322f1da9d314642a80496ce54d153db9875def3fb7fb9d1f598c4b88a849d',
    metricRegistryVersion: AFL_DRAFT_TRADE_OUTCOME_METRIC_REGISTRY_VERSION,
    metric: 'coaches_votes',
    label: 'Coaches votes',
    unit: 'votes',
    description:
      'Published AFL Coaches Association votes covered by the exact source and seasons named by the release.',
    comparisonBasis:
      'A check requires an approved source with the same player identity, seasons, competition, and metric definition.',
  },
  {
    metricDefinitionId:
      'metric-definition:afbb9e92a72d0ee77193147734273d8217e0f458806da56ecd1d3ca9b520f40c',
    metricRegistryVersion: AFL_DRAFT_TRADE_OUTCOME_METRIC_REGISTRY_VERSION,
    metric: 'brownlow_votes',
    label: 'Brownlow votes',
    unit: 'votes',
    description:
      'Brownlow Medal votes covered by the exact source and seasons named by the release.',
    comparisonBasis:
      'A check requires an approved source with the same player identity, seasons, competition, and metric definition.',
  },
] satisfies readonly AflDraftTradeOutcomeMetricDefinition[]);
