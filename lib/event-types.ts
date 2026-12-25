export type Skill = { id: string; name: string; school: string; imagePath: string; sourceUrl: string };
export type EventOption = { id: string; label: string };
export type EventQuestion = { id: string; imageUrl: string; school: string; options: EventOption[] };
export type EventAttempt = {
  id: string; username: string; startedAt: string; expiresAt: string; submittedAt: string | null;
  answered: number; status: "active" | "submitted" | "expired" | "eliminated"; score?: number;
  endedReason?: "wrong_streak";
  correctAnswers?: number;
};
export type EventAnswerFeedback = { questionId: string; correct: boolean; points: number };
export type EventState = {
  configured: boolean; attempt: EventAttempt | null; questions: EventQuestion[]; attemptsUsed: number; serverNow: string;
  contact?: { zaloPhone: string };
  answerFeedback?: EventAnswerFeedback[];
};
export class EventError extends Error {
  constructor(public status: number, message: string, public code = "event_error", public retryAfter?: number) { super(message); }
}
