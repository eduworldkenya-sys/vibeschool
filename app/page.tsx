import { notFound } from 'next/navigation'

// The public root is internally rewritten to the approved HTML route by middleware.
// Fail closed if middleware is absent rather than redirecting in a loop.
export default function PublicHome() {
  notFound()
}
