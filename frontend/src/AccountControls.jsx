import { useEffect, useRef, useState } from 'react'
import { CloseIcon } from './Icons.jsx'
import { supabase } from './supabaseClient.js'

export default function AccountControls({ session, sessionLoading, signOutDisabled = false }) {
  const dialogRef = useRef(null)
  const openerRef = useRef(null)
  const [mode, setMode] = useState(() => new URLSearchParams(window.location.search).get('recover') === '1' ? 'change-password' : null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isRecovery, setIsRecovery] = useState(new URLSearchParams(window.location.search).get('recover') === '1')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true)
        setMode('change-password')
      }
    })
    return () => data.subscription.unsubscribe()
  }, [])

  function clearRecoveryUrl() {
    if (!new URLSearchParams(window.location.search).has('recover')) return
    const url = new URL(window.location.href)
    url.searchParams.delete('recover')
    url.hash = '#/analysis'
    window.history.replaceState(window.history.state, '', url)
  }

  function close() {
    clearRecoveryUrl()
    setIsRecovery(false)
    setMode(null)
  }

  useEffect(() => {
    if (!mode) {
      openerRef.current?.focus()
      return
    }
    const firstInput = dialogRef.current?.querySelector('input:not(:disabled)')
    const focusTarget = firstInput || dialogRef.current?.querySelector('button:not(:disabled)')
    focusTarget?.focus()
  }, [mode])

  useEffect(() => {
    if (!mode) return
    function onKeyDown(event) {
      if (event.key === 'Escape' && !pending) close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, pending])

  function open(modeToOpen) {
    if (!mode) openerRef.current = document.activeElement
    if (modeToOpen !== 'change-password') {
      clearRecoveryUrl()
      setIsRecovery(false)
    }
    setMode(modeToOpen)
    setEmail(modeToOpen === 'forgot-password' ? session?.user?.email || '' : '')
    setPassword('')
    setCurrentPassword('')
    setConfirmPassword('')
    setMessage('')
    setError('')
    setSignOutError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (!supabase || pending) return
    if ((mode === 'sign-up' || mode === 'change-password') && password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setPending(true)
    setError('')
    setMessage('')
    try {
      if (mode === 'forgot-password') {
        const redirectTo = `${window.location.origin}${window.location.pathname}?recover=1`
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
        if (resetError) throw resetError
        setMessage('If this email has an OptiSuite account, a reset link is on its way.')
        return
      }
      if (mode === 'change-password') {
        const changes = { password }
        if (!isRecovery) changes.current_password = currentPassword
        const { error: updateError } = await supabase.auth.updateUser(changes)
        if (updateError) throw updateError
        setPassword('')
        setCurrentPassword('')
        setConfirmPassword('')
        clearRecoveryUrl()
        setIsRecovery(false)
        setMode('password-updated')
        return
      }
      const credentials = { email: email.trim(), password }
      const { data, error: authError } = mode === 'sign-up'
        ? await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` } })
        : await supabase.auth.signInWithPassword(credentials)
      if (authError) throw authError
      if (data.session) {
        close()
      } else if (mode === 'sign-up') {
        setPassword('')
        setConfirmPassword('')
        setMessage('Check your email for a confirmation link, then sign in.')
      }
    } catch (authError) {
      setError(authError.message || 'Account request failed. Please try again.')
    } finally {
      setPending(false)
    }
  }

  async function signOut() {
    if (!supabase || pending) return
    setPending(true)
    setSignOutError('')
    try {
      const { error: authError } = await supabase.auth.signOut({ scope: 'local' })
      if (authError) throw authError
    } catch (authError) {
      setSignOutError(authError.message || 'Could not sign out. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <div className="account-controls">
        {sessionLoading ? <span className="account-label">Loading account…</span> : session ? (
          <>
            <span className="account-email" title={session.user.email}>{session.user.email}</span>
            <button className="tool-button" type="button" onClick={() => open('change-password')} disabled={pending}>Password</button>
            <button className="tool-button" type="button" onClick={signOut} disabled={pending || signOutDisabled}>Sign out</button>
          </>
        ) : (
          <>
            <button className="tool-button" type="button" onClick={() => open('sign-in')}>Sign in</button>
            <button className="tool-button account-sign-up" type="button" onClick={() => open('sign-up')}>Sign up</button>
          </>
        )}
        {signOutError && <span className="account-error" role="alert">{signOutError}</span>}
      </div>

      {mode && <div className="account-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) close() }}>
        <section ref={dialogRef} className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title" onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const focusable = [...event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }}>
          <button className="account-close" type="button" aria-label="Close account dialog" onClick={close} disabled={pending}><CloseIcon /></button>
          <h2 id="account-title">{{ 'sign-up': 'Create an account', 'sign-in': 'Sign in', 'forgot-password': 'Reset password', 'change-password': 'Choose a new password', 'password-updated': 'Password changed' }[mode]}</h2>
          <p className="account-intro">{{ 'sign-up': 'Create an OptiSuite account with your email.', 'sign-in': 'Welcome back to OptiSuite.', 'forgot-password': 'Enter your account email and we’ll send a reset link.', 'change-password': isRecovery ? 'Set a new password for your account.' : 'Enter your current password and choose a new one.', 'password-updated': 'Your new password is ready to use.' }[mode]}</p>
          {!supabase ? <p className="account-message error" role="alert">Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to frontend/.env.local.</p> : (
            mode === 'password-updated' ? <><p className="account-message" role="status">Your password is updated.</p><button className="account-submit" type="button" onClick={close}>Done</button></> :
            mode === 'change-password' && !session ? <p className="account-message error" role="alert">{sessionLoading ? 'Opening your recovery link…' : 'This recovery link is invalid or expired. Request a new one.'}</p> :
            <form onSubmit={submit}>
              {(mode === 'sign-in' || mode === 'sign-up' || mode === 'forgot-password') && <>
                <label htmlFor="account-email">Email</label>
                <input id="account-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} disabled={pending} />
              </>}
              {mode === 'change-password' && !isRecovery && <>
                <label htmlFor="account-current-password">Current password</label>
                <input id="account-current-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} disabled={pending} />
              </>}
              {mode !== 'forgot-password' && <>
                <label htmlFor="account-password">{mode === 'change-password' ? 'New password' : 'Password'}</label>
                <input id="account-password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} required minLength={mode === 'sign-in' ? undefined : 6} value={password} onChange={(event) => setPassword(event.target.value)} disabled={pending} />
              </>}
              {(mode === 'sign-up' || mode === 'change-password') && <>
                <label htmlFor="account-confirm-password">Confirm password</label>
                <input id="account-confirm-password" type="password" autoComplete="new-password" required minLength={6} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} disabled={pending} />
              </>}
              {error && <p className="account-message error" role="alert">{error}</p>}
              {message && <p className="account-message" role="status">{message}</p>}
              <button className="account-submit" type="submit" disabled={pending}>{pending ? 'Working…' : { 'sign-up': 'Create account', 'sign-in': 'Sign in', 'forgot-password': 'Send reset link', 'change-password': 'Update password' }[mode]}</button>
            </form>
          )}
          {(mode === 'sign-in' || mode === 'sign-up' || mode === 'forgot-password') && <p className="account-switch">
            {mode === 'sign-in' ? 'New to OptiSuite?' : mode === 'sign-up' ? 'Already have an account?' : 'Remember your password?'}{' '}
            <button type="button" onClick={() => open(mode === 'sign-in' ? 'sign-up' : 'sign-in')} disabled={pending}>{mode === 'sign-in' ? 'Sign up' : 'Sign in'}</button>
          </p>}
          {mode === 'sign-in' && <p className="account-switch"><button type="button" onClick={() => open('forgot-password')} disabled={pending}>Forgot password?</button></p>}
          {mode === 'change-password' && !isRecovery && <p className="account-switch"><button type="button" onClick={() => open('forgot-password')} disabled={pending}>Forgot your current password?</button></p>}
          {mode === 'change-password' && isRecovery && !session && !sessionLoading && <p className="account-switch"><button type="button" onClick={() => open('forgot-password')}>Request a new link</button></p>}
        </section>
      </div>}
    </>
  )
}
