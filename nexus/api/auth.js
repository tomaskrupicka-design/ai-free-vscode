import crypto from 'node:crypto'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

function app() {
  if (getApps().length) return getApps()[0]
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error('Firebase Admin is not configured')
  return initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) })
}
const norm = (s) => s.trim().normalize('NFKC').toLowerCase()
const validName = (s) => /^[a-zA-Z0-9_]{3,20}$/.test(s)
const uidFor = (name) => 'nexter_' + crypto.createHash('sha256').update(name).digest('hex').slice(0, 32)
const hash = (password, salt) => new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) => e ? reject(e) : resolve(key.toString('hex'))))

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Metoda není povolena.' }) }
  const origin = req.headers.origin
  if (origin && req.headers.host && new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'Neplatný původ požadavku.' })
  const { action } = req.body || {}
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : ''
  const key = norm(username)
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (action !== 'admin-list' && !validName(username)) return res.status(400).json({ error: 'Jméno musí mít 3–20 znaků (písmena, čísla nebo _).' })
  if (['setup-admin','register','login'].includes(action) && (password.length < 10 || password.length > 128)) return res.status(400).json({ error: 'Heslo musí mít 10–128 znaků.' })

  try {
    const firebase = app(), auth = getAuth(firebase), db = getFirestore(firebase)
    const users = db.collection('nexterUsers'), profiles = db.collection('nexterProfiles'), credentials = db.collection('nexterCredentials')
    const userRef = validName(username) ? users.doc(key) : null
    if (action === 'setup-admin') {
      const code = String(req.body?.setupCode || ''), configured = process.env.NEXTER_ADMIN_SETUP_CODE || ''
      const digest = (v) => crypto.createHash('sha256').update(v).digest()
      if (key !== 'nextr' || configured.length < 16 || !crypto.timingSafeEqual(digest(code), digest(configured))) return res.status(403).json({ error: 'Instalační kód není platný.' })
      if (!(await users.where('role','==','admin').limit(1).get()).empty) return res.status(409).json({ error: 'Správce už je nastavený.' })
      if ((await userRef.get()).exists) return res.status(409).json({ error: 'Jméno NEXTR už existuje.' })
      const uid=uidFor(key), salt=crypto.randomBytes(16).toString('hex'), passwordHash=await hash(password,salt)
      await auth.createUser({ uid, displayName:'NEXTR' })
      await auth.setCustomUserClaims(uid,{admin:true,username:'NEXTR'})
      const batch=db.batch()
      batch.set(userRef,{uid,username:'NEXTR',status:'active',role:'admin',createdAt:FieldValue.serverTimestamp()})
      batch.set(profiles.doc(uid),{uid,username:'NEXTR',status:'active',role:'admin'})
      batch.set(credentials.doc(uid),{salt,passwordHash})
      await batch.commit()
      return res.status(200).json({token:await auth.createCustomToken(uid,{admin:true,username:'NEXTR'})})
    }
    if (action === 'register') {
      const record=await userRef.get()
      if (!record.exists || record.data().status !== 'invited') return res.status(403).json({error:'Toto jméno zatím správce nepovolil.'})
      const data=record.data(), uid=data.uid, salt=crypto.randomBytes(16).toString('hex'), passwordHash=await hash(password,salt)
      await auth.updateUser(uid,{disabled:false})
      await auth.setCustomUserClaims(uid,{admin:false,username:data.username})
      const batch=db.batch()
      batch.set(credentials.doc(uid),{salt,passwordHash})
      batch.update(userRef,{status:'active',activatedAt:FieldValue.serverTimestamp()})
      batch.set(profiles.doc(uid),{uid,username:data.username,status:'active',role:'user'})
      await batch.commit()
      return res.status(200).json({token:await auth.createCustomToken(uid,{admin:false,username:data.username})})
    }
    if (action === 'login') {
      const record=await userRef.get()
      if (!record.exists || record.data().status !== 'active') return res.status(401).json({error:'Uživatelské jméno nebo heslo není správné.'})
      const uid=record.data().uid, stored=await credentials.doc(uid).get()
      if (!stored.exists) return res.status(401).json({error:'Účet ještě nemá nastavené heslo.'})
      const actual=await hash(password,stored.data().salt), expected=stored.data().passwordHash
      if (actual.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(expected,'hex'))) return res.status(401).json({error:'Uživatelské jméno nebo heslo není správné.'})
      const claims={admin:record.data().role==='admin',username:record.data().username}
      return res.status(200).json({token:await auth.createCustomToken(uid,claims)})
    }
    const bearer=String(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1]
    if (!bearer) return res.status(401).json({error:'Chybí přihlášení správce.'})
    const caller=await auth.verifyIdToken(bearer)
    if (caller.admin !== true || caller.username !== 'NEXTR') return res.status(403).json({error:'Tato akce je pouze pro správce.'})
    if (action === 'admin-create') {
      if (key==='nextr' || (await userRef.get()).exists) return res.status(409).json({error:'Toto jméno už existuje nebo není povolené.'})
      const uid=uidFor(key)
      await auth.createUser({uid,displayName:username,disabled:true})
      const batch=db.batch()
      batch.set(userRef,{uid,username,status:'invited',role:'user',createdAt:FieldValue.serverTimestamp()})
      batch.set(profiles.doc(uid),{uid,username,status:'invited',role:'user'})
      await batch.commit()
      return res.status(200).json({success:true})
    }
    if (action === 'admin-list') {
      const snapshot=await users.orderBy('createdAt','desc').limit(100).get()
      return res.status(200).json({users:snapshot.docs.map(d=>({username:d.data().username,status:d.data().status,role:d.data().role}))})
    }
    if (action === 'admin-disable') {
      const target=await userRef.get()
      if (!target.exists || target.data().role==='admin') return res.status(404).json({error:'Účet nebyl nalezen.'})
      await auth.updateUser(target.data().uid,{disabled:true})
      await auth.revokeRefreshTokens(target.data().uid)
      const batch=db.batch()
      batch.update(userRef,{status:'disabled',updatedAt:FieldValue.serverTimestamp()})
      batch.set(profiles.doc(target.data().uid),{status:'disabled'},{merge:true})
      await batch.commit()
      return res.status(200).json({success:true})
    }
    return res.status(400).json({error:'Neznámá akce.'})
  } catch (error) {
    console.error('NEXTER auth error:',error)
    return res.status(503).json({error:'Ověření účtu je momentálně nedostupné.'})
  }
}
