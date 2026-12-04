import { useState } from 'react'
import AccountControls from './AccountControls.jsx'
import { ArrowLeftIcon } from './Icons.jsx'
import { supabase } from './supabaseClient.js'
import ThemeToggle from './ThemeToggle.jsx'
import './SettingsPage.css'

async function functionErrorMessage(error) {
  if (error.context?.status === 404) return 'Account deletion is unavailable until the delete-account function is deployed.'
  try {
    const body = await error.context?.json()
    if (typeof body?.error === 'string') return body.error
  } catch { /* The function may not have returned JSON. */ }
  return error.message || 'Please try again.'
}

function SettingsContent({ session }) {
  const [newEmail, setNewEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [emailPending, setEmailPending] = useState(false)
  const [passwordPending, setPasswordPending] = useState(false)
  const [deletePending, setDeletePending] = useState(false)
  const [emailNotice, setEmailNotice] = useState(null)
  const [passwordNotice, setPasswordNotice] = useState(null)
  const [deleteNotice, setDeleteNotice] = useState(null)
  const busy = emailPending || passwordPending || deletePending

  async function updateEmail(event) {
    event.preventDefault()
    if (busy) return
    const email = newEmail.trim()
    if (email.toLowerCase() === session.user.email?.toLowerCase()) {
      setEmailNotice({ type: 'error', text: 'Enter a different email address.' })
      return
    }
    setEmailPending(true)
    setEmailNotice(null)
    try {
      const { error } = await supabase.auth.updateUser({ email })
      if (error) throw error
      setNewEmail('')
      setEmailNotice({ type: 'success', text: 'Check your email for confirmation instructions.' })
    } catch (error) {
      setEmailNotice({ type: 'error', text: error.message || 'Could not update email.' })
    } finally {
      setEmailPending(false)
    }
  }

  async function updatePassword(event) {
    event.preventDefault()
    if (busy) return
    if (newPassword !== confirmPassword) {
      setPasswordNotice({ type: 'error', text: 'New passwords do not match.' })
      return
    }
    setPasswordPending(true)
    setPasswordNotice(null)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword, current_password: currentPassword })
      if (error) throw error
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordNotice({ type: 'success', text: 'Password updated.' })
    } catch (error) {
      setPasswordNotice({ type: 'error', text: error.message || 'Could not update password.' })
    } finally {
      setPasswordPending(false)
    }
  }

  async function sendResetLink() {
    if (busy) return
    setPasswordPending(true)
    setPasswordNotice(null)
    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}?recover=1`
      const { error } = await supabase.auth.resetPasswordForEmail(session.user.email, { redirectTo })
      if (error) throw error
      setPasswordNotice({ type: 'success', text: 'Check your email for a password reset link.' })
    } catch (error) {
      setPasswordNotice({ type: 'error', text: error.message || 'Could not send a reset link.' })
    } finally {
      setPasswordPending(false)
    }
  }

  async function deleteAccount(event) {
    event.preventDefault()
    if (busy || deleteConfirmation !== 'DELETE' || !deletePassword) return
    setDeletePending(true)
    setDeleteNotice(null)
    try {
      const { data, error } = await supabase.functions.invoke('delete-account', {
        body: { password: deletePassword, confirmation: `DELETE ${session.user.email}` },
      })
      if (error) throw new Error(await functionErrorMessage(error))
      if (!data?.deleted) throw new Error('The server did not confirm account deletion.')
      setDeletePassword('')
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
      if (signOutError) {
        setDeleteNotice({ type: 'success', text: 'Account deleted. Refresh this page to clear the old session.' })
      } else {
        window.location.hash = '#/'
      }
    } catch (error) {
      setDeleteNotice({ type: 'error', text: error.message || 'Could not delete account. Some images may already have been removed; please retry.' })
    } finally {
      setDeletePending(false)
    }
  }

  return <main className="settings-main">
    <div className="settings-heading"><h1>Account settings</h1><p>Manage the sign-in details for your OptiSuite account.</p></div>

    <section className="settings-card" aria-labelledby="settings-email-title">
      <h2 id="settings-email-title">Email address</h2>
      <p className="settings-current">Current email: <strong>{session.user.email}</strong></p>
      <form onSubmit={updateEmail}>
        <label htmlFor="settings-new-email">New email</label>
        <input id="settings-new-email" type="email" autoComplete="email" required value={newEmail} onChange={(event) => setNewEmail(event.target.value)} disabled={busy} />
        <button className="settings-button" type="submit" disabled={busy}>{emailPending ? 'Updating…' : 'Change email'}</button>
      </form>
      {emailNotice && <p className={`settings-notice ${emailNotice.type}`} role={emailNotice.type === 'error' ? 'alert' : 'status'}>{emailNotice.text}</p>}
    </section>

    <section className="settings-card" aria-labelledby="settings-password-title">
      <h2 id="settings-password-title">Password</h2>
      <form onSubmit={updatePassword}>
        <label htmlFor="settings-current-password">Current password</label>
        <input id="settings-current-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} disabled={busy} />
        <label htmlFor="settings-new-password">New password</label>
        <input id="settings-new-password" type="password" autoComplete="new-password" minLength={6} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} disabled={busy} />
        <label htmlFor="settings-confirm-password">Confirm new password</label>
        <input id="settings-confirm-password" type="password" autoComplete="new-password" minLength={6} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} disabled={busy} />
        <button className="settings-button" type="submit" disabled={busy}>{passwordPending ? 'Updating…' : 'Change password'}</button>
      </form>
      <button className="settings-text-button" type="button" onClick={sendResetLink} disabled={busy}>Forgot your current password? Send a reset link</button>
      {passwordNotice && <p className={`settings-notice ${passwordNotice.type}`} role={passwordNotice.type === 'error' ? 'alert' : 'status'}>{passwordNotice.text}</p>}
    </section>

    <section className="settings-card settings-danger" aria-labelledby="settings-delete-title">
      <h2 id="settings-delete-title">Delete account</h2>
      <p>This permanently removes your account, saved projects, images, and microscope profiles. <a href="#/reports">Export projects you want to keep</a> first.</p>
      <form onSubmit={deleteAccount}>
        <label htmlFor="settings-delete-password">Current password</label>
        <input id="settings-delete-password" type="password" autoComplete="current-password" required value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} disabled={busy} />
        <label htmlFor="settings-delete-confirmation">Type DELETE to confirm</label>
        <input id="settings-delete-confirmation" type="text" autoComplete="off" required value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} disabled={busy} />
        <button className="settings-button settings-delete-button" type="submit" disabled={busy || deleteConfirmation !== 'DELETE' || !deletePassword}>{deletePending ? 'Deleting…' : 'Delete my account'}</button>
      </form>
      {deleteNotice && <p className={`settings-notice ${deleteNotice.type}`} role={deleteNotice.type === 'error' ? 'alert' : 'status'}>{deleteNotice.text}</p>}
    </section>
  </main>
}

export default function SettingsPage({ session, sessionLoading }) {
  return <div className="settings-page">
    <header className="toolbar settings-toolbar">
      <a className="brand" href="#/">OptiSuite Web</a>
      <span className="toolbar-divider" />
      <a className="tool-button" href="#/analysis"><ArrowLeftIcon />Workspace</a>
      <span className="settings-toolbar-title">Settings</span>
      <div className="toolbar-spacer" />
      <ThemeToggle />
      <AccountControls session={session} sessionLoading={sessionLoading} signOutDisabled={false} />
    </header>
    {sessionLoading ? <p className="settings-centered">Loading account…</p> : session?.user ?
      <SettingsContent key={session.user.id} session={session} /> :
      <main className="settings-centered"><h1>Account settings</h1><p>Sign in from the workspace to manage your account.</p><a className="tool-button" href="#/analysis">Go to workspace</a></main>}
  </div>
}
