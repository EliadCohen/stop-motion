import { useRef, useState, DragEvent } from 'react'

const IMAGE_TYPES = new Set([
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif',
  'image/bmp', 'image/tiff', 'image/webp',
])

interface Props {
  onFiles: (files: File[]) => Promise<void>
  disabled?: boolean
}

export default function FileUploader({ onFiles, disabled }: Props) {
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadMsg, setUploadMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)

  function filterAndSort(rawFiles: FileList | null): File[] {
    if (!rawFiles) return []
    return Array.from(rawFiles)
      .filter(f => IMAGE_TYPES.has(f.type))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  }

  async function handle(files: File[]) {
    if (!files.length) return
    setUploading(true)
    setUploadMsg(`Uploading ${files.length} file${files.length > 1 ? 's' : ''}…`)
    try {
      await onFiles(files)
      setUploadMsg(`Added ${files.length} frame${files.length > 1 ? 's' : ''}`)
    } catch (e) {
      setUploadMsg(`Upload failed: ${(e as Error).message}`)
    } finally {
      setUploading(false)
    }
  }

  function onDragOver(e: DragEvent) {
    e.preventDefault()
    setDragging(true)
  }

  function onDragLeave() {
    setDragging(false)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    handle(filterAndSort(e.dataTransfer.files))
  }

  return (
    <div className="uploader">
      <div
        className={`drop-zone ${dragging ? 'dragging' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <p>Drop images or a folder here</p>
        <div className="upload-buttons">
          <button
            className="btn-secondary"
            disabled={disabled || uploading}
            onClick={() => fileRef.current?.click()}
          >
            Add Files
          </button>
          <button
            className="btn-secondary"
            disabled={disabled || uploading}
            onClick={() => folderRef.current?.click()}
          >
            Add Folder
          </button>
        </div>
      </div>
      {uploadMsg && <div className="upload-progress">{uploadMsg}</div>}

      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => { handle(filterAndSort(e.target.files)); e.target.value = '' }}
      />
      {/* webkitdirectory is not in standard TS types */}
      <input
        ref={folderRef}
        type="file"
        multiple
        accept="image/*"
        style={{ display: 'none' }}
        {...{ webkitdirectory: '' }}
        onChange={e => { handle(filterAndSort(e.target.files)); e.target.value = '' }}
      />
    </div>
  )
}
