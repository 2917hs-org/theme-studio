import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { AssignmentsProvider } from '../store/AssignmentsContext'
import { useAssignments } from '../store/useAssignments'
import type { ThemeMode } from '../theme/mode'
import { ThemePairStrip } from './ThemePairStrip'

function Harness() {
  const { importTheme, mode } = useAssignments()
  const pick = (name: string, m: ThemeMode) =>
    importTheme({ name, variants: [{ mode: m, chrome: {}, assignments: new Map([['keyword', '#123456']]) }] })
  return (
    <>
      <button onClick={() => pick('Tokyo Night', 'dark')}>pick dark</button>
      <button onClick={() => pick('GitHub Light', 'light')}>pick light</button>
      <div data-testid="mode">{mode}</div>
      <ThemePairStrip />
    </>
  )
}

const renderStrip = () =>
  render(
    <AssignmentsProvider>
      <Harness />
    </AssignmentsProvider>,
  )

describe('ThemePairStrip', () => {
  beforeEach(() => localStorage.clear())

  it('shows an unfilled slot as optional once the other is filled', async () => {
    const user = userEvent.setup()
    renderStrip()
    expect(screen.getAllByText('None yet')).toHaveLength(2)
    await user.click(screen.getByText('pick dark'))
    expect(screen.getAllByText('Optional')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Show Dark theme: Tokyo Night' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('switches between the two themes', async () => {
    const user = userEvent.setup()
    renderStrip()
    await user.click(screen.getByText('pick dark'))
    await user.click(screen.getByText('pick light'))
    expect(screen.getByTestId('mode')).toHaveTextContent('light')
    await user.click(screen.getByRole('button', { name: 'Show Dark theme: Tokyo Night' }))
    expect(screen.getByTestId('mode')).toHaveTextContent('dark')
  })

  it('removes a theme only after confirming', async () => {
    const user = userEvent.setup()
    renderStrip()
    await user.click(screen.getByText('pick dark'))
    await user.click(screen.getByText('pick light'))

    await user.click(screen.getByRole('button', { name: 'Remove Dark theme' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Tokyo Night')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove Dark theme' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryByText('Tokyo Night')).not.toBeInTheDocument()
    expect(screen.getByText('GitHub Light')).toBeInTheDocument()
  })
})
