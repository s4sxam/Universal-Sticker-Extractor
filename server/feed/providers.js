export function providerFlags(req,res){
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='GET')return res.status(405).end()
  const list=key=>(process.env[key]||'').split(',').map(x=>x.trim())
  return res.json({klipy:process.env.LIBRARY_NETWORK==='on'&&list('FEED_APPROVED_PROVIDERS').includes('klipy')&&!list('FEED_DISABLED_PROVIDERS').includes('klipy')})
}
