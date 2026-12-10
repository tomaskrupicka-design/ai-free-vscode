import { useEffect, useState } from 'react'
import { auth } from '../firebase'
import { ROOMS } from '../constants'

export default function Sidebar({ online, room, onRoomChange, nickname, onSignOut, isAdmin }) {
  const [showAdmin,setShowAdmin]=useState(false),[users,setUsers]=useState([]),[newUsername,setNewUsername]=useState(''),[adminError,setAdminError]=useState(''),[adminBusy,setAdminBusy]=useState(false)
  const adminRequest=async(action,extra={})=>{
    const token=await auth.currentUser.getIdToken()
    const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...extra})})
    const result=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(result.error||'Akce správce se nepodařila.')
    return result
  }
  const loadUsers=async()=>{
    setAdminBusy(true);setAdminError('')
    try{const result=await adminRequest('admin-list');setUsers(result.users||[])}
    catch(error){setAdminError(error.message)}
    finally{setAdminBusy(false)}
  }
  useEffect(()=>{if(showAdmin)loadUsers()},[showAdmin])
  const createUser=async(event)=>{
    event.preventDefault();setAdminBusy(true);setAdminError('')
    try{await adminRequest('admin-create',{username:newUsername.trim()});setNewUsername('');await loadUsers()}
    catch(error){setAdminError(error.message);setAdminBusy(false)}
  }
  const disableUser=async(username)=>{
    setAdminBusy(true);setAdminError('')
    try{await adminRequest('admin-disable',{username});await loadUsers()}
    catch(error){setAdminError(error.message);setAdminBusy(false)}
  }
  return <aside className="sidebar">
    <div className="sidebar-top">
      <div className="brand-row"><div className="brand-icon">⚡</div><strong>NEXTER</strong><span className="online-pill">● {online.length}</span></div>
      <div className="section-label">MÍSTNOSTI</div>
      {ROOMS.map(item=>{
        const count=online.filter(person=>person.room===item.id).length
        return <button key={item.id} className={`room-button ${room===item.id?'active':''}`} onClick={()=>onRoomChange(item.id)} style={{'--room-color':item.color}}>
          <span>{item.emoji}</span><span># {item.name}</span>{count>0&&<span className="room-count">{count}</span>}
        </button>
      })}
    </div>
    <div className="online-list">
      <div className="section-label">ONLINE — {online.length}</div>
      {online.map(person=><div className="online-user" key={person.uid}>
        <div className="avatar">{(person.nickname||'?')[0].toUpperCase()}</div>
        <div className="online-user-copy"><div>{person.nickname}</div><small>#{ROOMS.find(item=>item.id===person.room)?.name||person.room}</small></div><span className="green-dot"/>
      </div>)}
    </div>
    {isAdmin&&<div className="admin-tools">
      <button className="admin-toggle" onClick={()=>setShowAdmin(value=>!value)}>{showAdmin?'Zavřít správu':'Správa uživatelů'}</button>
      {showAdmin&&<div className="admin-panel">
        <form onSubmit={createUser}><input value={newUsername} onChange={e=>setNewUsername(e.target.value)} placeholder="Nové uživatelské jméno" minLength={3} maxLength={20} required/><button className="admin-add" type="submit" disabled={adminBusy}>Přidat účet</button></form>
        <small>Uživatel si při prvním vstupu nastaví vlastní heslo.</small>
        {adminError&&<p className="error-text">{adminError}</p>}
        {users.map(person=><div className="admin-user" key={person.username}><span>{person.username} · {person.status}</span>{person.role!=='admin'&&person.status!=='disabled'&&<button onClick={()=>disableUser(person.username)} disabled={adminBusy}>Blokovat</button>}</div>)}
      </div>}
    </div>}
    <div className="me-row"><div className="avatar">{nickname[0].toUpperCase()}</div><div className="me-copy"><strong>{nickname}</strong><small>● Online</small></div><button className="ghost-button" onClick={onSignOut} title="Odhlásit se" aria-label="Odhlásit se">↪</button></div>
  </aside>
}
