import { toast } from 'sonner'

/**
 * The Undo half of the shared destructive-action pattern: after something
 * is archived or removed, confirm it in words and offer Undo in the same
 * breath (audit W10 — Undo preferred wherever the action is reversible).
 */
export function toastWithUndo(message: string, onUndo: () => void | Promise<void>, description?: string) {
  toast.success(message, {
    description,
    duration: 8000,
    action: {
      label: 'Undo',
      onClick: () => {
        void onUndo()
      },
    },
  })
}
