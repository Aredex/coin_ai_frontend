import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as LucideIcons from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Plus } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useMutateTags } from '@/hooks/useMutateTags'
import { tagSchema } from '@/schemas/tag.schema'
import type { TagFormData } from '@/schemas/tag.schema'
import type { Tag } from '@/types/tag.types'

// Set curado de íconos para tags custom (distinto del set de tags de sistema)
const ICON_OPTIONS = [
  'Tag',
  'Star',
  'Coffee',
  'ShoppingBag',
  'Music',
  'Wallet',
  'Palette',
  'Wrench',
  'Camera',
  'BookOpen',
  'Bike',
  'Baby',
] as const

interface CreateTagDialogProps {
  onCreated?: (tag: Tag) => void
}

export default function CreateTagDialog({ onCreated }: CreateTagDialogProps) {
  const [open, setOpen] = useState(false)
  const { createTag, isCreating } = useMutateTags()

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<TagFormData>({
    resolver: zodResolver(tagSchema),
    defaultValues: { name: '', icon: ICON_OPTIONS[0], categoryBudget: 0 },
  })

  const selectedIcon = watch('icon')

  // Blur del elemento con foco antes de cerrar (T9.8): @base-ui/react/dialog
  // remueve el aria-hidden del árbol externo recién al terminar la animación
  // de salida, pero el foco puede volver al trigger antes de eso. Si el foco
  // queda momentáneamente dentro de un ancestro con aria-hidden="true", el
  // navegador emite el warning de accesibilidad. Quitar el foco explícitamente
  // antes de disparar el cierre evita esa ventana de carrera sin tocar el
  // wrapper compartido `components/ui/dialog.tsx`.
  const blurActiveElement = () => {
    const activeElement = document.activeElement
    if (activeElement instanceof HTMLElement) {
      activeElement.blur()
    }
  }

  const onSubmit = async (data: TagFormData) => {
    const tag = await createTag(data)
    blurActiveElement()
    reset({ name: '', icon: ICON_OPTIONS[0], categoryBudget: 0 })
    setOpen(false)
    onCreated?.(tag)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          blurActiveElement()
          reset({ name: '', icon: ICON_OPTIONS[0], categoryBudget: 0 })
        }
        setOpen(nextOpen)
      }}
    >
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label="Crear categoría personalizada"
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-600 px-3 py-1 text-sm font-medium text-slate-400 transition-colors hover:border-primary/50 hover:text-white"
          />
        }
      >
        <Plus size={14} aria-hidden="true" />
        <span>Nueva</span>
      </DialogTrigger>

      <DialogContent className="bg-slate-900 border-slate-700 text-white">
        <DialogHeader>
          <DialogTitle>Nueva categoría</DialogTitle>
        </DialogHeader>

        <form
          id="create-tag-form"
          onSubmit={(e) => {
            // Bug fix: aunque <DialogContent> se renderiza en un portal (DOM
            // fuera del <form> "Nuevo movimiento" de ManualEntryPage), React
            // propaga los eventos sintéticos según el árbol de React, no el
            // árbol del DOM — un 'submit' disparado acá seguía burbujeando
            // hasta el onSubmit del formulario padre (React docs: "an event
            // fired from inside a portal will propagate to ancestors in the
            // containing React tree, even if those elements are not
            // ancestors in the DOM tree"). Sin stopPropagation, guardar una
            // categoría nueva disparaba también la validación de "Nuevo
            // movimiento" (Monto/Descripción vacíos).
            e.stopPropagation()
            void handleSubmit(onSubmit)(e)
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          <div>
            <label htmlFor="tag-name" className="mb-1 block text-sm font-medium text-slate-300">
              Nombre
            </label>
            <Input
              id="tag-name"
              type="text"
              placeholder="Ej: Mascotas, Hobbies..."
              aria-invalid={errors.name ? 'true' : 'false'}
              className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500"
              {...register('name')}
            />
            {errors.name && (
              <p role="alert" className="mt-1 text-sm text-red-400">{errors.name.message}</p>
            )}
          </div>

          <div>
            <p className="mb-1 text-sm font-medium text-slate-300">Ícono</p>
            <div className="grid grid-cols-6 gap-2">
              {ICON_OPTIONS.map((iconName) => {
                const Icon = (LucideIcons as unknown as Record<string, LucideIcon>)[iconName]
                const isSelected = selectedIcon === iconName
                return (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setValue('icon', iconName, { shouldValidate: true })}
                    aria-pressed={isSelected}
                    aria-label={iconName}
                    className={cn(
                      'flex items-center justify-center rounded-lg border p-2 transition-colors',
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white',
                    )}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </button>
                )
              })}
            </div>
            {errors.icon && (
              <p role="alert" className="mt-1 text-sm text-red-400">{errors.icon.message}</p>
            )}
          </div>
        </form>

        <DialogFooter>
          <Button
            type="submit"
            form="create-tag-form"
            disabled={isCreating}
            className="w-full"
          >
            {isCreating ? 'Creando...' : 'Crear categoría'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
