// @vitest-environment jsdom
import { createElement, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Counted } from '@org-os/portals/installed'

/** Line d, C2: the portals engine has a React of its own beside the Hub's, and what the Hub draws of the engine's uses the Hub's.
 *  With two, the first hook below would throw. */
describe('a component of the portals engine, drawn by the Hub', () => {
  it('keeps its own state inside a component of the Hub that keeps its own', () => {
    const Holder = () => { const [title, setTitle] = useState('Seeds'); return createElement('div', null, createElement(Counted, { source: `title: ${title}` }), createElement('input', { 'aria-label': 'Title', value: title, onChange: e => setTitle((e.target as HTMLInputElement).value) })) }
    render(createElement(Holder))
    fireEvent.click(screen.getByRole('button', { name: 'Seeds: 0' })); fireEvent.click(screen.getByRole('button', { name: 'Seeds: 1' }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Tools' } })
    expect(screen.getByRole('button', { name: 'Tools: 2' })).toBeTruthy()
  })
})
