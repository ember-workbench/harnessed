import { useState } from 'react'
import type { ComponentType } from 'react'
import { CardGrid } from './components/CardGrid'
import { DataScreen } from './components/DataScreen'
import { FramedPanel } from './components/FramedPanel'
import { LoginForm } from './components/LoginForm'
import { PortalDialog } from './components/PortalDialog'
import { StepOne, StepTwo } from './components/Wizard'

export const CARDS = [
  { label: 'Small', hint: 'Under 1000 sq ft' },
  { label: 'Medium', hint: '1000 to 2500 sq ft' },
  { label: 'Large' },
]

interface SectionProps {
  url: URL
  step: 'one' | 'two'
  onNext: () => void
}

function LoginSection({ url }: SectionProps) {
  return (
    <section data-testid="page-login">
      <LoginForm
        error={url.searchParams.get('error') ?? undefined}
        lateDuplicates={url.searchParams.get('late') === '1'}
      />
    </section>
  )
}

function CardsSection() {
  return (
    <section data-testid="page-cards">
      <CardGrid cards={CARDS} />
      {/* Same test id, outside the grid: a scope-dropping query finds this. */}
      <span data-testid="card-hint" data-test-card-hint="">
        decoy outside the grid
      </span>
    </section>
  )
}

function DialogSection() {
  return (
    <section data-testid="page-dialog">
      <PortalDialog />
    </section>
  )
}

function FrameSection() {
  return (
    <section data-testid="page-frame">
      <FramedPanel />
    </section>
  )
}

function DataSection() {
  return (
    <section data-testid="page-data">
      <DataScreen />
    </section>
  )
}

function WizardSection({ url, step, onNext }: SectionProps) {
  return (
    <section data-testid="page-wizard">
      {url.pathname === '/step-two' ? (
        <StepTwo token={url.searchParams.get('token')} />
      ) : step === 'two' ? (
        <StepTwo token="in-page" />
      ) : (
        <StepOne onNext={onNext} />
      )}
    </section>
  )
}

/** The section of each `?view=`. A view that is not here leaves the stage empty. */
const SECTIONS = new Map<string, ComponentType<SectionProps>>([
  ['login', LoginSection],
  ['cards', CardsSection],
  ['dialog', DialogSection],
  ['frame', FrameSection],
  ['data', DataSection],
  ['wizard', WizardSection],
])

/**
 * The Playwright side of the conformance suite drives the real app; `?view=` picks
 * which component is under test and the pathname picks the wizard step. Everything
 * renders inside one `stage` element, and each view inside its own `page-*`
 * section, so a page harness has a host and the specs can prove its scope.
 */
export function App() {
  const url = new URL(window.location.href)
  const Section = SECTIONS.get(url.searchParams.get('view') ?? 'wizard')
  const [step, setStep] = useState<'one' | 'two'>('one')

  return (
    <div data-testid="stage">
      {Section === undefined ? null : (
        <Section url={url} step={step} onNext={() => setStep('two')} />
      )}
    </div>
  )
}
