/**
 * Stores lightweight workspace preferences locally (never document text or PDF bytes).
 */

const STORAGE_KEY = 'academic-recovery-prefs-v1';

export interface WorkspacePreferences {
  activeCourseId: number | null;
  studentId: string;
  planIdsByCourse: Record<string, number>;
  examDatesByCourse: Record<string, string>;
}

const DEFAULT_PREFS: WorkspacePreferences = {
  activeCourseId: null,
  studentId: 'student-1',
  planIdsByCourse: {},
  examDatesByCourse: {},
};

export function loadPreferences(): WorkspacePreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      activeCourseId:
        typeof parsed.activeCourseId === 'number' ? parsed.activeCourseId : null,
      studentId:
        typeof parsed.studentId === 'string' && parsed.studentId.trim()
          ? parsed.studentId.trim()
          : DEFAULT_PREFS.studentId,
      planIdsByCourse:
        parsed.planIdsByCourse && typeof parsed.planIdsByCourse === 'object'
          ? parsed.planIdsByCourse
          : {},
      examDatesByCourse:
        parsed.examDatesByCourse && typeof parsed.examDatesByCourse === 'object'
          ? parsed.examDatesByCourse
          : {},
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(prefs: WorkspacePreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}
