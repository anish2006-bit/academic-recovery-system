import { BookMarked, Plus, User } from 'lucide-react';
import { useState } from 'react';
import { CourseView } from '../types/api';

interface CourseContextBarProps {
  courses: CourseView[];
  activeCourseId: number | null;
  studentId: string;
  students: string[];
  onSelectCourse: (courseId: number) => void;
  onStudentIdChange: (studentId: string) => void;
  onCreateCourse: (name: string) => Promise<void>;
  isCreatingCourse: boolean;
}

export function CourseContextBar({
  courses,
  activeCourseId,
  studentId,
  students,
  onSelectCourse,
  onStudentIdChange,
  onCreateCourse,
  isCreatingCourse,
}: CourseContextBarProps) {
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError('Enter a course name.');
      return;
    }
    setFormError(null);
    await onCreateCourse(trimmed);
    setNewName('');
    setShowNew(false);
  };

  return (
    <div className="rounded-xl border border-border-subtle bg-surface px-4 py-2.5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-muted">
            <BookMarked className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
            <span>Course</span>
          </div>

          {courses.length > 0 ? (
            <select
              aria-label="Active course"
              value={activeCourseId ?? ''}
              onChange={(e) => {
                const id = Number(e.target.value);
                if (Number.isInteger(id)) onSelectCourse(id);
              }}
              className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-semibold text-navy focus:border-teal focus:bg-surface"
            >
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name} (#{course.id})
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-meta">No courses created yet</span>
          )}

          <button
            type="button"
            onClick={() => setShowNew((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-border bg-teal-soft px-2.5 py-1 text-xs font-semibold text-teal-dark hover:bg-teal-border/50"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            New Course
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="student-id-input"
            className="inline-flex items-center gap-1 text-xs font-semibold text-navy-muted"
          >
            <User className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
            <span>Student</span>
          </label>
          <input
            id="student-id-input"
            type="text"
            list="saved-student-profiles"
            maxLength={100}
            value={studentId}
            onChange={(e) => onStudentIdChange(e.target.value)}
            placeholder="student-1"
            className="w-40 sm:w-44 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 font-mono text-xs text-navy focus:border-teal focus:bg-surface"
          />
          <datalist id="saved-student-profiles">
            {students.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </div>
      </div>

      {showNew && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-2.5"
        >
          <input
            type="text"
            maxLength={100}
            placeholder="Course name (e.g. Classical Mechanics)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 min-w-[200px] rounded-lg border border-border-strong bg-canvas px-3 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
          />
          <button
            type="submit"
            disabled={isCreatingCourse}
            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-navy-soft disabled:opacity-60"
          >
            {isCreatingCourse ? 'Creating…' : 'Create'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNew(false);
              setFormError(null);
            }}
            className="rounded-lg px-2 py-1.5 text-xs text-navy-muted hover:text-navy"
          >
            Cancel
          </button>
          {formError && <p className="w-full text-xs text-crimson-text">{formError}</p>}
        </form>
      )}
    </div>
  );
}
