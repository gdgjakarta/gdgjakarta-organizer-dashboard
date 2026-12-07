import type {
  CustomQuestion,
  EventFeedbackAudienceConfig,
  EventFeedbackConfig,
  FeedbackAudience,
  FeedbackResponse,
} from "@/lib/firestore/types";

export interface FeedbackMetricsContext {
  audience?: FeedbackAudience;
  totalEligibleRecipients?: number;
}

export interface FeedbackGridRowMetric {
  row: string;
  average: number;
  count: number;
  distribution: Record<string, number>;
}

export interface FeedbackQuestionBreakdown {
  questionId: string;
  label: string;
  type: CustomQuestion["type"];
  totalAnswers: number;
  average?: number;
  distribution?: Array<{ label: string; count: number; percentage: number }>;
  gridAverages?: FeedbackGridRowMetric[];
  textSamples?: string[];
}

export interface FeedbackOpenTextSampleGroup {
  questionLabel: string;
  answers: string[];
}

export interface FeedbackComputedMetrics {
  totalResponses: number;
  anonymousCount: number;
  contactableCount: number;
  avgSatisfaction: number | null;
  avgNps: number | null;
  responseRatePercent: number | null;
  topRequestedTopics: Array<{ topic: string; count: number }>;
  lowestRatedAreas: Array<{ area: string; average: number }>;
  questionBreakdowns: FeedbackQuestionBreakdown[];
  deterministicSuggestions: string[];
  openTextSamples: FeedbackOpenTextSampleGroup[];
}

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Extracts a numeric rating (1..5) from a grid column label like "4 - Very Good" or "5".
 */
function parseRatingNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val !== "string") return null;
  const match = val.trim().match(/^(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function resolveQuestionsForMetrics(
  responses: FeedbackResponse[],
  config?: EventFeedbackConfig | EventFeedbackAudienceConfig | null,
  audience?: FeedbackAudience,
): CustomQuestion[] {
  if (config) {
    if ("questions" in config && Array.isArray(config.questions)) {
      return config.questions;
    }
    if ("attendee" in config && "speaker" in config) {
      const aud = audience ?? responses[0]?.audience ?? "attendee";
      return aud === "speaker" ? (config.speaker?.questions ?? []) : (config.attendee?.questions ?? []);
    }
  }

  // Fallback: infer basic question shapes from response keys
  const seenKeys = new Set<string>();
  const inferred: CustomQuestion[] = [];
  for (const res of responses) {
    for (const [key, val] of Object.entries(res.answers ?? {})) {
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      let type: CustomQuestion["type"] = "text";
      if (typeof val === "number") type = "linear_scale";
      else if (Array.isArray(val)) type = "multiselect";
      else if (val && typeof val === "object") type = "rating_grid";
      inferred.push({
        id: key,
        label: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        type,
        required: false,
      });
    }
  }
  return inferred;
}

/**
 * Computes aggregated metrics, question breakdowns, and deterministic next-event suggestions.
 * Strictly avoids including any PII (respondent_name / respondent_email) in open-text samples.
 */
export function computeFeedbackMetrics(
  responses: FeedbackResponse[],
  config?: EventFeedbackConfig | EventFeedbackAudienceConfig | null,
  context?: FeedbackMetricsContext,
): FeedbackComputedMetrics {
  const totalResponses = responses.length;
  let anonymousCount = 0;
  let contactableCount = 0;

  for (const r of responses) {
    if (r.is_anonymous || !r.contact_consent) {
      anonymousCount += 1;
    } else {
      contactableCount += 1;
    }
  }

  const questions = resolveQuestionsForMetrics(responses, config, context?.audience);
  const questionBreakdowns: FeedbackQuestionBreakdown[] = [];
  const openTextSamples: FeedbackOpenTextSampleGroup[] = [];
  const lowestRatedAreas: Array<{ area: string; average: number }> = [];
  const topicCounts = new Map<string, number>();

  for (const q of questions) {
    const rawValues = responses.map((r) => r.answers?.[q.id]).filter((v) => v !== undefined && v !== null && v !== "");

    if (q.type === "linear_scale") {
      const min = q.scale_min ?? 1;
      const max = q.scale_max ?? 5;
      const counts = new Map<number, number>();
      for (let i = min; i <= max; i += 1) counts.set(i, 0);

      let sum = 0;
      let validCount = 0;
      for (const val of rawValues) {
        const num = parseRatingNumber(val);
        if (num !== null) {
          sum += num;
          validCount += 1;
          counts.set(num, (counts.get(num) ?? 0) + 1);
        }
      }

      const distribution = Array.from(counts.entries()).map(([score, count]) => ({
        label: String(score),
        count,
        percentage: validCount > 0 ? roundTo2((count / validCount) * 100) : 0,
      }));

      questionBreakdowns.push({
        questionId: q.id,
        label: q.label,
        type: q.type,
        totalAnswers: validCount,
        average: validCount > 0 ? roundTo2(sum / validCount) : undefined,
        distribution,
      });
      continue;
    }

    if (q.type === "rating_grid") {
      const rowStats = new Map<string, { sum: number; count: number; dist: Record<string, number> }>();
      for (const row of q.grid_rows ?? []) {
        rowStats.set(row, { sum: 0, count: 0, dist: {} });
      }

      let totalGridResponses = 0;
      for (const val of rawValues) {
        if (!val || typeof val !== "object" || Array.isArray(val)) continue;
        totalGridResponses += 1;
        for (const [rowKey, colVal] of Object.entries(val as Record<string, unknown>)) {
          if (typeof colVal !== "string" || !colVal.trim()) continue;
          const entry = rowStats.get(rowKey) ?? { sum: 0, count: 0, dist: {} };
          const num = parseRatingNumber(colVal);
          if (num !== null) {
            entry.sum += num;
            entry.count += 1;
          }
          entry.dist[colVal] = (entry.dist[colVal] ?? 0) + 1;
          rowStats.set(rowKey, entry);
        }
      }

      const gridAverages: FeedbackGridRowMetric[] = Array.from(rowStats.entries()).map(([row, stat]) => {
        const avg = stat.count > 0 ? roundTo2(stat.sum / stat.count) : 0;
        if (stat.count > 0) {
          lowestRatedAreas.push({ area: row, average: avg });
        }
        return {
          row,
          average: avg,
          count: stat.count,
          distribution: stat.dist,
        };
      });

      questionBreakdowns.push({
        questionId: q.id,
        label: q.label,
        type: q.type,
        totalAnswers: totalGridResponses,
        gridAverages,
      });
      continue;
    }

    if (q.type === "select" || q.type === "radio" || q.type === "checkbox" || q.type === "multiselect") {
      const counts = new Map<string, number>();
      let answerCount = 0;
      for (const val of rawValues) {
        const items = Array.isArray(val) ? val.map(String) : [String(val)];
        if (items.length > 0) answerCount += 1;
        for (const item of items) {
          const clean = item.trim();
          if (!clean) continue;
          counts.set(clean, (counts.get(clean) ?? 0) + 1);
          if (q.id === "future_topics" || q.id.includes("topic")) {
            topicCounts.set(clean, (topicCounts.get(clean) ?? 0) + 1);
          }
        }
      }

      const distribution = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([label, count]) => ({
          label,
          count,
          percentage: answerCount > 0 ? roundTo2((count / answerCount) * 100) : 0,
        }));

      questionBreakdowns.push({
        questionId: q.id,
        label: q.label,
        type: q.type,
        totalAnswers: answerCount,
        distribution,
      });
      continue;
    }

    // text / textarea
    const samples = rawValues
      .map((v) => (typeof v === "string" ? v.trim() : ""))
      .filter(Boolean)
      .slice(0, 50);

    if (samples.length > 0) {
      openTextSamples.push({ questionLabel: q.label, answers: samples });
    }

    questionBreakdowns.push({
      questionId: q.id,
      label: q.label,
      type: q.type,
      totalAnswers: samples.length,
      textSamples: samples,
    });
  }

  const satisfactionMetric =
    questionBreakdowns.find((q) => q.questionId === "overall_satisfaction") ??
    questionBreakdowns.find((q) => q.questionId === "overall_speaker_experience") ??
    questionBreakdowns.find((q) => q.type === "linear_scale");

  const npsMetric = questionBreakdowns.find((q) => q.questionId === "nps_recommend");

  const avgSatisfaction = satisfactionMetric?.average ?? null;
  const avgNps = npsMetric?.average ?? null;

  const responseRatePercent =
    context?.totalEligibleRecipients && context.totalEligibleRecipients > 0
      ? roundTo2((totalResponses / context.totalEligibleRecipients) * 100)
      : null;

  const topRequestedTopics = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([topic, count]) => ({ topic, count }));

  lowestRatedAreas.sort((a, b) => a.average - b.average);

  const deterministicSuggestions: string[] = [];
  if (totalResponses === 0) {
    deterministicSuggestions.push("No responses yet — share the feedback QR or send a post-event reminder email.");
  } else {
    const lowAreas = lowestRatedAreas.filter((a) => a.average > 0 && a.average < 4.0).slice(0, 3);
    for (const area of lowAreas) {
      deterministicSuggestions.push(
        `Prioritize improving "${area.area}" (avg ${area.average.toFixed(2)}/5) in the next event checklist.`,
      );
    }
    if (avgSatisfaction !== null && avgSatisfaction >= 4.3) {
      deterministicSuggestions.push(
        `Strong overall satisfaction (${avgSatisfaction.toFixed(2)}/5) — keep the current session format and pacing.`,
      );
    } else if (avgSatisfaction !== null && avgSatisfaction < 3.8) {
      deterministicSuggestions.push(
        `Overall satisfaction is ${avgSatisfaction.toFixed(2)}/5 — review open-text comments for recurring friction points.`,
      );
    }
    if (topRequestedTopics.length > 0) {
      const top2 = topRequestedTopics
        .slice(0, 2)
        .map((t) => `${t.topic} (${t.count})`)
        .join(", ");
      deterministicSuggestions.push(`Top requested topics for the next meetup: ${top2}.`);
    }
    if (responseRatePercent !== null && responseRatePercent < 20) {
      deterministicSuggestions.push(
        `Response rate is ${responseRatePercent}% — consider displaying the feedback QR before closing remarks or sending a +2h reminder.`,
      );
    }
  }

  return {
    totalResponses,
    anonymousCount,
    contactableCount,
    avgSatisfaction,
    avgNps,
    responseRatePercent,
    topRequestedTopics,
    lowestRatedAreas: lowestRatedAreas.slice(0, 6),
    questionBreakdowns,
    deterministicSuggestions,
    openTextSamples,
  };
}

/**
 * Builds a zero-PII prompt for Gemini 2.5 Flash to synthesize event feedback insights.
 */
export function buildFeedbackAiPrompt(
  eventTitle: string,
  audience: FeedbackAudience,
  metrics: FeedbackComputedMetrics,
  openTextSamples: FeedbackOpenTextSampleGroup[],
): string {
  const truncatedSamples = openTextSamples.map((group) => ({
    question: group.questionLabel,
    responses: group.answers.slice(0, 25).map((ans) => ans.slice(0, 350)),
  }));

  return [
    `You are an experienced GDG Jakarta (Google Developer Group Jakarta) community organizer analyzing post-event ${audience} feedback.`,
    `Event: "${eventTitle || "GDG Jakarta Event"}"`,
    `Total Responses: ${metrics.totalResponses} (Anonymous: ${metrics.anonymousCount}, Contactable: ${metrics.contactableCount})`,
    `Average Satisfaction (1-5): ${metrics.avgSatisfaction ?? "N/A"}`,
    `Average Recommendation / NPS (1-5): ${metrics.avgNps ?? "N/A"}`,
    `Lowest Rated Areas: ${JSON.stringify(metrics.lowestRatedAreas)}`,
    `Top Requested Topics: ${JSON.stringify(metrics.topRequestedTopics)}`,
    `Anonymized Open-Text Feedback Samples (zero PII): ${JSON.stringify(truncatedSamples)}`,
    "",
    "Return ONLY valid JSON (no markdown fences) with this exact shape:",
    `{`,
    `  "summary": "2-3 sentence executive summary of the feedback.",`,
    `  "strengths": ["3 concise bullet points of what worked well"],`,
    `  "improvements": ["3 concise bullet points of what needs improvement"],`,
    `  "next_event_actions": ["3 concrete, actionable recommendations for the next GDG Jakarta event"],`,
    `  "speaker_highlights": ["1-2 notable takeaways about speakers/sessions if mentioned"]`,
    `}`,
  ].join("\n");
}
