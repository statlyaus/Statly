import type { FantasyCategoryKey } from './fantasyCategories';
import type { DraftOperationalReadiness } from './draftReadiness';
import type { SocialNotificationPreferences } from './social';

// Core League Types
export type LeagueType = 'public' | 'private';
export type LeagueStatus = 'preseason' | 'active' | 'completed';
export type TradeReview = 'none' | 'admin' | 'veto';
/** Non-FAAB waivers always run in rolling priority order; a FAAB budget switches to bids. */
export type WaiverRuleOption = 'rolling';
export type MemberRole = 'owner' | 'manager' | 'member';
export type DraftTypeOption = 'snake' | 'linear';
export type DraftPickOrder = 'random' | 'manual';
const LEAGUE_SCORING_MODES = ['H2H_EACH_CATEGORY', 'H2H_MOST_CATEGORIES'] as const;
export type LeagueScoringMode = (typeof LEAGUE_SCORING_MODES)[number];

export function isLeagueScoringMode(value: unknown): value is LeagueScoringMode {
  return LEAGUE_SCORING_MODES.some((mode) => mode === value);
}

export type LeagueFixtureGenerationMode = 'AUTOMATIC' | 'MANUAL';
/** A league format is independent of scoring mode and categories (Bloodsucker #1275, No Losers #1290). */
export type LeagueFormat = 'STANDARD' | 'BLOODSUCKER' | 'NO_LOSERS';
export type ActiveLineupSlot = 'FWD' | 'DEF' | 'MID' | 'RUC' | 'UTIL';
export type CategoryDirection = 'HIGH_WINS' | 'LOW_WINS';
export type MigrationLegacyBadge = 'REIGNING_PREMIER' | 'WOODEN_SPOON';

export interface MigrationSlotInput {
  teamName: string;
  placeholderCoach?: string | null;
  prevFinishRank?: number | null;
  legacyBadge?: MigrationLegacyBadge | null;
}

export interface MigrationSlotSummary {
  id: string;
  teamName: string;
  placeholderCoach: string | null;
  prevFinishRank: number | null;
  legacyBadge: MigrationLegacyBadge | null;
  status: 'UNCLAIMED' | 'CLAIMED';
}

export type LeagueLineupSlotSettings = Record<ActiveLineupSlot, number>;

// League Configuration Interfaces
export interface TradeSettings {
  tradeLimit: number; // Max trades per season per team
  tradeReview: TradeReview;
  tradeDeadline?: string; // ISO date string
  offerExpiryHours?: number;
  reviewHours?: number;
  vetoThreshold?: number;
}

export interface WaiverWireSettings {
  waiverOrder: string[]; // Array of team IDs in order
  waiverPeriodHours: number; // Hours before waivers process
}

/** Whether a new team can join, and why not. The join command refuses on the same rule. */
export type LeagueJoinStatus = 'open' | 'full' | 'draft_started' | 'competition_published';

// Main League Interface
export interface League {
  id: string;
  name: string;
  code: string; // Unique 8-character join code (LEAGUE_CONSTRAINTS.code)
  type: LeagueType;
  ownerId: string; // User ID of creator/admin
  maxTeams: number;
  categories: FantasyCategoryKey[]; // Scoring categories
  tradeSettings: TradeSettings;
  waiverWire: WaiverWireSettings;
  createdAt: string; // ISO timestamp
  status: LeagueStatus;
  description?: string;
  draftDate?: string; // ISO timestamp
  timeZone?: string; // IANA timezone name for league scheduling
  draftType?: DraftTypeOption;
  pickOrder?: DraftPickOrder;
  waiverRule?: WaiverRuleOption;
  /** Each team's season budget where waivers run on FAAB bids; null where they run in order. */
  faabBudget?: number | null;
  scoringMode?: LeagueScoringMode;
  fixtureGenerationMode?: LeagueFixtureGenerationMode;
  leagueFormat?: LeagueFormat;
  lineupSlots?: LeagueLineupSlotSettings;
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  scoringSettingsLockedAt?: string;
  currentTeams?: number; // Computed field for current member count
  unclaimedMigrationSlotCount?: number; // Imported teams nobody has claimed yet
  draftReadiness?: DraftOperationalReadiness;
  joinStatus?: LeagueJoinStatus;
  /** Whether the owner can still remove a team. The remove command enforces the same rule. */
  memberRemovalOpen?: boolean;
}

// A type alias, not an interface: Prisma's JSON input type accepts it.
export type LeagueMemberNotificationSettings = {
  tradePush: boolean;
  waiverPush: boolean;
  draftReminder: boolean;
  scoringAlerts: boolean;
  /** Unset means on, as for a coach who saved these before lineup reminders existed. */
  lineupReminder?: boolean;
  /** League emails. Unset means on; the unsubscribe link and the team settings switch store it. */
  emailNotifications?: boolean;
  social?: SocialNotificationPreferences;
};

// API/UI shape for league members (client-side), dates as ISO strings
export interface LeagueMember {
  id: string;
  leagueId: string;
  userId: string;
  managerName?: string;
  role: MemberRole;
  teamName: string;
  teamLogoUrl?: string;
  teamLogoPositionX?: number;
  teamLogoPositionY?: number;
  teamLogoZoom?: number;
  notificationSettings?: LeagueMemberNotificationSettings;
  isCoCommissioner?: boolean;
  joinedAt: string; // ISO timestamp
  leftAt?: string; // ISO timestamp
  isActive?: boolean;
}

// League Creation Input
export interface CreateLeagueRequest {
  name: string;
  type: LeagueType;
  maxTeams: number;
  categories: FantasyCategoryKey[];
  description?: string;
  tradeSettings?: Partial<TradeSettings>;
  waiverWire?: Partial<WaiverWireSettings>;
  draftDate?: string;
  timeZone?: string;
  draftType?: DraftTypeOption;
  pickOrder?: DraftPickOrder;
  keeperCount?: number;
  waiverRule?: WaiverRuleOption;
  scoringMode?: LeagueScoringMode;
  fixtureGenerationMode?: LeagueFixtureGenerationMode;
  leagueFormat?: LeagueFormat;
  lineupSlots?: LeagueLineupSlotSettings;
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  ownerTeamName?: string;
  migrationSlots?: MigrationSlotInput[];
}

// League Join Request
export interface JoinLeagueRequest {
  code?: string; // For private leagues
  teamName?: string;
  migrationSlotId?: string;
}

// Validation Schemas
export const LEAGUE_CONSTRAINTS = {
  name: {
    minLength: 3,
    maxLength: 50,
  },
  code: {
    length: 8, // Always 8 characters
    pattern: /^[A-Z0-9]{8}$/, // Uppercase letters and numbers only
  },
  maxTeams: {
    min: 4,
    max: 20,
  },
  categories: {
    min: 3,
    max: 10,
  },
  teamName: {
    minLength: 3,
    maxLength: 30,
  },
  description: {
    maxLength: 500,
  },
} as const;
