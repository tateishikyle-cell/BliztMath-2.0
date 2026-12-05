import { MathOperation, RoomSettings, UserStats } from '../types/game';
import { buildRoomSettingsFromLevel, OPERATION_CATALOG } from './mathGenerator';

export type TopicMasteryStatus = 'Needs Work' | 'Improving' | 'Strong' | 'Not Practiced';

export interface TopicAnalysis {
  operation: MathOperation;
  label: string;
  shortLabel: string;
  symbol: string;
  correct: number;
  wrong: number;
  skipped: number;
  attempts: number;
  accuracyPct: number | null;
  avgTimeSec: number | null;
  weaknessScore: number;
  status: TopicMasteryStatus;
}

export interface PersonalQuestionSet {
  settings: RoomSettings;
  topicWeights: Partial<Record<MathOperation, number>>;
  focusTopics: TopicAnalysis[];
  hasPersonalData: boolean;
  headline: string;
  rationale: string;
}

export function analyzeUserTopics(stats: UserStats): TopicAnalysis[] {
  return OPERATION_CATALOG.map((meta) => {
    const raw = stats.topics[meta.id];
    const correct = raw?.correct ?? 0;
    const wrong = raw?.wrong ?? 0;
    const skipped = raw?.skipped ?? 0;
    const attempts = correct + wrong + skipped;
    const accuracyPct = attempts > 0 ? Math.round((correct / attempts) * 100) : null;
    const avgTimeSec =
      attempts > 0 && raw?.totalTimeMs ? Number((raw.totalTimeMs / attempts / 1000).toFixed(1)) : null;

    let status: TopicMasteryStatus = 'Not Practiced';
    let weaknessScore = 2.2;

    if (attempts > 0 && accuracyPct !== null) {
      const missCount = wrong + skipped;
      const errorRate = 1 - correct / attempts;
      const slowPenalty = avgTimeSec !== null && avgTimeSec > 6 ? Math.min(1.5, (avgTimeSec - 6) * 0.15) : 0;
      weaknessScore = Number((errorRate * 6 + Math.min(3, missCount * 0.45) + slowPenalty).toFixed(2));

      if (accuracyPct < 70 || (wrong >= 2 && accuracyPct < 80)) {
        status = 'Needs Work';
      } else if (accuracyPct < 88 || skipped > 0) {
        status = 'Improving';
      } else {
        status = 'Strong';
      }
    }

    return {
      operation: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      symbol: meta.symbol,
      correct,
      wrong,
      skipped,
      attempts,
      accuracyPct,
      avgTimeSec,
      weaknessScore,
      status,
    };
  });
}

export function buildPersonalQuestionSet(
  stats: UserStats,
  preferredLevel?: number,
  preferredDurationSec: number = 60
): PersonalQuestionSet {
  const analyses = analyzeUserTopics(stats);
  const practiced = analyses.filter((t) => t.attempts > 0);

  if (practiced.length === 0) {
    const starterOps: MathOperation[] = ['add', 'subtract', 'multiply', 'divide', 'percent'];
    const starterWeights: Partial<Record<MathOperation, number>> = {
      add: 1,
      subtract: 1,
      multiply: 1.5,
      divide: 1.5,
      percent: 1.5,
    };
    const settings = buildRoomSettingsFromLevel(preferredLevel ?? 4, {
      durationSec: preferredDurationSec,
      operations: starterOps,
    });
    settings.preset = 'custom';
    return {
      settings,
      topicWeights: starterWeights,
      focusTopics: analyses.filter((t) => starterOps.includes(t.operation)),
      hasPersonalData: false,
      headline: 'Starter Diagnostic Set',
      rationale:
        'Play your first solo or online round to record your accuracy. Once you answer questions, your personal set will target the topics where you miss or skip the most.',
    };
  }

  const weakPracticed = practiced
    .filter((t) => t.status === 'Needs Work' || t.status === 'Improving' || t.wrong + t.skipped > 0)
    .sort((a, b) => b.weaknessScore - a.weaknessScore);

  const unpracticed = analyses.filter((t) => t.attempts === 0);

  let selected: TopicAnalysis[] = [];
  if (weakPracticed.length >= 2) {
    selected = weakPracticed.slice(0, 4);
    if (selected.length < 3 && unpracticed.length > 0) {
      selected = [...selected, ...unpracticed.slice(0, 3 - selected.length)];
    }
  } else if (weakPracticed.length === 1) {
    const others = practiced
      .filter((t) => t.operation !== weakPracticed[0].operation)
      .sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100));
    selected = [
      weakPracticed[0],
      ...others.slice(0, 1),
      ...unpracticed.slice(0, 2),
    ].slice(0, 4);
  } else {
    const lowestAccuracy = [...practiced].sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100));
    selected = [...unpracticed.slice(0, 2), ...lowestAccuracy.slice(0, 2)].slice(0, 4);
  }

  if (selected.length === 0) {
    selected = analyses.slice(0, 4);
  }

  const topicWeights: Partial<Record<MathOperation, number>> = {};
  selected.forEach((topic, index) => {
    const baseWeight = Math.max(1.2, topic.weaknessScore + 1);
    const rankBoost = index === 0 ? 1.5 : index === 1 ? 1.2 : 1;
    topicWeights[topic.operation] = Number((baseWeight * rankBoost).toFixed(2));
  });

  const totalAttempts = stats.totalCorrect + stats.totalWrong + stats.totalSkipped;
  const overallAcc = totalAttempts > 0 ? stats.totalCorrect / totalAttempts : 0.75;
  const recentLevel = stats.recentMatches[0]?.level ?? 4;
  const suggestedLevel =
    preferredLevel ??
    Math.max(
      1,
      Math.min(
        20,
        overallAcc < 0.6
          ? Math.max(2, recentLevel - 1)
          : overallAcc >= 0.9 && stats.matchesPlayed >= 2
            ? Math.min(20, recentLevel + 1)
            : recentLevel
      )
    );

  const settings = buildRoomSettingsFromLevel(suggestedLevel, {
    durationSec: preferredDurationSec,
    operations: selected.map((s) => s.operation),
  });
  settings.preset = 'custom';

  const topWeak = weakPracticed.slice(0, 2);
  let headline = 'Targeted Weak-Spot Practice Set';
  let rationale = '';

  if (topWeak.length > 0) {
    const summaryParts = topWeak.map(
      (t) => `${t.label} (${t.accuracyPct ?? 0}% accuracy, ${t.wrong + t.skipped} missed/skipped)`
    );
    rationale = `Weighted heavily toward ${summaryParts.join(' and ')} so you get extra reps where you need them most.`;
  } else {
    headline = 'Next-Step Challenge Set';
    rationale = `You have strong accuracy across your practiced topics, so this set mixes your lowest-accuracy areas with new topics to round out your skills.`;
  }

  return {
    settings,
    topicWeights,
    focusTopics: selected,
    hasPersonalData: true,
    headline,
    rationale,
  };
}
