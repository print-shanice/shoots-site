'use client'

import { useActionState } from 'react'
import { openLink } from '@/app/actions'

export default function LinkForm({ token }: { token: string }) {
  const [error, action, pending] = useActionState(openLink.bind(null, token), null)
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="field">
        <label htmlFor="link-password" className="grey">password</label>
        <input
          id="link-password"
          name="password"
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
        />
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="fill-btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-start' }}>
        {pending ? 'opening' : 'open'}
      </button>
    </form>
  )
}
