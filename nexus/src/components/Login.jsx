import { useState } from 'react'

export default function Login({ onAuthenticate, busy, error }) {
  const [mode,setMode]=useState('login')
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [setupCode,setSetupCode]=useState('')
  const clean=username.trim()
  const valid=/^[a-zA-Z0-9_]{3,20}$/.test(clean) && password.length>=10 && password.length<=128 && (mode!=='setup'||setupCode.length>=16)
  const submit=(event)=>{event.preventDefault();if(valid&&!busy)onAuthenticate({action:mode==='setup'?'setup-admin':mode==='register'?'register':'login',username:clean,password,setupCode})}
  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <div className="logo-bolt">⚡</div><h1 className="logo-title">NEXTER</h1>
    <p className="muted">{mode==='setup'?'První nastavení správce':mode==='register'?'Nastavení vlastního hesla':'Přihlášení uživatele'}</p>
    <input value={username} onChange={e=>setUsername(e.target.value)} placeholder="Uživatelské jméno" autoComplete="username" maxLength={20} aria-label="Uživatelské jméno" required />
    <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==='login'?'Heslo':'Vytvoř si heslo'} autoComplete={mode==='login'?'current-password':'new-password'} minLength={10} maxLength={128} aria-label="Heslo" required />
    {mode==='setup'&&<input type="password" value={setupCode} onChange={e=>setSetupCode(e.target.value)} placeholder="Jednorázový instalační kód" autoComplete="off" minLength={16} required />}
    {error&&<p className="error-text">{error}</p>}
    <button className="primary-button" type="submit" disabled={!valid||busy}>{busy?'Ověřuji…':mode==='setup'?'Nastavit správce NEXTR':mode==='register'?'Vytvořit heslo':'Přihlásit se'}</button>
    <div className="login-mode-links">
      {mode!=='login'&&<button type="button" onClick={()=>setMode('login')}>Zpět k přihlášení</button>}
      {mode==='login'&&<><button type="button" onClick={()=>setMode('register')}>Mám jméno od správce – nastavit heslo</button><button type="button" onClick={()=>setMode('setup')}>První nastavení správce NEXTR</button></>}
    </div>
    <p className="login-note">Přístup je možný pouze s uživatelským jménem schváleným správcem.</p>
  </form></main>
}
