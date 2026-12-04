import { notFound } from 'next/navigation'
import { findPublishedPolicy, policyTitle } from '@/components/v3-onboarding/policy-publication'

export const metadata = { title: 'VibeSchool V3 policy' }

export default async function PolicyPage({ params }: { params: Promise<{ kind: string; version: string }> }) {
  const { kind, version } = await params
  const document = findPublishedPolicy(kind, version)
  if (!document) notFound()
  return <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 20px', lineHeight: 1.7, overflowWrap: 'anywhere' }}>
    <p>VibeSchool V3 · Standalone service</p>
    <h1>{policyTitle(document.kind)}</h1>
    <p>Version: {document.version} · Effective: {document.effectiveDate}</p>
    {document.sections.map((section, index) => <section key={index}>
      <h2>{section.heading}</h2>
      {section.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
    </section>)}
    <p><a href="/contact">Contact VibeSchool support</a></p>
  </main>
}
