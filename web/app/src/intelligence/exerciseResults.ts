/* Question-level results for Phase 4 weakness detection.
 *
 * The drills in the frontend answer one question at a time, and the server's
 * /intelligence/exercise-results route is what turns those answers into
 * evidence for weakness detection. This is a fire-and-forget door: a signed
 * out or offline device drops the sample silently and the drill never waits
 * for the network. `window.ExerciseResults` is installed by main-core.js and
 * shared with the page's plain scripts (Practice, Weekly quiz, Journey), so
 * every panel posts the same shape to the same route.
 */

export interface ExerciseResultInput {
  exercise_id: string;
  question_id: string;
  topic?: string;
  skill?: string;
  submitted_answer?: string;
  correct: boolean;
  difficulty?: string;
  evaluation?: Record<string, unknown>;
}

export function recordExerciseResults(input: ExerciseResultInput | ExerciseResultInput[]): void {
  const items = Array.isArray(input) ? input : [input];
  if (!items.length) return;
  try {
    const w = window as unknown as {
      ExerciseResults?: { record?(list: ExerciseResultInput | ExerciseResultInput[]): void };
      Cloud?: {
        enabled?: boolean;
        profile?: unknown;
        accessToken?: string | null;
        request?: (path: string, options: Record<string, unknown>) => Promise<unknown>;
      };
    };
    if (w.ExerciseResults && typeof w.ExerciseResults.record === 'function') {
      w.ExerciseResults.record(items);
      return;
    }
    const cloud = w.Cloud;
    if (!cloud || !cloud.enabled || typeof cloud.request !== 'function') return;
    if (!cloud.profile && !cloud.accessToken) return;
    void cloud.request('/intelligence/exercise-results', {
      method: 'POST',
      body: { items },
    }).catch(() => { /* a dropped sample must never break a drill */ });
  } catch {
    /* never break a drill */
  }
}
