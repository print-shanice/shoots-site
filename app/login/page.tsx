import Link from 'next/link'
import { redirect } from 'next/navigation'
import LoginForm from './LoginForm'
import { PageMark } from '@/components/Curtain'
import { isOwner } from '@/lib/auth'

export const metadata = { title: 'sign in', robots: { index: false } }

export default async function Login() {
  if (await isOwner()) redirect('/')
  return (
    <div className="page">
      <PageMark />
      <nav className="topnav"><Link href="/" prefetch>← shoots</Link></nav>
      <div className="narrow">
        <h1>sign in</h1>
        <LoginForm />
      </div>
    </div>
  )
}
