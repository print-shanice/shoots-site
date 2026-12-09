'use client'

import { useActionState } from 'react'
import { signIn } from '@/app/actions'

export default function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null)
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="field">
        <label htmlFor="password" className="grey">password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="fill-btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>
        {pending ? 'signing in' : 'sign in'}
      </button>
    </form>
  )
}
