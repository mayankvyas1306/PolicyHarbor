import type { ReactNode } from 'react'
import Brand from './Brand'

export default function AuthenticationLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <section className="auth-intro" aria-label="NovaCart Retail support">
        <Brand />
        <div>
          <h2>PolicyHarbor Retail support</h2>
          <p>Find policy answers about returns, delivery, warranty, and payments.</p>
        </div>
      </section>
      <section className="auth-form">{children}</section>
    </main>
  )
}
