import { isLessonId, lessons, type LessonId } from '../../lib/lesson-catalog';

export function LessonSelect({ label, lesson, onChange, disabled }: {
  label: string; lesson: LessonId; onChange: (id: LessonId) => void; disabled?: boolean;
}) {
  return <label>{label}
    <select value={lesson} disabled={disabled} onChange={event => {
      const id = event.currentTarget.value;
      if (isLessonId(id)) onChange(id);
    }}>
      {Object.entries(lessons).map(([id, item]) => <option key={id} value={id}>{item.title}</option>)}
    </select>
  </label>;
}
