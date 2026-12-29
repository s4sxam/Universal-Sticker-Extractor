import {timingSafeEqual} from 'node:crypto'
import {connection} from './store.js'

export async function maintenance(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='GET')return res.status(405).end()
  const secret=process.env.CRON_SECRET
  const actual=Buffer.from(req.headers.authorization||'')
  const expected=Buffer.from('Bearer '+secret)
  if(!secret || secret.length<24 || actual.length!==expected.length || !timingSafeEqual(actual,expected))return res.status(401).end()
  let db
  try {
    db=await connection()
    const {rows}=await db.query('select feed_private.cleanup() as removed')
    return res.json({removed:rows[0].removed})
  }catch{return res.status(503).json({error:'Cleanup unavailable.'})}
  finally{db?.release()}
}
