import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Frame, api } from '../api/client'

interface ItemProps {
  frame: Frame
  index: number
  sessionId: string
  onExcludeToggle: (id: string, excluded: boolean) => void
  onDelete: (id: string) => void
}

function FrameItem({ frame, index, sessionId, onExcludeToggle, onDelete }: ItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: frame.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`frame-item ${frame.excluded ? 'excluded' : ''} ${isDragging ? 'dragging' : ''}`}
    >
      <div className="drag-handle" {...attributes} {...listeners} title="Drag to reorder">
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
          <circle cx="3" cy="3" r="1.5" /><circle cx="7" cy="3" r="1.5" />
          <circle cx="3" cy="8" r="1.5" /><circle cx="7" cy="8" r="1.5" />
          <circle cx="3" cy="13" r="1.5" /><circle cx="7" cy="13" r="1.5" />
        </svg>
      </div>

      <img
        className="frame-thumb"
        src={api.frameUrl(sessionId, frame.id)}
        alt={frame.filename}
        loading="lazy"
      />

      <div className="frame-info">
        <div className="frame-name" title={frame.filename}>{frame.filename}</div>
        <div className="frame-index">#{index + 1}</div>
      </div>

      <div className="frame-actions">
        <input
          type="checkbox"
          className="exclude-toggle"
          checked={!frame.excluded}
          title={frame.excluded ? 'Excluded — click to include' : 'Included — click to exclude'}
          onChange={e => onExcludeToggle(frame.id, !e.target.checked)}
        />
        <button
          className="btn-danger"
          title="Remove frame"
          onClick={() => onDelete(frame.id)}
        >
          ×
        </button>
      </div>
    </div>
  )
}

interface Props {
  frames: Frame[]
  sessionId: string
  onChange: (frames: Frame[]) => void
  onDelete: (frameId: string) => void
}

export default function FrameList({ frames, sessionId, onChange, onDelete }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = frames.findIndex(f => f.id === active.id)
    const newIndex = frames.findIndex(f => f.id === over.id)
    onChange(arrayMove(frames, oldIndex, newIndex))
  }

  function handleExclude(id: string, excluded: boolean) {
    onChange(frames.map(f => (f.id === id ? { ...f, excluded } : f)))
  }

  const activeCount = frames.filter(f => !f.excluded).length

  return (
    <>
      <div className="frame-list-header">
        <span>{frames.length} frame{frames.length !== 1 ? 's' : ''}</span>
        <span>{activeCount} active</span>
      </div>
      <div className="frame-list-container">
        {frames.length === 0 ? (
          <div className="frame-list-empty">No frames yet — upload images above</div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={frames.map(f => f.id)} strategy={verticalListSortingStrategy}>
              {frames.map((frame, i) => (
                <FrameItem
                  key={frame.id}
                  frame={frame}
                  index={i}
                  sessionId={sessionId}
                  onExcludeToggle={handleExclude}
                  onDelete={onDelete}
                />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>
    </>
  )
}
