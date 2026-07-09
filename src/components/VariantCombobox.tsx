/**
 * VariantCombobox — a lightweight, keyboard-accessible combobox for picking a
 * variant from a long (~116-entry) list.
 *
 * Implemented in-repo (no new dependency): a plain text input plus a filtered
 * `listbox`. It follows the WAI-ARIA combobox pattern — `role="combobox"` with
 * `aria-expanded` / `aria-controls` / `aria-activedescendant`, arrow-key
 * navigation, Enter to choose, Escape to close — so it stays usable at scale
 * where a bare `<select>` of 100+ options does not.
 *
 * The component is controlled by `value` (an option id); the visible input text
 * is the current query while open and the selected option's label while closed.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import './VariantCombobox.css'

export interface VariantComboboxOption {
  id: string
  display_name: string
}

interface VariantComboboxProps {
  options: VariantComboboxOption[]
  /** Currently selected option id. */
  value: string
  onChange: (id: string) => void
  /** DOM id for the input (so an external `<label htmlFor>` can point at it). */
  id?: string
  inputTestId?: string
  placeholder?: string
  disabled?: boolean
}

export function VariantCombobox({
  options,
  value,
  onChange,
  id,
  inputTestId,
  placeholder,
  disabled = false,
}: VariantComboboxProps) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const selected = useMemo(() => options.find((o) => o.id === value) ?? null, [options, value])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (o) => o.display_name.toLowerCase().includes(q) || o.id.toLowerCase().includes(q),
    )
  }, [options, query])

  // Keep the highlighted row within the (possibly shrinking) filtered list.
  useEffect(() => {
    if (activeIndex > filtered.length - 1) {
      setActiveIndex(filtered.length > 0 ? filtered.length - 1 : 0)
    }
  }, [filtered, activeIndex])

  useEffect(() => () => clearBlurTimer(), [])

  function clearBlurTimer() {
    if (blurTimer.current !== null) {
      clearTimeout(blurTimer.current)
      blurTimer.current = null
    }
  }

  function openList() {
    if (disabled) return
    clearBlurTimer()
    setQuery('')
    const idx = options.findIndex((o) => o.id === value)
    setActiveIndex(idx >= 0 ? idx : 0)
    setOpen(true)
  }

  function selectOption(opt: VariantComboboxOption) {
    onChange(opt.id)
    setQuery('')
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled) return
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) {
          openList()
        } else {
          setActiveIndex((i) => Math.min(filtered.length - 1, i + 1))
        }
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) {
          openList()
        } else {
          setActiveIndex((i) => Math.max(0, i - 1))
        }
        break
      case 'Enter':
        if (open) {
          // Choose the highlighted option instead of submitting the form.
          e.preventDefault()
          const opt = filtered[activeIndex]
          if (opt) selectOption(opt)
        }
        break
      case 'Escape':
        if (open) {
          e.preventDefault()
          setOpen(false)
          setQuery('')
        }
        break
      default:
        break
    }
  }

  const activeDescendant =
    open && filtered[activeIndex] ? `${listId}-opt-${activeIndex}` : undefined
  const inputValue = open ? query : (selected?.display_name ?? '')

  return (
    <div className="combobox">
      <input
        type="text"
        role="combobox"
        id={id}
        data-testid={inputTestId}
        className="combobox__input"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeDescendant}
        autoComplete="off"
        placeholder={placeholder}
        disabled={disabled}
        value={inputValue}
        onChange={(e) => {
          setQuery(e.target.value)
          setActiveIndex(0)
          if (!open) setOpen(true)
        }}
        onFocus={openList}
        onClick={openList}
        onBlur={() => {
          // Defer so a click on an option is handled before the list unmounts.
          clearBlurTimer()
          blurTimer.current = setTimeout(() => setOpen(false), 0)
        }}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <ul className="combobox__list" role="listbox" id={listId}>
          {filtered.length === 0 ? (
            <li className="combobox__empty" role="presentation">
              No matches
            </li>
          ) : (
            filtered.map((opt, i) => (
              <li
                key={opt.id}
                id={`${listId}-opt-${i}`}
                role="option"
                aria-selected={opt.id === value}
                className={
                  i === activeIndex
                    ? 'combobox__option combobox__option--active'
                    : 'combobox__option'
                }
                // Prevent the input's blur from firing before the click.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => selectOption(opt)}
              >
                {opt.display_name}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export default VariantCombobox
