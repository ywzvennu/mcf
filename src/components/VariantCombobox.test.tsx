/**
 * Tests for the in-repo VariantCombobox: it filters as you type, selects on
 * click and via the keyboard, and stays keyboard-accessible.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { VariantCombobox, type VariantComboboxOption } from './VariantCombobox'

const OPTIONS: VariantComboboxOption[] = [
  { id: 'standard', display_name: 'Standard' },
  { id: 'crazyhouse', display_name: 'Crazyhouse' },
  { id: 'chess960', display_name: 'Chess960' },
]

function Harness({ onChange }: { onChange?: (id: string) => void }) {
  const [value, setValue] = useState('standard')
  return (
    <VariantCombobox
      options={OPTIONS}
      value={value}
      onChange={(id) => {
        setValue(id)
        onChange?.(id)
      }}
      inputTestId="combo"
    />
  )
}

describe('VariantCombobox', () => {
  it('shows the selected label while closed', () => {
    render(<Harness />)
    expect(screen.getByTestId('combo')).toHaveValue('Standard')
  })

  it('opens and lists all options on focus', () => {
    render(<Harness />)
    fireEvent.focus(screen.getByTestId('combo'))
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  it('filters options by query', () => {
    render(<Harness />)
    const input = screen.getByTestId('combo')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'chess' } })
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('Chess960')
  })

  it('selects an option on click and fires onChange', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.focus(screen.getByTestId('combo'))
    fireEvent.click(screen.getByRole('option', { name: 'Crazyhouse' }))
    expect(onChange).toHaveBeenCalledWith('crazyhouse')
    expect(screen.getByTestId('combo')).toHaveValue('Crazyhouse')
  })

  it('selects the highlighted option with the keyboard', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByTestId('combo')
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('crazyhouse')
  })

  it('shows a no-matches message when nothing matches', () => {
    render(<Harness />)
    const input = screen.getByTestId('combo')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'zzzz' } })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No matches')).toBeInTheDocument()
  })
})
